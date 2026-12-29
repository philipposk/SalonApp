-- Run on a scratch database with all migrations and the auth/net/vault/cron stubs. Stops at the first failure.
\set ON_ERROR_STOP 1
set search_path = salon, public, extensions;
update site_tryon_config set secret_hash = encode(sha256(convert_to('s3cret', 'UTF8')), 'hex');
insert into site_tryon_config (secret_hash) select encode(sha256(convert_to('s3cret', 'UTF8')), 'hex') where not exists (select 1 from site_tryon_config);
update site_settings set data = (data - 'whatsapp') || '{"fully_booked": false, "booking_window_days": 31, "slot_step_minutes": 15, "hours": [null,{"open":"09:00","close":"21:00"},{"open":"09:00","close":"21:00"},{"open":"09:00","close":"21:00"},{"open":"09:00","close":"21:00"},{"open":"09:00","close":"21:00"},{"open":"09:00","close":"17:00"}]}';
update site_staff set hours = (select data -> 'hours' from site_settings where id = 1);
update site_services set duration = 30 where id = 'gel-nails';
insert into site_staff (id, slug, name, title, email, is_admin, listed) values ('own', 'own', 'Own', 'x', 'own@x.gr', true, false);
insert into site_wa_admins (phone, staff_id) values ('306900000001', 'own');
create temp table t as select to_char(date_trunc('week', now() at time zone 'Europe/Athens') + interval '7 days', 'YYYY-MM-DD') as monday, to_char(date_trunc('week', now() at time zone 'Europe/Athens') + interval '8 days', 'YYYY-MM-DD') as tuesday;
grant select on t to anon, authenticated;
create temp table kv (k text primary key, v text); grant all on kv to anon, authenticated;
create function pg_temp.fails(q text, want text) returns void language plpgsql as $$
begin
  begin execute q; exception when others then
    if sqlerrm not like '%' || want || '%' then raise exception 'wanted %, got %', want, sqlerrm; end if; return;
  end;
  raise exception 'should have failed (%): %', want, q;
end $$;
-- Somebody else's booking, and one of ours typed the way the salon types them
insert into site_bookings (id, staff_id, service_ids, service_names, starts_at, ends_at, customer_name, customer_phone, notes) values
  ('00000000-0000-0000-0000-0000000000aa', 'emily', '{gel-nails}', 'x', ((select monday from t) || ' 10:00')::timestamp at time zone 'Europe/Athens', ((select monday from t) || ' 10:30')::timestamp at time zone 'Europe/Athens', 'Other Person', '6900000099', 'private'),
  ('00000000-0000-0000-0000-0000000000bb', 'emily', '{gel-nails}', 'x', ((select monday from t) || ' 12:00')::timestamp at time zone 'Europe/Athens', ((select monday from t) || ' 12:30')::timestamp at time zone 'Europe/Athens', 'Mine Typed', '690 000 0002', null);

set role anon; set request.jwt.claims = '{"role":"anon"}';
do $$
declare s text := 's3cret'; me text := '306900000002'; j jsonb; mon text := (select monday from t); tue text := (select tuesday from t); v_id uuid; bk uuid; i int;
begin
  -- closed by default: silence, and every function refuses
  assert site_wa_inbound(s, me, 'w0', 'hi') ->> 'status' = 'unknown', 'closed by default';
  assert site_wa_client_inbound(s, me, 'w0', 'M', 'text', 'hi', 40, 400) ->> 'status' = 'off', 'client functions closed';
  assert site_wa_client_state(s, me, 1) is null, 'state closed';
  assert site_wa_client_tool(s, me, 'my_bookings') ->> 'error' = 'off', 'tool closed';
  assert site_wa_client_tool('wrong', me, 'my_bookings') ->> 'error' = 'off', 'needs the secret';
  -- admins are still served as before
  assert site_wa_inbound(s, '306900000001', 'a1', 'hi') ->> 'status' = 'ok', 'admin ok';
end $$;
select pg_temp.fails('select * from salon_private.site_wa_chat_log', 'permission denied');
select pg_temp.fails('select site_wa_desk()', 'permission denied');
select pg_temp.fails($q$select site_wa_tester_set('6900000002', true)$q$, 'permission denied');
reset role;

