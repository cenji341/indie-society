-- Indie Society Phase 1 - functions, triggers and privileged RPCs
-- Every privileged operation is implemented as a SECURITY DEFINER function that
-- re-checks the caller's identity/role from auth.uid() and the database itself.

-- ---------------------------------------------------------------------------
-- Role helpers (used by RLS policies and RPCs)
-- ---------------------------------------------------------------------------
create or replace function public.current_app_role()
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select p.role from public.profiles p where p.id = auth.uid();
$$;

create or replace function public.is_moderator()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.profiles p
    where p.id = auth.uid() and p.role in ('moderator', 'admin')
  );
$$;

create or replace function public.is_admin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.profiles p
    where p.id = auth.uid() and p.role = 'admin'
  );
$$;

create or replace function public.is_filmmaker_account()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.profiles p
    where p.id = auth.uid() and p.role in ('filmmaker', 'moderator', 'admin')
  );
$$;

revoke all on function public.current_app_role() from public;
revoke all on function public.is_moderator() from public;
revoke all on function public.is_admin() from public;
revoke all on function public.is_filmmaker_account() from public;
grant execute on function public.current_app_role() to anon, authenticated;
grant execute on function public.is_moderator() to anon, authenticated;
grant execute on function public.is_admin() to anon, authenticated;
grant execute on function public.is_filmmaker_account() to anon, authenticated;

-- ---------------------------------------------------------------------------
-- Generic updated_at helper
-- ---------------------------------------------------------------------------
create or replace function public.set_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

-- ---------------------------------------------------------------------------
-- New auth user -> profile bootstrap
-- ---------------------------------------------------------------------------
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_display_name text;
  v_base text;
  v_candidate text;
  v_suffix integer := 0;
  v_id_hex text := replace(new.id::text, '-', '');
begin
  v_display_name := left(
    coalesce(
      nullif(trim(new.raw_user_meta_data ->> 'display_name'), ''),
      nullif(split_part(coalesce(new.email, ''), '@', 1), ''),
      'Member'
    ),
    80
  );

  v_base := lower(coalesce(nullif(trim(new.raw_user_meta_data ->> 'username'), ''), v_display_name));
  v_base := regexp_replace(v_base, '[^a-zA-Z0-9]+', '_', 'g');
  v_base := trim(both '_' from v_base);
  v_base := left(v_base, 22);
  if char_length(v_base) < 3 then
    v_base := 'member_' || substr(v_id_hex, 1, 8);
  end if;

  v_candidate := left(v_base, 30);
  while exists (select 1 from public.profiles p where p.username = v_candidate) loop
    v_suffix := v_suffix + 1;
    if v_suffix > 20 then
      v_candidate := 'member_' || substr(v_id_hex, 1, 12);
      exit;
    end if;
    v_candidate := left(v_base, 22) || '_' || substr(v_id_hex, 1, 4)
      || case when v_suffix > 1 then v_suffix::text else '' end;
  end loop;

  insert into public.profiles (id, username, display_name, role)
  values (new.id, v_candidate, v_display_name, 'member')
  on conflict (id) do nothing;

  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- ---------------------------------------------------------------------------
-- Profile privilege protection (column grants are the primary defence;
-- this trigger is defence in depth for role changes)
-- ---------------------------------------------------------------------------
create or replace function public.protect_profile_fields()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.role is distinct from old.role
     and coalesce(current_setting('app.allow_role_change', true), '') <> 'on'
     and auth.role() is distinct from 'service_role' then
    raise exception 'role is managed by the platform' using errcode = '42501';
  end if;
  new.id := old.id;
  new.created_at := old.created_at;
  new.updated_at := now();
  return new;
end;
$$;

drop trigger if exists profiles_protect_fields on public.profiles;
create trigger profiles_protect_fields
  before update on public.profiles
  for each row execute function public.protect_profile_fields();

-- ---------------------------------------------------------------------------
-- Self-service filmmaker activation: creating a filmmaker profile promotes a
-- plain member to 'filmmaker'. Removing it demotes 'filmmaker' back to member.
-- Moderator/admin roles are never touched here.
-- ---------------------------------------------------------------------------
create or replace function public.sync_filmmaker_role()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op = 'INSERT' then
    perform set_config('app.allow_role_change', 'on', true);
    update public.profiles set role = 'filmmaker' where id = new.user_id and role = 'member';
    perform set_config('app.allow_role_change', '', true);
    return new;
  elsif tg_op = 'DELETE' then
    perform set_config('app.allow_role_change', 'on', true);
    update public.profiles set role = 'member' where id = old.user_id and role = 'filmmaker';
    perform set_config('app.allow_role_change', '', true);
    return old;
  end if;
  return null;
end;
$$;

drop trigger if exists filmmaker_profiles_sync_role on public.filmmaker_profiles;
create trigger filmmaker_profiles_sync_role
  after insert or delete on public.filmmaker_profiles
  for each row execute function public.sync_filmmaker_role();

