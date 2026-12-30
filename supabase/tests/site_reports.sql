-- Run on a scratch database with all migrations and the auth/net/vault/cron stubs. Stops at the first failure.
\set ON_ERROR_STOP 1
set search_path = salon, public, extensions;
update site_tryon_config set secret_hash = encode(sha256(convert_to('s3cret', 'UTF8')), 'hex');
insert into site_tryon_config (secret_hash) select encode(sha256(convert_to('s3cret', 'UTF8')), 'hex') where not exists (select 1 from site_tryon_config);
update site_staff set active = false;
insert into site_staff (id, slug, name, title, email, is_admin, listed, sort, hours) values
  ('own', 'own', 'Own', 'x', 'own@x.gr', true, false, 0, '[null,null,null,null,null,null,null]'),
  ('ann', 'ann', 'Ann', 'x', 'ann@x.gr', false, true, 1, '[null,{"open":"09:00","close":"17:00"},{"open":"09:00","close":"17:00"},{"open":"09:00","close":"17:00"},{"open":"09:00","close":"17:00"},{"open":"09:00","close":"17:00"},{"open":"09:00","close":"17:00"}]'),
  ('bea', 'bea', 'Bea', 'x', 'bea@x.gr', false, true, 2, '[null,{"open":"13:00","close":"23:00"},null,null,null,null,null]'),
  ('solo', 'solo', 'Solo', 'x', 'solo@x.gr', false, true, 3, '[null,null,null,null,null,null,null]');
insert into site_wa_admins (phone, staff_id) values ('306900000001', 'own'), ('306900000002', 'own');

-- mon: a Monday whose two weeks before are fully in the system; the salon is open Mon-Sat, except Tuesday that week
create temp table t as select (greatest(date_trunc('week', now()::date::timestamp)::date, '2027-01-04'::date) + 21) mon;
grant select on t to anon, authenticated;
create function pg_temp.at(d int, h text) returns timestamptz language sql as $$ select ((select mon from t) + d + h::time) at time zone 'Europe/Athens' $$;
create function pg_temp.due(p timestamptz) returns text language sql security definer as $$ select coalesce(string_agg(right(phone, 1) || ':' || kind || ':' || (day - (select mon from t)) || case when asked then ':asked' else '' end, ' ' order by phone, kind), '') from salon_private.site_report_due_now(p) $$;
update site_settings set data = (data - 'whatsapp') || jsonb_build_object('fully_booked', true, 'open_days',
  (select jsonb_agg(g::date::text) from t, generate_series(mon - 28, mon + 27, interval '1 day') g where g::date <> mon + 1 and extract(dow from g) <> 0),
  'hours', '[null,{"open":"09:00","close":"21:00"},{"open":"09:00","close":"21:00"},{"open":"09:00","close":"21:00"},{"open":"09:00","close":"21:00"},{"open":"09:00","close":"21:00"},{"open":"09:00","close":"17:00"}]'::jsonb);
create function pg_temp.bk(p_staff text, d int, f text, u text, who text, tel text, p_status text default 'confirmed', p_flags text[] default '{}', p_price numeric default 20, p_kind text default 'booking', p_made timestamptz default '2026-01-01') returns void language plpgsql as $$
declare v uuid; begin
  insert into salon.site_bookings (staff_id, service_ids, service_names, starts_at, ends_at, customer_name, customer_phone, status, price, kind, created_at)
    values (p_staff, '{x}', 'x', pg_temp.at(d, f), pg_temp.at(d, u), who, tel, p_status, p_price, p_kind, p_made) returning id into v;
  update salon.site_bookings set flags = p_flags where id = v;
