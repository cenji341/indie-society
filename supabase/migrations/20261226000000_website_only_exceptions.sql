-- Indie Society: admin-only website-only exceptions.
--
-- A website-only exception records that an administrator has documented the
-- creator's permission to feature a film or series (and its episodes) on the
-- Indie Society website using the existing approved external video source,
-- while YouTube channel distribution is blocked for that work.
--
-- Additive and backward compatible: existing works remain Standard, existing
-- upload records/publication history are never changed or deleted, and all
-- existing YouTube authorization, rights, moderation and publication checks
-- remain in force. Episodes inherit their parent series restriction and cannot
-- bypass it.

create table if not exists public.website_only_exceptions (
  id uuid primary key default gen_random_uuid(),
  work_type text not null check (work_type in ('film', 'series')),
  film_id uuid references public.films (id) on delete cascade,
  series_id uuid references public.series (id) on delete cascade,
  internal_note text not null check (char_length(btrim(internal_note)) between 5 and 2000),
  permission_reference text check (permission_reference is null or char_length(permission_reference) <= 1000),
  website_permission_documented boolean not null check (website_permission_documented = true),
  website_permission_details text not null
    check (char_length(btrim(website_permission_details)) between 5 and 4000),
  created_by uuid references public.profiles (id) on delete set null,
  updated_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  removed_by uuid references public.profiles (id) on delete set null,
  removed_at timestamptz,
  constraint website_only_exceptions_target_type check (
    (work_type = 'film' and film_id is not null and series_id is null)
    or (work_type = 'series' and series_id is not null and film_id is null)
  )
);

create unique index if not exists website_only_exceptions_one_active_film_idx
  on public.website_only_exceptions (film_id)
  where work_type = 'film' and removed_at is null;
create unique index if not exists website_only_exceptions_one_active_series_idx
  on public.website_only_exceptions (series_id)
  where work_type = 'series' and removed_at is null;
create index if not exists website_only_exceptions_active_idx
  on public.website_only_exceptions (work_type, created_at desc)
  where removed_at is null;

alter table public.website_only_exceptions enable row level security;
revoke all on public.website_only_exceptions from public, anon, authenticated;
grant select on public.website_only_exceptions to authenticated;
grant all on public.website_only_exceptions to service_role;

-- Staff can read exceptions (including the private internal note); only the
-- security-definer admin RPCs below can create, update or remove them.
create policy website_only_exceptions_select_staff on public.website_only_exceptions
  for select to authenticated using (public.is_moderator());

create trigger website_only_exceptions_set_updated_at
  before update on public.website_only_exceptions
  for each row execute function public.set_updated_at();

-- Mirrors the allowlist in lib/validation/urls.ts parseViewingVideo so direct
-- RPC callers cannot publish a website-only work with an arbitrary external
-- page, http URL, private host or malformed provider URL.
create or replace function public.viewing_video_url_allowed(p_url text)
returns boolean
language plpgsql
immutable
set search_path = ''
as $$
declare
  v_url text := btrim(coalesce(p_url, ''));
  v_match text[];
  v_host text;
  v_path text;
  v_query text;
  v_segments text[];
  v_count integer;
  v_found text;
  v_segment text;
  v_ext text;
begin
  if v_url = '' or char_length(v_url) > 2048 or v_url !~ '^https://' then
    return false;
  end if;
  if v_url ~ '^https://[^/@]*@' then
    return false;
  end if;
  v_match := regexp_match(v_url, '^https://([^/?#]+)([^?#]*)(\?[^#]*)?');
  if v_match is null then
    return false;
  end if;
  v_host := lower(v_match[1]);
  v_path := coalesce(v_match[2], '');
  v_query := coalesce(v_match[3], '');
  if v_host = '' or position('.' in v_host) = 0 then
    return false;
  end if;
  if v_host ~ '(^|\.)localhost$' or v_host ~ '\.local$'
     or v_host ~ '^127\.' or v_host ~ '^10\.' or v_host ~ '^192\.168\.'
     or v_host ~ '^172\.(1[6-9]|2[0-9]|3[01])\.'
     or v_host ~ '^0\.' or v_host ~ '^169\.254\.'
     or v_host in ('::1', '[::1]') then
    return false;
  end if;
  v_host := regexp_replace(v_host, '^www\.', '');
  v_host := regexp_replace(v_host, '^m\.', '');
  v_segments := array_remove(string_to_array(btrim(v_path, '/'), '/'), '');
  v_count := coalesce(array_length(v_segments, 1), 0);

  if v_host = 'youtu.be' then
    return v_count >= 1 and v_segments[1] ~ '^[A-Za-z0-9_-]{11}$';
  end if;
  if v_host in ('youtube.com', 'youtube-nocookie.com', 'music.youtube.com') then
    if v_path = '/watch' then
      return substring(v_query from '[?&]v=([A-Za-z0-9_-]{11})(&|$)') is not null;
    end if;
    if v_count >= 2 and v_segments[1] in ('shorts', 'embed', 'live') then
      return v_segments[2] ~ '^[A-Za-z0-9_-]{11}$';
    end if;
    return false;
  end if;
  if v_host = 'player.vimeo.com' then
    return v_count >= 2 and v_segments[1] = 'video' and v_segments[2] ~ '^[0-9]{6,12}$';
  end if;
  if v_host = 'vimeo.com' then
    if v_count = 0 then
      return false;
    end if;
    v_found := null;
    for i in reverse v_count..1 loop
      v_segment := v_segments[i];
      if v_segment ~ '^[0-9]+$' then
        v_found := v_segment;
        exit;
      end if;
    end loop;
    return coalesce(v_found is not null and v_found ~ '^[0-9]{6,12}$', false);
  end if;

  v_ext := coalesce(lower(substring(v_path from '\.([A-Za-z0-9]+)$')), '');
  return v_ext in ('mp4', 'webm', 'ogv');
end;
$$;
revoke all on function public.viewing_video_url_allowed(text) from public;
grant execute on function public.viewing_video_url_allowed(text) to authenticated, service_role;

create or replace function public.film_is_website_only(p_film_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.website_only_exceptions e
    where e.work_type = 'film'
      and e.film_id = p_film_id
      and e.removed_at is null
  );
$$;
revoke all on function public.film_is_website_only(uuid) from public;
grant execute on function public.film_is_website_only(uuid) to authenticated, service_role;

create or replace function public.series_is_website_only(p_series_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.website_only_exceptions e
    where e.work_type = 'series'
      and e.series_id = p_series_id
      and e.removed_at is null
  );
