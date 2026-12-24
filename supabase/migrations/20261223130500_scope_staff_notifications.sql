-- Scope the staff new-submission alert to filmmaker submissions only.
-- Curated open-licensed imports (owner_id null, handled by administrators)
-- must not generate extra notifications.
create or replace function public.notify_staff_new_submission()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.moderation_status = 'pending_review'
     and new.owner_id is not null
     and coalesce(new.source_type, 'filmmaker_submission') = 'filmmaker_submission'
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
      and p.id <> new.owner_id;
  end if;
  return new;
end;
$$;

revoke all on function public.notify_staff_new_submission() from public;
