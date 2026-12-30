-- Fix PL/pgSQL variable/column ambiguity in switch_public_media_references.
-- The original function named a local variable owner_id, which is ambiguous
-- with films.owner_id and series.owner_id inside the guarded UPDATE statements.
-- No behavior or permission changes; only the local variable is renamed.
create or replace function public.switch_public_media_references(p_batch_id uuid, p_changes jsonb, p_rollback boolean default false)
returns integer
language plpgsql security invoker set search_path = ''
as $$
declare
  item jsonb;
  row_id uuid;
  source_table text;
  source_column text;
  before_path text;
  after_path text;
  old_path text;
  new_path text;
  v_owner_id uuid;
  image_hash text;
  changed integer;
  total integer := 0;
begin
  if coalesce(auth.role(), '') <> 'service_role' then
    raise exception 'service role required' using errcode = '42501';
  end if;
  if p_batch_id is null or jsonb_typeof(p_changes) is distinct from 'array' or jsonb_array_length(p_changes) not between 1 and 1000 then
    raise exception 'invalid media batch';
  end if;
  perform set_config('lock_timeout', '2s', true);
  lock table public.films, public.film_media, public.profiles, public.series, public.series_episodes in share row exclusive mode;
  for item in select value from jsonb_array_elements(p_changes) loop
    row_id := (item->>'id')::uuid;
    source_table := item->>'table';
    source_column := item->>'column';
    old_path := item->>'oldPath';
    new_path := item->>'newPath';
    image_hash := item->>'sha256';
    if old_path is null or new_path is null or image_hash is null or old_path !~ '^[a-fA-F0-9-]{36}/[a-zA-Z0-9_.-]+([/][a-zA-Z0-9_.-]+)*\.(jpg|jpeg|png|webp)$'
       or old_path like '%..%' or old_path ~ '/r2-[a-f0-9]{64}' or image_hash !~ '^[a-f0-9]{64}$' then raise exception 'invalid media path'; end if;
    v_owner_id := split_part(old_path, '/', 1)::uuid;
    if new_path <> (v_owner_id::text || '/r2-' || image_hash || '.webp') then raise exception 'invalid destination media path'; end if;
    before_path := case when p_rollback then new_path else old_path end;
    after_path := case when p_rollback then old_path else new_path end;
    case source_table || '.' || source_column
      when 'films.poster_public_path' then
        if item->>'bucket' is distinct from 'film-posters' then raise exception 'invalid bucket'; end if;
        update public.films t set poster_public_path = after_path where t.id = row_id and t.id = v_owner_id and t.poster_public_path = before_path and t.moderation_status = 'approved' and t.publication_status = 'published';
      when 'film_media.public_path' then
        if item->>'bucket' is distinct from 'film-stills' then raise exception 'invalid bucket'; end if;
        update public.film_media t set public_path = after_path where t.id = row_id and t.film_id = v_owner_id and t.public_path = before_path and exists (select 1 from public.films f where f.id = t.film_id and f.moderation_status = 'approved' and f.publication_status = 'published');
      when 'series.poster_public_path' then
        if item->>'bucket' is distinct from 'series-media' then raise exception 'invalid bucket'; end if;
        update public.series t set poster_public_path = after_path where t.id = row_id and t.id = v_owner_id and t.poster_public_path = before_path and t.moderation_status = 'approved' and t.publication_status = 'published';
      when 'series.backdrop_public_path' then
        if item->>'bucket' is distinct from 'series-media' then raise exception 'invalid bucket'; end if;
        update public.series t set backdrop_public_path = after_path where t.id = row_id and t.id = v_owner_id and t.backdrop_public_path = before_path and t.moderation_status = 'approved' and t.publication_status = 'published';
      when 'series_episodes.thumbnail_public_path' then
        if item->>'bucket' is distinct from 'series-media' then raise exception 'invalid bucket'; end if;
        update public.series_episodes t set thumbnail_public_path = after_path where t.id = row_id and t.series_id = v_owner_id and t.thumbnail_public_path = before_path and t.moderation_status = 'approved' and t.publication_status = 'published' and exists (select 1 from public.series s where s.id = t.series_id and s.moderation_status = 'approved' and s.publication_status = 'published');
      when 'profiles.avatar_path' then
        if item->>'bucket' is distinct from 'avatars' then raise exception 'invalid bucket'; end if;
        update public.profiles t set avatar_path = after_path where t.id = row_id and t.id = v_owner_id and t.avatar_path = before_path and public.profile_available(t.id);
      else raise exception 'invalid public media reference';
    end case;
    get diagnostics changed = row_count;
    if changed <> 1 then raise exception 'media reference changed; transaction rolled back'; end if;
    insert into public.media_reference_migration_audit (batch_id, action, source_table, row_id, source_column, before_path, after_path, sha256)
      values (p_batch_id, case when p_rollback then 'rollback' else 'switch' end, source_table, row_id, source_column, before_path, after_path, image_hash);
    total := total + 1;
  end loop;
  return total;
end;
$$;
revoke all on function public.switch_public_media_references(uuid, jsonb, boolean) from public, anon, authenticated;
grant execute on function public.switch_public_media_references(uuid, jsonb, boolean) to service_role;
