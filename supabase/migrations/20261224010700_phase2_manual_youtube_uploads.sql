-- Indie Society Phase 2.0 manual-first YouTube launch workflow.
-- Manual uploads through YouTube Studio share the same approval, mandatory
-- authorization evidence, rights review, attribution, upload records,
-- publication view and removal workflow as automatic uploads. Automatic
-- uploads remain intact and are gated server-side by a feature flag.

alter table public.youtube_uploads
  add column if not exists upload_method text not null default 'automatic'
    check (upload_method in ('manual', 'automatic')),
  add column if not exists rights_approved_by uuid references public.profiles (id) on delete set null,
  add column if not exists rights_approved_at timestamptz,
  add column if not exists channel_verified boolean not null default false,
  add column if not exists channel_verified_at timestamptz,
  add column if not exists youtube_privacy_status text
    check (youtube_privacy_status is null or youtube_privacy_status in ('private', 'unlisted', 'public')),
  add column if not exists last_verified_at timestamptz;

-- Track the additional manual-link event alongside existing publication events.
alter table public.youtube_publication_events
  drop constraint if exists youtube_publication_events_event_type_check;
alter table public.youtube_publication_events
  add constraint youtube_publication_events_event_type_check check (event_type in (
    'queued', 'upload_started', 'uploaded_private', 'ready_for_publication', 'publishing', 'published',
    'unpublished', 'failed', 'retry', 'description_updated', 'removal_requested', 'removed', 'visibility_changed',
    'manual_linked'
  ));

-- Shared internal creator/staff queue implementation. Both public wrappers
-- require explicit staff rights-review confirmation and record who approved it.
create or replace function public._queue_youtube_upload_record(
  p_work_type text,
  p_film_id uuid,
  p_episode_id uuid,
  p_title text,
  p_description text,
  p_source_url text,
  p_rights_confirmed boolean,
  p_upload_method text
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
  if p_rights_confirmed is not true then
    raise exception 'staff confirmation of rights review is required' using errcode = '22023';
  end if;
  if p_upload_method not in ('manual', 'automatic') then
    raise exception 'invalid YouTube upload method' using errcode = '22023';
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
    v_uid, now(), v_uid
  ) returning id into v_upload_id;

  insert into public.youtube_publication_events (upload_id, event_type, actor_id, metadata)
  values (v_upload_id, 'queued', v_uid, jsonb_build_object(
    'work_type', p_work_type, 'film_id', p_film_id, 'episode_id', p_episode_id,
    'upload_method', p_upload_method, 'rights_confirmed_by', v_uid
  ));
  insert into public.moderation_audit_logs (film_id, series_id, episode_id, actor_id, action, entity_type, metadata)
  values (p_film_id, v_series_id, p_episode_id, v_uid, 'youtube_queued',
    case when p_work_type = 'film' then 'film' else 'episode' end,
    jsonb_build_object('upload_id', v_upload_id, 'authorization_id', v_auth_id, 'upload_method', p_upload_method, 'rights_approved_by', v_uid));
  return v_upload_id;
end;
$$;
revoke all on function public._queue_youtube_upload_record(text, uuid, uuid, text, text, text, boolean, text) from public, anon, authenticated;

drop function if exists public.queue_youtube_upload(text, uuid, uuid, text, text, text);
create or replace function public.queue_youtube_upload(
  p_work_type text,
  p_film_id uuid,
  p_episode_id uuid,
  p_title text,
  p_description text,
  p_source_url text,
  p_rights_confirmed boolean
)
returns uuid
language sql
security definer
set search_path = ''
as $$
  select public._queue_youtube_upload_record(
    p_work_type, p_film_id, p_episode_id, p_title, p_description, p_source_url, p_rights_confirmed, 'automatic'
  );
$$;
revoke all on function public.queue_youtube_upload(text, uuid, uuid, text, text, text, boolean) from public;
grant execute on function public.queue_youtube_upload(text, uuid, uuid, text, text, text, boolean) to authenticated;

create or replace function public.queue_manual_youtube_upload(
  p_work_type text,
  p_film_id uuid,
  p_episode_id uuid,
  p_title text,
  p_description text,
  p_source_url text,
  p_rights_confirmed boolean
)
returns uuid
language sql
security definer
set search_path = ''
as $$
  select public._queue_youtube_upload_record(
    p_work_type, p_film_id, p_episode_id, p_title, p_description, p_source_url, p_rights_confirmed, 'manual'
  );
$$;
revoke all on function public.queue_manual_youtube_upload(text, uuid, uuid, text, text, text, boolean) from public;
grant execute on function public.queue_manual_youtube_upload(text, uuid, uuid, text, text, text, boolean) to authenticated;

-- Records a staff-verified official channel video URL for a manual upload.
-- The server action verifies ownership through the YouTube Data API using the
-- connected official channel OAuth token before calling this RPC; the database
-- additionally checks the channel id matches the stored official channel.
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

-- Refreshes ownership/visibility verification before explicit manual
-- publication or when staff want to re-check the video's YouTube status.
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

-- Explicit publication of a verified manual official upload on Indie Society.
-- Requires a public YouTube video, verified official channel ownership, current
-- authorization and staff rights approval already recorded on the upload.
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
