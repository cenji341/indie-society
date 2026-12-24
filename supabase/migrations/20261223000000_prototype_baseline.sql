-- Indie Society prototype baseline (reconstructed)
--
-- The original prototype tables were created outside the migration history
-- before Phase 1. This idempotent baseline documents and recreates that
-- pre-migration shape so a fresh isolated Supabase project (development/staging)
-- can apply the full migration chain from zero. On the existing production
-- project every table already exists, so `create table if not exists` is a
-- no-op if this baseline is ever applied there by a future approved release.

create table if not exists public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  username text not null unique,
  full_name text,
  avatar_url text,
  bio text,
  website_url text,
  is_admin boolean not null default false,
  created_at timestamptz not null default now()
);

create table if not exists public.films (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  synopsis text,
  release_year integer,
  runtime_minutes integer,
  submitted_by uuid references public.profiles (id) on delete cascade,
  video_url text,
  poster_url text,
  status text not null default 'pending',
  genre text,
  no_ai_confirmed boolean not null default false,
  created_at timestamptz default now()
);

create table if not exists public.credits (
  id uuid primary key default gen_random_uuid(),
  film_id uuid not null references public.films (id) on delete cascade,
  person_name text not null,
  role text not null default 'other',
  profile_id uuid references public.profiles (id) on delete set null,
  created_at timestamptz default now()
);

create table if not exists public.ratings (
  id uuid primary key default gen_random_uuid(),
  film_id uuid not null references public.films (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  score integer not null check (score between 0 and 5),
  created_at timestamptz default now(),
  unique (film_id, user_id)
);

create table if not exists public.reports (
  id uuid primary key default gen_random_uuid(),
  film_id uuid not null references public.films (id) on delete cascade,
  reported_by uuid not null references public.profiles (id) on delete cascade,
  reason text not null default 'other',
  details text,
  status text not null default 'open',
  created_at timestamptz default now()
);