end $$;
alter table site_bookings disable trigger user;
select pg_temp.bk('ann', 0, '10:00', '11:00', 'One', '6901245710', 'confirmed', '{new_client}');
select pg_temp.bk('ann', 0, '16:30', '17:30', 'Late', '6901245720');            -- past the end of the shift
select pg_temp.bk('ann', 0, '12:00', '13:00', 'Block', '-', 'confirmed', '{}', null, 'block');
select pg_temp.bk('solo', 0, '11:00', '12:00', 'Single', '6901245730', 'confirmed', '{same_day}');
select pg_temp.bk('ann', 1, '10:00', '11:00', 'OnClosed', '6901245740');         -- Tuesday is closed
select pg_temp.bk('ann', 2, '10:00', '11:00', 'BadPhone', '123');
select pg_temp.bk('ann', 2, '12:00', '13:00', 'Came', '6901245710', 'cancelled');
select pg_temp.bk('ann', -7, '10:00', '11:00', 'Skipped', '6901245730', 'no_show');
select pg_temp.bk('ann', -7, '12:00', '13:00', 'Done', '6901245750', 'done', '{}', 30);
select pg_temp.bk('ann', 3, '10:00', '10:30', 'Trio', '6901245760');
select pg_temp.bk('ann', 4, '10:00', '10:30', 'Trio', '6901245760');
select pg_temp.bk('ann', 5, '10:00', '10:30', 'Trio', '6901245760');
-- moved online: the old row is cancelled and a newer one made
select pg_temp.bk('ann', 3, '15:00', '15:30', 'Mover', '6901245770', 'cancelled');
select pg_temp.bk('ann', 4, '15:00', '15:30', 'Mover', '6901245770', 'confirmed', '{}', 20, 'booking', '2026-02-01');
-- 0000000000 means no phone was taken: one line, not three warnings each
select pg_temp.bk('ann', 4, x::text || ':00', x::text || ':30', 'NoPhone' || x, '0000000000', 'confirmed', '{same_day}') from generate_series(17, 19) x;
alter table site_bookings enable trigger user;
insert into salon_private.dot_staff_date_hours (staff_id, day, hours) select 'ann', mon + 7, 'null' from t;

