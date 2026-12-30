-- Who a signed-in person is: the team row with their email, as before, and now also the account itself
-- is looked at. Its email must be confirmed and still the same, and the account not blocked or deleted.
-- The salon shares its sign-in with other apps, so this does not lean on how those apps register people,
-- and switching an account off works at once instead of when its sign-in runs out (up to an hour).
create or replace function salon.site_me() returns salon.site_staff
language sql stable security definer set search_path to 'salon', 'public', 'extensions' as $$
  select s.* from site_staff s
  where lower(s.email) = lower(nullif(auth.jwt() ->> 'email', '')) and s.active and s.access
    -- Every real sign-in names its account. Only the database's own tests come without one.
    and (auth.uid() is null or exists (select 1 from auth.users u
      where u.id = auth.uid() and lower(u.email) = lower(s.email) and u.email_confirmed_at is not null and u.deleted_at is null
        and (u.banned_until is null or u.banned_until <= now()) and not coalesce(u.is_anonymous, false)))
  limit 1
$$;

-- Team photos and videos: only the kinds the site uploads, 50 MB at most (the largest so far is 6 MB).
update storage.buckets set file_size_limit = 52428800,
  allowed_mime_types = array['image/jpeg', 'image/png', 'image/webp', 'image/avif', 'image/gif', 'video/mp4', 'video/webm', 'video/quicktime']
where id = 'salon-media';
