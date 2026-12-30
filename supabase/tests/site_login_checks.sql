\set ON_ERROR_STOP on
begin;
set local search_path = salon, public, extensions;
-- The stub's auth.uid() is always empty; here it reads the account from the sign-in, as the real one does.
create or replace function auth.uid() returns uuid language sql stable as $$ select nullif(auth.jwt() ->> 'sub', '')::uuid $$;
insert into auth.users (id, email, email_confirmed_at, banned_until, deleted_at, is_anonymous) values
  ('00000000-0000-4000-8000-0000000000e1', 'L-Full@example.com', now(), null, null, false),
  ('00000000-0000-4000-8000-0000000000e2', 'l-new@example.com', null, null, null, false),          -- registered, email never confirmed
  ('00000000-0000-4000-8000-0000000000e3', 'l-ban@example.com', now(), now() + interval '1 day', null, false),
  ('00000000-0000-4000-8000-0000000000e4', 'l-gone@example.com', now(), null, now(), false),
  ('00000000-0000-4000-8000-0000000000e5', 'other@example.com', now(), null, null, false),          -- another app's user
  ('00000000-0000-4000-8000-0000000000e6', 'l-was@example.com', now(), now() - interval '1 day', null, false); -- a block that ended
insert into site_staff (id, slug, name, email, is_admin, listed, login_only, sees_money) values
  ('l-full', 'l-full', 'Full', 'l-full@example.com', true, false, true, true), ('l-new', 'l-new', 'New', 'l-new@example.com', true, false, true, true),
  ('l-ban', 'l-ban', 'Ban', 'l-ban@example.com', true, false, true, true), ('l-gone', 'l-gone', 'Gone', 'l-gone@example.com', true, false, true, true),
  ('l-was', 'l-was', 'Was', 'l-was@example.com', true, false, true, true);
create function pg_temp.am(p_email text, p_sub text) returns text language sql as $$
  select set_config('request.jwt.claims', jsonb_strip_nulls(jsonb_build_object('email', p_email, 'role', 'authenticated', 'sub', p_sub))::text, true);
  select coalesce((salon.site_me()).id, '-') || ':' || salon.site_is_admin()::text || ':' || salon.site_is_staff()::text $$;
do $$
begin
  assert pg_temp.am('l-full@example.com', '00000000-0000-4000-8000-0000000000e1') = 'l-full:true:true', 'a confirmed account is the person, whatever the letter case';
  assert pg_temp.am('l-new@example.com', '00000000-0000-4000-8000-0000000000e2') = '-:false:false', 'an unconfirmed email is nobody';
  assert pg_temp.am('l-ban@example.com', '00000000-0000-4000-8000-0000000000e3') = '-:false:false', 'a blocked account is nobody';
  assert pg_temp.am('l-gone@example.com', '00000000-0000-4000-8000-0000000000e4') = '-:false:false', 'a deleted account is nobody';
  assert pg_temp.am('l-was@example.com', '00000000-0000-4000-8000-0000000000e6') = 'l-was:true:true', 'a block that ended no longer counts';
  -- a sign-in that names an admin's email but belongs to another account, or to none
  assert pg_temp.am('l-full@example.com', '00000000-0000-4000-8000-0000000000e5') = '-:false:false', 'another account with an admin email in its sign-in is nobody';
  assert pg_temp.am('l-full@example.com', '00000000-0000-4000-8000-0000000000ff') = '-:false:false', 'an account that does not exist is nobody';
  assert pg_temp.am('other@example.com', '00000000-0000-4000-8000-0000000000e5') = '-:false:false', 'a user of another app is nobody';
  -- the account's email changed after the sign-in was issued
  update auth.users set email = 'moved@example.com' where id = '00000000-0000-4000-8000-0000000000e1';
  assert pg_temp.am('l-full@example.com', '00000000-0000-4000-8000-0000000000e1') = '-:false:false', 'an old sign-in after an email change is nobody';
  update auth.users set email = 'l-full@example.com' where id = '00000000-0000-4000-8000-0000000000e1';
  update site_staff set access = false where id = 'l-full';
  assert pg_temp.am('l-full@example.com', '00000000-0000-4000-8000-0000000000e1') = '-:false:false', 'switched off is nobody';
  assert (select file_size_limit = 52428800 and 'image/jpeg' = any (allowed_mime_types) and not 'text/html' = any (allowed_mime_types) from storage.buckets where id = 'salon-media'), 'uploads are limited';
end $$;
rollback;
