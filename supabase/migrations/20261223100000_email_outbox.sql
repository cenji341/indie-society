-- Indie Society Phase 1.5 - transactional email outbox, delivery admin support
-- and per-profile email notification preference.
--
-- Design:
--   notifications (existing source of truth) --AFTER INSERT trigger-->
--   email_outbox (queued snapshot; idempotent per notification)
--   Worker (service_role only RPCs) claims due rows, sends via Resend adapter,
--   marks sent or retries with bounded exponential backoff. Failures never
--   break submission/moderation transactions because enqueueing is a trigger
--   insert. No client/authenticated user can insert, update or delete outbox
--   rows; administrators may read them (RLS) and requeue failed rows via RPC.
--   No private moderation notes are copied: only notification title/body/link.

-- ---------------------------------------------------------------------------
-- Profile email notification preference
-- ---------------------------------------------------------------------------
alter table public.profiles
  add column if not exists email_notifications_enabled boolean not null default true;

grant update (email_notifications_enabled) on public.profiles to authenticated;

-- ---------------------------------------------------------------------------
-- Email outbox table
-- ---------------------------------------------------------------------------
create table if not exists public.email_outbox (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references public.profiles (id) on delete cascade,
  notification_id uuid references public.notifications (id) on delete set null,
  recipient_email text not null check (
    char_length(recipient_email) between 3 and 254 and position('@' in recipient_email) > 1
  ),
  type text not null check (
    type in (
      'submission_received', 'changes_requested', 'submission_approved', 'submission_rejected',
      'film_published', 'film_unpublished', 'revision_approved', 'revision_rejected',
      'report_updated', 'role_changed'
    )
  ),
  title text not null check (char_length(title) between 1 and 200),
  body text not null default '' check (char_length(body) <= 2000),
  link_path text check (link_path is null or link_path ~ '^/'),
  status text not null default 'queued' check (status in ('queued', 'sending', 'sent', 'failed')),
  attempts integer not null default 0 check (attempts between 0 and 20),
  max_attempts integer not null default 4 check (max_attempts between 1 and 10),
  next_attempt_at timestamptz not null default now(),
  locked_at timestamptz,
  last_error text check (last_error is null or char_length(last_error) <= 1000),
  provider_message_id text check (provider_message_id is null or char_length(provider_message_id) <= 200),
  sent_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint email_outbox_one_per_notification unique (notification_id)
);

create index if not exists email_outbox_due_idx
  on public.email_outbox (status, next_attempt_at)
  where status = 'queued';
create index if not exists email_outbox_user_idx on public.email_outbox (user_id, created_at desc);
create index if not exists email_outbox_status_idx on public.email_outbox (status, created_at desc);

alter table public.email_outbox enable row level security;

revoke all on public.email_outbox from public, anon, authenticated;
grant select on public.email_outbox to authenticated;
grant all on public.email_outbox to service_role;

drop policy if exists email_outbox_select_admin on public.email_outbox;
create policy email_outbox_select_admin on public.email_outbox
  for select to authenticated
  using (public.is_admin());

drop trigger if exists email_outbox_set_updated_at on public.email_outbox;
create trigger email_outbox_set_updated_at
  before update on public.email_outbox
  for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------------
-- Enqueue email when an in-app notification is created
-- ---------------------------------------------------------------------------
create or replace function public.enqueue_notification_email()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_email text;
  v_enabled boolean;
begin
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
  if not coalesce(v_enabled, true) then
    return new;
  end if;

  insert into public.email_outbox (
    user_id, notification_id, recipient_email, type, title, body, link_path
  )
  values (
    new.user_id,
    new.id,
    left(lower(trim(v_email)), 254),
    new.type,
    left(new.title, 200),
    left(coalesce(new.body, ''), 2000),
    new.link_path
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

-- ---------------------------------------------------------------------------
-- Worker RPCs (service_role only)
-- ---------------------------------------------------------------------------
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
    order by e.created_at asc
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

create or replace function public.mark_email_outbox_sent(
  p_id uuid,
  p_provider_message_id text default null
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if auth.role() is distinct from 'service_role' then
    raise exception 'service role required' using errcode = '42501';
  end if;

  update public.email_outbox
  set status = 'sent',
      sent_at = now(),
      locked_at = null,
      last_error = null,
      provider_message_id = left(nullif(trim(coalesce(p_provider_message_id, '')), ''), 200)
  where id = p_id
    and status = 'sending';

  if not found then
    raise exception 'email is not currently being sent' using errcode = 'P0002';
  end if;
end;
$$;

create or replace function public.mark_email_outbox_failed(
  p_id uuid,
  p_error text,
  p_retryable boolean default true,
  p_retry_delay_seconds integer default 60
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_row public.email_outbox%rowtype;
  v_error text := left(coalesce(nullif(trim(p_error), ''), 'delivery failed'), 1000);
  v_delay integer := least(greatest(coalesce(p_retry_delay_seconds, 60), 30), 86400);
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

  if coalesce(p_retryable, true) and v_row.attempts < v_row.max_attempts then
    update public.email_outbox
    set status = 'queued',
        locked_at = null,
        last_error = v_error,
        next_attempt_at = now() + make_interval(secs => v_delay)
    where id = p_id;
  else
    update public.email_outbox
    set status = 'failed',
        locked_at = null,
        last_error = v_error
    where id = p_id;
  end if;
end;
$$;

revoke all on function public.claim_email_outbox(integer) from public;
revoke all on function public.mark_email_outbox_sent(uuid, text) from public;
revoke all on function public.mark_email_outbox_failed(uuid, text, boolean, integer) from public;
grant execute on function public.claim_email_outbox(integer) to service_role;
grant execute on function public.mark_email_outbox_sent(uuid, text) to service_role;
grant execute on function public.mark_email_outbox_failed(uuid, text, boolean, integer) to service_role;

-- ---------------------------------------------------------------------------
-- Administrator rerun of a failed delivery (audited)
-- ---------------------------------------------------------------------------
create or replace function public.admin_requeue_email(p_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_type text;
begin
  if not public.is_admin() then
    raise exception 'administrator access required' using errcode = '42501';
  end if;

  update public.email_outbox
  set status = 'queued',
      attempts = 0,
      next_attempt_at = now(),
      locked_at = null,
      last_error = null,
      sent_at = null,
      provider_message_id = null
  where id = p_id
    and status = 'failed'
  returning type into v_type;

  if v_type is null then
    raise exception 'only failed emails can be requeued' using errcode = 'P0002';
  end if;

  insert into public.moderation_audit_logs (film_id, actor_id, action, metadata)
  values (
    null,
    auth.uid(),
    'email_requeued',
    jsonb_build_object('outbox_id', p_id, 'email_type', v_type)
  );
end;
$$;

revoke all on function public.admin_requeue_email(uuid) from public;
grant execute on function public.admin_requeue_email(uuid) to authenticated;