-- a test number, added by an admin only
set role authenticated; set request.jwt.claims = '{"role":"authenticated","email":"nobody@x.gr"}';
select pg_temp.fails($q$select site_wa_tester_set('6900000002', true)$q$, 'not_admin');
select pg_temp.fails('select site_wa_desk()', 'not_admin');
select pg_temp.fails($q$select site_wa_chat('306900000002')$q$, 'not_admin');
select pg_temp.fails($q$select site_wa_chat_sent('306900000002', 'x')$q$, 'not_admin');
set request.jwt.claims = '{"role":"authenticated","email":"own@x.gr"}';
do $$ begin
  assert site_wa_tester_set('690 000 0002', true) = '306900000002', 'number cleaned';
  perform site_wa_tester_set('+30 690 000 0001', true); -- the admin tries it from their own phone
end $$;
reset role;

set role anon; set request.jwt.claims = '{"role":"anon"}';
do $$
declare s text := 's3cret'; me text := '306900000002'; j jsonb; mon text := (select monday from t); tue text := (select tuesday from t); v_id uuid; bk uuid; i int; lg bigint;
begin
  assert site_wa_inbound(s, '306900000001', 'a2', 'hi') ->> 'status' = 'client', 'admin as tester gets the client assistant';
  assert site_wa_inbound(s, '306900000003', 'w1', 'hi') ->> 'status' = 'unknown', 'others still closed';
  assert site_wa_inbound(s, me, 'w1', 'hi') ->> 'status' = 'client', 'tester open';
  j := site_wa_client_inbound(s, me, 'w1', 'Maria', 'text', 'γεια', 40, 400);
  assert j ->> 'status' = 'ok', 'first contact ' || j::text; lg := (j ->> 'log_id')::bigint;
  assert site_wa_client_inbound(s, me, 'w1', 'Maria', 'text', 'γεια', 40, 400) ->> 'status' = 'dup', 'dup';
  assert site_wa_client_claim(s, me), 'claim'; assert not site_wa_client_claim(s, me), 'one at a time'; perform site_wa_client_claim(s, me, true);

  -- only what the public website shows
  j := site_wa_client_state(s, me, lg);
  assert (j ->> 'first')::boolean, 'introduces itself';
  assert jsonb_array_length(j -> 'salon' -> 'services') > 5 and jsonb_array_length(j -> 'salon' -> 'team') > 2, 'salon info';
  assert j::text !~ 'own@x.gr|"email"|Other Person|duration', 'nothing private in the salon info';

  -- own bookings only, whatever format the phone was typed in
  j := site_wa_client_tool(s, me, 'my_bookings', '{"phone":"6900000099"}');
  assert jsonb_array_length(j -> 'upcoming') = 1 and j::text ~ 'Mine Typed' and j::text !~ 'Other Person|manage|token', 'own bookings: ' || j::text;
  -- somebody else's booking id is useless
  assert site_wa_client_propose(s, me, '{"kind":"cancel","booking_id":"00000000-0000-0000-0000-0000000000aa"}') ->> 'error' like 'no such%', 'cancel other';
  assert site_wa_client_propose(s, me, jsonb_build_object('kind','move','booking_id','00000000-0000-0000-0000-0000000000aa','date',tue,'time','10:00')) ->> 'error' like 'no such%', 'move other';
  assert site_wa_client_tool(s, me, 'free_times', '{"booking_id":"00000000-0000-0000-0000-0000000000aa"}') ->> 'error' = 'no such booking', 'times other';
  assert site_wa_client_tool(s, me, 'stats') ->> 'error' = 'unknown lookup', 'no admin lookups';
  assert site_wa_tool(s, me, 'stats') ->> 'error' = 'not_admin', 'admin tool closed to clients';
  assert site_wa_propose(s, me, '{"kind":"booking_status","booking_id":"00000000-0000-0000-0000-0000000000aa","status":"cancelled"}')::text ~ 'not_admin', 'admin changes closed';

  -- free times
  j := site_wa_client_tool(s, me, 'free_times', jsonb_build_object('service_ids', array['gel-nails'], 'staff_id', 'emily', 'from', mon, 'to', mon));
  assert j -> 'days' -> 0 -> 'starts' = '[["09:00","09:30"],["10:30","11:30"],["12:30","20:30"]]', 'runs: ' || j::text;

  -- what a booking needs
  assert site_wa_client_propose(s, me, jsonb_build_object('kind','book','service_ids',array['gel-nails'],'date',tue,'time','10:00','name','Μαρία')) ->> 'error' like '%surname%', 'surname';
  assert site_wa_client_propose(s, me, jsonb_build_object('kind','book','service_ids',array['nope'],'date',tue,'time','10:00','name','Μαρία Π')) ->> 'error' like 'unknown%', 'service';
  assert site_wa_client_propose(s, me, jsonb_build_object('kind','book','service_ids',array['gel-nails'],'staff_id','emily','date',mon,'time','10:00','name','Μαρία Παππά')) ->> 'error' = 'not free at that time', 'taken';
  assert site_wa_client_propose(s, me, jsonb_build_object('kind','book','service_ids',array['gel-nails'],'date','2030-01-01','time','10:00','name','Μαρία Παππά')) ->> 'error' like '%too far%', 'far';
  j := site_wa_client_propose(s, me, jsonb_build_object('kind','book','service_ids',array['gel-nails'],'staff_id','emily','date',tue,'time','10:00','name','Μαρία Παππά'));
  assert (j ->> 'ok')::boolean and j ->> 'summary' ~ 'Τρίτη' and j ->> 'summary' ~ '10:00' and j ->> 'summary' ~ 'Emily' and j ->> 'summary' ~ 'Παππά', 'summary ' || j::text;
  v_id := (j ->> 'id')::uuid;
  -- nothing happens before the question was shown, or from another phone
  assert site_wa_client_confirm(s, me, v_id, true) ->> 'error' = 'nothing_waiting', 'not shown yet';
  perform site_wa_client_shown(s, me, v_id);
  assert site_wa_client_confirm(s, '306900000001', v_id, true) ->> 'error' = 'nothing_waiting', 'another phone';
  j := site_wa_client_inbound(s, me, 'w2', '', 'text', 'ναι', 40, 400);
  assert (j ->> 'asked')::uuid = v_id, 'typed yes right after the question';
  perform site_wa_client_reply(s, me, 'something else');
  assert site_wa_client_inbound(s, me, 'w3', '', 'text', 'ναι', 40, 400) -> 'asked' = 'null', 'a later yes confirms nothing';
  assert not (site_wa_client_state(s, me, lg) ->> 'first')::boolean, 'introduces itself once';
  j := site_wa_client_confirm(s, me, v_id, true);
  assert (j ->> 'done')::boolean and j ->> 'with' = 'Emily', 'booked ' || j::text;
  assert site_wa_client_confirm(s, me, v_id, true) ->> 'error' = 'nothing_waiting', 'once only';
  j := site_wa_client_tool(s, me, 'my_bookings'); assert jsonb_array_length(j -> 'upcoming') = 2, 'now two';
  select (x ->> 'booking_id')::uuid into bk from jsonb_array_elements(j -> 'upcoming') x where x ->> 'name' = 'Μαρία Παππά';

  -- two people want the same time: the second yes fails cleanly
  j := site_wa_client_propose(s, me, jsonb_build_object('kind','move','booking_id',bk,'date',tue,'time','15:00')); assert (j ->> 'ok')::boolean, 'move ' || j::text; v_id := (j ->> 'id')::uuid; perform site_wa_client_shown(s, me, v_id);
  perform * from site_book('{gel-nails}', 'emily', (tue || ' 15:00')::timestamp at time zone 'Europe/Athens', 'Quick One', '6947654321', '', '');
  j := site_wa_client_confirm(s, me, v_id, true); assert j ->> 'error' = 'slot_taken' and not (j ->> 'done')::boolean, 'taken meanwhile ' || j::text;
  -- move, then cancel
  j := site_wa_client_propose(s, me, jsonb_build_object('kind','move','booking_id',bk,'date',tue,'time','16:00'), 'en'); assert j ->> 'summary' ~ 'Tuesday' , 'english ' || j::text; v_id := (j ->> 'id')::uuid; perform site_wa_client_shown(s, me, v_id);
  assert (site_wa_client_confirm(s, me, v_id, true) ->> 'done')::boolean, 'moved';
  select (x ->> 'booking_id')::uuid into bk from jsonb_array_elements(site_wa_client_tool(s, me, 'my_bookings') -> 'upcoming') x where x ->> 'name' = 'Μαρία Παππά' and x ->> 'when' ~ '16:00';
  j := site_wa_client_propose(s, me, jsonb_build_object('kind','cancel','booking_id',bk)); v_id := (j ->> 'id')::uuid; perform site_wa_client_shown(s, me, v_id);
  assert (site_wa_client_confirm(s, me, v_id, false) ->> 'ok')::boolean, 'no';
  assert site_wa_client_confirm(s, me, v_id, true) ->> 'error' = 'nothing_waiting', 'yes after no';
  j := site_wa_client_propose(s, me, jsonb_build_object('kind','cancel','booking_id',bk)); v_id := (j ->> 'id')::uuid; perform site_wa_client_shown(s, me, v_id);
  assert (site_wa_client_confirm(s, me, v_id, true) ->> 'done')::boolean, 'cancelled';

  -- the limits per phone still hold (2 made so far today: the booking and its move)
  perform set_config('salon.rescheduling', '', true); -- each call is its own transaction in real life
  for i in 0..9 loop
    j := site_wa_client_propose(s, me, jsonb_build_object('kind','book','service_ids',array['gel-nails'],'staff_id','any','date',tue,'time',(9 + i) || ':00','name','Μαρία Παππά'));
    exit when j ? 'error'; v_id := (j ->> 'id')::uuid; perform site_wa_client_shown(s, me, v_id);
    j := site_wa_client_confirm(s, me, v_id, true); exit when j ? 'error';
  end loop;
  assert j ->> 'error' = 'too_many', 'limit ' || j::text;
  assert jsonb_array_length(site_wa_client_tool(s, me, 'my_bookings') -> 'upcoming') = 4, 'six made today at most';

  -- message limits: said once, then silence
  assert site_wa_client_inbound(s, me, 'c1', '', 'text', 'x', 2, 400) ->> 'status' = 'capped', 'capped';
  assert site_wa_client_inbound(s, me, 'c2', '', 'text', 'x', 2, 400) ->> 'status' = 'silent', 'silent';
  assert site_wa_client_inbound(s, me, 'c3', '', 'button', 'yes', 2, 400) ->> 'status' = 'ok', 'a button still works';
  assert site_wa_client_inbound(s, me, 'c4', '', 'text', 'x', 1, 400) ->> 'status' = 'silent', 'flood';
