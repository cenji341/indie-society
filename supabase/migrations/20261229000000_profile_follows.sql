-- All roles share the existing public profile. Never return auth records.
create function public.profile_available(member_id uuid)
returns boolean language sql stable security definer set search_path = ''
as $$
  select exists (
    select from public.profiles p join auth.users u on u.id = p.id
    where p.id = member_id and u.deleted_at is null
      and (u.banned_until is null or u.banned_until <= now())
  );
$$;
revoke all on function public.profile_available(uuid) from public;
grant execute on function public.profile_available(uuid) to anon, authenticated;

alter policy profiles_select_public on public.profiles
  using (public.profile_available(id) or public.is_moderator());

create table public.profile_follows (
  follower_id uuid not null default auth.uid() references public.profiles(id) on delete cascade,
  following_id uuid not null references public.profiles(id) on delete cascade,
  primary key (follower_id, following_id),
  check (follower_id <> following_id)
);
create index profile_follows_incoming on public.profile_follows(following_id, follower_id);
alter table public.profile_follows enable row level security;
revoke all on public.profile_follows from public, anon, authenticated;
grant select on public.profile_follows to anon, authenticated;
grant insert (following_id), delete on public.profile_follows to authenticated;

create policy public_connections on public.profile_follows for select to anon, authenticated
  using (public.profile_available(follower_id) and public.profile_available(following_id));
create policy follow_as_self on public.profile_follows for insert to authenticated
  with check (follower_id = (select auth.uid()) and public.profile_available(follower_id)
    and public.profile_available(following_id));
create policy unfollow_as_self on public.profile_follows for delete to authenticated
  using (follower_id = (select auth.uid()));

-- Bound directory reads and compute both directions in a single snapshot.
create function public.follow_summary(targets uuid[])
returns table (member_id uuid, followers bigint, following bigint, followed boolean)
language sql stable security invoker set search_path = ''
as $$
  select t.id,
    (select count(*) from public.profile_follows where following_id = t.id),
    (select count(*) from public.profile_follows where follower_id = t.id),
    exists (select from public.profile_follows where follower_id = auth.uid() and following_id = t.id)
  from unnest(targets[1:50]) t(id) where public.profile_available(t.id);
$$;
revoke all on function public.follow_summary(uuid[]) from public;
grant execute on function public.follow_summary(uuid[]) to anon, authenticated;
notify pgrst, 'reload schema';
