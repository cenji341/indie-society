-- Indie Society Phase 2.1: five-star ratings (0.0–5.0 in 0.5 increments) for
-- published films and published series as a whole.
-- Additive migration: preserves existing rating rows, extends the existing
-- ratings table for series, keeps raw ratings private under RLS, and exposes
-- only aggregate summary columns through the public film/series views.

alter table public.ratings
  alter column score type numeric using score::numeric,
  alter column film_id drop not null;

alter table public.ratings
  add column if not exists series_id uuid references public.series (id) on delete cascade;

alter table public.ratings drop constraint if exists ratings_score_check;
alter table public.ratings
  add constraint ratings_score_check
  check (score >= 0 and score <= 5 and (score * 2) = trunc(score * 2));

alter table public.ratings drop constraint if exists ratings_target_check;
alter table public.ratings
  add constraint ratings_target_check
  check ((film_id is not null) <> (series_id is not null));

create unique index if not exists ratings_series_id_user_id_key
  on public.ratings (series_id, user_id);
create index if not exists ratings_user_id_idx on public.ratings (user_id);

-- Existing authenticated grants are preserved. UPDATE stays limited to score
-- so members cannot retarget a rating or change its owner.
grant select, insert, delete on public.ratings to authenticated;
grant update (score) on public.ratings to authenticated;
revoke all on public.ratings from anon;

drop policy if exists ratings_insert_own_published on public.ratings;
create policy ratings_insert_own_published on public.ratings
  for insert to authenticated
  with check (
    user_id = auth.uid()
    and (
      (
        film_id is not null
        and series_id is null
        and exists (
          select 1 from public.films f
          where f.id = ratings.film_id
            and f.moderation_status = 'approved'
            and f.publication_status = 'published'
        )
      )
      or (
        series_id is not null
        and film_id is null
        and exists (
          select 1 from public.series s
          where s.id = ratings.series_id
            and s.moderation_status = 'approved'
            and s.publication_status = 'published'
            and exists (
              select 1 from public.series_episodes e
              where e.series_id = s.id
                and e.moderation_status = 'approved'
                and e.publication_status = 'published'
            )
        )
      )
    )
  );

drop policy if exists ratings_update_own on public.ratings;
create policy ratings_update_own on public.ratings
  for update to authenticated
  using (user_id = auth.uid())
  with check (
    user_id = auth.uid()
    and (
      (
        film_id is not null
        and series_id is null
        and exists (
          select 1 from public.films f
          where f.id = ratings.film_id
            and f.moderation_status = 'approved'
            and f.publication_status = 'published'
        )
      )
      or (
        series_id is not null
        and film_id is null
        and exists (
          select 1 from public.series s
          where s.id = ratings.series_id
            and s.moderation_status = 'approved'
            and s.publication_status = 'published'
            and exists (
              select 1 from public.series_episodes e
              where e.series_id = s.id
                and e.moderation_status = 'approved'
                and e.publication_status = 'published'
            )
        )
      )
    )
  );

-- Public aggregate summary only. Individual rating rows (and user ids) are
-- never returned; unpublished/rejected works and series without a published
-- episode return no summary row.
create or replace function public.published_work_rating_summary(
  p_target_type text,
  p_target_id uuid
)
returns table (
  rating_average numeric(3,1),
  rating_count integer
)
language sql
stable
security definer
set search_path = ''
as $$
  with film_target as (
    select f.id
    from public.films f
    where p_target_type = 'film'
      and f.id = p_target_id
      and f.moderation_status = 'approved'
      and f.publication_status = 'published'
  ),
  series_target as (
    select s.id
    from public.series s
    where p_target_type = 'series'
      and s.id = p_target_id
      and s.moderation_status = 'approved'
      and s.publication_status = 'published'
      and exists (
        select 1
        from public.series_episodes e
        where e.series_id = s.id
          and e.moderation_status = 'approved'
          and e.publication_status = 'published'
      )
  ),
  film_summary as (
    select
      round(avg(r.score), 1)::numeric(3,1) as rating_average,
      count(*)::int as rating_count
    from public.ratings r
    join film_target t on t.id = r.film_id
    having count(*) > 0
  ),
  series_summary as (
    select
      round(avg(r.score), 1)::numeric(3,1) as rating_average,
      count(*)::int as rating_count
    from public.ratings r
    join series_target t on t.id = r.series_id
    having count(*) > 0
  )
  select rating_average, rating_count from film_summary
  union all
  select rating_average, rating_count from series_summary;
$$;

