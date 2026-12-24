-- Allow series owners to read feedback decisions for their own series/episodes
-- while keeping moderation reviews private to the owning creator and staff.
drop policy if exists series_moderation_reviews_select_staff on public.series_moderation_reviews;
create policy series_moderation_reviews_select_owner_or_staff on public.series_moderation_reviews
  for select to authenticated
  using (
    public.is_moderator()
    or exists (
      select 1 from public.series s
      where s.id = series_moderation_reviews.series_id
        and s.owner_id = auth.uid()
    )
  );