drop trigger if exists filmmaker_profiles_set_updated_at on public.filmmaker_profiles;
create trigger filmmaker_profiles_set_updated_at
  before update on public.filmmaker_profiles
  for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------------
-- Film invariants (enforced regardless of which API path is used)
-- ---------------------------------------------------------------------------
create or replace function public.films_before_insert()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if coalesce(current_setting('app.privileged_op', true), '') <> 'on'
     and auth.role() is distinct from 'service_role' then
    if new.owner_id is distinct from auth.uid() then
      raise exception 'a film must be owned by the authenticated user' using errcode = '42501';
    end if;
    if new.moderation_status is distinct from 'draft'
       or new.publication_status is distinct from 'unpublished'
       or new.is_featured is distinct from false
       or new.featured_order is not null
       or new.poster_public_path is not null
       or new.slug is not null
       or new.submitted_at is not null
       or new.approved_at is not null
       or new.published_at is not null
       or new.guidelines_accepted_at is not null then
      raise exception 'new submissions must start as private drafts' using errcode = '42501';
    end if;
  end if;
  new.created_at := coalesce(new.created_at, now());
  new.updated_at := now();
  return new;
end;
$$;

drop trigger if exists films_before_insert on public.films;
create trigger films_before_insert
  before insert on public.films
  for each row execute function public.films_before_insert();

create or replace function public.films_before_update()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if coalesce(current_setting('app.privileged_op', true), '') <> 'on'
     and auth.role() is distinct from 'service_role' then
    if new.owner_id is distinct from old.owner_id then
      raise exception 'film ownership cannot be changed' using errcode = '42501';
    end if;
    if new.moderation_status is distinct from old.moderation_status
       or new.publication_status is distinct from old.publication_status
       or new.is_featured is distinct from old.is_featured
       or new.featured_order is distinct from old.featured_order
       or new.poster_public_path is distinct from old.poster_public_path
       or new.submitted_at is distinct from old.submitted_at
       or new.approved_at is distinct from old.approved_at
       or new.published_at is distinct from old.published_at
       or new.guidelines_accepted_at is distinct from old.guidelines_accepted_at
       or new.slug is distinct from old.slug then
      raise exception 'this film field is managed by moderation' using errcode = '42501';
    end if;
    if old.moderation_status not in ('draft', 'changes_requested') then
      raise exception 'this film can no longer be edited directly; submit a revision instead' using errcode = '42501';
    end if;
  end if;
  new.owner_id := old.owner_id;
  new.created_at := old.created_at;
  new.updated_at := now();
  return new;
end;
$$;

drop trigger if exists films_before_update on public.films;
create trigger films_before_update
  before update on public.films
  for each row execute function public.films_before_update();

-- ---------------------------------------------------------------------------
-- Denormalised genre slugs (for indexed catalogue filtering)
-- ---------------------------------------------------------------------------
create or replace function public.sync_film_genre_slugs()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_film_id uuid := coalesce(new.film_id, old.film_id);
begin
  update public.films f
  set genre_slugs = coalesce((
    select array_agg(g.slug order by g.display_order, g.slug)
    from public.film_genres fg
    join public.genres g on g.id = fg.genre_id
    where fg.film_id = v_film_id
  ), '{}'::text[])
  where f.id = v_film_id;
  return null;
end;
$$;

drop trigger if exists film_genres_sync_slugs on public.film_genres;
create trigger film_genres_sync_slugs
  after insert or delete or update on public.film_genres
  for each row execute function public.sync_film_genre_slugs();

-- ---------------------------------------------------------------------------
-- Audit log immutability
-- ---------------------------------------------------------------------------
create or replace function public.prevent_audit_log_mutation()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if tg_op = 'UPDATE'
     and old.film_id is not null and new.film_id is null
     and (old.actor_id is null or new.actor_id is null)
     and new.id = old.id
     and new.action = old.action
     and new.previous_status is not distinct from old.previous_status
     and new.new_status is not distinct from old.new_status
     and new.reason is not distinct from old.reason
     and new.metadata = old.metadata
     and new.created_at = old.created_at then
    -- Allow the ON DELETE SET NULL foreign-key action when a film/actor is purged.
    return new;
  end if;
  raise exception 'audit log records are immutable' using errcode = '42501';
end;
$$;

drop trigger if exists moderation_audit_logs_immutable on public.moderation_audit_logs;
create trigger moderation_audit_logs_immutable
  before update or delete on public.moderation_audit_logs
  for each row execute function public.prevent_audit_log_mutation();

