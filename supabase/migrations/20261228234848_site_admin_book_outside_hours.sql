-- An admin can book a named technician outside that technician's own hours, for example on a day
-- the technician has not opened. Nothing opens online: hours are not touched.
-- Salon opening hours and the no-overlap constraint still apply. site_book is unchanged.
create or replace function salon.site_admin_book(p_service_ids text[], p_staff_id text, p_starts_at timestamptz, p_name text, p_phone text, p_email text, p_notes text)
returns table(id uuid, staff_id text, staff_name text, starts_at timestamptz, ends_at timestamptz, token text)
language plpgsql security definer set search_path to 'pg_catalog', 'salon' as $function$
#variable_conflict use_column
declare
  v_dur int; v_price numeric; v_names text; v_found int; v_staff salon.site_staff; v_shop jsonb;
  v_local timestamp; v_local_end timestamp; v_row salon.site_bookings;
begin
  if salon.site_is_admin() is not true then raise exception 'not_admin'; end if;
  if p_starts_at is null or p_starts_at < now() then raise exception 'past'; end if;
  if coalesce(trim(p_name), '') = '' or coalesce(trim(p_phone), '') = '' then raise exception 'missing_details'; end if;
  select sum(s.duration), sum(s.price), string_agg(s.name, ' + ' order by s.sort), count(*) into v_dur, v_price, v_names, v_found
    from salon.site_services s where s.id = any(p_service_ids) and s.active;
  if v_dur is null or v_found <> (select count(distinct x) from unnest(p_service_ids) x) then raise exception 'no_services'; end if;
  select s.* into v_staff from salon.site_staff s where s.id = p_staff_id and s.active and s.listed
    and (cardinality(s.service_ids) = 0 or s.service_ids @> p_service_ids);
  if v_staff.id is null then raise exception 'staff_missing'; end if;
  v_local := p_starts_at at time zone 'Europe/Athens';
  v_local_end := v_local + make_interval(mins => v_dur);
  select data -> 'hours' -> extract(dow from v_local)::int into v_shop from salon.site_settings where site_settings.id = 1;
  if jsonb_typeof(v_shop) is distinct from 'object' or v_local::time < (v_shop ->> 'open')::time
     or v_local_end > v_local::date + (v_shop ->> 'close')::time then raise exception 'outside_hours'; end if;
  perform salon_private.dot_staff_date_lock(v_staff.id, v_local::date);
  begin
    insert into salon.site_bookings (staff_id, service_ids, service_names, starts_at, ends_at, customer_name, customer_phone, customer_email, notes, price)
    values (v_staff.id, p_service_ids, v_names, p_starts_at, p_starts_at + make_interval(mins => v_dur), trim(p_name), trim(p_phone), nullif(trim(p_email), ''), nullif(trim(p_notes), ''), v_price)
    returning * into v_row;
  exception when exclusion_violation then raise exception 'slot_taken';
  end;
  return query select v_row.id, v_row.staff_id, v_staff.name, v_row.starts_at, v_row.ends_at, v_row.manage_token;
end $function$;
revoke all on function salon.site_admin_book(text[], text, timestamptz, text, text, text, text) from public, anon;
grant execute on function salon.site_admin_book(text[], text, timestamptz, text, text, text, text) to authenticated;
