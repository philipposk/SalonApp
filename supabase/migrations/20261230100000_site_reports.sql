-- Morning, evening and weekly briefs ("Αναφορές").
--
-- The database writes each brief once (salon_private.site_reports), whether or not anybody gets it
-- on WhatsApp, and the admin reads them under Admin > Reports. A linked phone (site_wa_admins) also
-- gets them on WhatsApp at its own times, once an admin switches that phone on (off at first).
-- The website sends them: /api/whatsapp/notify. All times are Athens time.
-- Nothing goes out on a day the salon is closed, and nothing is written for one unless it has bookings.

create table if not exists salon_private.site_reports (
  id uuid primary key default gen_random_uuid(),
  kind text not null check (kind in ('morning', 'evening', 'weekly')),
  day date not null,                            -- weekly: the Monday of the coming week
  data jsonb not null,
  updated_at timestamptz not null default now(),
  unique (kind, day)
);
create index if not exists site_reports_updated on salon_private.site_reports (updated_at desc, id);
-- What each linked phone gets. No row: switched off; once on, everything at the usual times.
create table if not exists salon_private.site_report_prefs (
  phone text primary key references salon.site_wa_admins(phone) on delete cascade,
  name text not null default '',
  active boolean not null default false,        -- gets briefs at all
  pause_from date, pause_to date,               -- nothing on these days (a holiday), both included
  morning boolean not null default true, morning_at time not null default '08:15',
  evening boolean not null default true, evening_at time,          -- null: 15 minutes after closing
  weekly boolean not null default true,
  weekly_day int check (weekly_day in (0, 1)),  -- null: the week's last open day; 0 Sunday, 1 Monday
  weekly_at time,                               -- null: 30 minutes after closing (12:00 on a Sunday or Monday)
  hide text[] not null default '{}',
  check (pause_to >= pause_from)
);
create table if not exists salon_private.site_report_sends (
  id uuid primary key default gen_random_uuid(),
  phone text not null,
  kind text not null,
  day date not null,
  asked boolean not null default false,         -- "Send now" in the admin, apart from the daily one
  status text not null default 'claimed' check (status in ('asked', 'claimed', 'sent', 'retry', 'failed')),
  via text,                                     -- text (inside WhatsApp's 24 hours) or template
  wa_id text,
  error text,
  tries int not null default 1,
  at timestamptz not null default now(),
  unique (phone, kind, day, asked)
);
alter table salon_private.site_reports enable row level security;
alter table salon_private.site_report_prefs enable row level security;
alter table salon_private.site_report_sends enable row level security;
revoke all on salon_private.site_reports, salon_private.site_report_prefs, salon_private.site_report_sends from public, anon, authenticated;

-- ---------- What goes in ----------

-- Open that day: the weekday has hours, and the day is not closed under Online booking.
create or replace function salon_private.site_report_open(p_day date) returns boolean
language sql stable security definer set search_path = pg_catalog as $$
  select coalesce((select jsonb_typeof(data -> 'hours' -> extract(dow from p_day)::int) = 'object'
    and (data -> 'fully_booked' is distinct from 'true'::jsonb or coalesce(data -> 'open_days' ? p_day::text, false))
    from salon.site_settings where id = 1), false)
$$;

-- Moving a booking online cancels the old row and makes a new one: such a row was not a cancellation.
create or replace function salon_private.site_report_moved(b salon.site_bookings) returns boolean
language sql stable security definer set search_path = pg_catalog as $$
  select b.status = 'cancelled' and exists (select 1 from salon.site_bookings n where n.kind = 'booking' and n.created_at > b.created_at
    and n.service_ids = b.service_ids and salon_private.site_wa_digits(n.customer_phone) = salon_private.site_wa_digits(b.customer_phone)
    and length(salon_private.site_wa_digits(b.customer_phone)) >= 8)
$$;

-- Counts and booking value for a range of days. "done" is what the salon marked as done; "unmarked" is
-- past and never marked, so nobody has said whether the client came.
create or replace function salon_private.site_report_nums(p_from date, p_to date) returns jsonb
language sql stable security definer set search_path = pg_catalog as $$
  with b as (
    select x.*, coalesce(x.price, 0) - coalesce(x.discount, 0) pay from salon.site_bookings x
    where x.kind = 'booking' and x.starts_at >= p_from::timestamp at time zone 'Europe/Athens' and x.starts_at < (p_to + 1)::timestamp at time zone 'Europe/Athens')
  select jsonb_build_object(
    'n', count(*) filter (where status in ('confirmed', 'done')), 'value', coalesce(sum(pay) filter (where status in ('confirmed', 'done')), 0),
    'done', count(*) filter (where status = 'done'), 'done_value', coalesce(sum(pay) filter (where status = 'done'), 0),
    'unmarked', count(*) filter (where status = 'confirmed' and ends_at < now()), 'unmarked_value', coalesce(sum(pay) filter (where status = 'confirmed' and ends_at < now()), 0),
    'no_show', count(*) filter (where status = 'no_show'),
    'cancelled', count(*) filter (where status = 'cancelled' and not salon_private.site_report_moved((select y from salon.site_bookings y where y.id = b.id))),
    'first', to_char(min(starts_at) filter (where status in ('confirmed', 'done')) at time zone 'Europe/Athens', 'HH24:MI'),
    'last', to_char(max(starts_at) filter (where status in ('confirmed', 'done')) at time zone 'Europe/Athens', 'HH24:MI'),
    'open_days', (select count(*) from generate_series(p_from, p_to, interval '1 day') g where salon_private.site_report_open(g::date)))
  from b
$$;

-- Bookings somebody should look at. The database itself refuses two bookings at once for the same person,
-- so overlaps cannot happen. New clients to call are counted apart (site_report_confirm).
create or replace function salon_private.site_report_checks(p_from date, p_to date) returns jsonb
language sql stable security definer set search_path = pg_catalog as $$
  with b as (
    select x.*, s.name staff, s.active staff_active, x.starts_at at time zone 'Europe/Athens' l0, x.ends_at at time zone 'Europe/Athens' l1,
      salon_private.site_wa_digits(x.customer_phone) d,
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
    union all select 'phone', l0, customer_name, staff, null, 1 from h where not coalesce(salon.site_phone_ok(customer_phone), false)
    union all select 'picks', l0, customer_name, staff, (select string_agg(salon_private.site_flag_text(f), ', ') from unnest(flags) f where f not in ('new_client', 'closed_ok')), 1
      from h where exists (select 1 from unnest(flags) f where f not in ('new_client', 'closed_ok'))
    union all select 'no_show', l0, customer_name, staff, null, 1 from h where length(d) >= 8 and exists (select 1 from salon.site_bookings o where o.status = 'no_show'
      and o.starts_at < h.starts_at and o.starts_at > h.starts_at - interval '1 year' and salon_private.site_wa_digits(o.customer_phone) = h.d)
    union all select 'same_phone', min(l0), (array_agg(customer_name order by l0))[1], null, null, count(*)::int from h where length(d) >= 8 group by d having count(*) >= 3
  )
  select coalesce(jsonb_agg(jsonb_strip_nulls(jsonb_build_object('k', k, 'at', to_char(l0, 'YYYY-MM-DD HH24:MI'), 'name', customer_name, 'staff', staff, 'note', note, 'n', n)) order by l0, k), '[]'::jsonb) from c
$$;

-- Website bookings from a phone the salon has not seen, not yet marked "Called, OK".
create or replace function salon_private.site_report_confirm(p_from date, p_to date) returns int
language sql stable security definer set search_path = pg_catalog as $$
  select count(*)::int from salon.site_bookings where kind = 'booking' and status = 'confirmed' and 'new_client' = any(flags)
    and starts_at >= p_from::timestamp at time zone 'Europe/Athens' and starts_at < (p_to + 1)::timestamp at time zone 'Europe/Athens'
$$;

-- One day per team member: bookings, first, end of the last, and free gaps of an hour or more.
create or replace function salon_private.site_report_team(p_day date) returns jsonb
language sql stable security definer set search_path = pg_catalog as $$
  with s as (
    select t.id, t.name, t.sort, case when t.active and t.listed and salon_private.site_report_open(p_day) then salon.site_staff_day_hours(t.id, p_day) end h,
      (select data -> 'hours' -> extract(dow from p_day)::int from salon.site_settings where id = 1) shop
    from salon.site_staff t
  ), w as (
    select s.*, case when jsonb_typeof(h) = 'object' and jsonb_typeof(shop) = 'object'
        and greatest((h ->> 'open')::time, (shop ->> 'open')::time) < least((h ->> 'close')::time, (shop ->> 'close')::time)
      then tsrange(p_day + greatest((h ->> 'open')::time, (shop ->> 'open')::time), p_day + least((h ->> 'close')::time, (shop ->> 'close')::time)) end work
    from s
  ), r as (
    select w.*, q.*, (select coalesce(jsonb_agg(jsonb_build_array(to_char(lower(g), 'HH24:MI'), to_char(upper(g), 'HH24:MI')) order by g), '[]'::jsonb)
        from unnest(tsmultirange(w.work) - coalesce(q.busy, '{}'::tsmultirange)) g where upper(g) - lower(g) >= interval '1 hour') free
    from w left join lateral (
      select count(*) filter (where b.kind = 'booking') n, min(b.starts_at at time zone 'Europe/Athens') filter (where b.kind = 'booking') f,
        max(b.ends_at at time zone 'Europe/Athens') filter (where b.kind = 'booking') l,
        range_agg(tsrange(b.starts_at at time zone 'Europe/Athens', b.ends_at at time zone 'Europe/Athens')) busy
      from salon.site_bookings b where b.staff_id = w.id and b.status in ('confirmed', 'done')
        and b.starts_at < (p_day + 1)::timestamp at time zone 'Europe/Athens' and b.ends_at > p_day::timestamp at time zone 'Europe/Athens') q on true
  )
  select coalesce(jsonb_agg(jsonb_strip_nulls(jsonb_build_object('name', name, 'n', n, 'first', to_char(f, 'HH24:MI'), 'last', to_char(l, 'HH24:MI'),
    'free', free, 'all_day', case when work is not null and n = 0 and free = jsonb_build_array(jsonb_build_array(to_char(lower(work), 'HH24:MI'), to_char(upper(work), 'HH24:MI'))) then true end)) order by sort, name), '[]'::jsonb)
  from r where work is not null or n > 0
$$;

-- Who is off on a day they normally work, on days the salon is open: a changed day, or time blocked for most of it.
create or replace function salon_private.site_report_off(p_from date, p_to date) returns jsonb
language sql stable security definer set search_path = pg_catalog as $$
  select coalesce(jsonb_agg(jsonb_build_object('name', name, 'days', days) order by sort), '[]'::jsonb) from (
    select s.name, s.sort, jsonb_agg(g::date order by g) days
    from salon.site_staff s cross join generate_series(p_from, p_to, interval '1 day') g
    where s.active and s.listed and salon_private.site_report_open(g::date) and jsonb_typeof(s.hours -> extract(dow from g)::int) = 'object'
      and (jsonb_typeof(salon.site_staff_day_hours(s.id, g::date)) is distinct from 'object'
        or coalesce((select sum(extract(epoch from b.ends_at - b.starts_at)) from salon.site_bookings b where b.staff_id = s.id and b.kind = 'block' and b.status = 'confirmed'
            and (b.starts_at at time zone 'Europe/Athens')::date = g::date), 0)
          >= 0.75 * extract(epoch from (salon.site_staff_day_hours(s.id, g::date) ->> 'close')::time - (salon.site_staff_day_hours(s.id, g::date) ->> 'open')::time))
    group by s.id, s.name, s.sort) x
$$;

-- Bookings made that day, without the ones that only changed time.
create or replace function salon_private.site_report_new(p_day date) returns int
language sql stable security definer set search_path = pg_catalog as $$
  select count(*)::int from salon.site_bookings b where b.kind = 'booking' and b.status in ('confirmed', 'done')
    and b.created_at >= p_day::timestamp at time zone 'Europe/Athens' and b.created_at < (p_day + 1)::timestamp at time zone 'Europe/Athens'
    and not exists (select 1 from salon.site_bookings o where o.status = 'cancelled' and o.created_at < b.created_at and o.service_ids = b.service_ids
      and length(salon_private.site_wa_digits(b.customer_phone)) >= 8 and salon_private.site_wa_digits(o.customer_phone) = salon_private.site_wa_digits(b.customer_phone))
$$;

-- The last open day of the week (Monday to Sunday) that p_day is in; null when the salon is closed all week.
create or replace function salon_private.site_report_week_end(p_day date) returns date
language sql stable security definer set search_path = pg_catalog as $$
  select max(g::date) from generate_series(date_trunc('week', p_day::timestamp), date_trunc('week', p_day::timestamp) + interval '6 days', interval '1 day') g
    where salon_private.site_report_open(g::date)
$$;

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
        'checks', jsonb_array_length(salon_private.site_report_checks(v_next, v_next)), 'confirm', salon_private.site_report_confirm(v_next, v_next)) end,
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

