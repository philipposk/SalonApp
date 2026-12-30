-- Run on a scratch database with all migrations and the platform stubs. Stops at the first failure.
\set ON_ERROR_STOP 1
set search_path = salon, public, extensions;
update site_tryon_config set secret_hash = encode(sha256(convert_to('s3cret', 'UTF8')), 'hex');
insert into site_tryon_config (secret_hash) select encode(sha256(convert_to('s3cret', 'UTF8')), 'hex') where not exists (select 1 from site_tryon_config);
update site_settings set data = data - 'whatsapp';
insert into site_bookings (id, staff_id, service_ids, service_names, starts_at, ends_at, status, customer_name, customer_phone, customer_email, notes) values
  ('00000000-0000-0000-0000-0000000000a1', 'emily', '{gel-nails}', 'up', now() + interval '3 days', now() + interval '3 days 1 hour', 'confirmed', 'Private Name', '690 000 0002', 'Me@X.gr ', 'private note'),
  ('00000000-0000-0000-0000-0000000000a2', 'emily', '{gel-nails}', 'old', now() - interval '9 days', now() - interval '9 days' + interval '1 hour', 'done', 'Private Name', '+30 6900000002', null, null),
  ('00000000-0000-0000-0000-0000000000a3', 'emily', '{gel-nails}', 'gone', now() + interval '4 days', now() + interval '4 days 1 hour', 'cancelled', 'x', '6900000002', null, null),
  ('00000000-0000-0000-0000-0000000000b1', 'emily', '{gel-nails}', 'other', now() + interval '5 days', now() + interval '5 days 1 hour', 'confirmed', 'x', '6900000099', 'other@x.gr', null);
create temp table kv (k text); grant all on kv to anon;

set role anon; set request.jwt.claims = '{"role":"anon"}';
do $$ begin
  assert site_wa_client_link('s3cret', '306900000002') ->> 'error' = 'off', 'closed while the switch is off';
  begin perform 1 from salon_private.site_find_links; raise exception 'readable'; exception when insufficient_privilege then null; end;
  begin perform salon_private.site_find_rows('306900000002', ''); raise exception 'callable'; exception when insufficient_privilege then null; end;
end $$;
reset role;
update site_settings set data = data || '{"whatsapp":{"clients":true}}';
set role anon;
do $$
declare s text := 's3cret'; me text := '306900000002'; k1 text; k2 text; j jsonb; i int;
begin
  assert site_wa_client_link('wrong', me) ->> 'error' = 'off', 'needs the secret';
  assert site_wa_client_link(s, '306900000055') ->> 'error' = 'none', 'nothing on this number';
  k1 := site_wa_client_link(s, me) ->> 'key'; k2 := site_wa_client_link(s, me) ->> 'key';
  assert k1 ~ '^[0-9a-f]{32}$' and k1 <> k2, 'keys';
  assert site_find_open(s, k1) is null, 'an earlier link stops';
  assert site_find_open('wrong', k2) is null, 'open needs the secret';
  j := site_find_open(s, k2);
  assert jsonb_array_length(j -> 'upcoming') = 1 and j #>> '{upcoming,0,services}' = 'up' and length(j #>> '{upcoming,0,manage_token}') = 32, 'my upcoming';
  assert jsonb_array_length(j -> 'past') = 1 and j #>> '{past,0,services}' = 'old', 'my past';
  assert j::text !~ 'Private|private|other|gone|@', 'nothing else in it';
  assert site_find_open(s, k2) is null, 'opens once';
  assert site_find_open(s, '') is null and site_find_open(s, null) is null, 'empty key';
  insert into kv values (site_wa_client_link(s, me) ->> 'key');
  perform site_wa_client_link(s, me);
  assert site_wa_client_link(s, me) ->> 'error' = 'too_many', 'at most 4 in 15 minutes';
  -- email
  j := site_find_email(s, 'ME@x.gr');
  assert jsonb_array_length(j -> 'upcoming') = 1 and jsonb_array_length(j -> 'past') = 0, 'only what has this address';
  assert site_find_email('wrong', 'me@x.gr') is null and site_find_email(s, '') is null, 'email needs both';
  assert site_find_email(s, '%@x.gr') = '{"past": [], "upcoming": []}', 'no patterns';
  for i in 1..5 loop assert site_find_try(s, 'me@x.gr', '1.1.1.1'), 'five tries'; end loop;
  assert not site_find_try(s, ' ME@x.gr', '2.2.2.2'), 'a sixth is refused, from anywhere';
  for i in 1..15 loop assert site_find_try(s, 'a' || i || '@x.gr', '1.1.1.1'), 'other addresses'; end loop;
  assert not site_find_try(s, 'b@x.gr', '1.1.1.1'), 'twenty an hour from one connection';
