-- Run on a scratch database with all migrations and the auth/net/vault/cron stubs. Stops at the first failure.
\set ON_ERROR_STOP 1
set search_path = salon, public, extensions;
insert into site_tryon_config (secret_hash) select encode(sha256(convert_to('s3cret', 'UTF8')), 'hex') where not exists (select 1 from site_tryon_config);
update site_tryon_config set secret_hash = encode(sha256(convert_to('s3cret', 'UTF8')), 'hex');
-- open every day around the clock, so the test does not depend on when it runs
update site_settings set data = (data - 'push') || jsonb_build_object('mail', '{"salon":false}'::jsonb, 'fully_booked', false, 'booking_window_days', 31, 'slot_step_minutes', 15,
  'hours', (select jsonb_agg('{"open":"00:00","close":"23:59"}'::jsonb) from generate_series(1, 7)));
update site_staff set hours = (select data -> 'hours' from site_settings where id = 1);
update site_services set duration = 30 where id = 'gel-nails';
delete from site_staff where id = 'owner';
insert into site_staff (id, slug, name, title, email, is_admin, listed) values ('owner', 'owner-x', 'Own', 'x', 'own@x.gr', true, false), ('shared', 'shared-x', 'Admin', 'x', 'shared@x.gr', true, false);
create temp table t as select ((date_trunc('day', now() at time zone 'Europe/Athens') + interval '5 days') at time zone 'Europe/Athens') as far;
grant select on t to anon, authenticated;
create function pg_temp.book(p_hours int, p_name text, p_phone text) returns uuid language sql as $$
  select id from salon.site_book('{gel-nails}', null, (select far from t) + make_interval(hours => p_hours), p_name, p_phone, '', '') $$;
create function pg_temp.claim() returns jsonb language sql as $$ select salon.site_push_claim('s3cret') $$;
create function pg_temp.save(p_device text, p_set jsonb) returns jsonb language sql as $$
  select salon.site_push_save('https://web.push.apple.com/' || p_device, repeat('A', 87), repeat('B', 22), p_set) $$;

-- nobody has turned them on: bookings leave no trace
set role anon; set request.jwt.claims = '{"role":"anon"}';
select pg_temp.book(10, 'Before Device', '6911223310');
reset role;
do $$ begin assert not exists (select 1 from salon_private.site_push_events), 'no device, no event'; end $$;

-- who may turn them on
set role authenticated; set request.jwt.claims = '{"role":"authenticated","email":"shared@x.gr"}';
do $$ begin
  assert salon.site_push_state(null) = '{"allowed": false}', 'other admins: not yet';
  begin perform pg_temp.save('x', '{}'); assert false, 'saved'; exception when others then assert sqlerrm = 'forbidden', sqlerrm; end;
end $$;
set request.jwt.claims = '{"role":"authenticated","email":"stranger@x.gr"}';
do $$ begin assert salon.site_push_state(null) = '{"allowed": false}', 'strangers never'; end $$;
set request.jwt.claims = '{"role":"authenticated","email":"own@x.gr"}';
do $$ declare s jsonb; begin
  begin perform salon.site_push_save('https://evil.example/x', repeat('A', 87), repeat('B', 22)); assert false, 'saved'; exception when others then assert sqlerrm = 'bad_device', sqlerrm; end;
  begin perform salon.site_push_save('https://evil.example/push.apple.com/', repeat('A', 87), repeat('B', 22)); assert false, 'saved'; exception when others then assert sqlerrm = 'bad_device', sqlerrm; end;
  s := pg_temp.save('one', '{"quiet_from":"00:00","quiet_to":"00:00","name":" My  phone "}');
  assert s #>> '{devices,0,name}' = 'My phone' and (s #>> '{devices,0,this}')::boolean and not (s #>> '{devices,0,every_new}')::boolean, s::text;
