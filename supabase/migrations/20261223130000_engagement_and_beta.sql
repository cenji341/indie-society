-- Indie Society Phase 1.7-1.9: viewing progress, public feedback/takedown
-- reporting, account deletion requests, privacy-conscious analytics, filmmaker
-- IMDb link and an enriched published_films view for search.
-- All changes are additive and preserve existing rows/policies.

-- ---------------------------------------------------------------------------
-- 1. Filmmaker profile: optional IMDb link
-- ---------------------------------------------------------------------------
alter table public.filmmaker_profiles
  add column if not exists imdb_url text;

alter table public.filmmaker_profiles
  drop constraint if exists filmmaker_profiles_imdb_url_https;
alter table public.filmmaker_profiles
  add constraint filmmaker_profiles_imdb_url_https check (
    imdb_url is null or (char_length(imdb_url) <= 2048 and imdb_url ~ '^https://([a-z0-9-]+\.)*imdb\.com/')
  );

grant insert (imdb_url) on public.filmmaker_profiles to authenticated;
grant update (imdb_url) on public.filmmaker_profiles to authenticated;

-- ---------------------------------------------------------------------------
-- 2. Playback progress / continue watching (signed-in viewers only)
-- ---------------------------------------------------------------------------
create table if not exists public.user_film_progress (
  user_id uuid not null references public.profiles (id) on delete cascade,
  film_id uuid not null references public.films (id) on delete cascade,
  position_seconds integer not null default 0 check (position_seconds >= 0 and position_seconds <= 86400),
  duration_seconds integer not null default 0 check (duration_seconds >= 0 and duration_seconds <= 86400),
  completed boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (user_id, film_id)
);

create index if not exists user_film_progress_user_updated_idx
  on public.user_film_progress (user_id, updated_at desc);
create index if not exists user_film_progress_film_idx
  on public.user_film_progress (film_id);

alter table public.user_film_progress enable row level security;

revoke all on public.user_film_progress from public, anon, authenticated;
grant select, insert, update, delete on public.user_film_progress to authenticated;

drop policy if exists user_film_progress_select_own on public.user_film_progress;
create policy user_film_progress_select_own on public.user_film_progress
  for select to authenticated
  using (user_id = auth.uid());

drop policy if exists user_film_progress_insert_own_published on public.user_film_progress;
create policy user_film_progress_insert_own_published on public.user_film_progress
  for insert to authenticated
  with check (
    user_id = auth.uid()
    and exists (
      select 1 from public.films f
      where f.id = user_film_progress.film_id
        and f.moderation_status = 'approved'
        and f.publication_status = 'published'
    )
  );

drop policy if exists user_film_progress_update_own_published on public.user_film_progress;
create policy user_film_progress_update_own_published on public.user_film_progress
  for update to authenticated
  using (user_id = auth.uid())
  with check (
    user_id = auth.uid()
    and exists (
      select 1 from public.films f
      where f.id = user_film_progress.film_id
        and f.moderation_status = 'approved'
        and f.publication_status = 'published'
    )
  );

drop policy if exists user_film_progress_delete_own on public.user_film_progress;
create policy user_film_progress_delete_own on public.user_film_progress
  for delete to authenticated
  using (user_id = auth.uid());

drop trigger if exists user_film_progress_set_updated_at on public.user_film_progress;
create trigger user_film_progress_set_updated_at
  before update on public.user_film_progress
  for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------------
