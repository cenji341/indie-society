-- Security fix: creator-readable moderation feedback must never expose staff
-- private_notes. Series moderation reviews are staff-only at the table level;
-- creators read feedback through a restricted view containing only the fields
-- intended for filmmaker feedback.
drop policy if exists series_moderation_reviews_select_owner_or_staff on public.series_moderation_reviews;
drop policy if exists series_moderation_reviews_select_staff on public.series_moderation_reviews;
create policy series_moderation_reviews_select_staff on public.series_moderation_reviews
  for select to authenticated using (public.is_moderator());

drop view if exists public.my_series_feedback;
create view public.my_series_feedback
with (security_barrier = true) as
select
  r.id,
  r.series_id,
  r.episode_id,
  r.decision,
  r.filmmaker_feedback,
  r.violation_category,
  r.created_at
from public.series_moderation_reviews r
join public.series s on s.id = r.series_id
where s.owner_id = auth.uid();

revoke all on public.my_series_feedback from public, anon;
grant select on public.my_series_feedback to authenticated;