-- ---------- When ----------

-- A weekly brief is filed under the Monday it looks ahead to: next Monday, or today for a phone that gets it on Mondays.
create or replace function salon_private.site_report_key(p_kind text, p_today date) returns date
language sql stable security definer set search_path = pg_catalog as $$
  select case when p_kind <> 'weekly' then p_today
    when extract(dow from p_today) = 1 and salon_private.site_report_week_end(p_today) is distinct from p_today then p_today
    else date_trunc('week', p_today::timestamp)::date + 7 end
$$;
create or replace function salon_private.site_report_after_close(p_day date, p_minutes int) returns time
language sql stable security definer set search_path = pg_catalog as $$
  select coalesce((select least((data -> 'hours' -> extract(dow from p_day)::int ->> 'close')::time, '22:30'::time) from salon.site_settings where id = 1), '21:00'::time) + make_interval(mins => p_minutes)
$$;
create or replace function salon_private.site_report_applies(p_kind text, p_day date) returns boolean
language sql stable security definer set search_path = pg_catalog as $$
  select p_kind = 'weekly' or salon_private.site_report_open(p_day) or exists (select 1 from salon.site_bookings b where b.kind = 'booking' and b.status <> 'cancelled'
    and b.starts_at >= p_day::timestamp at time zone 'Europe/Athens' and b.starts_at < (p_day + 1)::timestamp at time zone 'Europe/Athens')
