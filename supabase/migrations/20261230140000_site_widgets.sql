-- Widgets on the home screen of an admin's phone or tablet (the store app).
--
-- A widget cannot sign in, so an admin who is signed in connects the device once. The device gets a key of
-- its own that can only read the numbers below; it can change nothing and open no other data. Only the key's
-- hash is kept. A home screen is seen by whoever is nearby, so clients' first names and amounts are left out
-- until they are switched on for that device, and phones and emails are never in it.
-- The words are written by the website (/api/widget), so they can change without a new app version.

create table if not exists salon_private.site_widget_devices (
  id uuid primary key default gen_random_uuid(),
  staff_id text not null references salon.site_staff(id) on delete cascade,
  key_hash text not null unique,
  name text not null default '',
  lang text not null default 'el' check (lang in ('el', 'en')),
  names boolean not null default false,         -- clients' first names
  money boolean not null default false,         -- value of the bookings
  created_at timestamptz not null default now(),
  seen_at timestamptz not null default now()    -- a key nobody used for 60 days stops working
);
alter table salon_private.site_widget_devices enable row level security;
revoke all on salon_private.site_widget_devices from public, anon, authenticated;

-- ---------- What a widget shows ----------

create or replace function salon_private.site_widget_numbers(p_names boolean, p_money boolean, p_now timestamptz default now()) returns jsonb
language plpgsql stable security definer set search_path = pg_catalog as $$
declare l timestamp := p_now at time zone 'Europe/Athens'; v_today date := l::date; v_day date := l::date; v_close time;
begin
  select (data -> 'hours' -> extract(dow from v_today)::int ->> 'close')::time into v_close from salon.site_settings where id = 1;
  -- When today is over, or the salon is closed, the next working day is the one to look at.
  if not (salon_private.site_report_open(v_today) and l::time < coalesce(v_close, '21:00'))
     and not exists (select 1 from salon.site_bookings b where b.kind = 'booking' and b.status = 'confirmed' and b.starts_at > p_now
       and b.starts_at < (v_today + 1)::timestamp at time zone 'Europe/Athens') then
    select coalesce(min(g::date), v_today) into v_day from generate_series(v_today + 1, v_today + 21, interval '1 day') g
      where salon_private.site_report_open(g::date) or exists (select 1 from salon.site_bookings b where b.kind = 'booking' and b.status = 'confirmed'
        and b.starts_at >= g::date::timestamp at time zone 'Europe/Athens' and b.starts_at < (g::date + 1)::timestamp at time zone 'Europe/Athens');
  end if;
  return jsonb_build_object(
    'now', extract(epoch from p_now)::bigint, 'today', v_today, 'day', v_day,
    'midnight', extract(epoch from (v_today + 1)::timestamp at time zone 'Europe/Athens')::bigint,
    'open', salon_private.site_report_open(v_day),
    'n', (salon_private.site_report_nums(v_day, v_day) ->> 'n')::int,
    'next', (select coalesce(jsonb_agg(jsonb_strip_nulls(jsonb_build_object('at', extract(epoch from x.starts_at)::bigint, 'time', to_char(x.starts_at at time zone 'Europe/Athens', 'HH24:MI'),
        'staff', x.staff, 'what', x.service_names, 'client', case when p_names then nullif(split_part(btrim(x.customer_name), ' ', 1), '') end)) order by x.starts_at, x.sort), '[]'::jsonb)
      from (select b.starts_at, b.service_names, b.customer_name, s.name staff, s.sort from salon.site_bookings b join salon.site_staff s on s.id = b.staff_id
        where b.kind = 'booking' and b.status = 'confirmed' and b.starts_at > p_now
          and b.starts_at >= v_day::timestamp at time zone 'Europe/Athens' and b.starts_at < (v_day + 1)::timestamp at time zone 'Europe/Athens'
        order by b.starts_at, s.sort limit 16) x),
    'team', salon_private.site_report_team(v_day),
    -- The next seven days, today first.
    'week', (select jsonb_agg(jsonb_build_object('day', g::date, 'open', salon_private.site_report_open(g::date), 'n', (salon_private.site_report_nums(g::date, g::date) ->> 'n')::int) order by g)
      from generate_series(v_today, v_today + 6, interval '1 day') g),
    'check', (select count(distinct (c ->> 'at', c ->> 'name')) from jsonb_array_elements(salon_private.site_report_checks(v_today, v_today + 6)) c where c ->> 'k' <> 'no_phone'),
    'confirm', salon_private.site_report_confirm(v_today, v_today + 6),
    'waitlist', (select count(*) from salon_private.site_waitlist w where w.status = 'waiting' and w.wanted_at > p_now and w.wanted_at < (v_today + 7)::timestamp at time zone 'Europe/Athens'),
    'chats', (select count(*) from salon_private.site_wa_chats where needs_reply),
    'orders', (select count(*) from salon.site_orders where status = 'new'),
    'new', salon_private.site_report_new(v_today),
    'new7', (select sum(salon_private.site_report_new(g::date)) from generate_series(v_today - 6, v_today, interval '1 day') g),
    -- The last seven days, today last.
    'visits', (select jsonb_agg(jsonb_build_object('day', g::date, 'n', (select count(distinct h.visitor) from salon.site_hits h where h.day = g::date and h.ev = 'view')) order by g)
      from generate_series(v_today - 6, v_today, interval '1 day') g))
    || case when p_money then jsonb_build_object('value', salon_private.site_report_nums(v_day, v_day) -> 'value', 'value7', salon_private.site_report_nums(v_today, v_today + 6) -> 'value') else '{}'::jsonb end;
