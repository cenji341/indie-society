-- Lightweight database-backed rate limiting for public/serverless API routes.
-- Only salted SHA-256 submitter hashes are stored (never raw IP addresses or
-- user ids); no client table access is granted. Fixed-window counters are
-- atomic and shared across all serverless instances.

create table if not exists public.api_rate_limits (
  bucket text not null check (char_length(bucket) between 1 and 40 and bucket ~ '^[a-z0-9_]+$'),
  key_hash text not null check (key_hash ~ '^[0-9a-f]{64}$'),
  window_start timestamptz not null,
  count integer not null default 0 check (count >= 0),
  primary key (bucket, key_hash, window_start)
);

create index if not exists api_rate_limits_window_idx
  on public.api_rate_limits (window_start);

alter table public.api_rate_limits enable row level security;
revoke all on public.api_rate_limits from public, anon, authenticated;

create or replace function public.check_rate_limit(
  p_bucket text,
  p_key_hash text,
  p_limit integer,
  p_window_seconds integer
)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_window_start timestamptz;
  v_count integer;
begin
  if p_bucket is null or char_length(p_bucket) not between 1 and 40 or p_bucket !~ '^[a-z0-9_]+$' then
    raise exception 'invalid rate limit bucket' using errcode = '22023';
  end if;
  if p_key_hash is null or p_key_hash !~ '^[0-9a-f]{64}$' then
    raise exception 'invalid rate limit key' using errcode = '22023';
  end if;
  if p_limit is null or p_limit < 1 or p_limit > 1000 then
    raise exception 'invalid rate limit' using errcode = '22023';
  end if;
  if p_window_seconds is null or p_window_seconds < 1 or p_window_seconds > 86400 then
    raise exception 'invalid rate limit window' using errcode = '22023';
  end if;

  v_window_start := to_timestamp(floor(extract(epoch from now()) / p_window_seconds) * p_window_seconds);

  insert into public.api_rate_limits (bucket, key_hash, window_start, count)
  values (p_bucket, p_key_hash, v_window_start, 1)
  on conflict (bucket, key_hash, window_start)
  do update set count = public.api_rate_limits.count + 1
  returning count into v_count;

  -- Opportunistic cleanup of expired windows (keeps the table small).
  if (random() < 0.02) then
    delete from public.api_rate_limits
    where window_start < now() - interval '2 days';
  end if;

  return v_count <= p_limit;
end;
$$;

revoke all on function public.check_rate_limit(text, text, integer, integer) from public;
grant execute on function public.check_rate_limit(text, text, integer, integer) to anon, authenticated;