$$;

-- WhatsApp stays quiet on closed days, also when a booking was left on one. The weekly brief goes out on its
-- own day. A closed day counts as open once the salon has said its booking stands ("closed_ok").
create or replace function salon_private.site_report_goes_out(p_kind text, p_day date) returns boolean
language sql stable security definer set search_path = pg_catalog as $$
  select p_kind = 'weekly' or salon_private.site_report_open(p_day) or exists (select 1 from salon.site_bookings b where b.kind = 'booking' and b.status in ('confirmed', 'done') and 'closed_ok' = any(b.flags)
    and b.starts_at >= p_day::timestamp at time zone 'Europe/Athens' and b.starts_at < (p_day + 1)::timestamp at time zone 'Europe/Athens')
$$;

create or replace function salon_private.site_report_save(p_kind text, p_day date) returns salon_private.site_reports
language sql volatile security definer set search_path = pg_catalog as $$
  insert into salon_private.site_reports as r (kind, day, data) values (p_kind, p_day, salon_private.site_report_data(p_kind, p_day))
    on conflict (kind, day) do update
      -- asked for again on the Sunday, the weekly brief keeps Saturday's part about the day
      set data = excluded.data || case when excluded.data -> 'today' = 'null'::jsonb then jsonb_build_object('today', r.data -> 'today') else '{}'::jsonb end, updated_at = now() returning r.*
