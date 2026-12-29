-- Run on a scratch database with all migrations and the auth/net/vault/cron stubs. Stops at the first failure.
\set ON_ERROR_STOP 1
set search_path = salon, public, extensions;
update site_settings set data = (data - 'push') || jsonb_build_object('mail', '{"salon":false}'::jsonb, 'fully_booked', false, 'booking_window_days', 31, 'slot_step_minutes', 15,
  'hours', (select jsonb_agg('{"open":"00:00","close":"23:59"}'::jsonb) from generate_series(1, 7)));
update site_staff set hours = (select data -> 'hours' from site_settings where id = 1);
update site_services set duration = 30 where id = 'gel-nails';
delete from site_staff where id = 'owner';
insert into site_staff (id, slug, name, title, email, is_admin, listed) values ('owner', 'owner-x', 'Own', 'x', 'own@x.gr', true, false), ('shared', 'shared-x', 'Admin', 'x', 'shared@x.gr', true, false), ('tech', 'tech-x', 'Tech', 'x', 'tech@x.gr', false, false);
create temp table keys (who text, j jsonb); grant all on keys to anon, authenticated;
create temp table t as select ((date_trunc('day', now() at time zone 'Europe/Athens') + interval '3 days 10 hours') at time zone 'Europe/Athens') as at;
select site_book('{gel-nails}', null, (select at from t), 'Zoe Papadopoulou', '6911223344', 'zoe@secret.gr', '');

-- only admins connect a device
set role anon; set request.jwt.claims = '{"role":"anon"}';
do $$ begin
  begin perform salon.site_widget_connect(); assert false; exception when insufficient_privilege then null; end;
  assert salon.site_widget_data('nope') is null and salon.site_widget_data(null) is null and salon.site_widget_data('') is null, 'no key, nothing';
end $$;
set role authenticated; set request.jwt.claims = '{"role":"authenticated","email":"tech@x.gr"}';
do $$ begin begin perform salon.site_widget_connect(); assert false, 'connected'; exception when others then assert sqlerrm = 'forbidden', sqlerrm; end; end $$;
set request.jwt.claims = '{"role":"authenticated","email":"shared@x.gr"}';
insert into keys select 'shared', salon.site_widget_connect('el');
set request.jwt.claims = '{"role":"authenticated","email":"own@x.gr"}';
insert into keys select 'owner', salon.site_widget_connect('xx');
do $$ begin
  begin perform salon.site_widget_set((select (j ->> 'id')::uuid from keys where who = 'owner'), '{"staff_id":"x"}'); assert false; exception when others then assert sqlerrm = 'bad_value', sqlerrm; end;
  assert jsonb_array_length(salon.site_widget_state()) = 2, 'the owner sees every device';
end $$;
set request.jwt.claims = '{"role":"authenticated","email":"shared@x.gr"}';
do $$ begin
  assert jsonb_array_length(salon.site_widget_state()) = 1, 'others only their own';
  begin perform salon.site_widget_set((select (j ->> 'id')::uuid from keys where who = 'owner'), '{"names":true}'); assert false; exception when others then assert sqlerrm = 'not_found', sqlerrm; end;
  perform salon.site_widget_remove((select (j ->> 'id')::uuid from keys where who = 'owner'));
end $$;

-- what the key reads: no names, amounts, phones or emails until switched on
set role anon; set request.jwt.claims = '{"role":"anon"}';
do $$ declare d jsonb; begin
  assert salon.site_widget_data((select j ->> 'key' from keys where who = 'owner')) is not null, 'not removed by another login';
  d := salon.site_widget_data((select j ->> 'key' from keys where who = 'shared'));
  assert d ->> 'lang' = 'el' and jsonb_array_length(d -> 'week') = 7 and jsonb_array_length(d -> 'visits') = 7, d::text;
  assert (d #>> '{week,3,n}')::int = 1 and not d ? 'value' and d::text !~* 'zoe|papadop|6911223344|secret', d::text;
end $$;
reset role;
do $$ declare d jsonb; at timestamptz := (select t.at from t); begin
  d := salon_private.site_widget_numbers(true, true, at - interval '1 hour');
  assert d #>> '{next,0,client}' = 'Zoe' and d #>> '{next,0,time}' = '10:00' and (d ->> 'n')::int = 1 and d ? 'value' and d::text !~* 'papadop|6911223344|secret', d::text;
  assert jsonb_array_length(salon_private.site_widget_numbers(true, true, at + interval '1 minute') -> 'next') = 0, 'started: no longer next';
  -- closed on the day before: the next day with work is shown
  update site_settings set data = jsonb_set(data, array['hours', extract(dow from (at - interval '1 day') at time zone 'Europe/Athens')::int::text], 'null');
  d := salon_private.site_widget_numbers(false, false, at - interval '1 day');
  assert (d ->> 'day')::date = (at at time zone 'Europe/Athens')::date and d ->> 'day' <> d ->> 'today' and jsonb_array_length(d -> 'next') = 1, d::text;
end $$;

-- a key stops with its login, after 60 quiet days, and when removed
do $$ declare k text := (select j ->> 'key' from keys where who = 'shared'); begin
  assert not exists (select 1 from salon_private.site_widget_devices where key_hash = k), 'only the hash is kept';
  update site_staff set is_admin = false where id = 'shared'; assert salon.site_widget_data(k) is null, 'no longer admin';
  update site_staff set is_admin = true where id = 'shared'; assert salon.site_widget_data(k) is not null;
  update salon_private.site_widget_devices set seen_at = now() - interval '61 days'; assert salon.site_widget_data(k) is null, 'too old';
  update salon_private.site_widget_devices set seen_at = now() - interval '2 days'; assert salon.site_widget_data(k) is not null;
  assert (select min(seen_at) from salon_private.site_widget_devices) < now() - interval '1 day' and (select max(seen_at) from salon_private.site_widget_devices) > now() - interval '1 minute', 'use keeps it alive';
  perform set_config('request.jwt.claims', '{"role":"authenticated","email":"shared@x.gr"}', true);
  perform salon.site_widget_remove((select (j ->> 'id')::uuid from keys where who = 'shared'));
  assert salon.site_widget_data(k) is null, 'removed';
end $$;
select 'widgets ok';
