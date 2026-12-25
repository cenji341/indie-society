-- Revision approval workflow fix: inherit documented original policy disclosures,
-- creator authorizations and rights declarations for ordinary revisions.
--
-- Ordinary revisions of approved films no longer require the filmmaker to accept
-- the Human-Created Film Policy again. The revision stores whether it inherits
-- the approved film's documented disclosure (including one recorded under an
-- earlier policy version) or confirms a new current-policy disclosure for a
-- material change (AI involvement, rights or ownership). A missing original
-- disclosure is never treated as valid.

alter table public.film_revisions
  add column if not exists ai_disclosure_source text;

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conname = 'film_revisions_ai_disclosure_source_valid'
      and conrelid = 'public.film_revisions'::regclass
  ) then
    alter table public.film_revisions
      add constraint film_revisions_ai_disclosure_source_valid check (
        ai_disclosure_source is null or ai_disclosure_source in ('inherited', 'revision')
      );
  end if;
end;
$$;

-- Derive revision disclosure metadata from proposed_data while preserving the
-- original film's documented disclosure for ordinary revisions.
create or replace function public.film_revisions_apply_ai_disclosure()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  f public.films%rowtype;
  pd jsonb := coalesce(new.proposed_data, '{}'::jsonb);
  v_proposed_use text;
  v_proposed_explanation text;
  v_original_use text;
  v_original_explanation text;
  v_original_version text;
  v_original_confirmed_at timestamptz;
  v_original_valid boolean := false;
  v_ai_changed boolean := false;
  v_rights_changed boolean := false;
  v_explicit_update boolean := false;
  v_use text;
  v_explanation text;
  v_version text;
  v_confirmed_at timestamptz;
  v_source text;
