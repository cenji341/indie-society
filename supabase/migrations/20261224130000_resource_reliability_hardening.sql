-- Resource-reliability hardening:
-- 1. Idempotent submission notifications keyed by work + submission timestamp.
-- 2. Routine staff new-submission alerts stay in the staff dashboard; no email.
-- 3. Email outbox priority, daily send budget and quota-deferral support.
-- 4. Operational health snapshot for monitoring without exposing private data.

-- ---------------------------------------------------------------------------
-- Notification idempotency for submission lifecycle events
-- ---------------------------------------------------------------------------
create unique index if not exists notifications_event_key_uidx
  on public.notifications (user_id, type, (metadata->>'event_key'))
  where metadata ? 'event_key';

create or replace function public.assign_notification_event_key()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_film_id uuid := nullif(new.metadata->>'film_id', '')::uuid;
  v_series_id uuid := nullif(new.metadata->>'series_id', '')::uuid;
  v_episode_id uuid := nullif(new.metadata->>'episode_id', '')::uuid;
  v_stamp text;
  v_entity text;
  v_key text;
begin
  if new.type not in ('submission_received', 'staff_new_submission') then
    return new;
  end if;

  if v_film_id is not null then
    select coalesce(extract(epoch from coalesce(f.submitted_at, f.updated_at))::bigint::text, '')
      into v_stamp
    from public.films f where f.id = v_film_id;
    v_entity := 'film:' || v_film_id::text;
  elsif v_episode_id is not null then
    select coalesce(extract(epoch from coalesce(e.submitted_at, e.updated_at))::bigint::text, '')
      into v_stamp
    from public.series_episodes e where e.id = v_episode_id;
    v_entity := 'episode:' || v_episode_id::text;
  elsif v_series_id is not null then
    select coalesce(extract(epoch from coalesce(s.submitted_at, s.updated_at))::bigint::text, '')
      into v_stamp
    from public.series s where s.id = v_series_id;
    v_entity := 'series:' || v_series_id::text;
  else
    return new;
  end if;

  if v_stamp is null or v_stamp = '' then
    return new;
  end if;

  v_key := new.type || ':' || v_entity || ':' || v_stamp;

  -- Serialize duplicate attempts for the same logical event. Returning NULL
  -- from a BEFORE INSERT trigger silently skips the duplicate without failing
  -- the surrounding transaction (submission itself remains committed).
  perform pg_advisory_xact_lock(hashtextextended(v_key, 0));
  if exists (
    select 1 from public.notifications n
    where n.user_id = new.user_id
      and n.type = new.type
      and n.metadata->>'event_key' = v_key
  ) then
    return null;
  end if;

  new.metadata := jsonb_set(coalesce(new.metadata, '{}'::jsonb), '{event_key}', to_jsonb(v_key), true);
  return new;
end;
$$;

revoke all on function public.assign_notification_event_key() from public;
drop trigger if exists notifications_assign_event_key on public.notifications;
create trigger notifications_assign_event_key
  before insert on public.notifications
  for each row execute function public.assign_notification_event_key();

-- ---------------------------------------------------------------------------
-- Email outbox priority + operational queue metadata
-- ---------------------------------------------------------------------------
alter table public.email_outbox
  add column if not exists priority integer not null default 50;

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conname = 'email_outbox_priority_check'
      and conrelid = 'public.email_outbox'::regclass
  ) then
    alter table public.email_outbox
      add constraint email_outbox_priority_check check (priority between 0 and 100);
  end if;
end;
$$;

create index if not exists email_outbox_sent_day_idx
  on public.email_outbox (sent_at desc)
  where status = 'sent';

create or replace function public.enqueue_notification_email()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_email text;
  v_enabled boolean;
  v_priority integer;