end $$;

-- For the website: the numbers for one key, or nothing when the key is unknown, old, or its login is no longer an admin.
create or replace function salon.site_widget_data(p_key text) returns jsonb
language plpgsql volatile security definer set search_path = pg_catalog as $$
declare d salon_private.site_widget_devices;
begin
  select x.* into d from salon_private.site_widget_devices x join salon.site_staff s on s.id = x.staff_id and s.active and s.is_admin
    where x.key_hash = encode(sha256(convert_to(coalesce(p_key, ''), 'UTF8')), 'hex') and x.seen_at > now() - interval '60 days';
  if d.id is null then return null; end if;
  update salon_private.site_widget_devices set seen_at = now() where id = d.id and seen_at < now() - interval '1 hour';
  return salon_private.site_widget_numbers(d.names, d.money) || jsonb_build_object('lang', d.lang);
end $$;

-- ---------- Admin: this device and the others ----------

create or replace function salon.site_widget_state(p_id uuid default null) returns jsonb
language plpgsql stable security definer set search_path = pg_catalog as $$
declare me salon.site_staff := salon.site_me();
begin
  if salon.site_is_admin() is not true then raise exception 'forbidden'; end if;
  return (select coalesce(jsonb_agg(jsonb_build_object('id', d.id, 'name', d.name, 'login', s.name, 'this', d.id is not distinct from p_id, 'names', d.names, 'money', d.money) order by d.created_at), '[]'::jsonb)
    from salon_private.site_widget_devices d join salon.site_staff s on s.id = d.staff_id
    where (me.id = 'owner' or d.staff_id = me.id) and d.seen_at > now() - interval '60 days');
end $$;

-- The key is shown once, to the app on that device.
create or replace function salon.site_widget_connect(p_lang text default 'el') returns jsonb
language plpgsql volatile security definer set search_path = pg_catalog as $$
declare me salon.site_staff := salon.site_me(); v_key text := replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', ''); v_id uuid;
begin
  if salon.site_is_admin() is not true then raise exception 'forbidden'; end if;
  delete from salon_private.site_widget_devices where seen_at < now() - interval '60 days';
  if (select count(*) from salon_private.site_widget_devices) >= 40 then raise exception 'too_many'; end if;
  insert into salon_private.site_widget_devices (staff_id, key_hash, lang)
    values (me.id, encode(sha256(convert_to(v_key, 'UTF8')), 'hex'), case when p_lang = 'en' then 'en' else 'el' end) returning id into v_id;
  return jsonb_build_object('id', v_id, 'key', v_key);
end $$;

create or replace function salon.site_widget_set(p_id uuid, p_set jsonb) returns jsonb
language plpgsql volatile security definer set search_path = pg_catalog as $$
declare me salon.site_staff := salon.site_me(); k text; v jsonb;
begin
  if salon.site_is_admin() is not true then raise exception 'forbidden'; end if;
  for k, v in select * from jsonb_each(coalesce(p_set, '{}'::jsonb)) loop
    if not ((k in ('names', 'money') and jsonb_typeof(v) = 'boolean') or (k = 'name' and jsonb_typeof(v) = 'string') or (k = 'lang' and v in ('"el"', '"en"'))) then raise exception 'bad_value'; end if;
  end loop;
  update salon_private.site_widget_devices d set names = coalesce((p_set ->> 'names')::boolean, d.names), money = coalesce((p_set ->> 'money')::boolean, d.money), lang = coalesce(p_set ->> 'lang', d.lang),
    name = coalesce(left(btrim(regexp_replace(p_set ->> 'name', '[[:space:][:cntrl:]]+', ' ', 'g')), 40), d.name)
    where d.id = p_id and (me.id = 'owner' or d.staff_id = me.id);
  if not found then raise exception 'not_found'; end if;
  return salon.site_widget_state(p_id);
end $$;

create or replace function salon.site_widget_remove(p_id uuid) returns void
language plpgsql volatile security definer set search_path = pg_catalog as $$
declare me salon.site_staff := salon.site_me();
begin
  if salon.site_is_admin() is not true then raise exception 'forbidden'; end if;
  delete from salon_private.site_widget_devices where id = p_id and (me.id = 'owner' or staff_id = me.id);
end $$;

revoke execute on function salon_private.site_widget_numbers(boolean, boolean, timestamptz) from public, anon, authenticated;
revoke execute on function salon.site_widget_data(text), salon.site_widget_state(uuid), salon.site_widget_connect(text), salon.site_widget_set(uuid, jsonb), salon.site_widget_remove(uuid) from public, anon;
grant execute on function salon.site_widget_data(text) to anon, authenticated;
grant execute on function salon.site_widget_state(uuid), salon.site_widget_connect(text), salon.site_widget_set(uuid, jsonb), salon.site_widget_remove(uuid) to authenticated;