$$;

-- What each phone gets, defaults filled in.
create or replace function salon_private.site_report_pref(p_phone text) returns jsonb
language sql stable security definer set search_path = pg_catalog as $$
  select jsonb_build_object('name', coalesce(p.name, ''), 'active', coalesce(p.active, false), 'pause_from', p.pause_from, 'pause_to', p.pause_to, 'morning', coalesce(p.morning, true), 'morning_at', to_char(coalesce(p.morning_at, '08:15'), 'HH24:MI'),
    'evening', coalesce(p.evening, true), 'evening_at', to_char(p.evening_at, 'HH24:MI'), 'weekly', coalesce(p.weekly, true),
    'weekly_at', to_char(p.weekly_at, 'HH24:MI'), 'weekly_day', p.weekly_day, 'hide', to_jsonb(coalesce(p.hide, '{}')))
  from (select 1) o left join salon_private.site_report_prefs p on p.phone = p_phone
$$;

-- Without evening briefs, the weekly one leaves the day out too.
create or replace function salon_private.site_report_hide(p_phone text) returns jsonb
language sql stable security definer set search_path = pg_catalog as $$
  select (p -> 'hide') || case when (p ->> 'evening')::boolean then '[]'::jsonb else '["today"]'::jsonb end from (select salon_private.site_report_pref(p_phone) p) x
$$;

