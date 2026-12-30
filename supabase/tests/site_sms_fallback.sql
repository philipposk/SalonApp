-- Run on a scratch database with all migrations and the auth/net/vault/cron stubs. Stops at the first failure.
\set ON_ERROR_STOP 1
set search_path = salon, public, extensions;
update site_tryon_config set secret_hash = encode(sha256(convert_to('s3cret', 'UTF8')), 'hex');
insert into site_tryon_config (secret_hash) select encode(sha256(convert_to('s3cret', 'UTF8')), 'hex') where not exists (select 1 from site_tryon_config);
update site_settings set data = data || '{"whatsapp":{"bookings":true},"mail":{"salon":false},"fully_booked": false, "booking_window_days": 31, "slot_step_minutes": 15, "hours": [null,{"open":"09:00","close":"21:00"},{"open":"09:00","close":"21:00"},{"open":"09:00","close":"21:00"},{"open":"09:00","close":"21:00"},{"open":"09:00","close":"21:00"},{"open":"09:00","close":"17:00"}]}';
update site_staff set hours = (select data -> 'hours' from site_settings where id = 1);
update site_services set duration = 30 where id = 'gel-nails';
insert into vault.decrypted_secrets (name, decrypted_secret) values ('budgetsms_username', 'u'), ('budgetsms_userid', '1'), ('budgetsms_handle', 'h');
create temp table t as select ((date_trunc('week', now() at time zone 'Europe/Athens') + interval '7 days') at time zone 'Europe/Athens') as monday; grant select on t to anon;
create function pg_temp.book(p_hours int, p_name text, p_phone text, p_email text) returns uuid language sql as $$
  select id from salon.site_book('{gel-nails}', null, (select monday from t) + make_interval(hours => p_hours), p_name, p_phone, p_email, '') $$;
create function pg_temp.sms() returns bigint language sql as $$ select count(*) from net.calls where url like '%budgetsms%' $$;

set role anon; set request.jwt.claims = '{"role":"anon"}';
select pg_temp.book(10, 'Μαρία Παππά', '6911223311', ''), pg_temp.book(10, 'Blocked By Card', '6911223312', ''), pg_temp.book(11, 'With Mail', '6911223313', 'm@x.gr'), pg_temp.book(11, 'Foreign One', '+447911123456', '');
create temp table c as select * from site_wa_notify_claim('s3cret');
select site_wa_notify_result('s3cret', id, 'w' || right(phone, 2)) from c;
select site_wa_delivery_set('s3cret', 'w11', 'failed', '131026 Undeliverable'), site_wa_delivery_set('s3cret', 'w12', 'failed', '131042 payment'), site_wa_delivery_set('s3cret', 'w56', 'failed', '131026 Undeliverable');
reset role;
do $$ begin
  perform salon_private.site_sms_flush();
  assert pg_temp.sms() = 0 and not exists (select 1 from salon_private.site_sms), 'off: nothing';
  update site_settings set data = jsonb_set(data, '{whatsapp,sms}', 'true');
  perform salon_private.site_sms_flush(); perform salon_private.site_sms_flush();
  assert pg_temp.sms() = 1, 'one SMS, once: no WhatsApp, no email, Greek mobile';
end $$;
do $$ declare s salon_private.site_sms; code text; begin
  select * into s from salon_private.site_sms;
  raise notice '% (%)', s.body, length(s.body);
  assert s.to_phone = '306911223311' and s.body like 'MAPIA, TO PANTEBOY ΣOY ΣTO EMILY NAIL BAR EKΛEIΣE: %', s.body;
  assert length(s.body) <= 160 and s.body !~ '[^A-Za-z0-9ΓΔΘΛΞΠΣΦΨΩ .,:;/!?()+-]', 'one part';
  code := substring(s.body from '/m/([a-z0-9]{10})$');
  assert site_short_link(code) ->> 'id' = (select booking_id::text from site_mail where id = s.mail_id) and site_short_link('aaaaaaaaaa') is null, 'link';
  -- refused: again later, up to 3 times
  insert into net._http_response (id, status_code, content) values (s.request_id, 200, 'ERR 1001');
  perform salon_private.site_sms_flush();
  assert (select sent_at is null and send_after > now() from salon_private.site_sms), 'retry later';
  update salon_private.site_sms set send_after = now();
  perform salon_private.site_sms_flush();
  assert pg_temp.sms() = 2, 'tried again';
  insert into net._http_response (id, status_code, content) select request_id, 200, 'OK 12345' from salon_private.site_sms;
  perform salon_private.site_sms_flush();
  assert (select ok from salon_private.site_sms) and pg_temp.sms() = 2, 'accepted, never repeated';
