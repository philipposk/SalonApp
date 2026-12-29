-- Notifications on the admins' own phones (web push).
--
-- Settings belong to a device, not to a login, because the salon shares one admin login. A device gets
-- nothing until someone turns notifications on there. It then gets only what needs a look; every new
-- booking, change and cancellation are extra switches, off at first.
-- Only what clients do counts: the team never hears about its own work.
-- The website sends them (/api/push), because the signing key and encryption live there.
-- At first only the owner's login can turn them on; site_settings.data.push.all opens them to all admins.

create table if not exists salon_private.site_push_key (
  id int primary key default 1 check (id = 1),
  public_key text not null,
  private_key text not null
);
create table if not exists salon_private.site_push_devices (
  id uuid primary key default gen_random_uuid(),
  staff_id text not null references salon.site_staff(id) on delete cascade,
  endpoint text not null unique,
  p256dh text not null,
  auth text not null,
  name text not null default '',
  every_new boolean not null default false,
  every_move boolean not null default false,
  every_cancel boolean not null default false,
  quiet_from time not null default '21:30',
  quiet_to time not null default '08:30',
  created_at timestamptz not null default now(),
  seen_at timestamptz not null default now(),
  routine_at timestamptz                        -- the last one that was not important: at most one every 15 minutes
);
create table if not exists salon_private.site_push_events (
  id bigserial primary key,
  kind text not null check (kind in ('new', 'moved', 'cancelled', 'chat', 'test')),
  booking_id uuid references salon.site_bookings(id) on delete cascade,
  old_start timestamptz,                        -- moved: the time before
  phone text,                                   -- chat: whose
  device_id uuid references salon_private.site_push_devices(id) on delete cascade, -- test: only this one
  reasons text[] not null default '{}',         -- why it is important; empty: routine
  at timestamptz not null default now()
);
create index if not exists site_push_events_at on salon_private.site_push_events (at);
create table if not exists salon_private.site_push_sends (
  event_id bigint not null references salon_private.site_push_events(id) on delete cascade,
  device_id uuid not null references salon_private.site_push_devices(id) on delete cascade,
  status text not null default 'claimed' check (status in ('claimed', 'sent', 'retry', 'failed')),
  tries int not null default 1,
  at timestamptz not null default now(),
  primary key (event_id, device_id)
);
alter table salon_private.site_push_key enable row level security;
alter table salon_private.site_push_devices enable row level security;
alter table salon_private.site_push_events enable row level security;
alter table salon_private.site_push_sends enable row level security;
revoke all on salon_private.site_push_key, salon_private.site_push_devices, salon_private.site_push_events, salon_private.site_push_sends from public, anon, authenticated;
revoke all on sequence salon_private.site_push_events_id_seq from public, anon, authenticated;

-- ---------- Who and when ----------

