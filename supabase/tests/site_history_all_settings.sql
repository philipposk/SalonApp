\set ON_ERROR_STOP on
begin;
set local search_path = salon, public, extensions;
insert into site_staff (id, slug, name, email, is_admin, listed) values ('t-a', 't-a', 'All', 't-a@example.com', true, false);
insert into site_deals (title, percent, active) values ('t-deal', 10, false);
insert into salon_private.dot_staff_date_hours (staff_id, day, hours) values ('t-a', '2027-02-01', '{"open":"10:00","close":"12:00"}'), ('t-a', '2027-02-02', 'null');
insert into site_wa_admins (phone, staff_id) values ('306900000999', 't-a');
insert into salon_private.site_report_prefs (phone, name) values ('306900000999', 'T');
insert into salon_private.site_service_to (id, email) values (1, 't@example.com') on conflict (id) do nothing;
do $$ declare v jsonb := salon_private.site_config_now(); n0 bigint; n int; r record; begin
  select coalesce(max(id), 0) into n0 from salon_private.site_history;
  update site_wa_admins set busy_until = now(); -- every message does this
  assert not exists (select 1 from salon_private.site_history where id > n0), 'no noise';
  -- one change or deletion in every settings table
  perform set_config('request.jwt.claims', '{"role":"authenticated","email":"t-a@example.com"}', true);
  update site_settings set data = '{}' where id = 1;
  update site_services set price = price + 1;
  update site_plans set price = price + 1;
  update site_products set price = price + 1;
  update site_deals set percent = percent + 1;
  delete from site_deals;
  update salon_private.site_report_prefs set name = 'x'; delete from salon_private.site_report_prefs;
  update salon_private.site_service_to set email = 'x@example.com';
  update salon_private.dot_staff_date_hours set hours = '{"open":"09:00","close":"12:00"}';
  delete from salon_private.dot_staff_date_hours where day = '2027-02-02';
  delete from site_wa_admins;
  update site_staff set name = 'x';
  select count(distinct tbl) into n from salon_private.site_history where id > n0;
  assert n = 10 and not exists (select 1 from salon_private.site_config_tables() t where not exists (select 1 from salon_private.site_history h where h.id > n0 and h.tbl = t.tbl)), 'every settings table: ' || n;
  assert not exists (select 1 from salon_private.site_history where id > n0 and actor <> 't-a@example.com'), 'who did it';
  -- undone from the newest to the oldest, everything is as it was
  for r in select id from salon_private.site_history where id > n0 order by id desc loop perform salon_private.site_history_undo(r.id); end loop;
  assert salon_private.site_config_now() = v, 'exactly as it was';
end $$;
-- the nightly clean-up: settings a year, bookings 30 days
do $$ declare c text; begin
  insert into salon_private.site_history (at, tbl, row_id, op, actor, was) values
    (now() - interval '40 days', 'site_services', 'keep', 'update', 't-clean', '{}'), (now() - interval '400 days', 'site_services', 'old', 'update', 't-clean', '{}'),
    (now() - interval '40 days', 'site_bookings', 'old', 'update', 't-clean', '{}'), (now() - interval '20 days', 'site_bookings', 'keep', 'update', 't-clean', '{}'),
    (now() - interval '40 days', 'auth.users', 'old', 'delete', 't-clean', '{}');
  delete from salon_private.site_history h where h.at < now() - interval '30 days'
    and (h.at < now() - interval '1 year' or h.tbl not in (select t.tbl from salon_private.site_config_tables() t));
  assert (select array_agg(row_id) from salon_private.site_history where actor = 't-clean') = '{keep,keep}', 'clean-up';
end $$;
rollback;