begin
  -- Once a revision leaves 'pending', its disclosure metadata is frozen.
  if tg_op = 'UPDATE' and new.status is distinct from 'pending' then
    return new;
  end if;

  select * into f from public.films where id = new.film_id;

  begin
    v_proposed_use := nullif(trim(coalesce(pd ->> 'ai_visual_use', '')), '');
    v_proposed_explanation := nullif(trim(coalesce(pd ->> 'ai_visual_use_explanation', '')), '');
  exception when others then
    v_proposed_use := null;
    v_proposed_explanation := null;
  end;

  -- Compatibility: a pending proposal carrying the stronger old declaration
  -- maps to the new "No" option.
  if v_proposed_use is null and lower(coalesce(pd ->> 'no_ai_visuals_confirmed', '')) = 'true' then
    v_proposed_use := 'none';
  end if;
  if v_proposed_use not in ('none', 'minor_supporting', 'substantial') then
    v_proposed_use := null;
  end if;
  if v_proposed_use is null then
    v_proposed_explanation := null;
  elsif v_proposed_use = 'none' then
    v_proposed_explanation := null;
  else
    v_proposed_explanation := left(v_proposed_explanation, 2000);
  end if;

  -- Original approved film disclosure: canonical fields, or a fully documented
  -- legacy approval (version + confirmation timestamp required).
  if f.id is not null then
    if f.ai_visual_use in ('none', 'minor_supporting', 'substantial')
       and f.ai_policy_version is not null
       and f.ai_confirmed_at is not null then
      v_original_use := f.ai_visual_use;
      v_original_explanation := nullif(trim(coalesce(f.ai_visual_use_explanation, '')), '');
      if v_original_use = 'none' then
        v_original_explanation := null;
      end if;
      v_original_version := f.ai_policy_version;
      v_original_confirmed_at := f.ai_confirmed_at;
      v_original_valid := true;
    elsif f.no_ai_visuals_confirmed is true
      and f.no_ai_policy_version is not null
      and f.no_ai_confirmed_at is not null then
      v_original_use := 'none';
      v_original_explanation := null;
      v_original_version := f.no_ai_policy_version;
      v_original_confirmed_at := f.no_ai_confirmed_at;
      v_original_valid := true;
    end if;
  end if;

  v_ai_changed := v_proposed_use is not null and (
    not v_original_valid
    or v_proposed_use is distinct from v_original_use
    or coalesce(v_proposed_explanation, '') is distinct from coalesce(v_original_explanation, '')
  );

  if f.id is not null and jsonb_typeof(pd) = 'object' then
    begin
      if (pd ? 'is_original_work'
            and coalesce((pd ->> 'is_original_work')::boolean, f.is_original_work) is distinct from f.is_original_work)
         or (pd ? 'has_artwork_permission'
            and coalesce((pd ->> 'has_artwork_permission')::boolean, f.has_artwork_permission) is distinct from f.has_artwork_permission) then
        v_rights_changed := true;
      end if;
    exception when others then
      v_rights_changed := false;
    end;
  end if;

  v_explicit_update := lower(coalesce(pd ->> 'ai_disclosure_confirmed', '')) = 'true';

  if v_proposed_use is null then
    if v_original_valid and not v_rights_changed then
      v_use := v_original_use;
      v_explanation := v_original_explanation;
      v_version := v_original_version;
      v_confirmed_at := v_original_confirmed_at;
      v_source := 'inherited';
    else
      new.ai_visual_use := null;
      new.ai_visual_use_explanation := null;
      new.ai_policy_version := null;
      new.ai_confirmed_at := null;
      new.no_ai_visuals_confirmed := false;
      new.no_ai_policy_version := null;
      new.no_ai_confirmed_at := null;
      new.ai_disclosure_source := null;
      return new;
    end if;
  elsif v_ai_changed or not v_original_valid then
    -- New or updated disclosure supplied in the revision.
    v_use := v_proposed_use;
    v_explanation := v_proposed_explanation;
    v_version := public.current_human_created_film_policy_version();
    v_confirmed_at := now();
    v_source := 'revision';
  elsif v_rights_changed then
    if v_explicit_update then
      v_use := v_proposed_use;
      v_explanation := v_proposed_explanation;
      v_version := public.current_human_created_film_policy_version();
      v_confirmed_at := now();
      v_source := 'revision';
    else
      -- A rights change requires an explicit updated disclosure confirmation.
      new.ai_visual_use := null;
      new.ai_visual_use_explanation := null;
      new.ai_policy_version := null;
      new.ai_confirmed_at := null;
      new.no_ai_visuals_confirmed := false;
      new.no_ai_policy_version := null;
      new.no_ai_confirmed_at := null;
      new.ai_disclosure_source := null;
      return new;
    end if;
  else
    -- Proposed disclosure matches the documented original: inherit its policy
    -- version and confirmation timestamp without inventing a new acceptance.
    v_use := v_original_use;
    v_explanation := v_original_explanation;
    v_version := v_original_version;
    v_confirmed_at := v_original_confirmed_at;
    v_source := 'inherited';
  end if;

  new.ai_visual_use := v_use;
  new.ai_visual_use_explanation := v_explanation;
  new.ai_policy_version := v_version;
  new.ai_confirmed_at := v_confirmed_at;
  new.ai_disclosure_source := v_source;
  new.no_ai_visuals_confirmed := (v_use = 'none');
  new.no_ai_policy_version := v_version;
  new.no_ai_confirmed_at := v_confirmed_at;

  new.proposed_data := jsonb_set(
    jsonb_set(
      jsonb_set(
        jsonb_set(new.proposed_data, '{ai_visual_use}', to_jsonb(v_use), true),
        '{ai_visual_use_explanation}', coalesce(to_jsonb(v_explanation), 'null'::jsonb), true),
      '{ai_policy_version}', to_jsonb(v_version), true),
    '{ai_confirmed_at}', to_jsonb(v_confirmed_at), true);
  return new;
end;
$$;

