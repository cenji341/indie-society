-- Harden public feedback writes: clients may no longer insert directly through
-- the Data API. The validated server action writes with the server-only key
-- after server-side rate-limit hashing; the table trigger still enforces film
-- publication, ownership and throttling.

revoke insert on public.feedback_submissions from anon, authenticated;

drop policy if exists feedback_submissions_insert_public on public.feedback_submissions;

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
  if new.user_id is not null
     and coalesce(auth.role(), '') <> 'service_role'
     and new.user_id <> auth.uid() then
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