-- ---------------------------------------------------------------------------
-- Reports: validation, ownership and rate limiting
-- ---------------------------------------------------------------------------
create or replace function public.reports_before_insert()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_count integer;
begin
  if coalesce(current_setting('app.privileged_op', true), '') <> 'on'
     and auth.role() is distinct from 'service_role' then
    if v_uid is null then
      raise exception 'authentication required' using errcode = '42501';
    end if;
    if new.reporter_id is distinct from v_uid then
      raise exception 'reports must be attributed to the authenticated user' using errcode = '42501';
    end if;
    new.status := 'open';
    new.handled_by := null;
    new.resolution_notes := null;
    new.created_at := now();
    new.updated_at := now();

    if new.target_type = 'film' then
      if not exists (
        select 1 from public.films f
        where f.id = new.target_id
          and f.moderation_status = 'approved'
          and f.publication_status = 'published'
      ) then
        raise exception 'the reported film is not published' using errcode = '22023';
      end if;
    elsif new.target_type = 'filmmaker' then
      if not exists (
        select 1 from public.filmmaker_profiles fp
        join public.profiles p on p.id = fp.user_id
        where fp.user_id = new.target_id and p.role = 'filmmaker'
      ) then
        raise exception 'the reported filmmaker profile was not found' using errcode = '22023';
      end if;
    else
      raise exception 'invalid report target' using errcode = '22023';
    end if;

    select count(*) into v_count
    from public.reports r
    where r.reporter_id = v_uid and r.created_at > now() - interval '1 hour';
    if v_count >= 10 then
      raise exception 'report rate limit reached; please try again later' using errcode = '54000';
    end if;

    if exists (
      select 1 from public.reports r
      where r.reporter_id = v_uid
        and r.target_type = new.target_type
        and r.target_id = new.target_id
        and r.status in ('open', 'under_review')
    ) then
      raise exception 'you already have an open report for this content' using errcode = '23505';
    end if;
  end if;
  return new;
end;
$$;

drop trigger if exists reports_before_insert on public.reports;
create trigger reports_before_insert
  before insert on public.reports
  for each row execute function public.reports_before_insert();

create or replace function public.reports_before_update()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.reporter_id is distinct from old.reporter_id
     or new.target_type is distinct from old.target_type
     or new.target_id is distinct from old.target_id
     or new.reason is distinct from old.reason
     or new.details is distinct from old.details
     or new.created_at is distinct from old.created_at then
    raise exception 'report content cannot be modified after submission' using errcode = '42501';
  end if;
  new.updated_at := now();
  return new;
end;
$$;

drop trigger if exists reports_before_update on public.reports;
create trigger reports_before_update
  before update on public.reports
  for each row execute function public.reports_before_update();

drop trigger if exists ratings_set_updated_at on public.ratings;
create trigger ratings_set_updated_at
  before update on public.ratings
  for each row execute function public.set_updated_at();

drop trigger if exists film_revisions_set_updated_at on public.film_revisions;
create trigger film_revisions_set_updated_at
  before update on public.film_revisions
  for each row execute function public.set_updated_at();

drop trigger if exists site_settings_set_updated_at on public.site_settings;
create trigger site_settings_set_updated_at
  before update on public.site_settings
  for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------------
-- Slug generation
-- ---------------------------------------------------------------------------
create or replace function public.generate_film_slug(p_title text)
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
  v_base := lower(coalesce(p_title, 'film'));
  v_base := regexp_replace(v_base, '[^a-zA-Z0-9]+', '-', 'g');
  v_base := trim(both '-' from v_base);
  v_base := left(v_base, 60);
  v_base := trim(both '-' from v_base);
  if v_base = '' then
    v_base := 'film';
  end if;
  v_candidate := v_base;
  while exists (select 1 from public.films f where f.slug = v_candidate) loop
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

