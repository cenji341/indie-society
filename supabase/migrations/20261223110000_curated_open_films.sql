-- Indie Society Phase 1.5 — Curated Open-Licensed Film imports
--
-- Adds a staff-only path for importing verified, legally reusable open-licensed
-- films (e.g. Blender Open Movies) without creating fake filmmaker accounts or
-- claiming the films were submitted by their makers.
--
-- Design:
--   * films.source_type distinguishes filmmaker_submission from
--     curated_open_license. Curated records have owner_id NULL (no fake owner).
--   * curated_film_metadata stores license, attribution, evidence and media
--     provenance for each curated film. It is publicly readable only when the
--     parent film is approved + published (or to staff), and writable only via
--     the audited security-definer RPCs below.
--   * Curated records start as private drafts. An administrator submits them
--     for review; a moderator/admin approves or rejects via existing
--     moderate_film; publication still uses set_film_publication and copies
--     private submission-media assets to public buckets via the existing
--     publishing action. No publication rule is bypassed.
--   * Existing filmmaker submission/moderation behavior is unchanged.

-- ---------------------------------------------------------------------------
-- 1. Films source type and nullable owner for curated records
-- ---------------------------------------------------------------------------
alter table public.films
  add column if not exists source_type text not null default 'filmmaker_submission';

alter table public.films
  alter column owner_id drop not null;

alter table public.films
  drop constraint if exists films_source_type_valid,
  drop constraint if exists films_source_owner_consistency;

alter table public.films
  add constraint films_source_type_valid check (source_type in ('filmmaker_submission', 'curated_open_license')),
  add constraint films_source_owner_consistency check (
    (source_type = 'filmmaker_submission' and owner_id is not null)
    or (source_type = 'curated_open_license' and owner_id is null)
  );

