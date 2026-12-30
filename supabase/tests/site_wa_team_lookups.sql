-- Run on a scratch database with all migrations and the auth/net/vault/cron stubs. Stops at the first failure.
\set ON_ERROR_STOP 1
set search_path = salon, public, extensions;
begin;
update site_tryon_config set secret_hash = encode(sha256(convert_to('s3cret', 'UTF8')), 'hex');
insert into site_tryon_config (secret_hash) select encode(sha256(convert_to('s3cret', 'UTF8')), 'hex') where not exists (select 1 from site_tryon_config);
update site_staff set active = false;
insert into site_staff (id, slug, name, title, email, is_admin, listed, sort, hours) select x, x, initcap(x), 'x', x || '@x.gr', x = 'own', x <> 'own', 1, (select jsonb_agg('{"open":"09:00","close":"17:00"}'::jsonb) from generate_series(1, 7)) from unnest(array['own', 'ann', 'bea', 'cat']) x;
insert into site_wa_admins (phone, staff_id) values ('306900000001', 'own');
alter table site_bookings disable trigger user;
insert into salon_private.dot_staff_date_hours (staff_id, day, hours) values ('bea', '2027-01-09', 'null'), ('cat', '2027-01-09', 'null'), ('ann', '2027-01-09', '{"open":"10:00","close":"12:00"}');
insert into site_bookings (staff_id, service_ids, service_names, starts_at, ends_at, customer_name, customer_phone, status, price, kind, created_at) values
  ('ann', '{x}', 'x', '2027-01-09 10:00+02', '2027-01-09 11:00+02', 'A', '6901245710', 'confirmed', 20, 'booking', '2026-12-29 00:30+02'),
  ('cat', '{x}', 'x', '2027-01-09 12:00+02', '2027-01-09 13:00+02', 'B', '6901245711', 'confirmed', 20, 'booking', '2026-12-29 23:30+02'),
  ('ann', '{x}', 'x', '2027-02-09 12:00+02', '2027-02-09 13:00+02', 'C', '6901245712', 'cancelled', 20, 'booking', '2026-12-29 12:00+02'),
  ('ann', '{x}', 'x', '2027-02-10 12:00+02', '2027-02-10 13:00+02', 'D', '6901245713', 'confirmed', 20, 'booking', '2026-12-30 00:30+02'),
  ('ann', '{x}', 'x', '2027-02-10 14:00+02', '2027-02-10 15:00+02', '-', '-', 'confirmed', null, 'block', '2026-12-29 12:00+02');
do $$
declare r jsonb;
begin
  r := site_wa_tool('s3cret', '306900000001', 'bookings', '{"booked_from":"2026-12-29","limit":1}');
  assert r ->> 'total' = '3' and jsonb_array_length(r -> 'rows') = 1 and (r ->> 'truncated')::boolean, 'made that day: ' || r::text;
  r := site_wa_tool('s3cret', '306900000001', 'bookings', '{"booked_from":"2026-12-29","booked_to":"2026-12-30","status":"confirmed"}');
  assert r ->> 'total' = '3', 'two days, confirmed: ' || r::text;
  r := site_wa_tool('s3cret', '306900000001', 'bookings', '{"booked_from":"2026-12-29","from":"2027-01-09"}');
  assert r ->> 'total' = '2', 'made that day, for that date: ' || r::text;
  r := site_wa_tool('s3cret', '306900000001', 'bookings', '{"from":"2027-02-09","to":"2027-02-10"}');
  assert r ->> 'total' = '3', 'as before: ' || r::text;
  r := site_wa_tool('s3cret', '306900000001', 'schedule', '{"date":"2027-01-09","from":"2027-01-09"}');
  assert (select string_agg(t ->> 'staff_id' || ':' || (t ->> 'free'), ' ' order by t ->> 'staff_id') from jsonb_array_elements(r -> 'team') t) = 'ann:[["11:00", "12:00"]] cat:[]', 'that date''s hours: ' || r::text;
end $$;
rollback;
\echo TEAM LOOKUPS OK
