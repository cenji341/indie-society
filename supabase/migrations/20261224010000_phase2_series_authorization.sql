-- Indie Society Phase 2.0: films + episodic series, seasons, episodes,
-- mandatory YouTube distribution authorization evidence, staff evidence
-- access, watchlists/progress for series, and public discovery views.
-- Additive migration: existing films, accounts, watchlists and progress are
-- preserved. Existing films are not retroactively required to accept the new
-- distribution agreement.

-- ---------------------------------------------------------------------------
-- 1. Existing films: grandfather existing records, require acceptance for new
--    creator submissions.
-- ---------------------------------------------------------------------------
alter table public.films
  add column if not exists youtube_authorization_required boolean not null default true;

select set_config('app.privileged_op', 'on', true);
update public.films
set youtube_authorization_required = false
where created_at < '2026-12-24T00:00:00Z';
select set_config('app.privileged_op', '', true);

-- ---------------------------------------------------------------------------
-- 2. Agreement versions (public read; staff/system managed)
-- ---------------------------------------------------------------------------
create table if not exists public.distribution_agreement_versions (
  version text primary key check (char_length(version) between 1 and 40),
  title text not null check (char_length(title) between 1 and 200),
  body_text text not null check (char_length(body_text) between 100 and 50000),
  sha256 text not null check (sha256 ~ '^[0-9a-f]{64}$'),
  requires_legal_review boolean not null default true,
  is_current boolean not null default false,
  effective_at timestamptz not null default now(),
  created_at timestamptz not null default now()
);

create unique index if not exists distribution_agreement_versions_one_current_idx
  on public.distribution_agreement_versions (is_current) where is_current;

alter table public.distribution_agreement_versions enable row level security;
revoke all on public.distribution_agreement_versions from public, anon, authenticated;
grant select on public.distribution_agreement_versions to anon, authenticated;

drop policy if exists distribution_agreement_versions_select_public on public.distribution_agreement_versions;
create policy distribution_agreement_versions_select_public on public.distribution_agreement_versions
  for select to anon, authenticated using (true);

insert into public.distribution_agreement_versions (version, title, body_text, sha256, requires_legal_review, is_current, effective_at)
values (
  '2026-12-24.1',
  'Indie Society YouTube Distribution Agreement',
  $agreement$INDIE SOCIETY YOUTUBE DISTRIBUTION AGREEMENT
Version 2026-12-24.1 (effective 24 December 2026)
LEGAL REVIEW NOTICE: This agreement is a platform operational authorization record. It is flagged for review by a qualified attorney before Indie Society distributes third-party works on YouTube. It is not legal advice or a guarantee that the creator controls every third-party right in the work.

1. Parties and work. This agreement is between the creator ("you") and Indie Society ("Indie Society", "we", "us") for the specific film or series episode identified in the authorization record you accept (the "Work"). Each acceptance applies only to that Work and does not authorize any other film, episode, season or future work.

2. Non-exclusive license. You retain copyright and all ownership in the Work. You grant Indie Society a non-exclusive, worldwide, royalty-free license, for the duration of this agreement, to: (a) upload and host the Work on the official Indie Society YouTube channel; (b) reproduce the Work as necessary for authorized hosting, encoding and delivery; (c) stream, publicly display and publicly perform the Work; (d) distribute the Work through the official channel; (e) embed the official YouTube upload on Indie Society pages; and (f) use the Work's approved title, artwork, thumbnail, stills, synopsis and credits to present and identify the Work.

3. Limits. This license does not transfer ownership, is not exclusive, and does not grant rights to sell the Work, claim Content ID ownership, monetize the Work, create unrelated promotional edits, or sublicense the Work beyond what is necessary for the authorized YouTube distribution and Indie Society presentation. Nothing requires you to grant rights you do not control.

4. YouTube terms. YouTube's own terms, policies and Content ID processes apply to videos hosted on YouTube. Indie Society will not represent that it owns the Work and will credit you and link to your Indie Society profile and approved public links in the YouTube description. YouTube may remove or restrict content under its policies; Indie Society will cooperate with reasonable removal requests as described below.

5. Your declarations. You confirm that you own or control the rights necessary to grant this permission, including music, footage, artwork, thumbnails, performances and other third-party material in the Work, or that you have obtained all required permissions and clearances. You are responsible for the accuracy of your declarations. Indie Society records your declarations as evidence of what you represented; it does not independently verify every third-party right.

6. Attribution and links. Indie Society will include the Work title, creator/director credit, relevant principal credits, production company when provided, a link to your Indie Society profile, a link to the Work page on Indie Society, and any official website or public social profile you choose to provide. We will not invent links or credits. Mandatory creator credit will not be silently removed.

7. Duration, withdrawal and removal requests. This agreement begins when you accept it and continues until terminated under this section. You may request withdrawal or removal by using the removal request workflow in your Indie Society dashboard or by contacting the operator. For YouTube distribution, Indie Society will stop new uploads and process the request in good faith, including making the official upload private or removing it where required by the agreement, YouTube policies or applicable law. Website distribution and YouTube distribution are separate: a YouTube removal request does not automatically require removal from the Indie Society website unless you request website removal or the law requires it. Indie Society may retain historical authorization, dispute and removal records as documented in its Privacy Policy and retention rules.

8. Disputes. If authorization is disputed or a removal request is open, Indie Society will block new YouTube uploads of the Work while the matter is reviewed. If a valid authorization ends, Indie Society will stop further distribution and handle existing publications in accordance with this agreement and applicable law. Nothing in this agreement prevents either party from exercising rights available under applicable law.

9. Evidence. When you accept this agreement, Indie Society records your authenticated account ID, account email at acceptance, the exact Work identity and title, the agreement version, exact agreement text, SHA-256 hash, UTC timestamp, your two affirmative acceptances, your rights declarations, and your IP address and user-agent string when collected. This evidence is private to Indie Society staff and is used to document consent and respond to legitimate rights inquiries. See the Privacy Policy for retention and deletion information.

10. No guarantee. This agreement records consent and representations; it does not create a warranty by Indie Society that the Work is cleared for every jurisdiction or use, and it does not limit rights you or third parties may have under law. Both checkboxes must be accepted affirmatively; pre-checked boxes are not valid acceptance.$agreement$,
  '9ea529bf1b78fda39779d80deafe66d912b73ca45d348b121fc08a3643db7fe3',
  true,
  true,
  '2026-12-24T00:00:00Z'
)
on conflict (version) do nothing;

create or replace function public.current_distribution_agreement_version()
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select version from public.distribution_agreement_versions where is_current limit 1;
$$;
revoke all on function public.current_distribution_agreement_version() from public;
grant execute on function public.current_distribution_agreement_version() to anon, authenticated, service_role;