create or replace function salon_private.site_push_may(s salon.site_staff) returns boolean
language sql stable security definer set search_path = pg_catalog as $$
  select coalesce(s.active and s.is_admin and (s.id = 'owner'
    or (select data #> '{push,all}' = 'true'::jsonb from salon.site_settings where id = 1)), false)
$$;

create or replace function salon_private.site_push_open(p_day date) returns boolean
language sql stable security definer set search_path = pg_catalog as $$
  select coalesce((select jsonb_typeof(data -> 'hours' -> extract(dow from p_day)::int) = 'object'
    and (data -> 'fully_booked' is distinct from 'true'::jsonb or coalesce(data -> 'open_days' ? p_day::text, false))
    from salon.site_settings where id = 1), false)
$$;

-- The next day the salon works after p_day (tomorrow when it never opens in the next two weeks).
create or replace function salon_private.site_push_next_open(p_day date) returns date
language sql stable security definer set search_path = pg_catalog as $$
  select coalesce((select min(g::date) from generate_series(p_day + 1, p_day + 14, interval '1 day') g where salon_private.site_push_open(g::date)), p_day + 1)
$$;

-- Nothing at night or on days the salon is closed: it waits for the next open morning.
create or replace function salon_private.site_push_quiet(d salon_private.site_push_devices, p_now timestamptz) returns boolean
language sql stable security definer set search_path = pg_catalog as $$
  select not salon_private.site_push_open(l::date) or case
    when d.quiet_from = d.quiet_to then false
    when d.quiet_from < d.quiet_to then l::time >= d.quiet_from and l::time < d.quiet_to
    else l::time >= d.quiet_from or l::time < d.quiet_to end
  from (select p_now at time zone 'Europe/Athens' l) x
$$;

-- ---------- What is important ----------

create or replace function salon_private.site_push_reasons(b salon.site_bookings, p_kind text, p_old_start timestamptz) returns text[]
language plpgsql stable security definer set search_path = pg_catalog as $$
declare r text[] := '{}'; v_today date := (now() at time zone 'Europe/Athens')::date;
  v_soon date := salon_private.site_push_next_open(v_today); d text := salon_private.site_wa_digits(b.customer_phone);
begin
  -- A place that opens up today or on the next working day can still be filled.
  if p_kind = 'cancelled' and (b.starts_at at time zone 'Europe/Athens')::date <= v_soon then r := r || 'gap'::text; end if;
  if p_kind = 'moved' and (p_old_start at time zone 'Europe/Athens')::date <= v_soon then r := r || 'gap'::text; end if;
  if p_kind = 'cancelled' then return r; end if;
  if b.starts_at < now() + interval '3 hours' then r := r || 'soon'::text; end if;
  -- "new_client" is not one: most online bookings carry it, and the briefs count them.
  r := r || array(select f from unnest(b.flags) f where f not in ('new_client', 'closed_ok'));
  if length(d) >= 8 and d !~ '^0+$' then -- the salon writes zeros when there is no phone
    if exists (select 1 from salon.site_bookings o where o.status = 'no_show' and o.starts_at > now() - interval '1 year' and salon_private.site_wa_digits(o.customer_phone) = d) then r := r || 'no_show'::text; end if;
    if p_kind = 'new' and (select count(*) from salon.site_bookings o where o.kind = 'booking' and o.status = 'confirmed' and o.starts_at > now() and salon_private.site_wa_digits(o.customer_phone) = d) >= 3 then r := r || 'many'::text; end if;
  end if;
  return r;
end $$;

-- ---------- Due now ----------

create or replace function salon_private.site_push_due(p_now timestamptz default now()) returns table (device_id uuid, event_id bigint, important boolean)
language sql stable security definer set search_path = pg_catalog as $$
  select d.id, e.id, e.kind = 'test' or cardinality(e.reasons) > 0
  from salon_private.site_push_devices d
  join salon.site_staff s on s.id = d.staff_id and salon_private.site_push_may(s)
  join salon_private.site_push_events e on e.at >= d.created_at and e.at > p_now - interval '3 days'
  left join salon.site_bookings b on b.id = e.booking_id
  left join salon_private.site_push_sends x on x.event_id = e.id and x.device_id = d.id
  where (x.event_id is null or (x.tries < 4 and (x.status = 'retry' or (x.status = 'claimed' and x.at < p_now - interval '10 minutes'))))
    and case e.kind
      when 'test' then e.device_id = d.id and e.at > p_now - interval '10 minutes'
      when 'chat' then exists (select 1 from salon_private.site_wa_chats c where c.phone = e.phone and c.needs_reply)
      -- no longer worth a message: the visit has passed, or the booking has changed again since
      when 'cancelled' then b.starts_at > p_now
      else b.starts_at > p_now and b.status = 'confirmed' end
    and (e.kind = 'test' or not salon_private.site_push_quiet(d, p_now))
    and (e.kind = 'test' or cardinality(e.reasons) > 0
      or ((d.routine_at is null or d.routine_at < p_now - interval '15 minutes')
        and case e.kind when 'new' then d.every_new when 'moved' then d.every_move when 'cancelled' then d.every_cancel else false end))
$$;

create or replace function salon_private.site_push_wake() returns void
language plpgsql volatile security definer set search_path = pg_catalog as $$
begin
  if exists (select 1 from salon_private.site_push_due()) then
    perform net.http_post(url := 'https://emilynailbar.gr/api/push', body := '{}'::jsonb);
  end if;
end $$;

-- ---------- Events ----------

-- A fault here must never stop a booking, so every step is inside its own exception block.
create or replace function salon.site_bookings_push() returns trigger
language plpgsql security definer set search_path = pg_catalog as $$
declare v_moving boolean := coalesce(current_setting('salon.rescheduling', true), '') = '1'; v_kind text; v_old timestamptz;
begin
  begin
    if new.kind is distinct from 'booking' or salon.site_is_staff() or coalesce(current_setting('request.jwt.claims', true), '') = '' then return null; end if;
    if tg_op = 'INSERT' then
      if new.status <> 'confirmed' then return null; end if;
      -- Moving online cancels the old row and adds a new one, in one step.
      v_kind := case when v_moving then 'moved' else 'new' end;
      if v_moving then v_old := nullif(current_setting('salon.push_old', true), '')::timestamptz; end if;
    elsif old.status = 'confirmed' and new.status = 'cancelled' then
      if v_moving then perform set_config('salon.push_old', old.starts_at::text, true); return null; end if;
      v_kind := 'cancelled';
    else return null; end if;
    if not exists (select 1 from salon_private.site_push_devices) then return null; end if;
    insert into salon_private.site_push_events (kind, booking_id, old_start, reasons)
      values (v_kind, new.id, v_old, salon_private.site_push_reasons(new, v_kind, v_old));
    perform salon_private.site_push_wake();
  exception when others then raise warning 'site_bookings_push: %', sqlerrm; end;
  return null;
end $$;
create or replace trigger site_bookings_push after insert or update of status on salon.site_bookings
  for each row execute function salon.site_bookings_push();

-- A client on WhatsApp is waiting for a person.
create or replace function salon_private.site_wa_chats_push() returns trigger
language plpgsql security definer set search_path = pg_catalog as $$
begin
  begin
    if not exists (select 1 from salon_private.site_push_devices) then return null; end if;
    insert into salon_private.site_push_events (kind, phone, reasons) values ('chat', new.phone, '{chat}');
    perform salon_private.site_push_wake();
  exception when others then raise warning 'site_wa_chats_push: %', sqlerrm; end;
  return null;
end $$;
create or replace trigger site_wa_chats_push after update of needs_reply on salon_private.site_wa_chats
  for each row when (new.needs_reply and not old.needs_reply) execute function salon_private.site_wa_chats_push();

-- ---------- Website server (TRYON_SECRET) ----------

-- The signing key is made by the website once. The first one saved stays.
create or replace function salon.site_push_key(p_secret text, p_public text default null, p_private text default null) returns jsonb
language plpgsql volatile security definer set search_path = pg_catalog as $$
begin
  if not salon_private.site_wa_ok(p_secret) then raise exception 'unauthorized'; end if;
  if p_public is not null and p_private is not null then
    insert into salon_private.site_push_key (public_key, private_key) values (p_public, p_private) on conflict do nothing;
  end if;
  return (select jsonb_build_object('public', public_key, 'private', private_key) from salon_private.site_push_key where id = 1);
end $$;

-- Hands out what is due, once: one message per device, with everything that is new for it.
create or replace function salon.site_push_claim(p_secret text) returns jsonb
language plpgsql volatile security definer set search_path = pg_catalog as $$
declare j jsonb;
begin
  if not salon_private.site_wa_ok(p_secret) then raise exception 'unauthorized'; end if;
  perform pg_advisory_xact_lock(hashtext('salon-push-claim'));
  with due as materialized (select * from salon_private.site_push_due()),
  claimed as (
    insert into salon_private.site_push_sends as x (event_id, device_id) select event_id, device_id from due
      on conflict (event_id, device_id) do update set status = 'claimed', tries = x.tries + 1, at = now()),
  paced as (update salon_private.site_push_devices d set routine_at = now() where exists (select 1 from due where due.device_id = d.id and not due.important))
  select jsonb_agg(jsonb_build_object('id', d.id, 'endpoint', d.endpoint, 'p256dh', d.p256dh, 'auth', d.auth, 'events', q.ev)) into j
  from salon_private.site_push_devices d join (
    select due.device_id, jsonb_agg(jsonb_strip_nulls(jsonb_build_object('id', e.id, 'kind', e.kind, 'reasons', e.reasons,
      'client', split_part(btrim(coalesce(b.customer_name, c.name, '')), ' ', 1), 'staff', s.name, 'services', b.service_names,
      'at', to_char(b.starts_at at time zone 'Europe/Athens', 'YYYY-MM-DD HH24:MI'), 'was', to_char(e.old_start at time zone 'Europe/Athens', 'YYYY-MM-DD HH24:MI')))
      order by due.important desc, b.starts_at, e.id) ev
    from due join salon_private.site_push_events e on e.id = due.event_id
      left join salon.site_bookings b on b.id = e.booking_id left join salon.site_staff s on s.id = b.staff_id
      left join salon_private.site_wa_chats c on c.phone = e.phone
    group by due.device_id) q on q.device_id = d.id;
  return coalesce(j, '[]'::jsonb);
end $$;

-- "gone": the phone no longer takes them (switched off in its settings, or the app was removed).
create or replace function salon.site_push_result(p_secret text, p_device uuid, p_events bigint[], p_status text) returns void
language plpgsql volatile security definer set search_path = pg_catalog as $$
begin
  if not salon_private.site_wa_ok(p_secret) then raise exception 'unauthorized'; end if;
  if p_status = 'gone' then delete from salon_private.site_push_devices where id = p_device;
  elsif p_status in ('sent', 'retry', 'failed') then
    update salon_private.site_push_sends set status = p_status, at = now() where device_id = p_device and event_id = any(p_events);
  else raise exception 'bad_value'; end if;
end $$;

-- ---------- The admin's screen ----------

create or replace function salon.site_push_state(p_endpoint text default null) returns jsonb
language plpgsql volatile security definer set search_path = pg_catalog as $$
declare me salon.site_staff := salon.site_me();
begin
  if salon.site_is_admin() is not true or not salon_private.site_push_may(me) then return jsonb_build_object('allowed', false); end if;
  update salon_private.site_push_devices set seen_at = now() where endpoint = p_endpoint;
  return jsonb_build_object('allowed', true, 'owner', me.id = 'owner',
    'all', coalesce((select data #> '{push,all}' = 'true'::jsonb from salon.site_settings where id = 1), false),
    'devices', coalesce((select jsonb_agg(jsonb_build_object('id', d.id, 'name', d.name, 'login', s.name, 'this', d.endpoint is not distinct from p_endpoint,
        'every_new', d.every_new, 'every_move', d.every_move, 'every_cancel', d.every_cancel,
        'quiet_from', to_char(d.quiet_from, 'HH24:MI'), 'quiet_to', to_char(d.quiet_to, 'HH24:MI')) order by d.created_at)
      from salon_private.site_push_devices d join salon.site_staff s on s.id = d.staff_id where me.id = 'owner' or d.staff_id = me.id), '[]'::jsonb));
end $$;

-- Turns this device on, or changes its settings. The address must belong to a browser maker's push service.
create or replace function salon.site_push_save(p_endpoint text, p_p256dh text, p_auth text, p_set jsonb default '{}') returns jsonb
language plpgsql volatile security definer set search_path = pg_catalog as $$
declare me salon.site_staff := salon.site_me(); k text; v jsonb; d salon_private.site_push_devices;
begin
  if salon.site_is_admin() is not true or not salon_private.site_push_may(me) then raise exception 'forbidden'; end if;
  if length(p_endpoint) > 1000 or p_endpoint !~ '^https://([a-z0-9-]+\.)*(googleapis\.com|google\.com|push\.apple\.com|push\.services\.mozilla\.com|notify\.windows\.com)/'
    or coalesce(p_p256dh, '') !~ '^[A-Za-z0-9_-]{80,100}=*$' or coalesce(p_auth, '') !~ '^[A-Za-z0-9_-]{16,40}=*$' then raise exception 'bad_device'; end if;
  if (select count(*) from salon_private.site_push_devices where endpoint <> p_endpoint) >= 30 then raise exception 'too_many'; end if;
  insert into salon_private.site_push_devices as x (staff_id, endpoint, p256dh, auth) values (me.id, p_endpoint, p_p256dh, p_auth)
    on conflict (endpoint) do update set staff_id = excluded.staff_id, p256dh = excluded.p256dh, auth = excluded.auth, seen_at = now() returning * into d;
  for k, v in select * from jsonb_each(coalesce(p_set, '{}'::jsonb)) loop
    if k in ('every_new', 'every_move', 'every_cancel') then
      if jsonb_typeof(v) <> 'boolean' then raise exception 'bad_value'; end if;
      if k = 'every_new' then d.every_new := v::boolean; elsif k = 'every_move' then d.every_move := v::boolean; else d.every_cancel := v::boolean; end if;
    elsif k in ('quiet_from', 'quiet_to') then
      if coalesce(v #>> '{}', '') !~ '^([01][0-9]|2[0-3]):[0-5][0-9]$' then raise exception 'bad_time'; end if;
      if k = 'quiet_from' then d.quiet_from := (v #>> '{}')::time; else d.quiet_to := (v #>> '{}')::time; end if;
    elsif k = 'name' then d.name := left(btrim(regexp_replace(coalesce(v #>> '{}', ''), '[[:space:][:cntrl:]]+', ' ', 'g')), 40);
    else raise exception 'bad_value'; end if;
  end loop;
  update salon_private.site_push_devices x set name = d.name, every_new = d.every_new, every_move = d.every_move, every_cancel = d.every_cancel,
    quiet_from = d.quiet_from, quiet_to = d.quiet_to where x.id = d.id;
  return salon.site_push_state(p_endpoint);
end $$;

create or replace function salon.site_push_remove(p_id uuid) returns void
language plpgsql volatile security definer set search_path = pg_catalog as $$
declare me salon.site_staff := salon.site_me();
begin
  if salon.site_is_admin() is not true then raise exception 'forbidden'; end if;
  delete from salon_private.site_push_devices where id = p_id and (me.id = 'owner' or staff_id = me.id);
end $$;

create or replace function salon.site_push_test(p_endpoint text) returns void
language plpgsql volatile security definer set search_path = pg_catalog as $$
declare me salon.site_staff := salon.site_me(); v uuid;
begin
  if salon.site_is_admin() is not true or not salon_private.site_push_may(me) then raise exception 'forbidden'; end if;
  select id into v from salon_private.site_push_devices where endpoint = p_endpoint and staff_id = me.id;
  if v is null then raise exception 'not_found'; end if;
  if (select count(*) from salon_private.site_push_events where device_id = v and at > now() - interval '1 hour') >= 10 then raise exception 'too_many'; end if;
  insert into salon_private.site_push_events (kind, device_id) values ('test', v);
  perform salon_private.site_push_wake();
end $$;

revoke execute on function salon_private.site_push_may(salon.site_staff), salon_private.site_push_open(date), salon_private.site_push_next_open(date),
  salon_private.site_push_quiet(salon_private.site_push_devices, timestamptz), salon_private.site_push_reasons(salon.site_bookings, text, timestamptz),
  salon_private.site_push_due(timestamptz), salon_private.site_push_wake(), salon_private.site_wa_chats_push() from public, anon, authenticated;
revoke execute on function salon.site_bookings_push() from public, anon, authenticated;
revoke execute on function salon.site_push_key(text, text, text), salon.site_push_claim(text), salon.site_push_result(text, uuid, bigint[], text) from public;
grant execute on function salon.site_push_key(text, text, text), salon.site_push_claim(text), salon.site_push_result(text, uuid, bigint[], text) to anon, authenticated;
revoke execute on function salon.site_push_state(text), salon.site_push_save(text, text, text, jsonb), salon.site_push_remove(uuid), salon.site_push_test(text) from public, anon;
grant execute on function salon.site_push_state(text), salon.site_push_save(text, text, text, jsonb), salon.site_push_remove(uuid), salon.site_push_test(text) to authenticated;

-- What waited for the morning or for the 15 minutes.
select cron.schedule('salon-push', '*/5 * * * *', $$select salon_private.site_push_wake()$$);
select cron.schedule('salon-push-retention', '47 3 * * *', $$delete from salon_private.site_push_events where at < now() - interval '30 days'$$);