-- 3. Public feedback, bug reports and copyright/takedown concerns
-- ---------------------------------------------------------------------------
create table if not exists public.feedback_submissions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references public.profiles (id) on delete set null,
  category text not null check (category in (
    'bug', 'playback', 'mobile', 'account', 'feature', 'metadata',
    'copyright', 'attribution', 'unauthorized_upload', 'misleading_creator',
    'policy', 'security', 'other'
  )),
  subject text not null check (char_length(subject) between 3 and 150),
  message text not null check (char_length(message) between 10 and 4000),
  reply_email text check (
    reply_email is null or (char_length(reply_email) <= 254 and reply_email ~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$')
  ),
  page_path text check (page_path is null or (char_length(page_path) <= 300 and page_path ~ '^/')),
  film_id uuid references public.films (id) on delete set null,
  submitter_hash text check (submitter_hash is null or submitter_hash ~ '^[0-9a-f]{64}$'),
  status text not null default 'open' check (status in ('open', 'reviewing', 'resolved', 'dismissed')),
  resolution_notes text check (resolution_notes is null or char_length(resolution_notes) <= 4000),
  handled_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists feedback_submissions_status_idx
  on public.feedback_submissions (status, created_at desc);
create index if not exists feedback_submissions_user_idx
  on public.feedback_submissions (user_id, created_at desc);
create index if not exists feedback_submissions_hash_idx
  on public.feedback_submissions (submitter_hash, created_at desc);
create index if not exists feedback_submissions_film_idx
  on public.feedback_submissions (film_id);

alter table public.feedback_submissions enable row level security;

revoke all on public.feedback_submissions from public, anon, authenticated;
grant insert (user_id, category, subject, message, reply_email, page_path, film_id, submitter_hash, status)
  on public.feedback_submissions to anon, authenticated;
grant select on public.feedback_submissions to authenticated;
grant update (status, resolution_notes, handled_by) on public.feedback_submissions to authenticated;

drop policy if exists feedback_submissions_insert_public on public.feedback_submissions;
create policy feedback_submissions_insert_public on public.feedback_submissions
  for insert to anon, authenticated
  with check (
    status = 'open'
    and handled_by is null
    and resolution_notes is null
    and (user_id is null or user_id = auth.uid())
  );

drop policy if exists feedback_submissions_select_staff on public.feedback_submissions;
create policy feedback_submissions_select_staff on public.feedback_submissions
  for select to authenticated
  using (public.is_moderator() or (user_id is not null and user_id = auth.uid()));

drop policy if exists feedback_submissions_update_staff on public.feedback_submissions;
create policy feedback_submissions_update_staff on public.feedback_submissions
  for update to authenticated
  using (public.is_moderator())
  with check (public.is_moderator());

drop trigger if exists feedback_submissions_set_updated_at on public.feedback_submissions;
create trigger feedback_submissions_set_updated_at
  before update on public.feedback_submissions
  for each row execute function public.set_updated_at();

-- Server-side validation + throttling. Security definer so the rate-limit
-- count is not limited by the caller's RLS visibility (no data is returned).
create or replace function public.feedback_submissions_before_insert()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_hash_count integer;
  v_user_count integer;
begin
  if new.user_id is not null and new.user_id <> auth.uid() then
    raise exception 'invalid feedback owner' using errcode = '42501';
  end if;

  if new.film_id is not null and not exists (
    select 1 from public.films f
    where f.id = new.film_id
      and f.moderation_status = 'approved'
      and f.publication_status = 'published'
  ) then
    raise exception 'film not available' using errcode = '22023';
  end if;

  if new.submitter_hash is not null then
    select count(*) into v_hash_count
    from public.feedback_submissions
    where submitter_hash = new.submitter_hash
      and created_at > now() - interval '1 hour';
    if v_hash_count >= 5 then
      raise exception 'feedback rate limit exceeded' using errcode = '54000';
    end if;
  end if;

  if new.user_id is not null then
    select count(*) into v_user_count
    from public.feedback_submissions
    where user_id = new.user_id
      and created_at > now() - interval '1 hour';
    if v_user_count >= 8 then
      raise exception 'feedback rate limit exceeded' using errcode = '54000';
    end if;
  end if;

  return new;
end;
$$;

drop trigger if exists feedback_submissions_before_insert on public.feedback_submissions;
create trigger feedback_submissions_before_insert
  before insert on public.feedback_submissions
  for each row execute function public.feedback_submissions_before_insert();

-- ---------------------------------------------------------------------------
-- 4. Account deletion requests
-- ---------------------------------------------------------------------------
create table if not exists public.account_deletion_requests (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  reason text check (reason is null or char_length(reason) <= 1000),
  status text not null default 'pending' check (status in ('pending', 'completed', 'declined')),
  resolution_notes text check (resolution_notes is null or char_length(resolution_notes) <= 2000),
  resolved_by uuid references public.profiles (id) on delete set null,
  resolved_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create unique index if not exists account_deletion_requests_one_pending_idx
  on public.account_deletion_requests (user_id) where status = 'pending';
create index if not exists account_deletion_requests_status_idx
  on public.account_deletion_requests (status, created_at desc);

alter table public.account_deletion_requests enable row level security;

revoke all on public.account_deletion_requests from public, anon, authenticated;
grant select on public.account_deletion_requests to authenticated;
grant insert (user_id, reason) on public.account_deletion_requests to authenticated;

drop policy if exists account_deletion_requests_select_own_or_staff on public.account_deletion_requests;
create policy account_deletion_requests_select_own_or_staff on public.account_deletion_requests
  for select to authenticated
  using (user_id = auth.uid() or public.is_moderator());

drop policy if exists account_deletion_requests_insert_own on public.account_deletion_requests;
create policy account_deletion_requests_insert_own on public.account_deletion_requests
  for insert to authenticated
  with check (
    user_id = auth.uid()
    and status = 'pending'
    and resolved_by is null
    and resolved_at is null
    and resolution_notes is null
  );

drop trigger if exists account_deletion_requests_set_updated_at on public.account_deletion_requests;
create trigger account_deletion_requests_set_updated_at
  before update on public.account_deletion_requests
  for each row execute function public.set_updated_at();

create or replace function public.admin_resolve_account_deletion(
  p_request_id uuid,
  p_status text,
  p_notes text default null
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_request public.account_deletion_requests%rowtype;
  v_notes text := nullif(trim(coalesce(p_notes, '')), '');
begin
  if not public.is_admin() then
    raise exception 'administrator access required' using errcode = '42501';
  end if;
  if p_status not in ('completed', 'declined') then
    raise exception 'invalid resolution status' using errcode = '22023';
  end if;
  if v_notes is not null and char_length(v_notes) > 2000 then
    raise exception 'notes too long' using errcode = '22023';
  end if;

  select * into v_request
  from public.account_deletion_requests
  where id = p_request_id
  for update;
  if not found then
    raise exception 'request not found' using errcode = 'P0002';
  end if;
  if v_request.status <> 'pending' then
    raise exception 'request already resolved' using errcode = '22023';
  end if;

  update public.account_deletion_requests
  set status = p_status,
      resolution_notes = v_notes,
      resolved_by = v_uid,
      resolved_at = now()
  where id = p_request_id;

  insert into public.moderation_audit_logs (film_id, actor_id, action, reason, metadata)
  values (
    null,
    v_uid,
    'account_deletion_resolved',
    v_notes,
    jsonb_build_object('request_id', p_request_id, 'target_user_id', v_request.user_id, 'status', p_status)
  );
end;
$$;

revoke all on function public.admin_resolve_account_deletion(uuid, text, text) from public;
grant execute on function public.admin_resolve_account_deletion(uuid, text, text) to authenticated;

-- ---------------------------------------------------------------------------
-- 5. Privacy-conscious aggregate product analytics (no IPs, no user ids,
--    no cookies; only allow-listed event names and sanitised metadata).
-- ---------------------------------------------------------------------------
create table if not exists public.platform_events (
  id bigint generated always as identity primary key,
  event_type text not null check (event_type in (
    'page_view', 'film_view', 'playback_start', 'playback_error',
    'playback_complete', 'search', 'submission_start', 'submission_complete'
  )),
  film_id uuid references public.films (id) on delete set null,
  path text check (path is null or (char_length(path) <= 300 and path ~ '^/')),
  metadata jsonb not null default '{}'::jsonb check (
    jsonb_typeof(metadata) = 'object' and pg_column_size(metadata) <= 2000
  ),
  created_at timestamptz not null default now()
);

create index if not exists platform_events_created_idx on public.platform_events (created_at desc);
create index if not exists platform_events_type_created_idx on public.platform_events (event_type, created_at desc);
create index if not exists platform_events_film_idx on public.platform_events (film_id) where film_id is not null;

alter table public.platform_events enable row level security;

revoke all on public.platform_events from public, anon, authenticated;
grant select on public.platform_events to authenticated;

drop policy if exists platform_events_select_staff on public.platform_events;
create policy platform_events_select_staff on public.platform_events
  for select to authenticated
  using (public.is_moderator());

create or replace function public.record_platform_event(
  p_event_type text,
  p_film_id uuid default null,
  p_path text default null,
  p_metadata jsonb default '{}'::jsonb
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_film_id uuid := null;
  v_path text := nullif(trim(coalesce(p_path, '')), '');
  v_meta jsonb := '{}'::jsonb;
  v_num integer;
begin
  if p_event_type is null or p_event_type not in (
    'page_view', 'film_view', 'playback_start', 'playback_error',
    'playback_complete', 'search', 'submission_start', 'submission_complete'
  ) then
    raise exception 'invalid event type' using errcode = '22023';
  end if;

  if p_film_id is not null then
    select f.id into v_film_id
    from public.films f
    where f.id = p_film_id
      and f.moderation_status = 'approved'
      and f.publication_status = 'published';
  end if;

  if v_path is not null and (char_length(v_path) > 300 or v_path not like '/%') then
    v_path := null;
  end if;

  if p_metadata is not null and jsonb_typeof(p_metadata) = 'object' then
    if p_metadata ? 'query_length' then
      v_num := coalesce((p_metadata->>'query_length')::integer, 0);
      v_num := least(greatest(v_num, 0), 200);
      v_meta := v_meta || jsonb_build_object('query_length', v_num);
    end if;
    if p_metadata ? 'result_count' then
      v_num := coalesce((p_metadata->>'result_count')::integer, 0);
      v_num := least(greatest(v_num, 0), 100000);
      v_meta := v_meta || jsonb_build_object('result_count', v_num);
    end if;
    if p_metadata ? 'seconds' then
      v_num := coalesce((p_metadata->>'seconds')::integer, 0);
      v_num := least(greatest(v_num, 0), 86400);
      v_meta := v_meta || jsonb_build_object('seconds', v_num);
    end if;
    if jsonb_typeof(p_metadata->'provider') = 'string'
       and char_length(p_metadata->>'provider') <= 40 then
      v_meta := v_meta || jsonb_build_object('provider', p_metadata->>'provider');
    end if;
    if jsonb_typeof(p_metadata->'reason') = 'string'
       and char_length(p_metadata->>'reason') <= 80 then
      v_meta := v_meta || jsonb_build_object('reason', p_metadata->>'reason');
    end if;
  end if;

  insert into public.platform_events (event_type, film_id, path, metadata)
  values (p_event_type, v_film_id, v_path, v_meta);
exception
  when invalid_text_representation then
    raise exception 'invalid analytics metadata' using errcode = '22023';
end;
$$;

revoke all on function public.record_platform_event(text, uuid, text, jsonb) from public;
grant execute on function public.record_platform_event(text, uuid, text, jsonb) to anon, authenticated;

-- ---------------------------------------------------------------------------
-- 6. Enrich published_films view for search (director/credits, country,
--    language) without changing visibility rules.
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
  coalesce(p.display_name, cm.creator_name, f.production_company, 'Curated Open Film') as filmmaker_name,
  p.avatar_path as filmmaker_avatar_path,
  p.role as filmmaker_role,
  g.name as primary_genre_name,
  g.slug as primary_genre_slug,
  f.source_type,
  coalesce(cr.names, '{}'::text[]) as credit_names,
  lower(concat_ws(
    ' ',
    f.title,
    f.tagline,
    f.synopsis,
    f.country,
    f.language,
    f.production_company,
    f.release_info,
    coalesce(p.display_name, cm.creator_name, ''),
    cr.joined_names
  )) as search_text
from public.films f
left join public.profiles p on p.id = f.owner_id
left join public.curated_film_metadata cm on cm.film_id = f.id
left join public.genres g on g.id = f.primary_genre_id
left join lateral (
  select
    array_agg(c.person_name order by c.display_order, c.person_name) as names,
    string_agg(c.person_name, ' ') as joined_names
  from public.credits c
  where c.film_id = f.id
) cr on true
where f.moderation_status = 'approved'
  and f.publication_status = 'published';

grant select on public.published_films to anon, authenticated;
