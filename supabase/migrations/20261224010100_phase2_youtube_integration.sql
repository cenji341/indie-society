-- Indie Society Phase 2.0: secure YouTube OAuth credential storage and staff
-- upload/publication RPCs. OAuth credentials are server-only and never readable
-- by browser sessions.

create table if not exists public.youtube_oauth_credentials (
  channel_id text primary key,
  channel_title text not null check (char_length(channel_title) between 1 and 300),
  encrypted_access_token text not null,
  encrypted_refresh_token text not null,
  token_expires_at timestamptz not null,
  scopes text[] not null default '{}'::text[],
  connected_by uuid references public.profiles (id) on delete set null,
  connected_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  status text not null default 'active' check (status in ('active', 'revoked')),
  last_error text check (last_error is null or char_length(last_error) <= 1000)
);
alter table public.youtube_oauth_credentials enable row level security;
revoke all on public.youtube_oauth_credentials from public, anon, authenticated;
grant all on public.youtube_oauth_credentials to service_role;
drop trigger if exists youtube_oauth_credentials_set_updated_at on public.youtube_oauth_credentials;
create trigger youtube_oauth_credentials_set_updated_at
  before update on public.youtube_oauth_credentials
  for each row execute function public.set_updated_at();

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

create or replace function public.queue_youtube_upload(
  p_work_type text,
  p_film_id uuid,
  p_episode_id uuid,
  p_title text,
  p_description text,
  p_source_url text default null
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
begin
  if not public.is_moderator() then raise exception 'staff access required' using errcode = '42501'; end if;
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
  if not public.work_youtube_upload_allowed(p_work_type, p_film_id, p_episode_id) then
    raise exception 'an active current YouTube distribution authorization and approved work without an open dispute are required' using errcode = '22023';
  end if;
  if exists (
    select 1 from public.youtube_uploads u
    where u.status in ('queued', 'uploading', 'private_uploaded', 'ready_for_publication', 'publishing', 'published')
      and ((p_work_type = 'film' and u.film_id = p_film_id) or (p_work_type = 'episode' and u.episode_id = p_episode_id))
  ) then
    raise exception 'an active YouTube upload already exists for this work' using errcode = '23505';
  end if;
  if v_source is not null and (char_length(v_source) > 2048 or v_source !~ '^https://') then
    raise exception 'a valid https video source URL is required' using errcode = '22023';
  end if;

  insert into public.youtube_uploads (
    work_type, film_id, episode_id, series_id, owner_id, authorization_id, title, description,
    description_generated_at, source_url, status, visibility, queued_by
  ) values (
    p_work_type, p_film_id, p_episode_id, v_series_id, v_owner_id, v_auth_id, v_title, v_description,
    now(), v_source, 'queued', 'private', v_uid
  ) returning id into v_upload_id;

  insert into public.youtube_publication_events (upload_id, event_type, actor_id, metadata)
  values (v_upload_id, 'queued', v_uid, jsonb_build_object('work_type', p_work_type, 'film_id', p_film_id, 'episode_id', p_episode_id));
  insert into public.moderation_audit_logs (film_id, series_id, episode_id, actor_id, action, entity_type, metadata)
  values (p_film_id, v_series_id, p_episode_id, v_uid, 'youtube_queued',
    case when p_work_type = 'film' then 'film' else 'episode' end,
    jsonb_build_object('upload_id', v_upload_id, 'authorization_id', v_auth_id));
  return v_upload_id;
end;
$$;
revoke all on function public.queue_youtube_upload(text, uuid, uuid, text, text, text) from public;
grant execute on function public.queue_youtube_upload(text, uuid, uuid, text, text, text) to authenticated;

create or replace function public.update_youtube_upload_metadata(
  p_upload_id uuid, p_title text, p_description text
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  u public.youtube_uploads%rowtype;
  v_title text := nullif(trim(coalesce(p_title, '')), '');
  v_description text := coalesce(p_description, '');
begin
  if not public.is_moderator() then raise exception 'staff access required' using errcode = '42501'; end if;
  if v_title is null or char_length(v_title) > 200 then raise exception 'a video title is required' using errcode = '22023'; end if;
  if char_length(v_description) > 10000 then raise exception 'description is too long' using errcode = '22023'; end if;
  select * into u from public.youtube_uploads where id = p_upload_id for update;
  if not found then raise exception 'upload not found' using errcode = 'P0002'; end if;
  if u.status in ('uploading', 'publishing', 'removed') then
    raise exception 'metadata cannot be changed during an in-progress operation' using errcode = '22023';
  end if;
  update public.youtube_uploads
    set title = v_title, description = v_description, description_updated_by = v_uid,
        description_generated_at = coalesce(description_generated_at, now())
    where id = p_upload_id;
  insert into public.youtube_publication_events (upload_id, video_id, event_type, actor_id, metadata)
  values (p_upload_id, u.video_id, 'description_updated', v_uid, jsonb_build_object('title', v_title));
  insert into public.moderation_audit_logs (film_id, series_id, episode_id, actor_id, action, entity_type, metadata)
  values (u.film_id, u.series_id, u.episode_id, v_uid, 'youtube_metadata_updated',
    case when u.work_type = 'film' then 'film' else 'episode' end,
    jsonb_build_object('upload_id', p_upload_id));
end;
$$;
revoke all on function public.update_youtube_upload_metadata(uuid, text, text) from public;
grant execute on function public.update_youtube_upload_metadata(uuid, text, text) to authenticated;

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
