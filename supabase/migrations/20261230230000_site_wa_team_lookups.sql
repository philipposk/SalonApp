-- The team's WhatsApp assistant (site_wa_tool_all), two lookups:
-- 1. bookings can be asked by the day they were MADE (booked_from, booked_to), so "how many were booked today" is counted here
--    and not by the AI from a long list. Without from/to, any appointment date counts.
-- 2. schedule reads the hours of that date (site_staff_day_hours), not only the weekly ones: a day closed for everybody
--    showed the usual people at work. Someone who is off but still has a confirmed appointment is listed, with no hours.
-- Changes only these pieces of the live function, and stops if any of them is not as expected.
do $mig$
declare v text := pg_get_functiondef('salon_private.site_wa_tool_all(text,text,text,jsonb)'::regprocedure); e record;
begin
  if position('booked_from' in v) > 0 then return; end if;
  for e in select * from (values
    (1, $a$where b.starts_at >= v_lo and b.starts_at < v_hi
        and (v_staff is null or b.staff_id = v_staff or s.name ilike v_staff || '%')
        and (v_status$a$,
     $b$where ((b.starts_at >= v_lo and b.starts_at < v_hi) or (nullif(a ->> 'booked_from', '') is not null and nullif(a ->> 'from', '') is null))
        and (nullif(a ->> 'booked_from', '') is null or (b.created_at >= salon_private.site_wa_day(a ->> 'booked_from', v_today)::timestamp at time zone 'Europe/Athens'
          and b.created_at < (greatest(salon_private.site_wa_day(a ->> 'booked_to', salon_private.site_wa_day(a ->> 'booked_from', v_today)), salon_private.site_wa_day(a ->> 'booked_from', v_today)) + 1)::timestamp at time zone 'Europe/Athens'
          and b.kind = 'booking'))
        and (v_staff is null or b.staff_id = v_staff or s.name ilike v_staff || '%')
        and (v_status$b$, 1),
    (2, $a$'range', jsonb_build_array(v_from, v_to),
      'total', count(*),$a$,
     $b$'range', case when nullif(a ->> 'booked_from', '') is not null and nullif(a ->> 'from', '') is null then '"any appointment date"'::jsonb else jsonb_build_array(v_from, v_to) end,
      'total', count(*),$b$, 1),
    (3, $a$s.hours -> extract(dow from v_from)::int$a$, $b$salon.site_staff_day_hours(s.id, v_from)$b$, 5),
    (4, $a$and (salon.site_staff_day_hours(s.id, v_from)) is not null and jsonb_typeof(salon.site_staff_day_hours(s.id, v_from)) = 'object'$a$,
     $b$and (jsonb_typeof(salon.site_staff_day_hours(s.id, v_from)) = 'object'
          or exists (select 1 from site_bookings b where b.staff_id = s.id and b.status = 'confirmed' and b.starts_at >= v_lo and b.starts_at < (v_from + 1)::timestamp at time zone 'Europe/Athens'))$b$, 1)
  ) t(n, old, new, times) order by n loop
    if (length(v) - length(replace(v, e.old, ''))) / length(e.old) <> e.times then raise exception 'site_wa_tool_all is not as expected (piece %)', e.n; end if;
    v := replace(v, e.old, e.new);
  end loop;
  execute v;
end $mig$;
