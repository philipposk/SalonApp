-- Notifications, step 2: "was this useful?" on each one, and two more signs of a booking made by mistake.
--
-- What it learns is per device and plain arithmetic: when someone has judged a reason at least four times and
-- at most one in four was useful, that reason alone no longer rings on that device. It still shows in the list
-- under the bell, marked as not sent, where one tap brings it back. A free place, a booking about to start and a
-- client waiting on WhatsApp are never learned away.

create table if not exists salon_private.site_push_votes (
  device_id uuid not null references salon_private.site_push_devices(id) on delete cascade,
  event_id bigint not null,                     -- kept after the event itself is deleted
  reasons text[] not null,
  useful boolean not null,
  at timestamptz not null default now(),
  primary key (device_id, event_id)
);
create table if not exists salon_private.site_push_team_conn (
  conn text primary key,
  at timestamptz not null default now()
);
alter table salon_private.site_push_votes enable row level security;
alter table salon_private.site_push_team_conn enable row level security;
revoke all on salon_private.site_push_votes, salon_private.site_push_team_conn from public, anon, authenticated;

-- The reasons this device has learned not to ring for: judged by its last ten votes on each.
create or replace function salon_private.site_push_muted(p_device uuid) returns text[]
language sql stable security definer set search_path = pg_catalog as $$
  select coalesce(array_agg(r order by r), '{}') from (
    select r from (select x.r, v.useful, row_number() over (partition by x.r order by v.at desc) n
      from salon_private.site_push_votes v cross join lateral unnest(v.reasons) x(r) where v.device_id = p_device and x.r not in ('gap', 'soon', 'chat')) q
    where n <= 10 group by r having count(*) >= 4 and count(*) filter (where useful) * 4 <= count(*)) y
$$;

create or replace function salon_private.site_push_reasons(b salon.site_bookings, p_kind text, p_old_start timestamptz) returns text[]
language plpgsql stable security definer set search_path = pg_catalog as $$
declare r text[] := '{}'; v_today date := (now() at time zone 'Europe/Athens')::date;
  v_soon date := salon_private.site_push_next_open(v_today); d text := salon_private.site_wa_digits(b.customer_phone); v_conn text;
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
    -- The same service twice within ten days: people come back after weeks, so it is often booked by mistake.
    if not 'same_day' = any(r) and exists (select 1 from salon.site_bookings o where o.kind = 'booking' and o.status = 'confirmed' and o.id <> b.id and o.starts_at > now()
      and o.starts_at between b.starts_at - interval '10 days' and b.starts_at + interval '10 days' and o.service_ids && b.service_ids and salon_private.site_wa_digits(o.customer_phone) = d) then r := r || 'repeat'::text; end if;
  end if;
  -- Three or more within an hour from one connection. Not the salon's own (seen today on the team's bookings),
  -- and not WhatsApp, where every client comes through the website's server.
  if p_kind = 'new' and coalesce(current_setting('salon.wa_client', true), '') <> '1' then
    v_conn := salon_private.site_conn();
    if v_conn is not null and not exists (select 1 from salon_private.site_push_team_conn t where t.conn = v_conn)
      and (select count(*) from salon_private.site_book_conn c where c.conn = v_conn and c.at > now() - interval '1 hour') >= 3 then r := r || 'conn'::text; end if;
  end if;
  return r;
end $$;

create or replace function salon_private.site_push_due(p_now timestamptz default now()) returns table (device_id uuid, event_id bigint, important boolean)
language sql stable security definer set search_path = pg_catalog as $$
  select d.id, e.id, e.kind = 'test' or not e.reasons <@ m.muted
  from salon_private.site_push_devices d
  cross join lateral (select salon_private.site_push_muted(d.id) muted) m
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
    and (e.kind = 'test' or not e.reasons <@ m.muted
      or ((d.routine_at is null or d.routine_at < p_now - interval '15 minutes')
        and case e.kind when 'new' then d.every_new when 'moved' then d.every_move when 'cancelled' then d.every_cancel else false end))
$$;

create or replace function salon.site_bookings_push() returns trigger
language plpgsql security definer set search_path = pg_catalog as $$
declare v_moving boolean := coalesce(current_setting('salon.rescheduling', true), '') = '1'; v_kind text; v_old timestamptz;
begin
  begin
    if salon.site_is_staff() then
      -- The salon's own connection, as a salted code that changes every day.
      insert into salon_private.site_push_team_conn (conn) select c from (select salon_private.site_conn() c) x where c is not null on conflict do nothing;
      return null;
    end if;
    if new.kind is distinct from 'booking' or coalesce(current_setting('request.jwt.claims', true), '') = '' then return null; end if;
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