-- ---------------------------------------------------------------------------
-- 2. Curated film metadata
-- ---------------------------------------------------------------------------
create table if not exists public.curated_film_metadata (
  film_id uuid primary key references public.films (id) on delete cascade,
  creator_name text not null check (char_length(creator_name) between 1 and 200),
  production_studio text not null check (char_length(production_studio) between 1 and 200),
  license_name text not null check (char_length(license_name) between 2 and 120),
  license_url text not null check (license_url ~ '^https://[^[:space:]]+$' and char_length(license_url) <= 2048),
  required_attribution text not null check (char_length(required_attribution) between 1 and 1000),
  copyright_notice text not null check (char_length(copyright_notice) between 1 and 500),
  license_exceptions text not null default '' check (char_length(license_exceptions) <= 2000),
  modifications text not null default '' check (char_length(modifications) <= 2000),
  original_source_url text not null check (original_source_url ~ '^https://[^[:space:]]+$' and char_length(original_source_url) <= 2048),
  video_source_url text not null check (video_source_url ~ '^https://[^[:space:]]+$' and char_length(video_source_url) <= 2048),
  video_source_label text not null check (char_length(video_source_label) between 2 and 200),
  evidence_url text not null check (evidence_url ~ '^https://[^[:space:]]+$' and char_length(evidence_url) <= 2048),
  evidence_notes text not null check (char_length(evidence_notes) between 1 and 4000),
  no_ai_evidence text not null check (char_length(no_ai_evidence) between 1 and 4000),
  verified_on date not null,
  runtime_seconds integer not null check (runtime_seconds between 1 and 36000),
  poster_source_url text not null check (poster_source_url ~ '^https://[^[:space:]]+$' and char_length(poster_source_url) <= 2048),
  poster_usage_notes text not null check (char_length(poster_usage_notes) between 1 and 2000),
  still_sources jsonb not null default '[]'::jsonb check (jsonb_typeof(still_sources) = 'array'),
  end_credits_notes text not null default '' check (char_length(end_credits_notes) <= 2000),
  playback_notes text not null default '' check (char_length(playback_notes) <= 2000),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.curated_film_metadata enable row level security;

revoke all on public.curated_film_metadata from public, anon, authenticated;
grant select on public.curated_film_metadata to anon, authenticated;
grant all on public.curated_film_metadata to service_role;

drop policy if exists curated_metadata_select_public_or_staff on public.curated_film_metadata;
create policy curated_metadata_select_public_or_staff on public.curated_film_metadata
  for select to anon, authenticated
  using (
    public.is_moderator()
    or exists (
      select 1 from public.films f
      where f.id = curated_film_metadata.film_id
        and f.source_type = 'curated_open_license'
        and f.moderation_status = 'approved'
        and f.publication_status = 'published'
    )
  );

drop trigger if exists curated_film_metadata_set_updated_at on public.curated_film_metadata;
create trigger curated_film_metadata_set_updated_at
  before update on public.curated_film_metadata
  for each row execute function public.set_updated_at();

-- Public film view: preserve columns, add source_type, left-join owner and use
-- curated creator attribution when owner is null.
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
  f.source_type
from public.films f
left join public.profiles p on p.id = f.owner_id
left join public.curated_film_metadata cm on cm.film_id = f.id
left join public.genres g on g.id = f.primary_genre_id
where f.moderation_status = 'approved'
  and f.publication_status = 'published';

grant select on public.published_films to anon, authenticated;

-- ---------------------------------------------------------------------------
-- 3. Staff-only curated import RPCs
-- ---------------------------------------------------------------------------
create or replace function public.admin_save_curated_film(
  p_film_id uuid default null,
  p_title text default null,
  p_slug text default null,
  p_tagline text default '',
  p_synopsis text default '',
  p_release_year integer default null,
  p_runtime_minutes integer default null,
  p_runtime_seconds integer default null,
  p_country text default '',
  p_language text default '',
  p_primary_genre_id uuid default null,
  p_genre_ids uuid[] default null,
  p_production_company text default '',
  p_release_info text default '',
  p_poster_path text default null,
  p_viewing_url text default null,
  p_trailer_url text default '',
  p_official_website_url text default '',
  p_credits jsonb default '[]'::jsonb,
  p_stills jsonb default '[]'::jsonb,
  p_creator_name text default '',
  p_production_studio text default '',
  p_license_name text default '',
  p_license_url text default '',
  p_required_attribution text default '',
  p_copyright_notice text default '',
  p_license_exceptions text default '',
  p_modifications text default '',
  p_original_source_url text default '',
  p_video_source_url text default '',
  p_video_source_label text default '',
  p_evidence_url text default '',
  p_evidence_notes text default '',
  p_no_ai_evidence text default '',
  p_verified_on date default null,
  p_poster_source_url text default '',
  p_poster_usage_notes text default '',
  p_still_sources jsonb default '[]'::jsonb,
  p_end_credits_notes text default '',
  p_playback_notes text default ''
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_is_service boolean := coalesce(auth.role(), '') = 'service_role';
  v_id uuid;
  v_existing public.films%rowtype;
  v_title text := nullif(trim(coalesce(p_title, '')), '');
  v_slug text := nullif(trim(coalesce(p_slug, '')), '');
  v_tagline text := nullif(trim(coalesce(p_tagline, '')), '');
  v_synopsis text := trim(coalesce(p_synopsis, ''));
  v_country text := nullif(trim(coalesce(p_country, '')), '');
  v_language text := nullif(trim(coalesce(p_language, '')), '');
  v_production_company text := nullif(trim(coalesce(p_production_company, '')), '');
  v_release_info text := nullif(trim(coalesce(p_release_info, '')), '');
  v_poster_path text := nullif(trim(coalesce(p_poster_path, '')), '');
  v_viewing_url text := nullif(trim(coalesce(p_viewing_url, '')), '');
  v_trailer_url text := nullif(trim(coalesce(p_trailer_url, '')), '');
  v_official_website_url text := nullif(trim(coalesce(p_official_website_url, '')), '');
  v_creator_name text := nullif(trim(coalesce(p_creator_name, '')), '');
  v_production_studio text := nullif(trim(coalesce(p_production_studio, '')), '');
  v_license_name text := nullif(trim(coalesce(p_license_name, '')), '');
  v_license_url text := nullif(trim(coalesce(p_license_url, '')), '');
  v_required_attribution text := nullif(trim(coalesce(p_required_attribution, '')), '');
  v_copyright_notice text := nullif(trim(coalesce(p_copyright_notice, '')), '');
  v_license_exceptions text := trim(coalesce(p_license_exceptions, ''));
  v_modifications text := trim(coalesce(p_modifications, ''));
  v_original_source_url text := nullif(trim(coalesce(p_original_source_url, '')), '');
  v_video_source_url text := nullif(trim(coalesce(p_video_source_url, '')), '');
  v_video_source_label text := nullif(trim(coalesce(p_video_source_label, '')), '');
  v_evidence_url text := nullif(trim(coalesce(p_evidence_url, '')), '');
  v_evidence_notes text := trim(coalesce(p_evidence_notes, ''));
  v_no_ai_evidence text := trim(coalesce(p_no_ai_evidence, ''));
  v_poster_source_url text := nullif(trim(coalesce(p_poster_source_url, '')), '');
  v_poster_usage_notes text := trim(coalesce(p_poster_usage_notes, ''));
  v_end_credits_notes text := trim(coalesce(p_end_credits_notes, ''));
  v_playback_notes text := trim(coalesce(p_playback_notes, ''));
  v_genre_ids uuid[];
  v_genre_id uuid;
  v_item jsonb;
  v_idx integer := 0;
  v_credit_count integer := 0;
  v_director_count integer := 0;
  v_still_count integer := 0;
  v_genre_count integer := 0;
  v_reopened boolean := false;
  v_path text;
  v_alt text;
  v_type text;
  v_name text;
  v_https_re constant text := '^https://[^[:space:]]+$';
  v_media_path_re constant text := '^(curated/|[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/curated/)[A-Za-z0-9._/-]+\.(jpg|jpeg|png|webp)$';
begin
  if not (public.is_admin() or v_is_service) then
    raise exception 'administrator access required' using errcode = '42501';
  end if;

  -- Core fields.
  if v_title is null or char_length(v_title) > 150 then
    raise exception 'a film title of 1-150 characters is required' using errcode = '22023';
  end if;
  if char_length(v_synopsis) < 20 or char_length(v_synopsis) > 5000 then
    raise exception 'synopsis must be 20-5000 characters' using errcode = '22023';
  end if;
  if v_tagline is not null and char_length(v_tagline) > 200 then
    raise exception 'tagline must be 200 characters or fewer' using errcode = '22023';
  end if;
  if p_release_year is null or p_release_year < 1888 or p_release_year > 2100 then
    raise exception 'a valid release year is required' using errcode = '22023';
  end if;
  if p_runtime_minutes is null or p_runtime_minutes < 1 or p_runtime_minutes > 600 then
    raise exception 'runtime_minutes must be between 1 and 600' using errcode = '22023';
  end if;
  if p_runtime_seconds is null or p_runtime_seconds < 1 or p_runtime_seconds > 36000 then
    raise exception 'runtime_seconds is required' using errcode = '22023';
  end if;
  if abs(p_runtime_minutes * 60 - p_runtime_seconds) > 60 then
    raise exception 'runtime_minutes must match runtime_seconds within one minute' using errcode = '22023';
  end if;
  if v_country is null or char_length(v_country) > 80 then
    raise exception 'a country of 1-80 characters is required' using errcode = '22023';
  end if;
  if v_language is null or char_length(v_language) > 80 then
    raise exception 'a language of 1-80 characters is required' using errcode = '22023';
  end if;
  if p_primary_genre_id is null then
    raise exception 'a primary genre is required' using errcode = '22023';
  end if;
  v_genre_ids := array(
    select distinct g from unnest(coalesce(p_genre_ids, array[p_primary_genre_id])) as g
  );
  if not (p_primary_genre_id = any(v_genre_ids)) then
    v_genre_ids := array_append(v_genre_ids, p_primary_genre_id);
  end if;
  select count(*) into v_genre_count from public.genres where id = any(v_genre_ids);
  if v_genre_count <> cardinality(v_genre_ids) then
    raise exception 'one or more genres are invalid' using errcode = '22023';
  end if;
  if v_production_company is not null and char_length(v_production_company) > 150 then
    raise exception 'production company must be 150 characters or fewer' using errcode = '22023';
  end if;
  if v_release_info is not null and char_length(v_release_info) > 500 then
    raise exception 'release info must be 500 characters or fewer' using errcode = '22023';
  end if;

  -- Media and viewing links.
  if v_viewing_url is null or v_viewing_url !~ v_https_re or char_length(v_viewing_url) > 2048 then
    raise exception 'an https viewing_url is required' using errcode = '22023';
  end if;
  if v_trailer_url is not null and (v_trailer_url !~ v_https_re or char_length(v_trailer_url) > 2048) then
    raise exception 'trailer_url must be an https URL' using errcode = '22023';
  end if;
  if v_official_website_url is not null and (v_official_website_url !~ v_https_re or char_length(v_official_website_url) > 2048) then
    raise exception 'official_website_url must be an https URL' using errcode = '22023';
  end if;
  if v_poster_path is null or v_poster_path ~ '\.\.' or v_poster_path !~* v_media_path_re then
    raise exception 'a valid curated poster_path is required' using errcode = '22023';
  end if;
  if p_stills is null or jsonb_typeof(p_stills) <> 'array' then
    raise exception 'stills must be a JSON array' using errcode = '22023';
  end if;
  if jsonb_array_length(p_stills) > 8 then
    raise exception 'at most 8 stills are allowed' using errcode = '22023';
  end if;
  for v_item in select value from jsonb_array_elements(p_stills) loop
    v_still_count := v_still_count + 1;
    v_path := nullif(trim(coalesce(v_item ->> 'storage_path', '')), '');
    if v_path is null or v_path ~ '\.\.' or v_path !~* v_media_path_re then
      raise exception 'still % has an invalid storage_path', v_still_count using errcode = '22023';
    end if;
    if v_item ? 'alt_text' and char_length(coalesce(v_item ->> 'alt_text', '')) > 200 then
      raise exception 'still alt text must be 200 characters or fewer' using errcode = '22023';
    end if;
  end loop;

  -- Credits (must include a director).
  if p_credits is null or jsonb_typeof(p_credits) <> 'array' then
    raise exception 'credits must be a JSON array' using errcode = '22023';
  end if;
  if jsonb_array_length(p_credits) > 30 then
    raise exception 'at most 30 credits are allowed' using errcode = '22023';
  end if;
  for v_item in select value from jsonb_array_elements(p_credits) loop
    v_idx := v_idx + 1;
    v_name := nullif(trim(coalesce(v_item ->> 'person_name', '')), '');
    v_type := nullif(trim(coalesce(v_item ->> 'credit_type', '')), '');
    if v_name is null or char_length(v_name) > 120 then
      raise exception 'credit % has an invalid person_name', v_idx using errcode = '22023';
    end if;
    if v_type is null or v_type not in ('director', 'writer', 'producer', 'cast', 'other') then
      raise exception 'credit % has an invalid credit_type', v_idx using errcode = '22023';
    end if;
    v_credit_count := v_credit_count + 1;
    if v_type = 'director' then v_director_count := v_director_count + 1; end if;
  end loop;
  if v_director_count < 1 then
    raise exception 'at least one director credit is required' using errcode = '22023';
  end if;

  -- Licensing and provenance metadata.
  if v_creator_name is null or char_length(v_creator_name) > 200 then
    raise exception 'creator_name is required (max 200 characters)' using errcode = '22023';
  end if;
  if v_production_studio is null or char_length(v_production_studio) > 200 then
    raise exception 'production_studio is required (max 200 characters)' using errcode = '22023';
  end if;
  if v_license_name is null or char_length(v_license_name) < 2 or char_length(v_license_name) > 120 then
    raise exception 'license_name is required' using errcode = '22023';
  end if;
  if v_license_url is null or v_license_url !~ v_https_re or char_length(v_license_url) > 2048 then
    raise exception 'an https license_url is required' using errcode = '22023';
  end if;
  if v_required_attribution is null or char_length(v_required_attribution) > 1000 then
    raise exception 'required_attribution is required' using errcode = '22023';
  end if;
  if v_copyright_notice is null or char_length(v_copyright_notice) > 500 then
    raise exception 'copyright_notice is required' using errcode = '22023';
  end if;
  if char_length(v_license_exceptions) > 2000 or char_length(v_modifications) > 2000 then
    raise exception 'license exceptions/modifications must be 2000 characters or fewer' using errcode = '22023';
  end if;
  if v_original_source_url is null or v_original_source_url !~ v_https_re or char_length(v_original_source_url) > 2048 then
    raise exception 'an https original_source_url is required' using errcode = '22023';
  end if;
  if v_video_source_url is null or v_video_source_url !~ v_https_re or char_length(v_video_source_url) > 2048 then
    raise exception 'an https video_source_url is required' using errcode = '22023';
  end if;
  if v_video_source_label is null or char_length(v_video_source_label) > 200 then
    raise exception 'video_source_label is required' using errcode = '22023';
  end if;
  if v_evidence_url is null or v_evidence_url !~ v_https_re or char_length(v_evidence_url) > 2048 then
    raise exception 'an https evidence_url is required' using errcode = '22023';
  end if;
  if char_length(v_evidence_notes) < 1 or char_length(v_evidence_notes) > 4000 then
    raise exception 'evidence_notes must be 1-4000 characters' using errcode = '22023';
  end if;
  if char_length(v_no_ai_evidence) < 20 or char_length(v_no_ai_evidence) > 4000 then
    raise exception 'no_ai_evidence must be 20-4000 characters' using errcode = '22023';
  end if;
  if p_verified_on is null or p_verified_on > current_date then
    raise exception 'verified_on must be today or earlier' using errcode = '22023';
  end if;
  if v_poster_source_url is null or v_poster_source_url !~ v_https_re or char_length(v_poster_source_url) > 2048 then
    raise exception 'an https poster_source_url is required' using errcode = '22023';
  end if;
  if char_length(v_poster_usage_notes) < 1 or char_length(v_poster_usage_notes) > 2000 then
    raise exception 'poster_usage_notes must be 1-2000 characters' using errcode = '22023';
  end if;
  if p_still_sources is null or jsonb_typeof(p_still_sources) <> 'array' then
    raise exception 'still_sources must be a JSON array' using errcode = '22023';
  end if;
  if char_length(v_end_credits_notes) > 2000 or char_length(v_playback_notes) > 2000 then
    raise exception 'end credits/playback notes must be 2000 characters or fewer' using errcode = '22023';
  end if;

  -- Slug handling.
  if v_slug is null then
    if p_film_id is null then
      v_slug := public.generate_film_slug(v_title);
    else
      select slug into v_slug from public.films where id = p_film_id;
      v_slug := coalesce(v_slug, public.generate_film_slug(v_title));
    end if;
  end if;
  if v_slug !~ '^[a-z0-9]+(-[a-z0-9]+)*$' then
    raise exception 'slug must use lowercase letters, numbers and single hyphens' using errcode = '22023';
  end if;
  if exists (select 1 from public.films f where f.slug = v_slug and (p_film_id is null or f.id <> p_film_id)) then
    raise exception 'that slug is already in use' using errcode = '23505';
  end if;

  if p_film_id is null then
    perform set_config('app.privileged_op', 'on', true);
    insert into public.films (
      owner_id, source_type, title, slug, tagline, synopsis, release_year, runtime_minutes,
      country, language, primary_genre_id, production_company, release_info,
      poster_path, viewing_url, trailer_url, official_website_url,
      is_original_work, has_artwork_permission, is_publicly_available,
      has_mature_content, has_graphic_violence, has_sensitive_subject,
      moderation_status, publication_status, is_featured, featured_order,
      no_ai_visuals_confirmed, no_ai_policy_version, no_ai_confirmed_at, creative_process_notes
    ) values (
      null, 'curated_open_license', v_title, v_slug, v_tagline, v_synopsis, p_release_year, p_runtime_minutes,
      v_country, v_language, p_primary_genre_id, v_production_company, v_release_info,
      v_poster_path, v_viewing_url, v_trailer_url, coalesce(v_official_website_url, v_original_source_url),
      false, true, true,
      false, false, false,
      'draft', 'unpublished', false, null,
      true, public.current_no_ai_policy_version(), now(), left(v_no_ai_evidence, 2000)
    ) returning id into v_id;
    perform set_config('app.privileged_op', '', true);
  else
    v_id := p_film_id;
    select * into v_existing from public.films where id = v_id for update;
    if not found then
      raise exception 'curated film not found' using errcode = 'P0002';
    end if;
    if v_existing.source_type <> 'curated_open_license' or v_existing.owner_id is not null then
      raise exception 'this record is not a curated open-licensed film' using errcode = '42501';
    end if;
    if v_existing.moderation_status not in ('draft', 'rejected') then
      raise exception 'curated films can only be edited while draft or rejected' using errcode = '22023';
    end if;
    if v_existing.publication_status = 'published' then
      raise exception 'unpublish the film before editing it' using errcode = '22023';
    end if;
    v_reopened := v_existing.moderation_status = 'rejected';

    perform set_config('app.privileged_op', 'on', true);
    update public.films
    set title = v_title,
        slug = v_slug,
        tagline = v_tagline,
        synopsis = v_synopsis,
        release_year = p_release_year,
        runtime_minutes = p_runtime_minutes,
        country = v_country,
        language = v_language,
        primary_genre_id = p_primary_genre_id,
        production_company = v_production_company,
        release_info = v_release_info,
        poster_path = v_poster_path,
        viewing_url = v_viewing_url,
        trailer_url = v_trailer_url,
        official_website_url = coalesce(v_official_website_url, v_original_source_url),
        is_original_work = false,
        has_artwork_permission = true,
        is_publicly_available = true,
        no_ai_visuals_confirmed = true,
        no_ai_policy_version = public.current_no_ai_policy_version(),
        no_ai_confirmed_at = now(),
        creative_process_notes = left(v_no_ai_evidence, 2000),
        moderation_status = 'draft',
        submitted_at = case when v_reopened then null else submitted_at end,
        approved_at = null
    where id = v_id;
    perform set_config('app.privileged_op', '', true);
  end if;

  -- Replace credits, genres and media rows.
  delete from public.credits where film_id = v_id;
  v_idx := 0;
  for v_item in select value from jsonb_array_elements(p_credits) loop
    insert into public.credits (film_id, profile_id, person_name, credit_type, display_order)
    values (
      v_id,
      null,
      trim(v_item ->> 'person_name'),
      trim(v_item ->> 'credit_type'),
      v_idx
    );
    v_idx := v_idx + 1;
  end loop;

  delete from public.film_genres where film_id = v_id;
  foreach v_genre_id in array v_genre_ids loop
    insert into public.film_genres (film_id, genre_id) values (v_id, v_genre_id)
    on conflict do nothing;
  end loop;

  delete from public.film_media where film_id = v_id;
  v_idx := 0;
  for v_item in select value from jsonb_array_elements(p_stills) loop
    v_path := trim(v_item ->> 'storage_path');
    v_alt := nullif(trim(coalesce(v_item ->> 'alt_text', '')), '');
    insert into public.film_media (film_id, storage_path, media_type, alt_text, display_order)
    values (v_id, v_path, 'still', v_alt, v_idx);
    v_idx := v_idx + 1;
  end loop;

  insert into public.curated_film_metadata (
    film_id, creator_name, production_studio, license_name, license_url,
    required_attribution, copyright_notice, license_exceptions, modifications,
    original_source_url, video_source_url, video_source_label, evidence_url,
    evidence_notes, no_ai_evidence, verified_on, runtime_seconds,
    poster_source_url, poster_usage_notes, still_sources, end_credits_notes, playback_notes,
    updated_at
  ) values (
    v_id, v_creator_name, v_production_studio, v_license_name, v_license_url,
    v_required_attribution, v_copyright_notice, v_license_exceptions, v_modifications,
    v_original_source_url, v_video_source_url, v_video_source_label, v_evidence_url,
    v_evidence_notes, v_no_ai_evidence, p_verified_on, p_runtime_seconds,
    v_poster_source_url, v_poster_usage_notes, p_still_sources, v_end_credits_notes, v_playback_notes,
    now()
  )
  on conflict (film_id) do update set
    creator_name = excluded.creator_name,
    production_studio = excluded.production_studio,
    license_name = excluded.license_name,
    license_url = excluded.license_url,
    required_attribution = excluded.required_attribution,
    copyright_notice = excluded.copyright_notice,
    license_exceptions = excluded.license_exceptions,
    modifications = excluded.modifications,
    original_source_url = excluded.original_source_url,
    video_source_url = excluded.video_source_url,
    video_source_label = excluded.video_source_label,
    evidence_url = excluded.evidence_url,
    evidence_notes = excluded.evidence_notes,
    no_ai_evidence = excluded.no_ai_evidence,
    verified_on = excluded.verified_on,
    runtime_seconds = excluded.runtime_seconds,
    poster_source_url = excluded.poster_source_url,
    poster_usage_notes = excluded.poster_usage_notes,
    still_sources = excluded.still_sources,
    end_credits_notes = excluded.end_credits_notes,
    playback_notes = excluded.playback_notes,
    updated_at = now();

  insert into public.moderation_audit_logs (film_id, actor_id, action, previous_status, new_status, reason, metadata)
  values (
    v_id,
    v_uid,
    case when p_film_id is null then 'curated_created' when v_reopened then 'curated_reopened' else 'curated_updated' end,
    case when p_film_id is null then null when v_reopened then 'rejected' else 'draft' end,
    'draft',
    case when p_film_id is null then 'Curated open-licensed record prepared' when v_reopened then 'Rejected curated record reopened for editing' else 'Curated open-licensed record updated' end,
    jsonb_build_object(
      'source_type', 'curated_open_license',
      'license_name', v_license_name,
      'license_url', v_license_url,
      'creator_name', v_creator_name,
      'production_studio', v_production_studio,
      'verified_on', p_verified_on,
      'service_role_preparation', v_is_service
    )
  );

  return v_id;
end;
$$;

revoke all on function public.admin_save_curated_film(
  uuid, text, text, text, text, integer, integer, integer, text, text, uuid, uuid[], text, text, text, text, text, text, jsonb, jsonb,
  text, text, text, text, text, text, text, text, text, text, text, text, text, text, date, text, text, jsonb, text, text
) from public;
grant execute on function public.admin_save_curated_film(
  uuid, text, text, text, text, integer, integer, integer, text, text, uuid, uuid[], text, text, text, text, text, text, jsonb, jsonb,
  text, text, text, text, text, text, text, text, text, text, text, text, text, text, date, text, text, jsonb, text, text
) to authenticated, service_role;

-- Submit a curated private draft for human staff review.
create or replace function public.admin_submit_curated_film(p_film_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  f public.films%rowtype;
  v_meta public.curated_film_metadata%rowtype;
  v_uid uuid := auth.uid();
  v_genre_count integer;
  v_director_count integer;
  v_media_count integer;
begin
  if not public.is_admin() then
    raise exception 'administrator access required' using errcode = '42501';
  end if;
  select * into f from public.films where id = p_film_id for update;
  if not found or f.source_type <> 'curated_open_license' or f.owner_id is not null then
    raise exception 'curated film not found' using errcode = 'P0002';
  end if;
  if f.moderation_status <> 'draft' then
    raise exception 'only draft curated records can be submitted for review' using errcode = '22023';
  end if;
  select * into v_meta from public.curated_film_metadata where film_id = p_film_id;
  if not found then
    raise exception 'licensing metadata is required before review' using errcode = '22023';
  end if;
  if f.slug is null or f.poster_path is null or f.viewing_url is null or f.primary_genre_id is null
     or f.release_year is null or f.runtime_minutes is null
     or coalesce(trim(f.country), '') = '' or coalesce(trim(f.language), '') = ''
     or not f.no_ai_visuals_confirmed or f.no_ai_policy_version is distinct from public.current_no_ai_policy_version() then
    raise exception 'the curated record is incomplete or its No AI review is outdated' using errcode = '22023';
  end if;
  if v_meta.license_url !~ '^https://' or v_meta.evidence_url !~ '^https://' or v_meta.original_source_url !~ '^https://' then
    raise exception 'curated licensing URLs must be https' using errcode = '22023';
  end if;
  select count(*) into v_genre_count from public.film_genres where film_id = p_film_id;
  select count(*) into v_director_count from public.credits where film_id = p_film_id and credit_type = 'director';
  select count(*) into v_media_count from public.film_media where film_id = p_film_id;
  if v_genre_count < 1 or v_director_count < 1 then
    raise exception 'at least one genre and one director credit are required' using errcode = '22023';
  end if;
  perform set_config('app.privileged_op', 'on', true);
  update public.films
  set moderation_status = 'pending_review',
      submitted_at = now(),
      approved_at = null
  where id = p_film_id;
  perform set_config('app.privileged_op', '', true);

  insert into public.moderation_audit_logs (film_id, actor_id, action, previous_status, new_status, reason, metadata)
  values (
    p_film_id, v_uid, 'curated_submitted', 'draft', 'pending_review',
    'Curated open-licensed import submitted for human staff review',
    jsonb_build_object(
      'source_type', 'curated_open_license',
      'license_name', v_meta.license_name,
      'evidence_url', v_meta.evidence_url,
      'verified_on', v_meta.verified_on,
      'still_count', v_media_count
    )
  );
end;
$$;

revoke all on function public.admin_submit_curated_film(uuid) from public;
grant execute on function public.admin_submit_curated_film(uuid) to authenticated;

-- ---------------------------------------------------------------------------
-- 4. Preserve moderation/publication workflow for owner-less curated films
-- ---------------------------------------------------------------------------
create or replace function public.moderate_film(
  p_film_id uuid,
  p_decision text,
  p_private_notes text default null,
  p_filmmaker_feedback text default null,
  p_reason text default null,
  p_violation_category text default null
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  f public.films%rowtype;
  v_uid uuid := auth.uid();
  v_feedback text := nullif(trim(coalesce(p_filmmaker_feedback, '')), '');
  v_private text := nullif(trim(coalesce(p_private_notes, '')), '');
  v_reason text := nullif(trim(coalesce(p_reason, '')), '');
  v_category text := nullif(trim(coalesce(p_violation_category, '')), '');
  v_notification_type text;
  v_title text;
  v_body text;
begin
  if not public.is_moderator() then
    raise exception 'moderator access required' using errcode = '42501';
  end if;
  if p_decision not in ('approved', 'rejected', 'changes_requested') then
    raise exception 'invalid moderation decision' using errcode = '22023';
  end if;
  if p_decision in ('rejected', 'changes_requested') and v_feedback is null then
    raise exception 'feedback is required when rejecting or requesting changes' using errcode = '22023';
  end if;
  if v_category is not null
     and v_category not in ('ai_generated_visuals', 'rights_issue', 'misleading_information', 'inappropriate_content', 'other') then
    raise exception 'invalid violation category' using errcode = '22023';
  end if;
  if v_category is not null and p_decision <> 'rejected' then
    raise exception 'a violation category can only be recorded when rejecting a submission' using errcode = '22023';
  end if;

  select * into f from public.films where id = p_film_id for update;
  if not found then
    raise exception 'submission not found' using errcode = 'P0002';
  end if;
  if f.moderation_status <> 'pending_review' then
    raise exception 'only submissions pending review can be moderated' using errcode = '22023';
  end if;
  if f.owner_id is null and p_decision = 'changes_requested' then
    raise exception 'curated open-licensed records can only be approved or rejected' using errcode = '22023';
  end if;

  perform set_config('app.privileged_op', 'on', true);
  update public.films
  set moderation_status = p_decision,
      approved_at = case when p_decision = 'approved' then now() else null end
  where id = p_film_id;
  perform set_config('app.privileged_op', '', true);

  insert into public.moderation_reviews (film_id, moderator_id, decision, private_notes, filmmaker_feedback, violation_category)
  values (p_film_id, v_uid, p_decision, v_private, v_feedback, v_category);

  insert into public.moderation_audit_logs (film_id, actor_id, action, previous_status, new_status, reason, metadata)
  values (
    p_film_id,
    v_uid,
    p_decision,
    f.moderation_status,
    p_decision,
    coalesce(v_reason, v_feedback),
    jsonb_build_object(
      'violation_category', v_category,
      'no_ai_policy_version', f.no_ai_policy_version,
      'no_ai_confirmed_at', f.no_ai_confirmed_at,
      'source_type', f.source_type
    )
  );

  if f.owner_id is not null then
    v_notification_type := case p_decision
      when 'approved' then 'submission_approved'
      when 'rejected' then 'submission_rejected'
      else 'changes_requested'
    end;
    v_title := case p_decision
      when 'approved' then 'Submission approved'
      when 'rejected' then 'Submission rejected'
      else 'Changes requested'
    end;
    v_body := case
      when p_decision = 'rejected' and v_category = 'ai_generated_visuals' then
        'Your film "' || f.title || '" is not eligible for publication because it was found to violate the No AI-Generated Visuals policy. Feedback: ' || coalesce(v_feedback, '')
      when p_decision = 'approved' then
        'Your film "' || f.title || '" was approved. It can now be published to the public catalogue by the moderation team.'
      when p_decision = 'rejected' then
        'Your film "' || f.title || '" was not accepted. Feedback: ' || coalesce(v_feedback, '')
      else
        'A moderator requested changes to "' || f.title || '". Feedback: ' || coalesce(v_feedback, '')
    end;
    insert into public.notifications (user_id, type, title, body, link_path, metadata)
    values (
      f.owner_id,
      v_notification_type,
      v_title,
      left(v_body, 1900),
      '/dashboard/films/' || p_film_id,
      jsonb_build_object('film_id', p_film_id, 'decision', p_decision, 'violation_category', v_category)
    );
  end if;
end;
$$;

create or replace function public.set_film_publication(
  p_film_id uuid,
  p_publish boolean,
  p_poster_public_path text default null,
  p_media_public jsonb default '{}'::jsonb
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  f public.films%rowtype;
  v_uid uuid := auth.uid();
  v_poster text := nullif(trim(coalesce(p_poster_public_path, '')), '');
  v_media jsonb := coalesce(p_media_public, '{}'::jsonb);
  v_orphan_media integer;
begin
  if not public.is_moderator() then
    raise exception 'moderator access required' using errcode = '42501';
  end if;

  select * into f from public.films where id = p_film_id for update;
  if not found then
    raise exception 'film not found' using errcode = 'P0002';
  end if;

  if p_publish then
    if f.moderation_status <> 'approved' then
      raise exception 'only approved films can be published' using errcode = '22023';
    end if;
    if f.publication_status = 'published' then
      raise exception 'this film is already published' using errcode = '22023';
    end if;
    if f.slug is null then
      raise exception 'the film needs a slug before publishing' using errcode = '22023';
    end if;
    if f.source_type = 'curated_open_license' and not exists (
      select 1 from public.curated_film_metadata cm where cm.film_id = p_film_id
    ) then
      raise exception 'curated licensing metadata is required before publishing' using errcode = '22023';
    end if;
    v_poster := coalesce(v_poster, f.poster_public_path);
    if v_poster is null then
      raise exception 'a public poster copy is required before publishing' using errcode = '22023';
    end if;

    perform set_config('app.privileged_op', 'on', true);
    update public.films
    set publication_status = 'published',
        published_at = coalesce(published_at, now()),
        poster_public_path = v_poster
    where id = p_film_id;

    update public.film_media m
    set public_path = v_media ->> m.id::text
    where m.film_id = p_film_id and v_media ? m.id::text;

    select count(*) into v_orphan_media
    from public.film_media m
    where m.film_id = p_film_id and (v_media ->> m.id::text) is null;
    if v_orphan_media > 0 then
      update public.film_media set public_path = null
      where film_id = p_film_id and not (v_media ? id::text);
    end if;
    perform set_config('app.privileged_op', '', true);

    insert into public.moderation_audit_logs (film_id, actor_id, action, previous_status, new_status)
    values (p_film_id, v_uid, 'published', f.publication_status, 'published');

    if f.owner_id is not null then
      insert into public.notifications (user_id, type, title, body, link_path, metadata)
      values (
        f.owner_id,
        'film_published',
        'Your film is now live',
        'Your film "' || f.title || '" has been published to the public Indie Society catalogue.',
        '/films/' || f.slug,
        jsonb_build_object('film_id', p_film_id, 'slug', f.slug)
      );
    end if;
  else
    if f.publication_status <> 'published' then
      raise exception 'this film is not published' using errcode = '22023';
    end if;

    perform set_config('app.privileged_op', 'on', true);
    update public.films
    set publication_status = 'unpublished',
        is_featured = false,
        featured_order = null,
        poster_public_path = null
    where id = p_film_id;
    update public.film_media set public_path = null where film_id = p_film_id;
    perform set_config('app.privileged_op', '', true);

    insert into public.moderation_audit_logs (film_id, actor_id, action, previous_status, new_status, reason)
    values (p_film_id, v_uid, 'unpublished', 'published', 'unpublished', nullif(trim(coalesce(p_media_public ->> '_reason', '')), ''));

    if f.owner_id is not null then
      insert into public.notifications (user_id, type, title, body, link_path, metadata)
      values (
        f.owner_id,
        'film_unpublished',
        'Your film was unpublished',
        'Your film "' || f.title || '" is no longer visible in the public catalogue. It remains in your dashboard.',
        '/dashboard/films/' || p_film_id,
        jsonb_build_object('film_id', p_film_id)
      );
    end if;
  end if;
end;
$$;
