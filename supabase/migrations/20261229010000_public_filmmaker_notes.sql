-- Public filmmaker notes are separate from private moderation notes.
alter table public.films add column if not exists filmmaker_note text
  check (filmmaker_note is null or char_length(filmmaker_note) <= 2000);

grant insert (filmmaker_note), update (filmmaker_note) on public.films to authenticated;

-- A revision affects the public note only after staff approve that revision.
-- Old pending revisions without the new key preserve the existing note.
create or replace function public.apply_approved_filmmaker_note()
returns trigger language plpgsql security definer set search_path = '' as $$
declare previous_privilege text;
begin
  if old.status = 'pending' and new.status = 'approved' and new.proposed_data ? 'filmmaker_note' then
    if jsonb_typeof(new.proposed_data -> 'filmmaker_note') <> 'string'
       or char_length(new.proposed_data ->> 'filmmaker_note') > 2000 then
      raise exception 'invalid filmmaker note' using errcode = '22023';
    end if;
    previous_privilege := coalesce(current_setting('app.privileged_op', true), '');
    perform set_config('app.privileged_op', 'on', true);
    update public.films set filmmaker_note = nullif(trim(new.proposed_data ->> 'filmmaker_note'), '')
      where id = new.film_id;
    perform set_config('app.privileged_op', previous_privilege, true);
  end if;
  return new;
end;
$$;
revoke all on function public.apply_approved_filmmaker_note() from public, anon, authenticated;
create trigger film_revision_apply_public_note after update of status on public.film_revisions
  for each row execute function public.apply_approved_filmmaker_note();