-- Due on WhatsApp now: from the chosen time and for an hour after it, once per phone.
create or replace function salon_private.site_report_due_now(p_now timestamptz default now()) returns table (phone text, kind text, day date, asked boolean)
language sql stable security definer set search_path = pg_catalog as $$
  with n as (select p_now at time zone 'Europe/Athens' l), a as (
    select x.phone, salon_private.site_report_pref(x.phone) p from salon.site_wa_admins x
    where salon_private.site_wa_on('team') and (salon_private.site_wa_staff(x.phone)).id is not null
  ), n2 as (select a.* from a, n where (p ->> 'active')::boolean
      and not coalesce(n.l::date between (p ->> 'pause_from')::date and (p ->> 'pause_to')::date, false)
  ), d as (
    select a.phone, 'morning' kind, (p ->> 'morning_at')::time at from n2 a where (p ->> 'morning')::boolean
    union all select a.phone, 'evening', coalesce((p ->> 'evening_at')::time, salon_private.site_report_after_close(n.l::date, 15)) from n2 a, n where (p ->> 'evening')::boolean
      -- one message on the week's last evening: the weekly brief, with the day in it
      and not coalesce((p ->> 'weekly')::boolean and p ->> 'weekly_day' is null and salon_private.site_report_week_end(n.l::date) = n.l::date, false)
    union all select a.phone, 'weekly', coalesce((p ->> 'weekly_at')::time, case when p ->> 'weekly_day' is null then salon_private.site_report_after_close(n.l::date, 30) else '12:00'::time end)
      from n2 a, n where (p ->> 'weekly')::boolean
      and case when p ->> 'weekly_day' is null then salon_private.site_report_week_end(n.l::date) = n.l::date else (p ->> 'weekly_day')::int = extract(dow from n.l)::int end
  )
  select d.phone, d.kind, salon_private.site_report_key(d.kind, n.l::date), false from d, n
  where n.l >= n.l::date + d.at and n.l < n.l::date + d.at + interval '1 hour'
    and salon_private.site_report_goes_out(d.kind, n.l::date)
    and not exists (select 1 from salon_private.site_report_sends s where not s.asked and s.phone = d.phone and s.kind = d.kind and s.day = salon_private.site_report_key(d.kind, n.l::date)
      and not (s.tries < 5 and (s.status = 'retry' or (s.status = 'claimed' and s.at < p_now - interval '10 minutes'))))
  union all
  select a.phone, s.kind, s.day, true from a join salon_private.site_report_sends s on s.phone = a.phone
  where s.asked and s.at > p_now - interval '1 hour'
    and (s.status = 'asked' or (s.tries < 5 and (s.status = 'retry' or (s.status = 'claimed' and s.at < p_now - interval '10 minutes'))))
$$;

create or replace function salon_private.site_report_wake() returns void
language plpgsql volatile security definer set search_path = pg_catalog as $$
begin
  if exists (select 1 from salon_private.site_report_due_now()) then
    perform net.http_post(url := 'https://emilynailbar.gr/api/whatsapp/notify', body := '{}'::jsonb);
  end if;
end $$;

-- Every 5 minutes: write the briefs that are due, and wake the website if a phone is waiting for one.
create or replace function salon_private.site_report_tick() returns void
language plpgsql volatile security definer set search_path = pg_catalog as $$
declare l timestamp := now() at time zone 'Europe/Athens'; k text; v_at time;
begin
  foreach k in array array['morning', 'evening', 'weekly'] loop
    -- a week the salon is closed throughout still gets its overview in the admin, on Saturday
    continue when k = 'weekly' and l::date <> coalesce(salon_private.site_report_week_end(l::date), date_trunc('week', l)::date + 5);
    v_at := case k when 'morning' then '08:15'::time when 'weekly' then salon_private.site_report_after_close(l::date, 30) else salon_private.site_report_after_close(l::date, 15) end;
    if l::time >= v_at and salon_private.site_report_applies(k, l::date)
       and not exists (select 1 from salon_private.site_reports r where r.kind = k and r.day = salon_private.site_report_key(k, l::date)
         and (k = 'morning' or r.updated_at >= (l::date + v_at) at time zone 'Europe/Athens')) then -- one asked for earlier in the day is brought up to date
      perform salon_private.site_report_save(k, salon_private.site_report_key(k, l::date));
    end if;
  end loop;
  perform salon_private.site_report_wake();
end $$;

-- ---------- Settings of one phone ----------