end $$;
reset role;
do $$ begin
  begin perform salon.site_push_claim('wrong'); assert false, 'claimed'; exception when others then assert sqlerrm = 'unauthorized', sqlerrm; end;
  assert salon.site_push_key('s3cret') is null, 'no key yet';
  assert salon.site_push_key('s3cret', 'p1', 'q1') ->> 'public' = 'p1' and salon.site_push_key('s3cret', 'p2', 'q2') ->> 'public' = 'p1', 'the first key stays';
end $$;

-- a normal booking, move and cancellation days ahead: recorded, not sent
do $$ declare v uuid; tk text; begin
  perform set_config('request.jwt.claims', '{"role":"anon"}', true);
  v := pg_temp.book(11, 'Maria Pappa', '6911223311');
  select manage_token into tk from site_bookings where id = v;
  perform salon.site_reschedule(v, tk, null, (select far from t) + interval '13 hours');
end $$;
do $$ declare e record; begin
  select * into e from salon_private.site_push_events where kind = 'moved';
  assert e.old_start = (select far from t) + interval '11 hours' and e.reasons = '{}', 'one move, with the old time';
  assert (select count(*) from salon_private.site_push_events) = 2 and not exists (select 1 from salon_private.site_push_events where kind = 'cancelled'), 'a move is not a cancellation';
  assert pg_temp.claim() = '[]', 'routine stays quiet';
end $$;

-- the team's own work is never an event
do $$ declare n int := (select count(*) from salon_private.site_push_events); begin
  perform set_config('request.jwt.claims', '{"role":"authenticated","email":"shared@x.gr"}', true);
  update site_bookings set status = 'cancelled' where customer_phone like '%6911223310';
  assert (select count(*) from salon_private.site_push_events) = n, 'cancelled by the team';
end $$;

