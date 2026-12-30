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
\echo FIND OK