end $$;
reset role;

do $$ begin
  assert (select status from salon.site_bookings where id = '00000000-0000-0000-0000-0000000000aa') = 'confirmed', 'the other client is untouched';
  assert exists (select 1 from salon.site_bookings where customer_name = 'Μαρία Παππά' and customer_phone = '6900000002'), 'stored like the others';
  assert not exists (select 1 from salon_private.site_wa_chat_log where wa_id = 'c4'), 'flood is not stored';
end $$;

-- the salon answers by hand: the assistant steps back
set role authenticated; set request.jwt.claims = '{"role":"authenticated","email":"own@x.gr"}';
do $$ declare j jsonb; begin
  assert site_wa_waiting() = 1, 'one waiting';
  j := site_wa_chat('306900000002'); assert (j ->> 'can_reply')::boolean and jsonb_array_length(j -> 'messages') > 5, 'chat';
  perform site_wa_chat_sent('306900000002', 'Γεια σας από το σαλόνι');
  assert site_wa_waiting() = 0, 'answered';
end $$;
reset role; set role anon; set request.jwt.claims = '{"role":"anon"}';
do $$ begin assert site_wa_client_inbound('s3cret', '306900000002', 'p1', '', 'text', 'ευχαριστώ', 400, 4000) ->> 'status' = 'paused', 'paused'; end $$;
reset role;
-- the switches
update site_settings set data = data || '{"whatsapp":{"team":false,"clients":true}}';
delete from salon_private.site_wa_testers;
set role anon;
do $$ begin
  assert site_wa_inbound('s3cret', '306900000001', 'z1', 'hi') ->> 'status' = 'off', 'team off';
  assert site_wa_client_state('s3cret', '306900000001', 1) is null, 'a linked admin is not a client';
  assert site_wa_inbound('s3cret', '306900000077', 'z2', 'hi') ->> 'status' = 'client', 'clients on';
end $$;
reset role;
select 'PASS site_wa_clients' as result;
