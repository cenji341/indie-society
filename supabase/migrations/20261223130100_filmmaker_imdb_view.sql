-- Expose the optional IMDb profile link on the public filmmaker directory view.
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
  p.role,
  fp.imdb_url
from public.filmmaker_profiles fp
join public.profiles p on p.id = fp.user_id
where p.role = 'filmmaker';

grant select on public.filmmaker_directory to anon, authenticated;
