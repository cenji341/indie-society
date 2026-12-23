-- Indie Society Phase 1 - core schema
-- Evolves the initial prototype tables (profiles, films, credits, ratings, reports)
-- in place, preserving any rows, and adds the remaining platform tables.

create extension if not exists pg_trgm with schema extensions;

-- ---------------------------------------------------------------------------
-- Genres (data-driven taxonomy)
-- ---------------------------------------------------------------------------
create table if not exists public.genres (
  id uuid primary key default gen_random_uuid(),
  name text not null unique,
  slug text not null unique check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  display_order integer not null default 0,
  created_at timestamptz not null default now()
);

insert into public.genres (name, slug, display_order) values
  ('Drama', 'drama', 1),
  ('Comedy', 'comedy', 2),
  ('Horror', 'horror', 3),
  ('Thriller', 'thriller', 4),
  ('Documentary', 'documentary', 5),
  ('Animation', 'animation', 6),
  ('Experimental', 'experimental', 7),
  ('Science Fiction', 'science-fiction', 8),
  ('Romance', 'romance', 9),
  ('Action', 'action', 10)
on conflict (slug) do nothing;

-- ---------------------------------------------------------------------------
-- Profiles (evolve existing table)
-- ---------------------------------------------------------------------------
alter table public.profiles rename column full_name to display_name;
alter table public.profiles rename column avatar_url to avatar_path;

alter table public.profiles
  add column if not exists location text,
  add column if not exists social_links jsonb not null default '{}'::jsonb,
  add column if not exists updated_at timestamptz not null default now(),
  add column if not exists role text not null default 'member';

update public.profiles set role = 'admin' where is_admin is true and role = 'member';
alter table public.profiles drop column if exists is_admin;

update public.profiles
set display_name = coalesce(nullif(trim(display_name), ''), username)
where display_name is null or trim(display_name) = '';

alter table public.profiles
  alter column display_name set not null,
  alter column created_at set default now(),
  alter column created_at set not null;

alter table public.profiles
  add constraint profiles_username_format check (username ~ '^[a-z0-9_]{3,30}$'),
  add constraint profiles_display_name_length check (char_length(display_name) between 1 and 80),
  add constraint profiles_bio_length check (bio is null or char_length(bio) <= 600),
  add constraint profiles_location_length check (location is null or char_length(location) <= 100),
  add constraint profiles_website_url_https check (
    website_url is null or (char_length(website_url) <= 2048 and website_url ~ '^https://')
  ),
  add constraint profiles_avatar_path_length check (avatar_path is null or char_length(avatar_path) <= 500),
  add constraint profiles_social_links_shape check (
    jsonb_typeof(social_links) = 'object' and pg_column_size(social_links) <= 4000
  ),
  add constraint profiles_role_valid check (role in ('member', 'filmmaker', 'moderator', 'admin'));

create unique index if not exists profiles_username_lower_key on public.profiles (lower(username));
create index if not exists profiles_role_idx on public.profiles (role);
create index if not exists profiles_display_name_trgm_idx
  on public.profiles using gin (display_name extensions.gin_trgm_ops);

