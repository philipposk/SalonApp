\set ON_ERROR_STOP on
begin;
set local search_path = salon, public, extensions;
insert into site_staff (id, slug, name, title, bio, email, is_admin, listed, login_only, sees_money, desk, active, gallery) values
  ('t-desk', 't-desk', 'Salon', 'A', '', 't-desk@example.com', false, false, true, true, true, true, '{}'),
  ('t-own', 't-own', 'Own', 'Tech', 'old', 't-own@example.com', false, true, false, true, false, true, '{/old.jpg}'),
  ('t-hid', 't-hid', 'Hidden', 'Tech', '', null, false, false, false, true, false, true, '{}');
create function pg_temp.am(p text) returns void language sql as $$ select set_config('request.jwt.claims', jsonb_build_object('email', p, 'role', 'authenticated')::text, true) $$;
create function pg_temp.err(q text) returns text language plpgsql as $$ begin execute q; return 'ok'; exception when others then return sqlerrm; end $$;
create function pg_temp.save(k text, v jsonb, seen jsonb) returns text language sql as $$ select coalesce(r ->> 'error', 'ok') from salon.site_desk_profile_save('t-own', jsonb_build_object(k, v), jsonb_build_object(k, seen)) r $$;
grant execute on all functions in schema pg_temp to authenticated;
set local role authenticated;
do $$
declare p text := 'https://fmrnqepyyjucnfbrqawl.supabase.co/storage/v1/object/public/salon-media/00000000-0000-4000-8000-0000000000a1/00000000-0000-4000-8000-0000000000a2.jpg'; k text; r jsonb; n int;
begin
  perform pg_temp.am('t-desk@example.com');
  r := site_desk_profiles();
  assert (select count(*) from jsonb_array_elements(r) x where x ->> 'id' in ('t-own', 't-hid', 't-desk')) = 1 and r::text !~ 'email|is_admin|hours|t-own@', 'only public people, no private fields';
  assert pg_temp.save('bio', '"new"', '"old"') = 'ok' and pg_temp.save('bio', '"x"', '"old"') = 'changed', 'text, and no silent overwrite';
  assert pg_temp.save('photo_url', to_jsonb(p), 'null') = 'ok' and pg_temp.save('photo_url', '"/staff-avatars/portrait-2.svg"', to_jsonb(p)) = 'ok', 'portrait';
  assert pg_temp.save('photo_url', '"https://evil.example/x.jpg"', '"/staff-avatars/portrait-2.svg"') = 'bad_photo', 'foreign portrait';
  assert pg_temp.save('photo_url', 'null', '"/staff-avatars/portrait-2.svg"') = 'ok', 'portrait removed';
  assert pg_temp.save('gallery', jsonb_build_array(p, '/old.jpg'), '["/old.jpg"]') = 'ok', 'album keeps the old one';
  assert pg_temp.save('gallery', '["javascript:alert(1)"]', jsonb_build_array(p, '/old.jpg')) = 'bad_photo' and pg_temp.save('gallery', '[null]', jsonb_build_array(p, '/old.jpg')) = 'bad_photo', 'foreign album photo';
  assert pg_temp.save('gallery', 'null', jsonb_build_array(p, '/old.jpg')) = 'bad', 'album must be a list';
  assert pg_temp.save('instagram', '"https://www.instagram.com/own"', 'null') = 'ok' and pg_temp.save('instagram', '"javascript:alert(1)"', '"https://www.instagram.com/own"') = 'bad_link', 'instagram';
  assert pg_temp.save('social_links', '{"facebook":"https://www.facebook.com/own"}', '{}') = 'ok' and pg_temp.save('social_links', '{"facebook":"http://x"}', '{"facebook":"https://www.facebook.com/own"}') = 'bad_link', 'other links';
  assert pg_temp.save('title', '"  "', '"Tech"') = 'too_long', 'title stays';
  foreach k in array array['id', 'slug', 'name', 'email', 'is_admin', 'desk', 'sees_money', 'access', 'active', 'listed', 'login_only', 'hours', 'service_ids', 'sort'] loop
    assert pg_temp.save(k, '"x"', '"x"') = 'bad', 'refused: ' || k;
  end loop;
  assert site_desk_profile_save('t-hid', '{"bio":"x"}', '{"bio":""}') ->> 'error' = 'not_found' and site_desk_profile_save('t-desk', '{"bio":"x"}', '{"bio":""}') ->> 'error' = 'not_found', 'hidden people and logins';
  update site_staff set bio = 'direct' where id = 't-own'; get diagnostics n = row_count; assert n = 0, 'no direct change';
  perform pg_temp.am('t-own@example.com');
  assert pg_temp.err('select salon.site_desk_profiles()') = 'forbidden' and pg_temp.err($q$select salon.site_desk_profile_save('t-own','{}','{}')$q$) = 'forbidden', 'a technician login uses its own page';
  perform pg_temp.am('nobody@example.com');
  assert pg_temp.err('select salon.site_desk_profiles()') = 'forbidden', 'a client';
end $$;
reset role;
do $$ begin assert (select bio = 'new' and name = 'Own' and not is_admin and gallery[2] = '/old.jpg' and photo_url is null from salon.site_staff where id = 't-own'), 'saved'; end $$;
set local role anon;
do $$ begin assert pg_temp.err('select salon.site_desk_profiles()') ~ 'permission denied|does not exist', 'anon'; end $$;
rollback;
select 'PASS site_desk_profiles';