do $$
declare m date := (select mon from t); j jsonb; s text;
begin
  -- content: the day
  j := salon_private.site_report_data('morning', m);
  assert (j #>> '{nums,n}')::int = 3 and (j #>> '{nums,value}')::numeric = 60, 'blocks are not bookings: ' || (j -> 'nums')::text;
  assert j #>> '{nums,first}' = '10:00' and j #>> '{nums,last}' = '16:30', 'first and last';
  assert (j ->> 'confirm')::int = 1, 'one new phone to call';
  s := (select string_agg(x ->> 'k' || ':' || (x ->> 'name'), ' ' order by x ->> 'at', x ->> 'k') from jsonb_array_elements(j -> 'checks') x);
  assert s = 'no_show:Single picks:Single hours:Late', 'checks: ' || coalesce(s, '-'); -- Solo has no weekly hours on purpose: no "outside hours"
  assert j -> 'team' @> '[{"name":"Ann","n":2,"first":"10:00","last":"17:30","free":[["09:00","10:00"],["11:00","12:00"],["13:00","16:30"]]}]', 'Ann''s day: ' || (j -> 'team')::text;
  assert j -> 'team' @> '[{"name":"Bea","n":0,"all_day":true,"free":[["13:00","21:00"]]}]', 'free all day, inside the salon''s hours: ' || (j -> 'team')::text;
  -- a closed day with a booking
  j := salon_private.site_report_data('morning', m + 1);
  assert j -> 'checks' @> '[{"k":"closed","name":"OnClosed"}]' and jsonb_array_length(j -> 'checks') = 1, 'closed day: ' || (j -> 'checks')::text;
  assert salon_private.site_report_data('morning', m + 2) -> 'checks' @> '[{"k":"phone"}]', 'bad phone';
  assert (salon_private.site_report_nums(m + 2, m + 2) ->> 'cancelled')::int = 1 and (salon_private.site_report_nums(m + 3, m + 3) ->> 'cancelled')::int = 0, 'a move is not a cancellation';
  j := salon_private.site_report_data('morning', m + 4) -> 'checks';
  assert (select count(*) from jsonb_array_elements(j) x where x ->> 'k' in ('phone', 'picks', 'same_phone') and coalesce(x ->> 'name', '') like 'NoPhone%') = 0 and j @> '[{"k":"no_phone","n":3}]', 'no phone: ' || j::text;
  -- the evening looks at the next day that is open or has bookings
  assert salon_private.site_report_data('evening', m + 5) #>> '{next,day}' = (m + 7)::text, 'skips Sunday';
  -- the week
  j := salon_private.site_report_data('weekly', m);
  assert (j #>> '{past,done_value}')::numeric = 30 and (j #>> '{past,no_show}')::int = 1 and j -> 'before' <> 'null', 'last week: ' || j::text;
  assert (j #>> '{next,open_days}')::int = 5 and j -> 'checks' @> '[{"k":"same_phone","n":3,"name":"Trio"}]', 'coming week';
  assert salon_private.site_report_data('weekly', m + 7) #> '{next,off}' = jsonb_build_array(jsonb_build_object('name', 'Ann', 'days', jsonb_build_array(m + 7))), 'Ann is off';
  j := salon_private.site_report_data('weekly', '2027-01-04');
  assert j -> 'past' = 'null' and j -> 'before' = 'null', 'nothing about weeks before the system';
  j := salon_private.site_report_data('weekly', '2027-01-11');
  assert j -> 'past' <> 'null' and j -> 'before' = 'null', 'no comparison with a week that is not all there';

  -- when: nobody until switched on
  assert pg_temp.due(pg_temp.at(0, '08:20')) = '', 'off at first';
  perform salon_private.site_report_pref_set('306900000001', '{"active": true}');
  assert pg_temp.due(pg_temp.at(0, '08:14')) = '', 'not early';
  assert pg_temp.due(pg_temp.at(0, '08:15')) = '1:morning:0', 'at 8:15';
  assert pg_temp.due(pg_temp.at(0, '09:15')) = '', 'not an hour late';
  assert pg_temp.due(pg_temp.at(0, '21:15')) = '1:evening:0', '15 minutes after closing';
  assert pg_temp.due(pg_temp.at(1, '08:15')) = '' and pg_temp.due(pg_temp.at(1, '21:15')) = '', 'quiet on a closed day, even with a booking';
  update salon.site_bookings set flags = '{closed_ok}' where customer_name = 'OnClosed';
  assert pg_temp.due(pg_temp.at(1, '08:15')) = '1:morning:1', 'unless the salon said the booking stands';
  assert pg_temp.due(pg_temp.at(5, '17:15')) = '' , 'Saturday: no evening brief';
  assert pg_temp.due(pg_temp.at(5, '17:30')) = '1:weekly:7', 'Saturday: the weekly one, 30 minutes after closing';
  assert pg_temp.due(pg_temp.at(6, '08:15')) = '' and pg_temp.due(pg_temp.at(6, '12:00')) = '', 'quiet on Sunday';
  -- closed on Saturday: the week ends on Friday
  update salon.site_settings set data = jsonb_set(data, '{open_days}', (data -> 'open_days') - (m + 5)::text) where id = 1;
  assert pg_temp.due(pg_temp.at(4, '21:15')) = '' and pg_temp.due(pg_temp.at(4, '21:30')) = '1:weekly:7' and pg_temp.due(pg_temp.at(5, '17:30')) = '', 'Friday instead';
  -- own choices
  perform salon_private.site_report_pref_set('306900000001', '{"weekly_day": 1, "morning_at": "8:33", "evening": false}');
  assert pg_temp.due(pg_temp.at(0, '08:30')) = '1:morning:0', 'own time, on the 5 minutes';
  assert pg_temp.due(pg_temp.at(7, '12:00')) = '1:weekly:7' and pg_temp.due(pg_temp.at(4, '21:30')) = '', 'weekly on Mondays, about the same week';
  assert salon_private.site_report_hide('306900000001') ? 'today', 'no day part without evenings';
  perform salon_private.site_report_pref_set('306900000001', jsonb_build_object('pause_from', m, 'pause_to', m + 1));
  assert pg_temp.due(pg_temp.at(0, '08:30')) = '' and pg_temp.due(pg_temp.at(1, '08:30')) = '' and pg_temp.due(pg_temp.at(2, '08:30')) = '1:morning:2', 'pause';
  perform salon_private.site_report_pref_set('306900000001', '{"pause_from": null, "pause_to": null}');
  -- summer time: 8:30 is still 8:30
  assert (('2027-07-05 08:30'::timestamp at time zone 'Europe/Athens') at time zone 'UTC')::time = '05:30', 'summer';
  -- once only, and again after a passing fault
  insert into salon_private.site_report_sends (phone, kind, day, status) values ('306900000001', 'morning', m, 'sent');
  assert pg_temp.due(pg_temp.at(0, '08:35')) = '', 'once';
  update salon_private.site_report_sends set status = 'retry';
  assert pg_temp.due(pg_temp.at(0, '08:35')) = '1:morning:0', 'retry';
  update salon_private.site_report_sends set tries = 5;
  assert pg_temp.due(pg_temp.at(0, '08:35')) = '', 'gives up';
  delete from salon_private.site_report_sends;
  foreach s in array array['{"morning_at":"25:00"}', '{"morning_at":"03:00"}', '{"hide":"x"}', '{"active":"yes"}', '{"weekly_day":3}', '{"pause_from":"2027-02-31","pause_to":"2027-03-02"}', '{"pause_from":"2027-02-01"}', '{"phone":"1"}'] loop
    begin perform salon_private.site_report_pref_set('306900000001', s::jsonb); exception when raise_exception then continue; end;
    raise exception 'should have failed: %', s;
  end loop;
end $$;

-- "Send now" reaches that phone only, also a closed day, and is not mixed up with the daily one
-- (today's own briefs count as sent, or the result depends on the hour this file runs)
insert into salon_private.site_report_sends (phone, kind, day, asked, status) select phone, kind, day, asked, 'sent' from salon_private.site_report_due_now() on conflict do nothing;
do $$ declare m date := (select mon from t); j jsonb; begin
  perform salon_private.site_report_ask('306900000002', 'morning', m);
  assert (select count(*) from net.calls where url like '%/api/whatsapp/notify') = 1, 'the website is woken';
end $$;
set role anon; set request.jwt.claims = '{"role":"anon"}';
do $$ declare j jsonb; begin
  j := site_report_due('s3cret');
  assert jsonb_array_length(j) = 1 and j #>> '{0,phone}' = '306900000002' and j #>> '{0,report,id}' is null and (j #>> '{0,free}')::boolean is false and (j #>> '{0,report,data,nums,n}')::int = 3, 'sample: ' || j::text;
  assert site_report_due('s3cret') = '[]', 'handed out once';
  perform site_report_sent('s3cret', (j #>> '{0,send}')::uuid, 'sent', 'text', 'wamid.1', null);
  begin perform site_report_due('wrong'); raise exception 'open'; exception when raise_exception then assert sqlerrm = 'unauthorized', sqlerrm; end;
  assert site_report_read('wrong', '306900000001', 'morning') ->> 'error' = 'not_admin' and site_report_read('s3cret', '306999999999', 'morning') ->> 'error' = 'not_admin', 'linked phones only';
  assert site_report_read('s3cret', '306900000001', 'morning') #>> '{report,kind}' = 'morning', 'on request';
  assert site_report_mine('s3cret', '306999999999', '{"morning":false}') ->> 'error' = 'not_admin', 'strangers have no settings';
  assert site_report_mine('s3cret', '306900000001', '{"morning":false,"name":"Hacked","active":false}') @> '{"morning":false,"active":true}', 'own settings, but not whether it gets briefs at all';
  assert site_report_mine('s3cret', '306900000001', '{"morning_at":"99:99"}') ->> 'error' = 'bad_time', 'says what is wrong';
end $$;
reset role;
do $$ begin
  assert (select count(*) from salon_private.site_reports) = 1, 'samples of other days are not kept';
  assert salon_private.site_report_pref('306900000001') ->> 'name' = '' and (salon_private.site_report_pref('306900000002') ->> 'morning')::boolean, 'only their own, never the name';
end $$;
-- the admin's functions
set role anon;
do $$ declare q text; begin
  foreach q in array array['select site_reports_list()', 'select site_report_week()', 'select site_report_phones()', 'select site_report_phone_set(''306900000001'', ''{}'')', 'select site_report_send_now(''306900000001'', ''morning'')', 'select salon_private.site_report_tick()', 'select * from salon_private.site_reports'] loop
    begin execute q; exception when insufficient_privilege then continue; end; raise exception 'open to everyone: %', q;
  end loop;
end $$;
set role authenticated; set request.jwt.claims = '{"role":"authenticated","email":"ann@x.gr"}';
do $$ declare q text; begin
  foreach q in array array['select site_reports_list()', 'select site_report_week()', 'select site_report_phones()', 'select site_report_phone_set(''306900000001'', ''{}'')', 'select site_report_send_now(''306900000001'', ''morning'')'] loop
    begin execute q; exception when raise_exception then assert sqlerrm = 'not_admin', sqlerrm; continue; end; raise exception 'open to technicians: %', q;
  end loop;
end $$;
set request.jwt.claims = '{"role":"authenticated","email":"own@x.gr"}';
do $$ begin
  assert jsonb_array_length(site_reports_list()) = 1 and jsonb_array_length(site_reports_list('weekly')) = 0, 'list';
  assert (site_report_week() -> 'this') ? 'n', 'this week';
  assert site_report_phones() #>> '{1,last,status}' = 'sent', 'last send: ' || site_report_phones()::text;
  assert site_report_phone_set('306900000002', '{"name":" Μιχάλης ","active":true}') ->> 'name' = 'Μιχάλης', 'name';
end $$;
reset role;
select salon_private.site_report_tick();
\echo ok