begin
  -- Routine administrative alerts are delivered in the staff dashboard only.
  -- They are intentionally excluded from transactional email to prevent
  -- quota exhaustion and duplicate admin notifications.
  if new.type not in (
    'submission_received', 'changes_requested', 'submission_approved', 'submission_rejected',
    'film_published', 'film_unpublished', 'revision_approved', 'revision_rejected',
    'report_updated', 'role_changed'
  ) then
    return new;
  end if;

  select u.email, coalesce(p.email_notifications_enabled, true)
    into v_email, v_enabled
  from auth.users u
  left join public.profiles p on p.id = u.id
  where u.id = new.user_id;

  if v_email is null or position('@' in v_email) < 2 then
    return new;
  end if;
  v_email := lower(trim(v_email));
  -- Never queue provider quota for reserved/automated-test inboxes (RFC 2606
  -- test domains, example domains and the disposable QA inbox domains).
  if split_part(v_email, '@', 2) like '%.test'
     or split_part(v_email, '@', 2) like '%.invalid'
     or split_part(v_email, '@', 2) like '%.example'
     or split_part(v_email, '@', 2) like '%.localhost'
     or split_part(v_email, '@', 2) in (
       'example.com', 'example.org', 'example.net', 'localhost',
       'guerrillamailblock.com', 'guerrillamail.com', 'sharklasers.com',
       'grr.la', 'mailinator.com', 'yopmail.com'
     ) then
    return new;
  end if;
  if not coalesce(v_enabled, true) then
    return new;
  end if;

  v_priority := case
    when new.type in ('submission_approved', 'submission_rejected', 'changes_requested', 'film_published', 'film_unpublished') then 20
    when new.type = 'role_changed' then 10
    else 40
  end;

  insert into public.email_outbox (
    user_id, notification_id, recipient_email, type, title, body, link_path, priority
  )
  values (
    new.user_id,
    new.id,
    left(lower(trim(v_email)), 254),
    new.type,
    left(new.title, 200),
    left(coalesce(new.body, ''), 2000),
    new.link_path,
    v_priority
  )
  on conflict (notification_id) do nothing;

  return new;
end;
$$;

revoke all on function public.enqueue_notification_email() from public;
drop trigger if exists notifications_enqueue_email on public.notifications;
create trigger notifications_enqueue_email
  after insert on public.notifications
  for each row execute function public.enqueue_notification_email();

create or replace function public.claim_email_outbox(p_limit integer default 20)
returns setof public.email_outbox
language plpgsql
security definer
set search_path = ''
as $$
begin
  if auth.role() is distinct from 'service_role' then
    raise exception 'service role required' using errcode = '42501';
  end if;
  if p_limit is null or p_limit < 1 or p_limit > 100 then
    raise exception 'limit must be between 1 and 100' using errcode = '22023';
  end if;

  -- Recover rows left in 'sending' by a crashed/interrupted worker.
  update public.email_outbox
  set status = 'queued',
      locked_at = null,
      next_attempt_at = now(),
      last_error = 'delivery lock expired; requeued'
  where status = 'sending'
    and locked_at < now() - interval '15 minutes'
    and attempts < max_attempts;

  update public.email_outbox
  set status = 'failed',
      locked_at = null,
      last_error = coalesce(last_error, 'delivery lock expired')
  where status = 'sending'
    and locked_at < now() - interval '15 minutes'
    and attempts >= max_attempts;

  return query
  with due as (
    select e.id
    from public.email_outbox e
    where e.status = 'queued'
      and e.next_attempt_at <= now()
    order by e.priority asc, e.created_at asc
    limit p_limit
    for update skip locked
  )
  update public.email_outbox e
  set status = 'sending',
      attempts = e.attempts + 1,
      locked_at = now(),
      updated_at = now()
  from due
  where e.id = due.id
  returning e.*;
end;
$$;

revoke all on function public.claim_email_outbox(integer) from public;
grant execute on function public.claim_email_outbox(integer) to service_role;

