-- Indie Society Phase 1 - public read views
-- security_invoker keeps RLS on the underlying tables in force.

create or replace view public.filmmaker_directory
with (security_invoker = true) as
select
  fp.user_id,
  p.username,
  p.display_name,
  p.avatar_path,
  fp.professional_name,
  fp.biography,
  fp.public_location,
  fp.website_url,
  fp.created_at,
  p.role
from public.filmmaker_profiles fp
join public.profiles p on p.id = fp.user_id
where p.role = 'filmmaker';

grant select on public.filmmaker_directory to anon, authenticated;

create or replace view public.published_film_credits
with (security_invoker = true) as
select
  c.id,
  c.film_id,
  c.person_name,
  c.credit_type,
  c.display_order,
  c.profile_id,
  f.slug,
  f.title,
  f.poster_public_path,
  f.release_year
from public.credits c
join public.films f on f.id = c.film_id
where f.moderation_status = 'approved'
  and f.publication_status = 'published';

grant select on public.published_film_credits to anon, authenticated;
