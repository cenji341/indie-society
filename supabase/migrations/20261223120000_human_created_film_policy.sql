-- Indie Society policy update: Human-Created Film Policy (version 2026-12-23.2)
--
-- Replaces the strict "No AI-Generated Visuals" declaration with an AI visual-use
-- disclosure (none / minor_supporting / substantial). AI may be used as a minor
-- supporting tool; films must remain predominantly human-created. Minor AI use
-- does not automatically prevent approval. Human review only; no automated
-- detection score decides moderation. Copyright/licensing verification is
-- unchanged and never relaxed.

-- ---------------------------------------------------------------------------
-- 1. Policy version functions (must match lib/policy/ai-visuals.ts)
-- ---------------------------------------------------------------------------
create or replace function public.current_human_created_film_policy_version()
returns text
language sql
immutable
set search_path = ''
as $$
  select '2026-12-23.2'::text;
$$;

create or replace function public.current_no_ai_policy_version()
returns text
language sql
immutable
set search_path = ''
as $$
  select public.current_human_created_film_policy_version();
$$;

revoke all on function public.current_human_created_film_policy_version() from public;
grant execute on function public.current_human_created_film_policy_version() to anon, authenticated, service_role;
grant execute on function public.current_no_ai_policy_version() to anon, authenticated, service_role;

-- ---------------------------------------------------------------------------
-- 2. Disclosures on films + film_revisions
-- ---------------------------------------------------------------------------
alter table public.films
  add column if not exists ai_visual_use text,
  add column if not exists ai_visual_use_explanation text,
  add column if not exists ai_policy_version text,
  add column if not exists ai_confirmed_at timestamptz;

alter table public.film_revisions
  add column if not exists ai_visual_use text,
  add column if not exists ai_visual_use_explanation text,
  add column if not exists ai_policy_version text,
  add column if not exists ai_confirmed_at timestamptz;

alter table public.film_revisions drop constraint if exists film_revisions_no_ai_declaration_recorded;
alter table public.film_revisions drop constraint if exists film_revisions_no_ai_declaration_consistent;

-- Preserve existing submissions: the stronger old "no AI-generated visuals"
-- declaration maps to the new "No" option. Drafts without a declaration stay
-- unanswered and must choose before submission.
alter table public.films drop constraint if exists films_no_ai_declaration_recorded;
alter table public.films drop constraint if exists films_no_ai_declaration_consistent;
alter table public.films drop constraint if exists films_no_ai_policy_version_length;
alter table public.films drop constraint if exists films_submitted_requires_no_ai_declaration;
alter table public.films drop constraint if exists films_published_requires_no_ai_declaration;

-- Backfill runs as privileged maintenance so approved/published rows can be migrated.
select set_config('app.privileged_op', 'on', true);

update public.films
set ai_visual_use = 'none',
    ai_policy_version = public.current_human_created_film_policy_version(),
    ai_confirmed_at = coalesce(no_ai_confirmed_at, now())
where ai_visual_use is null and no_ai_visuals_confirmed = true;

update public.films
set ai_visual_use = null,
    ai_policy_version = null,
    ai_confirmed_at = null
where ai_visual_use is null;

update public.films
set no_ai_visuals_confirmed = (ai_visual_use = 'none'),
    no_ai_policy_version = ai_policy_version,
    no_ai_confirmed_at = ai_confirmed_at
where ai_visual_use is not null;

update public.films
set no_ai_visuals_confirmed = false,
    no_ai_policy_version = null,
    no_ai_confirmed_at = null
where ai_visual_use is null;

select set_config('app.privileged_op', '', true);

alter table public.films
  add constraint films_ai_visual_use_valid check (
    ai_visual_use is null or ai_visual_use in ('none', 'minor_supporting', 'substantial')
  ),
  add constraint films_ai_visual_use_explanation_length check (
    ai_visual_use_explanation is null or char_length(ai_visual_use_explanation) <= 2000
  ),
  add constraint films_ai_disclosure_recorded check (
    ai_visual_use is null or (ai_policy_version is not null and ai_confirmed_at is not null)
  ),
  add constraint films_ai_disclosure_consistent check (
    ai_visual_use is not null or (ai_policy_version is null and ai_confirmed_at is null)
  ),
  add constraint films_submitted_requires_ai_disclosure check (
    moderation_status not in ('pending_review', 'approved', 'rejected') or ai_visual_use is not null
  ),
  add constraint films_published_requires_ai_disclosure check (
    publication_status <> 'published' or ai_visual_use is not null
  );

