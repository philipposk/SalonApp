-- Run on a scratch database with all migrations and the platform stubs. Stops at the first failure.
\set ON_ERROR_STOP 1
set search_path = salon, public, extensions;
update site_tryon_config set secret_hash = encode(sha256(convert_to('s3cret', 'UTF8')), 'hex');
insert into site_tryon_config (secret_hash) select encode(sha256(convert_to('s3cret', 'UTF8')), 'hex') where not exists (select 1 from site_tryon_config);
alter table net._http_response add column if not exists headers jsonb, add column if not exists created timestamptz default now(), add column if not exists error_msg text;
create table if not exists net.calls (id bigserial, url text, body jsonb, params jsonb);
create or replace function net.http_post(url text, body jsonb default '{}', params jsonb default '{}', headers jsonb default '{}', timeout_milliseconds int default 5000) returns bigint language sql as $$ insert into net.calls (url, body) values (url, body) returning id $$;
create or replace function net.http_get(url text, params jsonb default '{}', headers jsonb default '{}', timeout_milliseconds int default 5000) returns bigint language sql as $$ insert into net.calls (url, params) values (url, params) returning id $$;
delete from vault.decrypted_secrets;
insert into vault.decrypted_secrets (name, decrypted_secret) values ('resend_api_key', 'k'), ('budgetsms_username', 'u'), ('budgetsms_userid', '1'), ('budgetsms_handle', 'h');
create function pg_temp.st(p text) returns salon_private.site_services language sql as $$ select * from salon_private.site_services where id = p $$;
create function pg_temp.notes() returns text language sql as $$ select string_agg(service || ' ' || kind, ', ' order by id) from salon_private.site_service_notes $$;
create function pg_temp.mails() returns bigint language sql as $$ select count(*) from net.calls where url like '%resend%' $$;
create function pg_temp.answer(p_code int) returns void language sql as $$ insert into net._http_response (id, status_code, content) select request_id, p_code, '' from salon_private.site_service_notes where request_id is not null $$;
create function pg_temp.back(p interval) returns void language sql as $$ update salon_private.site_services set down_told_at = down_told_at - p, low_told_at = low_told_at - p, fail_from = fail_from - p $$;

-- Nobody to tell: nothing is written.
select site_service_report('s3cret', 'claude', false, 'money'); select salon_private.site_service_tick();
do $$ begin assert (pg_temp.st('claude')).down; assert pg_temp.notes() is null; end $$;
insert into salon_private.site_service_to (email, phone) values ('owner@example.com', '306900000001');

