-- The change log (site_history) now covers every table of the admin's settings, at the moment of the change, kept a year.
-- Bookings stay at 30 days: they hold client details. The nightly copy (site_config_copies) stays as the safety net.
-- A new row isn't logged, since nothing is lost by adding one: site_config_diff shows it.
create or replace function salon_private.site_history_keep() returns trigger
language plpgsql security definer set search_path = pg_catalog as $$
declare o jsonb := to_jsonb(old); n jsonb; w jsonb; c jsonb;
begin
  if tg_op = 'UPDATE' then
    n := to_jsonb(new);
    -- The 3-year clean-up removes names for good: no copy here.
    if tg_table_name = 'site_bookings' and n ->> 'customer_name' = '-' and (o ->> 'ends_at')::timestamptz < now() - interval '3 years' then return null; end if;
    select jsonb_object_agg(e.key, e.value) into w from jsonb_each(o) e where e.value is distinct from n -> e.key;
    if w is null then return null; end if;
  else w := o; end if;
  c := nullif(current_setting('request.jwt.claims', true), '')::jsonb;
  -- the row's name is the same as in site_config_tables()
  insert into salon_private.site_history (tbl, row_id, op, actor, was) values (tg_table_name, coalesce(o ->> 'id', o ->> 'phone', (o ->> 'staff_id') || ' ' || (o ->> 'day')), lower(tg_op),
    case when c is null then 'database: ' || session_user else coalesce(nullif(c ->> 'email', ''), case when c ->> 'role' = 'anon' then 'client' else coalesce(c ->> 'role', '?') end) end, w);
  return null;
exception when others then
  raise warning 'site_history: %', sqlerrm; -- a booking never fails because of this copy
  return null;
end $$;

create or replace trigger zz_site_history after update or delete on salon.site_deals for each row execute function salon_private.site_history_keep();
create or replace trigger zz_site_history after update or delete on salon.site_plans for each row execute function salon_private.site_history_keep();
create or replace trigger zz_site_history after update or delete on salon.site_products for each row execute function salon_private.site_history_keep();
create or replace trigger zz_site_history after update or delete on salon_private.dot_staff_date_hours for each row execute function salon_private.site_history_keep();
create or replace trigger zz_site_history after update or delete on salon_private.site_report_prefs for each row execute function salon_private.site_history_keep();
create or replace trigger zz_site_history after update or delete on salon_private.site_service_to for each row execute function salon_private.site_history_keep();
-- not busy_until: that moves with every WhatsApp message
create or replace trigger zz_site_history after update of phone, staff_id or delete on salon.site_wa_admins for each row execute function salon_private.site_history_keep();

create or replace function salon_private.site_history_undo(p_id bigint) returns text
language plpgsql security definer set search_path = pg_catalog as $$
declare h salon_private.site_history; v_rel regclass; v_k text; v_cols text; v_vals text; v_n int;
begin
  select * into h from salon_private.site_history where id = p_id;
  if h.id is null then raise exception 'not_found'; end if;
  if h.tbl = 'site_bookings' then v_rel := 'salon.site_bookings'; v_k := 't.id::text';
  else select t.rel, t.k into v_rel, v_k from salon_private.site_config_tables() t where t.tbl = h.tbl; end if;
  if v_rel is null then raise exception 'bad_table'; end if;
  -- A closed day is a JSON null in a column that can't be empty, and jsonb_populate_record would make it empty.
  select string_agg(format('%I', a.attname), ', ' order by a.attnum),
      string_agg(format(case when a.attnotnull and a.atttypid = 'jsonb'::regtype then 'coalesce(%I, ''null''::jsonb)' else '%I' end, a.attname), ', ' order by a.attnum)
    into v_cols, v_vals from pg_attribute a
    where a.attrelid = v_rel and a.attnum > 0 and not a.attisdropped and a.attgenerated = '' and h.was ? a.attname;
  if h.op = 'delete' then
    execute format('insert into %1$s (%2$s) select %3$s from jsonb_populate_record(null::%1$s, $1)', v_rel, v_cols, v_vals) using h.was;
  else
    execute format('update %1$s t set (%2$s) = (select %3$s from jsonb_populate_record(null::%1$s, $1)) where %4$s = $2', v_rel, v_cols, v_vals, v_k) using h.was, h.row_id;
  end if;
  get diagnostics v_n = row_count;
  if v_n <> 1 then raise exception 'row_gone'; end if;
  return h.op || ' of ' || h.tbl || ' ' || h.row_id || ' put back';
end $$;
revoke all on function salon_private.site_history_keep(), salon_private.site_history_undo(bigint) from public, anon, authenticated;

select cron.schedule('salon-history', '51 3 * * *', $$delete from salon_private.site_history h where h.at < now() - interval '30 days'
  and (h.at < now() - interval '1 year' or h.tbl not in (select t.tbl from salon_private.site_config_tables() t))$$);
