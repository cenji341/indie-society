-- Indie Society official policy: No AI-Generated Visuals
--
-- Human-created filmmaking and visual artistry only. Films containing
-- generative AI-created visuals are not eligible for publication.
-- This migration stores the filmmaker declaration, its policy version and
-- confirmation timestamp, enforces it server-side at submission, publication
-- and revision-approval time, adds a moderation violation category, and adds
-- a community report reason for suspected AI-generated visuals.
-- Human review only: nothing here (or in the app) rejects content from an
-- automated AI-detection score.

-- ---------------------------------------------------------------------------
-- Policy version (must match NO_AI_VISUALS_POLICY_VERSION in lib/policy/ai-visuals.ts)
-- ---------------------------------------------------------------------------
create or replace function public.current_no_ai_policy_version()
returns text
language sql
immutable
set search_path = ''
as $$
  select '2026-12-23.1'::text;
$$;

revoke all on function public.current_no_ai_policy_version() from public;
grant execute on function public.current_no_ai_policy_version() to anon, authenticated, service_role;

-- ---------------------------------------------------------------------------
-- Films: declaration columns, creative process notes and invariants
-- ---------------------------------------------------------------------------
alter table public.films
  add column if not exists no_ai_visuals_confirmed boolean not null default false,
  add column if not exists no_ai_policy_version text,
  add column if not exists no_ai_confirmed_at timestamptz,
  add column if not exists creative_process_notes text;

-- Consistency: confirmed declarations always carry a policy version + timestamp;
-- unconfirmed drafts never do.
update public.films f
set no_ai_policy_version = public.current_no_ai_policy_version(),
    no_ai_confirmed_at = now()
where f.no_ai_visuals_confirmed = true
  and (f.no_ai_policy_version is null or f.no_ai_confirmed_at is null);

update public.films f
set no_ai_policy_version = null,
    no_ai_confirmed_at = null
where f.no_ai_visuals_confirmed = false
  and (f.no_ai_policy_version is not null or f.no_ai_confirmed_at is not null);

alter table public.films
  add constraint films_no_ai_declaration_recorded check (
    not no_ai_visuals_confirmed or (no_ai_policy_version is not null and no_ai_confirmed_at is not null)
  ),
  add constraint films_no_ai_declaration_consistent check (
    no_ai_visuals_confirmed or (no_ai_policy_version is null and no_ai_confirmed_at is null)
  ),
  add constraint films_no_ai_policy_version_length check (
    no_ai_policy_version is null or char_length(no_ai_policy_version) between 1 and 40
  ),
  add constraint films_creative_process_notes_length check (
    creative_process_notes is null or char_length(creative_process_notes) <= 2000
  ),
  add constraint films_submitted_requires_no_ai_declaration check (
    moderation_status not in ('pending_review', 'approved', 'rejected') or no_ai_visuals_confirmed
  ),
  add constraint films_published_requires_no_ai_declaration check (
    publication_status <> 'published' or no_ai_visuals_confirmed
  );

-- Owners may set the declaration boolean and creative process notes when
-- saving drafts / responding to requested changes. The policy version and
-- confirmation timestamp are written only by database triggers/RPCs.
grant insert (no_ai_visuals_confirmed, creative_process_notes) on public.films to authenticated;
grant update (no_ai_visuals_confirmed, creative_process_notes) on public.films to authenticated;