create or replace function salon_private.site_report_pref_set(p_phone text, p_set jsonb) returns jsonb
language plpgsql volatile security definer set search_path = pg_catalog as $$
declare k text; v jsonb; t time; r salon_private.site_report_prefs;
begin
  if not exists (select 1 from salon.site_wa_admins a where a.phone = p_phone) then raise exception 'not_found'; end if;
  insert into salon_private.site_report_prefs (phone) values (p_phone) on conflict do nothing;
  select * into r from salon_private.site_report_prefs where phone = p_phone for update;
  for k, v in select * from jsonb_each(coalesce(p_set, '{}'::jsonb)) loop
    if k in ('active', 'morning', 'evening', 'weekly') then
      if jsonb_typeof(v) <> 'boolean' then raise exception 'bad_value'; end if;
      if k = 'active' then r.active := v::boolean; elsif k = 'morning' then r.morning := v::boolean; elsif k = 'evening' then r.evening := v::boolean; else r.weekly := v::boolean; end if;
    elsif k in ('morning_at', 'evening_at', 'weekly_at') then
      if v = 'null'::jsonb and k = 'evening_at' then r.evening_at := null; continue; end if; -- back to "after closing"
      if v = 'null'::jsonb and k = 'weekly_at' then r.weekly_at := null; continue; end if;
      if coalesce(v #>> '{}', '') !~ '^([01]?[0-9]|2[0-3]):[0-5][0-9]$' then raise exception 'bad_time'; end if;
      t := (v #>> '{}')::time;
      t := t - make_interval(mins => extract(minute from t)::int % 5); -- they go out on the 5 minutes
      if k = 'morning_at' then if t not between '05:00' and '14:00' then raise exception 'bad_time'; end if; r.morning_at := t;
      elsif k = 'evening_at' then if t not between '14:00' and '23:00' then raise exception 'bad_time'; end if; r.evening_at := t;
      else if t not between '06:00' and '23:00' then raise exception 'bad_time'; end if; r.weekly_at := t; end if;
    elsif k in ('pause_from', 'pause_to') then
      if v <> 'null'::jsonb and coalesce(v #>> '{}', '') !~ '^20[0-9]{2}-[01][0-9]-[0-3][0-9]$' then raise exception 'bad_date'; end if;
      begin
        if k = 'pause_from' then r.pause_from := (v #>> '{}')::date; else r.pause_to := (v #>> '{}')::date; end if;
      exception when datetime_field_overflow or invalid_datetime_format then raise exception 'bad_date'; end;
    elsif k = 'weekly_day' then
      if v not in ('0'::jsonb, '1'::jsonb, 'null'::jsonb) then raise exception 'bad_value'; end if; r.weekly_day := (v #>> '{}')::int;
    elsif k = 'hide' then
      if jsonb_typeof(v) <> 'array' then raise exception 'bad_value'; end if;
      select coalesce(array_agg(distinct x), '{}') into r.hide from jsonb_array_elements_text(v) x where x in ('money', 'team', 'gaps', 'checks', 'new', 'next', 'compare', 'days');
    elsif k = 'name' then r.name := left(btrim(regexp_replace(coalesce(v #>> '{}', ''), '[[:space:][:cntrl:]]+', ' ', 'g')), 40);
    else raise exception 'bad_value'; end if;
  end loop;
  if (r.pause_from is null) <> (r.pause_to is null) or r.pause_to < r.pause_from then raise exception 'bad_date'; end if;
  update salon_private.site_report_prefs p set name = r.name, active = r.active, pause_from = r.pause_from, pause_to = r.pause_to, morning = r.morning, morning_at = r.morning_at, evening = r.evening, evening_at = r.evening_at,
    weekly = r.weekly, weekly_at = r.weekly_at, weekly_day = r.weekly_day, hide = r.hide where p.phone = p_phone;
  return salon_private.site_report_pref(p_phone);
end $$;

-- ---------- Website server (TRYON_SECRET) ----------

-- Hands the briefs due now to the website, each one once.
create or replace function salon.site_report_due(p_secret text) returns jsonb
language plpgsql volatile security definer set search_path = pg_catalog as $$
declare d record; v_id uuid; v_today date := (now() at time zone 'Europe/Athens')::date; r salon_private.site_reports; j jsonb := '[]'::jsonb;
begin
  if not salon_private.site_wa_ok(p_secret) then raise exception 'unauthorized'; end if;
  perform pg_advisory_xact_lock(hashtext('salon-report-due'));
  for d in select * from salon_private.site_report_due_now() loop
    insert into salon_private.site_report_sends as s (phone, kind, day, asked) values (d.phone, d.kind, d.day, d.asked)
      on conflict (phone, kind, day, asked) do update set status = 'claimed', tries = s.tries + 1, at = now() returning id into v_id;
    if r.kind is distinct from d.kind or r.day is distinct from d.day then
      if d.day = salon_private.site_report_key(d.kind, v_today) then r := salon_private.site_report_save(d.kind, d.day);
      else r := null; r.kind := d.kind; r.day := d.day; r.data := salon_private.site_report_data(d.kind, d.day); end if; -- a sample of another day is not kept
    end if;
    j := j || jsonb_build_object('send', v_id, 'phone', d.phone, 'report', jsonb_build_object('id', r.id, 'kind', r.kind, 'day', r.day, 'data', r.data),
      'hide', salon_private.site_report_hide(d.phone),
      -- WhatsApp lets the salon write freely for 24 hours after the person's last message
      'free', exists (select 1 from salon.site_wa_log l where l.phone = d.phone and l.role = 'user' and l.created_at > now() - interval '23 hours 55 minutes')
        or exists (select 1 from salon_private.site_wa_chats c where c.phone = d.phone and c.last_in_at > now() - interval '23 hours 55 minutes'),
      'first', not exists (select 1 from salon_private.site_report_sends o where o.phone = d.phone and o.status = 'sent'));
  end loop;
  return j;
end $$;

create or replace function salon.site_report_sent(p_secret text, p_id uuid, p_status text, p_via text, p_wa_id text, p_error text) returns void
language plpgsql volatile security definer set search_path = pg_catalog as $$
begin
  if not salon_private.site_wa_ok(p_secret) then raise exception 'unauthorized'; end if;
  update salon_private.site_report_sends set status = p_status, via = p_via, wa_id = p_wa_id, error = left(p_error, 300), at = now() where id = p_id;
end $$;

-- One brief for a linked phone that asked for it. p_day null: today's (or this week's), worked out now.
-- With a day (the button under a brief): the one that was sent, or for a sample the same day again.
create or replace function salon.site_report_read(p_secret text, p_phone text, p_kind text, p_day date default null) returns jsonb
language plpgsql volatile security definer set search_path = pg_catalog as $$
declare r salon_private.site_reports; v_now date := salon_private.site_report_key(p_kind, (now() at time zone 'Europe/Athens')::date);
begin
  if not salon_private.site_wa_ok(p_secret) or (salon_private.site_wa_staff(p_phone)).id is null then return jsonb_build_object('error', 'not_admin'); end if;
  if p_kind not in ('morning', 'evening', 'weekly') then return jsonb_build_object('error', 'unknown kind'); end if;
  if p_day is null then r := salon_private.site_report_save(p_kind, v_now);
  else
    select * into r from salon_private.site_reports x where x.kind = p_kind and x.day = p_day;
    if r.id is null and abs(p_day - v_now) <= 31 then r.kind := p_kind; r.day := p_day; r.data := salon_private.site_report_data(p_kind, p_day); end if;
  end if;
  if r.data is null then return jsonb_build_object('error', 'not found'); end if;
  return jsonb_build_object('report', jsonb_build_object('id', r.id, 'kind', r.kind, 'day', r.day, 'data', r.data), 'hide', salon_private.site_report_hide(p_phone));
end $$;

-- The assistant changes only the settings of the phone it is talking to: p_phone comes from WhatsApp, never from the AI.
-- Whether a phone gets briefs at all (active) is decided in the admin, not in the chat.
create or replace function salon.site_report_mine(p_secret text, p_phone text, p_set jsonb default '{}'::jsonb) returns jsonb
language plpgsql volatile security definer set search_path = pg_catalog as $$
begin
  if not salon_private.site_wa_ok(p_secret) or (salon_private.site_wa_staff(p_phone)).id is null then return jsonb_build_object('error', 'not_admin'); end if;
  if coalesce(p_set, '{}'::jsonb) = '{}'::jsonb then return salon_private.site_report_pref(p_phone) - 'name'; end if;
  return salon_private.site_report_pref_set(p_phone, p_set - 'name' - 'active') - 'name';
exception when raise_exception or invalid_text_representation then return jsonb_build_object('error', sqlerrm);
end $$;

-- ---------- Admin > Reports (signed-in admins) ----------

create or replace function salon.site_reports_list(p_kind text default null, p_before timestamptz default null, p_id uuid default null) returns jsonb
language plpgsql stable security definer set search_path = pg_catalog as $$
begin
  if salon.site_is_admin() is not true then raise exception 'not_admin'; end if;
  return coalesce((select jsonb_agg(jsonb_build_object('id', x.id, 'kind', x.kind, 'day', x.day, 'data', x.data, 'updated_at', x.updated_at) order by x.updated_at desc)
    from (select * from salon_private.site_reports r where case when p_id is not null then r.id = p_id
        else (p_kind is null or r.kind = p_kind) and (p_before is null or r.updated_at < p_before) end order by r.updated_at desc limit 20) x), '[]'::jsonb);
end $$;

create or replace function salon.site_report_week() returns jsonb
language plpgsql stable security definer set search_path = pg_catalog as $$
declare m date := date_trunc('week', now() at time zone 'Europe/Athens')::date;
begin
  if salon.site_is_admin() is not true then raise exception 'not_admin'; end if;
  return jsonb_build_object('from', m, 'this', salon_private.site_report_nums(m, m + 6), 'next', salon_private.site_report_nums(m + 7, m + 13));
end $$;

create or replace function salon.site_report_phones() returns jsonb
language plpgsql stable security definer set search_path = pg_catalog as $$
begin
  if salon.site_is_admin() is not true then raise exception 'not_admin'; end if;
  return coalesce((select jsonb_agg(salon_private.site_report_pref(a.phone) || jsonb_build_object('phone', a.phone,
    'last', (select jsonb_build_object('at', s.at, 'kind', s.kind, 'status', case when dl.status = 'failed' then 'failed' else s.status end, 'error', coalesce(dl.error, s.error))
      from salon_private.site_report_sends s left join salon_private.site_wa_delivery dl on dl.wa_id = s.wa_id
      where s.phone = a.phone order by s.at desc limit 1)) order by a.linked_at) from salon.site_wa_admins a), '[]'::jsonb);
end $$;

create or replace function salon.site_report_phone_set(p_phone text, p_set jsonb) returns jsonb
language plpgsql volatile security definer set search_path = pg_catalog as $$
begin
  if salon.site_is_admin() is not true then raise exception 'not_admin'; end if;
  return salon_private.site_report_pref_set(p_phone, p_set);
end $$;

-- "Send now": to that one phone, whatever its settings. p_day: another day, to try it out.
create or replace function salon_private.site_report_ask(p_phone text, p_kind text, p_day date default null) returns void
language plpgsql volatile security definer set search_path = pg_catalog as $$
begin
  if not exists (select 1 from salon.site_wa_admins a where a.phone = p_phone) then raise exception 'not_found'; end if;
  if p_kind not in ('morning', 'evening', 'weekly') then raise exception 'bad_value'; end if;
  insert into salon_private.site_report_sends (phone, kind, day, asked, status, tries)
    values (p_phone, p_kind, coalesce(p_day, salon_private.site_report_key(p_kind, (now() at time zone 'Europe/Athens')::date)), true, 'asked', 0)
    on conflict (phone, kind, day, asked) do update set status = 'asked', tries = 0, at = now(), wa_id = null, error = null;
  perform salon_private.site_report_wake();
end $$;
create or replace function salon.site_report_send_now(p_phone text, p_kind text) returns void
language plpgsql volatile security definer set search_path = pg_catalog as $$
begin
  if salon.site_is_admin() is not true then raise exception 'not_admin'; end if;
  perform salon_private.site_report_ask(p_phone, p_kind);
end $$;

-- ---------- Who may call what ----------
do $$ declare f regprocedure; begin
  for f in select p.oid::regprocedure from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where (n.nspname = 'salon_private' and p.proname like 'site\_report%') or (n.nspname = 'salon' and p.proname like 'site\_report%') loop
    execute format('revoke all on function %s from public, anon, authenticated', f);
  end loop;
end $$;
grant execute on function salon.site_report_due(text), salon.site_report_sent(text, uuid, text, text, text, text), salon.site_report_read(text, text, text, date), salon.site_report_mine(text, text, jsonb) to anon, authenticated;
grant execute on function salon.site_reports_list(text, timestamptz, uuid), salon.site_report_week(), salon.site_report_phones(), salon.site_report_phone_set(text, jsonb), salon.site_report_send_now(text, text) to authenticated;

select cron.schedule('salon-reports', '*/5 * * * *', 'select salon_private.site_report_tick()');
-- Clients' names leave the briefs after 90 days; the numbers stay for 2 years.
select cron.schedule('salon-reports-clean', '47 3 * * *', $$update salon_private.site_reports set data = data - 'checks' where data ? 'checks' and updated_at < now() - interval '90 days'; delete from salon_private.site_reports where updated_at < now() - interval '2 years'; delete from salon_private.site_report_sends where at < now() - interval '90 days'$$);
