-- A 0-minute add-on adds its price but no time, and can't be booked alone.
\set ON_ERROR_STOP 1
set search_path = salon, public, extensions;
update site_settings set data = data || '{"fully_booked": false, "booking_window_days": 60, "hours": [null,{"open":"09:00","close":"21:00"},{"open":"09:00","close":"21:00"},{"open":"09:00","close":"21:00"},{"open":"09:00","close":"21:00"},{"open":"09:00","close":"21:00"},{"open":"09:00","close":"17:00"}]}';
update site_staff set hours = (select data -> 'hours' from site_settings where id = 1);
update site_services set duration = 30 where id = 'gel-nails';
create temp table t as select ((date_trunc('week', now() at time zone 'Europe/Athens') + interval '7 days') at time zone 'Europe/Athens') as monday;
grant select on t to anon, authenticated;
do $$ begin assert (select duration from site_services where id = 'french-ombre') = 0, 'French takes no time'; end $$;

set role anon; set request.jwt.claims = '{"role":"anon"}';
select * from site_book('{gel-nails,french-ombre}', null, (select monday from t) + interval '10 hours', 'Anna Test', '6947654321', '', '');
do $$ begin
  begin perform site_book('{french-ombre}', null, (select monday from t) + interval '12 hours', 'Anna Test', '6947654321', '', '');
  exception when others then if sqlerrm <> 'no_services' then raise; end if; return; end;
  raise exception 'a 0-minute booking was accepted';
end $$;
reset role; reset request.jwt.claims;
do $$ declare b site_bookings; begin
  select * into strict b from site_bookings where customer_phone = '6947654321';
  assert b.ends_at - b.starts_at = interval '30 minutes', 'no extra time';
  assert b.price = (select sum(price) from site_services where id in ('gel-nails', 'french-ombre')), 'the add-on is still charged';
  assert position('coalesce(v_dur, 0) <= 0' in pg_get_functiondef('site_admin_book(text[],text,timestamptz,text,text,text,text)'::regprocedure)) > 0, 'admin bookings refuse 0 too';
end $$;
