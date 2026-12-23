-- Fix: allow foreign-key ON DELETE SET NULL actions on the immutable audit log
-- (film_id and/or actor_id nulled by the database) while still blocking every
-- user-initiated update or delete.

create or replace function public.prevent_audit_log_mutation()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if tg_op = 'UPDATE'
     and (new.film_id is distinct from old.film_id or new.actor_id is distinct from old.actor_id)
     and (new.film_id is not distinct from old.film_id or (old.film_id is not null and new.film_id is null))
     and (new.actor_id is not distinct from old.actor_id or (old.actor_id is not null and new.actor_id is null))
     and new.id = old.id
     and new.action = old.action
     and new.previous_status is not distinct from old.previous_status
     and new.new_status is not distinct from old.new_status
     and new.reason is not distinct from old.reason
     and new.metadata = old.metadata
     and new.created_at = old.created_at then
    -- Foreign-key SET NULL maintenance only; no content may change.
    return new;
  end if;
  raise exception 'audit log records are immutable' using errcode = '42501';
end;
$$;