-- ---------------------------------------------------------------------------
-- Film triggers: manage declaration metadata and enforce invariants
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
    -- Clients may never supply declaration metadata directly.
    new.no_ai_policy_version := null;
    new.no_ai_confirmed_at := null;
  end if;

  if new.no_ai_visuals_confirmed then
    new.no_ai_policy_version := coalesce(new.no_ai_policy_version, public.current_no_ai_policy_version());
    new.no_ai_confirmed_at := coalesce(new.no_ai_confirmed_at, now());
  else
    new.no_ai_policy_version := null;
    new.no_ai_confirmed_at := null;
  end if;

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
       or new.slug is distinct from old.slug
       or new.no_ai_policy_version is distinct from old.no_ai_policy_version
       or new.no_ai_confirmed_at is distinct from old.no_ai_confirmed_at then
      raise exception 'this film field is managed by moderation' using errcode = '42501';
    end if;
    if old.moderation_status not in ('draft', 'changes_requested') then
      raise exception 'this film can no longer be edited directly; submit a revision instead' using errcode = '42501';
    end if;

    if new.no_ai_visuals_confirmed is distinct from old.no_ai_visuals_confirmed then
      if new.no_ai_visuals_confirmed then
        new.no_ai_policy_version := public.current_no_ai_policy_version();
        new.no_ai_confirmed_at := now();
      else
        new.no_ai_policy_version := null;
        new.no_ai_confirmed_at := null;
      end if;
    else
      new.no_ai_policy_version := old.no_ai_policy_version;
      new.no_ai_confirmed_at := old.no_ai_confirmed_at;
    end if;
  else
    if new.no_ai_visuals_confirmed then
      if new.no_ai_confirmed_at is null or new.no_ai_policy_version is null then
        new.no_ai_policy_version := coalesce(new.no_ai_policy_version, public.current_no_ai_policy_version());
        new.no_ai_confirmed_at := coalesce(new.no_ai_confirmed_at, now());
      end if;
    else
      new.no_ai_policy_version := null;
      new.no_ai_confirmed_at := null;
    end if;
  end if;

  new.owner_id := old.owner_id;
  new.created_at := old.created_at;
  new.updated_at := now();
  return new;
end;
$$;

-- ---------------------------------------------------------------------------
-- Moderation reviews & reports: violation / report categories
-- ---------------------------------------------------------------------------
alter table public.moderation_reviews
  add column if not exists violation_category text;

alter table public.moderation_reviews
  add constraint moderation_reviews_violation_category_valid check (
    violation_category is null
    or violation_category in ('ai_generated_visuals', 'rights_issue', 'misleading_information', 'inappropriate_content', 'other')
  ),
  add constraint moderation_reviews_violation_requires_rejection check (
    violation_category is null or decision = 'rejected'
  );

alter table public.reports drop constraint if exists reports_reason_valid;
alter table public.reports
  add constraint reports_reason_valid check (
    reason in ('copyright', 'misleading', 'inappropriate', 'harassment', 'ai_generated_visuals', 'other')
  );

-- ---------------------------------------------------------------------------
-- Film revisions: declaration columns + trigger derived from proposed_data
-- ---------------------------------------------------------------------------
alter table public.film_revisions
  add column if not exists no_ai_visuals_confirmed boolean not null default false,
  add column if not exists no_ai_policy_version text,
  add column if not exists no_ai_confirmed_at timestamptz;

alter table public.film_revisions
  add constraint film_revisions_no_ai_declaration_recorded check (
    not no_ai_visuals_confirmed or (no_ai_policy_version is not null and no_ai_confirmed_at is not null)
  ),
  add constraint film_revisions_no_ai_declaration_consistent check (
    no_ai_visuals_confirmed or (no_ai_policy_version is null and no_ai_confirmed_at is null)
  );

create or replace function public.film_revisions_apply_no_ai_declaration()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  v_confirmed boolean := false;
begin
  -- Once a revision leaves 'pending', its declaration metadata is frozen.
  if tg_op = 'UPDATE' and new.status is distinct from 'pending' then
    return new;
  end if;

  begin
    v_confirmed := coalesce((new.proposed_data ->> 'no_ai_visuals_confirmed')::boolean, false);
  exception when others then
    v_confirmed := false;
  end;

  new.no_ai_visuals_confirmed := v_confirmed;
  if v_confirmed then
    new.no_ai_policy_version := public.current_no_ai_policy_version();
    new.no_ai_confirmed_at := now();
    new.proposed_data := jsonb_set(
      jsonb_set(new.proposed_data, '{no_ai_policy_version}', to_jsonb(new.no_ai_policy_version), true),
      '{no_ai_confirmed_at}', to_jsonb(new.no_ai_confirmed_at), true
    );
  else
    new.no_ai_policy_version := null;
    new.no_ai_confirmed_at := null;
  end if;
  return new;
end;
$$;

drop trigger if exists film_revisions_no_ai_declaration on public.film_revisions;
create trigger film_revisions_no_ai_declaration
  before insert or update on public.film_revisions
  for each row execute function public.film_revisions_apply_no_ai_declaration();