end $$;
reset role;
do $$ declare k text; begin
  assert not exists (select 1 from salon_private.site_find_links l join kv on l.key_hash = kv.k), 'only a hash is stored';
  k := salon.site_wa_client_link('s3cret', '306900000002') ->> 'key'; assert k is null;
  delete from salon_private.site_find_links;
  k := salon.site_wa_client_link('s3cret', '306900000002') ->> 'key';
  update salon_private.site_find_links set expires_at = now() - interval '1 second';
  assert salon.site_find_open('s3cret', k) is null, 'expired';
end $$;
-- by SMS: only while SMS are on, only for an upcoming booking without an email, and never saying which
insert into vault.decrypted_secrets (name, decrypted_secret) select * from (values ('budgetsms_username', 'u'), ('budgetsms_userid', '1'), ('budgetsms_handle', 'h')) v(n, s) where not exists (select 1 from vault.decrypted_secrets where name = n);
update site_bookings set customer_phone = '6900000003' where id = '00000000-0000-0000-0000-0000000000a1';
insert into site_bookings (id, staff_id, service_ids, service_names, starts_at, ends_at, status, customer_name, customer_phone) values
  ('00000000-0000-0000-0000-0000000000c1', 'emily', '{gel-nails}', 'sms', now() + interval '6 days', now() + interval '6 days 1 hour', 'confirmed', 'x', '690 000 0004');
create function pg_temp.sms() returns bigint language sql as $$ select count(*) from net.calls where url like '%budgetsms%' $$;
do $$ declare k text; m text; begin
  assert salon.site_find_sms('s3cret', '6900000004', '1') = 'off', 'SMS off';
  update salon.site_settings set data = jsonb_set(data, '{whatsapp}', '{"bookings":true,"sms":true}');
  assert salon.site_find_sms('wrong', '6900000004', '1') = 'off' and salon.site_find_sms('s3cret', '2130990353', '1') = 'bad_phone' and salon.site_find_sms('s3cret', '+447911123456', '1') = 'bad_phone', 'secret, Greek mobiles only';
  assert salon.site_find_sms('s3cret', '6900000003', '1') = 'ok' and salon.site_find_sms('s3cret', '6900000055', '1') = 'ok' and pg_temp.sms() = 0, 'has an email, or no booking: same answer, no SMS';
  assert salon.site_find_sms('s3cret', '+30 690 000 0004', '1') = 'ok' and pg_temp.sms() = 1, 'sent';
  select params ->> 'msg' into m from net.calls where url like '%budgetsms%'; k := substring(m from '#k=([0-9a-f]{32})$');
  assert length(m) <= 160 and k is not null and (select params ->> 'to' from net.calls where url like '%budgetsms%') = '306900000004', m;
  assert salon.site_find_open('s3cret', k) #>> '{upcoming,0,services}' = 'sms' and salon.site_find_open('s3cret', k) is null, 'opens once';
  assert salon.site_find_sms('s3cret', '6900000004', '1') = 'ok' and salon.site_find_sms('s3cret', '6900000004', '1') = 'ok' and pg_temp.sms() = 2, 'two a day for a phone';
  assert salon.site_find_sms('s3cret', '6900000004', '1') = 'ok' and salon.site_find_sms('s3cret', '6900000004', '1') = 'too_many' and salon.site_find_sms('s3cret', '6900000004', '2') = 'ok', 'six an hour from one connection';
end $$;
-- the private link of one booking ends a day after it
insert into salon_private.site_short_links (code, booking_id) values ('abcdefghjk', '00000000-0000-0000-0000-0000000000c1');
do $$ declare b salon.site_bookings; begin
  select * into b from salon.site_bookings where id = '00000000-0000-0000-0000-0000000000c1';
  assert salon.site_short_link('abcdefghjk') ->> 'token' = b.manage_token and (select count(*) from salon.site_lookup_full(b.id, b.manage_token)) = 1, 'before';
  update salon.site_bookings set starts_at = now() - interval '25 hours', ends_at = now() - interval '24 hours' where id = b.id;
  assert salon.site_short_link('abcdefghjk') is null and (select count(*) from salon.site_lookup_full(b.id, b.manage_token)) + (select count(*) from salon.site_lookup(b.id, b.manage_token)) = 0, 'after';
end $$;
\echo FIND OK
