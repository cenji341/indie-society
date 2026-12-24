-- Indie Society Phase 2.2: administrator-only viewer management.
--
-- A viewer is an ordinary registered account: profile role is exactly
-- 'member' AND the account has no filmmaker_profiles row. Staff
-- (moderator/admin), filmmakers, accounts with any extra privilege, and
-- accounts whose role is missing/unknown are never classified as viewers.
--
-- Emails and Auth status live in auth.users and are never exposed through the
-- public profile API. These SECURITY DEFINER functions re-check is_admin() on
-- every call, are revoked from anon/public, and only return viewer data to a
-- verified administrator.

create or replace function public.admin_viewer_stats()
returns table (
  total_viewers bigint,
  new_viewers_7d bigint,
  new_viewers_30d bigint
)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not public.is_admin() then
    raise exception 'administrator access required' using errcode = '42501';
  end if;

  return query
  select
    count(*)::bigint,
    count(*) filter (where p.created_at >= now() - interval '7 days')::bigint,
    count(*) filter (where p.created_at >= now() - interval '30 days')::bigint
  from public.profiles p
  where p.role = 'member'
    and not exists (
      select 1 from public.filmmaker_profiles fp where fp.user_id = p.id
    );
end;
$$;

create or replace function public.admin_list_viewers(
  p_search text default null,
  p_status text default 'all',
  p_sort text default 'newest',
  p_page integer default 1,
  p_page_size integer default 25
)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_search text := left(lower(trim(coalesce(p_search, ''))), 100);
  v_term text := ltrim(v_search, '@');
  v_status text := lower(trim(coalesce(p_status, 'all')));
  v_sort text := lower(trim(coalesce(p_sort, 'newest')));
  v_page integer := greatest(1, least(coalesce(p_page, 1), 10000));
  v_page_size integer := greatest(1, least(coalesce(p_page_size, 25), 100));
  v_result jsonb;
begin
  if not public.is_admin() then
    raise exception 'administrator access required' using errcode = '42501';
  end if;
  if v_status not in ('all', 'active', 'unverified', 'suspended') then
    v_status := 'all';
  end if;
  if v_sort not in ('newest', 'oldest') then
    v_sort := 'newest';
  end if;

  with viewers as (
    select
      p.id,
      p.username,
      p.display_name,
      p.avatar_path,
      u.email::text as email,
      p.created_at,
      u.email_confirmed_at,
      u.banned_until,
      u.last_sign_in_at,
      case
        when u.banned_until is not null and u.banned_until > now() then 'suspended'
        when u.email_confirmed_at is null then 'unverified'
        else 'active'
      end as account_status
    from public.profiles p
    join auth.users u on u.id = p.id
    where p.role = 'member'
      and not exists (
        select 1 from public.filmmaker_profiles fp where fp.user_id = p.id
      )
  ),
  filtered as (
    select v.*
    from viewers v
    where (v_status = 'all' or v.account_status = v_status)
      and (
        v_search = ''
        or position(v_term in lower(v.username)) > 0
        or position(v_search in lower(v.display_name)) > 0
        or position(v_search in lower(coalesce(v.email, ''))) > 0
      )
  ),
  numbered as (
    select
      f.*,
      count(*) over () as total_count,
      row_number() over (
        order by
          case when v_sort = 'oldest' then f.created_at end asc nulls last,
          case when v_sort = 'oldest' then f.id end asc,
          case when v_sort = 'newest' then f.created_at end desc nulls last,
          case when v_sort = 'newest' then f.id end desc
      ) as rn
    from filtered f
  ),
  paged as (
    select n.*
    from numbered n
    where n.rn > (v_page - 1) * v_page_size
      and n.rn <= v_page * v_page_size
  )
  select jsonb_build_object(
    'items',
    coalesce(
      jsonb_agg(
        jsonb_build_object(
          'id', paged.id,
          'username', paged.username,
          'display_name', paged.display_name,
          'avatar_path', paged.avatar_path,
          'email', paged.email,
          'created_at', paged.created_at,
          'account_status', paged.account_status,
          'last_sign_in_at', paged.last_sign_in_at
        )
        order by paged.rn
      ),
      '[]'::jsonb
    ),
    'total', coalesce((select total_count from numbered limit 1), 0),
    'page', v_page,
    'page_size', v_page_size
  )
  into v_result
  from paged;

  return v_result;