grant insert (ai_visual_use, ai_visual_use_explanation) on public.films to authenticated;
grant update (ai_visual_use, ai_visual_use_explanation) on public.films to authenticated;

alter table public.film_revisions
  add constraint film_revisions_ai_visual_use_valid check (
    ai_visual_use is null or ai_visual_use in ('none', 'minor_supporting', 'substantial')
  ),
  add constraint film_revisions_ai_explanation_length check (
    ai_visual_use_explanation is null or char_length(ai_visual_use_explanation) <= 2000
  ),
  add constraint film_revisions_ai_disclosure_recorded check (
    ai_visual_use is null or (ai_policy_version is not null and ai_confirmed_at is not null)
  ),
  add constraint film_revisions_ai_disclosure_consistent check (
    ai_visual_use is not null or (ai_policy_version is null and ai_confirmed_at is null)
  );

-- ---------------------------------------------------------------------------
-- 3. Trigger functions: canonical policy version + timestamps + legacy sync
-- ---------------------------------------------------------------------------
create or replace function public.films_before_insert()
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
    -- Clients may never supply disclosure metadata directly.
    new.ai_policy_version := null;
    new.ai_confirmed_at := null;
    new.no_ai_policy_version := null;
    new.no_ai_confirmed_at := null;
    new.no_ai_visuals_confirmed := false;
  end if;

  if new.ai_visual_use is null and v_privileged and new.no_ai_visuals_confirmed then
    -- Backward compatibility for curated preparation that sets the legacy flag.
    new.ai_visual_use := 'none';
  end if;

  if new.ai_visual_use is not null then
    new.ai_policy_version := public.current_human_created_film_policy_version();
    new.ai_confirmed_at := coalesce(new.ai_confirmed_at, now());
    if new.ai_visual_use not in ('minor_supporting', 'substantial') then
      new.ai_visual_use_explanation := null;
    end if;
  else
    new.ai_policy_version := null;
    new.ai_confirmed_at := null;
    new.ai_visual_use_explanation := null;
  end if;

  new.no_ai_visuals_confirmed := (new.ai_visual_use = 'none');
  new.no_ai_policy_version := new.ai_policy_version;
  new.no_ai_confirmed_at := new.ai_confirmed_at;

  new.created_at := coalesce(new.created_at, now());
  new.updated_at := now();
  return new;
end;
$$;

create or replace function public.films_before_update()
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
       or new.slug is distinct from old.slug
       or new.ai_policy_version is distinct from old.ai_policy_version
       or new.ai_confirmed_at is distinct from old.ai_confirmed_at
       or new.no_ai_policy_version is distinct from old.no_ai_policy_version
       or new.no_ai_confirmed_at is distinct from old.no_ai_confirmed_at then
      raise exception 'this film field is managed by moderation' using errcode = '42501';
    end if;
    if old.moderation_status not in ('draft', 'changes_requested') then
      raise exception 'this film can no longer be edited directly; submit a revision instead' using errcode = '42501';
    end if;

    if new.ai_visual_use is distinct from old.ai_visual_use then
      if new.ai_visual_use is null then
        new.ai_policy_version := null;
        new.ai_confirmed_at := null;
      else
        new.ai_policy_version := public.current_human_created_film_policy_version();
        new.ai_confirmed_at := now();
      end if;
    else
      new.ai_policy_version := old.ai_policy_version;
      new.ai_confirmed_at := old.ai_confirmed_at;
    end if;
  else
    -- Privileged/admin updates: fill missing metadata for a new disclosure while
    -- preserving explicit values supplied by audited RPCs.
    if new.ai_visual_use is null and new.no_ai_visuals_confirmed then
      new.ai_visual_use := 'none';
    end if;
    if new.ai_visual_use is not null then
      new.ai_policy_version := coalesce(new.ai_policy_version, old.ai_policy_version, public.current_human_created_film_policy_version());
      new.ai_confirmed_at := coalesce(new.ai_confirmed_at, old.ai_confirmed_at, now());
    else
      new.ai_policy_version := null;
      new.ai_confirmed_at := null;
    end if;
  end if;

  if new.ai_visual_use is null or new.ai_visual_use = 'none' then
    new.ai_visual_use_explanation := null;
  elsif new.ai_visual_use_explanation is not null then
    new.ai_visual_use_explanation := left(new.ai_visual_use_explanation, 2000);
  end if;

  new.no_ai_visuals_confirmed := (new.ai_visual_use = 'none');
  new.no_ai_policy_version := new.ai_policy_version;
  new.no_ai_confirmed_at := new.ai_confirmed_at;

  new.owner_id := old.owner_id;
  new.created_at := old.created_at;
  new.updated_at := now();
  return new;
