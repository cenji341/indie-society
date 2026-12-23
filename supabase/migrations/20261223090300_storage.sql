-- Indie Society Phase 1 - storage buckets and object policies
--
-- Privacy model:
--   submission-media : PRIVATE. Raw filmmaker uploads (posters + stills) live here.
--                      Readable only by the owner and moderators/admins.
--   film-posters     : PUBLIC. Copies are created only when a moderator publishes
--   film-stills        an approved film. Removed again on unpublish.
--   avatars          : PUBLIC. Each account writes only inside its own folder.

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values
  ('avatars', 'avatars', true, 5242880, array['image/jpeg', 'image/png', 'image/webp']),
  ('submission-media', 'submission-media', false, 10485760, array['image/jpeg', 'image/png', 'image/webp']),
  ('film-posters', 'film-posters', true, 10485760, array['image/jpeg', 'image/png', 'image/webp']),
  ('film-stills', 'film-stills', true, 10485760, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do update
  set public = excluded.public,
      file_size_limit = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;

-- Start from a clean policy slate for these buckets.
drop policy if exists "avatars_read" on storage.objects;
drop policy if exists "avatars_insert_own" on storage.objects;
drop policy if exists "avatars_update_own" on storage.objects;
drop policy if exists "avatars_delete_own" on storage.objects;
drop policy if exists "submission_media_select_owner_or_staff" on storage.objects;
drop policy if exists "submission_media_insert_own" on storage.objects;
drop policy if exists "submission_media_update_own" on storage.objects;
drop policy if exists "submission_media_delete_own" on storage.objects;
drop policy if exists "public_film_media_read" on storage.objects;
drop policy if exists "public_film_media_insert_staff" on storage.objects;
drop policy if exists "public_film_media_update_staff" on storage.objects;
drop policy if exists "public_film_media_delete_staff" on storage.objects;

-- Avatars -------------------------------------------------------------------
create policy "avatars_read" on storage.objects
  for select to anon, authenticated
  using (bucket_id = 'avatars');

create policy "avatars_insert_own" on storage.objects
  for insert to authenticated
  with check (
    bucket_id = 'avatars'
    and (storage.foldername(name))[1] = auth.uid()::text
    and lower(name) ~ '\.(jpg|jpeg|png|webp)$'
  );

create policy "avatars_update_own" on storage.objects
  for update to authenticated
  using (bucket_id = 'avatars' and (storage.foldername(name))[1] = auth.uid()::text)
  with check (bucket_id = 'avatars' and (storage.foldername(name))[1] = auth.uid()::text);

create policy "avatars_delete_own" on storage.objects
  for delete to authenticated
  using (bucket_id = 'avatars' and (storage.foldername(name))[1] = auth.uid()::text);

-- Private submission media ---------------------------------------------------
create policy "submission_media_select_owner_or_staff" on storage.objects
  for select to authenticated
  using (
    bucket_id = 'submission-media'
    and (
      (storage.foldername(name))[1] = auth.uid()::text
      or public.is_moderator()
    )
  );

create policy "submission_media_insert_own" on storage.objects
  for insert to authenticated
  with check (
    bucket_id = 'submission-media'
    and (storage.foldername(name))[1] = auth.uid()::text
    and public.is_filmmaker_account()
    and lower(name) ~ '\.(jpg|jpeg|png|webp)$'
  );

create policy "submission_media_update_own" on storage.objects
  for update to authenticated
  using (bucket_id = 'submission-media' and (storage.foldername(name))[1] = auth.uid()::text)
  with check (bucket_id = 'submission-media' and (storage.foldername(name))[1] = auth.uid()::text);

create policy "submission_media_delete_own" on storage.objects
  for delete to authenticated
  using (bucket_id = 'submission-media' and (storage.foldername(name))[1] = auth.uid()::text);

-- Approved public copies ------------------------------------------------------
create policy "public_film_media_read" on storage.objects
  for select to anon, authenticated
  using (bucket_id in ('film-posters', 'film-stills'));

create policy "public_film_media_insert_staff" on storage.objects
  for insert to authenticated
  with check (
    bucket_id in ('film-posters', 'film-stills')
    and public.is_moderator()
    and lower(name) ~ '\.(jpg|jpeg|png|webp)$'
    and exists (
      select 1 from public.films f
      where f.id::text = (storage.foldername(name))[1]
        and f.moderation_status = 'approved'
    )
  );

create policy "public_film_media_update_staff" on storage.objects
  for update to authenticated
  using (bucket_id in ('film-posters', 'film-stills') and public.is_moderator())
  with check (
    bucket_id in ('film-posters', 'film-stills')
    and public.is_moderator()
    and lower(name) ~ '\.(jpg|jpeg|png|webp)$'
  );

create policy "public_film_media_delete_staff" on storage.objects
  for delete to authenticated
  using (bucket_id in ('film-posters', 'film-stills') and public.is_moderator());