end;
$$;

create or replace function public.admin_get_viewer(p_user_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_result jsonb;
begin
  if not public.is_admin() then
    raise exception 'administrator access required' using errcode = '42501';
  end if;

  select jsonb_build_object(
    'id', p.id,
    'username', p.username,
    'display_name', p.display_name,
    'bio', p.bio,
    'avatar_path', p.avatar_path,
    'location', p.location,
    'website_url', p.website_url,
    'created_at', p.created_at,
    'email', u.email,
    'last_sign_in_at', u.last_sign_in_at,
    'email_confirmed_at', u.email_confirmed_at,
    'banned_until', u.banned_until,
    'account_status', case
      when u.banned_until is not null and u.banned_until > now() then 'suspended'
      when u.email_confirmed_at is null then 'unverified'
      else 'active'
    end,
    'counts', jsonb_build_object(
      'films_rated', (
        select count(*)::int from public.ratings r
        where r.user_id = p.id and r.film_id is not null
      ),
      'watchlist_films', (
        select count(*)::int from public.user_favorites f
        where f.user_id = p.id
      ),
      'reports_submitted', (
        select count(*)::int from public.reports r
        where r.reporter_id = p.id
      )
    ),
    'recent_ratings', coalesce((
      select jsonb_agg(recent.item order by recent.rated_at desc)
      from (
        select
          r.updated_at as rated_at,
          jsonb_build_object(
            'film_id', f.id,
            'title', f.title,
            'slug', f.slug,
            'score', r.score,
            'rated_at', r.updated_at,
            'is_public', (
              f.moderation_status = 'approved'
              and f.publication_status = 'published'
            )
          ) as item
        from public.ratings r
        join public.films f on f.id = r.film_id
        where r.user_id = p.id and r.film_id is not null
        order by r.updated_at desc
        limit 10
      ) recent
    ), '[]'::jsonb),
    'recent_watchlist', coalesce((
      select jsonb_agg(recent.item order by recent.added_at desc)
      from (
        select
          fav.created_at as added_at,
          jsonb_build_object(
            'film_id', f.id,
            'title', f.title,
            'slug', f.slug,
            'added_at', fav.created_at,
            'is_public', (
              f.moderation_status = 'approved'
              and f.publication_status = 'published'
            )
          ) as item
        from public.user_favorites fav
        join public.films f on f.id = fav.film_id
        where fav.user_id = p.id
        order by fav.created_at desc
        limit 10
      ) recent
    ), '[]'::jsonb),
    'recent_reports', coalesce((
      select jsonb_agg(recent.item order by recent.created_at desc)
      from (
        select
          r.created_at,
          jsonb_build_object(
            'id', r.id,
            'target_type', r.target_type,
            'target_id', r.target_id,
            'target_label', case
              when r.target_type = 'film' then coalesce(f.title, 'Deleted film')
              when r.target_type = 'filmmaker' then
                coalesce(pr.display_name || ' (@' || pr.username || ')', 'Deleted filmmaker')
              else 'Unknown target'
            end,
            'reason', r.reason,
            'status', r.status,
            'created_at', r.created_at
          ) as item
        from public.reports r
        left join public.films f on r.target_type = 'film' and f.id = r.target_id
        left join public.profiles pr on r.target_type = 'filmmaker' and pr.id = r.target_id
        where r.reporter_id = p.id
        order by r.created_at desc
        limit 10
      ) recent
    ), '[]'::jsonb)
  )
  into v_result
  from public.profiles p
  join auth.users u on u.id = p.id
  where p.id = p_user_id
    and p.role = 'member'
    and not exists (
      select 1 from public.filmmaker_profiles fp where fp.user_id = p.id
    );

  return v_result;
end;
$$;

revoke all on function public.admin_viewer_stats() from public, anon;
grant execute on function public.admin_viewer_stats() to authenticated, service_role;

revoke all on function public.admin_list_viewers(text, text, text, integer, integer) from public, anon;
grant execute on function public.admin_list_viewers(text, text, text, integer, integer) to authenticated, service_role;

revoke all on function public.admin_get_viewer(uuid) from public, anon;
grant execute on function public.admin_get_viewer(uuid) to authenticated, service_role;