-- a cancellation for tomorrow is important, and handed out once
do $$ declare v uuid; j jsonb; begin
  perform set_config('request.jwt.claims', '{"role":"anon"}', true);
  v := pg_temp.book(15, 'Eleni Tomorrow', '6911223312');
  update site_bookings set starts_at = starts_at - interval '4 days', ends_at = ends_at - interval '4 days' where id = v;
  perform salon.site_cancel(v, (select manage_token from site_bookings where id = v));
  j := pg_temp.claim();
  assert jsonb_array_length(j) = 1 and jsonb_array_length(j #> '{0,events}') = 1 and j #>> '{0,events,0,kind}' = 'cancelled'
    and j #>> '{0,events,0,client}' = 'Eleni' and j #> '{0,events,0,reasons}' = '["gap"]', j::text;
  assert pg_temp.claim() = '[]', 'once';
  perform salon.site_push_result('s3cret', (j #>> '{0,id}')::uuid, array[(j #>> '{0,events,0,id}')::bigint], 'retry');
  assert jsonb_array_length(pg_temp.claim()) = 1, 'again after a passing fault';
end $$;

-- odd bookings: second one the same day, earlier no-show, three or more ahead
do $$ declare j jsonb; begin
  perform set_config('request.jwt.claims', '{"role":"anon"}', true);
  perform pg_temp.book(17, 'Maria Pappa', '6911223311');
  j := pg_temp.claim();
  assert j #> '{0,events,0,reasons}' = '["same_day"]', j::text;
  perform pg_temp.book(17 + 24, 'Maria Pappa', '6911223311');
  j := pg_temp.claim();
  assert j #> '{0,events,0,reasons}' = '["many", "repeat"]', j::text;
end $$;

-- every new booking: grouped, at most one message in 15 minutes
do $$ declare j jsonb; begin
  perform set_config('request.jwt.claims', '{"role":"authenticated","email":"own@x.gr"}', true);
  perform pg_temp.save('one', '{"every_new":true}');
  perform set_config('request.jwt.claims', '{"role":"anon"}', true);
  delete from salon_private.site_push_events;
  perform pg_temp.book(18, 'First Client', '6911223321');
  assert jsonb_array_length(pg_temp.claim()) = 1, 'the first goes at once';
  perform pg_temp.book(18, 'Second Client', '6911223322'); perform pg_temp.book(19, 'Third Client', '6911223323');
  assert pg_temp.claim() = '[]', 'the next ones wait';
  update salon_private.site_push_devices set routine_at = now() - interval '16 minutes';
  j := pg_temp.claim();
  assert jsonb_array_length(j) = 1 and jsonb_array_length(j #> '{0,events}') = 2, 'then come together';
end $$;

-- quiet hours, closed days, a client waiting on WhatsApp
do $$ declare d salon_private.site_push_devices; begin
  select * into d from salon_private.site_push_devices limit 1; d.quiet_from := '21:30'; d.quiet_to := '08:30';
  assert salon_private.site_push_quiet(d, '2027-01-12 23:00+02') and salon_private.site_push_quiet(d, '2027-01-12 08:29+02') and not salon_private.site_push_quiet(d, '2027-01-12 08:30+02'), 'night';
  update site_settings set data = jsonb_set(data, '{hours,0}', 'null') where id = 1;
  assert salon_private.site_push_quiet(d, '2027-01-10 12:00+02') and salon_private.site_push_next_open('2027-01-09') = '2027-01-11', 'Sunday';
  update site_settings set data = jsonb_set(data, '{hours,0}', '{"open":"00:00","close":"23:59"}') where id = 1;
  delete from salon_private.site_push_events;
  insert into salon_private.site_wa_chats (phone, name) values ('306911223399', 'Niki Papa');
  update salon_private.site_wa_chats set needs_reply = true where phone = '306911223399';
  update salon_private.site_wa_chats set needs_reply = true where phone = '306911223399';
  assert (select count(*) from salon_private.site_push_events where kind = 'chat') = 1, 'once per wait';
  update salon_private.site_wa_chats set needs_reply = false;
  assert pg_temp.claim() = '[]', 'answered meanwhile';
end $$;

-- opened to all: each login sees its own devices, the owner sees every one; a phone that is gone is forgotten
do $$ declare s jsonb; v uuid; begin
  update site_settings set data = data || '{"push":{"all":true}}' where id = 1;
  perform set_config('request.jwt.claims', '{"role":"authenticated","email":"shared@x.gr"}', true);
  s := pg_temp.save('two', '{}');
  assert jsonb_array_length(s -> 'devices') = 1, 'own only';
  perform salon.site_push_remove(id) from salon_private.site_push_devices where endpoint like '%/one';
  assert (select count(*) from salon_private.site_push_devices) = 2, 'cannot remove the owner''s';
  perform salon.site_push_test('https://web.push.apple.com/two');
  assert jsonb_array_length(pg_temp.claim()) = 1, 'a test reaches only that device';
  update site_staff set active = false where id = 'shared';
  insert into salon_private.site_push_events (kind, device_id) select 'test', id from salon_private.site_push_devices where endpoint like '%/two';
  assert pg_temp.claim() = '[]', 'nothing for someone no longer on the team';
  select id into v from salon_private.site_push_devices where endpoint like '%/two';
  perform salon.site_push_result('s3cret', v, '{}', 'gone');
  assert (select count(*) from salon_private.site_push_devices) = 1, 'gone';
end $$;

-- a fault in here never stops a booking
do $$ begin
  perform set_config('request.jwt.claims', '{"role":"anon"}', true);
  alter table salon_private.site_push_events rename to site_push_events_x;
  assert pg_temp.book(20, 'Still Booked', '6911223340') is not null, 'booked';
  alter table salon_private.site_push_events_x rename to site_push_events;
end $$;
-- the browser roles cannot reach the tables or the inner functions
do $$ begin
  assert not has_table_privilege('authenticated', 'salon_private.site_push_devices', 'select') and not has_table_privilege('anon', 'salon_private.site_push_key', 'select'), 'tables';
  assert not has_function_privilege('anon', 'salon.site_push_save(text,text,text,jsonb)', 'execute') and not has_function_privilege('authenticated', 'salon_private.site_push_wake()', 'execute'), 'functions';
end $$;
select 'PASS site_push' result;
