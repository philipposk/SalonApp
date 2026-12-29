\set ON_ERROR_STOP on
begin;
set local search_path = salon, public, extensions;
insert into auth.users (id, email, encrypted_password) values ('00000000-0000-4000-8000-0000000000d1', 't-desk@example.com', 'old'), ('00000000-0000-4000-8000-0000000000d2', 't-full@example.com', 'old');
insert into auth.sessions (id, user_id) select gen_random_uuid(), id from auth.users where email in ('t-desk@example.com', 't-full@example.com');
insert into site_staff (id, slug, name, email, is_admin, listed, login_only, sees_money, desk) values
  ('t-full', 't-full', 'Full', 't-full@example.com', true, false, true, true, false), ('t-less', 't-less', 'Less', 't-less@example.com', true, false, true, false, false),
  ('t-desk', 't-desk', 'Salon', 't-desk@example.com', false, false, true, true, true), ('t-own', 't-own', 'Own', 't-own@example.com', false, true, false, true, false),
  ('t-tech', 't-tech', 'Tech', null, false, true, false, true, false);
insert into site_wa_admins (phone, staff_id) values ('306900000077', 't-full');
alter table site_bookings disable trigger user;
insert into site_bookings (id, staff_id, service_ids, service_names, starts_at, ends_at, customer_name, customer_phone, status, price, discount) values
  ('00000000-0000-4000-8000-0000000000b1', 't-own', '{x}', 'x', now(), now() + interval '1 minute', 'Zed', '6912345678', 'confirmed', 50, 5),
  ('00000000-0000-4000-8000-0000000000b2', 't-tech', '{x}', 'x', now() + interval '3 days', now() + interval '3 days 1 hour', 'Zed', '6912345678', 'confirmed', 70, 0);
alter table site_bookings enable trigger user;
insert into site_orders (items, total, customer_name, customer_phone) values ('[]', 321, 'Zed', '6912345678');
create function pg_temp.am(p text) returns void language sql as $$ select set_config('request.jwt.claims', jsonb_build_object('email', p, 'role', 'authenticated')::text, true) $$;
create function pg_temp.err(q text) returns text language plpgsql as $$ begin execute q; return 'ok'; exception when others then return sqlerrm; end $$;
grant execute on function pg_temp.am(text), pg_temp.err(text) to authenticated;
set local role authenticated;
do $$
declare all_ids uuid[] := '{00000000-0000-4000-8000-0000000000b1,00000000-0000-4000-8000-0000000000b2}'; n int; f text; r jsonb; v_id text;
  money text[] := array['site_staff_members()', $q$site_staff_ledger('00000000-0000-4000-8000-0000000000b1', 'stamp')$q$, $q$site_staff_gift(5, 'a', 'b')$q$, 'site_report_week()', $q$site_reports_list('morning', now(), null)$q$, 'site_report_phones()', $q$site_report_phone_set('306900000077', '{}')$q$, $q$site_report_send_now('306900000077', 'morning')$q$, 'site_access_list()', $q$site_access_save(null, '{}')$q$, $q$site_access_password('t-desk', 'long enough 1', true)$q$, $q$site_access_phone('306900000077', 't-less')$q$, $q$site_wa_admin_remove('306900000077')$q$];
  admin text[] := array['site_wa_desk()', 'site_widget_connect()', 'site_wa_chat(''x'')', $q$site_admin_date_hours_get('t-own', current_date)$q$, 'site_wa_link_code(''6900000001'')', 'site_wa_tester_set(''306900000001'', true)', 'site_traffic(7)'];
