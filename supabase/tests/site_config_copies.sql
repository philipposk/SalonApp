\set ON_ERROR_STOP on
begin;
set local search_path = salon, public, extensions;
insert into site_staff (id, slug, name, email, is_admin, listed) values ('t-c', 't-c', 'Copy', 't-c@example.com', true, false);
insert into site_deals (title, percent, active) values ('t-deal', 10, false);
insert into salon_private.dot_staff_date_hours (staff_id, day, hours) values ('t-c', '2027-02-01', '{"open":"10:00","close":"12:00"}'), ('t-c', '2027-02-02', 'null'), ('t-c', '2027-02-03', 'null');
insert into site_wa_admins (phone, staff_id) values ('306900000999', 't-c');
insert into salon_private.site_report_prefs (phone, name) values ('306900000999', 'T');
do $$ declare c bigint; c2 bigint; v jsonb; n int; r record; svc text; begin
  c := salon_private.site_config_keep('test');
  v := salon_private.site_config_now();
  assert (select count(*) from jsonb_object_keys(v)) = 10, 'all tables';
  assert salon_private.site_config_keep() is null, 'same again: no copy';
  assert not exists (select 1 from salon_private.site_config_diff(c)), 'no difference';
  -- one setting changed, one added; the rest of the settings stay as they are now
  update site_settings set data = data || '{"hours":[],"t_new":1,"t_other":2}' where id = 1;
  assert (select array_agg(field) from salon_private.site_config_diff(c)) = '{hours,t_new,t_other}', 'finds the fields';
  perform salon_private.site_config_put_back(c, 'site_settings', '1', 'hours');
  perform salon_private.site_config_put_back(c, 'site_settings', '1', 't_new');
  assert (select array_agg(field) from salon_private.site_config_diff(c)) = '{t_other}', 'only what was asked';
  perform salon_private.site_config_put_back(c, 'site_settings', '1');
  -- a price, and only the price
  select id into svc from site_services order by id limit 1;
  update site_services set price = price + 7, duration = duration + 5 where id = svc;
  perform salon_private.site_config_put_back(c, 'site_services', svc, 'price');
  assert (select array_agg(field) from salon_private.site_config_diff(c)) = '{duration}', 'price back';
  -- putting back can be taken back
  select max(id) into c2 from salon_private.site_config_copies;
  perform salon_private.site_config_put_back(c2, 'site_services', svc, 'price');
  assert (select array_agg(field order by field) from salon_private.site_config_diff(c)) = '{duration,price}', 'taken back';
  -- everything wrecked, everything back
  update site_staff set name = 'x', hours = (select hours from site_staff where id = 't-c'), bio = '', service_ids = '{}';
  update site_services set price = 1, active = false, name = 'x';
  update site_plans set price = 1; update site_products set price = 1;
  update site_settings set data = '{}' where id = 1;
  delete from site_deals; delete from site_wa_admins; delete from salon_private.site_report_prefs;
  delete from salon_private.dot_staff_date_hours where day <> '2027-02-03';
  update salon_private.dot_staff_date_hours set hours = '{"open":"10:00","close":"12:00"}';
  for r in select distinct tbl, row_key from salon_private.site_config_diff(c) loop perform salon_private.site_config_put_back(c, r.tbl, r.row_key); end loop;
  assert salon_private.site_config_now() = v, 'exactly as it was';
  -- wrong asks change nothing
  select count(*) into n from salon_private.site_config_copies;
  begin perform salon_private.site_config_put_back(c, 'site_bookings', '1'); assert false; exception when raise_exception then assert sqlerrm = 'bad_table', sqlerrm; end;
  begin perform salon_private.site_config_put_back(c, 'site_services', 'nope'); assert false; exception when raise_exception then assert sqlerrm = 'row_not_in_copy', sqlerrm; end;
  begin perform salon_private.site_config_put_back(c, 'site_services', svc, 'nope'); assert false; exception when raise_exception then assert sqlerrm = 'bad_field', sqlerrm; end;
  assert (select count(*) from salon_private.site_config_copies) = n and salon_private.site_config_now() = v, 'nothing changed';
end $$;
do $$ begin
  assert not has_table_privilege('anon', 'salon_private.site_config_copies', 'select') and not has_table_privilege('authenticated', 'salon_private.site_config_copies', 'select')
    and not has_function_privilege('authenticated', 'salon_private.site_config_put_back(bigint,text,text,text)', 'execute')
    and not has_function_privilege('anon', 'salon_private.site_config_now()', 'execute'), 'closed to the website';
end $$;
rollback;