end;
$$;

-- Film revisions: derive disclosure metadata from proposed_data.
drop trigger if exists film_revisions_no_ai_declaration on public.film_revisions;
create or replace function public.film_revisions_apply_ai_disclosure()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  v_use text;
  v_explanation text;
begin
  -- Once a revision leaves 'pending', its disclosure metadata is frozen.
  if tg_op = 'UPDATE' and new.status is distinct from 'pending' then
    return new;
  end if;

  begin
    v_use := nullif(trim(coalesce(new.proposed_data ->> 'ai_visual_use', '')), '');
  exception when others then
    v_use := null;
  end;

  -- Compatibility: a pending proposal saved before this migration that carried
  -- the stronger old declaration maps to the new "No" option.
  if v_use is null and lower(coalesce(new.proposed_data ->> 'no_ai_visuals_confirmed', '')) = 'true' then
    v_use := 'none';
  end if;
  if v_use not in ('none', 'minor_supporting', 'substantial') then
    v_use := null;
  end if;

  if v_use is null then
    new.ai_visual_use := null;
    new.ai_visual_use_explanation := null;
    new.ai_policy_version := null;
    new.ai_confirmed_at := null;
    new.no_ai_visuals_confirmed := false;
    new.no_ai_policy_version := null;
    new.no_ai_confirmed_at := null;
    return new;
  end if;

  v_explanation := nullif(trim(coalesce(new.proposed_data ->> 'ai_visual_use_explanation', '')), '');
  if v_explanation is not null then
    v_explanation := left(v_explanation, 2000);
  end if;
  if v_use = 'none' then
    v_explanation := null;
  end if;

  new.ai_visual_use := v_use;
  new.ai_visual_use_explanation := v_explanation;
  new.ai_policy_version := public.current_human_created_film_policy_version();
  new.ai_confirmed_at := now();
  new.no_ai_visuals_confirmed := (v_use = 'none');
  new.no_ai_policy_version := new.ai_policy_version;
  new.no_ai_confirmed_at := new.ai_confirmed_at;

  new.proposed_data := jsonb_set(
    jsonb_set(
      jsonb_set(
        jsonb_set(new.proposed_data, '{ai_visual_use}', to_jsonb(v_use), true),
        '{ai_visual_use_explanation}', coalesce(to_jsonb(v_explanation), 'null'::jsonb), true),
      '{ai_policy_version}', to_jsonb(new.ai_policy_version), true),
    '{ai_confirmed_at}', to_jsonb(new.ai_confirmed_at), true);
  return new;
end;
$$;

create trigger film_revisions_ai_disclosure
  before insert or update on public.film_revisions
  for each row execute function public.film_revisions_apply_ai_disclosure();

drop function if exists public.film_revisions_apply_no_ai_declaration();

-- Backfill pending revisions that predate the new disclosure columns.
update public.film_revisions set proposed_data = proposed_data where status = 'pending';

-- ---------------------------------------------------------------------------
-- 4. Curated metadata: visual authorship notes (legacy column kept in sync)
-- ---------------------------------------------------------------------------
alter table public.curated_film_metadata
  add column if not exists visual_authorship_notes text;

update public.curated_film_metadata
set visual_authorship_notes = no_ai_evidence
where visual_authorship_notes is null;