-- ---------- The admin's screen ----------

-- The last things that needed a look on this device, sent or not, with its votes.
create or replace function salon.site_push_recent(p_endpoint text) returns jsonb
language plpgsql stable security definer set search_path = pg_catalog as $$
declare me salon.site_staff := salon.site_me(); d salon_private.site_push_devices;
begin
  if salon.site_is_admin() is not true or not salon_private.site_push_may(me) then raise exception 'forbidden'; end if;
  select * into d from salon_private.site_push_devices where endpoint = p_endpoint and staff_id = me.id;
  if d.id is null then return jsonb_build_object('muted', '[]'::jsonb, 'items', '[]'::jsonb); end if;
  return jsonb_build_object('muted', to_jsonb(salon_private.site_push_muted(d.id)), 'items', coalesce((select jsonb_agg(j order by at desc, id desc) from (
    select e.at, e.id, jsonb_strip_nulls(jsonb_build_object('id', e.id, 'kind', e.kind, 'reasons', e.reasons, 'client', coalesce(b.customer_name, c.name), 'phone', coalesce(b.customer_phone, '+' || e.phone),
      'staff', s.name, 'services', b.service_names, 'at', to_char(b.starts_at at time zone 'Europe/Athens', 'YYYY-MM-DD HH24:MI'), 'was', to_char(e.old_start at time zone 'Europe/Athens', 'YYYY-MM-DD HH24:MI'),
      'sent', x.status = 'sent', 'useful', v.useful)) j
    from salon_private.site_push_events e
      left join salon_private.site_push_sends x on x.event_id = e.id and x.device_id = d.id
      left join salon_private.site_push_votes v on v.event_id = e.id and v.device_id = d.id
      left join salon.site_bookings b on b.id = e.booking_id left join salon.site_staff s on s.id = b.staff_id
      left join salon_private.site_wa_chats c on c.phone = e.phone
    where e.kind <> 'test' and e.at >= d.created_at and e.at > now() - interval '14 days' and (cardinality(e.reasons) > 0 or x.event_id is not null)
    order by e.at desc, e.id desc limit 15) q), '[]'::jsonb));
end $$;

-- p_useful null takes the vote back.
create or replace function salon.site_push_vote(p_endpoint text, p_event bigint, p_useful boolean) returns jsonb
language plpgsql volatile security definer set search_path = pg_catalog as $$
declare me salon.site_staff := salon.site_me(); v uuid;
begin
  if salon.site_is_admin() is not true or not salon_private.site_push_may(me) then raise exception 'forbidden'; end if;
  select id into v from salon_private.site_push_devices where endpoint = p_endpoint and staff_id = me.id;
  if v is null then raise exception 'not_found'; end if;
  if p_useful is null then delete from salon_private.site_push_votes where device_id = v and event_id = p_event;
  else insert into salon_private.site_push_votes as x (device_id, event_id, reasons, useful) select v, e.id, e.reasons, p_useful from salon_private.site_push_events e where e.id = p_event and e.kind <> 'test'
    on conflict (device_id, event_id) do update set useful = excluded.useful, at = now(); end if;
  return salon.site_push_recent(p_endpoint);
end $$;

-- "Send these again": forgets what was learned about one reason.
create or replace function salon.site_push_unmute(p_endpoint text, p_reason text) returns jsonb
language plpgsql volatile security definer set search_path = pg_catalog as $$
declare me salon.site_staff := salon.site_me();
begin
  if salon.site_is_admin() is not true or not salon_private.site_push_may(me) then raise exception 'forbidden'; end if;
  update salon_private.site_push_votes x set reasons = array_remove(x.reasons, p_reason) from salon_private.site_push_devices d
    where d.id = x.device_id and d.endpoint = p_endpoint and d.staff_id = me.id;
  return salon.site_push_recent(p_endpoint);
end $$;

revoke execute on function salon_private.site_push_muted(uuid) from public, anon, authenticated;
revoke execute on function salon.site_push_recent(text), salon.site_push_vote(text, bigint, boolean), salon.site_push_unmute(text, text) from public, anon;
grant execute on function salon.site_push_recent(text), salon.site_push_vote(text, bigint, boolean), salon.site_push_unmute(text, text) to authenticated;
select cron.schedule('salon-push-votes', '49 3 * * *', $$with a as (delete from salon_private.site_push_team_conn where at < now() - interval '1 day') delete from salon_private.site_push_votes where at < now() - interval '180 days'$$);
