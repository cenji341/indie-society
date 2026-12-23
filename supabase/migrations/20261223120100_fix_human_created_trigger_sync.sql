-- Fix legacy no_ai_visuals_confirmed NOT NULL sync when ai_visual_use is unanswered (NULL = 'none' is NULL).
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

  new.no_ai_visuals_confirmed := coalesce(new.ai_visual_use = 'none', false);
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

  new.no_ai_visuals_confirmed := coalesce(new.ai_visual_use = 'none', false);
  new.no_ai_policy_version := new.ai_policy_version;
  new.no_ai_confirmed_at := new.ai_confirmed_at;

  new.owner_id := old.owner_id;
  new.created_at := old.created_at;
  new.updated_at := now();
  return new;
end;
$$;