$$;
revoke all on function public.series_is_website_only(uuid) from public;
grant execute on function public.series_is_website_only(uuid) to authenticated, service_role;

create or replace function public.work_is_website_only(
  p_work_type text,
  p_film_id uuid,
  p_episode_id uuid
)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select case
    when p_work_type = 'film' and p_film_id is not null and p_episode_id is null then
      public.film_is_website_only(p_film_id)
    when p_work_type = 'episode' and p_episode_id is not null and p_film_id is null then
      exists (
        select 1
        from public.series_episodes ep
        join public.website_only_exceptions e
          on e.work_type = 'series'
         and e.series_id = ep.series_id
         and e.removed_at is null
        where ep.id = p_episode_id
      )
    else false
  end;
$$;
revoke all on function public.work_is_website_only(text, uuid, uuid) from public;
grant execute on function public.work_is_website_only(text, uuid, uuid) to authenticated, service_role;

create or replace function public.admin_set_website_only_exception(
  p_work_type text,
  p_film_id uuid,
  p_series_id uuid,
  p_internal_note text,
  p_permission_reference text,
  p_website_permission_documented boolean,
  p_website_permission_details text
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_note text := btrim(coalesce(p_internal_note, ''));
  v_reference text := nullif(btrim(coalesce(p_permission_reference, '')), '');
  v_details text := btrim(coalesce(p_website_permission_details, ''));
  v_existing public.website_only_exceptions%rowtype;
  v_id uuid;
  v_action text;
begin
  if not public.is_admin() then
    raise exception 'administrator access required' using errcode = '42501';
  end if;
  if p_work_type not in ('film', 'series') then
    raise exception 'website-only exceptions can only target a film or series' using errcode = '22023';
  end if;
  if p_work_type = 'film' then
    if p_film_id is null or p_series_id is not null then
      raise exception 'a film target is required' using errcode = '22023';
    end if;
    perform 1 from public.films where id = p_film_id for update;
    if not found then
      raise exception 'film not found' using errcode = 'P0002';
    end if;
  else
    if p_series_id is null or p_film_id is not null then
      raise exception 'a series target is required' using errcode = '22023';
    end if;
    perform 1 from public.series where id = p_series_id for update;
    if not found then
      raise exception 'series not found' using errcode = 'P0002';
    end if;
  end if;
  if char_length(v_note) < 5 or char_length(v_note) > 2000 then
    raise exception 'an internal note of 5 to 2000 characters is required' using errcode = '22023';
  end if;
  if v_reference is not null and char_length(v_reference) > 1000 then
    raise exception 'permission reference must be 1000 characters or fewer' using errcode = '22023';
  end if;
  if p_website_permission_documented is not true then
    raise exception 'documented website-feature permission must be confirmed' using errcode = '22023';
  end if;
  if char_length(v_details) < 5 or char_length(v_details) > 4000 then
    raise exception 'website-permission documentation of 5 to 4000 characters is required' using errcode = '22023';
  end if;

  if p_work_type = 'film' then
    select * into v_existing
    from public.website_only_exceptions
    where work_type = 'film' and film_id = p_film_id and removed_at is null
    for update;
  else
    select * into v_existing
    from public.website_only_exceptions
    where work_type = 'series' and series_id = p_series_id and removed_at is null
    for update;
  end if;

  if found then
    update public.website_only_exceptions
    set internal_note = v_note,
        permission_reference = v_reference,
        website_permission_documented = true,
        website_permission_details = v_details,
        updated_by = v_uid
    where id = v_existing.id
    returning id into v_id;
    v_action := 'website_only_exception_updated';
  else
    insert into public.website_only_exceptions (
      work_type, film_id, series_id, internal_note, permission_reference,
      website_permission_documented, website_permission_details, created_by, updated_by
    ) values (
      p_work_type, p_film_id, p_series_id, v_note, v_reference,
      true, v_details, v_uid, v_uid
    ) returning id into v_id;
    v_action := 'website_only_exception_created';
  end if;

  insert into public.moderation_audit_logs (
    film_id, series_id, episode_id, actor_id, action, previous_status, new_status, entity_type, metadata
  ) values (
    p_film_id, p_series_id, null, v_uid, v_action,
    case when v_existing.id is null then 'standard' else 'website_only' end,
    'website_only',
    p_work_type,
    jsonb_build_object(
      'exception_id', v_id,
      'work_type', p_work_type,
      'internal_note', v_note,
      'permission_reference', v_reference,
      'website_permission_documented', true,
      'website_permission_details', v_details,
      'previous_internal_note', v_existing.internal_note,
      'previous_permission_reference', v_existing.permission_reference,
      'previous_website_permission_details', v_existing.website_permission_details
    )
  );
  return v_id;
end;
$$;
revoke all on function public.admin_set_website_only_exception(text, uuid, uuid, text, text, boolean, text) from public;
grant execute on function public.admin_set_website_only_exception(text, uuid, uuid, text, text, boolean, text) to authenticated;

create or replace function public.admin_remove_website_only_exception(
  p_work_type text,
  p_film_id uuid,
  p_series_id uuid,
  p_reason text
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_reason text := nullif(btrim(coalesce(p_reason, '')), '');
  v_existing public.website_only_exceptions%rowtype;
begin
  if not public.is_admin() then
    raise exception 'administrator access required' using errcode = '42501';
  end if;
  if p_work_type not in ('film', 'series') then
    raise exception 'website-only exceptions can only target a film or series' using errcode = '22023';
  end if;
  if p_work_type = 'film' then
    if p_film_id is null or p_series_id is not null then
      raise exception 'a film target is required' using errcode = '22023';
    end if;
    select * into v_existing
    from public.website_only_exceptions
    where work_type = 'film' and film_id = p_film_id and removed_at is null
    for update;
  else
    if p_series_id is null or p_film_id is not null then
      raise exception 'a series target is required' using errcode = '22023';
    end if;
    select * into v_existing
    from public.website_only_exceptions
    where work_type = 'series' and series_id = p_series_id and removed_at is null
    for update;
  end if;
  if not found then
    raise exception 'no active website-only exception exists for this work' using errcode = 'P0002';
  end if;
  if v_reason is not null and char_length(v_reason) > 4000 then
    raise exception 'reason must be 4000 characters or fewer' using errcode = '22023';
  end if;

  update public.website_only_exceptions
  set removed_at = now(),
      removed_by = v_uid,
      updated_by = v_uid
  where id = v_existing.id;

  insert into public.moderation_audit_logs (
    film_id, series_id, episode_id, actor_id, action, previous_status, new_status, reason, entity_type, metadata
  ) values (
    p_film_id, p_series_id, null, v_uid, 'website_only_exception_removed',
    'website_only', 'standard', v_reason, p_work_type,
    jsonb_build_object(
      'exception_id', v_existing.id,
      'work_type', p_work_type,
      'internal_note', v_existing.internal_note,
      'permission_reference', v_existing.permission_reference,
      'website_permission_documented', v_existing.website_permission_documented,
      'website_permission_details', v_existing.website_permission_details
    )
  );
end;
$$;
revoke all on function public.admin_remove_website_only_exception(text, uuid, uuid, text) from public;
grant execute on function public.admin_remove_website_only_exception(text, uuid, uuid, text) to authenticated;

-- ---------------------------------------------------------------------------
-- Existing YouTube functions: website-only works are blocked from every
-- queue/prepare/confirm/link/verify/publish/automatic upload path. Existing
-- upload records and history remain intact; unpublish/removal transitions are
-- intentionally not blocked so staff can manually retire an existing embed.
-- ---------------------------------------------------------------------------

create or replace function public.work_youtube_upload_allowed(
  p_work_type text,
  p_film_id uuid,
  p_episode_id uuid
)
returns boolean
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_ok boolean := false;
begin
  if p_work_type = 'film' and p_film_id is not null and p_episode_id is null then
    select exists (
      select 1
      from public.films f
      join public.distribution_authorizations a
        on a.work_type = 'film' and a.film_id = f.id and a.status = 'active'
      where f.id = p_film_id
        and f.owner_id is not null
        and f.moderation_status = 'approved'
        and a.user_id = f.owner_id
        and a.checkbox_1_accepted and a.checkbox_2_accepted
        and a.agreement_version = public.current_distribution_agreement_version()
        and not public.work_is_website_only('film', f.id, null)
        and not exists (
          select 1 from public.distribution_removal_requests r
          where r.work_type = 'film' and r.film_id = f.id
            and r.status in ('open', 'under_review') and r.scope in ('youtube_only', 'both')
        )
    ) into v_ok;
  elsif p_work_type = 'episode' and p_episode_id is not null and p_film_id is null then
    select exists (
      select 1
      from public.series_episodes e
      join public.series s on s.id = e.series_id
      join public.distribution_authorizations a
        on a.work_type = 'episode' and a.episode_id = e.id and a.status = 'active'
      where e.id = p_episode_id
        and s.owner_id is not null
        and e.moderation_status = 'approved'
        and a.user_id = s.owner_id
        and a.checkbox_1_accepted and a.checkbox_2_accepted
        and a.agreement_version = public.current_distribution_agreement_version()
        and not public.work_is_website_only('episode', null, e.id)
        and not exists (
          select 1 from public.distribution_removal_requests r
          where r.work_type = 'episode' and r.episode_id = e.id
            and r.status in ('open', 'under_review') and r.scope in ('youtube_only', 'both')
        )
    ) into v_ok;
  end if;
  return coalesce(v_ok, false);
end;
$$;
revoke all on function public.work_youtube_upload_allowed(text, uuid, uuid) from public;
grant execute on function public.work_youtube_upload_allowed(text, uuid, uuid) to authenticated, service_role;

create or replace function public._queue_youtube_upload_record(
  p_work_type text,
  p_film_id uuid,
  p_episode_id uuid,
  p_title text,
  p_description text,
  p_source_url text,
  p_rights_confirmed boolean,
  p_upload_method text,
  p_require_rights_confirmation boolean
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_title text := nullif(trim(coalesce(p_title, '')), '');
  v_description text := coalesce(p_description, '');
  v_owner_id uuid;
  v_series_id uuid;
  v_work_title text;
  v_source text := nullif(trim(coalesce(p_source_url, '')), '');
  v_auth_id uuid;
  v_upload_id uuid;
  v_rights_confirmed boolean := p_rights_confirmed is true;
begin
  if not public.is_moderator() then raise exception 'staff access required' using errcode = '42501'; end if;
  if p_require_rights_confirmation and not v_rights_confirmed then
    raise exception 'staff confirmation of rights review is required' using errcode = '22023';
  end if;
  if p_upload_method not in ('manual', 'automatic') then
    raise exception 'invalid YouTube upload method' using errcode = '22023';
  end if;
  if p_upload_method = 'automatic' and not v_rights_confirmed then
    raise exception 'staff confirmation of rights review is required' using errcode = '22023';
  end if;
  if v_title is null or char_length(v_title) > 200 then raise exception 'a video title is required' using errcode = '22023'; end if;
  if char_length(v_description) > 10000 then raise exception 'description is too long' using errcode = '22023'; end if;
  if p_work_type = 'film' and p_film_id is not null and p_episode_id is null then
    select f.owner_id, f.title, coalesce(v_source, f.viewing_url)
      into v_owner_id, v_work_title, v_source
    from public.films f where f.id = p_film_id;
    select a.id into v_auth_id from public.distribution_authorizations a
      where a.work_type = 'film' and a.film_id = p_film_id and a.status = 'active'
      order by a.accepted_at desc limit 1;
  elsif p_work_type = 'episode' and p_episode_id is not null and p_film_id is null then
    select s.owner_id, e.title, e.series_id, coalesce(v_source, e.viewing_url)
      into v_owner_id, v_work_title, v_series_id, v_source
    from public.series_episodes e join public.series s on s.id = e.series_id
    where e.id = p_episode_id;
    select a.id into v_auth_id from public.distribution_authorizations a
      where a.work_type = 'episode' and a.episode_id = p_episode_id and a.status = 'active'
      order by a.accepted_at desc limit 1;
  else
    raise exception 'invalid work target' using errcode = '22023';
  end if;
  if v_work_title is null then raise exception 'work not found' using errcode = 'P0002'; end if;
  if public.work_is_website_only(p_work_type, p_film_id, p_episode_id) then
    raise exception 'this work has an active website-only exception; YouTube uploads are blocked' using errcode = '22023';
  end if;
  if not public.work_youtube_upload_allowed(p_work_type, p_film_id, p_episode_id) then
    raise exception 'an active current YouTube distribution authorization and approved work without an open dispute are required' using errcode = '22023';
  end if;
  if v_auth_id is null then
    raise exception 'active YouTube distribution authorization evidence was not found' using errcode = '22023';
  end if;
  if exists (
    select 1 from public.youtube_uploads u
    where u.status in ('queued', 'uploading', 'private_uploaded', 'ready_for_publication', 'publishing', 'published')
      and ((p_work_type = 'film' and u.film_id = p_film_id) or (p_work_type = 'episode' and u.episode_id = p_episode_id))
  ) then
    raise exception 'an active YouTube upload already exists for this work' using errcode = '23505';
  end if;
  if p_upload_method = 'manual' and v_source is null then
    raise exception 'an authorized https video source URL is required for manual upload' using errcode = '22023';
  end if;
  if v_source is not null and (char_length(v_source) > 2048 or v_source !~ '^https://') then
    raise exception 'a valid https video source URL is required' using errcode = '22023';
  end if;

  insert into public.youtube_uploads (
    work_type, film_id, episode_id, series_id, owner_id, authorization_id, title, description,
    description_generated_at, source_url, status, visibility, upload_method,
    rights_approved_by, rights_approved_at, queued_by
  ) values (
    p_work_type, p_film_id, p_episode_id, v_series_id, v_owner_id, v_auth_id, v_title, v_description,
    now(), v_source, 'queued', 'private', p_upload_method,
    case when v_rights_confirmed then v_uid else null end,
    case when v_rights_confirmed then now() else null end,
    v_uid
  ) returning id into v_upload_id;

  insert into public.youtube_publication_events (upload_id, event_type, actor_id, metadata)
  values (v_upload_id, case when v_rights_confirmed then 'queued' else 'prepared' end, v_uid, jsonb_build_object(
    'work_type', p_work_type, 'film_id', p_film_id, 'episode_id', p_episode_id,
    'upload_method', p_upload_method, 'rights_confirmed', v_rights_confirmed,
    'rights_confirmed_by', case when v_rights_confirmed then v_uid else null end,
    'prepared_without_rights_confirmation', not v_rights_confirmed
  ));
  insert into public.moderation_audit_logs (film_id, series_id, episode_id, actor_id, action, entity_type, metadata)
  values (p_film_id, v_series_id, p_episode_id, v_uid,
    case when v_rights_confirmed then 'youtube_queued' else 'youtube_prepared' end,
    case when p_work_type = 'film' then 'film' else 'episode' end,
    jsonb_build_object(
      'upload_id', v_upload_id,
      'authorization_id', v_auth_id,
      'upload_method', p_upload_method,
      'rights_confirmed', v_rights_confirmed,
      'rights_approved_by', case when v_rights_confirmed then v_uid else null end
    ));
  return v_upload_id;
end;
$$;
revoke all on function public._queue_youtube_upload_record(text, uuid, uuid, text, text, text, boolean, text, boolean) from public, anon, authenticated;

create or replace function public.confirm_manual_youtube_rights(p_upload_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  u public.youtube_uploads%rowtype;
begin
  if not public.is_moderator() then raise exception 'staff access required' using errcode = '42501'; end if;
  select * into u from public.youtube_uploads where id = p_upload_id for update;
  if not found then raise exception 'upload not found' using errcode = 'P0002'; end if;
  if u.upload_method <> 'manual' then
    raise exception 'this upload record is not a manual YouTube upload' using errcode = '22023';
  end if;
  if u.status <> 'queued' then
    raise exception 'only a prepared manual upload awaiting rights review can be confirmed' using errcode = '22023';
  end if;
  if u.rights_approved_by is not null or u.rights_approved_at is not null then
    raise exception 'staff rights approval is already recorded for this upload' using errcode = '22023';
  end if;
  if public.work_is_website_only(u.work_type, u.film_id, u.episode_id) then
    raise exception 'this work has an active website-only exception; staff rights confirmation is blocked' using errcode = '22023';
  end if;
  if not public.work_youtube_upload_allowed(u.work_type, u.film_id, u.episode_id) then
    raise exception 'active current authorization, approval and no open dispute are required' using errcode = '22023';
  end if;

  update public.youtube_uploads
    set rights_approved_by = v_uid,
        rights_approved_at = now(),
        upload_error = null
    where id = p_upload_id;

  insert into public.youtube_publication_events (upload_id, video_id, event_type, actor_id, metadata)
  values (p_upload_id, u.video_id, 'rights_confirmed', v_uid, jsonb_build_object(
    'from_status', u.status, 'to_status', u.status, 'upload_method', 'manual', 'rights_confirmed_by', v_uid
  ));
  insert into public.moderation_audit_logs (film_id, series_id, episode_id, actor_id, action, previous_status, new_status, entity_type, metadata)
  values (u.film_id, u.series_id, u.episode_id, v_uid, 'youtube_rights_confirmed', u.status, u.status,
    case when u.work_type = 'film' then 'film' else 'episode' end,
    jsonb_build_object('upload_id', p_upload_id, 'authorization_id', u.authorization_id, 'upload_method', 'manual'));
end;
$$;
revoke all on function public.confirm_manual_youtube_rights(uuid) from public;
grant execute on function public.confirm_manual_youtube_rights(uuid) to authenticated;

create or replace function public.link_manual_youtube_upload(
  p_upload_id uuid,
  p_video_id text,
  p_video_url text,
  p_channel_id text,
  p_privacy_status text
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  u public.youtube_uploads%rowtype;
  v_video_id text := nullif(trim(coalesce(p_video_id, '')), '');
  v_video_url text := nullif(trim(coalesce(p_video_url, '')), '');
  v_channel_id text := nullif(trim(coalesce(p_channel_id, '')), '');
  v_privacy text := nullif(trim(coalesce(p_privacy_status, '')), '');
  v_official_channel_id text;
begin
  if not public.is_moderator() then raise exception 'staff access required' using errcode = '42501'; end if;
  select * into u from public.youtube_uploads where id = p_upload_id for update;
  if not found then raise exception 'upload not found' using errcode = 'P0002'; end if;
  if u.upload_method <> 'manual' then
    raise exception 'this upload record is not a manual YouTube upload' using errcode = '22023';
  end if;
  if u.status not in ('queued', 'failed', 'ready_for_publication', 'unpublished') then
    raise exception 'a manual YouTube URL cannot be linked while upload status is %', u.status using errcode = '22023';
  end if;
  if u.rights_approved_by is null or u.rights_approved_at is null then
    raise exception 'staff rights approval must be recorded before linking an official upload' using errcode = '22023';
  end if;
  if public.work_is_website_only(u.work_type, u.film_id, u.episode_id) then
    raise exception 'this work has an active website-only exception; linking a YouTube upload is blocked' using errcode = '22023';
  end if;
  if not public.work_youtube_upload_allowed(u.work_type, u.film_id, u.episode_id) then
    raise exception 'active current authorization, approval and no open dispute are required' using errcode = '22023';
  end if;
  if v_video_id is null or v_video_id !~ '^[A-Za-z0-9_-]{6,40}$' then
    raise exception 'a valid YouTube video id is required' using errcode = '22023';
  end if;
  if v_video_url is null or v_video_url !~ '^https://www\.youtube\.com/watch\?v=[A-Za-z0-9_-]{6,40}$' then
    raise exception 'a valid official YouTube watch URL is required' using errcode = '22023';
  end if;
  if v_channel_id is null or char_length(v_channel_id) > 100 then
    raise exception 'a verified channel id is required' using errcode = '22023';
  end if;
  if v_privacy not in ('private', 'unlisted', 'public') then
    raise exception 'invalid YouTube privacy status' using errcode = '22023';
  end if;

  select nullif(value ->> 'channel_id', '') into v_official_channel_id
  from public.site_settings where key = 'youtube_channel';
  if v_official_channel_id is null then
    raise exception 'the official Indie Society YouTube channel is not connected' using errcode = '22023';
  end if;
  if v_channel_id <> v_official_channel_id then
    raise exception 'the video does not belong to the official Indie Society YouTube channel' using errcode = '22023';
  end if;

  update public.youtube_uploads
    set video_id = v_video_id,
        video_url = v_video_url,
        channel_id = v_channel_id,
        channel_verified = true,
        channel_verified_at = now(),
        last_verified_at = now(),
        youtube_privacy_status = v_privacy,
        visibility = v_privacy,
        status = 'ready_for_publication',
        uploaded_at = coalesce(uploaded_at, now()),
        locked_at = null,
        upload_error = null
    where id = p_upload_id;

  insert into public.youtube_publication_events (upload_id, video_id, event_type, actor_id, metadata)
  values (p_upload_id, v_video_id, 'manual_linked', v_uid, jsonb_build_object(
    'from_status', u.status, 'to_status', 'ready_for_publication',
    'video_id', v_video_id, 'channel_id', v_channel_id, 'privacy_status', v_privacy,
    'upload_method', 'manual'
  ));
  insert into public.moderation_audit_logs (film_id, series_id, episode_id, actor_id, action, previous_status, new_status, entity_type, metadata)
  values (u.film_id, u.series_id, u.episode_id, v_uid, 'youtube_manual_linked', u.status, 'ready_for_publication',
    case when u.work_type = 'film' then 'film' else 'episode' end,
    jsonb_build_object('upload_id', p_upload_id, 'video_id', v_video_id, 'channel_id', v_channel_id, 'privacy_status', v_privacy));
end;
$$;
revoke all on function public.link_manual_youtube_upload(uuid, text, text, text, text) from public;
grant execute on function public.link_manual_youtube_upload(uuid, text, text, text, text) to authenticated;

create or replace function public.verify_manual_youtube_upload(
  p_upload_id uuid,
  p_channel_id text,
  p_privacy_status text
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  u public.youtube_uploads%rowtype;
  v_channel_id text := nullif(trim(coalesce(p_channel_id, '')), '');
  v_privacy text := nullif(trim(coalesce(p_privacy_status, '')), '');
  v_official_channel_id text;
begin
  if not public.is_moderator() then raise exception 'staff access required' using errcode = '42501'; end if;
  select * into u from public.youtube_uploads where id = p_upload_id for update;
  if not found then raise exception 'upload not found' using errcode = 'P0002'; end if;
  if u.upload_method <> 'manual' then
    raise exception 'this upload record is not a manual YouTube upload' using errcode = '22023';
  end if;
  if u.status not in ('ready_for_publication', 'published', 'unpublished') then
    raise exception 'this manual upload has no linked video to verify' using errcode = '22023';
  end if;
  if public.work_is_website_only(u.work_type, u.film_id, u.episode_id) then
    raise exception 'this work has an active website-only exception; YouTube verification is blocked' using errcode = '22023';
  end if;
  if v_channel_id is null or v_channel_id <> coalesce(u.channel_id, '') then
    raise exception 'the verified channel does not match the linked official upload' using errcode = '22023';
  end if;
  if v_privacy not in ('private', 'unlisted', 'public') then
    raise exception 'invalid YouTube privacy status' using errcode = '22023';
  end if;
  select nullif(value ->> 'channel_id', '') into v_official_channel_id
  from public.site_settings where key = 'youtube_channel';
  if v_official_channel_id is null or v_channel_id <> v_official_channel_id then
    raise exception 'the video does not belong to the official Indie Society YouTube channel' using errcode = '22023';
  end if;
  update public.youtube_uploads
    set channel_verified = true,
        channel_verified_at = now(),
        last_verified_at = now(),
        youtube_privacy_status = v_privacy,
        visibility = case when u.status = 'published' then 'public' else v_privacy end,
        upload_error = null
    where id = p_upload_id;
  insert into public.moderation_audit_logs (film_id, series_id, episode_id, actor_id, action, previous_status, new_status, entity_type, metadata)
  values (u.film_id, u.series_id, u.episode_id, v_uid, 'youtube_manual_verified', u.status, u.status,
    case when u.work_type = 'film' then 'film' else 'episode' end,
    jsonb_build_object('upload_id', p_upload_id, 'video_id', u.video_id, 'channel_id', v_channel_id, 'privacy_status', v_privacy));
end;
$$;
revoke all on function public.verify_manual_youtube_upload(uuid, text, text) from public;
grant execute on function public.verify_manual_youtube_upload(uuid, text, text) to authenticated;

create or replace function public.publish_manual_youtube_upload(p_upload_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  u public.youtube_uploads%rowtype;
begin
  if not public.is_moderator() then raise exception 'staff access required' using errcode = '42501'; end if;
  select * into u from public.youtube_uploads where id = p_upload_id for update;
  if not found then raise exception 'upload not found' using errcode = 'P0002'; end if;
  if u.upload_method <> 'manual' then
    raise exception 'this upload record is not a manual YouTube upload' using errcode = '22023';
  end if;
  if u.status not in ('ready_for_publication', 'unpublished') then
    raise exception 'only a verified manual upload ready for publication can be published' using errcode = '22023';
  end if;
  if u.video_id is null or u.video_url is null then
    raise exception 'verify and link the official YouTube URL first' using errcode = '22023';
  end if;
  if not u.channel_verified then
    raise exception 'official channel ownership must be verified first' using errcode = '22023';
  end if;
  if u.youtube_privacy_status is distinct from 'public' then
    raise exception 'set the video to Public in YouTube Studio and verify again before publishing' using errcode = '22023';
  end if;
  if u.rights_approved_by is null or u.rights_approved_at is null then
    raise exception 'staff rights approval must be recorded before publication' using errcode = '22023';
  end if;
  if public.work_is_website_only(u.work_type, u.film_id, u.episode_id) then
    raise exception 'this work has an active website-only exception; YouTube publication is blocked' using errcode = '22023';
  end if;
  if not public.work_youtube_upload_allowed(u.work_type, u.film_id, u.episode_id) then
    raise exception 'active current authorization, approval and no open dispute are required' using errcode = '22023';
  end if;

  update public.youtube_uploads
    set status = 'published',
        visibility = 'public',
        published_at = coalesce(published_at, now()),
        locked_at = null,
        upload_error = null
    where id = p_upload_id;

  insert into public.youtube_publication_events (upload_id, video_id, event_type, actor_id, metadata)
  values (p_upload_id, u.video_id, 'published', v_uid, jsonb_build_object(
    'from_status', u.status, 'to_status', 'published', 'upload_method', 'manual', 'video_id', u.video_id
  ));
  insert into public.moderation_audit_logs (film_id, series_id, episode_id, actor_id, action, previous_status, new_status, entity_type, metadata)
  values (u.film_id, u.series_id, u.episode_id, v_uid, 'youtube_manual_published', u.status, 'published',
    case when u.work_type = 'film' then 'film' else 'episode' end,
    jsonb_build_object('upload_id', p_upload_id, 'video_id', u.video_id, 'upload_method', 'manual'));
end;
$$;
revoke all on function public.publish_manual_youtube_upload(uuid) from public;
grant execute on function public.publish_manual_youtube_upload(uuid) to authenticated;

create or replace function public.mark_youtube_upload_state(
  p_upload_id uuid,
  p_expected_status text,
  p_new_status text,
  p_video_id text default null,
  p_video_url text default null,
  p_error text default null,
  p_channel_id text default null
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  u public.youtube_uploads%rowtype;
  v_video_id text := nullif(trim(coalesce(p_video_id, '')), '');
  v_video_url text := nullif(trim(coalesce(p_video_url, '')), '');
  v_error text := nullif(left(trim(coalesce(p_error, '')), 2000), '');
  v_event_type text;
  v_allowed boolean := false;
begin
  if not public.is_moderator() then raise exception 'staff access required' using errcode = '42501'; end if;
  select * into u from public.youtube_uploads where id = p_upload_id for update;
  if not found then raise exception 'upload not found' using errcode = 'P0002'; end if;
  if u.status <> p_expected_status then
    raise exception 'upload status changed; refresh and try again' using errcode = '22023';
  end if;
  v_allowed := case
    when u.status = 'queued' and p_new_status in ('uploading', 'failed', 'removal_requested') then true
    when u.status = 'uploading' and p_new_status in ('private_uploaded', 'failed') then true
    when u.status = 'private_uploaded' and p_new_status in ('ready_for_publication', 'failed', 'unpublished', 'removal_requested') then true
    when u.status = 'ready_for_publication' and p_new_status in ('publishing', 'failed', 'unpublished', 'removal_requested') then true
    when u.status = 'publishing' and p_new_status in ('published', 'failed') then true
    when u.status = 'published' and p_new_status in ('unpublished', 'removal_requested') then true
    when u.status = 'failed' and p_new_status in ('uploading', 'queued', 'removal_requested') then true
    when u.status = 'unpublished' and p_new_status in ('removal_requested', 'removed') then true
    when u.status = 'removal_requested' and p_new_status in ('removed', 'unpublished') then true
    else false
  end;
  if not v_allowed then
    raise exception 'invalid YouTube upload status transition from % to %', u.status, p_new_status using errcode = '22023';
  end if;

  if p_new_status in ('uploading', 'ready_for_publication', 'publishing', 'published')
     and public.work_is_website_only(u.work_type, u.film_id, u.episode_id) then
    raise exception 'this work has an active website-only exception; YouTube upload and publication are blocked' using errcode = '22023';
  end if;

  if p_new_status in ('uploading', 'published') then
    if not public.work_youtube_upload_allowed(u.work_type, u.film_id, u.episode_id) then
      raise exception 'active current authorization, approval and no open dispute are required' using errcode = '22023';
    end if;
  end if;

  if p_new_status = 'uploading' then
    update public.youtube_uploads
      set status = 'uploading', attempts = attempts + 1, locked_at = now(), upload_error = null,
          channel_id = coalesce(nullif(trim(coalesce(p_channel_id, '')), ''), channel_id)
      where id = p_upload_id;
    v_event_type := case when u.status = 'failed' then 'retry' else 'upload_started' end;
  elsif p_new_status = 'private_uploaded' then
    if v_video_id is null or v_video_id !~ '^[A-Za-z0-9_-]{6,40}$' then
      raise exception 'a valid YouTube video id is required' using errcode = '22023';
    end if;
    update public.youtube_uploads
      set status = 'private_uploaded', video_id = v_video_id,
          video_url = coalesce(v_video_url, 'https://www.youtube.com/watch?v=' || v_video_id),
          visibility = 'private', uploaded_at = now(), locked_at = null, upload_error = null
      where id = p_upload_id;
    v_event_type := 'uploaded_private';
  elsif p_new_status = 'ready_for_publication' then
    if u.video_id is null then raise exception 'a private YouTube upload is required first' using errcode = '22023'; end if;
    update public.youtube_uploads set status = 'ready_for_publication', locked_at = null, upload_error = null where id = p_upload_id;
    v_event_type := 'ready_for_publication';
  elsif p_new_status = 'publishing' then
    if u.video_id is null then raise exception 'a private YouTube upload is required first' using errcode = '22023'; end if;
    update public.youtube_uploads set status = 'publishing', locked_at = now(), upload_error = null where id = p_upload_id;
    v_event_type := 'publishing';
  elsif p_new_status = 'published' then
    if u.video_id is null then raise exception 'a private YouTube upload is required first' using errcode = '22023'; end if;
    update public.youtube_uploads
      set status = 'published', visibility = 'public', published_at = coalesce(published_at, now()),
          locked_at = null, upload_error = null
      where id = p_upload_id;
    v_event_type := 'published';
  elsif p_new_status = 'failed' then
    update public.youtube_uploads set status = 'failed', upload_error = coalesce(v_error, 'YouTube operation failed'), locked_at = null where id = p_upload_id;
    v_event_type := 'failed';
  elsif p_new_status = 'unpublished' then
    update public.youtube_uploads set status = 'unpublished', visibility = 'private', unpublished_at = now(), locked_at = null where id = p_upload_id;
    v_event_type := 'unpublished';
  elsif p_new_status = 'removal_requested' then
    update public.youtube_uploads set status = 'removal_requested', upload_error = coalesce(v_error, 'Removal requested and awaiting YouTube confirmation') where id = p_upload_id;
    v_event_type := 'removal_requested';
  elsif p_new_status = 'removed' then
    update public.youtube_uploads set status = 'removed', visibility = 'private', unpublished_at = now(), locked_at = null where id = p_upload_id;
    v_event_type := 'removed';
  elsif p_new_status = 'queued' then
    update public.youtube_uploads set status = 'queued', upload_error = null, locked_at = null where id = p_upload_id;
    v_event_type := 'queued';
  else
    raise exception 'unsupported YouTube upload state' using errcode = '22023';
  end if;

  insert into public.youtube_publication_events (upload_id, video_id, event_type, actor_id, metadata)
  values (p_upload_id, coalesce(v_video_id, u.video_id), v_event_type, v_uid,
    jsonb_build_object('from_status', u.status, 'to_status', p_new_status, 'error', v_error));
  insert into public.moderation_audit_logs (film_id, series_id, episode_id, actor_id, action, previous_status, new_status, entity_type, metadata)
  values (u.film_id, u.series_id, u.episode_id, v_uid, 'youtube_' || p_new_status, u.status, p_new_status,
    case when u.work_type = 'film' then 'film' else 'episode' end,
    jsonb_build_object('upload_id', p_upload_id, 'video_id', coalesce(v_video_id, u.video_id), 'error', v_error));
end;
$$;
revoke all on function public.mark_youtube_upload_state(uuid, text, text, text, text, text, text) from public;
grant execute on function public.mark_youtube_upload_state(uuid, text, text, text, text, text, text) to authenticated;

-- ---------------------------------------------------------------------------
-- Publication guards: for website-only works only, require documented
-- website-feature permission and a valid external video source (parseViewingVideo
-- allowlist mirrored by viewing_video_url_allowed). Standard publication
-- behavior is unchanged.
-- ---------------------------------------------------------------------------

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
    if f.ai_visual_use is null or f.ai_confirmed_at is null then
      raise exception 'the Human-Created Film Policy AI-use disclosure is required before this film can be published' using errcode = '22023';
    end if;
    if f.ai_policy_version is distinct from public.current_human_created_film_policy_version() then
      raise exception 'the Human-Created Film Policy has been updated; the filmmaker must confirm a current AI-use disclosure before publication' using errcode = '22023';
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
    if public.film_is_website_only(p_film_id) then
      if not exists (
        select 1 from public.website_only_exceptions e
        where e.work_type = 'film' and e.film_id = p_film_id and e.removed_at is null
          and e.website_permission_documented
          and char_length(btrim(e.website_permission_details)) >= 5
      ) then
        raise exception 'website-only publishing requires documented website-feature permission' using errcode = '22023';
      end if;
      if public.viewing_video_url_allowed(f.viewing_url) is not true then
        raise exception 'website-only publishing requires a valid https external video viewing source (YouTube, Vimeo or direct video file)' using errcode = '22023';
      end if;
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

    insert into public.moderation_audit_logs (film_id, actor_id, action, previous_status, new_status, metadata)
    values (p_film_id, v_uid, 'published', f.publication_status, 'published',
      jsonb_build_object('ai_visual_use', f.ai_visual_use, 'ai_policy_version', f.ai_policy_version));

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
revoke all on function public.set_film_publication(uuid, boolean, text, jsonb) from public;
grant execute on function public.set_film_publication(uuid, boolean, text, jsonb) to authenticated;

create or replace function public.set_series_publication(
  p_series_id uuid, p_publish boolean,
  p_poster_public_path text default null, p_backdrop_public_path text default null,
  p_episode_thumbs jsonb default '{}'::jsonb
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  s public.series%rowtype;
  v_poster text := nullif(trim(coalesce(p_poster_public_path, '')), '');
  v_backdrop text := nullif(trim(coalesce(p_backdrop_public_path, '')), '');
  v_thumbs jsonb := coalesce(p_episode_thumbs, '{}'::jsonb);
  v_approved integer;
  e public.series_episodes%rowtype;
  v_thumb text;
begin
  if not public.is_moderator() then raise exception 'moderator access required' using errcode = '42501'; end if;
  select * into s from public.series where id = p_series_id for update;
  if not found then raise exception 'series not found' using errcode = 'P0002'; end if;
  if p_publish then
    if s.moderation_status <> 'approved' then raise exception 'only approved series can be published' using errcode = '22023'; end if;
    if s.publication_status = 'published' then raise exception 'this series is already published' using errcode = '22023'; end if;
    if s.slug is null then raise exception 'the series needs a slug before publishing' using errcode = '22023'; end if;
    v_poster := coalesce(v_poster, s.poster_public_path);
    if v_poster is null then raise exception 'a public poster copy is required before publishing' using errcode = '22023'; end if;
    select count(*) into v_approved from public.series_episodes where series_id = p_series_id and moderation_status = 'approved';
    if v_approved < 1 then raise exception 'at least one approved episode is required before publishing' using errcode = '22023'; end if;
    if public.series_is_website_only(p_series_id) then
      if not exists (
        select 1 from public.website_only_exceptions ex
        where ex.work_type = 'series' and ex.series_id = p_series_id and ex.removed_at is null
          and ex.website_permission_documented
          and char_length(btrim(ex.website_permission_details)) >= 5
      ) then
        raise exception 'website-only publishing requires documented website-feature permission' using errcode = '22023';
      end if;
      for e in select * from public.series_episodes where series_id = p_series_id and moderation_status = 'approved' loop
        if public.viewing_video_url_allowed(e.viewing_url) is not true then
          raise exception 'website-only publishing requires a valid https external video source for every approved episode (invalid source: %)', e.title using errcode = '22023';
        end if;
      end loop;
    end if;
    for e in select * from public.series_episodes where series_id = p_series_id and moderation_status = 'approved' loop
      v_thumb := nullif(trim(coalesce(v_thumbs ->> e.id::text, '')), '');
      if v_thumb is null then
        raise exception 'public thumbnail copies are required for all approved episodes before publishing' using errcode = '22023';
      end if;
    end loop;
    perform set_config('app.privileged_op', 'on', true);
    update public.series set publication_status = 'published', published_at = coalesce(published_at, now()),
      poster_public_path = v_poster, backdrop_public_path = coalesce(v_backdrop, backdrop_public_path)
      where id = p_series_id;
    for e in select * from public.series_episodes where series_id = p_series_id and moderation_status = 'approved' loop
      update public.series_episodes set publication_status = 'published',
        published_at = coalesce(published_at, now()),
        thumbnail_public_path = nullif(trim(coalesce(v_thumbs ->> e.id::text, '')), '')
        where id = e.id;
    end loop;
    perform set_config('app.privileged_op', '', true);
    insert into public.moderation_audit_logs (series_id, actor_id, action, previous_status, new_status, entity_type)
    values (p_series_id, v_uid, 'published', 'unpublished', 'published', 'series');
    insert into public.notifications (user_id, type, title, body, link_path, metadata)
    values (s.owner_id, 'film_published', 'Your series is now live',
      'Your series "' || s.title || '" has been published to the public Indie Society catalogue.',
      '/series/' || s.slug, jsonb_build_object('series_id', p_series_id, 'slug', s.slug));
  else
    if s.publication_status <> 'published' then raise exception 'this series is not published' using errcode = '22023'; end if;
    perform set_config('app.privileged_op', 'on', true);
    update public.series set publication_status = 'unpublished', is_featured = false, featured_order = null,
      poster_public_path = null, backdrop_public_path = null where id = p_series_id;
    update public.series_episodes set publication_status = 'unpublished', thumbnail_public_path = null
      where series_id = p_series_id;
    perform set_config('app.privileged_op', '', true);
    insert into public.moderation_audit_logs (series_id, actor_id, action, previous_status, new_status, entity_type)
    values (p_series_id, v_uid, 'unpublished', 'published', 'unpublished', 'series');
    insert into public.notifications (user_id, type, title, body, link_path, metadata)
    values (s.owner_id, 'film_unpublished', 'Your series was unpublished',
      'Your series "' || s.title || '" is no longer visible in the public catalogue.',
      '/dashboard/series/' || p_series_id, jsonb_build_object('series_id', p_series_id));
  end if;
end;
$$;
revoke all on function public.set_series_publication(uuid, boolean, text, text, jsonb) from public;
grant execute on function public.set_series_publication(uuid, boolean, text, text, jsonb) to authenticated;

create or replace function public.set_episode_publication(
  p_episode_id uuid, p_publish boolean, p_thumbnail_public_path text default null
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  e public.series_episodes%rowtype;
  s public.series%rowtype;
  v_thumb text := nullif(trim(coalesce(p_thumbnail_public_path, '')), '');
begin
  if not public.is_moderator() then raise exception 'moderator access required' using errcode = '42501'; end if;
  select * into e from public.series_episodes where id = p_episode_id for update;
  if not found then raise exception 'episode not found' using errcode = 'P0002'; end if;
  select * into s from public.series where id = e.series_id;
  if p_publish then
    if e.moderation_status <> 'approved' then raise exception 'only approved episodes can be published' using errcode = '22023'; end if;
    if s.moderation_status <> 'approved' or s.publication_status <> 'published' then
      raise exception 'the series must be approved and published before publishing episodes' using errcode = '22023';
    end if;
    if e.publication_status = 'published' then raise exception 'this episode is already published' using errcode = '22023'; end if;
    if public.series_is_website_only(s.id) then
      if not exists (
        select 1 from public.website_only_exceptions ex
        where ex.work_type = 'series' and ex.series_id = s.id and ex.removed_at is null
          and ex.website_permission_documented
          and char_length(btrim(ex.website_permission_details)) >= 5
      ) then
        raise exception 'website-only publishing requires documented website-feature permission for the series' using errcode = '22023';
      end if;
      if public.viewing_video_url_allowed(e.viewing_url) is not true then
        raise exception 'website-only publishing requires a valid https external video source for this episode' using errcode = '22023';
      end if;
    end if;
    v_thumb := coalesce(v_thumb, e.thumbnail_public_path);
    if v_thumb is null then raise exception 'a public episode thumbnail is required before publishing' using errcode = '22023'; end if;
    perform set_config('app.privileged_op', 'on', true);
    update public.series_episodes set publication_status = 'published', published_at = coalesce(published_at, now()),
      thumbnail_public_path = v_thumb where id = p_episode_id;
    perform set_config('app.privileged_op', '', true);
    insert into public.moderation_audit_logs (series_id, episode_id, actor_id, action, previous_status, new_status, entity_type)
    values (s.id, p_episode_id, v_uid, 'published', 'unpublished', 'published', 'episode');
    insert into public.notifications (user_id, type, title, body, link_path, metadata)
    values (s.owner_id, 'film_published', 'Your episode is now live',
      'Your episode "' || e.title || '" has been published.', '/series/' || s.slug,
      jsonb_build_object('series_id', s.id, 'episode_id', p_episode_id));
  else
    if e.publication_status <> 'published' then raise exception 'this episode is not published' using errcode = '22023'; end if;
    perform set_config('app.privileged_op', 'on', true);
    update public.series_episodes set publication_status = 'unpublished', thumbnail_public_path = null where id = p_episode_id;
    perform set_config('app.privileged_op', '', true);
    insert into public.moderation_audit_logs (series_id, episode_id, actor_id, action, previous_status, new_status, entity_type)
    values (s.id, p_episode_id, v_uid, 'unpublished', 'published', 'unpublished', 'episode');
    insert into public.notifications (user_id, type, title, body, link_path, metadata)
    values (s.owner_id, 'film_unpublished', 'Your episode was unpublished',
      'Your episode "' || e.title || '" is no longer publicly visible.', '/dashboard/series/' || s.id,
      jsonb_build_object('series_id', s.id, 'episode_id', p_episode_id));
  end if;
end;
$$;
revoke all on function public.set_episode_publication(uuid, boolean, text) from public;
grant execute on function public.set_episode_publication(uuid, boolean, text) to authenticated;
