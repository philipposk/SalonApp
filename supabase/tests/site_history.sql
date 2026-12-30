\set ON_ERROR_STOP on
begin;
set local search_path = salon, public, extensions;
insert into site_staff (id, slug, name, email, is_admin, listed) values ('t-h', 't-h', 'Hist', 't-h@example.com', true, false);
insert into site_bookings (id, staff_id, service_ids, service_names, starts_at, ends_at, customer_name, customer_phone, price, manage_token) values
  ('00000000-0000-4000-8000-00000000a001', 't-h', '{x}', 'x', now() + interval '5 days', now() + interval '5 days 1 hour', 'Maria', '6912345601', 20, repeat('a', 32)),
  ('00000000-0000-4000-8000-00000000a002', 't-h', '{x}', 'x', now() - interval '4 years', now() - interval '4 years' + interval '1 hour', 'Old', '6912345602', 20, repeat('b', 32));
do $$ declare h salon_private.site_history; v uuid := '00000000-0000-4000-8000-00000000a001'; n int; begin
  -- a client cancels with the link
  perform set_config('request.jwt.claims', '{"role":"anon"}', true);
  perform site_cancel(v, repeat('a', 32));
  select * into h from salon_private.site_history order by id desc limit 1;
  assert h.actor = 'client' and h.op = 'update' and h.row_id = v::text and h.was = '{"status":"confirmed"}', to_jsonb(h)::text;
  perform salon_private.site_history_undo(h.id);
  assert (select status from site_bookings where id = v) = 'confirmed', 'cancellation put back';
  -- the team changes something
  perform set_config('request.jwt.claims', '{"role":"authenticated","email":"t-h@example.com"}', true);
  update site_bookings set customer_name = 'Wrong', price = 1 where id = v;
  select * into h from salon_private.site_history order by id desc limit 1;
  assert h.actor = 't-h@example.com' and h.was = '{"customer_name":"Maria","price":20}', to_jsonb(h)::text;
  perform salon_private.site_history_undo(h.id);
  assert (select customer_name = 'Maria' and price = 20 from site_bookings where id = v), 'edit put back';
  -- another tool deletes the row in the database
  perform set_config('request.jwt.claims', '', true);
  delete from site_bookings where id = v;
  select * into h from salon_private.site_history order by id desc limit 1;
  assert h.op = 'delete' and h.actor like 'database: %' and h.was ->> 'customer_name' = 'Maria', to_jsonb(h)::text;
  perform salon_private.site_history_undo(h.id);
  assert (select manage_token from site_bookings where id = v) = repeat('a', 32), 'deleted booking back, with its link';
  -- the settings
  update site_settings set data = '{}' where id = 1;
  perform salon_private.site_history_undo((select max(id) from salon_private.site_history));
  assert (select data ? 'hours' from site_settings where id = 1), 'settings back';
  -- nothing changed: nothing kept; and the 3-year clean-up leaves no copy
  select count(*) into n from salon_private.site_history;
  update site_bookings set price = price where id = v;
  perform salon_private.site_retention();
  assert (select customer_name from site_bookings where id = '00000000-0000-4000-8000-00000000a002') = '-', 'cleaned';
  assert (select count(*) from salon_private.site_history) = n, 'no copy';
end $$;
do $$ begin
  assert not has_table_privilege('anon', 'salon_private.site_history', 'select') and not has_table_privilege('authenticated', 'salon_private.site_history', 'select')
    and not has_function_privilege('authenticated', 'salon_private.site_history_undo(bigint)', 'execute'), 'closed to the website';
end $$;
-- if the copy can't be written, the booking still changes
drop table salon_private.site_history cascade;
do $$ begin
  update site_bookings set price = 33 where id = '00000000-0000-4000-8000-00000000a001';
  assert (select price from site_bookings where id = '00000000-0000-4000-8000-00000000a001') = 33, 'never blocks';
end $$;
rollback;
