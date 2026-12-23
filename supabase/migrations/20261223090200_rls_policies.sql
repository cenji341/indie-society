-- Indie Society Phase 1 - Row Level Security and table privileges
-- Every application table has RLS enabled. Privileges are granted explicitly
-- (the project has no default table grants), and column-level grants keep
-- privilege-bearing columns out of reach for ordinary members.

-- 1. Remove every pre-existing policy on public tables (prototype policies).
do $$
declare
  pol record;
begin
  for pol in select schemaname, tablename, policyname from pg_policies where schemaname = 'public' loop
    execute format('drop policy if exists %I on %I.%I', pol.policyname, pol.schemaname, pol.tablename);
  end loop;
end;
$$;

-- 2. Enable RLS everywhere.
alter table public.profiles enable row level security;
alter table public.filmmaker_profiles enable row level security;
alter table public.films enable row level security;
alter table public.genres enable row level security;
alter table public.film_genres enable row level security;
alter table public.credits enable row level security;
alter table public.film_media enable row level security;
alter table public.film_revisions enable row level security;
alter table public.moderation_reviews enable row level security;
alter table public.moderation_audit_logs enable row level security;
alter table public.user_favorites enable row level security;
alter table public.ratings enable row level security;
alter table public.reports enable row level security;
alter table public.notifications enable row level security;
alter table public.site_settings enable row level security;

-- 3. Clean privilege slate, then grant explicitly.
revoke all on all tables in schema public from public, anon, authenticated;
revoke all on all sequences in schema public from public, anon, authenticated;

-- Genres & site settings: public read-only reference data.
grant select on public.genres to anon, authenticated;
grant select on public.site_settings to anon, authenticated;

-- Profiles: public read; owners may update only public profile columns.
grant select on public.profiles to anon, authenticated;
grant update (username, display_name, bio, avatar_path, location, website_url, social_links)
  on public.profiles to authenticated;

-- Filmmaker profiles.
grant select on public.filmmaker_profiles to anon, authenticated;
grant insert (user_id, professional_name, biography, public_location, website_url)
  on public.filmmaker_profiles to authenticated;
grant update (professional_name, biography, public_location, website_url)
  on public.filmmaker_profiles to authenticated;
grant delete on public.filmmaker_profiles to authenticated;

-- Films: owners edit their own pre-approval drafts via safe columns only.
grant select on public.films to anon, authenticated;
grant insert (owner_id, title, tagline, synopsis, release_year, runtime_minutes, country, language,
              primary_genre_id, production_company, release_info, poster_path, trailer_url,
              viewing_url, official_website_url, is_original_work, has_artwork_permission,
              is_publicly_available, has_mature_content, has_graphic_violence, has_sensitive_subject)
  on public.films to authenticated;
grant update (title, tagline, synopsis, release_year, runtime_minutes, country, language,
              primary_genre_id, production_company, release_info, poster_path, trailer_url,
              viewing_url, official_website_url, is_original_work, has_artwork_permission,
              is_publicly_available, has_mature_content, has_graphic_violence, has_sensitive_subject)
  on public.films to authenticated;
grant delete on public.films to authenticated;

-- Film relations.
grant select on public.film_genres to anon, authenticated;
grant insert, delete on public.film_genres to authenticated;

grant select on public.credits to anon, authenticated;
grant insert, update, delete on public.credits to authenticated;

grant select on public.film_media to anon, authenticated;
grant insert, update, delete on public.film_media to authenticated;

-- Revisions: owners may propose and edit pending revisions only.
grant select, delete on public.film_revisions to authenticated;
grant insert (film_id, proposed_data, submitted_by) on public.film_revisions to authenticated;
grant update (proposed_data) on public.film_revisions to authenticated;

-- Moderation data is staff-only and written exclusively by RPCs.
grant select on public.moderation_reviews to authenticated;
grant select on public.moderation_audit_logs to authenticated;

-- Community data.
grant select, insert, delete on public.user_favorites to authenticated;
grant select, insert, delete on public.ratings to authenticated;
grant update (score) on public.ratings to authenticated;

grant select on public.reports to authenticated;
grant insert (target_type, target_id, reason, details, reporter_id) on public.reports to authenticated;
grant update (status, resolution_notes, handled_by) on public.reports to authenticated;

grant select on public.notifications to authenticated;
grant update (read_at) on public.notifications to authenticated;

-- Views.
grant select on public.published_films to anon, authenticated;
grant select on public.my_film_feedback to authenticated;

