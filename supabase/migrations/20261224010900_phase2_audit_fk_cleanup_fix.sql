-- Fix audit-log immutability trigger so foreign-key ON DELETE SET NULL
-- maintenance is permitted for unchanged or nulled references (previous
-- condition rejected updates whenever both old and new actor/film/series/
-- episode ids were non-null, blocking deletion of test records/users).
-- Content remains immutable; only database/service-role maintenance may delete
-- rows (needed for test cleanup and owner maintenance); browser roles cannot.
create or replace function public.prevent_audit_log_mutation()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if tg_op = 'DELETE' then
    if current_user in ('postgres', 'service_role') or coalesce(auth.role(), '') = 'service_role' then
      return old;
    end if;
    raise exception 'audit log records are immutable' using errcode = '42501';
  end if;
  if tg_op = 'UPDATE'
     and new.id = old.id
     and new.action = old.action
     and new.previous_status is not distinct from old.previous_status
     and new.new_status is not distinct from old.new_status
     and new.reason is not distinct from old.reason
     and new.metadata = old.metadata
     and new.entity_type = old.entity_type
     and new.created_at = old.created_at
     and (new.film_id is null or new.film_id = old.film_id)
     and (new.series_id is null or new.series_id = old.series_id)
     and (new.episode_id is null or new.episode_id = old.episode_id)
     and (new.actor_id is null or new.actor_id = old.actor_id) then
    return new;
  end if;
  raise exception 'audit log records are immutable' using errcode = '42501';
end;
$$;