end $$;
-- the longest text still fits one part
do $$ declare b site_bookings; k text; begin
  select * into b from site_bookings where customer_name like 'Μαρία%'; b.customer_name := 'Κωνσταντίνα-Παναγιώτα Παπαδοπούλου'; b.starts_at := '2027-09-29 10:30+02';
  foreach k in array array['confirm','moved','r24','cancelled'] loop raise notice '% (%)', salon_private.site_sms_text(b, k), length(salon_private.site_sms_text(b, k)); assert length(salon_private.site_sms_text(b, k)) <= 160, k; end loop;
  assert salon_private.site_sms_text(b, 'r24') like 'KΩNΣTANTINA, ΣE%', 'whole first name';
  b.customer_name := '李 小'; assert salon_private.site_sms_text(b, 'r24') like 'ΣE ΠEPIMENOYME%', 'a name that does not fit is left out';
end $$;
-- names are said the Greek way; when unsure, as typed
do $$ declare r record; begin
  for r in select * from (values ('Φίλιππος Κ', 'Φίλιππε'), ('ΦΙΛΙΠΠΟΣ', 'Φίλιππε'), ('philippos k', 'Φίλιππε'), ('Γιώργος Χ', 'Γιώργο'), ('Giorgos', 'Γιώργο'), ('Γεώργιος', 'Γεώργιε'), ('γιαννης παππάς', 'Γιάννη'),
      ('Κώστας', 'Κώστα'), ('Νικόλας', 'Νικόλα'), ('Μάριος', 'Μάριε'), ('Aggelos', 'Άγγελε'), ('Dimitra P', 'Δήμητρα'), ('Μαρία-Ελένη Χ', 'Μαρία'), ('Παπαδοπούλου Μαρία', 'Μαρία'), ('Παπαδάκης Νίκος', 'Νίκο'), ('Παπαδοπούλου Elena', 'Έλενα'), ('Παπαδοπούλου Leonidas', 'Λεωνίδα'),
      ('Άρτεμις Χ', 'Άρτεμις'), ('Στέργιος Χ', 'Στέργιος'), ('Τάκης', 'Τάκη'), ('Νάνσυ', 'Νάνσυ'), ('Ανδρέας', 'Ανδρέα')) v(typed, said) loop
    assert salon_private.site_sms_name(r.typed) = upper(salon_private.site_sms_plain(r.said)), r.typed || ': ' || salon_private.site_sms_name(r.typed);
  end loop;
  assert salon_private.site_sms_name('Emma Smith') = 'EMMA' and salon_private.site_sms_name('Thomas Miller') = 'THOMAS' and salon_private.site_sms_name('Zoë') = '' and salon_private.site_sms_name('') = '' and salon_private.site_sms_name(null) = '', 'others';
end $$;
-- the salon sees only those nobody could reach
insert into site_staff (id, slug, name, title, email, is_admin, listed) values ('own', 'own', 'Own', 'x', 'own@x.gr', true, false);
set role authenticated; set request.jwt.claims = '{"role":"authenticated","email":"own@x.gr"}';
do $$ declare j jsonb := site_wa_notify_failed(); begin assert jsonb_array_length(j) = 2 and j::text not like '%Μαρία%', j::text; end $$;
reset role;
select 'PASS site_sms_fallback' as result;