-- ---------------------------------------------------------------------------
-- Filmmaker profiles (self-service activation)
-- ---------------------------------------------------------------------------
create table if not exists public.filmmaker_profiles (
  user_id uuid primary key references public.profiles (id) on delete cascade,
  professional_name text not null check (char_length(professional_name) between 1 and 100),
  biography text not null default '' check (char_length(biography) <= 1500),
  public_location text check (public_location is null or char_length(public_location) <= 100),
  website_url text check (
    website_url is null or (char_length(website_url) <= 2048 and website_url ~ '^https://')
  ),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists filmmaker_profiles_professional_name_trgm_idx
  on public.filmmaker_profiles using gin (professional_name extensions.gin_trgm_ops);

-- ---------------------------------------------------------------------------
-- Films (evolve existing prototype table into submissions + catalogue records)
-- ---------------------------------------------------------------------------
alter table public.films drop constraint if exists films_status_check;
alter table public.films drop constraint if exists films_submitted_by_fkey;
alter table public.films rename column submitted_by to owner_id;
alter table public.films rename column video_url to viewing_url;
alter table public.films rename column poster_url to poster_path;
alter table public.films rename column status to moderation_status;

alter table public.films
  alter column viewing_url drop not null,
  alter column moderation_status set default 'draft',
  alter column synopsis set default '';

alter table public.films
  add column if not exists slug text,
  add column if not exists tagline text,
  add column if not exists country text,
  add column if not exists language text,
  add column if not exists primary_genre_id uuid references public.genres (id) on delete restrict,
  add column if not exists production_company text,
  add column if not exists release_info text,
  add column if not exists poster_public_path text,
  add column if not exists trailer_url text,
  add column if not exists official_website_url text,
  add column if not exists is_original_work boolean not null default false,
  add column if not exists has_artwork_permission boolean not null default false,
  add column if not exists is_publicly_available boolean not null default false,
  add column if not exists has_mature_content boolean not null default false,
  add column if not exists has_graphic_violence boolean not null default false,
  add column if not exists has_sensitive_subject boolean not null default false,
  add column if not exists guidelines_accepted_at timestamptz,
  add column if not exists publication_status text not null default 'unpublished',
  add column if not exists is_featured boolean not null default false,
  add column if not exists featured_order integer,
  add column if not exists submitted_at timestamptz,
  add column if not exists approved_at timestamptz,
  add column if not exists published_at timestamptz,
  add column if not exists updated_at timestamptz not null default now(),
  add column if not exists genre_slugs text[] not null default '{}'::text[];

-- Preserve legacy rows: map legacy status/genre values into the new model.
update public.films
  set moderation_status = 'pending_review'
  where moderation_status = 'pending';
update public.films
  set moderation_status = 'draft'
  where moderation_status is null or moderation_status not in ('draft', 'pending_review', 'changes_requested', 'approved', 'rejected');
update public.films
  set primary_genre_id = g.id
  from public.genres g
  where public.films.primary_genre_id is null
    and public.films.genre is not null
    and lower(g.name) = lower(trim(public.films.genre));
update public.films
  set approved_at = coalesce(approved_at, now())
  where moderation_status = 'approved' and approved_at is null;
update public.films
  set submitted_at = coalesce(submitted_at, created_at)
  where moderation_status in ('pending_review', 'approved', 'rejected') and submitted_at is null;

alter table public.films drop column if exists genre;
alter table public.films drop column if exists no_ai_confirmed;

alter table public.films
  alter column owner_id set not null,
  alter column moderation_status set not null,
  alter column created_at set default now(),
  alter column created_at set not null;

alter table public.films
  add constraint films_owner_id_fkey foreign key (owner_id) references public.profiles (id) on delete cascade,
  add constraint films_title_length check (char_length(title) between 1 and 150),
  add constraint films_tagline_length check (tagline is null or char_length(tagline) <= 200),
  add constraint films_synopsis_length check (char_length(synopsis) <= 5000),
  add constraint films_release_year_range check (release_year is null or release_year between 1888 and 2100),
  add constraint films_runtime_range check (runtime_minutes is null or runtime_minutes between 1 and 600),
  add constraint films_country_length check (country is null or char_length(country) <= 80),
  add constraint films_language_length check (language is null or char_length(language) <= 80),
  add constraint films_production_company_length check (production_company is null or char_length(production_company) <= 150),
  add constraint films_release_info_length check (release_info is null or char_length(release_info) <= 500),
  add constraint films_poster_path_length check (poster_path is null or char_length(poster_path) <= 500),
  add constraint films_trailer_url_valid check (
    trailer_url is null or (char_length(trailer_url) <= 2048 and trailer_url ~ '^https://')
  ),
  add constraint films_viewing_url_valid check (
    viewing_url is null or (char_length(viewing_url) <= 2048 and viewing_url ~ '^https://')
  ),
  add constraint films_official_website_url_valid check (
    official_website_url is null or (char_length(official_website_url) <= 2048 and official_website_url ~ '^https://')
  ),
  add constraint films_moderation_status_valid check (
    moderation_status in ('draft', 'pending_review', 'changes_requested', 'approved', 'rejected')
  ),
  add constraint films_publication_status_valid check (publication_status in ('unpublished', 'published')),
  add constraint films_slug_format check (slug is null or slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  add constraint films_featured_order_range check (featured_order is null or featured_order between 0 and 10000),
  add constraint films_published_requires_approval check (
    publication_status <> 'published' or (moderation_status = 'approved' and slug is not null)
  ),
  add constraint films_featured_requires_published check (not is_featured or publication_status = 'published');

create unique index if not exists films_slug_key on public.films (slug);
create index if not exists films_catalogue_idx on public.films (moderation_status, publication_status, published_at desc);
create index if not exists films_owner_idx on public.films (owner_id, updated_at desc);
create index if not exists films_primary_genre_idx on public.films (primary_genre_id);
create index if not exists films_featured_idx on public.films (featured_order, published_at desc) where is_featured;
create index if not exists films_genre_slugs_idx on public.films using gin (genre_slugs);
create index if not exists films_title_trgm_idx on public.films using gin (title extensions.gin_trgm_ops);
create index if not exists films_release_year_idx on public.films (release_year);
create index if not exists films_runtime_idx on public.films (runtime_minutes);

-- ---------------------------------------------------------------------------
-- Film genres (join table)
-- ---------------------------------------------------------------------------
create table if not exists public.film_genres (
  film_id uuid not null references public.films (id) on delete cascade,
  genre_id uuid not null references public.genres (id) on delete restrict,
  created_at timestamptz not null default now(),
  primary key (film_id, genre_id)
);

create index if not exists film_genres_genre_id_idx on public.film_genres (genre_id);

insert into public.film_genres (film_id, genre_id)
select id, primary_genre_id from public.films where primary_genre_id is not null
on conflict do nothing;

-- ---------------------------------------------------------------------------
-- Credits (evolve existing prototype table)
-- ---------------------------------------------------------------------------
alter table public.credits rename column role to credit_type;
alter table public.credits
  add column if not exists display_order integer not null default 0;

update public.credits
  set credit_type = 'other'
  where credit_type not in ('director', 'writer', 'producer', 'cast', 'other');

update public.credits set created_at = now() where created_at is null;

alter table public.credits
  alter column created_at set default now(),
  alter column created_at set not null;

alter table public.credits
  add constraint credits_credit_type_valid check (credit_type in ('director', 'writer', 'producer', 'cast', 'other')),
  add constraint credits_person_name_length check (char_length(person_name) between 1 and 120),
  add constraint credits_display_order_range check (display_order between 0 and 100);

create index if not exists credits_film_idx on public.credits (film_id, credit_type, display_order);
create index if not exists credits_profile_idx on public.credits (profile_id) where profile_id is not null;

-- ---------------------------------------------------------------------------
-- Film media (stills; private submission copy + approved public copy)
-- ---------------------------------------------------------------------------
create table if not exists public.film_media (
  id uuid primary key default gen_random_uuid(),
  film_id uuid not null references public.films (id) on delete cascade,
  storage_path text not null check (char_length(storage_path) <= 500),
  public_path text check (public_path is null or char_length(public_path) <= 500),
  media_type text not null default 'still' check (media_type in ('still')),
  alt_text text check (alt_text is null or char_length(alt_text) <= 200),
  display_order integer not null default 0 check (display_order between 0 and 50),
  created_at timestamptz not null default now(),
  unique (film_id, storage_path)
);

create index if not exists film_media_film_idx on public.film_media (film_id, display_order);

-- ---------------------------------------------------------------------------
-- Film revisions (edits proposed for already-approved films)
-- ---------------------------------------------------------------------------
create table if not exists public.film_revisions (
  id uuid primary key default gen_random_uuid(),
  film_id uuid not null references public.films (id) on delete cascade,
  proposed_data jsonb not null check (jsonb_typeof(proposed_data) = 'object' and pg_column_size(proposed_data) <= 100000),
  status text not null default 'pending' check (status in ('pending', 'approved', 'rejected', 'withdrawn')),
  submitted_by uuid not null references public.profiles (id) on delete cascade,
  reviewer_feedback text check (reviewer_feedback is null or char_length(reviewer_feedback) <= 4000),
  reviewed_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  reviewed_at timestamptz
);

create unique index if not exists film_revisions_one_pending_idx on public.film_revisions (film_id) where status = 'pending';
create index if not exists film_revisions_film_idx on public.film_revisions (film_id, created_at desc);

-- ---------------------------------------------------------------------------
-- Moderation reviews, audit logs
-- ---------------------------------------------------------------------------
create table if not exists public.moderation_reviews (
  id uuid primary key default gen_random_uuid(),
  film_id uuid not null references public.films (id) on delete cascade,
  revision_id uuid references public.film_revisions (id) on delete set null,
  moderator_id uuid not null references public.profiles (id) on delete restrict,
  decision text not null check (decision in ('approved', 'rejected', 'changes_requested')),
  private_notes text check (private_notes is null or char_length(private_notes) <= 4000),
  filmmaker_feedback text check (filmmaker_feedback is null or char_length(filmmaker_feedback) <= 4000),
  created_at timestamptz not null default now()
);

create index if not exists moderation_reviews_film_idx on public.moderation_reviews (film_id, created_at desc);

create table if not exists public.moderation_audit_logs (
  id uuid primary key default gen_random_uuid(),
  film_id uuid references public.films (id) on delete set null,
  actor_id uuid references public.profiles (id) on delete set null,
  action text not null check (char_length(action) between 2 and 60),
  previous_status text,
  new_status text,
  reason text check (reason is null or char_length(reason) <= 4000),
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create index if not exists moderation_audit_logs_film_idx on public.moderation_audit_logs (film_id, created_at desc);
create index if not exists moderation_audit_logs_created_idx on public.moderation_audit_logs (created_at desc);

-- ---------------------------------------------------------------------------
-- Favorites / watchlist
-- ---------------------------------------------------------------------------
create table if not exists public.user_favorites (
  user_id uuid not null references public.profiles (id) on delete cascade,
  film_id uuid not null references public.films (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (user_id, film_id)
);

create index if not exists user_favorites_film_idx on public.user_favorites (film_id);

-- ---------------------------------------------------------------------------
-- Ratings (kept as a secure foundation; no Phase 1 UI)
-- ---------------------------------------------------------------------------
alter table public.ratings
  add column if not exists updated_at timestamptz not null default now();
update public.ratings set created_at = now() where created_at is null;
alter table public.ratings
  alter column created_at set default now(),
  alter column created_at set not null;

-- ---------------------------------------------------------------------------
-- Reports (evolve existing prototype table to support films + filmmakers)
-- ---------------------------------------------------------------------------
alter table public.reports drop constraint if exists reports_film_id_fkey;
alter table public.reports drop constraint if exists reports_status_check;
alter table public.reports drop constraint if exists reports_reported_by_fkey;
alter table public.reports rename column film_id to target_id;
alter table public.reports rename column reported_by to reporter_id;

alter table public.reports
  add column if not exists target_type text not null default 'film',
  add column if not exists resolution_notes text,
  add column if not exists handled_by uuid references public.profiles (id) on delete set null,
  add column if not exists updated_at timestamptz not null default now();

update public.reports set status = 'open' where status is null or status not in ('open', 'under_review', 'resolved', 'dismissed');
update public.reports set target_type = 'film' where target_type not in ('film', 'filmmaker');
update public.reports set reason = lower(trim(reason));
update public.reports
  set reason = 'other'
  where reason not in ('copyright', 'misleading', 'inappropriate', 'harassment', 'other');
update public.reports set created_at = now() where created_at is null;

alter table public.reports
  alter column reporter_id set not null,
  alter column status set default 'open',
  alter column status set not null,
  alter column created_at set default now(),
  alter column created_at set not null;

alter table public.reports
  add constraint reports_reporter_id_fkey foreign key (reporter_id) references public.profiles (id) on delete cascade,
  add constraint reports_target_type_valid check (target_type in ('film', 'filmmaker')),
  add constraint reports_reason_valid check (reason in ('copyright', 'misleading', 'inappropriate', 'harassment', 'other')),
  add constraint reports_status_valid check (status in ('open', 'under_review', 'resolved', 'dismissed')),
  add constraint reports_details_length check (details is null or char_length(details) <= 3000),
  add constraint reports_resolution_notes_length check (resolution_notes is null or char_length(resolution_notes) <= 4000);

create index if not exists reports_status_idx on public.reports (status, created_at desc);
create index if not exists reports_reporter_idx on public.reports (reporter_id, created_at desc);
create unique index if not exists reports_one_open_per_target_idx
  on public.reports (reporter_id, target_type, target_id) where status in ('open', 'under_review');

-- ---------------------------------------------------------------------------
-- Notifications (in-app notification records; email delivery is pluggable)
-- ---------------------------------------------------------------------------
create table if not exists public.notifications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  type text not null check (type in (
    'submission_received', 'submission_approved', 'changes_requested', 'submission_rejected',
    'film_published', 'film_unpublished', 'revision_approved', 'revision_rejected',
    'report_updated', 'role_changed'
  )),
  title text not null check (char_length(title) between 1 and 200),
  body text not null default '' check (char_length(body) <= 2000),
  link_path text check (link_path is null or link_path ~ '^/'),
  metadata jsonb not null default '{}'::jsonb,
  read_at timestamptz,
  created_at timestamptz not null default now()
);

create index if not exists notifications_user_idx on public.notifications (user_id, created_at desc);
create index if not exists notifications_unread_idx on public.notifications (user_id) where read_at is null;

-- ---------------------------------------------------------------------------
-- Site settings (editorial controls such as featured filmmaker spotlight)
-- ---------------------------------------------------------------------------
create table if not exists public.site_settings (
  key text primary key check (key ~ '^[a-z0-9_]{2,50}$'),
  value jsonb not null,
  updated_at timestamptz not null default now(),
  updated_by uuid references public.profiles (id) on delete set null
);

insert into public.site_settings (key, value) values
  ('featured_filmmaker', '{}'::jsonb)
on conflict (key) do nothing;

-- ---------------------------------------------------------------------------
-- Public catalogue view (only approved + published films are visible)
-- security_invoker keeps the underlying RLS policies in force for every caller.
-- ---------------------------------------------------------------------------
create or replace view public.published_films
with (security_invoker = true) as
select
  f.id,
  f.slug,
  f.title,
  f.tagline,
  f.synopsis,
  f.release_year,
  f.runtime_minutes,
  f.country,
  f.language,
  f.production_company,
  f.release_info,
  f.poster_public_path,
  f.trailer_url,
  f.viewing_url,
  f.official_website_url,
  f.is_featured,
  f.featured_order,
  f.has_mature_content,
  f.has_graphic_violence,
  f.has_sensitive_subject,
  f.genre_slugs,
  f.published_at,
  f.created_at,
  f.primary_genre_id,
  p.id as filmmaker_id,
  p.username as filmmaker_username,
  p.display_name as filmmaker_name,
  p.avatar_path as filmmaker_avatar_path,
  p.role as filmmaker_role,
  g.name as primary_genre_name,
  g.slug as primary_genre_slug
from public.films f
join public.profiles p on p.id = f.owner_id
left join public.genres g on g.id = f.primary_genre_id
where f.moderation_status = 'approved'
  and f.publication_status = 'published';
