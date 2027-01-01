-- Each booking remembers if the client picked a technician or "whoever is available".
\set ON_ERROR_STOP 1
set search_path = salon, public, extensions;
update site_settings set data = data || '{"fully_booked": false, "booking_window_days": 60, "hours": [null,{"open":"09:00","close":"21:00"},{"open":"09:00","close":"21:00"},{"open":"09:00","close":"21:00"},{"open":"09:00","close":"21:00"},{"open":"09:00","close":"21:00"},{"open":"09:00","close":"17:00"}]}';
update site_staff set hours = (select data -> 'hours' from site_settings where id = 1);
update site_services set duration = 30 where id = 'gel-nails';
create temp table t as select ((date_trunc('week', now() at time zone 'Europe/Athens') + interval '7 days') at time zone 'Europe/Athens') as monday,
  (select id from site_staff where active and listed order by sort limit 1) as a, (select id from site_staff where active and listed order by sort offset 1 limit 1) as b;
grant select on t to anon, authenticated;
create function pg_temp.want(p_phone text, want text) returns void language plpgsql as $$
declare got text; begin
  select staff_choice into strict got from salon.site_bookings where customer_phone = p_phone and status = 'confirmed';
  if got is distinct from want then raise exception '%: wanted %, got %', p_phone, want, got; end if;
end $$;
create function pg_temp.move(p_phone text, p_staff text, h int) returns void language plpgsql as $$
declare o salon.site_bookings; begin
  select * into strict o from salon.site_bookings where customer_phone = p_phone and status = 'confirmed';
  perform salon.site_reschedule(o.id, o.manage_token, case p_staff when 'same' then o.staff_id else p_staff end, (select monday from t) + make_interval(hours => h));
end $$;

set role anon; set request.jwt.claims = '{"role":"anon"}';
select * from site_book('{gel-nails}', null, (select monday from t) + interval '10 hours', 'Anna Test', '6947654321', '', '');
select * from site_book('{gel-nails}', (select a from t), (select monday from t) + interval '11 hours', 'Maria Test', '6947654322', '', '');
reset role;
select pg_temp.want('6947654321', 'any'), pg_temp.want('6947654322', 'named');

-- moving to another time with the same technician keeps the first answer; asking for someone else, or for anyone, is a new one
select pg_temp.move('6947654321', 'same', 12), pg_temp.move('6947654322', 'same', 13);
select pg_temp.want('6947654321', 'any'), pg_temp.want('6947654322', 'named');
select pg_temp.move('6947654322', null, 14);
select pg_temp.want('6947654322', 'any');
select pg_temp.move('6947654322', (select case when staff_id = t.a then t.b else t.a end from site_bookings, t where customer_phone = '6947654322' and status = 'confirmed'), 15);
select pg_temp.want('6947654322', 'named');

-- an older booking stays unknown when it only changes time
update site_bookings set staff_choice = null where customer_phone = '6947654322';
select pg_temp.move('6947654322', 'same', 16);
select pg_temp.want('6947654322', null);

-- typed in by the salon
insert into site_staff (id, slug, name, title, email, is_admin, active, listed) values ('boss', 'boss', 'Boss', '-', 'boss@x.gr', true, true, false);
set request.jwt.claims = '{"role":"authenticated","email":"boss@x.gr"}';
select * from site_book('{gel-nails}', null, (select monday from t) + interval '17 hours', 'Desk', '6947654323', '', '');
select * from site_book('{gel-nails}', (select a from t), (select monday from t) + interval '18 hours', 'Desk', '6947654324', '', '');
select pg_temp.want('6947654323', 'team_any'), pg_temp.want('6947654324', null);
