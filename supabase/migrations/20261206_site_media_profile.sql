-- 1) Photo uploads: `site_me() is not null` on a whole row is only true when
--    EVERY column is filled, so staff with an empty field (e.g. no photo yet)
--    could never upload. Check the id instead.
alter policy "salon media write own" on storage.objects
  with check (bucket_id = 'salon-media' and (storage.foldername(name))[1] = auth.uid()::text and (salon.site_me()).id is not null);

-- 2) Public profile by link: active staff who are hidden from the team list
--    (e.g. the owner) still get a page at /team/<slug>.
create or replace function salon.site_staff_profile(p_slug text)
returns setof salon.site_staff_public
language sql stable security definer set search_path = salon, public, extensions as $$
  select id, slug, name, title, bio, specialties, service_ids, photo_url, gallery, instagram, hours, sort
  from site_staff where active and slug = p_slug limit 1
$$;
grant execute on function salon.site_staff_profile(text) to anon, authenticated;