-- ---------------------------------------------------------------------------
-- Submit for review: server-side declaration enforcement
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
  if not f.no_ai_visuals_confirmed or f.no_ai_confirmed_at is null then
    raise exception 'you must confirm the No AI-Generated Visuals declaration before submitting: confirm that your film and all submitted visual materials contain no generative AI-created imagery, footage, animation, or other visual creative content' using errcode = '22023';
  end if;
  if f.no_ai_policy_version is distinct from public.current_no_ai_policy_version() then
    raise exception 'the No AI-Generated Visuals policy has been updated; please review it and confirm the declaration again before submitting' using errcode = '22023';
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
      'no_ai_policy_version', f.no_ai_policy_version,
      'no_ai_confirmed_at', f.no_ai_confirmed_at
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

-- ---------------------------------------------------------------------------
-- Moderation decision: violation category (human review)
-- ---------------------------------------------------------------------------
drop function if exists public.moderate_film(uuid, text, text, text, text);

create function public.moderate_film(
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
      'no_ai_policy_version', f.no_ai_policy_version,
      'no_ai_confirmed_at', f.no_ai_confirmed_at
    )
  );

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
      'Your film "' || f.title || '" is not eligible for publication because it was found to violate the No AI-Generated Visuals policy. Feedback: ' || coalesce(v_feedback, '')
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
end;
$$;

revoke all on function public.moderate_film(uuid, text, text, text, text, text) from public;
grant execute on function public.moderate_film(uuid, text, text, text, text, text) to authenticated;

-- ---------------------------------------------------------------------------
-- Publish / unpublish: declaration is required for publication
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
    if not f.no_ai_visuals_confirmed or f.no_ai_confirmed_at is null then
      raise exception 'the filmmaker must confirm the No AI-Generated Visuals declaration before this film can be published' using errcode = '22023';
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

    insert into public.moderation_audit_logs (film_id, actor_id, action, previous_status, new_status, reason, metadata)
    values (
      p_film_id, v_uid, 'published', f.publication_status, 'published', null,
      jsonb_build_object('no_ai_policy_version', f.no_ai_policy_version)
    );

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
    values (p_film_id, v_uid, 'unpublished', 'published', 'unpublished', nullif(trim(coalesce(v_media ->> '_reason', '')), ''));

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
-- Revision review: declaration required for approval, violation category on rejection
-- ---------------------------------------------------------------------------
drop function if exists public.review_film_revision(uuid, text, text, text, text, jsonb);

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
            'Your proposed changes to "' || f.title || '" were rejected because they violate the No AI-Generated Visuals policy. Feedback: ' || coalesce(v_feedback, '')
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

  -- Approval requires a current, active No AI-Generated Visuals declaration.
  if r.no_ai_visuals_confirmed is not true
     or r.no_ai_confirmed_at is null
     or r.no_ai_policy_version is distinct from public.current_no_ai_policy_version() then
    raise exception 'this revision is missing a current No AI-Generated Visuals declaration and cannot be approved; reject it or ask the filmmaker to resubmit' using errcode = '22023';
  end if;

  pd := r.proposed_data;
  if coalesce((pd ->> 'no_ai_visuals_confirmed')::boolean, false) is not true then
    raise exception 'this revision is missing the No AI-Generated Visuals declaration and cannot be approved' using errcode = '22023';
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
      no_ai_visuals_confirmed = true,
      no_ai_policy_version = r.no_ai_policy_version,
      no_ai_confirmed_at = r.no_ai_confirmed_at,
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
    jsonb_build_object('revision_id', r.id, 'no_ai_policy_version', r.no_ai_policy_version, 'no_ai_confirmed_at', r.no_ai_confirmed_at)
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

-- ---------------------------------------------------------------------------
-- Film-owner feedback view: expose violation category (never private notes)
-- ---------------------------------------------------------------------------
create or replace view public.my_film_feedback as
select
  mr.id,
  mr.film_id,
  mr.revision_id,
  mr.decision,
  mr.filmmaker_feedback,
  mr.created_at,
  mr.violation_category
from public.moderation_reviews mr
join public.films f on f.id = mr.film_id
where (auth.uid() is not null and f.owner_id = auth.uid())
   or public.is_moderator()
   or auth.role() = 'service_role';

grant select on public.my_film_feedback to authenticated;
