-- Run on a scratch database with all migrations and the auth/net/vault/cron stubs. Stops at the first failure.
\set ON_ERROR_STOP 1
set search_path = salon, public, extensions;
update site_tryon_config set secret_hash = encode(sha256(convert_to('s3cret', 'UTF8')), 'hex');
insert into site_tryon_config (secret_hash) select encode(sha256(convert_to('s3cret', 'UTF8')), 'hex') where not exists (select 1 from site_tryon_config);
update site_settings set data = (data - 'whatsapp') || '{"mail":{"salon":false},"phone":"210","fully_booked": false, "booking_window_days": 31, "slot_step_minutes": 15, "hours": [null,{"open":"09:00","close":"21:00"},{"open":"09:00","close":"21:00"},{"open":"09:00","close":"21:00"},{"open":"09:00","close":"21:00"},{"open":"09:00","close":"21:00"},{"open":"09:00","close":"17:00"}]}';
update site_staff set hours = (select data -> 'hours' from site_settings where id = 1);
update site_services set duration = 30 where id = 'gel-nails';
insert into site_staff (id, slug, name, title, email, is_admin, listed) values ('own', 'own', 'Own', 'x', 'own@x.gr', true, false);
insert into vault.decrypted_secrets (name, decrypted_secret) select 'resend_api_key', 'k' where not exists (select 1 from vault.decrypted_secrets where name = 'resend_api_key');
create temp table t as select ((date_trunc('week', now() at time zone 'Europe/Athens') + interval '7 days') at time zone 'Europe/Athens') as monday;
grant select on t to anon, authenticated;
create function pg_temp.wa(p_phone text) returns text language sql security definer as $$
  select string_agg(kind || ':' || channel, ',' order by id) from salon.site_mail where to_phone = p_phone $$;
create function pg_temp.book(p_hours int, p_name text, p_phone text, p_email text) returns uuid language sql as $$
  select id from salon.site_book('{gel-nails}', null, (select monday from t) + make_interval(hours => p_hours), p_name, p_phone, p_email, '') $$;

-- switched off: nothing on WhatsApp, email as before
set role anon; set request.jwt.claims = '{"role":"anon"}';
select pg_temp.book(10, 'Off Nomail', '6911223310', '');
select pg_temp.book(10, 'Off Mail', '6911223319', 'off@x.gr');
reset role;
do $$ begin
  assert not exists (select 1 from site_mail where channel = 'whatsapp' or to_phone is not null), 'off';
  assert (select count(*) from site_mail where to_email = 'off@x.gr') = 3, 'email: confirm, r24, r2';
  assert (select bool_and(html like '%/book/manage?id=%') from site_mail where to_email = 'off@x.gr'), 'every email has the change link';
end $$;

update site_settings set data = data || '{"whatsapp":{"bookings":true}}';
do $$ begin
  perform salon_private.site_mail_flush();
  assert not exists (select 1 from site_mail where channel = 'whatsapp'), 'turning it on messages nobody already booked';
end $$;
set role anon;
select pg_temp.book(11, 'Maria Pappa', '691 122 3311', '');
select pg_temp.book(11, 'Both Given', '+30 6911223312', 'both@x.gr');
select pg_temp.book(12, 'Land Line', '2101234567', '');
select pg_temp.book(12, 'John Smith', '+447911123456', '');
reset role;
do $$ declare w jsonb; begin
  assert pg_temp.wa('306911223311') = 'confirm:whatsapp,r24:whatsapp', 'no email: WhatsApp, got ' || coalesce(pg_temp.wa('306911223311'), '-');
  assert pg_temp.wa('306911223312') = 'confirm:email,r24:email', 'both: email only';
  assert not exists (select 1 from site_mail where to_phone = '302101234567'), 'landline';
  select wa into w from site_mail where to_phone = '306911223311' and kind = 'confirm';
  assert w ->> 'template' = 'booking_confirmed' and w ->> 'lang' = 'el' and w ->> 'key' ~ '^[0-9a-f]{64}$' and jsonb_array_length(w -> 'params') = 3, w::text;
  assert (select wa ->> 'lang' from site_mail where to_phone = '447911123456' limit 1) = 'en', 'foreign number: English';
  assert exists (select 1 from net.calls where url like '%/api/whatsapp/notify'), 'website woken';
  assert not exists (select 1 from net.calls where url like '%resend%' and body::text like '%"to": [""]%'), 'no empty email';
