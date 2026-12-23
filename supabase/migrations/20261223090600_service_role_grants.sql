-- Indie Society Phase 1 - service_role grants
-- The hosted project had no default DML grants for service_role. Server-side
-- trusted operations (moderation RPCs, storage maintenance, test harness) rely
-- on the standard Supabase service_role privileges. The service_role key is
-- never exposed to the browser.

grant usage on schema public to service_role;
grant all privileges on all tables in schema public to service_role;
grant all privileges on all sequences in schema public to service_role;
grant all privileges on all routines in schema public to service_role;

alter default privileges in schema public grant all on tables to service_role;
alter default privileges in schema public grant all on sequences to service_role;
alter default privileges in schema public grant all on routines to service_role;
