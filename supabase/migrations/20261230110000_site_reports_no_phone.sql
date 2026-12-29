-- The salon writes 0000000000 when a client left no phone. In the briefs that is one line ("15 bookings
-- without a phone"), not a wrong number each, a shared phone and a second booking that day.
create or replace function salon_private.site_report_checks(p_from date, p_to date) returns jsonb
language sql stable security definer set search_path = pg_catalog as $$
  with b as (
    select x.*, s.name staff, s.active staff_active, x.starts_at at time zone 'Europe/Athens' l0, x.ends_at at time zone 'Europe/Athens' l1,
      case when btrim(coalesce(x.customer_phone, ''), '0 +-') <> '' then salon_private.site_wa_digits(x.customer_phone) end d, -- null: no phone taken
      exists (select 1 from jsonb_array_elements(case when jsonb_typeof(s.hours) = 'array' then s.hours else '[]'::jsonb end) h where jsonb_typeof(h) = 'object') has_hours
    from salon.site_bookings x join salon.site_staff s on s.id = x.staff_id
    where x.kind = 'booking' and x.status = 'confirmed'
      and x.starts_at >= p_from::timestamp at time zone 'Europe/Athens' and x.starts_at < (p_to + 1)::timestamp at time zone 'Europe/Athens'
  ), h as (select b.*, salon_private.site_report_open(l0::date) is_open, salon.site_staff_day_hours(staff_id, l0::date) hh from b),
  c as (
    select 'closed' k, l0, customer_name, staff, null::text note, 1 n from h where not is_open and not 'closed_ok' = any(flags)
    union all select 'staff_off', l0, customer_name, staff, null, 1 from h where not staff_active
    -- someone with no weekly hours at all takes single bookings on purpose
    union all select 'hours', l0, customer_name, staff, null, 1 from h where is_open and staff_active and has_hours
      and (jsonb_typeof(hh) is distinct from 'object' or l0::time < (hh ->> 'open')::time or l1 > l0::date + (hh ->> 'close')::time)
    union all select 'phone', l0, customer_name, staff, null, 1 from h where d is not null and not coalesce(salon.site_phone_ok(customer_phone), false)
    union all select 'no_phone', min(l0), null, null, null, count(*)::int from h where d is null having count(*) > 0
    union all select 'picks', l0, customer_name, staff, (select string_agg(salon_private.site_flag_text(f), ', ') from unnest(flags) f where f not in ('new_client', 'closed_ok') and (f <> 'same_day' or d is not null)), 1
      from h where exists (select 1 from unnest(flags) f where f not in ('new_client', 'closed_ok') and (f <> 'same_day' or d is not null))
    union all select 'no_show', l0, customer_name, staff, null, 1 from h where length(d) >= 8 and exists (select 1 from salon.site_bookings o where o.status = 'no_show'
      and o.starts_at < h.starts_at and o.starts_at > h.starts_at - interval '1 year' and salon_private.site_wa_digits(o.customer_phone) = h.d)
    union all select 'same_phone', min(l0), (array_agg(customer_name order by l0))[1], null, null, count(*)::int from h where length(d) >= 8 group by d having count(*) >= 3
  )
  select coalesce(jsonb_agg(jsonb_strip_nulls(jsonb_build_object('k', k, 'at', to_char(l0, 'YYYY-MM-DD HH24:MI'), 'name', customer_name, 'staff', staff, 'note', note, 'n', n)) order by l0, k), '[]'::jsonb) from c
$$;

-- The evening counts bookings to check, not reasons.
create or replace function salon_private.site_report_data(p_kind text, p_day date) returns jsonb
language plpgsql stable security definer set search_path = pg_catalog as $$
declare v_next date; v_today date := (now() at time zone 'Europe/Athens')::date; v_live date := '2027-01-04'; -- the salon's bookings are complete in this system from here on
begin
  if p_kind = 'morning' then
    return jsonb_build_object('nums', salon_private.site_report_nums(p_day, p_day), 'team', salon_private.site_report_team(p_day),
      'checks', salon_private.site_report_checks(p_day, p_day), 'confirm', salon_private.site_report_confirm(p_day, p_day),
      'waitlist', (select count(*) from salon_private.site_waitlist w where w.status = 'waiting' and (w.wanted_at at time zone 'Europe/Athens')::date = p_day),
      'chats', (select count(*) from salon_private.site_wa_chats where needs_reply));
  elsif p_kind = 'evening' then
    select min(g::date) into v_next from generate_series(p_day + 1, p_day + 21, interval '1 day') g
      where salon_private.site_report_open(g::date) or (salon_private.site_report_nums(g::date, g::date) ->> 'n')::int > 0;
    return jsonb_build_object('nums', salon_private.site_report_nums(p_day, p_day),
      'new', salon_private.site_report_new(p_day),
      'next', case when v_next is not null then salon_private.site_report_nums(v_next, v_next) || jsonb_build_object('day', v_next,
        'checks', (select count(distinct (c ->> 'at', c ->> 'name')) from jsonb_array_elements(salon_private.site_report_checks(v_next, v_next)) c where c ->> 'k' <> 'no_phone'), 'confirm', salon_private.site_report_confirm(v_next, v_next)) end,
      'chats', (select count(*) from salon_private.site_wa_chats where needs_reply));
  end if;
  return jsonb_build_object(
    -- the week's last evening gets one message, so the day itself is in it
    'today', case when v_today = salon_private.site_report_week_end(p_day - 7) then salon_private.site_report_nums(v_today, v_today)
      || jsonb_build_object('day', v_today, 'new', salon_private.site_report_new(v_today)) end,
    'past', case when p_day - 7 >= v_live then salon_private.site_report_nums(p_day - 7, p_day - 1) || jsonb_build_object('off', salon_private.site_report_off(p_day - 7, p_day - 1)) end,
    -- compared only with a week that is fully in the system
    'before', case when p_day - 14 >= v_live then salon_private.site_report_nums(p_day - 14, p_day - 8) || jsonb_build_object('off', salon_private.site_report_off(p_day - 14, p_day - 8)) end,
    'next', salon_private.site_report_nums(p_day, p_day + 6) || jsonb_build_object('off', salon_private.site_report_off(p_day, p_day + 6)),
    'days', (select jsonb_agg(jsonb_build_object('day', g::date, 'open', salon_private.site_report_open(g::date), 'usual', (select jsonb_typeof(data -> 'hours' -> extract(dow from g)::int) = 'object' from salon.site_settings where id = 1),
      'n', (salon_private.site_report_nums(g::date, g::date) ->> 'n')::int) order by g) from generate_series(p_day, p_day + 6, interval '1 day') g),
    'checks', salon_private.site_report_checks(p_day, p_day + 6), 'confirm', salon_private.site_report_confirm(p_day, p_day + 6));
end $$;
