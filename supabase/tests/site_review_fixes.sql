-- Run on a scratch database with all migrations and the auth/net/vault/cron stubs. Stops at the first failure.
\set ON_ERROR_STOP 1
set search_path = salon, public, extensions;
update site_settings set data = data || '{"fully_booked": false, "booking_window_days": 60, "hours": [null,{"open":"09:00","close":"21:00"},{"open":"09:00","close":"21:00"},{"open":"09:00","close":"21:00"},{"open":"09:00","close":"21:00"},{"open":"09:00","close":"21:00"},{"open":"09:00","close":"17:00"}]}';
update site_staff set hours = (select data -> 'hours' from site_settings where id = 1);
update site_services set duration = 30 where id = 'gel-nails';
create temp table t as select ((date_trunc('week', now() at time zone 'Europe/Athens') + interval '7 days') at time zone 'Europe/Athens') as monday;
grant select on t to anon, authenticated;
create function pg_temp.fails(q text, want text) returns void language plpgsql as $$
begin
  begin execute q; exception when others then
    if sqlerrm not like '%' || want || '%' then raise exception 'wanted %, got %', want, sqlerrm; end if; return;
  end;
  raise exception 'should have failed (%): %', want, q;
end $$;

set role anon; set request.jwt.claims = '{"role":"anon"}';
-- a phone with HTML is stored and mailed as digits only
select * from site_book('{gel-nails}', null, (select monday from t) + interval '10 hours', 'Anna', '694-7654-321"></a><h1>x</h1>', '', '');
-- ordinary booking still works, right up to closing time
select * from site_book('{gel-nails}', null, (select monday from t) + interval '20 hours 30 minutes', 'Anna', '6947654322', '', '');
-- the same request sent twice is one booking
select * from site_book('{gel-nails}', null, (select monday from t) + interval '20 hours 30 minutes', 'Anna', '6947654322', '', '');
select pg_temp.fails($q$select * from site_book('{gel-nails}', null, (select monday from t) + interval '20 hours 45 minutes', 'B', '6947654323', '', '')$q$, 'outside_hours');
select pg_temp.fails($q$select * from site_book((select array_agg(id) from site_services), null, (select monday from t) + interval '14 hours', 'B', '6947654323', '', '')$q$, 'outside_hours');
select pg_temp.fails($q$select * from site_book('{gel-nails,nope}', null, (select monday from t) + interval '12 hours', 'B', '6947654323', '', '')$q$, 'no_services');
select pg_temp.fails($q$select site_balance(gen_random_uuid(), 'credit')$q$, 'permission denied');
select pg_temp.fails($q$select site_reward_check(gen_random_uuid())$q$, 'permission denied');
reset role; reset request.jwt.claims;
do $$ begin
  assert (select customer_phone from site_bookings where customer_phone like '694-7654-321%') !~ '[<>"/a-z]', 'phone cleaned';
  assert (select count(*) from site_bookings where customer_phone = '6947654322') = 1, 'repeat is one booking';
  assert not exists (select 1 from site_mail where html like '%<h1>x%' or html like '%tel:%"></a><h1%'), 'mail clean';
end $$;

-- moving: future yes, past no
select * from site_reschedule((select id from site_bookings where customer_phone = '6947654322'), (select manage_token from site_bookings where customer_phone = '6947654322'), null, (select monday from t) + interval '15 hours');
insert into site_bookings (staff_id, service_ids, service_names, starts_at, ends_at, customer_name, customer_phone, manage_token) values ('emily', '{gel-nails}', 'x', now() - interval '3 days', now() - interval '71 hours', 'Old', '6947654329', 'tok');
select pg_temp.fails($q$select * from site_reschedule((select id from site_bookings where manage_token = 'tok'), 'tok', null, (select monday from t) + interval '16 hours')$q$, 'not_found');

-- a technician: may finish her own booking, may not touch price or club member
insert into site_staff (id, slug, name, title, email, is_admin) values ('own', 'own', 'Own', 'x', 'own@x.gr', true), ('tec', 'tec', 'Tec', 'x', 'tec@x.gr', false);
insert into site_bookings (staff_id, service_ids, service_names, starts_at, ends_at, customer_name, customer_phone) values ('tec', '{gel-nails}', 'x', now() + interval '1 day', now() + interval '25 hours', 'C', '6947654328');
set role authenticated; set request.jwt.claims = '{"role":"authenticated","email":"tec@x.gr"}';
do $$ declare n int; begin
  update site_bookings set flags = '{}' where staff_id = 'tec'; get diagnostics n = row_count; assert n = 1, 'flags';
  update site_bookings set status = 'done' where staff_id = 'tec'; get diagnostics n = row_count; assert n = 1, 'done';
end $$;
select pg_temp.fails($q$update site_bookings set price = 100 where staff_id = 'tec'$q$, 'permission denied');
select pg_temp.fails($q$update site_bookings set member_id = gen_random_uuid() where staff_id = 'tec'$q$, 'permission denied');
-- the only admin with a login cannot remove herself; with a second admin she can
set request.jwt.claims = '{"role":"authenticated","email":"own@x.gr"}';
reset role; update site_staff set is_admin = false where id <> 'own'; set role authenticated;
select pg_temp.fails($q$update site_staff set is_admin = false where id = 'own'$q$, 'last_admin');
select pg_temp.fails($q$update site_staff set email = null where id = 'own'$q$, 'last_admin');
select pg_temp.fails($q$update site_staff set email = '' where id = 'tec'$q$, 'site_staff_email_filled');
select pg_temp.fails($q$update site_staff set hours = jsonb_set(hours, '{1}', '{"open":"","close":"20:00"}') where id = 'tec'$q$, 'site_staff_hours_valid');
update site_staff set is_admin = true where id = 'tec'; update site_staff set is_admin = false where id = 'own';
reset role;
-- a login without an email is nobody
set request.jwt.claims = '{"role":"authenticated","email":""}';
do $$ begin assert not site_is_admin() and not site_is_staff() and (site_me()).id is null, 'empty email'; end $$;
reset request.jwt.claims;

-- mail: a 429 is tried again, a 422 is not, and it stops after 4 attempts
delete from site_mail; delete from net._http_response;
insert into vault.decrypted_secrets (name, decrypted_secret) values ('resend_api_key', 'k');
insert into site_mail (kind, to_email, subject, html) values ('salon_new', 'a@x.gr', 'retry', ''), ('salon_new', 'b@x.gr', 'bad', '');
select salon_private.site_mail_flush();
insert into net._http_response (id, status_code) select request_id, case subject when 'retry' then 429 else 422 end from site_mail;
do $$ begin
  for i in 1..6 loop
    perform salon_private.site_mail_flush();
    update site_mail set send_after = now() where sent_at is null;
    perform salon_private.site_mail_flush();
    insert into net._http_response (id, status_code) select request_id, 429 from site_mail m where subject = 'retry' and not exists (select 1 from net._http_response r where r.id = m.request_id);
  end loop;
  assert (select attempts from site_mail where subject = 'retry') = 4, 'retry capped';
  assert (select attempts from site_mail where subject = 'bad') = 1, 'no retry on a refused address';
end $$;

-- retention
insert into site_bookings (staff_id, service_ids, service_names, starts_at, ends_at, customer_name, customer_phone) values ('emily', '{}', 'x', now() - interval '4 years', now() - interval '4 years' + interval '1 hour', 'Old', '6947654321');
select salon_private.site_retention();
do $$ begin assert not exists (select 1 from site_bookings where ends_at < now() - interval '3 years' and (customer_name <> '-' or member_id is not null)), 'retention'; end $$;
select 'all review checks passed' as result;