-- ---------------------------------------------------------------------------
-- Filmmaker: submit draft / resubmit for review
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
begin
  if v_uid is null then
    raise exception 'authentication required' using errcode = '42501';
  end if;
  if p_guidelines_confirmed is not true then
    raise exception 'you must confirm the submission guidelines' using errcode = '22023';
  end if;

  select * into f from public.films where id = p_film_id for update;
  if not found or f.owner_id <> v_uid then
    raise exception 'submission not found' using errcode = 'P0002';
  end if;
  if f.moderation_status not in ('draft', 'changes_requested') then
    raise exception 'this submission cannot be submitted in its current state' using errcode = '22023';
  end if;
  if char_length(trim(f.title)) < 1 then
    raise exception 'a film title is required' using errcode = '22023';
  end if;
  if char_length(trim(f.synopsis)) < 20 then
    raise exception 'the synopsis must be at least 20 characters' using errcode = '22023';
  end if;
  if f.release_year is null then
    raise exception 'a release year is required' using errcode = '22023';
  end if;
  if f.runtime_minutes is null then
    raise exception 'a runtime is required' using errcode = '22023';
  end if;
  if f.primary_genre_id is null then
    raise exception 'a primary genre is required' using errcode = '22023';
  end if;
  if coalesce(trim(f.country), '') = '' then
    raise exception 'a country is required' using errcode = '22023';
  end if;
  if coalesce(trim(f.language), '') = '' then
    raise exception 'a language is required' using errcode = '22023';
  end if;
  if f.poster_path is null then
    raise exception 'a poster image is required' using errcode = '22023';
  end if;
  if not f.is_original_work or not f.has_artwork_permission then
    raise exception 'the rights declarations must be confirmed' using errcode = '22023';
  end if;

  select count(*) into v_credit_count
  from public.credits c where c.film_id = p_film_id and c.credit_type = 'director';
  if v_credit_count < 1 then
    raise exception 'at least one director credit is required' using errcode = '22023';
  end if;

  select count(*) into v_genre_count
  from public.film_genres fg where fg.film_id = p_film_id;
  if v_genre_count < 1 then
    raise exception 'at least one genre is required' using errcode = '22023';
  end if;

  v_slug := coalesce(f.slug, public.generate_film_slug(f.title));

  perform set_config('app.privileged_op', 'on', true);
  update public.films
  set moderation_status = 'pending_review',
      submitted_at = now(),
      guidelines_accepted_at = now(),
      slug = v_slug
  where id = p_film_id;
  perform set_config('app.privileged_op', '', true);

  insert into public.moderation_audit_logs (film_id, actor_id, action, previous_status, new_status)
  values (p_film_id, v_uid, 'submitted', f.moderation_status, 'pending_review');

  insert into public.notifications (user_id, type, title, body, link_path, metadata)
  values (
    v_uid,
    'submission_received',
    'Submission received for review',
    'Your film "' || f.title || '" is now pending review. We will notify you here when a moderator has reviewed it.',
    '/dashboard/films/' || p_film_id,
    jsonb_build_object('film_id', p_film_id)
  );
end;
$$;