-- Review a pending revision. Patch the existing review_film_revision body so its
-- apply/audit/rejection behavior stays unchanged while the approval gate accepts
-- inherited documented disclosures (including legacy policy versions) and
-- requires an updated current disclosure only for material changes or missing
-- original evidence.
do $migration$
declare
  v_def text;
  v_start integer;
  v_end integer;
  v_validation text := $validation$
  pd := r.proposed_data;

  declare
    v_original_use text;
    v_original_explanation text;
    v_original_version text;
    v_original_confirmed_at timestamptz;
    v_original_valid boolean := false;
    v_proposed_use text;
    v_proposed_explanation text;
    v_raw_use text;
    v_ai_changed boolean := false;
    v_rights_changed boolean := false;
    v_material_change boolean := false;
    v_revision_valid boolean := false;
    v_revision_current boolean := false;
    v_source text;
    v_effective_use text;
    v_effective_explanation text;
    v_effective_version text;
    v_effective_confirmed_at timestamptz;
  begin
    -- Rights declarations remain mandatory; ownership cannot be transferred by a revision.
    if (pd ? 'is_original_work' and coalesce((pd ->> 'is_original_work')::boolean, true) is not true)
       or (pd ? 'has_artwork_permission' and coalesce((pd ->> 'has_artwork_permission')::boolean, true) is not true) then
      raise exception 'the rights declarations must be confirmed' using errcode = '22023';
    end if;
    if pd ? 'owner_id'
       and coalesce(pd ->> 'owner_id', '') is distinct from coalesce(f.owner_id::text, '') then
      raise exception 'film ownership cannot be changed through a revision' using errcode = '42501';
    end if;

    begin
      v_raw_use := nullif(trim(coalesce(pd ->> 'ai_visual_use', '')), '');
      v_proposed_use := v_raw_use;
      v_proposed_explanation := nullif(trim(coalesce(pd ->> 'ai_visual_use_explanation', '')), '');
    exception when others then
      v_raw_use := null;
      v_proposed_use := null;
      v_proposed_explanation := null;
    end;
    if v_proposed_use is null and lower(coalesce(pd ->> 'no_ai_visuals_confirmed', '')) = 'true' then
      v_proposed_use := 'none';
    end if;
    if v_raw_use is not null and v_raw_use not in ('none', 'minor_supporting', 'substantial') then
      raise exception 'choose a valid Human-Created Film Policy AI-use disclosure' using errcode = '22023';
    end if;
    if v_proposed_use not in ('none', 'minor_supporting', 'substantial') then
      v_proposed_use := null;
    end if;
    if v_proposed_use is null or v_proposed_use = 'none' then
      v_proposed_explanation := null;
    else
      v_proposed_explanation := left(v_proposed_explanation, 2000);
    end if;

    -- Original documented disclosure from the approved film (canonical or legacy).
    if f.ai_visual_use in ('none', 'minor_supporting', 'substantial')
       and f.ai_policy_version is not null
       and f.ai_confirmed_at is not null then
      v_original_use := f.ai_visual_use;
      v_original_explanation := nullif(trim(coalesce(f.ai_visual_use_explanation, '')), '');
      if v_original_use = 'none' then
        v_original_explanation := null;
      end if;
      v_original_version := f.ai_policy_version;
      v_original_confirmed_at := f.ai_confirmed_at;
      v_original_valid := true;
    elsif f.no_ai_visuals_confirmed is true
       and f.no_ai_policy_version is not null
       and f.no_ai_confirmed_at is not null then
      v_original_use := 'none';
      v_original_explanation := null;
      v_original_version := f.no_ai_policy_version;
      v_original_confirmed_at := f.no_ai_confirmed_at;
      v_original_valid := true;
    end if;

    v_ai_changed := v_proposed_use is not null and (
      not v_original_valid
      or v_proposed_use is distinct from v_original_use
      or coalesce(v_proposed_explanation, '') is distinct from coalesce(v_original_explanation, '')
    );

    if (pd ? 'is_original_work'
          and coalesce((pd ->> 'is_original_work')::boolean, f.is_original_work) is distinct from f.is_original_work)
       or (pd ? 'has_artwork_permission'
          and coalesce((pd ->> 'has_artwork_permission')::boolean, f.has_artwork_permission) is distinct from f.has_artwork_permission) then
      v_rights_changed := true;
    end if;
    v_material_change := v_ai_changed or v_rights_changed;

    v_revision_valid := r.ai_visual_use in ('none', 'minor_supporting', 'substantial')
      and r.ai_policy_version is not null
      and r.ai_confirmed_at is not null;
    v_revision_current := v_revision_valid
      and r.ai_policy_version = public.current_human_created_film_policy_version();
    v_source := r.ai_disclosure_source;

    if v_material_change then
      if v_source = 'inherited' or not v_revision_current then
        raise exception 'this revision materially changes AI involvement, rights or ownership and requires an updated current Human-Created Film Policy AI-use disclosure and cannot be approved; reject it or ask the filmmaker to resubmit' using errcode = '22023';
      end if;
      v_effective_use := r.ai_visual_use;
      v_effective_explanation := r.ai_visual_use_explanation;
      v_effective_version := r.ai_policy_version;
      v_effective_confirmed_at := r.ai_confirmed_at;
    elsif v_source = 'revision' then
      if not v_revision_current then
        raise exception 'this revision is missing a current Human-Created Film Policy AI-use disclosure and cannot be approved; reject it or ask the filmmaker to resubmit' using errcode = '22023';
      end if;
      v_effective_use := r.ai_visual_use;
      v_effective_explanation := r.ai_visual_use_explanation;
      v_effective_version := r.ai_policy_version;
      v_effective_confirmed_at := r.ai_confirmed_at;
    elsif v_source = 'inherited' then
      if not v_original_valid then
        raise exception 'this revision is missing the Human-Created Film Policy AI-use disclosure and cannot be approved' using errcode = '22023';
      end if;
      v_effective_use := v_original_use;
      v_effective_explanation := v_original_explanation;
      v_effective_version := v_original_version;
      v_effective_confirmed_at := v_original_confirmed_at;
    else
      -- Legacy pending revision (created before ai_disclosure_source existed).
      if v_original_valid then
        v_effective_use := v_original_use;
        v_effective_explanation := v_original_explanation;
        v_effective_version := v_original_version;
        v_effective_confirmed_at := v_original_confirmed_at;
      elsif v_revision_current and v_proposed_use is not null then
        v_effective_use := r.ai_visual_use;
        v_effective_explanation := r.ai_visual_use_explanation;
        v_effective_version := r.ai_policy_version;
        v_effective_confirmed_at := r.ai_confirmed_at;
      else
        raise exception 'this revision has no documented Human-Created Film Policy AI-use disclosure on the approved film or in the proposal and cannot be approved; reject it or ask the filmmaker to confirm a disclosure' using errcode = '22023';
      end if;
    end if;

    -- Apply the effective disclosure through the existing film update/audit path.
    r.ai_visual_use := v_effective_use;
    r.ai_visual_use_explanation := v_effective_explanation;
    r.ai_policy_version := v_effective_version;
    r.ai_confirmed_at := v_effective_confirmed_at;
  end;
$validation$;
begin
  select pg_get_functiondef('public.review_film_revision(uuid,text,text,text,text,jsonb,text)'::regprocedure)
    into v_def;
  v_start := strpos(v_def, $marker$-- Approval requires a current Human-Created Film Policy AI-use disclosure.$marker$);
  v_end := strpos(v_def, $marker$  if pd ? 'poster_path' is false$marker$);
  if v_start = 0 or v_end = 0 or v_end <= v_start then
    raise exception 'could not patch review_film_revision: expected approval validation block not found';
  end if;
  execute left(v_def, v_start - 1) || v_validation || substr(v_def, v_end);
end;
$migration$;

revoke all on function public.review_film_revision(uuid, text, text, text, text, jsonb, text) from public;
grant execute on function public.review_film_revision(uuid, text, text, text, text, jsonb, text) to authenticated;