-- 4. Policies -----------------------------------------------------------------

-- Profiles
create policy profiles_select_public on public.profiles
  for select to anon, authenticated using (true);

create policy profiles_update_own on public.profiles
  for update to authenticated
  using (auth.uid() = id)
  with check (auth.uid() = id);

-- Filmmaker profiles
create policy filmmaker_profiles_select_public on public.filmmaker_profiles
  for select to anon, authenticated
  using (
    public.is_moderator()
    or auth.uid() = user_id
    or exists (
      select 1 from public.profiles p
      where p.id = filmmaker_profiles.user_id and p.role = 'filmmaker'
    )
  );

create policy filmmaker_profiles_insert_own on public.filmmaker_profiles
  for insert to authenticated
  with check (auth.uid() = user_id and public.current_app_role() is not null);

create policy filmmaker_profiles_update_own on public.filmmaker_profiles
  for update to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

create policy filmmaker_profiles_delete_own on public.filmmaker_profiles
  for delete to authenticated
  using (auth.uid() = user_id);

-- Films
create policy films_select_visible on public.films
  for select to anon, authenticated
  using (
    public.is_moderator()
    or owner_id = auth.uid()
    or (moderation_status = 'approved' and publication_status = 'published')
  );

create policy films_insert_own_draft on public.films
  for insert to authenticated
  with check (
    owner_id = auth.uid()
    and public.is_filmmaker_account()
    and moderation_status = 'draft'
    and publication_status = 'unpublished'
    and is_featured = false
    and featured_order is null
    and poster_public_path is null
    and slug is null
    and submitted_at is null
    and approved_at is null
    and published_at is null
  );

create policy films_update_own_editable on public.films
  for update to authenticated
  using (
    owner_id = auth.uid()
    and moderation_status in ('draft', 'changes_requested')
  )
  with check (
    owner_id = auth.uid()
    and moderation_status in ('draft', 'changes_requested')
  );

create policy films_delete_own_draft on public.films
  for delete to authenticated
  using (owner_id = auth.uid() and moderation_status = 'draft');

