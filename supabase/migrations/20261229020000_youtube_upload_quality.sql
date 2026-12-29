-- Additive YouTube upload quality verification records.
--
-- Stores the verified source resolution, uploaded file resolution and YouTube
-- playback resolution for each upload, and requires staff to record a passing
-- quality verification before a manual upload can be published as the official
-- Indie Society embed. Existing upload rows remain valid with NULL quality
-- fields; only new publication transitions require the quality record.

alter table public.youtube_uploads
  add column if not exists source_resolution text,
  add column if not exists uploaded_resolution text,
  add column if not exists verified_playback_resolution text,
  add column if not exists quality_metadata jsonb not null default '{}'::jsonb,
  add column if not exists quality_recorded_by uuid references public.profiles(id) on delete set null,
  add column if not exists quality_recorded_at timestamptz;

comment on column public.youtube_uploads.source_resolution is
  'Highest available source resolution/frame rate verified before upload (for example 1920x1080 @ 30fps).';
comment on column public.youtube_uploads.uploaded_resolution is
  'Actual uploaded file resolution/frame rate verified with FFprobe/FFmpeg.';
comment on column public.youtube_uploads.verified_playback_resolution is
  'Highest YouTube playback resolution verified after processing and before publication.';
comment on column public.youtube_uploads.quality_metadata is
  'Staff-only structured quality check evidence (source/download/upload/playback checks, audio, duration, integrity).';

create or replace function public.record_youtube_upload_quality(
  p_upload_id uuid,
  p_source_resolution text,
  p_uploaded_resolution text,
  p_verified_playback_resolution text,
  p_quality_metadata jsonb default '{}'::jsonb
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  u public.youtube_uploads%rowtype;
  v_source text := nullif(trim(coalesce(p_source_resolution, '')), '');
  v_uploaded text := nullif(trim(coalesce(p_uploaded_resolution, '')), '');
  v_playback text := nullif(trim(coalesce(p_verified_playback_resolution, '')), '');
  v_meta jsonb := coalesce(p_quality_metadata, '{}'::jsonb);
begin
  if not public.is_moderator() then raise exception 'staff access required' using errcode = '42501'; end if;
  select * into u from public.youtube_uploads where id = p_upload_id for update;
  if not found then raise exception 'upload not found' using errcode = 'P0002'; end if;
  if u.status in ('uploading', 'publishing', 'removed') then
    raise exception 'quality verification cannot be recorded during an in-progress or removed state' using errcode = '22023';
  end if;
  if v_source is null or char_length(v_source) > 120 then
    raise exception 'a source resolution is required' using errcode = '22023';
  end if;
  if v_uploaded is null or char_length(v_uploaded) > 120 then
    raise exception 'an uploaded resolution is required' using errcode = '22023';
  end if;
  if v_playback is null or char_length(v_playback) > 120 then
    raise exception 'a verified YouTube playback resolution is required' using errcode = '22023';
  end if;
  if jsonb_typeof(v_meta) <> 'object' or pg_column_size(v_meta) > 20000 then
    raise exception 'quality metadata must be a small JSON object' using errcode = '22023';
  end if;

  update public.youtube_uploads
    set source_resolution = v_source,
        uploaded_resolution = v_uploaded,
        verified_playback_resolution = v_playback,
        quality_metadata = v_meta,
        quality_recorded_by = v_uid,
        quality_recorded_at = now(),
        upload_error = null
    where id = p_upload_id;

  insert into public.moderation_audit_logs (film_id, series_id, episode_id, actor_id, action, entity_type, metadata)
  values (u.film_id, u.series_id, u.episode_id, v_uid, 'youtube_quality_recorded',
    case when u.work_type = 'film' then 'film' else 'episode' end,
    jsonb_build_object(
      'upload_id', p_upload_id,
      'source_resolution', v_source,
      'uploaded_resolution', v_uploaded,
      'verified_playback_resolution', v_playback
    ));
end;
$$;

revoke all on function public.record_youtube_upload_quality(uuid, text, text, text, jsonb) from public;
grant execute on function public.record_youtube_upload_quality(uuid, text, text, text, jsonb) to authenticated;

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
  if u.quality_recorded_at is null
     or u.source_resolution is null
     or u.uploaded_resolution is null
     or u.verified_playback_resolution is null then
    raise exception 'record source, uploaded and verified YouTube playback quality before publication' using errcode = '22023';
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
