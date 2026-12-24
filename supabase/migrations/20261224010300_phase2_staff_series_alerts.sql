-- Staff in-app/email alerts when a creator submits a series or a new episode.
create or replace function public.notify_staff_new_series_submission()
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
      'New series submitted for review',
      'A series ("' || left(new.title, 150) || '") was submitted and is waiting in the moderation queue.',
      '/admin/series/' || new.id::text,
      jsonb_build_object('series_id', new.id)
    from public.profiles p
    where p.role in ('moderator', 'admin')
      and p.id <> new.owner_id;
  end if;
  return new;
end;
$$;
revoke all on function public.notify_staff_new_series_submission() from public;
drop trigger if exists series_notify_staff_new_submission on public.series;
create trigger series_notify_staff_new_submission
  after update of moderation_status on public.series
  for each row execute function public.notify_staff_new_series_submission();

create or replace function public.notify_staff_new_episode_submission()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  s public.series%rowtype;
begin
  if new.moderation_status = 'pending_review'
     and (tg_op = 'INSERT' or old.moderation_status is distinct from 'pending_review') then
    select * into s from public.series where id = new.series_id;
    -- During initial series submission the series alert covers all newly submitted episodes.
    if found and s.moderation_status = 'pending_review' then
      return new;
    end if;
    if found then
      insert into public.notifications (user_id, type, title, body, link_path, metadata)
      select
        p.id,
        'staff_new_submission',
        'New episode submitted for review',
        'An episode ("' || left(new.title, 150) || '") of "' || left(s.title, 150) || '" was submitted and is waiting in the moderation queue.',
        '/admin/series/' || s.id::text,
        jsonb_build_object('series_id', s.id, 'episode_id', new.id)
      from public.profiles p
      where p.role in ('moderator', 'admin')
        and p.id <> s.owner_id;
    end if;
  end if;
  return new;
end;
$$;
revoke all on function public.notify_staff_new_episode_submission() from public;
drop trigger if exists episodes_notify_staff_new_submission on public.series_episodes;
create trigger episodes_notify_staff_new_submission
  after update of moderation_status on public.series_episodes
  for each row execute function public.notify_staff_new_episode_submission();