begin
  -- the front desk: every booking, the day's prices, nothing else
  perform pg_temp.am('t-desk@example.com');
  assert (select count(*) from site_bookings where id = any (all_ids)) = 2, 'desk reads all';
  update site_bookings set status = 'done' where id = all_ids[1]; get diagnostics n = row_count; assert n = 1, 'desk marks done';
  assert (select array_agg(id) from site_booking_prices(all_ids)) = array[all_ids[1]], 'desk: only today''s price';
  assert (select count(*) from site_find_client_bookings('6912345678')) = 2 and site_admin_booking_edit_load(all_ids[2]) -> 'price' = 'null', 'desk finds and edits';
  assert (select count(*) from site_booking_followups(all_ids)) = 0 and (select count(*) from site_admin_waitlist_list()) = 0, 'desk: follow-ups and requests open';
  assert pg_temp.err($q$select salon.site_block_time('t-tech', now() + interval '5 days', now() + interval '5 days 1 hour')$q$) = 'ok', 'desk blocks time';
  foreach f in array money || admin loop
    assert pg_temp.err('select salon.' || f) ~ 'forbidden|not_admin' or (f = 'site_traffic(7)' and pg_temp.err('select salon.' || f) <> 'ok'), 'desk refused: ' || f || ' ' || pg_temp.err('select salon.' || f);
  end loop;
  assert (select count(*) from site_orders) + (select count(*) from site_ledger) + (select count(*) from site_members) + (select count(*) from site_mail) = 0 and (select count(*) from site_staff) = 1, 'desk: no other tables';
  update site_settings set data = data where id = 1; get diagnostics n = row_count; assert n = 0, 'desk: no settings';
  update site_services set price = 1; get diagnostics n = row_count; assert n = 0, 'desk: no prices';
  update site_staff set is_admin = true, desk = false, sees_money = true where id = 't-desk';
  assert (select desk and not is_admin from site_staff where id = 't-desk'), 'desk can''t promote itself';
  assert pg_temp.err('select price from salon.site_bookings') ~ 'permission denied' and pg_temp.err('select * from salon.site_bookings') ~ 'permission denied', 'amounts only through the function';

  -- admin without money
  perform pg_temp.am('t-less@example.com');
  assert site_is_admin() and not site_sees_money() and (select count(*) from site_bookings where id = any (all_ids)) = 2 and (select count(*) from site_booking_prices(all_ids)) = 0, 'less: bookings without prices';
  foreach f in array money loop assert pg_temp.err('select salon.' || f) ~ 'forbidden|not_admin', 'less refused: ' || f || ' ' || pg_temp.err('select salon.' || f); end loop;
  assert (select count(*) from site_orders) = 0, 'less: no order totals';
  assert pg_temp.err($q$select salon.site_wa_link_code('6900000001', 't-full')$q$) = 'not_admin' and pg_temp.err($q$select salon.site_wa_link_code('6900000001')$q$) = 'ok', 'less: own phone only';
  update site_staff set sees_money = true, email = 'x@example.com' where id = 't-less';
  update site_staff set access = false, active = false, email = null where id = 't-full';
  assert (select not sees_money and email = 't-less@example.com' from site_staff where id = 't-less') and (select access and active and email is not null from site_staff where id = 't-full'), 'less can''t change levels';
  assert pg_temp.err($q$insert into salon.site_staff (id, slug, name, email, is_admin) values ('t-x', 't-x', 'x', 'x@example.com', true)$q$) ~ 'row-level security', 'less can''t add an admin';
  assert pg_temp.err($q$insert into salon.site_staff (id, slug, name) values ('t-x', 't-x', 'x')$q$) = 'ok', 'less can add a technician';

  -- technician: own bookings and their prices
  perform pg_temp.am('t-own@example.com');
  assert (select count(*) from site_bookings) = 1 and (select price from site_booking_prices(all_ids)) = 50 and (select count(*) from site_booking_prices(all_ids)) = 1, 'own';
  assert pg_temp.err('select salon.site_access_list()') = 'forbidden' and pg_temp.err('select salon.site_find_client_bookings(''6912345678'')') = 'forbidden', 'own refused';

  -- full admin
  perform pg_temp.am('t-full@example.com');
  assert (select count(*) from site_booking_prices(all_ids)) = 2 and site_admin_booking_edit_load(all_ids[2]) ->> 'price' = '70.00', 'full sees prices';
  r := site_access_list();
  assert r -> 'people' -> 0 ->> 'id' = 't-full' and (r -> 'people' -> 0 ->> 'me')::boolean and r -> 'people' -> 0 -> 'phones' ->> 0 = '306900000077' and r -> 'team' @> '[{"id":"t-tech"}]' and not r::text ~ 'old', 'list';
  assert site_access_save('t-full', '{"level":"team"}') ->> 'error' = 'yourself' and site_access_save('t-full', '{"on":false}') ->> 'error' = 'yourself' and site_access_save('t-full', '{"email":""}') ->> 'error' = 'yourself', 'not yourself';
  assert site_access_save(null, '{"name":"New","email":"T-LESS@example.com","level":"full"}') ->> 'error' = 'email_taken' and site_access_save(null, '{"name":"New","email":"nope","level":"full"}') ->> 'error' = 'bad_email'
    and site_access_save(null, '{"name":" ","email":"n@example.com","level":"full"}') ->> 'error' = 'bad_name' and site_access_save(null, '{"name":"N","email":"n@example.com","level":"own"}') ->> 'error' = 'own_needs_page', 'checks';
  r := site_access_save(null, '{"name":"New","email":" New@Example.com ","level":"no_money"}');
  assert r -> 'people' @> '[{"name":"New","email":"new@example.com","level":"no_money","on":true,"technician":false}]' and site_can_sign_in('new@example.com'), 'added';
  r := site_access_save('t-tech', '{"email":"tech@example.com","level":"own"}');
  assert r -> 'people' @> '[{"id":"t-tech","level":"own","technician":true}]' and not r -> 'team' @> '[{"id":"t-tech"}]', 'a technician gets a login';
  r := site_access_save('t-less', '{"on":false}');
  assert r -> 'people' @> '[{"id":"t-less","on":false,"level":"no_money"}]' and not site_can_sign_in('t-less@example.com'), 'off';
  assert site_access_phone('306900000077', 't-less') ->> 'error' = 'not_admin' and site_access_phone('306900000077', 't-desk') ->> 'error' = 'not_admin', 'phones go to admins';
  assert site_access_password('t-desk', 'short', false) ->> 'error' = 'bad_password' and site_access_password('t-full', 'long enough 1', false) ->> 'error' = 'no_account', 'only the shared login, and not too short';
  assert site_access_password('t-desk', 'long enough 1', true) = '{"ok":true,"signed_out":1}', 'password';
  assert pg_temp.err($q$update salon.site_staff set access = false where id = 't-less'$q$) = 'ok', 'full may';
end $$;
reset role;
do $$ begin
  assert (select encrypted_password = extensions.crypt('long enough 1', encrypted_password) from auth.users where email = 't-desk@example.com') and (select encrypted_password from auth.users where email = 't-full@example.com') = 'old', 'the new password is in, others untouched';
  assert (select count(*) from auth.sessions) = 1, 'only the salon''s devices signed out';
  perform pg_temp.am('t-less@example.com');
  assert not salon.site_is_staff() and not salon.site_is_admin(), 'off means out at once';
  update salon.site_staff set access = false where id = 't-full';
  assert (salon_private.site_wa_staff('306900000077')).id is null, 'and off on WhatsApp';
end $$;
-- the tablet itself can't change that login
set local session authorization supabase_auth_admin;
do $$ begin
  begin update auth.users set encrypted_password = 'x' where email = 't-desk@example.com'; raise exception 'must fail'; exception when others then assert sqlerrm = 'managed_by_the_salon', sqlerrm; end;
  update auth.users set encrypted_password = 'x' where email = 't-full@example.com';
  update auth.users set last_sign_in_at = now() where email = 't-desk@example.com';
end $$;
reset session authorization;
\echo PASS site_access
rollback;