-- ---------------------------------------------------------------------------
-- Moderator: review a pending submission
-- ---------------------------------------------------------------------------
create or replace function public.moderate_film(
  p_film_id uuid,
  p_decision text,
  p_private_notes text default null,
  p_filmmaker_feedback text default null,
  p_reason text default null
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  f public.films%rowtype;
  v_uid uuid := auth.uid();
  v_feedback text := nullif(trim(coalesce(p_filmmaker_feedback, '')), '');
  v_private text := nullif(trim(coalesce(p_private_notes, '')), '');
  v_reason text := nullif(trim(coalesce(p_reason, '')), '');
  v_notification_type text;
  v_title text;
  v_body text;
begin
  if not public.is_moderator() then
    raise exception 'moderator access required' using errcode = '42501';
  end if;
  if p_decision not in ('approved', 'rejected', 'changes_requested') then
    raise exception 'invalid moderation decision' using errcode = '22023';
  end if;
  if p_decision in ('rejected', 'changes_requested') and v_feedback is null then
    raise exception 'feedback is required when rejecting or requesting changes' using errcode = '22023';
  end if;

  select * into f from public.films where id = p_film_id for update;
  if not found then
    raise exception 'submission not found' using errcode = 'P0002';
  end if;
  if f.moderation_status <> 'pending_review' then
    raise exception 'only submissions pending review can be moderated' using errcode = '22023';
  end if;

  perform set_config('app.privileged_op', 'on', true);
  update public.films
  set moderation_status = p_decision,
      approved_at = case when p_decision = 'approved' then now() else null end
  where id = p_film_id;
  perform set_config('app.privileged_op', '', true);

  insert into public.moderation_reviews (film_id, moderator_id, decision, private_notes, filmmaker_feedback)
  values (p_film_id, v_uid, p_decision, v_private, v_feedback);

  insert into public.moderation_audit_logs (film_id, actor_id, action, previous_status, new_status, reason)
  values (
    p_film_id,
    v_uid,
    p_decision,
    f.moderation_status,
    p_decision,
    coalesce(v_reason, v_feedback)
  );

  v_notification_type := case p_decision
    when 'approved' then 'submission_approved'
    when 'rejected' then 'submission_rejected'
    else 'changes_requested'
  end;
  v_title := case p_decision
    when 'approved' then 'Submission approved'
    when 'rejected' then 'Submission not accepted'
    else 'Changes requested'
  end;
  v_body := case p_decision
    when 'approved' then 'Your film "' || f.title || '" was approved. It can now be published to the public catalogue by the moderation team.'
    when 'rejected' then 'Your film "' || f.title || '" was not accepted. Feedback: ' || coalesce(v_feedback, '')
    else 'A moderator requested changes to "' || f.title || '". Feedback: ' || coalesce(v_feedback, '')
  end;

  insert into public.notifications (user_id, type, title, body, link_path, metadata)
  values (
    f.owner_id,
    v_notification_type,
    v_title,
    left(v_body, 1900),
    '/dashboard/films/' || p_film_id,
    jsonb_build_object('film_id', p_film_id, 'decision', p_decision)
  );
end;
$$;

-- ---------------------------------------------------------------------------
-- Moderator/admin: publish or unpublish an approved film
-- Storage copies are performed by the authenticated server action before this
-- RPC is called; the public paths are stored atomically here.
-- ---------------------------------------------------------------------------
create or replace function public.set_film_publication(
  p_film_id uuid,
  p_publish boolean,
  p_poster_public_path text default null,
  p_media_public jsonb default '{}'::jsonb
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  f public.films%rowtype;
  v_uid uuid := auth.uid();
  v_poster text := nullif(trim(coalesce(p_poster_public_path, '')), '');
  v_media jsonb := coalesce(p_media_public, '{}'::jsonb);
  v_orphan_media integer;
begin
  if not public.is_moderator() then
    raise exception 'moderator access required' using errcode = '42501';
  end if;

  select * into f from public.films where id = p_film_id for update;
  if not found then
    raise exception 'film not found' using errcode = 'P0002';
  end if;

  if p_publish then
    if f.moderation_status <> 'approved' then
      raise exception 'only approved films can be published' using errcode = '22023';
    end if;
    if f.publication_status = 'published' then
      raise exception 'this film is already published' using errcode = '22023';
    end if;
    if f.slug is null then
      raise exception 'the film needs a slug before publishing' using errcode = '22023';
    end if;
    v_poster := coalesce(v_poster, f.poster_public_path);
    if v_poster is null then
      raise exception 'a public poster copy is required before publishing' using errcode = '22023';
    end if;

    perform set_config('app.privileged_op', 'on', true);
    update public.films
    set publication_status = 'published',
        published_at = coalesce(published_at, now()),
        poster_public_path = v_poster
    where id = p_film_id;

    update public.film_media m
    set public_path = v_media ->> m.id::text
    where m.film_id = p_film_id and v_media ? m.id::text;

    select count(*) into v_orphan_media
    from public.film_media m
    where m.film_id = p_film_id and (v_media ->> m.id::text) is null;
    if v_orphan_media > 0 then
      update public.film_media set public_path = null
      where film_id = p_film_id and not (v_media ? id::text);
    end if;
    perform set_config('app.privileged_op', '', true);

    insert into public.moderation_audit_logs (film_id, actor_id, action, previous_status, new_status)
    values (p_film_id, v_uid, 'published', f.publication_status, 'published');

    insert into public.notifications (user_id, type, title, body, link_path, metadata)
    values (
      f.owner_id,
      'film_published',
      'Your film is now live',
      'Your film "' || f.title || '" has been published to the public Indie Society catalogue.',
      '/films/' || f.slug,
      jsonb_build_object('film_id', p_film_id, 'slug', f.slug)
    );
  else
    if f.publication_status <> 'published' then
      raise exception 'this film is not published' using errcode = '22023';
    end if;

    perform set_config('app.privileged_op', 'on', true);
    update public.films
    set publication_status = 'unpublished',
        is_featured = false,
        featured_order = null,
        poster_public_path = null
    where id = p_film_id;
    update public.film_media set public_path = null where film_id = p_film_id;
    perform set_config('app.privileged_op', '', true);

    insert into public.moderation_audit_logs (film_id, actor_id, action, previous_status, new_status, reason)
    values (p_film_id, v_uid, 'unpublished', 'published', 'unpublished', nullif(trim(coalesce(p_media_public ->> '_reason', '')), ''));

    insert into public.notifications (user_id, type, title, body, link_path, metadata)
    values (
      f.owner_id,
      'film_unpublished',
      'Your film was unpublished',
      'Your film "' || f.title || '" is no longer visible in the public catalogue. It remains in your dashboard.',
      '/dashboard/films/' || p_film_id,
      jsonb_build_object('film_id', p_film_id)
    );
  end if;
end;
$$;

-- ---------------------------------------------------------------------------
-- Administrator: featured placement & filmmaker spotlight
-- ---------------------------------------------------------------------------
create or replace function public.set_film_featured(
  p_film_id uuid,
  p_featured boolean,
  p_order integer default null
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  f public.films%rowtype;
  v_uid uuid := auth.uid();
begin
  if not public.is_admin() then
    raise exception 'administrator access required' using errcode = '42501';
  end if;
  if p_featured and p_order is not null and (p_order < 0 or p_order > 10000) then
    raise exception 'featured order must be between 0 and 10000' using errcode = '22023';
  end if;

  select * into f from public.films where id = p_film_id for update;
  if not found then
    raise exception 'film not found' using errcode = 'P0002';
  end if;
  if p_featured and (f.moderation_status <> 'approved' or f.publication_status <> 'published') then
    raise exception 'only published films can be featured' using errcode = '22023';
  end if;

  perform set_config('app.privileged_op', 'on', true);
  update public.films
  set is_featured = p_featured,
      featured_order = case when p_featured then p_order else null end
  where id = p_film_id;
  perform set_config('app.privileged_op', '', true);

  insert into public.moderation_audit_logs (film_id, actor_id, action, previous_status, new_status, metadata)
  values (
    p_film_id,
    v_uid,
    case when p_featured then 'featured' else 'unfeatured' end,
    f.publication_status,
    f.publication_status,
    jsonb_build_object('is_featured', p_featured, 'featured_order', case when p_featured then p_order else null end)
  );
end;
$$;

create or replace function public.set_featured_filmmaker(p_user_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
begin
  if not public.is_admin() then
    raise exception 'administrator access required' using errcode = '42501';
  end if;
  if p_user_id is not null then
    if not exists (
      select 1 from public.filmmaker_profiles fp
      join public.profiles p on p.id = fp.user_id
      where fp.user_id = p_user_id and p.role = 'filmmaker'
    ) then
      raise exception 'the selected user is not an active filmmaker' using errcode = '22023';
    end if;
  end if;

  insert into public.site_settings (key, value, updated_by)
  values ('featured_filmmaker', case when p_user_id is null then '{}'::jsonb else jsonb_build_object('user_id', p_user_id) end, v_uid)
  on conflict (key) do update
    set value = excluded.value, updated_by = excluded.updated_by, updated_at = now();

  insert into public.moderation_audit_logs (film_id, actor_id, action, metadata)
  values (null, v_uid, case when p_user_id is null then 'spotlight_cleared' else 'spotlight_set' end, jsonb_build_object('user_id', p_user_id));
end;
$$;

-- ---------------------------------------------------------------------------
-- Film revisions: proposed edits to already-approved films
-- ---------------------------------------------------------------------------
create or replace function public.review_film_revision(
  p_revision_id uuid,
  p_decision text,
  p_feedback text default null,
  p_private_notes text default null,
  p_poster_public_path text default null,
  p_media_public jsonb default '{}'::jsonb
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  r public.film_revisions%rowtype;
  f public.films%rowtype;
  pd jsonb;
  v_uid uuid := auth.uid();
  v_feedback text := nullif(trim(coalesce(p_feedback, '')), '');
  v_private text := nullif(trim(coalesce(p_private_notes, '')), '');
  v_new_poster text;
  v_poster_public text := nullif(trim(coalesce(p_poster_public_path, '')), '');
  v_media_public jsonb := coalesce(p_media_public, '{}'::jsonb);
  v_missing integer;
  v_credit jsonb;
  v_media jsonb;
  v_idx integer;
begin
  if not public.is_moderator() then
    raise exception 'moderator access required' using errcode = '42501';
  end if;
  if p_decision not in ('approved', 'rejected') then
    raise exception 'invalid revision decision' using errcode = '22023';
  end if;
  if p_decision = 'rejected' and v_feedback is null then
    raise exception 'feedback is required when rejecting a revision' using errcode = '22023';
  end if;

  select * into r from public.film_revisions where id = p_revision_id for update;
  if not found then
    raise exception 'revision not found' using errcode = 'P0002';
  end if;
  if r.status <> 'pending' then
    raise exception 'this revision has already been reviewed' using errcode = '22023';
  end if;
  select * into f from public.films where id = r.film_id for update;

  if p_decision = 'rejected' then
    update public.film_revisions
    set status = 'rejected', reviewed_at = now(), reviewed_by = v_uid, reviewer_feedback = v_feedback
    where id = p_revision_id;

    insert into public.moderation_reviews (film_id, revision_id, moderator_id, decision, private_notes, filmmaker_feedback)
    values (r.film_id, r.id, v_uid, 'rejected', v_private, v_feedback);

    insert into public.moderation_audit_logs (film_id, actor_id, action, previous_status, new_status, reason, metadata)
    values (r.film_id, v_uid, 'revision_rejected', f.moderation_status, f.moderation_status, v_feedback, jsonb_build_object('revision_id', r.id));

    insert into public.notifications (user_id, type, title, body, link_path, metadata)
    values (
      f.owner_id,
      'revision_rejected',
      'Proposed changes were not approved',
      left('Your proposed changes to "' || f.title || '" were not approved. Feedback: ' || coalesce(v_feedback, ''), 1900),
      '/dashboard/films/' || f.id,
      jsonb_build_object('film_id', f.id, 'revision_id', r.id)
    );
    return;
  end if;

  pd := r.proposed_data;
  v_new_poster := nullif(trim(coalesce(pd ->> 'poster_path', '')), '');

  -- Validate new media requires public copies when the film is already published.
  if f.publication_status = 'published' then
    if v_new_poster is not null and v_new_poster is distinct from f.poster_path and v_poster_public is null then
      raise exception 'a public poster copy is required for a published film' using errcode = '22023';
    end if;
    select count(*) into v_missing
    from jsonb_array_elements(coalesce(pd -> 'media', '[]'::jsonb)) elem
    where not exists (
      select 1 from public.film_media m
      where m.film_id = f.id and m.storage_path = elem ->> 'storage_path' and m.public_path is not null
    ) and (v_media_public ->> (elem ->> 'storage_path')) is null;
    if v_missing > 0 then
      raise exception 'public copies are required for all new stills of a published film' using errcode = '22023';
    end if;
  end if;

  perform set_config('app.privileged_op', 'on', true);

  update public.films
  set title = coalesce(nullif(trim(coalesce(pd ->> 'title', '')), ''), title),
      tagline = nullif(trim(coalesce(pd ->> 'tagline', '')), ''),
      synopsis = coalesce(nullif(trim(coalesce(pd ->> 'synopsis', '')), ''), synopsis),
      release_year = coalesce(nullif(pd ->> 'release_year', '')::integer, release_year),
      runtime_minutes = coalesce(nullif(pd ->> 'runtime_minutes', '')::integer, runtime_minutes),
      primary_genre_id = coalesce(nullif(pd ->> 'primary_genre_id', '')::uuid, primary_genre_id),
      country = nullif(trim(coalesce(pd ->> 'country', '')), ''),
      language = nullif(trim(coalesce(pd ->> 'language', '')), ''),
      trailer_url = nullif(trim(coalesce(pd ->> 'trailer_url', '')), ''),
      viewing_url = nullif(trim(coalesce(pd ->> 'viewing_url', '')), ''),
      official_website_url = nullif(trim(coalesce(pd ->> 'official_website_url', '')), ''),
      production_company = nullif(trim(coalesce(pd ->> 'production_company', '')), ''),
      release_info = nullif(trim(coalesce(pd ->> 'release_info', '')), ''),
      is_original_work = coalesce((pd ->> 'is_original_work')::boolean, is_original_work),
      has_artwork_permission = coalesce((pd ->> 'has_artwork_permission')::boolean, has_artwork_permission),
      is_publicly_available = coalesce((pd ->> 'is_publicly_available')::boolean, is_publicly_available),
      has_mature_content = coalesce((pd ->> 'has_mature_content')::boolean, has_mature_content),
      has_graphic_violence = coalesce((pd ->> 'has_graphic_violence')::boolean, has_graphic_violence),
      has_sensitive_subject = coalesce((pd ->> 'has_sensitive_subject')::boolean, has_sensitive_subject),
      poster_path = coalesce(v_new_poster, poster_path),
      poster_public_path = case
        when v_new_poster is not null and v_new_poster is distinct from poster_path then v_poster_public
        else poster_public_path
      end
  where id = f.id;

  -- Credits: replace with the proposed set.
  delete from public.credits where film_id = f.id;
  for v_credit in select value from jsonb_array_elements(coalesce(pd -> 'credits', '[]'::jsonb)) loop
    insert into public.credits (film_id, person_name, credit_type, display_order)
    values (
      f.id,
      left(trim(coalesce(v_credit ->> 'person_name', '')), 120),
      v_credit ->> 'credit_type',
      coalesce((v_credit ->> 'display_order')::integer, 0)
    );
  end loop;

  -- Genres: replace with the proposed set (primary genre always included).
  delete from public.film_genres where film_id = f.id;
  insert into public.film_genres (film_id, genre_id)
  select distinct f.id, g.id
  from (
    select jsonb_array_elements_text(coalesce(pd -> 'genre_ids', '[]'::jsonb))::uuid as genre_id
    union
    select nullif(pd ->> 'primary_genre_id', '')::uuid
  ) proposed
  join public.genres g on g.id = proposed.genre_id
  where proposed.genre_id is not null
  on conflict do nothing;

  -- Media: remove dropped stills, upsert proposed stills.
  delete from public.film_media m
  where m.film_id = f.id
    and not exists (
      select 1 from jsonb_array_elements(coalesce(pd -> 'media', '[]'::jsonb)) elem
      where elem ->> 'storage_path' = m.storage_path
    );

  v_idx := 0;
  for v_media in select value from jsonb_array_elements(coalesce(pd -> 'media', '[]'::jsonb)) loop
    insert into public.film_media (film_id, storage_path, public_path, media_type, alt_text, display_order)
    values (
      f.id,
      v_media ->> 'storage_path',
      v_media_public ->> (v_media ->> 'storage_path'),
      'still',
      nullif(left(trim(coalesce(v_media ->> 'alt_text', '')), 200), ''),
      coalesce((v_media ->> 'display_order')::integer, v_idx)
    )
    on conflict (film_id, storage_path) do update
      set alt_text = excluded.alt_text,
          display_order = excluded.display_order,
          public_path = coalesce(excluded.public_path, public.film_media.public_path);
    v_idx := v_idx + 1;
  end loop;

  perform set_config('app.privileged_op', '', true);

  update public.film_revisions
  set status = 'approved', reviewed_at = now(), reviewed_by = v_uid, reviewer_feedback = v_feedback
  where id = p_revision_id;

  insert into public.moderation_reviews (film_id, revision_id, moderator_id, decision, private_notes, filmmaker_feedback)
  values (r.film_id, r.id, v_uid, 'approved', v_private, coalesce(v_feedback, 'Proposed changes approved.'));

  insert into public.moderation_audit_logs (film_id, actor_id, action, previous_status, new_status, reason, metadata)
  values (r.film_id, v_uid, 'revision_approved', f.moderation_status, f.moderation_status, v_feedback, jsonb_build_object('revision_id', r.id));

  insert into public.notifications (user_id, type, title, body, link_path, metadata)
  values (
    f.owner_id,
    'revision_approved',
    'Proposed changes approved',
    left('Your proposed changes to "' || f.title || '" were approved and are now live.', 1900),
    '/dashboard/films/' || f.id,
    jsonb_build_object('film_id', f.id, 'revision_id', r.id)
  );
end;
$$;

-- ---------------------------------------------------------------------------
-- Administrator: role management (never accepts role changes from clients
-- directly; profiles.role is not updateable by authenticated users)
-- ---------------------------------------------------------------------------
create or replace function public.admin_set_user_role(p_user_id uuid, p_role text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  target public.profiles%rowtype;
  v_admin_count integer;
begin
  if not public.is_admin() then
    raise exception 'administrator access required' using errcode = '42501';
  end if;
  if p_role not in ('member', 'filmmaker', 'moderator', 'admin') then
    raise exception 'invalid role' using errcode = '22023';
  end if;
  if p_user_id = v_uid then
    raise exception 'you cannot change your own role' using errcode = '22023';
  end if;

  select * into target from public.profiles where id = p_user_id for update;
  if not found then
    raise exception 'user not found' using errcode = 'P0002';
  end if;
  if target.role = p_role then
    return;
  end if;

  if target.role = 'admin' then
    select count(*) into v_admin_count from public.profiles where role = 'admin';
    if v_admin_count <= 1 then
      raise exception 'the last administrator cannot be demoted' using errcode = '22023';
    end if;
  end if;

  perform set_config('app.allow_role_change', 'on', true);
  update public.profiles set role = p_role where id = p_user_id;
  perform set_config('app.allow_role_change', '', true);

  if p_role = 'filmmaker' then
    insert into public.filmmaker_profiles (user_id, professional_name, biography)
    values (p_user_id, target.display_name, coalesce(target.bio, ''))
    on conflict (user_id) do nothing;
  end if;

  insert into public.moderation_audit_logs (film_id, actor_id, action, previous_status, new_status, metadata)
  values (null, v_uid, 'role_changed', target.role, p_role, jsonb_build_object('target_user_id', p_user_id, 'target_username', target.username));

  insert into public.notifications (user_id, type, title, body, link_path, metadata)
  values (
    p_user_id,
    'role_changed',
    'Your account role was updated',
    'An administrator changed your Indie Society role to ' || p_role || '.',
    '/dashboard',
    jsonb_build_object('role', p_role)
  );
end;
$$;

-- ---------------------------------------------------------------------------
-- Feedback visible to film owners (private notes intentionally excluded)
-- Runs with definer rights so owners can read only their own feedback rows.
-- ---------------------------------------------------------------------------
create or replace view public.my_film_feedback as
select
  mr.id,
  mr.film_id,
  mr.revision_id,
  mr.decision,
  mr.filmmaker_feedback,
  mr.created_at
from public.moderation_reviews mr
join public.films f on f.id = mr.film_id
where (auth.uid() is not null and f.owner_id = auth.uid())
   or public.is_moderator()
   or auth.role() = 'service_role';

-- ---------------------------------------------------------------------------
-- Function execution privileges
-- ---------------------------------------------------------------------------
revoke all on function public.handle_new_user() from public;
revoke all on function public.submit_film_for_review(uuid, boolean) from public;
revoke all on function public.moderate_film(uuid, text, text, text, text) from public;
revoke all on function public.set_film_publication(uuid, boolean, text, jsonb) from public;
revoke all on function public.set_film_featured(uuid, boolean, integer) from public;
revoke all on function public.set_featured_filmmaker(uuid) from public;
revoke all on function public.review_film_revision(uuid, text, text, text, text, jsonb) from public;
revoke all on function public.admin_set_user_role(uuid, text) from public;
revoke all on function public.generate_film_slug(text) from public;

grant execute on function public.submit_film_for_review(uuid, boolean) to authenticated;
grant execute on function public.moderate_film(uuid, text, text, text, text) to authenticated;
grant execute on function public.set_film_publication(uuid, boolean, text, jsonb) to authenticated;
grant execute on function public.set_film_featured(uuid, boolean, integer) to authenticated;
grant execute on function public.set_featured_filmmaker(uuid) to authenticated;
grant execute on function public.review_film_revision(uuid, text, text, text, text, jsonb) to authenticated;
grant execute on function public.admin_set_user_role(uuid, text) to authenticated;
