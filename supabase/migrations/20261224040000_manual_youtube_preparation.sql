-- Indie Society Phase 2.0 follow-up: prepare manual YouTube Studio uploads
-- without falsely recording staff rights approval. Prepared records appear in
-- the existing manual upload queue with title/description/source access, but
-- linking and publication remain blocked until a staff member explicitly
-- confirms the rights review.
--
-- Existing queue_manual_youtube_upload / queue_youtube_upload behavior is
-- preserved: both still require p_rights_confirmed = true.

alter table public.youtube_publication_events
  drop constraint if exists youtube_publication_events_event_type_check;
alter table public.youtube_publication_events
  add constraint youtube_publication_events_event_type_check check (event_type in (
    'queued', 'upload_started', 'uploaded_private', 'ready_for_publication', 'publishing', 'published',
    'unpublished', 'failed', 'retry', 'description_updated', 'removal_requested', 'removed', 'visibility_changed',
    'manual_linked', 'prepared', 'rights_confirmed'
  ));

drop function if exists public.queue_youtube_upload(text, uuid, uuid, text, text, text, boolean);
drop function if exists public.queue_manual_youtube_upload(text, uuid, uuid, text, text, text, boolean);
drop function if exists public._queue_youtube_upload_record(text, uuid, uuid, text, text, text, boolean, text);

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
    p_work_type, p_film_id, p_episode_id, p_title, p_description, p_source_url, p_rights_confirmed, 'automatic', true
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
    p_work_type, p_film_id, p_episode_id, p_title, p_description, p_source_url, p_rights_confirmed, 'manual', true
  );
$$;
revoke all on function public.queue_manual_youtube_upload(text, uuid, uuid, text, text, text, boolean) from public;
grant execute on function public.queue_manual_youtube_upload(text, uuid, uuid, text, text, text, boolean) to authenticated;

-- Prepare a manual upload record (title, description, source access) while
-- explicitly leaving staff rights approval unrecorded.
create or replace function public.prepare_manual_youtube_upload(
  p_work_type text,
  p_film_id uuid,
  p_episode_id uuid,
  p_title text,
  p_description text,
  p_source_url text
)
returns uuid
language sql
security definer
set search_path = ''
as $$
  select public._queue_youtube_upload_record(
    p_work_type, p_film_id, p_episode_id, p_title, p_description, p_source_url, false, 'manual', false
  );
$$;
revoke all on function public.prepare_manual_youtube_upload(text, uuid, uuid, text, text, text) from public;
grant execute on function public.prepare_manual_youtube_upload(text, uuid, uuid, text, text, text) to authenticated;

-- Explicitly record staff rights review for a prepared manual upload. This is
-- the only path that sets rights_approved_by/rights_approved_at after
-- preparation; linking and publication require those fields.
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
