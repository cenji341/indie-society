-- YouTube OAuth connection monitoring fields + safe recovery from a transient
-- publication API failure without forcing staff to re-upload the private video.
alter table public.youtube_oauth_credentials
  add column if not exists last_token_refresh_at timestamptz,
  add column if not exists token_refresh_count integer not null default 0,
  add column if not exists last_api_success_at timestamptz,
  add column if not exists last_api_operation text,
  add column if not exists last_api_error text check (last_api_error is null or char_length(last_api_error) <= 1000),
  add column if not exists last_api_error_at timestamptz;

create or replace function public.revert_youtube_publication_error(
  p_upload_id uuid,
  p_error text
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  u public.youtube_uploads%rowtype;
  v_error text := nullif(left(trim(coalesce(p_error, '')), 2000), '');
begin
  if not public.is_moderator() then raise exception 'staff access required' using errcode = '42501'; end if;
  select * into u from public.youtube_uploads where id = p_upload_id for update;
  if not found then raise exception 'upload not found' using errcode = 'P0002'; end if;
  if u.status <> 'publishing' then
    raise exception 'upload is not currently publishing' using errcode = '22023';
  end if;
  update public.youtube_uploads
    set status = 'ready_for_publication', locked_at = null,
        upload_error = coalesce(v_error, 'Publication failed; upload remains private')
    where id = p_upload_id;
  insert into public.youtube_publication_events (upload_id, video_id, event_type, actor_id, metadata)
  values (p_upload_id, u.video_id, 'failed', v_uid,
    jsonb_build_object('from_status', 'publishing', 'to_status', 'ready_for_publication', 'error', v_error));
  insert into public.moderation_audit_logs (film_id, series_id, episode_id, actor_id, action, previous_status, new_status, entity_type, metadata)
  values (u.film_id, u.series_id, u.episode_id, v_uid, 'youtube_publication_failed', 'publishing', 'ready_for_publication',
    case when u.work_type = 'film' then 'film' else 'episode' end,
    jsonb_build_object('upload_id', p_upload_id, 'video_id', u.video_id, 'error', v_error));
end;
$$;
revoke all on function public.revert_youtube_publication_error(uuid, text) from public;
grant execute on function public.revert_youtube_publication_error(uuid, text) to authenticated;
