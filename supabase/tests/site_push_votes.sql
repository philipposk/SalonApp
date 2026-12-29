-- Run on a scratch database with all migrations and the auth/net/vault/cron stubs. Stops at the first failure.
\set ON_ERROR_STOP 1
set search_path = salon, public, extensions;
insert into site_tryon_config (secret_hash) select 'x' where not exists (select 1 from site_tryon_config);
update site_tryon_config set secret_hash = encode(sha256(convert_to('s3cret', 'UTF8')), 'hex');
update site_settings set data = (data - 'push') || jsonb_build_object('mail', '{"salon":false}'::jsonb, 'fully_booked', false, 'booking_window_days', 31, 'slot_step_minutes', 15,
  'hours', (select jsonb_agg('{"open":"00:00","close":"23:59"}'::jsonb) from generate_series(1, 7)));
update site_staff set hours = (select data -> 'hours' from site_settings where id = 1);
update site_services set duration = 30 where id in ('gel-nails', 'pedicure');
delete from site_staff where id = 'owner';
insert into site_staff (id, slug, name, title, email, is_admin, listed) values ('owner', 'owner-x', 'Own', 'x', 'own@x.gr', true, false);
create temp table t as select ((date_trunc('day', now() at time zone 'Europe/Athens') + interval '4 days') at time zone 'Europe/Athens') as far;
create function pg_temp.book(p_hours int, p_phone text, p_ip text, p_service text default 'gel-nails') returns text[] language plpgsql as $$
declare v uuid; begin
  perform set_config('request.jwt.claims', '{"role":"anon"}', true), set_config('request.headers', jsonb_build_object('cf-connecting-ip', p_ip)::text, true);
  select id into v from salon.site_book(array[p_service], null, (select far from t) + make_interval(hours => p_hours), 'Some Client', p_phone, '', '');
  return (select reasons from salon_private.site_push_events where booking_id = v);
end $$;
create function pg_temp.me() returns void language sql as $$ select set_config('request.jwt.claims', '{"role":"authenticated","email":"own@x.gr"}', true) $$;
do $$ begin
  perform pg_temp.me();
  perform salon.site_push_save('https://web.push.apple.com/one', repeat('A', 87), repeat('B', 22), '{"quiet_from":"00:00","quiet_to":"00:00"}');
  -- likely mistakes
  assert pg_temp.book(10, '6911223301', '10.0.0.1') = '{}', 'normal';
  assert pg_temp.book(10 + 48, '6911223301', '10.0.0.2') = '{repeat}', 'same service again within days';
  assert pg_temp.book(11 + 72, '6911223302', '10.0.0.3') = '{}' and pg_temp.book(10 + 120, '6911223302', '10.0.0.3', 'pedicure') = '{}', 'another service is fine';
  assert pg_temp.book(12, '6911223303', '10.0.0.9') = '{}' and pg_temp.book(12, '6911223304', '10.0.0.9') = '{}', 'two from one connection are fine';
  assert pg_temp.book(12, '6911223305', '10.0.0.9') = '{conn}', 'three are not';
  -- the salon's own connection
  perform pg_temp.me(), set_config('request.headers', '{"cf-connecting-ip":"10.0.0.50"}', true);
  update site_bookings set status = 'cancelled' where customer_phone like '%6911223303';
  assert (select count(*) from salon_private.site_push_team_conn) = 1, 'team connection';
  perform pg_temp.book(13, '6911223306', '10.0.0.50'), pg_temp.book(13, '6911223307', '10.0.0.50');
  assert pg_temp.book(13, '6911223308', '10.0.0.50') = '{}', 'never from the salon';
  -- through WhatsApp every client shares one connection
  perform set_config('salon.wa_client', '1', true);
  insert into salon_private.site_book_conn (conn) select salon_private.site_conn() from generate_series(1, 5);
  assert pg_temp.book(15, '6911223309', '10.0.0.77') = '{}', 'not WhatsApp';
  perform set_config('salon.wa_client', '', true);
end $$;
do $$ declare j jsonb; i int; e bigint; v uuid := (select id from salon_private.site_push_devices); begin
  perform pg_temp.me();
  j := salon.site_push_recent('https://web.push.apple.com/one');
  assert jsonb_array_length(j -> 'items') = 2 and j -> 'muted' = '[]' and not (j -> 'items' -> 0 ? 'useful'), j::text;
  perform salon.site_push_claim('s3cret');
  -- four thumbs down on one reason
  for i in 1..4 loop
    insert into salon_private.site_push_events (kind, booking_id, reasons) select 'new', id, '{conn}' from site_bookings where status = 'confirmed' limit 1 returning id into e;
    assert (select important from salon_private.site_push_due() where event_id = e), 'rings until then';
    j := salon.site_push_vote('https://web.push.apple.com/one', e, false);
    assert (j -> 'muted' = '["conn"]') = (i = 4), i || j::text;
  end loop;
  insert into salon_private.site_push_events (kind, booking_id, reasons) select 'new', id, '{conn}' from site_bookings where status = 'confirmed' limit 1 returning id into e;
  assert not exists (select 1 from salon_private.site_push_due() where event_id = e), 'quiet now';
  assert salon.site_push_recent('https://web.push.apple.com/one') #>> '{items,0,id}' = e::text, 'but still in the list';
  insert into salon_private.site_push_events (kind, booking_id, reasons) select 'new', id, '{conn,soon}' from site_bookings where status = 'confirmed' limit 1 returning id into e;
  assert (select important from salon_private.site_push_due() where event_id = e), 'something urgent still rings';
  -- a thumbs up on the quiet ones brings it back over time; the button does it at once
  j := salon.site_push_unmute('https://web.push.apple.com/one', 'conn');
  assert j -> 'muted' = '[]', 'back';
  -- urgent reasons are never learned away
  for i in 1..6 loop
    insert into salon_private.site_push_events (kind, booking_id, reasons) select 'cancelled', id, '{gap}' from site_bookings limit 1 returning id into e;
    j := salon.site_push_vote('https://web.push.apple.com/one', e, false);
  end loop;
  assert j -> 'muted' = '[]', 'never the urgent ones';
  j := salon.site_push_vote('https://web.push.apple.com/one', e, null);
  assert not exists (select 1 from salon_private.site_push_votes where event_id = e), 'taken back';
  begin perform salon.site_push_vote('https://web.push.apple.com/other', e, true); assert false, 'voted'; exception when others then assert sqlerrm = 'not_found', sqlerrm; end;
  perform set_config('request.jwt.claims', '{"role":"authenticated","email":"x@x.gr"}', true);
  begin perform salon.site_push_recent('https://web.push.apple.com/one'); assert false, 'read'; exception when others then assert sqlerrm = 'forbidden', sqlerrm; end;
end $$;
select 'PASS site_push_votes' result;