revoke all on function public.published_work_rating_summary(text, uuid) from public;
grant execute on function public.published_work_rating_summary(text, uuid) to anon, authenticated, service_role;

-- Extend the public read views with server-computed aggregate summaries.
create or replace view public.published_films
with (security_invoker = true) as
select
  f.id,
  f.slug,
  f.title,
  f.tagline,
  f.synopsis,
  f.release_year,
  f.runtime_minutes,
  f.country,
  f.language,
  f.production_company,
  f.release_info,
  f.poster_public_path,
  f.trailer_url,
  f.viewing_url,
  f.official_website_url,
  f.is_featured,
  f.featured_order,
  f.has_mature_content,
  f.has_graphic_violence,
  f.has_sensitive_subject,
  f.genre_slugs,
  f.published_at,
  f.created_at,
  f.primary_genre_id,
  p.id as filmmaker_id,
  p.username as filmmaker_username,
  coalesce(p.display_name, cm.creator_name, f.production_company, 'Curated Open Film') as filmmaker_name,
  p.avatar_path as filmmaker_avatar_path,
  p.role as filmmaker_role,
  g.name as primary_genre_name,
  g.slug as primary_genre_slug,
  f.source_type,
  coalesce(cr.names, '{}'::text[]) as credit_names,
  lower(concat_ws(
    ' ',
    f.title,
    f.tagline,
    f.synopsis,
    f.country,
    f.language,
    f.production_company,
    f.release_info,
    coalesce(p.display_name, cm.creator_name, ''),
    cr.joined_names
  )) as search_text,
  coalesce(rating_summary.rating_count, 0)::int as rating_count,
  rating_summary.rating_average
from public.films f
left join public.profiles p on p.id = f.owner_id
left join public.curated_film_metadata cm on cm.film_id = f.id
left join public.genres g on g.id = f.primary_genre_id
left join lateral (
  select
    array_agg(c.person_name order by c.display_order, c.person_name) as names,
    string_agg(c.person_name, ' ') as joined_names
  from public.credits c
  where c.film_id = f.id
) cr on true
left join lateral public.published_work_rating_summary('film', f.id) rating_summary on true
where f.moderation_status = 'approved'
  and f.publication_status = 'published';

grant select on public.published_films to anon, authenticated;

create or replace view public.published_series
with (security_invoker = true) as
select
  s.id,
  s.slug,
  s.title,
  s.tagline,
  s.synopsis,
  s.description,
  s.release_year,
  s.country,
  s.language,
  s.production_company,
  s.release_info,
  s.poster_public_path,
  s.backdrop_public_path,
  s.trailer_url,
  s.official_website_url,
  s.is_featured,
  s.featured_order,
  s.genre_slugs,
  s.published_at,
  s.created_at,
  s.primary_genre_id,
  p.id as filmmaker_id,
  p.username as filmmaker_username,
  coalesce(nullif(fp.professional_name, ''), p.display_name) as filmmaker_name,
  p.display_name as filmmaker_display_name,
  p.avatar_path as filmmaker_avatar_path,
  p.role as filmmaker_role,
  p.social_links as filmmaker_social_links,
  g.name as primary_genre_name,
  g.slug as primary_genre_slug,
  coalesce(eps.season_count, 0)::int as season_count,
  coalesce(eps.episode_count, 0)::int as episode_count,
  coalesce(eps.episode_count, 0)::int as published_episode_count,
  lower(concat_ws(
    ' ',
    s.title,
    s.tagline,
    s.synopsis,
    s.description,
    s.country,
    s.language,
    s.production_company,
    coalesce(fp.professional_name, p.display_name, ''),
    eps.episode_search
  )) as search_text,
  coalesce(rating_summary.rating_count, 0)::int as rating_count,
  rating_summary.rating_average
from public.series s
join public.profiles p on p.id = s.owner_id
left join public.filmmaker_profiles fp on fp.user_id = s.owner_id
left join public.genres g on g.id = s.primary_genre_id
join lateral (
  select
    count(distinct e.season_id) as season_count,
    count(*) as episode_count,
    string_agg(e.title || ' ' || coalesce(e.synopsis, ''), ' ') as episode_search
  from public.series_episodes e
  where e.series_id = s.id
    and e.moderation_status = 'approved'
    and e.publication_status = 'published'
) eps on eps.episode_count > 0
left join lateral public.published_work_rating_summary('series', s.id) rating_summary on true
where s.moderation_status = 'approved'
  and s.publication_status = 'published';

grant select on public.published_series to anon, authenticated;
