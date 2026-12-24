-- Notify active staff (moderators/admins) in-app and by email when a filmmaker
-- submits a film for review. Only notification metadata is queued (film title
-- and admin review link); no private moderation notes or unrelated user data
-- are disclosed.

alter table public.notifications drop constraint if exists notifications_type_check;
alter table public.notifications
  add constraint notifications_type_check check (
    type in (
      'submission_received', 'submission_approved', 'changes_requested', 'submission_rejected',
      'film_published', 'film_unpublished', 'revision_approved', 'revision_rejected',
      'report_updated', 'role_changed', 'staff_new_submission'
    )
  );

alter table public.email_outbox drop constraint if exists email_outbox_type_check;
alter table public.email_outbox
  add constraint email_outbox_type_check check (
    type in (
      'submission_received', 'changes_requested', 'submission_approved', 'submission_rejected',
      'film_published', 'film_unpublished', 'revision_approved', 'revision_rejected',
      'report_updated', 'role_changed', 'staff_new_submission'
    )
  );

create or replace function public.enqueue_notification_email()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_email text;
  v_enabled boolean;
begin
  if new.type not in (
    'submission_received', 'changes_requested', 'submission_approved', 'submission_rejected',
    'film_published', 'film_unpublished', 'revision_approved', 'revision_rejected',
    'report_updated', 'role_changed', 'staff_new_submission'
  ) then
    return new;
  end if;

  select u.email, coalesce(p.email_notifications_enabled, true)
    into v_email, v_enabled
  from auth.users u
  left join public.profiles p on p.id = u.id
  where u.id = new.user_id;

  if v_email is null or position('@' in v_email) < 2 then
    return new;
  end if;
  if not coalesce(v_enabled, true) then
    return new;
  end if;

  insert into public.email_outbox (
    user_id, notification_id, recipient_email, type, title, body, link_path
  )
  values (
    new.user_id,
    new.id,
    left(lower(trim(v_email)), 254),
    new.type,
    left(new.title, 200),
    left(coalesce(new.body, ''), 2000),
    new.link_path
  )
  on conflict (notification_id) do nothing;

  return new;
end;
$$;

revoke all on function public.enqueue_notification_email() from public;
drop trigger if exists notifications_enqueue_email on public.notifications;
create trigger notifications_enqueue_email
  after insert on public.notifications
  for each row execute function public.enqueue_notification_email();

create or replace function public.notify_staff_new_submission()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.moderation_status = 'pending_review'
     and (tg_op = 'INSERT' or old.moderation_status is distinct from 'pending_review') then
    insert into public.notifications (user_id, type, title, body, link_path, metadata)
    select
      p.id,
      'staff_new_submission',
      'New film submitted for review',
      'A film ("' || left(new.title, 150) || '") was submitted and is waiting in the moderation queue.',
      '/admin/submissions/' || new.id::text,
      jsonb_build_object('film_id', new.id)
    from public.profiles p
    where p.role in ('moderator', 'admin')
      and (new.owner_id is null or p.id <> new.owner_id);
  end if;
  return new;
end;
$$;

revoke all on function public.notify_staff_new_submission() from public;
drop trigger if exists films_notify_staff_new_submission on public.films;
create trigger films_notify_staff_new_submission
  after update of moderation_status on public.films
  for each row execute function public.notify_staff_new_submission();