-- Film genres (visibility follows the film's own RLS)
create policy film_genres_select_visible on public.film_genres
  for select to anon, authenticated
  using (exists (select 1 from public.films f where f.id = film_genres.film_id));

create policy film_genres_insert_own on public.film_genres
  for insert to authenticated
  with check (
    exists (
      select 1 from public.films f
      where f.id = film_genres.film_id
        and f.owner_id = auth.uid()
        and f.moderation_status in ('draft', 'changes_requested')
    )
  );

create policy film_genres_delete_own on public.film_genres
  for delete to authenticated
  using (
    exists (
      select 1 from public.films f
      where f.id = film_genres.film_id
        and f.owner_id = auth.uid()
        and f.moderation_status in ('draft', 'changes_requested')
    )
  );

-- Credits
create policy credits_select_visible on public.credits
  for select to anon, authenticated
  using (exists (select 1 from public.films f where f.id = credits.film_id));

create policy credits_insert_own on public.credits
  for insert to authenticated
  with check (
    exists (
      select 1 from public.films f
      where f.id = credits.film_id
        and f.owner_id = auth.uid()
        and f.moderation_status in ('draft', 'changes_requested')
    )
  );

create policy credits_update_own on public.credits
  for update to authenticated
  using (
    exists (
      select 1 from public.films f
      where f.id = credits.film_id
        and f.owner_id = auth.uid()
        and f.moderation_status in ('draft', 'changes_requested')
    )
  )
  with check (
    exists (
      select 1 from public.films f
      where f.id = credits.film_id
        and f.owner_id = auth.uid()
        and f.moderation_status in ('draft', 'changes_requested')
    )
  );

create policy credits_delete_own on public.credits
  for delete to authenticated
  using (
    exists (
      select 1 from public.films f
      where f.id = credits.film_id
        and f.owner_id = auth.uid()
        and f.moderation_status in ('draft', 'changes_requested')
    )
  );

-- Film media
create policy film_media_select_visible on public.film_media
  for select to anon, authenticated
  using (exists (select 1 from public.films f where f.id = film_media.film_id));

create policy film_media_insert_own on public.film_media
  for insert to authenticated
  with check (
    exists (
      select 1 from public.films f
      where f.id = film_media.film_id
        and f.owner_id = auth.uid()
        and f.moderation_status in ('draft', 'changes_requested')
    )
  );

create policy film_media_update_own on public.film_media
  for update to authenticated
  using (
    exists (
      select 1 from public.films f
      where f.id = film_media.film_id
        and f.owner_id = auth.uid()
        and f.moderation_status in ('draft', 'changes_requested')
    )
  )
  with check (
    exists (
      select 1 from public.films f
      where f.id = film_media.film_id
        and f.owner_id = auth.uid()
        and f.moderation_status in ('draft', 'changes_requested')
    )
  );

create policy film_media_delete_own on public.film_media
  for delete to authenticated
  using (
    exists (
      select 1 from public.films f
      where f.id = film_media.film_id
        and f.owner_id = auth.uid()
        and f.moderation_status in ('draft', 'changes_requested')
    )
  );

-- Film revisions (proposed edits on approved films)
create policy film_revisions_select_own_or_staff on public.film_revisions
  for select to authenticated
  using (
    submitted_by = auth.uid()
    or public.is_moderator()
    or exists (select 1 from public.films f where f.id = film_revisions.film_id and f.owner_id = auth.uid())
  );

create policy film_revisions_insert_own on public.film_revisions
  for insert to authenticated
  with check (
    submitted_by = auth.uid()
    and exists (
      select 1 from public.films f
      where f.id = film_revisions.film_id
        and f.owner_id = auth.uid()
        and f.moderation_status = 'approved'
    )
  );

create policy film_revisions_update_own_pending on public.film_revisions
  for update to authenticated
  using (submitted_by = auth.uid() and status = 'pending')
  with check (submitted_by = auth.uid() and status = 'pending');

create policy film_revisions_delete_own_pending on public.film_revisions
  for delete to authenticated
  using (submitted_by = auth.uid() and status = 'pending');

-- Moderation reviews (staff read only; written by RPCs)
create policy moderation_reviews_select_staff on public.moderation_reviews
  for select to authenticated
  using (public.is_moderator());

-- Moderation audit logs (staff read only; append-only via RPCs)
create policy moderation_audit_logs_select_staff on public.moderation_audit_logs
  for select to authenticated
  using (public.is_moderator());

-- Favorites
create policy user_favorites_select_own on public.user_favorites
  for select to authenticated
  using (user_id = auth.uid());

create policy user_favorites_insert_own on public.user_favorites
  for insert to authenticated
  with check (
    user_id = auth.uid()
    and exists (
      select 1 from public.films f
      where f.id = user_favorites.film_id
        and f.moderation_status = 'approved'
        and f.publication_status = 'published'
    )
  );

create policy user_favorites_delete_own on public.user_favorites
  for delete to authenticated
  using (user_id = auth.uid());

-- Ratings (private to the rater and staff for now)
create policy ratings_select_own_or_staff on public.ratings
  for select to authenticated
  using (user_id = auth.uid() or public.is_moderator());

create policy ratings_insert_own_published on public.ratings
  for insert to authenticated
  with check (
    user_id = auth.uid()
    and exists (
      select 1 from public.films f
      where f.id = ratings.film_id
        and f.moderation_status = 'approved'
        and f.publication_status = 'published'
    )
  );

create policy ratings_update_own on public.ratings
  for update to authenticated
  using (user_id = auth.uid())
  with check (
    user_id = auth.uid()
    and exists (
      select 1 from public.films f
      where f.id = ratings.film_id
        and f.moderation_status = 'approved'
        and f.publication_status = 'published'
    )
  );

create policy ratings_delete_own on public.ratings
  for delete to authenticated
  using (user_id = auth.uid());

-- Reports
create policy reports_insert_own on public.reports
  for insert to authenticated
  with check (reporter_id = auth.uid());

create policy reports_select_own_or_staff on public.reports
  for select to authenticated
  using (reporter_id = auth.uid() or public.is_moderator());

create policy reports_update_staff on public.reports
  for update to authenticated
  using (public.is_moderator())
  with check (public.is_moderator());

-- Notifications (written by RPCs; owners read and mark read)
create policy notifications_select_own on public.notifications
  for select to authenticated
  using (user_id = auth.uid());

create policy notifications_update_own on public.notifications
  for update to authenticated
  using (user_id = auth.uid())
  with check (user_id = auth.uid());

-- Reference data
create policy genres_select_public on public.genres
  for select to anon, authenticated using (true);

create policy site_settings_select_public on public.site_settings
  for select to anon, authenticated using (true);