create or replace function public.curated_film_metadata_sync_visual_notes()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if nullif(trim(coalesce(new.visual_authorship_notes, '')), '') is null then
    new.visual_authorship_notes := new.no_ai_evidence;
  end if;
  new.no_ai_evidence := new.visual_authorship_notes;
  return new;
end;
$$;

drop trigger if exists curated_film_metadata_sync_visual_notes on public.curated_film_metadata;
create trigger curated_film_metadata_sync_visual_notes
  before insert or update on public.curated_film_metadata
  for each row execute function public.curated_film_metadata_sync_visual_notes();

-- Admin-only AI disclosure setter for curated drafts/rejected records.
create or replace function public.admin_set_curated_ai_disclosure(
  p_film_id uuid,
  p_ai_visual_use text,
  p_ai_visual_use_explanation text default ''
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  f public.films%rowtype;
  v_use text := nullif(trim(coalesce(p_ai_visual_use, '')), '');
  v_explanation text := trim(coalesce(p_ai_visual_use_explanation, ''));
begin
  if not (public.is_admin() or coalesce(auth.role(), '') = 'service_role') then
    raise exception 'administrator access required' using errcode = '42501';
  end if;
  if v_use is null or v_use not in ('none', 'minor_supporting', 'substantial') then
    raise exception 'choose a valid AI visual-use disclosure' using errcode = '22023';
  end if;
  if char_length(v_explanation) > 2000 then
    raise exception 'AI use explanation must be 2000 characters or fewer' using errcode = '22023';
  end if;
  if v_use = 'none' then
    v_explanation := '';
  end if;
  select * into f from public.films where id = p_film_id for update;
  if not found or f.source_type <> 'curated_open_license' or f.owner_id is not null then
    raise exception 'curated film not found' using errcode = 'P0002';
  end if;
  if f.moderation_status not in ('draft', 'rejected') then
    raise exception 'AI disclosure can only be edited for draft or rejected curated records' using errcode = '22023';
  end if;

  perform set_config('app.privileged_op', 'on', true);
  update public.films
  set ai_visual_use = v_use,
      ai_visual_use_explanation = nullif(v_explanation, ''),
      ai_policy_version = public.current_human_created_film_policy_version(),
      ai_confirmed_at = now()
  where id = p_film_id;
  perform set_config('app.privileged_op', '', true);
end;
$$;

revoke all on function public.admin_set_curated_ai_disclosure(uuid, text, text) from public;
grant execute on function public.admin_set_curated_ai_disclosure(uuid, text, text) to authenticated, service_role;

-- ---------------------------------------------------------------------------
-- 5. Updated RPCs (copied from prior migrations with policy changes)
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
  if f.ai_visual_use is null or f.ai_confirmed_at is null then
    raise exception 'you must answer the Human-Created Film Policy question about generative AI use in visual elements before submitting' using errcode = '22023';
  end if;
  if f.ai_policy_version is distinct from public.current_human_created_film_policy_version() then
    raise exception 'the Human-Created Film Policy has been updated; please review it and confirm your AI-use disclosure again before submitting' using errcode = '22023';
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

  insert into public.moderation_audit_logs (film_id, actor_id, action, previous_status, new_status, metadata)
  values (
    p_film_id,
    v_uid,
    'submitted',
    f.moderation_status,
    'pending_review',
    jsonb_build_object(
      'ai_visual_use', f.ai_visual_use,
      'ai_policy_version', f.ai_policy_version,
      'ai_confirmed_at', f.ai_confirmed_at,
      'ai_visual_use_explanation', f.ai_visual_use_explanation
    )
  );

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

create or replace function public.moderate_film(
  p_film_id uuid,
  p_decision text,
  p_private_notes text default null,
  p_filmmaker_feedback text default null,
  p_reason text default null,
  p_violation_category text default null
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
  v_category text := nullif(trim(coalesce(p_violation_category, '')), '');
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
  if v_category is not null
     and v_category not in ('ai_generated_visuals', 'rights_issue', 'misleading_information', 'inappropriate_content', 'other') then
    raise exception 'invalid violation category' using errcode = '22023';
  end if;
  if v_category is not null and p_decision <> 'rejected' then
    raise exception 'a violation category can only be recorded when rejecting a submission' using errcode = '22023';
  end if;

  select * into f from public.films where id = p_film_id for update;
  if not found then
    raise exception 'submission not found' using errcode = 'P0002';
  end if;
  if f.moderation_status <> 'pending_review' then
    raise exception 'only submissions pending review can be moderated' using errcode = '22023';
  end if;
  if f.owner_id is null and p_decision = 'changes_requested' then
    raise exception 'curated open-licensed records can only be approved or rejected' using errcode = '22023';
  end if;

  perform set_config('app.privileged_op', 'on', true);
  update public.films
  set moderation_status = p_decision,
      approved_at = case when p_decision = 'approved' then now() else null end
  where id = p_film_id;
  perform set_config('app.privileged_op', '', true);

  insert into public.moderation_reviews (film_id, moderator_id, decision, private_notes, filmmaker_feedback, violation_category)
  values (p_film_id, v_uid, p_decision, v_private, v_feedback, v_category);

  insert into public.moderation_audit_logs (film_id, actor_id, action, previous_status, new_status, reason, metadata)
  values (
    p_film_id,
    v_uid,
    p_decision,
    f.moderation_status,
    p_decision,
    coalesce(v_reason, v_feedback),
    jsonb_build_object(
      'violation_category', v_category,
      'ai_visual_use', f.ai_visual_use,
      'ai_policy_version', f.ai_policy_version,
      'ai_confirmed_at', f.ai_confirmed_at,
      'source_type', f.source_type
    )
  );

  if f.owner_id is not null then
    v_notification_type := case p_decision
      when 'approved' then 'submission_approved'
      when 'rejected' then 'submission_rejected'
      else 'changes_requested'
    end;
    v_title := case p_decision
      when 'approved' then 'Submission approved'
      when 'rejected' then 'Submission rejected'
      else 'Changes requested'
    end;
    v_body := case
      when p_decision = 'rejected' and v_category = 'ai_generated_visuals' then
        'Your film "' || f.title || '" is not eligible for publication because it was found to violate the Human-Created Film Policy (primarily or substantially AI-generated visuals). Feedback: ' || coalesce(v_feedback, '')
      when p_decision = 'approved' then
        'Your film "' || f.title || '" was approved. It can now be published to the public catalogue by the moderation team.'
      when p_decision = 'rejected' then
        'Your film "' || f.title || '" was not accepted. Feedback: ' || coalesce(v_feedback, '')
      else
        'A moderator requested changes to "' || f.title || '". Feedback: ' || coalesce(v_feedback, '')
    end;
    insert into public.notifications (user_id, type, title, body, link_path, metadata)
    values (
      f.owner_id,
      v_notification_type,
      v_title,
      left(v_body, 1900),
      '/dashboard/films/' || p_film_id,
      jsonb_build_object('film_id', p_film_id, 'decision', p_decision, 'violation_category', v_category)
    );
  end if;
end;
$$;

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
    if f.ai_visual_use is null or f.ai_confirmed_at is null then
      raise exception 'the Human-Created Film Policy AI-use disclosure is required before this film can be published' using errcode = '22023';
    end if;
    if f.ai_policy_version is distinct from public.current_human_created_film_policy_version() then
      raise exception 'the Human-Created Film Policy has been updated; the filmmaker must confirm a current AI-use disclosure before publication' using errcode = '22023';
    end if;
    if f.publication_status = 'published' then
      raise exception 'this film is already published' using errcode = '22023';
    end if;
    if f.slug is null then
      raise exception 'the film needs a slug before publishing' using errcode = '22023';
    end if;
    if f.source_type = 'curated_open_license' and not exists (
      select 1 from public.curated_film_metadata cm where cm.film_id = p_film_id
    ) then
      raise exception 'curated licensing metadata is required before publishing' using errcode = '22023';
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

    insert into public.moderation_audit_logs (film_id, actor_id, action, previous_status, new_status, metadata)
    values (p_film_id, v_uid, 'published', f.publication_status, 'published',
      jsonb_build_object('ai_visual_use', f.ai_visual_use, 'ai_policy_version', f.ai_policy_version));

    if f.owner_id is not null then
      insert into public.notifications (user_id, type, title, body, link_path, metadata)
      values (
        f.owner_id,
        'film_published',
        'Your film is now live',
        'Your film "' || f.title || '" has been published to the public Indie Society catalogue.',
        '/films/' || f.slug,
        jsonb_build_object('film_id', p_film_id, 'slug', f.slug)
      );
    end if;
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

    if f.owner_id is not null then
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
  end if;
end;
$$;

create or replace function public.admin_submit_curated_film(p_film_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  f public.films%rowtype;
  v_meta public.curated_film_metadata%rowtype;
  v_uid uuid := auth.uid();
  v_genre_count integer;
  v_director_count integer;
  v_media_count integer;
begin
  if not public.is_admin() then
    raise exception 'administrator access required' using errcode = '42501';
  end if;
  select * into f from public.films where id = p_film_id for update;
  if not found or f.source_type <> 'curated_open_license' or f.owner_id is not null then
    raise exception 'curated film not found' using errcode = 'P0002';
  end if;
  if f.moderation_status <> 'draft' then
    raise exception 'only draft curated records can be submitted for review' using errcode = '22023';
  end if;
  select * into v_meta from public.curated_film_metadata where film_id = p_film_id;
  if not found then
    raise exception 'licensing metadata is required before review' using errcode = '22023';
  end if;
  if f.slug is null or f.poster_path is null or f.viewing_url is null or f.primary_genre_id is null
     or f.release_year is null or f.runtime_minutes is null
     or coalesce(trim(f.country), '') = '' or coalesce(trim(f.language), '') = ''
     or f.ai_visual_use is null or f.ai_confirmed_at is null
     or f.ai_policy_version is distinct from public.current_human_created_film_policy_version() then
    raise exception 'the curated record is incomplete or its Human-Created Film Policy disclosure is outdated' using errcode = '22023';
  end if;
  if v_meta.license_url !~ '^https://' or v_meta.evidence_url !~ '^https://' or v_meta.original_source_url !~ '^https://' then
    raise exception 'curated licensing URLs must be https' using errcode = '22023';
  end if;
  select count(*) into v_genre_count from public.film_genres where film_id = p_film_id;
  select count(*) into v_director_count from public.credits where film_id = p_film_id and credit_type = 'director';
  select count(*) into v_media_count from public.film_media where film_id = p_film_id;
  if v_genre_count < 1 or v_director_count < 1 then
    raise exception 'at least one genre and one director credit are required' using errcode = '22023';
  end if;
  perform set_config('app.privileged_op', 'on', true);
  update public.films
  set moderation_status = 'pending_review',
      submitted_at = now(),
      approved_at = null
  where id = p_film_id;
  perform set_config('app.privileged_op', '', true);

  insert into public.moderation_audit_logs (film_id, actor_id, action, previous_status, new_status, reason, metadata)
  values (
    p_film_id, v_uid, 'curated_submitted', 'draft', 'pending_review',
    'Curated open-licensed import submitted for human staff review',
    jsonb_build_object(
      'source_type', 'curated_open_license',
      'license_name', v_meta.license_name,
      'evidence_url', v_meta.evidence_url,
      'verified_on', v_meta.verified_on,
      'still_count', v_media_count,
      'ai_visual_use', f.ai_visual_use,
      'ai_policy_version', f.ai_policy_version
    )
  );
end;
$$;

drop function if exists public.review_film_revision(uuid, text, text, text, text, jsonb, text);

create function public.review_film_revision(
  p_revision_id uuid,
  p_decision text,
  p_feedback text default null,
  p_private_notes text default null,
  p_poster_public_path text default null,
  p_media_public jsonb default '{}'::jsonb,
  p_violation_category text default null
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
  v_category text := nullif(trim(coalesce(p_violation_category, '')), '');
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
  if v_category is not null
     and v_category not in ('ai_generated_visuals', 'rights_issue', 'misleading_information', 'inappropriate_content', 'other') then
    raise exception 'invalid violation category' using errcode = '22023';
  end if;
  if v_category is not null and p_decision <> 'rejected' then
    raise exception 'a violation category can only be recorded when rejecting a revision' using errcode = '22023';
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

    insert into public.moderation_reviews (film_id, revision_id, moderator_id, decision, private_notes, filmmaker_feedback, violation_category)
    values (r.film_id, r.id, v_uid, 'rejected', v_private, v_feedback, v_category);

    insert into public.moderation_audit_logs (film_id, actor_id, action, previous_status, new_status, reason, metadata)
    values (
      r.film_id, v_uid, 'revision_rejected', f.moderation_status, f.moderation_status, v_feedback,
      jsonb_build_object('revision_id', r.id, 'violation_category', v_category)
    );

    insert into public.notifications (user_id, type, title, body, link_path, metadata)
    values (
      f.owner_id,
      'revision_rejected',
      'Proposed changes were not approved',
      left(
        case
          when v_category = 'ai_generated_visuals' then
            'Your proposed changes to "' || f.title || '" were rejected because they do not qualify under the Human-Created Film Policy (primarily or substantially AI-generated visuals). Feedback: ' || coalesce(v_feedback, '')
          else
            'Your proposed changes to "' || f.title || '" were not approved. Feedback: ' || coalesce(v_feedback, '')
        end,
        1900
      ),
      '/dashboard/films/' || f.id,
      jsonb_build_object('film_id', f.id, 'revision_id', r.id, 'violation_category', v_category)
    );
    return;
  end if;

  -- Approval requires a current Human-Created Film Policy AI-use disclosure.
  if r.ai_visual_use is null
     or r.ai_confirmed_at is null
     or r.ai_policy_version is distinct from public.current_human_created_film_policy_version() then
    raise exception 'this revision is missing a current Human-Created Film Policy AI-use disclosure and cannot be approved; reject it or ask the filmmaker to resubmit' using errcode = '22023';
  end if;

  pd := r.proposed_data;
  if nullif(trim(coalesce(pd ->> 'ai_visual_use', '')), '') is null
     or nullif(trim(coalesce(pd ->> 'ai_visual_use', '')), '') not in ('none', 'minor_supporting', 'substantial') then
    raise exception 'this revision is missing the Human-Created Film Policy AI-use disclosure and cannot be approved' using errcode = '22023';
  end if;
  if pd ? 'poster_path' is false or nullif(trim(pd ->> 'poster_path'), '') is null then
    raise exception 'this revision is missing a poster path' using errcode = '22023';
  end if;

  v_new_poster := nullif(trim(coalesce(pd ->> 'poster_path', '')), '');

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
      creative_process_notes = nullif(left(trim(coalesce(pd ->> 'creative_process_notes', '')), 2000), ''),
      is_original_work = coalesce((pd ->> 'is_original_work')::boolean, is_original_work),
      has_artwork_permission = coalesce((pd ->> 'has_artwork_permission')::boolean, has_artwork_permission),
      is_publicly_available = coalesce((pd ->> 'is_publicly_available')::boolean, is_publicly_available),
      has_mature_content = coalesce((pd ->> 'has_mature_content')::boolean, has_mature_content),
      has_graphic_violence = coalesce((pd ->> 'has_graphic_violence')::boolean, has_graphic_violence),
      has_sensitive_subject = coalesce((pd ->> 'has_sensitive_subject')::boolean, has_sensitive_subject),
      ai_visual_use = r.ai_visual_use,
      ai_visual_use_explanation = r.ai_visual_use_explanation,
      ai_policy_version = r.ai_policy_version,
      ai_confirmed_at = r.ai_confirmed_at,
      no_ai_visuals_confirmed = (r.ai_visual_use = 'none'),
      no_ai_policy_version = r.ai_policy_version,
      no_ai_confirmed_at = r.ai_confirmed_at,
      poster_path = coalesce(v_new_poster, poster_path),
      poster_public_path = case
        when v_new_poster is not null and v_new_poster is distinct from poster_path then v_poster_public
        else poster_public_path
      end
  where id = f.id;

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
  values (
    r.film_id, v_uid, 'revision_approved', f.moderation_status, f.moderation_status, v_feedback,
    jsonb_build_object('revision_id', r.id, 'ai_visual_use', r.ai_visual_use, 'ai_policy_version', r.ai_policy_version, 'ai_confirmed_at', r.ai_confirmed_at)
  );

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

revoke all on function public.review_film_revision(uuid, text, text, text, text, jsonb, text) from public;
grant execute on function public.review_film_revision(uuid, text, text, text, text, jsonb, text) to authenticated;
