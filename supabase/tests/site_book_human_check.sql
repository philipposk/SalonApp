-- Run on a scratch database with all migrations and the auth/net/vault/cron stubs. Stops at the first failure.
\set ON_ERROR_STOP 1
set search_path = salon, public, extensions;
insert into site_tryon_config (secret_hash) select encode(sha256(convert_to('s3cret', 'UTF8')), 'hex') where not exists (select 1 from site_tryon_config);
update site_tryon_config set secret_hash = encode(sha256(convert_to('s3cret', 'UTF8')), 'hex');
-- open every day around the clock, so the test does not depend on when it runs
update site_settings set data = (data - 'push' - 'human_check' - 'verify_email') || jsonb_build_object('mail', '{"salon":false}'::jsonb, 'fully_booked', false, 'booking_window_days', 31, 'slot_step_minutes', 15,
  'hours', (select jsonb_agg('{"open":"00:00","close":"23:59"}'::jsonb) from generate_series(1, 7)));
update site_staff set hours = (select data -> 'hours' from site_settings where id = 1);
update site_services set duration = 30 where id = 'gel-nails';
insert into site_staff (id, slug, name, title, email, is_admin, listed) values ('hc-admin', 'hc-admin', 'Admin', 'x', 'hc-admin@x.gr', true, false);
create temp table t as select ((date_trunc('day', now() at time zone 'Europe/Athens') + interval '6 days') at time zone 'Europe/Athens') as far;
grant select on t to anon, authenticated;
truncate salon_private.site_book_conn;
create temp table r (k text primary key, v text); grant all on r to anon, authenticated;
create function pg_temp.r(p_k text) returns text language sql as $$ select v from r where k = p_k $$;
-- p_how: 'direct' = straight to the database, 'human' / 'bot' = through the website with that verdict
create function pg_temp.try(p_how text, p_hours numeric, p_phone text, p_email text default '', p_ip text default '203.0.113.7', p_flag text default null) returns text language plpgsql as $$
declare v uuid;
begin
  if p_flag is not null then perform set_config(p_flag, '1', true); end if;
  if p_how = 'direct' then
    select id into v from salon.site_book('{gel-nails}', null, (select far from t) + make_interval(mins => (p_hours * 60)::int), 'Some Client', p_phone, p_email, '');
  else
    select id into v from salon.site_book_web('s3cret', p_ip, p_how = 'human', p_how, false, '{gel-nails}', null, (select far from t) + make_interval(mins => (p_hours * 60)::int), 'Some Client', p_phone, p_email, '');
  end if;
  return case when v is null then 'none' else 'ok' end;
exception when others then return sqlerrm;
end $$;

-- the server secret is needed
set role anon; set request.jwt.claims = '{"role":"anon"}';
do $$ declare e text; begin
  begin perform salon.site_book_web('wrong', '203.0.113.7', true, 'human', false, '{gel-nails}', null, (select far from t), 'Some Client', '6911220001', '', ''); e := 'ran';
  exception when others then e := sqlerrm; end;
  assert e = 'forbidden', 'no secret, no booking: ' || e;
end $$;

-- switched off: everything books as before, verdicts are only counted, the limits count the visitor's own address
insert into r values ('a', pg_temp.try('direct', 1, '6911220001')), ('b', pg_temp.try('bot', 2, '6911220002')), ('c', pg_temp.try('human', 3, '6911220003', '', '203.0.113.8'));
reset role;
do $$ begin
  assert (pg_temp.r('a'), pg_temp.r('b'), pg_temp.r('c')) = ('ok', 'ok', 'ok'), 'off: all three book: ' || pg_temp.r('a') || ' ' || pg_temp.r('b') || ' ' || pg_temp.r('c');
  assert (select count(*) = 1 from salon_private.site_book_checks where verdict = 'bot' and not passed), 'the failed check is counted';
  assert (select count(*) = 1 from salon_private.site_book_checks where verdict = 'human' and passed), 'the passed check is counted';
  assert (select count(distinct conn) = 2 and count(*) filter (where conn is null) = 1 from salon_private.site_book_conn), 'two visitors through the website are two connections';
end $$;

-- switched on (each request is its own statement, as on the live site)
update site_settings set data = data || '{"human_check": true}' where id = 1;
truncate r;
set role anon; set request.jwt.claims = '{"role":"anon"}';
insert into r values ('a', pg_temp.try('direct', 4, '6911220004'));
insert into r values ('b', pg_temp.try('bot', 4, '6911220004'));
insert into r values ('c', pg_temp.try('human', 4, '6911220004'));
insert into r values ('d', pg_temp.try('direct', 5, '6911220005'));
insert into r values ('m', pg_temp.try('direct', 6, '6911220006', '', '', 'salon.rescheduling'));
insert into r values ('w', pg_temp.try('direct', 7, '6911220007', '', '', 'salon.wa_client'));
set role authenticated; set request.jwt.claims = '{"role":"authenticated","email":"client@x.gr"}';
insert into r values ('coded', pg_temp.try('direct', 8, '6911220008', 'Client@x.gr'));
insert into r values ('coded_web', pg_temp.try('bot', 9, '6911220009', 'client@x.gr'));
insert into r values ('not_coded', pg_temp.try('direct', 10, '6911220010', 'other@x.gr'));
set request.jwt.claims = '{"role":"authenticated","email":"hc-admin@x.gr"}';
insert into r values ('team', pg_temp.try('direct', 11, '6911220011'));
reset role;
do $$ begin
  assert pg_temp.r('a') = 'need_code', 'on: straight to the database asks for the code: ' || pg_temp.r('a');
  assert pg_temp.r('b') = 'need_code', 'on: a failed check asks for the code: ' || pg_temp.r('b');
  assert pg_temp.r('c') = 'ok', 'on: a passed check books: ' || pg_temp.r('c');
  assert pg_temp.r('d') = 'need_code', 'a passed check does not carry over to the next request: ' || pg_temp.r('d');
  assert (pg_temp.r('m'), pg_temp.r('w')) = ('ok', 'ok'), 'moves and the WhatsApp assistant are not asked: ' || pg_temp.r('m') || ' ' || pg_temp.r('w');
  assert (pg_temp.r('coded'), pg_temp.r('coded_web')) = ('ok', 'ok'), 'the emailed code is enough: ' || pg_temp.r('coded') || ' ' || pg_temp.r('coded_web');
  assert pg_temp.r('not_coded') = 'need_code', 'a code for another address is not: ' || pg_temp.r('not_coded');
  assert pg_temp.r('team') = 'ok', 'the team is never asked: ' || pg_temp.r('team');
  assert not has_table_privilege('anon', 'salon_private.site_book_checks', 'select') and not has_table_privilege('authenticated', 'salon_private.site_book_checks', 'select'), 'the counts are private';
end $$;
