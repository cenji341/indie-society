-- Fix public series/episode views: RLS policies on series child tables call
-- public.owns_series(), so anonymous read paths need EXECUTE permission on that
-- helper (it returns false for anon because auth.uid() is null). Without this,
-- PostgREST rejects published_series/published_episodes with 42501.
grant execute on function public.owns_series(uuid) to anon, service_role;