-- ---------------------------------------------------------------------------
-- 3. Series, seasons, episodes, credits and genres
-- ---------------------------------------------------------------------------
create table if not exists public.series (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references public.profiles (id) on delete cascade,
  slug text unique,
  title text not null check (char_length(title) between 1 and 150),
  tagline text check (tagline is null or char_length(tagline) <= 200),
  synopsis text not null default '' check (char_length(synopsis) <= 5000),
  description text check (description is null or char_length(description) <= 10000),
  release_year integer check (release_year is null or release_year between 1888 and 2100),
  country text check (country is null or char_length(country) <= 80),
  language text check (language is null or char_length(language) <= 80),
  primary_genre_id uuid references public.genres (id) on delete restrict,
  production_company text check (production_company is null or char_length(production_company) <= 150),
  release_info text check (release_info is null or char_length(release_info) <= 500),
  official_website_url text check (official_website_url is null or (char_length(official_website_url) <= 2048 and official_website_url ~ '^https://')),
  poster_path text check (poster_path is null or char_length(poster_path) <= 500),
  poster_public_path text check (poster_public_path is null or char_length(poster_public_path) <= 500),
  backdrop_path text check (backdrop_path is null or char_length(backdrop_path) <= 500),
  backdrop_public_path text check (backdrop_public_path is null or char_length(backdrop_public_path) <= 500),
  trailer_url text check (trailer_url is null or (char_length(trailer_url) <= 2048 and trailer_url ~ '^https://')),
  guidelines_accepted_at timestamptz,
  moderation_status text not null default 'draft' check (moderation_status in ('draft', 'pending_review', 'changes_requested', 'approved', 'rejected')),
  publication_status text not null default 'unpublished' check (publication_status in ('unpublished', 'published')),
  is_featured boolean not null default false,
  featured_order integer check (featured_order is null or featured_order between 0 and 10000),
  submitted_at timestamptz,
  approved_at timestamptz,
  published_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  genre_slugs text[] not null default '{}'::text[],
  constraint series_slug_format check (slug is null or slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  constraint series_published_requires_approval check (publication_status <> 'published' or (moderation_status = 'approved' and slug is not null)),
  constraint series_featured_requires_published check (not is_featured or publication_status = 'published')
);
create unique index if not exists series_slug_key on public.series (slug);
create index if not exists series_owner_idx on public.series (owner_id, updated_at desc);
create index if not exists series_catalogue_idx on public.series (moderation_status, publication_status, published_at desc);
create index if not exists series_genre_slugs_idx on public.series using gin (genre_slugs);
create index if not exists series_title_trgm_idx on public.series using gin (title extensions.gin_trgm_ops);

create table if not exists public.series_genres (
  series_id uuid not null references public.series (id) on delete cascade,
  genre_id uuid not null references public.genres (id) on delete restrict,
  created_at timestamptz not null default now(),
  primary key (series_id, genre_id)
);

create table if not exists public.series_credits (
  id uuid primary key default gen_random_uuid(),
  series_id uuid not null references public.series (id) on delete cascade,
  profile_id uuid references public.profiles (id) on delete set null,
  person_name text not null check (char_length(person_name) between 1 and 120),
  credit_type text not null check (credit_type in ('director', 'writer', 'producer', 'cast', 'other')),
  display_order integer not null default 0 check (display_order between 0 and 100),
  created_at timestamptz not null default now()
);
create index if not exists series_credits_series_idx on public.series_credits (series_id, credit_type, display_order);

create table if not exists public.series_seasons (
  id uuid primary key default gen_random_uuid(),
  series_id uuid not null references public.series (id) on delete cascade,
  season_number integer not null check (season_number between 1 and 100),
  title text check (title is null or char_length(title) <= 150),
  description text check (description is null or char_length(description) <= 3000),
  artwork_path text check (artwork_path is null or char_length(artwork_path) <= 500),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (series_id, season_number)
);

create table if not exists public.series_episodes (
  id uuid primary key default gen_random_uuid(),
  series_id uuid not null references public.series (id) on delete cascade,
  season_id uuid not null references public.series_seasons (id) on delete cascade,
  episode_number integer not null check (episode_number between 1 and 200),
  title text not null check (char_length(title) between 1 and 150),
  synopsis text not null default '' check (char_length(synopsis) <= 5000),
  runtime_minutes integer check (runtime_minutes is null or runtime_minutes between 1 and 600),
  release_date date,
  thumbnail_path text check (thumbnail_path is null or char_length(thumbnail_path) <= 500),
  thumbnail_public_path text check (thumbnail_public_path is null or char_length(thumbnail_public_path) <= 500),
  viewing_url text check (viewing_url is null or (char_length(viewing_url) <= 2048 and viewing_url ~ '^https://')),
  rights_declarations jsonb not null default '{}'::jsonb check (jsonb_typeof(rights_declarations) = 'object' and pg_column_size(rights_declarations) <= 4000),
  ai_visual_use text check (ai_visual_use is null or ai_visual_use in ('none', 'minor_supporting', 'substantial')),
  ai_visual_use_explanation text check (ai_visual_use_explanation is null or char_length(ai_visual_use_explanation) <= 2000),
  ai_policy_version text,
  ai_confirmed_at timestamptz,
  moderation_status text not null default 'draft' check (moderation_status in ('draft', 'pending_review', 'changes_requested', 'approved', 'rejected')),
  publication_status text not null default 'unpublished' check (publication_status in ('unpublished', 'published')),
  submitted_at timestamptz,
  approved_at timestamptz,
  published_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (season_id, episode_number),
  constraint series_episodes_ai_recorded check (ai_visual_use is null or (ai_policy_version is not null and ai_confirmed_at is not null)),
  constraint series_episodes_ai_consistent check (ai_visual_use is not null or (ai_policy_version is null and ai_confirmed_at is null)),
  constraint series_episodes_submitted_ai check (moderation_status not in ('pending_review', 'approved', 'rejected') or ai_visual_use is not null),
  constraint series_episodes_published_ai check (publication_status <> 'published' or ai_visual_use is not null)
);
create index if not exists series_episodes_series_idx on public.series_episodes (series_id, season_id, episode_number);
create index if not exists series_episodes_moderation_idx on public.series_episodes (moderation_status, publication_status);

create table if not exists public.episode_credits (
  id uuid primary key default gen_random_uuid(),
  episode_id uuid not null references public.series_episodes (id) on delete cascade,
  profile_id uuid references public.profiles (id) on delete set null,
  person_name text not null check (char_length(person_name) between 1 and 120),
  credit_type text not null check (credit_type in ('director', 'writer', 'producer', 'cast', 'other')),
  display_order integer not null default 0 check (display_order between 0 and 100),
  created_at timestamptz not null default now()
);
create index if not exists episode_credits_episode_idx on public.episode_credits (episode_id, credit_type, display_order);

create table if not exists public.series_moderation_reviews (
  id uuid primary key default gen_random_uuid(),
  series_id uuid not null references public.series (id) on delete cascade,
  episode_id uuid references public.series_episodes (id) on delete set null,
  moderator_id uuid references public.profiles (id) on delete set null,
  decision text not null check (decision in ('approved', 'rejected', 'changes_requested')),
  private_notes text check (private_notes is null or char_length(private_notes) <= 4000),
  filmmaker_feedback text check (filmmaker_feedback is null or char_length(filmmaker_feedback) <= 4000),
  violation_category text,
  created_at timestamptz not null default now()
);
create index if not exists series_moderation_reviews_series_idx on public.series_moderation_reviews (series_id, created_at desc);

-- Audit logs support series/episode context (film_id stays nullable).
alter table public.moderation_audit_logs
  add column if not exists series_id uuid references public.series (id) on delete set null,
  add column if not exists episode_id uuid references public.series_episodes (id) on delete set null,
  add column if not exists entity_type text not null default 'film';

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
     and (old.film_id is null or new.film_id is null)
     and (old.series_id is null or new.series_id is null)
     and (old.episode_id is null or new.episode_id is null)
     and (old.actor_id is null or new.actor_id is null)
     and (new.film_id is null or new.film_id = old.film_id)
     and (new.series_id is null or new.series_id = old.series_id)
     and (new.episode_id is null or new.episode_id = old.episode_id)
     and (new.actor_id is null or new.actor_id = old.actor_id) then
    return new;
  end if;
  raise exception 'audit log records are immutable' using errcode = '42501';
end;
$$;

-- ---------------------------------------------------------------------------
-- 4. Viewer engagement: series watchlist, episode progress
-- ---------------------------------------------------------------------------
create table if not exists public.user_series_favorites (
  user_id uuid not null references public.profiles (id) on delete cascade,
  series_id uuid not null references public.series (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (user_id, series_id)
);
create index if not exists user_series_favorites_series_idx on public.user_series_favorites (series_id);

create table if not exists public.user_episode_progress (
  user_id uuid not null references public.profiles (id) on delete cascade,
  episode_id uuid not null references public.series_episodes (id) on delete cascade,
  position_seconds integer not null default 0 check (position_seconds >= 0 and position_seconds <= 86400),
  duration_seconds integer not null default 0 check (duration_seconds >= 0 and duration_seconds <= 86400),
  completed boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (user_id, episode_id)
);
create index if not exists user_episode_progress_user_idx on public.user_episode_progress (user_id, updated_at desc);
create index if not exists user_episode_progress_episode_idx on public.user_episode_progress (episode_id);

-- ---------------------------------------------------------------------------
-- 5. Mandatory YouTube distribution authorization evidence
-- ---------------------------------------------------------------------------
create table if not exists public.distribution_authorizations (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null,
  accepted_email text not null check (char_length(accepted_email) between 3 and 254),
  work_type text not null check (work_type in ('film', 'episode')),
  film_id uuid references public.films (id) on delete set null,
  episode_id uuid references public.series_episodes (id) on delete set null,
  series_id uuid references public.series (id) on delete set null,
  work_title text not null check (char_length(work_title) between 1 and 200),
  agreement_version text not null references public.distribution_agreement_versions (version) on delete restrict,
  agreement_text text not null check (char_length(agreement_text) between 100 and 50000),
  agreement_sha256 text not null check (agreement_sha256 ~ '^[0-9a-f]{64}$'),
  checkbox_1_accepted boolean not null check (checkbox_1_accepted = true),
  checkbox_2_accepted boolean not null check (checkbox_2_accepted = true),
  rights_declarations jsonb not null default '{}'::jsonb check (jsonb_typeof(rights_declarations) = 'object' and pg_column_size(rights_declarations) <= 5000),
  ip_address text check (ip_address is null or char_length(ip_address) <= 64),
  user_agent text check (user_agent is null or char_length(user_agent) <= 500),
  accepted_at timestamptz not null default now(),
  status text not null default 'active' check (status in ('active', 'superseded', 'withdrawn', 'disputed', 'revoked')),
  status_updated_at timestamptz not null default now()
);
create index if not exists distribution_authorizations_user_idx on public.distribution_authorizations (user_id, accepted_at desc);
create index if not exists distribution_authorizations_film_idx on public.distribution_authorizations (film_id) where film_id is not null;
create index if not exists distribution_authorizations_episode_idx on public.distribution_authorizations (episode_id) where episode_id is not null;
create unique index if not exists distribution_authorizations_one_active_film_idx
  on public.distribution_authorizations (film_id) where work_type = 'film' and film_id is not null and status = 'active';
create unique index if not exists distribution_authorizations_one_active_episode_idx
  on public.distribution_authorizations (episode_id) where work_type = 'episode' and episode_id is not null and status = 'active';

create table if not exists public.distribution_authorization_events (
  id uuid primary key default gen_random_uuid(),
  authorization_id uuid not null references public.distribution_authorizations (id) on delete cascade,
  event_type text not null check (event_type in ('accepted', 'superseded', 'disputed', 'withdrawn', 'removal_requested', 'removal_resolved', 'note')),
  actor_id uuid,
  actor_role text,
  notes text check (notes is null or char_length(notes) <= 4000),
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);
create index if not exists distribution_authorization_events_auth_idx on public.distribution_authorization_events (authorization_id, created_at asc);

create table if not exists public.distribution_removal_requests (
  id uuid primary key default gen_random_uuid(),
  requester_id uuid not null,
  work_type text not null check (work_type in ('film', 'episode')),
  film_id uuid references public.films (id) on delete set null,
  episode_id uuid references public.series_episodes (id) on delete set null,
  series_id uuid references public.series (id) on delete set null,
  work_title text not null check (char_length(work_title) between 1 and 200),
  scope text not null check (scope in ('youtube_only', 'website_only', 'both')),
  reason text not null check (reason in ('withdrawal', 'dispute', 'rights_claim', 'removal', 'other')),
  details text check (details is null or char_length(details) <= 4000),
  status text not null default 'open' check (status in ('open', 'under_review', 'approved', 'denied', 'completed')),
  staff_notes text check (staff_notes is null or char_length(staff_notes) <= 4000),
  resolved_by uuid references public.profiles (id) on delete set null,
  resolved_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists distribution_removal_requests_status_idx on public.distribution_removal_requests (status, created_at desc);
create index if not exists distribution_removal_requests_requester_idx on public.distribution_removal_requests (requester_id, created_at desc);

create or replace function public.prevent_authorization_mutation()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  v_status_allowed boolean := coalesce(current_setting('app.authorization_status_change', true), '') = 'on';
begin
  if tg_op = 'DELETE' then
    if coalesce(auth.role(), '') = 'service_role' then
      return old;
    end if;
    raise exception 'authorization evidence cannot be deleted' using errcode = '42501';
  end if;
  if coalesce(auth.role(), '') = 'service_role' then
    return new;
  end if;
  if new.id is distinct from old.id
     or new.user_id is distinct from old.user_id
     or new.accepted_email is distinct from old.accepted_email
     or new.work_type is distinct from old.work_type
     or new.work_title is distinct from old.work_title
     or new.agreement_version is distinct from old.agreement_version
     or new.agreement_text is distinct from old.agreement_text
     or new.agreement_sha256 is distinct from old.agreement_sha256
     or new.checkbox_1_accepted is distinct from old.checkbox_1_accepted
     or new.checkbox_2_accepted is distinct from old.checkbox_2_accepted
     or new.rights_declarations is distinct from old.rights_declarations
     or new.ip_address is distinct from old.ip_address
     or new.user_agent is distinct from old.user_agent
     or new.accepted_at is distinct from old.accepted_at then
    raise exception 'original acceptance fields are immutable' using errcode = '42501';
  end if;
  -- Only FK null-maintenance is permitted on work links (ON DELETE SET NULL).
  if (new.film_id is distinct from old.film_id and (old.film_id is null or new.film_id is not null))
     or (new.episode_id is distinct from old.episode_id and (old.episode_id is null or new.episode_id is not null))
     or (new.series_id is distinct from old.series_id and (old.series_id is null or new.series_id is not null)) then
    raise exception 'authorization work links are immutable' using errcode = '42501';
  end if;
  if new.status is distinct from old.status then
    if not v_status_allowed then
      raise exception 'authorization status is managed by the platform' using errcode = '42501';
    end if;
    new.status_updated_at := now();
  else
    new.status_updated_at := old.status_updated_at;
  end if;
  return new;
end;
$$;

drop trigger if exists distribution_authorizations_immutable on public.distribution_authorizations;
create trigger distribution_authorizations_immutable
  before update or delete on public.distribution_authorizations
  for each row execute function public.prevent_authorization_mutation();

create or replace function public.prevent_authorization_event_mutation()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if coalesce(auth.role(), '') = 'service_role' then
    return coalesce(new, old);
  end if;
  raise exception 'authorization event history is immutable' using errcode = '42501';
end;
$$;

drop trigger if exists distribution_authorization_events_immutable on public.distribution_authorization_events;
create trigger distribution_authorization_events_immutable
  before update or delete on public.distribution_authorization_events
  for each row execute function public.prevent_authorization_event_mutation();

-- ---------------------------------------------------------------------------
-- 6. YouTube upload records and publication history (OAuth credentials live in
--    a separate server-only table created in the next migration).
-- ---------------------------------------------------------------------------
create table if not exists public.youtube_uploads (
  id uuid primary key default gen_random_uuid(),
  work_type text not null check (work_type in ('film', 'episode')),
  film_id uuid references public.films (id) on delete set null,
  episode_id uuid references public.series_episodes (id) on delete set null,
  series_id uuid references public.series (id) on delete set null,
  owner_id uuid references public.profiles (id) on delete set null,
  authorization_id uuid references public.distribution_authorizations (id) on delete set null,
  channel_id text,
  title text not null check (char_length(title) between 1 and 200),
  description text not null default '' check (char_length(description) <= 10000),
  description_generated_at timestamptz,
  description_updated_by uuid references public.profiles (id) on delete set null,
  source_url text check (source_url is null or (char_length(source_url) <= 2048 and source_url ~ '^https://')),
  status text not null default 'queued' check (status in (
    'queued', 'uploading', 'private_uploaded', 'ready_for_publication', 'publishing',
    'published', 'unpublished', 'failed', 'removal_requested', 'removed'
  )),
  visibility text not null default 'private' check (visibility in ('private', 'unlisted', 'public')),
  video_id text unique,
  video_url text,
  upload_error text check (upload_error is null or char_length(upload_error) <= 2000),
  attempts integer not null default 0 check (attempts >= 0),
  locked_at timestamptz,
  queued_by uuid references public.profiles (id) on delete set null,
  uploaded_at timestamptz,
  published_at timestamptz,
  unpublished_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index if not exists youtube_uploads_one_active_film_idx
  on public.youtube_uploads (film_id)
  where work_type = 'film' and film_id is not null and status in ('queued', 'uploading', 'private_uploaded', 'ready_for_publication', 'publishing', 'published');
create unique index if not exists youtube_uploads_one_active_episode_idx
  on public.youtube_uploads (episode_id)
  where work_type = 'episode' and episode_id is not null and status in ('queued', 'uploading', 'private_uploaded', 'ready_for_publication', 'publishing', 'published');
create index if not exists youtube_uploads_status_idx on public.youtube_uploads (status, created_at desc);

create table if not exists public.youtube_publication_events (
  id uuid primary key default gen_random_uuid(),
  upload_id uuid references public.youtube_uploads (id) on delete set null,
  video_id text,
  event_type text not null check (event_type in (
    'queued', 'upload_started', 'uploaded_private', 'ready_for_publication', 'publishing', 'published',
    'unpublished', 'failed', 'retry', 'description_updated', 'removal_requested', 'removed', 'visibility_changed'
  )),
  actor_id uuid,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);
create index if not exists youtube_publication_events_upload_idx on public.youtube_publication_events (upload_id, created_at asc);

drop trigger if exists youtube_uploads_set_updated_at on public.youtube_uploads;
create trigger youtube_uploads_set_updated_at
  before update on public.youtube_uploads
  for each row execute function public.set_updated_at();

create or replace function public.prevent_youtube_event_mutation()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if coalesce(auth.role(), '') = 'service_role' then
    return coalesce(new, old);
  end if;
  raise exception 'YouTube publication event history is immutable' using errcode = '42501';
end;
$$;

drop trigger if exists youtube_publication_events_immutable on public.youtube_publication_events;
create trigger youtube_publication_events_immutable
  before update or delete on public.youtube_publication_events
  for each row execute function public.prevent_youtube_event_mutation();

-- ---------------------------------------------------------------------------
-- 7. Helper functions and triggers
-- ---------------------------------------------------------------------------
create or replace function public.owns_series(p_series_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.series s where s.id = p_series_id and s.owner_id = auth.uid()
  );
$$;
revoke all on function public.owns_series(uuid) from public;
grant execute on function public.owns_series(uuid) to authenticated;

create or replace function public.generate_series_slug(p_title text)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_base text;
  v_candidate text;
  v_attempt integer := 0;
begin
  v_base := lower(coalesce(p_title, 'series'));
  v_base := regexp_replace(v_base, '[^a-zA-Z0-9]+', '-', 'g');
  v_base := trim(both '-' from v_base);
  v_base := left(v_base, 60);
  v_base := trim(both '-' from v_base);
  if v_base = '' then v_base := 'series'; end if;
  v_candidate := v_base;
  while exists (select 1 from public.series s where s.slug = v_candidate) loop
    v_attempt := v_attempt + 1;
    v_candidate := v_base || '-' || substr(replace(gen_random_uuid()::text, '-', ''), 1, 6);
    if v_attempt > 20 then
      v_candidate := v_base || '-' || substr(replace(gen_random_uuid()::text, '-', ''), 1, 12);
      exit;
    end if;
  end loop;
  return v_candidate;
end;
$$;
revoke all on function public.generate_series_slug(text) from public;
grant execute on function public.generate_series_slug(text) to authenticated, service_role;

create or replace function public.series_before_insert()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  v_privileged boolean := coalesce(current_setting('app.privileged_op', true), '') = 'on'
    or coalesce(auth.role(), '') = 'service_role';
begin
  if not v_privileged then
    if new.owner_id is distinct from auth.uid() then
      raise exception 'a series must be owned by the authenticated user' using errcode = '42501';
    end if;
    if new.moderation_status is distinct from 'draft'
       or new.publication_status is distinct from 'unpublished'
       or new.is_featured is distinct from false
       or new.featured_order is not null
       or new.poster_public_path is not null
       or new.backdrop_public_path is not null
       or new.slug is not null
       or new.submitted_at is not null
       or new.approved_at is not null
       or new.published_at is not null
       or new.guidelines_accepted_at is not null then
      raise exception 'new series must start as private drafts' using errcode = '42501';
    end if;
  end if;
  new.created_at := coalesce(new.created_at, now());
  new.updated_at := now();
  return new;
end;
$$;

drop trigger if exists series_before_insert on public.series;
create trigger series_before_insert before insert on public.series
  for each row execute function public.series_before_insert();

create or replace function public.series_before_update()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  v_privileged boolean := coalesce(current_setting('app.privileged_op', true), '') = 'on'
    or coalesce(auth.role(), '') = 'service_role';
begin
  if not v_privileged then
    if new.owner_id is distinct from old.owner_id then
      raise exception 'series ownership cannot be changed' using errcode = '42501';
    end if;
    if new.moderation_status is distinct from old.moderation_status
       or new.publication_status is distinct from old.publication_status
       or new.is_featured is distinct from old.is_featured
       or new.featured_order is distinct from old.featured_order
       or new.poster_public_path is distinct from old.poster_public_path
       or new.backdrop_public_path is distinct from old.backdrop_public_path
       or new.submitted_at is distinct from old.submitted_at
       or new.approved_at is distinct from old.approved_at
       or new.published_at is distinct from old.published_at
       or new.guidelines_accepted_at is distinct from old.guidelines_accepted_at
       or new.slug is distinct from old.slug then
      raise exception 'this series field is managed by moderation' using errcode = '42501';
    end if;
    if old.moderation_status not in ('draft', 'changes_requested') then
      raise exception 'this series can no longer be edited directly' using errcode = '42501';
    end if;
  end if;
  new.owner_id := old.owner_id;
  new.created_at := old.created_at;
  new.updated_at := now();
  return new;
end;
$$;

drop trigger if exists series_before_update on public.series;
create trigger series_before_update before update on public.series
  for each row execute function public.series_before_update();

create or replace function public.sync_series_genre_slugs()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_series_id uuid := coalesce(new.series_id, old.series_id);
begin
  update public.series s
  set genre_slugs = coalesce((
    select array_agg(g.slug order by g.display_order, g.slug)
    from public.series_genres sg
    join public.genres g on g.id = sg.genre_id
    where sg.series_id = v_series_id
  ), '{}'::text[])
  where s.id = v_series_id;
  return null;
end;
$$;
drop trigger if exists series_genres_sync_slugs on public.series_genres;
create trigger series_genres_sync_slugs
  after insert or delete or update on public.series_genres
  for each row execute function public.sync_series_genre_slugs();

-- Episodes: protect moderation fields, sync AI disclosure metadata, enforce
-- season/series consistency.
create or replace function public.series_episodes_before_write()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  v_privileged boolean := coalesce(current_setting('app.privileged_op', true), '') = 'on'
    or coalesce(auth.role(), '') = 'service_role';
  v_uid uuid := auth.uid();
begin
  if tg_op = 'INSERT' then
    if not exists (
      select 1 from public.series_seasons ss
      join public.series s on s.id = ss.series_id
      where ss.id = new.season_id and ss.series_id = new.series_id
    ) then
      raise exception 'episode season does not belong to this series' using errcode = '22023';
    end if;
    if not v_privileged then
      if not public.owns_series(new.series_id) then
        raise exception 'episode must belong to a series owned by the authenticated user' using errcode = '42501';
      end if;
      if new.moderation_status is distinct from 'draft'
         or new.publication_status is distinct from 'unpublished'
         or new.thumbnail_public_path is not null
         or new.submitted_at is not null
         or new.approved_at is not null
         or new.published_at is not null then
        raise exception 'new episodes must start as private drafts' using errcode = '42501';
      end if;
      new.ai_policy_version := null;
      new.ai_confirmed_at := null;
    end if;
  else
    if new.series_id is distinct from old.series_id or new.season_id is distinct from old.season_id then
      raise exception 'episode series and season cannot be moved' using errcode = '42501';
    end if;
    if not v_privileged then
      if new.moderation_status is distinct from old.moderation_status
         or new.publication_status is distinct from old.publication_status
         or new.thumbnail_public_path is distinct from old.thumbnail_public_path
         or new.submitted_at is distinct from old.submitted_at
         or new.approved_at is distinct from old.approved_at
         or new.published_at is distinct from old.published_at then
        raise exception 'this episode field is managed by moderation' using errcode = '42501';
      end if;
      if old.moderation_status not in ('draft', 'changes_requested') then
        raise exception 'this episode can no longer be edited directly' using errcode = '42501';
      end if;
    end if;
  end if;

  if new.ai_visual_use is null then
    new.ai_policy_version := null;
    new.ai_confirmed_at := null;
    new.ai_visual_use_explanation := null;
  else
    if new.ai_visual_use not in ('none', 'minor_supporting', 'substantial') then
      raise exception 'invalid AI visual-use disclosure' using errcode = '22023';
    end if;
    if tg_op = 'INSERT' or new.ai_visual_use is distinct from old.ai_visual_use then
      if not v_privileged then
        new.ai_policy_version := public.current_human_created_film_policy_version();
        new.ai_confirmed_at := now();
      else
        new.ai_policy_version := coalesce(new.ai_policy_version, public.current_human_created_film_policy_version());
        new.ai_confirmed_at := coalesce(new.ai_confirmed_at, now());
      end if;
    else
      new.ai_policy_version := old.ai_policy_version;
      new.ai_confirmed_at := old.ai_confirmed_at;
    end if;
    if new.ai_visual_use = 'none' then
      new.ai_visual_use_explanation := null;
    elsif new.ai_visual_use_explanation is not null then
      new.ai_visual_use_explanation := left(new.ai_visual_use_explanation, 2000);
    end if;
  end if;

  new.updated_at := now();
  return new;
end;
$$;

drop trigger if exists series_episodes_before_write on public.series_episodes;
create trigger series_episodes_before_write
  before insert or update on public.series_episodes
  for each row execute function public.series_episodes_before_write();

drop trigger if exists series_seasons_set_updated_at on public.series_seasons;
create trigger series_seasons_set_updated_at
  before update on public.series_seasons
  for each row execute function public.set_updated_at();

drop trigger if exists user_episode_progress_set_updated_at on public.user_episode_progress;
create trigger user_episode_progress_set_updated_at
  before update on public.user_episode_progress
  for each row execute function public.set_updated_at();

drop trigger if exists distribution_removal_requests_set_updated_at on public.distribution_removal_requests;
create trigger distribution_removal_requests_set_updated_at
  before update on public.distribution_removal_requests
  for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------------
-- 8. RLS, grants and policies
-- ---------------------------------------------------------------------------
alter table public.series enable row level security;
alter table public.series_genres enable row level security;
alter table public.series_credits enable row level security;
alter table public.series_seasons enable row level security;
alter table public.series_episodes enable row level security;
alter table public.episode_credits enable row level security;
alter table public.series_moderation_reviews enable row level security;
alter table public.user_series_favorites enable row level security;
alter table public.user_episode_progress enable row level security;
alter table public.distribution_authorizations enable row level security;
alter table public.distribution_authorization_events enable row level security;
alter table public.distribution_removal_requests enable row level security;
alter table public.youtube_uploads enable row level security;
alter table public.youtube_publication_events enable row level security;

revoke all on public.series, public.series_genres, public.series_credits, public.series_seasons,
  public.series_episodes, public.episode_credits, public.series_moderation_reviews,
  public.user_series_favorites, public.user_episode_progress,
  public.distribution_authorizations, public.distribution_authorization_events,
  public.distribution_removal_requests, public.youtube_uploads, public.youtube_publication_events
  from public, anon, authenticated;

grant select on public.series to anon, authenticated;
grant insert (owner_id, title, tagline, synopsis, description, release_year, country, language,
              primary_genre_id, production_company, release_info, official_website_url,
              poster_path, backdrop_path, trailer_url)
  on public.series to authenticated;
grant update (title, tagline, synopsis, description, release_year, country, language,
              primary_genre_id, production_company, release_info, official_website_url,
              poster_path, backdrop_path, trailer_url)
  on public.series to authenticated;
grant delete on public.series to authenticated;

grant select on public.series_genres to anon, authenticated;
grant insert, delete on public.series_genres to authenticated;
grant select on public.series_credits to anon, authenticated;
grant insert, update, delete on public.series_credits to authenticated;
grant select on public.series_seasons to anon, authenticated;
grant insert, update, delete on public.series_seasons to authenticated;
grant select on public.series_episodes to anon, authenticated;
grant insert (series_id, season_id, episode_number, title, synopsis, runtime_minutes, release_date,
              thumbnail_path, viewing_url, rights_declarations, ai_visual_use, ai_visual_use_explanation)
  on public.series_episodes to authenticated;
grant update (episode_number, title, synopsis, runtime_minutes, release_date, thumbnail_path,
              viewing_url, rights_declarations, ai_visual_use, ai_visual_use_explanation)
  on public.series_episodes to authenticated;
grant delete on public.series_episodes to authenticated;
grant select on public.episode_credits to anon, authenticated;
grant insert, update, delete on public.episode_credits to authenticated;
grant select on public.series_moderation_reviews to authenticated;

grant select, insert, delete on public.user_series_favorites to authenticated;
grant select, insert, update, delete on public.user_episode_progress to authenticated;

grant select on public.distribution_authorizations to authenticated;
grant select on public.distribution_authorization_events to authenticated;
grant select on public.distribution_removal_requests to authenticated;
grant select on public.youtube_uploads to authenticated;
grant select on public.youtube_publication_events to authenticated;

-- Series visibility/ownership policies.
drop policy if exists series_select_visible on public.series;
create policy series_select_visible on public.series
  for select to anon, authenticated
  using (
    public.is_moderator()
    or owner_id = auth.uid()
    or (moderation_status = 'approved' and publication_status = 'published')
  );
drop policy if exists series_insert_own_draft on public.series;
create policy series_insert_own_draft on public.series
  for insert to authenticated
  with check (
    owner_id = auth.uid()
    and public.is_filmmaker_account()
    and moderation_status = 'draft'
    and publication_status = 'unpublished'
    and is_featured = false
    and featured_order is null
    and poster_public_path is null
    and backdrop_public_path is null
    and slug is null
    and submitted_at is null and approved_at is null and published_at is null
  );
drop policy if exists series_update_own_editable on public.series;
create policy series_update_own_editable on public.series
  for update to authenticated
  using (owner_id = auth.uid() and moderation_status in ('draft', 'changes_requested'))
  with check (owner_id = auth.uid() and moderation_status in ('draft', 'changes_requested'));
drop policy if exists series_delete_own_draft on public.series;
create policy series_delete_own_draft on public.series
  for delete to authenticated
  using (owner_id = auth.uid() and moderation_status = 'draft');

-- Child tables follow series visibility/ownership.
drop policy if exists series_genres_select_visible on public.series_genres;
create policy series_genres_select_visible on public.series_genres
  for select to anon, authenticated
  using (exists (select 1 from public.series s where s.id = series_genres.series_id));
drop policy if exists series_genres_insert_own on public.series_genres;
create policy series_genres_insert_own on public.series_genres
  for insert to authenticated
  with check (public.owns_series(series_id));
drop policy if exists series_genres_delete_own on public.series_genres;
create policy series_genres_delete_own on public.series_genres
  for delete to authenticated
  using (public.owns_series(series_id));

drop policy if exists series_credits_select_visible on public.series_credits;
create policy series_credits_select_visible on public.series_credits
  for select to anon, authenticated
  using (exists (select 1 from public.series s where s.id = series_credits.series_id));
drop policy if exists series_credits_write_own on public.series_credits;
create policy series_credits_write_own on public.series_credits
  for all to authenticated
  using (public.owns_series(series_id))
  with check (public.owns_series(series_id));

drop policy if exists series_seasons_select_visible on public.series_seasons;
create policy series_seasons_select_visible on public.series_seasons
  for select to anon, authenticated
  using (exists (select 1 from public.series s where s.id = series_seasons.series_id));
drop policy if exists series_seasons_write_own on public.series_seasons;
create policy series_seasons_write_own on public.series_seasons
  for all to authenticated
  using (public.owns_series(series_id))
  with check (public.owns_series(series_id));

drop policy if exists series_episodes_select_visible on public.series_episodes;
create policy series_episodes_select_visible on public.series_episodes
  for select to anon, authenticated
  using (
    public.is_moderator()
    or public.owns_series(series_id)
    or (
      moderation_status = 'approved'
      and publication_status = 'published'
      and exists (
        select 1 from public.series s
        where s.id = series_episodes.series_id
          and s.moderation_status = 'approved'
          and s.publication_status = 'published'
      )
    )
  );
drop policy if exists series_episodes_insert_own on public.series_episodes;
create policy series_episodes_insert_own on public.series_episodes
  for insert to authenticated
  with check (
    public.owns_series(series_id)
    and exists (select 1 from public.series_seasons ss where ss.id = season_id and ss.series_id = series_id)
    and moderation_status = 'draft'
    and publication_status = 'unpublished'
    and thumbnail_public_path is null
    and submitted_at is null and approved_at is null and published_at is null
  );
drop policy if exists series_episodes_update_own on public.series_episodes;
create policy series_episodes_update_own on public.series_episodes
  for update to authenticated
  using (public.owns_series(series_id) and moderation_status in ('draft', 'changes_requested'))
  with check (public.owns_series(series_id) and moderation_status in ('draft', 'changes_requested'));
drop policy if exists series_episodes_delete_own_draft on public.series_episodes;
create policy series_episodes_delete_own_draft on public.series_episodes
  for delete to authenticated
  using (public.owns_series(series_id) and moderation_status = 'draft');

drop policy if exists episode_credits_select_visible on public.episode_credits;
create policy episode_credits_select_visible on public.episode_credits
  for select to anon, authenticated
  using (exists (select 1 from public.series_episodes e where e.id = episode_credits.episode_id));
drop policy if exists episode_credits_write_own on public.episode_credits;
create policy episode_credits_write_own on public.episode_credits
  for all to authenticated
  using (exists (select 1 from public.series_episodes e where e.id = episode_credits.episode_id and public.owns_series(e.series_id)))
  with check (exists (select 1 from public.series_episodes e where e.id = episode_credits.episode_id and public.owns_series(e.series_id)));

drop policy if exists series_moderation_reviews_select_staff on public.series_moderation_reviews;
create policy series_moderation_reviews_select_staff on public.series_moderation_reviews
  for select to authenticated using (public.is_moderator());

drop policy if exists user_series_favorites_select_own on public.user_series_favorites;
create policy user_series_favorites_select_own on public.user_series_favorites
  for select to authenticated using (user_id = auth.uid());
drop policy if exists user_series_favorites_insert_own on public.user_series_favorites;
create policy user_series_favorites_insert_own on public.user_series_favorites
  for insert to authenticated
  with check (
    user_id = auth.uid()
    and exists (
      select 1 from public.series s
      where s.id = user_series_favorites.series_id
        and s.moderation_status = 'approved'
        and s.publication_status = 'published'
    )
  );
drop policy if exists user_series_favorites_delete_own on public.user_series_favorites;
create policy user_series_favorites_delete_own on public.user_series_favorites
  for delete to authenticated using (user_id = auth.uid());

drop policy if exists user_episode_progress_select_own on public.user_episode_progress;
create policy user_episode_progress_select_own on public.user_episode_progress
  for select to authenticated using (user_id = auth.uid());
drop policy if exists user_episode_progress_insert_own_published on public.user_episode_progress;
create policy user_episode_progress_insert_own_published on public.user_episode_progress
  for insert to authenticated
  with check (
    user_id = auth.uid()
    and exists (
      select 1 from public.series_episodes e
      join public.series s on s.id = e.series_id
      where e.id = user_episode_progress.episode_id
        and e.moderation_status = 'approved' and e.publication_status = 'published'
        and s.moderation_status = 'approved' and s.publication_status = 'published'
    )
  );
drop policy if exists user_episode_progress_update_own_published on public.user_episode_progress;
create policy user_episode_progress_update_own_published on public.user_episode_progress
  for update to authenticated
  using (user_id = auth.uid())
  with check (
    user_id = auth.uid()
    and exists (
      select 1 from public.series_episodes e
      join public.series s on s.id = e.series_id
      where e.id = user_episode_progress.episode_id
        and e.moderation_status = 'approved' and e.publication_status = 'published'
        and s.moderation_status = 'approved' and s.publication_status = 'published'
    )
  );
drop policy if exists user_episode_progress_delete_own on public.user_episode_progress;
create policy user_episode_progress_delete_own on public.user_episode_progress
  for delete to authenticated using (user_id = auth.uid());

-- Evidence and YouTube table policies: read-only for owners/staff; writes RPC only.
drop policy if exists distribution_authorizations_select_own_or_staff on public.distribution_authorizations;
create policy distribution_authorizations_select_own_or_staff on public.distribution_authorizations
  for select to authenticated using (user_id = auth.uid() or public.is_moderator());
drop policy if exists distribution_authorization_events_select_own_or_staff on public.distribution_authorization_events;
create policy distribution_authorization_events_select_own_or_staff on public.distribution_authorization_events
  for select to authenticated
  using (
    public.is_moderator()
    or exists (
      select 1 from public.distribution_authorizations a
      where a.id = distribution_authorization_events.authorization_id and a.user_id = auth.uid()
    )
  );
drop policy if exists distribution_removal_requests_select_own_or_staff on public.distribution_removal_requests;
create policy distribution_removal_requests_select_own_or_staff on public.distribution_removal_requests
  for select to authenticated using (requester_id = auth.uid() or public.is_moderator());
drop policy if exists youtube_uploads_select_staff on public.youtube_uploads;
create policy youtube_uploads_select_staff on public.youtube_uploads
  for select to authenticated using (public.is_moderator());
drop policy if exists youtube_publication_events_select_staff on public.youtube_publication_events;
create policy youtube_publication_events_select_staff on public.youtube_publication_events
  for select to authenticated using (public.is_moderator());

-- ---------------------------------------------------------------------------
-- 9. Public read views (only approved + published content)
-- ---------------------------------------------------------------------------
create or replace view public.published_series
with (security_invoker = true) as
select
  s.id,
  s.slug,
  s.title,
  s.tagline,
  s.synopsis,
  s.description,
  s.release_year,
  s.country,
  s.language,
  s.production_company,
  s.release_info,
  s.poster_public_path,
  s.backdrop_public_path,
  s.trailer_url,
  s.official_website_url,
  s.is_featured,
  s.featured_order,
  s.genre_slugs,
  s.published_at,
  s.created_at,
  s.primary_genre_id,
  p.id as filmmaker_id,
  p.username as filmmaker_username,
  coalesce(nullif(fp.professional_name, ''), p.display_name) as filmmaker_name,
  p.display_name as filmmaker_display_name,
  p.avatar_path as filmmaker_avatar_path,
  p.role as filmmaker_role,
  p.social_links as filmmaker_social_links,
  g.name as primary_genre_name,
  g.slug as primary_genre_slug,
  coalesce(eps.season_count, 0)::int as season_count,
  coalesce(eps.episode_count, 0)::int as episode_count,
  coalesce(eps.episode_count, 0)::int as published_episode_count,
  lower(concat_ws(' ', s.title, s.tagline, s.synopsis, s.description, s.country, s.language,
    s.production_company, coalesce(fp.professional_name, p.display_name, ''), eps.episode_search)) as search_text
from public.series s
join public.profiles p on p.id = s.owner_id
left join public.filmmaker_profiles fp on fp.user_id = s.owner_id
left join public.genres g on g.id = s.primary_genre_id
join lateral (
  select
    count(distinct e.season_id) as season_count,
    count(*) as episode_count,
    string_agg(e.title || ' ' || coalesce(e.synopsis, ''), ' ') as episode_search
  from public.series_episodes e
  where e.series_id = s.id
    and e.moderation_status = 'approved'
    and e.publication_status = 'published'
) eps on eps.episode_count > 0
where s.moderation_status = 'approved'
  and s.publication_status = 'published';
grant select on public.published_series to anon, authenticated;

create or replace view public.published_episodes
with (security_invoker = true) as
select
  e.id,
  e.series_id,
  e.season_id,
  e.episode_number,
  ss.season_number,
  ss.title as season_title,
  ss.description as season_description,
  e.title,
  e.synopsis,
  e.runtime_minutes,
  e.release_date,
  e.thumbnail_public_path,
  e.viewing_url,
  e.ai_visual_use,
  e.published_at,
  e.created_at,
  s.slug as series_slug,
  s.title as series_title,
  s.synopsis as series_synopsis,
  s.poster_public_path as series_poster_public_path,
  s.backdrop_public_path as series_backdrop_public_path,
  s.trailer_url as series_trailer_url,
  s.genre_slugs as series_genre_slugs,
  s.primary_genre_id as series_primary_genre_id,
  p.id as filmmaker_id,
  p.username as filmmaker_username,
  coalesce(nullif(fp.professional_name, ''), p.display_name) as filmmaker_name,
  p.avatar_path as filmmaker_avatar_path,
  p.role as filmmaker_role,
  p.social_links as filmmaker_social_links,
  s.owner_id,
  g.name as primary_genre_name,
  g.slug as primary_genre_slug
from public.series_episodes e
join public.series s on s.id = e.series_id
join public.series_seasons ss on ss.id = e.season_id
join public.profiles p on p.id = s.owner_id
left join public.filmmaker_profiles fp on fp.user_id = s.owner_id
left join public.genres g on g.id = s.primary_genre_id
where e.moderation_status = 'approved'
  and e.publication_status = 'published'
  and s.moderation_status = 'approved'
  and s.publication_status = 'published';
grant select on public.published_episodes to anon, authenticated;

create or replace view public.published_series_credits
with (security_invoker = true) as
select c.id, c.series_id, c.profile_id, c.person_name, c.credit_type, c.display_order, s.slug
from public.series_credits c
join public.series s on s.id = c.series_id
where s.moderation_status = 'approved' and s.publication_status = 'published';
grant select on public.published_series_credits to anon, authenticated;

create or replace view public.published_episode_credits
with (security_invoker = true) as
select c.id, c.episode_id, c.profile_id, c.person_name, c.credit_type, c.display_order, e.series_id
from public.episode_credits c
join public.series_episodes e on e.id = c.episode_id
join public.series s on s.id = e.series_id
where e.moderation_status = 'approved' and e.publication_status = 'published'
  and s.moderation_status = 'approved' and s.publication_status = 'published';
grant select on public.published_episode_credits to anon, authenticated;

-- Public metadata view for confirmed official YouTube uploads only.
create or replace view public.published_youtube_uploads as
select id, work_type, film_id, episode_id, video_id, video_url, title, published_at
from public.youtube_uploads
where status = 'published' and video_id is not null;
grant select on public.published_youtube_uploads to anon, authenticated;

-- ---------------------------------------------------------------------------
-- 10. Storage bucket for published series artwork
-- ---------------------------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('series-media', 'series-media', true, 10485760, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do update
  set public = excluded.public,
      file_size_limit = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "series_media_read" on storage.objects;
drop policy if exists "series_media_insert_staff" on storage.objects;
drop policy if exists "series_media_update_staff" on storage.objects;
drop policy if exists "series_media_delete_staff" on storage.objects;
create policy "series_media_read" on storage.objects
  for select to anon, authenticated
  using (bucket_id = 'series-media');
create policy "series_media_insert_staff" on storage.objects
  for insert to authenticated
  with check (
    bucket_id = 'series-media'
    and public.is_moderator()
    and lower(name) ~ '\.(jpg|jpeg|png|webp)$'
    and exists (
      select 1 from public.series s
      where s.id::text = (storage.foldername(name))[1]
    )
  );
create policy "series_media_update_staff" on storage.objects
  for update to authenticated
  using (bucket_id = 'series-media' and public.is_moderator())
  with check (bucket_id = 'series-media' and public.is_moderator() and lower(name) ~ '\.(jpg|jpeg|png|webp)$');
create policy "series_media_delete_staff" on storage.objects
  for delete to authenticated
  using (bucket_id = 'series-media' and public.is_moderator());

-- ---------------------------------------------------------------------------
-- 11. Authorization RPCs
-- ---------------------------------------------------------------------------
create or replace function public.record_distribution_authorization(
  p_work_type text,
  p_film_id uuid,
  p_episode_id uuid,
  p_checkbox_1 boolean,
  p_checkbox_2 boolean,
  p_rights_declarations jsonb,
  p_ip_address text default null,
  p_user_agent text default null
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_email text;
  v_agreement public.distribution_agreement_versions%rowtype;
  v_title text;
  v_series_id uuid;
  v_declarations jsonb := coalesce(p_rights_declarations, '{}'::jsonb);
  v_auth_id uuid;
  v_old_id uuid;
  v_ip text := nullif(left(trim(coalesce(p_ip_address, '')), 64), '');
  v_agent text := nullif(left(trim(coalesce(p_user_agent, '')), 500), '');
begin
  if v_uid is null then
    raise exception 'authentication required' using errcode = '42501';
  end if;
  if p_checkbox_1 is not true or p_checkbox_2 is not true then
    raise exception 'both affirmative agreement checkboxes are required' using errcode = '22023';
  end if;
  if jsonb_typeof(v_declarations) <> 'object' then
    raise exception 'rights declarations are required' using errcode = '22023';
  end if;
  if coalesce((v_declarations ->> 'music')::boolean, false) is not true
     or coalesce((v_declarations ->> 'footage')::boolean, false) is not true
     or coalesce((v_declarations ->> 'artwork')::boolean, false) is not true
     or coalesce((v_declarations ->> 'performances')::boolean, false) is not true
     or coalesce((v_declarations ->> 'other_third_party')::boolean, false) is not true then
    raise exception 'all required rights confirmations must be accepted' using errcode = '22023';
  end if;
  if p_work_type = 'film' then
    if p_film_id is null or p_episode_id is not null then
      raise exception 'invalid film authorization target' using errcode = '22023';
    end if;
    select f.title into v_title
    from public.films f
    where f.id = p_film_id and f.owner_id = v_uid;
    if v_title is null then
      raise exception 'film not found' using errcode = 'P0002';
    end if;
  elsif p_work_type = 'episode' then
    if p_episode_id is null or p_film_id is not null then
      raise exception 'invalid episode authorization target' using errcode = '22023';
    end if;
    select e.title, e.series_id into v_title, v_series_id
    from public.series_episodes e
    join public.series s on s.id = e.series_id
    where e.id = p_episode_id and s.owner_id = v_uid;
    if v_title is null then
      raise exception 'episode not found' using errcode = 'P0002';
    end if;
  else
    raise exception 'invalid work type' using errcode = '22023';
  end if;

  select * into v_agreement from public.distribution_agreement_versions where is_current limit 1;
  if not found then
    raise exception 'distribution agreement unavailable' using errcode = 'P0001';
  end if;
  select u.email into v_email from auth.users u where u.id = v_uid;
  if v_email is null then
    raise exception 'account email unavailable' using errcode = 'P0001';
  end if;

  perform set_config('app.authorization_status_change', 'on', true);
  if p_work_type = 'film' then
    select a.id into v_old_id from public.distribution_authorizations a
      where a.work_type = 'film' and a.film_id = p_film_id and a.status = 'active' for update;
    if v_old_id is not null then
      update public.distribution_authorizations set status = 'superseded' where id = v_old_id;
      insert into public.distribution_authorization_events (authorization_id, event_type, actor_id, actor_role, notes)
      values (v_old_id, 'superseded', v_uid, 'creator', 'Superseded by a new affirmative acceptance');
    end if;
  else
    select a.id into v_old_id from public.distribution_authorizations a
      where a.work_type = 'episode' and a.episode_id = p_episode_id and a.status = 'active' for update;
    if v_old_id is not null then
      update public.distribution_authorizations set status = 'superseded' where id = v_old_id;
      insert into public.distribution_authorization_events (authorization_id, event_type, actor_id, actor_role, notes)
      values (v_old_id, 'superseded', v_uid, 'creator', 'Superseded by a new affirmative acceptance');
    end if;
  end if;
  perform set_config('app.authorization_status_change', '', true);

  insert into public.distribution_authorizations (
    user_id, accepted_email, work_type, film_id, episode_id, series_id, work_title,
    agreement_version, agreement_text, agreement_sha256, checkbox_1_accepted, checkbox_2_accepted,
    rights_declarations, ip_address, user_agent, status
  ) values (
    v_uid, left(lower(trim(v_email)), 254), p_work_type, p_film_id, p_episode_id, v_series_id, v_title,
    v_agreement.version, v_agreement.body_text, v_agreement.sha256, true, true,
    v_declarations, v_ip, v_agent, 'active'
  ) returning id into v_auth_id;

  insert into public.distribution_authorization_events (authorization_id, event_type, actor_id, actor_role, metadata)
  values (v_auth_id, 'accepted', v_uid, 'creator', jsonb_build_object(
    'agreement_version', v_agreement.version,
    'agreement_sha256', v_agreement.sha256,
    'work_type', p_work_type,
    'film_id', p_film_id,
    'episode_id', p_episode_id
  ));

  return v_auth_id;
end;
$$;
revoke all on function public.record_distribution_authorization(text, uuid, uuid, boolean, boolean, jsonb, text, text) from public;
grant execute on function public.record_distribution_authorization(text, uuid, uuid, boolean, boolean, jsonb, text, text) to authenticated;

-- ---------------------------------------------------------------------------
-- 12. Creator submission/moderation/publication RPCs for series + episodes
-- ---------------------------------------------------------------------------
create or replace function public.submit_episode_for_review(p_episode_id uuid, p_guidelines_confirmed boolean)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  e public.series_episodes%rowtype;
  s public.series%rowtype;
  v_auth_count integer;
begin
  if v_uid is null then raise exception 'authentication required' using errcode = '42501'; end if;
  if p_guidelines_confirmed is not true then
    raise exception 'you must confirm the submission guidelines' using errcode = '22023';
  end if;
  select * into e from public.series_episodes where id = p_episode_id for update;
  if not found then raise exception 'episode not found' using errcode = 'P0002'; end if;
  select * into s from public.series where id = e.series_id for update;
  if s.owner_id <> v_uid then raise exception 'episode not found' using errcode = 'P0002'; end if;
  if e.moderation_status not in ('draft', 'changes_requested') then
    raise exception 'this episode cannot be submitted in its current state' using errcode = '22023';
  end if;
  if char_length(trim(e.title)) < 1 or char_length(trim(e.synopsis)) < 20 then
    raise exception 'an episode title and synopsis of at least 20 characters are required' using errcode = '22023';
  end if;
  if e.runtime_minutes is null then raise exception 'an episode runtime is required' using errcode = '22023'; end if;
  if e.viewing_url is null then raise exception 'a viewing link is required' using errcode = '22023'; end if;
  if e.thumbnail_path is null then raise exception 'an episode thumbnail is required' using errcode = '22023'; end if;
  if e.ai_visual_use is null or e.ai_confirmed_at is null then
    raise exception 'you must answer the Human-Created Film Policy AI-use question before submitting' using errcode = '22023';
  end if;
  if e.ai_policy_version is distinct from public.current_human_created_film_policy_version() then
    raise exception 'the Human-Created Film Policy has been updated; please confirm your AI-use disclosure again' using errcode = '22023';
  end if;
  select count(*) into v_auth_count from public.distribution_authorizations a
    where a.work_type = 'episode' and a.episode_id = e.id and a.user_id = v_uid
      and a.status = 'active' and a.checkbox_1_accepted and a.checkbox_2_accepted
      and a.agreement_version = public.current_distribution_agreement_version();
  if v_auth_count < 1 then
    raise exception 'the mandatory YouTube distribution agreement must be accepted for this episode before submission' using errcode = '22023';
  end if;

  perform set_config('app.privileged_op', 'on', true);
  update public.series_episodes
    set moderation_status = 'pending_review', submitted_at = now()
    where id = e.id;
  perform set_config('app.privileged_op', '', true);

  insert into public.moderation_audit_logs (film_id, series_id, episode_id, actor_id, action, previous_status, new_status, entity_type, metadata)
  values (null, s.id, e.id, v_uid, 'episode_submitted', e.moderation_status, 'pending_review', 'episode',
    jsonb_build_object('ai_visual_use', e.ai_visual_use, 'ai_policy_version', e.ai_policy_version));

  insert into public.notifications (user_id, type, title, body, link_path, metadata)
  values (v_uid, 'submission_received', 'Episode submitted for review',
    'Your episode "' || e.title || '" is now pending review.', '/dashboard/series/' || s.id,
    jsonb_build_object('series_id', s.id, 'episode_id', e.id));
end;
$$;
revoke all on function public.submit_episode_for_review(uuid, boolean) from public;
grant execute on function public.submit_episode_for_review(uuid, boolean) to authenticated;

create or replace function public.submit_series_for_review(p_series_id uuid, p_guidelines_confirmed boolean)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  s public.series%rowtype;
  v_slug text;
  v_ready integer := 0;
  v_ep public.series_episodes%rowtype;
  v_genre_count integer;
begin
  if v_uid is null then raise exception 'authentication required' using errcode = '42501'; end if;
  if p_guidelines_confirmed is not true then
    raise exception 'you must confirm the submission guidelines' using errcode = '22023';
  end if;
  select * into s from public.series where id = p_series_id for update;
  if not found or s.owner_id <> v_uid then raise exception 'series not found' using errcode = 'P0002'; end if;
  if s.moderation_status not in ('draft', 'changes_requested') then
    raise exception 'this series cannot be submitted in its current state' using errcode = '22023';
  end if;
  if char_length(trim(s.title)) < 1 or char_length(trim(s.synopsis)) < 20 then
    raise exception 'a series title and synopsis of at least 20 characters are required' using errcode = '22023';
  end if;
  if s.release_year is null or s.primary_genre_id is null
     or coalesce(trim(s.country), '') = '' or coalesce(trim(s.language), '') = '' then
    raise exception 'release year, primary genre, country and language are required' using errcode = '22023';
  end if;
  if s.poster_path is null then raise exception 'a series poster is required' using errcode = '22023'; end if;
  select count(*) into v_genre_count from public.series_genres where series_id = p_series_id;
  if v_genre_count < 1 then raise exception 'at least one genre is required' using errcode = '22023'; end if;

  for v_ep in select * from public.series_episodes where series_id = p_series_id and moderation_status in ('draft', 'changes_requested') for update loop
    if char_length(trim(v_ep.title)) >= 1 and char_length(trim(v_ep.synopsis)) >= 20
       and v_ep.runtime_minutes is not null and v_ep.viewing_url is not null and v_ep.thumbnail_path is not null
       and v_ep.ai_visual_use is not null and v_ep.ai_policy_version = public.current_human_created_film_policy_version()
       and exists (
         select 1 from public.distribution_authorizations a
         where a.work_type = 'episode' and a.episode_id = v_ep.id and a.user_id = v_uid
           and a.status = 'active' and a.checkbox_1_accepted and a.checkbox_2_accepted
           and a.agreement_version = public.current_distribution_agreement_version()
       ) then
      v_ready := v_ready + 1;
    end if;
  end loop;
  if v_ready < 1 then
    raise exception 'at least one complete episode with its own accepted YouTube distribution agreement is required' using errcode = '22023';
  end if;

  v_slug := coalesce(s.slug, public.generate_series_slug(s.title));
  perform set_config('app.privileged_op', 'on', true);
  update public.series set moderation_status = 'pending_review', submitted_at = now(),
    guidelines_accepted_at = now(), slug = v_slug where id = p_series_id;
  for v_ep in select * from public.series_episodes where series_id = p_series_id and moderation_status in ('draft', 'changes_requested') for update loop
    if char_length(trim(v_ep.title)) >= 1 and char_length(trim(v_ep.synopsis)) >= 20
       and v_ep.runtime_minutes is not null and v_ep.viewing_url is not null and v_ep.thumbnail_path is not null
       and v_ep.ai_visual_use is not null and v_ep.ai_policy_version = public.current_human_created_film_policy_version()
       and exists (
         select 1 from public.distribution_authorizations a
         where a.work_type = 'episode' and a.episode_id = v_ep.id and a.user_id = v_uid
           and a.status = 'active' and a.checkbox_1_accepted and a.checkbox_2_accepted
           and a.agreement_version = public.current_distribution_agreement_version()
       ) then
      update public.series_episodes set moderation_status = 'pending_review', submitted_at = now() where id = v_ep.id;
    end if;
  end loop;
  perform set_config('app.privileged_op', '', true);

  insert into public.moderation_audit_logs (film_id, series_id, actor_id, action, previous_status, new_status, entity_type, metadata)
  values (null, p_series_id, v_uid, 'series_submitted', s.moderation_status, 'pending_review', 'series',
    jsonb_build_object('slug', v_slug, 'ready_episode_count', v_ready));
  insert into public.notifications (user_id, type, title, body, link_path, metadata)
  values (v_uid, 'submission_received', 'Series submission received for review',
    'Your series "' || s.title || '" is now pending review.', '/dashboard/series/' || p_series_id,
    jsonb_build_object('series_id', p_series_id));
end;
$$;
revoke all on function public.submit_series_for_review(uuid, boolean) from public;
grant execute on function public.submit_series_for_review(uuid, boolean) to authenticated;

create or replace function public.moderate_series(
  p_series_id uuid, p_decision text, p_private_notes text default null,
  p_filmmaker_feedback text default null, p_reason text default null, p_violation_category text default null
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  s public.series%rowtype;
  v_feedback text := nullif(trim(coalesce(p_filmmaker_feedback, '')), '');
  v_private text := nullif(trim(coalesce(p_private_notes, '')), '');
  v_reason text := nullif(trim(coalesce(p_reason, '')), '');
  v_category text := nullif(trim(coalesce(p_violation_category, '')), '');
  v_type text;
  v_title text;
begin
  if not public.is_moderator() then raise exception 'moderator access required' using errcode = '42501'; end if;
  if p_decision not in ('approved', 'rejected', 'changes_requested') then
    raise exception 'invalid moderation decision' using errcode = '22023';
  end if;
  if p_decision in ('rejected', 'changes_requested') and v_feedback is null then
    raise exception 'feedback is required' using errcode = '22023';
  end if;
  if v_category is not null and v_category not in ('ai_generated_visuals', 'rights_issue', 'misleading_information', 'inappropriate_content', 'other') then
    raise exception 'invalid violation category' using errcode = '22023';
  end if;
  if v_category is not null and p_decision <> 'rejected' then
    raise exception 'a violation category can only be recorded when rejecting' using errcode = '22023';
  end if;
  select * into s from public.series where id = p_series_id for update;
  if not found then raise exception 'series not found' using errcode = 'P0002'; end if;
  if s.moderation_status <> 'pending_review' then
    raise exception 'only series pending review can be moderated' using errcode = '22023';
  end if;
  perform set_config('app.privileged_op', 'on', true);
  update public.series set moderation_status = p_decision,
    approved_at = case when p_decision = 'approved' then now() else null end
    where id = p_series_id;
  perform set_config('app.privileged_op', '', true);

  insert into public.series_moderation_reviews (series_id, moderator_id, decision, private_notes, filmmaker_feedback, violation_category)
  values (p_series_id, v_uid, p_decision, v_private, v_feedback, v_category);
  insert into public.moderation_audit_logs (series_id, actor_id, action, previous_status, new_status, reason, entity_type, metadata)
  values (p_series_id, v_uid, p_decision, s.moderation_status, p_decision, coalesce(v_reason, v_feedback), 'series',
    jsonb_build_object('violation_category', v_category));
  v_type := case p_decision when 'approved' then 'submission_approved' when 'rejected' then 'submission_rejected' else 'changes_requested' end;
  v_title := case p_decision when 'approved' then 'Series approved' when 'rejected' then 'Series not accepted' else 'Changes requested' end;
  insert into public.notifications (user_id, type, title, body, link_path, metadata)
  values (s.owner_id, v_type, v_title,
    case p_decision
      when 'approved' then 'Your series "' || s.title || '" was approved. It can now be published by the moderation team.'
      when 'rejected' then 'Your series "' || s.title || '" was not accepted. Feedback: ' || coalesce(v_feedback, '')
      else 'A moderator requested changes to "' || s.title || '". Feedback: ' || coalesce(v_feedback, '')
    end,
    '/dashboard/series/' || p_series_id,
    jsonb_build_object('series_id', p_series_id, 'decision', p_decision));
end;
$$;
revoke all on function public.moderate_series(uuid, text, text, text, text, text) from public;
grant execute on function public.moderate_series(uuid, text, text, text, text, text) to authenticated;

create or replace function public.moderate_episode(
  p_episode_id uuid, p_decision text, p_private_notes text default null,
  p_filmmaker_feedback text default null, p_reason text default null, p_violation_category text default null
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  e public.series_episodes%rowtype;
  s public.series%rowtype;
  v_feedback text := nullif(trim(coalesce(p_filmmaker_feedback, '')), '');
  v_private text := nullif(trim(coalesce(p_private_notes, '')), '');
  v_reason text := nullif(trim(coalesce(p_reason, '')), '');
  v_category text := nullif(trim(coalesce(p_violation_category, '')), '');
  v_type text;
  v_title text;
begin
  if not public.is_moderator() then raise exception 'moderator access required' using errcode = '42501'; end if;
  if p_decision not in ('approved', 'rejected', 'changes_requested') then
    raise exception 'invalid moderation decision' using errcode = '22023';
  end if;
  if p_decision in ('rejected', 'changes_requested') and v_feedback is null then
    raise exception 'feedback is required' using errcode = '22023';
  end if;
  if v_category is not null and v_category not in ('ai_generated_visuals', 'rights_issue', 'misleading_information', 'inappropriate_content', 'other') then
    raise exception 'invalid violation category' using errcode = '22023';
  end if;
  if v_category is not null and p_decision <> 'rejected' then
    raise exception 'a violation category can only be recorded when rejecting' using errcode = '22023';
  end if;
  select * into e from public.series_episodes where id = p_episode_id for update;
  if not found then raise exception 'episode not found' using errcode = 'P0002'; end if;
  select * into s from public.series where id = e.series_id;
  if e.moderation_status <> 'pending_review' then
    raise exception 'only episodes pending review can be moderated' using errcode = '22023';
  end if;
  perform set_config('app.privileged_op', 'on', true);
  update public.series_episodes set moderation_status = p_decision,
    approved_at = case when p_decision = 'approved' then now() else null end
    where id = p_episode_id;
  perform set_config('app.privileged_op', '', true);
  insert into public.series_moderation_reviews (series_id, episode_id, moderator_id, decision, private_notes, filmmaker_feedback, violation_category)
  values (s.id, p_episode_id, v_uid, p_decision, v_private, v_feedback, v_category);
  insert into public.moderation_audit_logs (series_id, episode_id, actor_id, action, previous_status, new_status, reason, entity_type, metadata)
  values (s.id, p_episode_id, v_uid, p_decision, e.moderation_status, p_decision, coalesce(v_reason, v_feedback), 'episode',
    jsonb_build_object('violation_category', v_category, 'ai_visual_use', e.ai_visual_use, 'ai_policy_version', e.ai_policy_version));
  v_type := case p_decision when 'approved' then 'submission_approved' when 'rejected' then 'submission_rejected' else 'changes_requested' end;
  v_title := case p_decision when 'approved' then 'Episode approved' when 'rejected' then 'Episode not accepted' else 'Episode changes requested' end;
  insert into public.notifications (user_id, type, title, body, link_path, metadata)
  values (s.owner_id, v_type, v_title,
    case p_decision
      when 'approved' then 'Your episode "' || e.title || '" was approved. It can now be published by the moderation team.'
      when 'rejected' then 'Your episode "' || e.title || '" was not accepted. Feedback: ' || coalesce(v_feedback, '')
      else 'A moderator requested changes to "' || e.title || '". Feedback: ' || coalesce(v_feedback, '')
    end,
    '/dashboard/series/' || s.id,
    jsonb_build_object('series_id', s.id, 'episode_id', p_episode_id, 'decision', p_decision));
end;
$$;
revoke all on function public.moderate_episode(uuid, text, text, text, text, text) from public;
grant execute on function public.moderate_episode(uuid, text, text, text, text, text) to authenticated;

create or replace function public.set_series_publication(
  p_series_id uuid, p_publish boolean,
  p_poster_public_path text default null, p_backdrop_public_path text default null,
  p_episode_thumbs jsonb default '{}'::jsonb
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  s public.series%rowtype;
  v_poster text := nullif(trim(coalesce(p_poster_public_path, '')), '');
  v_backdrop text := nullif(trim(coalesce(p_backdrop_public_path, '')), '');
  v_thumbs jsonb := coalesce(p_episode_thumbs, '{}'::jsonb);
  v_approved integer;
  e public.series_episodes%rowtype;
  v_thumb text;
begin
  if not public.is_moderator() then raise exception 'moderator access required' using errcode = '42501'; end if;
  select * into s from public.series where id = p_series_id for update;
  if not found then raise exception 'series not found' using errcode = 'P0002'; end if;
  if p_publish then
    if s.moderation_status <> 'approved' then raise exception 'only approved series can be published' using errcode = '22023'; end if;
    if s.publication_status = 'published' then raise exception 'this series is already published' using errcode = '22023'; end if;
    if s.slug is null then raise exception 'the series needs a slug before publishing' using errcode = '22023'; end if;
    v_poster := coalesce(v_poster, s.poster_public_path);
    if v_poster is null then raise exception 'a public poster copy is required before publishing' using errcode = '22023'; end if;
    select count(*) into v_approved from public.series_episodes where series_id = p_series_id and moderation_status = 'approved';
    if v_approved < 1 then raise exception 'at least one approved episode is required before publishing' using errcode = '22023'; end if;
    for e in select * from public.series_episodes where series_id = p_series_id and moderation_status = 'approved' loop
      v_thumb := nullif(trim(coalesce(v_thumbs ->> e.id::text, '')), '');
      if v_thumb is null then
        raise exception 'public thumbnail copies are required for all approved episodes before publishing' using errcode = '22023';
      end if;
    end loop;
    perform set_config('app.privileged_op', 'on', true);
    update public.series set publication_status = 'published', published_at = coalesce(published_at, now()),
      poster_public_path = v_poster, backdrop_public_path = coalesce(v_backdrop, backdrop_public_path)
      where id = p_series_id;
    for e in select * from public.series_episodes where series_id = p_series_id and moderation_status = 'approved' loop
      update public.series_episodes set publication_status = 'published',
        published_at = coalesce(published_at, now()),
        thumbnail_public_path = nullif(trim(coalesce(v_thumbs ->> e.id::text, '')), '')
        where id = e.id;
    end loop;
    perform set_config('app.privileged_op', '', true);
    insert into public.moderation_audit_logs (series_id, actor_id, action, previous_status, new_status, entity_type)
    values (p_series_id, v_uid, 'published', 'unpublished', 'published', 'series');
    insert into public.notifications (user_id, type, title, body, link_path, metadata)
    values (s.owner_id, 'film_published', 'Your series is now live',
      'Your series "' || s.title || '" has been published to the public Indie Society catalogue.',
      '/series/' || s.slug, jsonb_build_object('series_id', p_series_id, 'slug', s.slug));
  else
    if s.publication_status <> 'published' then raise exception 'this series is not published' using errcode = '22023'; end if;
    perform set_config('app.privileged_op', 'on', true);
    update public.series set publication_status = 'unpublished', is_featured = false, featured_order = null,
      poster_public_path = null, backdrop_public_path = null where id = p_series_id;
    update public.series_episodes set publication_status = 'unpublished', thumbnail_public_path = null
      where series_id = p_series_id;
    perform set_config('app.privileged_op', '', true);
    insert into public.moderation_audit_logs (series_id, actor_id, action, previous_status, new_status, entity_type)
    values (p_series_id, v_uid, 'unpublished', 'published', 'unpublished', 'series');
    insert into public.notifications (user_id, type, title, body, link_path, metadata)
    values (s.owner_id, 'film_unpublished', 'Your series was unpublished',
      'Your series "' || s.title || '" is no longer visible in the public catalogue.',
      '/dashboard/series/' || p_series_id, jsonb_build_object('series_id', p_series_id));
  end if;
end;
$$;
revoke all on function public.set_series_publication(uuid, boolean, text, text, jsonb) from public;
grant execute on function public.set_series_publication(uuid, boolean, text, text, jsonb) to authenticated;

create or replace function public.set_episode_publication(
  p_episode_id uuid, p_publish boolean, p_thumbnail_public_path text default null
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  e public.series_episodes%rowtype;
  s public.series%rowtype;
  v_thumb text := nullif(trim(coalesce(p_thumbnail_public_path, '')), '');
begin
  if not public.is_moderator() then raise exception 'moderator access required' using errcode = '42501'; end if;
  select * into e from public.series_episodes where id = p_episode_id for update;
  if not found then raise exception 'episode not found' using errcode = 'P0002'; end if;
  select * into s from public.series where id = e.series_id;
  if p_publish then
    if e.moderation_status <> 'approved' then raise exception 'only approved episodes can be published' using errcode = '22023'; end if;
    if s.moderation_status <> 'approved' or s.publication_status <> 'published' then
      raise exception 'the series must be approved and published before publishing episodes' using errcode = '22023';
    end if;
    if e.publication_status = 'published' then raise exception 'this episode is already published' using errcode = '22023'; end if;
    v_thumb := coalesce(v_thumb, e.thumbnail_public_path);
    if v_thumb is null then raise exception 'a public episode thumbnail is required before publishing' using errcode = '22023'; end if;
    perform set_config('app.privileged_op', 'on', true);
    update public.series_episodes set publication_status = 'published', published_at = coalesce(published_at, now()),
      thumbnail_public_path = v_thumb where id = p_episode_id;
    perform set_config('app.privileged_op', '', true);
    insert into public.moderation_audit_logs (series_id, episode_id, actor_id, action, previous_status, new_status, entity_type)
    values (s.id, p_episode_id, v_uid, 'published', 'unpublished', 'published', 'episode');
    insert into public.notifications (user_id, type, title, body, link_path, metadata)
    values (s.owner_id, 'film_published', 'Your episode is now live',
      'Your episode "' || e.title || '" has been published.', '/series/' || s.slug,
      jsonb_build_object('series_id', s.id, 'episode_id', p_episode_id));
  else
    if e.publication_status <> 'published' then raise exception 'this episode is not published' using errcode = '22023'; end if;
    perform set_config('app.privileged_op', 'on', true);
    update public.series_episodes set publication_status = 'unpublished', thumbnail_public_path = null where id = p_episode_id;
    perform set_config('app.privileged_op', '', true);
    insert into public.moderation_audit_logs (series_id, episode_id, actor_id, action, previous_status, new_status, entity_type)
    values (s.id, p_episode_id, v_uid, 'unpublished', 'published', 'unpublished', 'episode');
    insert into public.notifications (user_id, type, title, body, link_path, metadata)
    values (s.owner_id, 'film_unpublished', 'Your episode was unpublished',
      'Your episode "' || e.title || '" is no longer publicly visible.', '/dashboard/series/' || s.id,
      jsonb_build_object('series_id', s.id, 'episode_id', p_episode_id));
  end if;
end;
$$;
revoke all on function public.set_episode_publication(uuid, boolean, text) from public;
grant execute on function public.set_episode_publication(uuid, boolean, text) to authenticated;

create or replace function public.set_series_featured(p_series_id uuid, p_featured boolean, p_order integer default null)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  s public.series%rowtype;
begin
  if not public.is_admin() then raise exception 'administrator access required' using errcode = '42501'; end if;
  if p_featured and p_order is not null and (p_order < 0 or p_order > 10000) then raise exception 'invalid featured order' using errcode = '22023'; end if;
  select * into s from public.series where id = p_series_id for update;
  if not found then raise exception 'series not found' using errcode = 'P0002'; end if;
  if p_featured and (s.moderation_status <> 'approved' or s.publication_status <> 'published') then
    raise exception 'only published series can be featured' using errcode = '22023';
  end if;
  perform set_config('app.privileged_op', 'on', true);
  update public.series set is_featured = p_featured, featured_order = case when p_featured then p_order else null end where id = p_series_id;
  perform set_config('app.privileged_op', '', true);
  insert into public.moderation_audit_logs (series_id, actor_id, action, previous_status, new_status, entity_type, metadata)
  values (p_series_id, v_uid, case when p_featured then 'featured' else 'unfeatured' end,
    s.publication_status, s.publication_status, 'series', jsonb_build_object('is_featured', p_featured, 'featured_order', p_order));
end;
$$;
revoke all on function public.set_series_featured(uuid, boolean, integer) from public;
grant execute on function public.set_series_featured(uuid, boolean, integer) to authenticated;

-- ---------------------------------------------------------------------------
-- 13. Mandatory authorization enforcement for new film submissions + removal
-- ---------------------------------------------------------------------------
create or replace function public.submit_film_for_review(p_film_id uuid, p_guidelines_confirmed boolean)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  f public.films%rowtype;
  v_uid uuid := auth.uid();
  v_credit_count integer;
  v_genre_count integer;
  v_slug text;
  v_auth_count integer;
begin
  if v_uid is null then raise exception 'authentication required' using errcode = '42501'; end if;
  if p_guidelines_confirmed is not true then
    raise exception 'you must confirm the submission guidelines' using errcode = '22023';
  end if;
  select * into f from public.films where id = p_film_id for update;
  if not found or f.owner_id <> v_uid then raise exception 'submission not found' using errcode = 'P0002'; end if;
  if f.moderation_status not in ('draft', 'changes_requested') then
    raise exception 'this submission cannot be submitted in its current state' using errcode = '22023';
  end if;
  if char_length(trim(f.title)) < 1 then raise exception 'a film title is required' using errcode = '22023'; end if;
  if char_length(trim(f.synopsis)) < 20 then raise exception 'the synopsis must be at least 20 characters' using errcode = '22023'; end if;
  if f.release_year is null then raise exception 'a release year is required' using errcode = '22023'; end if;
  if f.runtime_minutes is null then raise exception 'a runtime is required' using errcode = '22023'; end if;
  if f.primary_genre_id is null then raise exception 'a primary genre is required' using errcode = '22023'; end if;
  if coalesce(trim(f.country), '') = '' then raise exception 'a country is required' using errcode = '22023'; end if;
  if coalesce(trim(f.language), '') = '' then raise exception 'a language is required' using errcode = '22023'; end if;
  if f.poster_path is null then raise exception 'a poster image is required' using errcode = '22023'; end if;
  if not f.is_original_work or not f.has_artwork_permission then
    raise exception 'the rights declarations must be confirmed' using errcode = '22023';
  end if;
  if f.ai_visual_use is null or f.ai_confirmed_at is null then
    raise exception 'you must answer the Human-Created Film Policy question about generative AI use in visual elements before submitting' using errcode = '22023';
  end if;
  if f.ai_policy_version is distinct from public.current_human_created_film_policy_version() then
    raise exception 'the Human-Created Film Policy has been updated; please review it and confirm your AI-use disclosure again before submitting' using errcode = '22023';
  end if;
  if f.youtube_authorization_required then
    select count(*) into v_auth_count from public.distribution_authorizations a
      where a.work_type = 'film' and a.film_id = f.id and a.user_id = v_uid
        and a.status = 'active' and a.checkbox_1_accepted and a.checkbox_2_accepted
        and a.agreement_version = public.current_distribution_agreement_version();
    if v_auth_count < 1 then
      raise exception 'the mandatory YouTube distribution agreement must be accepted before submitting this film' using errcode = '22023';
    end if;
  end if;
  select count(*) into v_credit_count from public.credits c where c.film_id = p_film_id and c.credit_type = 'director';
  if v_credit_count < 1 then raise exception 'at least one director credit is required' using errcode = '22023'; end if;
  select count(*) into v_genre_count from public.film_genres fg where fg.film_id = p_film_id;
  if v_genre_count < 1 then raise exception 'at least one genre is required' using errcode = '22023'; end if;

  v_slug := coalesce(f.slug, public.generate_film_slug(f.title));
  perform set_config('app.privileged_op', 'on', true);
  update public.films set moderation_status = 'pending_review', submitted_at = now(),
    guidelines_accepted_at = now(), slug = v_slug where id = p_film_id;
  perform set_config('app.privileged_op', '', true);
  insert into public.moderation_audit_logs (film_id, actor_id, action, previous_status, new_status, entity_type, metadata)
  values (p_film_id, v_uid, 'submitted', f.moderation_status, 'pending_review', 'film',
    jsonb_build_object('ai_visual_use', f.ai_visual_use, 'ai_policy_version', f.ai_policy_version,
      'ai_confirmed_at', f.ai_confirmed_at, 'ai_visual_use_explanation', f.ai_visual_use_explanation));
  insert into public.notifications (user_id, type, title, body, link_path, metadata)
  values (v_uid, 'submission_received', 'Submission received for review',
    'Your film "' || f.title || '" is now pending review. We will notify you here when a moderator has reviewed it.',
    '/dashboard/films/' || p_film_id, jsonb_build_object('film_id', p_film_id));
end;
$$;
revoke all on function public.submit_film_for_review(uuid, boolean) from public;
grant execute on function public.submit_film_for_review(uuid, boolean) to authenticated;

create or replace function public.create_distribution_removal_request(
  p_work_type text, p_film_id uuid, p_episode_id uuid, p_scope text,
  p_reason text, p_details text default null
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_title text;
  v_series_id uuid;
  v_id uuid;
  v_details text := nullif(trim(coalesce(p_details, '')), '');
begin
  if v_uid is null then raise exception 'authentication required' using errcode = '42501'; end if;
  if p_scope not in ('youtube_only', 'website_only', 'both') then raise exception 'invalid scope' using errcode = '22023'; end if;
  if p_reason not in ('withdrawal', 'dispute', 'rights_claim', 'removal', 'other') then raise exception 'invalid reason' using errcode = '22023'; end if;
  if p_work_type = 'film' then
    if p_film_id is null or p_episode_id is not null then raise exception 'invalid film target' using errcode = '22023'; end if;
    select f.title into v_title from public.films f where f.id = p_film_id and f.owner_id = v_uid;
  elsif p_work_type = 'episode' then
    if p_episode_id is null or p_film_id is not null then raise exception 'invalid episode target' using errcode = '22023'; end if;
    select e.title, e.series_id into v_title, v_series_id from public.series_episodes e
      join public.series s on s.id = e.series_id
      where e.id = p_episode_id and s.owner_id = v_uid;
  else
    raise exception 'invalid work type' using errcode = '22023';
  end if;
  if v_title is null then raise exception 'work not found' using errcode = 'P0002'; end if;
  if exists (
    select 1 from public.distribution_removal_requests r
    where r.requester_id = v_uid and r.work_type = p_work_type
      and ((p_work_type = 'film' and r.film_id = p_film_id) or (p_work_type = 'episode' and r.episode_id = p_episode_id))
      and r.status in ('open', 'under_review')
  ) then raise exception 'an open removal or dispute request already exists for this work' using errcode = '23505'; end if;

  insert into public.distribution_removal_requests (requester_id, work_type, film_id, episode_id, series_id, work_title, scope, reason, details)
  values (v_uid, p_work_type, p_film_id, p_episode_id, v_series_id, v_title, p_scope, p_reason, left(v_details, 4000))
  returning id into v_id;

  if p_scope in ('youtube_only', 'both') then
    perform set_config('app.authorization_status_change', 'on', true);
    with changed as (
      update public.distribution_authorizations a set status = 'disputed'
      where a.user_id = v_uid and a.status = 'active'
        and ((p_work_type = 'film' and a.film_id = p_film_id) or (p_work_type = 'episode' and a.episode_id = p_episode_id))
      returning a.id
    )
    insert into public.distribution_authorization_events (authorization_id, event_type, actor_id, actor_role, notes, metadata)
    select changed.id, 'disputed', v_uid, 'creator', coalesce(v_details, p_reason), jsonb_build_object('removal_request_id', v_id, 'scope', p_scope)
    from changed;
    perform set_config('app.authorization_status_change', '', true);
  end if;
  insert into public.moderation_audit_logs (film_id, series_id, episode_id, actor_id, action, entity_type, reason, metadata)
  values (
    case when p_work_type = 'film' then p_film_id else null end,
    v_series_id,
    case when p_work_type = 'episode' then p_episode_id else null end,
    v_uid,
    'distribution_removal_requested',
    case when p_work_type = 'film' then 'film' else 'episode' end,
    left(coalesce(v_details, p_reason), 4000),
    jsonb_build_object('request_id', v_id, 'scope', p_scope, 'reason', p_reason)
  );
  return v_id;
end;
$$;
revoke all on function public.create_distribution_removal_request(text, uuid, uuid, text, text, text) from public;
grant execute on function public.create_distribution_removal_request(text, uuid, uuid, text, text, text) to authenticated;

create or replace function public.admin_resolve_distribution_removal_request(
  p_request_id uuid, p_status text, p_notes text default null
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  r public.distribution_removal_requests%rowtype;
  v_notes text := nullif(left(trim(coalesce(p_notes, '')), 4000), '');
begin
  if not public.is_moderator() then raise exception 'staff access required' using errcode = '42501'; end if;
  if p_status not in ('approved', 'denied') then raise exception 'invalid resolution status' using errcode = '22023'; end if;
  select * into r from public.distribution_removal_requests where id = p_request_id for update;
  if not found then raise exception 'request not found' using errcode = 'P0002'; end if;
  if r.status not in ('open', 'under_review') then raise exception 'request already resolved' using errcode = '22023'; end if;
  update public.distribution_removal_requests
    set status = p_status, staff_notes = v_notes, resolved_by = v_uid, resolved_at = now()
    where id = p_request_id;

  if p_status = 'approved' then
    if r.scope in ('youtube_only', 'both') then
      perform set_config('app.authorization_status_change', 'on', true);
      with changed as (
        update public.distribution_authorizations a
        set status = 'withdrawn'
        where a.status in ('active', 'disputed')
          and ((r.work_type = 'film' and a.film_id = r.film_id) or (r.work_type = 'episode' and a.episode_id = r.episode_id))
        returning a.id
      )
      insert into public.distribution_authorization_events (authorization_id, event_type, actor_id, actor_role, notes, metadata)
      select changed.id, 'withdrawn', v_uid, 'staff', v_notes, jsonb_build_object('removal_request_id', p_request_id)
      from changed;
      perform set_config('app.authorization_status_change', '', true);

      with changed as (
        update public.youtube_uploads u
        set status = 'removal_requested',
            upload_error = coalesce(upload_error, 'Removal request approved; official YouTube upload must be made private or removed.')
        where u.status in ('queued', 'uploading', 'private_uploaded', 'ready_for_publication', 'publishing', 'published')
          and ((r.work_type = 'film' and u.film_id = r.film_id) or (r.work_type = 'episode' and u.episode_id = r.episode_id))
        returning u.id, u.video_id
      )
      insert into public.youtube_publication_events (upload_id, video_id, event_type, actor_id, metadata)
      select changed.id, changed.video_id, 'removal_requested', v_uid, jsonb_build_object('removal_request_id', p_request_id)
      from changed;
    end if;
    if r.scope in ('website_only', 'both') then
      perform set_config('app.privileged_op', 'on', true);
      if r.work_type = 'film' and r.film_id is not null then
        update public.films set publication_status = 'unpublished', is_featured = false, featured_order = null,
          poster_public_path = null where id = r.film_id and publication_status = 'published';
        update public.film_media set public_path = null where film_id = r.film_id;
        insert into public.moderation_audit_logs (film_id, actor_id, action, previous_status, new_status, entity_type, reason, metadata)
        values (r.film_id, v_uid, 'removal_unpublished', 'published', 'unpublished', 'film', v_notes,
          jsonb_build_object('removal_request_id', p_request_id));
      elsif r.work_type = 'episode' and r.episode_id is not null then
        update public.series_episodes set publication_status = 'unpublished', thumbnail_public_path = null
          where id = r.episode_id and publication_status = 'published';
        insert into public.moderation_audit_logs (series_id, episode_id, actor_id, action, previous_status, new_status, entity_type, reason, metadata)
        values (r.series_id, r.episode_id, v_uid, 'removal_unpublished', 'published', 'unpublished', 'episode', v_notes,
          jsonb_build_object('removal_request_id', p_request_id));
      end if;
      perform set_config('app.privileged_op', '', true);
    end if;
  else
    if r.scope in ('youtube_only', 'both') then
      perform set_config('app.authorization_status_change', 'on', true);
      with has_active as (
        select exists (
          select 1 from public.distribution_authorizations a
          where a.status = 'active'
            and ((r.work_type = 'film' and a.film_id = r.film_id) or (r.work_type = 'episode' and a.episode_id = r.episode_id))
        ) as present
      ),
      changed as (
        update public.distribution_authorizations a
        set status = case when (select present from has_active) then 'superseded' else 'active' end
        where a.status = 'disputed'
          and ((r.work_type = 'film' and a.film_id = r.film_id) or (r.work_type = 'episode' and a.episode_id = r.episode_id))
        returning a.id
      )
      insert into public.distribution_authorization_events (authorization_id, event_type, actor_id, actor_role, notes, metadata)
      select changed.id, 'removal_resolved', v_uid, 'staff', coalesce(v_notes, 'Removal request denied'), jsonb_build_object('removal_request_id', p_request_id)
      from changed;
      perform set_config('app.authorization_status_change', '', true);
    end if;
  end if;
  insert into public.moderation_audit_logs (film_id, series_id, episode_id, actor_id, action, entity_type, reason, metadata)
  values (
    r.film_id, r.series_id, r.episode_id, v_uid, 'distribution_removal_resolved',
    case when r.work_type = 'film' then 'film' else 'episode' end, v_notes,
    jsonb_build_object('request_id', p_request_id, 'status', p_status, 'scope', r.scope)
  );
end;
$$;
revoke all on function public.admin_resolve_distribution_removal_request(uuid, text, text) from public;
grant execute on function public.admin_resolve_distribution_removal_request(uuid, text, text) to authenticated;

-- Fix earlier draft view: drop the incomplete first published_episodes view definition
-- (already replaced above) and keep grants.
grant select on public.published_series, public.published_episodes,
  public.published_series_credits, public.published_episode_credits,
  public.published_youtube_uploads to anon, authenticated;
