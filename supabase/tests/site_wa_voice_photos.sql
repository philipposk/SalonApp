-- Run on a scratch database with all migrations and the platform stubs. Stops at the first failure.
\set ON_ERROR_STOP 1
set search_path = salon, public, extensions;
update site_tryon_config set secret_hash = encode(sha256(convert_to('s3cret', 'UTF8')), 'hex');
insert into site_tryon_config (secret_hash) select encode(sha256(convert_to('s3cret', 'UTF8')), 'hex') where not exists (select 1 from site_tryon_config);
update site_settings set data = data || '{"whatsapp":{"clients":true}}';
insert into site_wa_log (phone, wa_id, role, body) values ('306900000001', 'adm1', 'user', '[audio]'), ('306900000001', 'adm2', 'user', 'typed');
set role anon; set request.jwt.claims = '{"role":"anon"}';
do $$
declare s text := 's3cret'; me text := '306900000002'; other text := '306900000003'; a jsonb; b jsonb; c jsonb; st jsonb;
begin
  a := site_wa_client_inbound(s, me, 'w1', '', 'text', 'typed first', 40, 500);
  b := site_wa_client_inbound(s, me, 'w2', '', 'media', '[audio]', 40, 500);
  st := site_wa_client_state(s, me, (a ->> 'log_id')::bigint);
  assert st -> 'newer' = '[]', 'a recording nobody has heard yet does not silence the message before it';
  assert not site_wa_client_heard('wrong', me, 'w2', 'x'), 'needs the secret';
  assert not site_wa_client_heard(s, other, 'w2', 'x'), 'another phone cannot rewrite it';
  assert not site_wa_client_heard(s, me, 'w1', 'x'), 'a typed message cannot be rewritten';
  assert site_wa_client_heard(s, me, 'w2', '🎤 hello'), 'heard';
  assert not site_wa_client_heard(s, me, 'w2', 'again'), 'only once';
  st := site_wa_client_state(s, me, (a ->> 'log_id')::bigint);
  assert st -> 'newer' = '["🎤 hello"]', 'newer';
  c := site_wa_client_inbound(s, me, 'w3', '', 'media', '[image] this one', 40, 500);
  assert site_wa_client_photos(s, me, (c ->> 'log_id')::bigint) = '[]', 'none yet';
  assert site_wa_client_heard(s, me, 'w3', null, 'M1'), 'photo';
  assert site_wa_client_photos(s, me, (c ->> 'log_id')::bigint) = '["M1"]', 'mine';
  assert site_wa_client_photos(s, me, (b ->> 'log_id')::bigint) = '[]', 'not one sent later';
  assert site_wa_client_photos(s, other, (c ->> 'log_id')::bigint) = '[]', 'not anyone else''s';
  assert site_wa_client_photos('wrong', me, (c ->> 'log_id')::bigint) = '[]', 'needs the secret';
  c := site_wa_client_inbound(s, me, 'w4', '', 'text', 'how much?', 40, 500);
  assert site_wa_client_state(s, me, (c ->> 'log_id')::bigint) -> 'history' -> 2 ->> 'body' = '[image] this one', 'the caption stays';
  assert site_wa_heard(s, '306900000001', 'adm1', '🎤 how many'), 'admin';
  assert not site_wa_heard(s, '306900000001', 'adm2', 'x') and not site_wa_heard('wrong', '306900000001', 'adm1', 'x'), 'admin typed';
  begin perform media_id from salon_private.site_wa_chat_log; raise exception 'readable'; exception when insufficient_privilege then null; end;
end $$;
reset role;
do $$ begin assert (select body from salon.site_wa_log where wa_id = 'adm1') = '🎤 how many'; end $$;
select 'VOICE OK';
