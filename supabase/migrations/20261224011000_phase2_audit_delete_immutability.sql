-- Restore strict DELETE immutability for audit logs (including service_role):
-- the FK nulling fix in 10900 must permit ON DELETE SET NULL maintenance only,
-- while audit rows remain non-deletable via API roles. Test/owner maintenance
-- purges require a controlled database-owner maintenance operation outside
-- normal application roles.
create or replace function public.prevent_audit_log_mutation()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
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