end $$;

-- typed in by the salon: no WhatsApp
set role authenticated; set request.jwt.claims = '{"role":"authenticated","email":"own@x.gr"}';
select id from site_admin_book('{gel-nails}', (select id from site_staff where active and listed order by id limit 1), (select monday from t) + interval '15 hours', 'Typed In', '6911223313', '', '');
reset role;
do $$ begin assert pg_temp.wa('306911223313') is null, 'salon booking'; end $$;

-- sending: once each, reminders wait, results and reports
set role anon; set request.jwt.claims = '{"role":"anon"}';
do $$ begin perform site_wa_notify_claim('wrong'); raise exception 'open'; exception when others then assert sqlerrm = 'unauthorized', sqlerrm; end $$;
create temp table c1 as select * from site_wa_notify_claim('s3cret');
do $$ begin
  assert (select count(*) from c1) = 2, 'two due';
  assert (select count(*) from site_wa_notify_claim('s3cret')) = 0, 'not handed out twice';
end $$;
select site_wa_delivery_set('s3cret', 'w2', 'failed', '131026 Undeliverable'); -- the report overtakes the result
select site_wa_notify_result('s3cret', id, case phone when '306911223311' then 'w1' else 'w2' end) from c1;
select site_wa_delivery_set('s3cret', 'w1', 'delivered'), site_wa_delivery_set('s3cret', 'w1', 'sent');
reset role;
do $$ begin
  assert (select status = 200 and delivered_at is not null from site_mail where wa_id = 'w1'), 'delivered';
  assert (select status = 400 and error like '131026%' from site_mail where wa_id = 'w2'), 'failed';
  assert (select status from salon_private.site_wa_delivery where wa_id = 'w1') = 'delivered', 'never back';
end $$;
set role authenticated; set request.jwt.claims = '{"role":"authenticated","email":"own@x.gr"}';
do $$ begin assert jsonb_array_length(site_wa_notify_failed()) = 1 and site_wa_notify_failed() -> 0 ->> 'name' = 'John Smith', site_wa_notify_failed()::text; end $$;
reset role; set role anon; set request.jwt.claims = '{"role":"anon"}';
do $$ begin
  assert site_wa_notify_reply('s3cret', '306911223311') ->> 'key' ~ '^[0-9a-f]{64}$', 'reply link';
  assert site_wa_notify_reply('s3cret', '306911223311') is null, 'once in 12 hours';
  assert site_wa_notify_reply('s3cret', '306999999999') is null, 'strangers: silence';
end $$;
reset role;

-- email limit used up: WhatsApp instead, and back to email if WhatsApp can't
update site_mail set status = 429, error = 'x daily_quota_exceeded' where to_email = 'both@x.gr' and kind = 'confirm';
update site_mail set status = 429, error = 'x daily_quota_exceeded' where to_email = 'off@x.gr' and kind = 'confirm';
select salon_private.site_mail_flush();
do $$ begin
  assert pg_temp.wa('306911223312') = 'confirm:whatsapp,r24:email', 'switched';
  assert (select channel = 'email' and sent_at is null from site_mail where to_email = 'off@x.gr' and kind = 'confirm'), 'no WhatsApp agreed: waits for email';
end $$;
create temp table c2 as select * from site_wa_notify_claim('s3cret');
select site_wa_notify_result('s3cret', id, null, '131042 payment', false) from c2;
do $$ begin
  assert (select count(*) from c2) = 1, 'one';
  perform salon_private.site_mail_flush();
  assert (select channel = 'email' and switched = 2 and attempts = 1 and sent_at is not null from site_mail where to_email = 'both@x.gr' and kind = 'confirm'), 'back to email and sent';
  update site_mail set status = 429, error = 'x daily_quota_exceeded' where to_email = 'both@x.gr' and kind = 'confirm';
  perform salon_private.site_mail_flush();
  assert (select channel = 'email' from site_mail where to_email = 'both@x.gr' and kind = 'confirm'), 'no ping-pong';