do $$
declare j jsonb; n int;
begin
  begin perform site_service_report('wrong', 'claude', false, 'money'); assert false; exception when others then assert sqlerrm = 'unauthorized', sqlerrm; end;
  begin perform site_service_claim('wrong'); assert false; exception when others then assert sqlerrm = 'unauthorized', sqlerrm; end;
  begin perform site_service_report('s3cret', 'email', false, 'key'); assert false; exception when others then assert sqlerrm = 'bad_value', sqlerrm; end;

  -- No money: told once, by email, with where to fix it.
  perform salon_private.site_service_tick(); perform salon_private.site_service_tick();
  assert pg_temp.notes() = 'claude down', pg_temp.notes(); assert pg_temp.mails() = 1, 'one email';
  assert (select body #>> '{to,0}' = 'owner@example.com' and body ->> 'text' like '%platform.claude.com%' from net.calls where url like '%resend%'), 'to the right person';
  perform pg_temp.answer(200); perform salon_private.site_service_tick();
  assert (select via = 'email' and sent_at is not null from salon_private.site_service_notes), 'sent';
  for n in 1..5 loop perform site_service_report('s3cret', 'claude', false, 'money'); perform salon_private.site_service_tick(); end loop;
  assert pg_temp.mails() = 1, 'not again for the same thing';
  perform pg_temp.back('3 days 1 hour'); perform salon_private.site_service_tick(); perform salon_private.site_service_tick();
  assert pg_temp.notes() = 'claude down, claude still', pg_temp.notes();
  perform pg_temp.back('9 days'); perform salon_private.site_service_tick();
  assert pg_temp.notes() = 'claude down, claude still', 'one reminder only';
  perform site_service_report('s3cret', 'claude', true); perform salon_private.site_service_tick(); perform salon_private.site_service_tick();
  assert pg_temp.notes() like '%claude ok' and length(pg_temp.notes()) < 45, pg_temp.notes();

  -- A passing fault is not worth a word; three in a row over ten minutes is.
  truncate salon_private.site_service_notes;
  perform site_service_report('s3cret', 'voice', false) from generate_series(1, 5); perform salon_private.site_service_tick();
  assert not (pg_temp.st('voice')).down, 'five at the same moment';
  update salon_private.site_services set fail_from = fail_from - interval '11 minutes' where id = 'voice';
  perform site_service_report('s3cret', 'voice', false); perform salon_private.site_service_tick();
  assert pg_temp.notes() = 'voice down', pg_temp.notes();
  perform site_service_report('s3cret', 'voice', true); perform salon_private.site_service_tick();
  perform site_service_report('s3cret', 'voice', false, 'key'); perform salon_private.site_service_tick();
  assert pg_temp.notes() !~ 'voice down.*voice down', 'on and off again within a day is not told again';
  perform site_service_report('s3cret', 'voice', true); perform salon_private.site_service_tick();

  -- OpenRouter: the website is asked once a day, and low is told once a week.
  truncate salon_private.site_service_notes;
  assert (select count(*) from net.calls where url like '%/api/services') > 0, 'asked';
  j := site_service_claim('s3cret'); assert j ->> 'openrouter' = 'true', j::text;
  j := site_service_claim('s3cret'); assert j ->> 'openrouter' = 'false', 'once a day';
  perform site_service_report('s3cret', 'openrouter', true, 'other', 2.5); perform salon_private.site_service_tick();
  perform site_service_report('s3cret', 'openrouter', true); perform salon_private.site_service_tick();
  assert pg_temp.notes() = 'openrouter low', pg_temp.notes();
  assert (select body like '%2.50 δολάρια%' from salon_private.site_service_notes), 'the amount';
  perform site_service_report('s3cret', 'openrouter', true, 'other', 0); perform salon_private.site_service_tick();
  assert pg_temp.notes() like '%openrouter down', pg_temp.notes();
  perform site_service_report('s3cret', 'openrouter', true, 'other', 20); perform salon_private.site_service_tick();
  assert pg_temp.notes() like '%openrouter ok' and not (pg_temp.st('openrouter')).low, pg_temp.notes();
end $$;

-- Email out of quota: email can't say it, so WhatsApp does, only while the person's window is open.
truncate salon_private.site_service_notes; truncate net.calls;
insert into net._http_response (id, status_code, content, headers) values (900001, 200, '', '{"x-resend-daily-quota":"100","x-resend-monthly-quota":"500"}');
do $$
declare j jsonb;
begin
  perform salon_private.site_service_tick();
  assert pg_temp.notes() = 'email down', pg_temp.notes();
  j := site_service_claim('s3cret'); assert j -> 'notes' = '[]', 'email is tried first';
  perform pg_temp.answer(429); perform salon_private.site_service_tick();
  j := site_service_claim('s3cret'); assert j -> 'notes' = '[]', 'window closed';
  insert into site_wa_log (phone, wa_id, role, body) values ('306900000001', 'x1', 'user', 'hi');
  perform salon_private.site_service_tick();
  j := site_service_claim('s3cret'); assert j #>> '{notes,0,phone}' = '306900000001' and j #>> '{notes,0,body}' like '%Resend%', j::text;
  assert site_service_claim('s3cret') -> 'notes' = '[]', 'handed out once';
  perform site_service_unsent('s3cret', (j #>> '{notes,0,id}')::bigint);
  assert site_service_claim('s3cret') -> 'notes' = '[]', 'refused by WhatsApp: only email from now on';
  -- 80 of 100: running low; a reading from yesterday says nothing about today
  update net._http_response set headers = '{"x-resend-daily-quota":"85"}' where id = 900001;
  perform salon_private.site_service_tick();
  assert pg_temp.notes() = 'email ok', pg_temp.notes(); assert (pg_temp.st('email')).low;
  update net._http_response set created = now() - interval '1 day' where id = 900001;
  perform salon_private.site_service_tick();
  assert not (pg_temp.st('email')).low;
end $$;

-- A send Resend refused for its daily limit: today it counts, one left over from an earlier day doesn't.
truncate salon_private.site_service_notes;
update salon_private.site_services set told = 'ok', down_told_at = null where id = 'email';
insert into site_mail (kind, to_email, subject, html, sent_at, status, error, created_at) values ('salon_new', 'a@x.gr', 's', 'h', date_trunc('day', now(), 'UTC') - interval '1 minute', 429, 'daily_quota_exceeded', now() - interval '1 day'),
  ('confirm', 'a@x.gr', 's', 'h', null, null, 'daily_quota_exceeded', now() - interval '1 day');
update site_mail set send_after = date_trunc('day', now(), 'UTC') + interval '30 minutes' where to_email = 'a@x.gr';
select salon_private.site_service_tick();
do $$ begin assert pg_temp.notes() is null, pg_temp.notes(); end $$;
update site_mail set sent_at = now() where to_email = 'a@x.gr' and status = 429;
select salon_private.site_service_tick();
do $$ begin assert pg_temp.notes() = 'email down', pg_temp.notes(); end $$;
delete from site_mail where to_email = 'a@x.gr';
select salon_private.site_service_tick();
do $$ begin assert pg_temp.notes() like '%email ok', pg_temp.notes(); end $$;

-- WhatsApp: payment refused in a delivery report, then a delivered message.
truncate salon_private.site_service_notes;
do $$
begin
  insert into salon_private.site_wa_delivery (wa_id, status, error, at) values ('d0', 'delivered', null, now() - interval '3 hours'), ('d1', 'failed', '131026 Undeliverable', now() - interval '2 hours');
  perform salon_private.site_service_tick(); assert pg_temp.notes() is null, 'one person''s phone is not our problem';
  insert into salon_private.site_wa_delivery (wa_id, status, error, at) values ('d2', 'failed', '131042 payment', now() - interval '1 hour');
  perform salon_private.site_service_tick(); perform salon_private.site_service_tick(); assert pg_temp.notes() = 'whatsapp down', pg_temp.notes();
  insert into salon_private.site_wa_delivery (wa_id, status, at) values ('d3', 'delivered', clock_timestamp() + interval '1 second');
  perform salon_private.site_service_tick(); perform salon_private.site_service_tick(); assert pg_temp.notes() like '%whatsapp ok', pg_temp.notes();
  truncate salon_private.site_service_notes;
  insert into salon_private.site_wa_delivery (wa_id, status) select 'm' || g, 'read' from generate_series(1, 800) g;
  perform salon_private.site_service_tick(); assert pg_temp.notes() = 'whatsapp low', pg_temp.notes();

  -- SMS: asked only while it is switched on.
  truncate salon_private.site_service_notes;
  assert not exists (select 1 from net.calls where url like '%budgetsms%'), 'off: not asked';
  update site_settings set data = data || '{"whatsapp":{"bookings":true,"sms":true}}' where id = 1;
  perform salon_private.site_service_tick(); perform salon_private.site_service_tick();
  assert (select count(*) from net.calls where url like '%budgetsms%') = 1, 'once a day';
  insert into net._http_response (id, status_code, content) select request_id, 200, 'OK 0.00000' from salon_private.site_services where id = 'sms';
  perform salon_private.site_service_tick(); assert pg_temp.notes() = 'sms down', pg_temp.notes();
  update site_settings set data = data || '{"whatsapp":{"bookings":true,"sms":false}}' where id = 1;
  perform salon_private.site_service_tick(); perform salon_private.site_service_tick(); assert pg_temp.notes() = 'sms down', 'switched off: silence';
end $$;
set role anon;
do $$ begin perform salon_private.site_service_tick(); raise exception 'open'; exception when insufficient_privilege then null; end $$;
reset role;
select 'SERVICES OK';
