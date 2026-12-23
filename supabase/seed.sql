-- Indie Society - safe reference seed (production safe)
-- Contains only reference taxonomy and empty editorial settings.
-- Fictional demo films live exclusively in supabase/seed.dev.sql and must never
-- be applied to the production/hosted project.

insert into public.genres (name, slug, display_order) values
  ('Drama', 'drama', 1),
  ('Comedy', 'comedy', 2),
  ('Horror', 'horror', 3),
  ('Thriller', 'thriller', 4),
  ('Documentary', 'documentary', 5),
  ('Animation', 'animation', 6),
  ('Experimental', 'experimental', 7),
  ('Science Fiction', 'science-fiction', 8),
  ('Romance', 'romance', 9),
  ('Action', 'action', 10)
on conflict (slug) do update
  set name = excluded.name,
      display_order = excluded.display_order;

insert into public.site_settings (key, value) values
  ('featured_filmmaker', '{}'::jsonb)
on conflict (key) do nothing;
