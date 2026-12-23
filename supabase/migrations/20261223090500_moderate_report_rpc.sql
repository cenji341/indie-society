-- Indie Society Phase 1 - moderator report workflow RPC
-- Updates a report, records an audit entry and notifies the reporter atomically.
-- Report details remain visible only to the reporter and moderators.

create or replace function public.moderate_report(
  p_report_id uuid,
  p_status text,
  p_notes text default null
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  r public.reports%rowtype;
  v_uid uuid := auth.uid();
  v_notes text := nullif(trim(coalesce(p_notes, '')), '');
begin
  if not public.is_moderator() then
    raise exception 'moderator access required' using errcode = '42501';
  end if;
  if p_status not in ('open', 'under_review', 'resolved', 'dismissed') then
    raise exception 'invalid report status' using errcode = '22023';
  end if;

  select * into r from public.reports where id = p_report_id for update;
  if not found then
    raise exception 'report not found' using errcode = 'P0002';
  end if;
  if p_status in ('resolved', 'dismissed') and v_notes is null then
    raise exception 'add a short resolution note before closing a report' using errcode = '22023';
  end if;

  update public.reports
  set status = p_status,
      resolution_notes = v_notes,
      handled_by = v_uid
  where id = p_report_id;

  insert into public.moderation_audit_logs (film_id, actor_id, action, previous_status, new_status, reason, metadata)
  values (
    case when r.target_type = 'film' then r.target_id else null end,
    v_uid,
    'report_' || p_status,
    r.status,
    p_status,
    v_notes,
    jsonb_build_object('report_id', r.id, 'target_type', r.target_type, 'target_id', r.target_id)
  );

  insert into public.notifications (user_id, type, title, body, link_path, metadata)
  values (
    r.reporter_id,
    'report_updated',
    'Update on your report',
    'A moderator has updated the status of your report to: ' || replace(p_status, '_', ' ') || '. Thank you for helping keep Indie Society safe.',
    '/dashboard',
    jsonb_build_object('report_id', r.id)
  );
end;
$$;

revoke all on function public.moderate_report(uuid, text, text) from public;
grant execute on function public.moderate_report(uuid, text, text) to authenticated;