end $$;

create temp table bk as select id, manage_token from site_bookings where salon_private.site_wa_norm(customer_phone) = '306911223311' and status = 'confirmed'; grant select on bk to anon;
-- the client moves it: one "new time", old reminder dropped; the salon cancels: one cancellation
set role anon;
create temp table mv as select r.* from site_reschedule((select id from bk), (select manage_token from bk), null, (select monday from t) + interval '17 hours') r; grant select on mv to authenticated;
reset role;
do $$ begin
  assert pg_temp.wa('306911223311') = 'confirm:whatsapp,r24:whatsapp,moved:whatsapp,r24:whatsapp', pg_temp.wa('306911223311');
  assert (select count(*) from site_mail where to_phone = '306911223311' and kind = 'r24' and sent_at is null) = 1, 'one live reminder';
end $$;
set role authenticated; set request.jwt.claims = '{"role":"authenticated","email":"own@x.gr"}';
update site_bookings set status = 'cancelled' where id = (select id from mv);
reset role;
do $$ declare n int; begin
  select count(*) into n from site_wa_notify_claim('s3cret') c where c.phone = '306911223311';
  assert n = 1, 'only the cancellation goes out, got ' || n;
end $$;

-- a passing fault is tried again, a late one is dropped, switching off stops everything
set role anon; set request.jwt.claims = '{"role":"anon"}';
select pg_temp.book(13, 'Retry Me', '6911223314', '');
reset role;
create temp table c3 as select * from site_wa_notify_claim('s3cret');
select site_wa_notify_result('s3cret', id, null, '130429 rate', true) from c3;
do $$ begin
  assert (select sent_at is null and send_after > now() from site_mail where to_phone = '306911223314' and kind = 'confirm'), 'again later';
  update site_mail set send_after = now() - interval '7 hours' where to_phone = '306911223314' and kind = 'confirm';
  perform salon_private.site_mail_flush();
  assert (select error = 'expired' from site_mail where to_phone = '306911223314' and kind = 'confirm'), 'expired';
  perform set_config('request.jwt.claims', '{"role":"authenticated","email":"own@x.gr"}', true);
  assert site_wa_notify_failed()::text like '%Retry Me%', 'expired: on the call list';
  perform set_config('request.jwt.claims', '{"role":"anon"}', true);
  -- no answer from WhatsApp: it may have arrived, so no email on top; a clear refusal does go to email
  update site_mail set channel = 'whatsapp', switched = 1, sent_at = now(), request_id = null, attempts = 1, status = 400, error = 'no answer: timeout' where to_email = 'both@x.gr' and kind = 'confirm';
  perform salon_private.site_mail_flush();
  assert (select channel = 'whatsapp' and switched = 1 from site_mail where to_email = 'both@x.gr' and kind = 'confirm'), 'no answer: not sent twice';
  update site_mail set error = '131026 Undeliverable' where to_email = 'both@x.gr' and kind = 'confirm';
  perform salon_private.site_mail_flush();
  assert (select channel = 'email' and switched = 2 from site_mail where to_email = 'both@x.gr' and kind = 'confirm'), 'refused: email';
  update site_settings set data = data || '{"whatsapp":{"bookings":false}}';
  update site_mail set send_after = now() where to_phone = '306911223314' and kind = 'r24';
  assert (select count(*) from site_wa_notify_claim('s3cret')) = 0, 'off means off';
end $$;
-- a test number gets them while it is off, also for a booking typed in by the team
insert into salon_private.site_wa_testers (phone) values ('306911223315');
set role authenticated; set request.jwt.claims = '{"role":"authenticated","email":"own@x.gr"}';
select id from site_admin_book('{gel-nails}', (select id from site_staff where active and listed order by id limit 1), (select monday from t) + interval '16 hours', 'Tester', '6911223315', '', '');
reset role;
do $$ begin assert pg_temp.wa('306911223315') = 'confirm:whatsapp,r24:whatsapp', 'tester'; end $$;
select 'PASS site_wa_booking_messages' as result;