create or replace function public.defer_email_outbox(
  p_id uuid,
  p_reason text,
  p_delay_seconds integer default 900
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_row public.email_outbox%rowtype;
  v_reason text := left(coalesce(nullif(trim(p_reason), ''), 'provider rate limited'), 1000);
  v_delay integer := least(greatest(coalesce(p_delay_seconds, 900), 60), 86400);
begin
  if auth.role() is distinct from 'service_role' then
    raise exception 'service role required' using errcode = '42501';
  end if;

  select * into v_row
  from public.email_outbox
  where id = p_id and status = 'sending'
  for update;
  if not found then
    raise exception 'email is not currently being sent' using errcode = 'P0002';
  end if;

  update public.email_outbox
  set status = 'queued',
      locked_at = null,
      attempts = greatest(attempts - 1, 0),
      last_error = v_reason,
      next_attempt_at = now() + make_interval(secs => v_delay)
  where id = p_id;
end;
$$;

revoke all on function public.defer_email_outbox(uuid, text, integer) from public;
grant execute on function public.defer_email_outbox(uuid, text, integer) to service_role;

create or replace function public.get_email_outbox_stats()
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_day_start timestamptz := (date_trunc('day', now() at time zone 'UTC') at time zone 'UTC');
  v_result jsonb;
begin
  if auth.role() is distinct from 'service_role' then
    raise exception 'service role required' using errcode = '42501';
  end if;

  select jsonb_build_object(
    'sent_today', count(*) filter (where status = 'sent' and sent_at >= v_day_start),
    'sent_month', count(*) filter (where status = 'sent' and sent_at >= (date_trunc('month', now() at time zone 'UTC') at time zone 'UTC')),
    'queued', count(*) filter (where status = 'queued'),
    'sending', count(*) filter (where status = 'sending'),
    'stale_sending', count(*) filter (where status = 'sending' and locked_at < now() - interval '15 minutes'),
    'failed', count(*) filter (where status = 'failed')
  ) into v_result
  from public.email_outbox;

  return v_result;
end;
$$;

revoke all on function public.get_email_outbox_stats() from public;
grant execute on function public.get_email_outbox_stats() to service_role;

create or replace function public.get_email_delivery_health()
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_failed integer;
  v_backlog integer;
  v_stale integer;
begin
  select
    count(*) filter (where status = 'failed'),
    count(*) filter (where status = 'queued' and next_attempt_at < now() - interval '30 minutes'),
    count(*) filter (where status = 'sending' and locked_at < now() - interval '15 minutes')
  into v_failed, v_backlog, v_stale
  from public.email_outbox;

  if v_failed > 0 or v_stale > 0 then return 'degraded'; end if;
  if v_backlog > 20 then return 'backlogged'; end if;
  return 'ok';
end;
$$;

revoke all on function public.get_email_delivery_health() from public;
grant execute on function public.get_email_delivery_health() to service_role;

-- ---------------------------------------------------------------------------
-- Combined rate-limit + analytics ingest (one authenticated RPC round-trip)
-- ---------------------------------------------------------------------------
create or replace function public.record_platform_events_limited(
  p_events jsonb,
  p_rate_bucket text,
  p_rate_key_hash text,
  p_rate_limit integer default 60,
  p_rate_window_seconds integer default 300
)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_event jsonb;
  v_count integer := 0;
begin
  if p_events is null or jsonb_typeof(p_events) <> 'array'
     or jsonb_array_length(p_events) < 1 or jsonb_array_length(p_events) > 12 then
    raise exception 'events must contain between 1 and 12 items' using errcode = '22023';
  end if;

  if not public.check_rate_limit(
    p_rate_bucket,
    p_rate_key_hash,
    p_rate_limit,
    p_rate_window_seconds
  ) then
    return false;
  end if;

  for v_event in select value from jsonb_array_elements(p_events) loop
    if v_event is null or jsonb_typeof(v_event) <> 'object' then
      raise exception 'invalid analytics event' using errcode = '22023';
    end if;
    perform public.record_platform_event(
      v_event->>'event_type',
      nullif(v_event->>'film_id', '')::uuid,
      v_event->>'path',
      coalesce(v_event->'metadata', '{}'::jsonb)
    );
    v_count := v_count + 1;
  end loop;

  return v_count > 0;
end;
$$;

revoke all on function public.record_platform_events_limited(jsonb, text, text, integer, integer) from public;
grant execute on function public.record_platform_events_limited(jsonb, text, text, integer, integer) to anon, authenticated;

-- ---------------------------------------------------------------------------
-- Helpful indexes for routine admin and monitoring queries
-- ---------------------------------------------------------------------------
create index if not exists platform_events_created_idx
  on public.platform_events (created_at desc);
create index if not exists moderation_audit_logs_created_idx
  on public.moderation_audit_logs (created_at desc);
create index if not exists notifications_created_idx
  on public.notifications (created_at desc);
