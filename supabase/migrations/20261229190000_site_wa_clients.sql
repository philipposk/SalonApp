-- WhatsApp assistant for clients, on the same number as the admins' assistant.
--
-- Who gets it: any phone that is not a linked admin, but only while the clients' switch is on
-- (Admin > WhatsApp, site_settings.data.whatsapp.clients, off by default), plus the test numbers
-- an admin adds there, which get it even while the switch is off.
-- What it may do: only the site_wa_client_* functions below. None of them can read another
-- client's data, revenue, the schedule or anything from the admin side: the phone number always
-- comes from WhatsApp, never from the AI, and every booking is matched to that number.
-- Nothing is booked, moved or cancelled by the AI itself: it prepares the change, the client
-- presses Yes, and site_wa_client_confirm does it with the same functions as the website.

create table if not exists salon_private.site_wa_testers (phone text primary key, added_at timestamptz not null default now());
create table if not exists salon_private.site_wa_chats (
  phone text primary key,                       -- digits with country code, as WhatsApp sends it
  name text not null default '',                -- the client's WhatsApp profile name
  first_at timestamptz not null default now(),
  last_at timestamptz not null default now(),
  last_in_at timestamptz not null default now(), -- WhatsApp lets the salon write freely for 24 hours after this
  busy_until timestamptz,
  needs_reply boolean not null default false,
  reason text,
  paused_until timestamptz,                     -- a person from the salon took over: the assistant stays quiet
  capped_on date
);
create table if not exists salon_private.site_wa_chat_log (
  id bigserial primary key,
  phone text not null,
  wa_id text,
  role text not null check (role in ('user', 'assistant', 'salon')),
  kind text not null default 'text',            -- text, button or media (what the client sent)
  body text not null,
  created_at timestamptz not null default now()
);
create unique index if not exists site_wa_chat_log_wa_id on salon_private.site_wa_chat_log (wa_id) where wa_id is not null;
create index if not exists site_wa_chat_log_phone on salon_private.site_wa_chat_log (phone, id desc);
create index if not exists site_wa_chat_log_at on salon_private.site_wa_chat_log (created_at);
create table if not exists salon_private.site_wa_client_pending (
  phone text primary key,
  id uuid not null default gen_random_uuid(),
  action jsonb not null,
  summary text not null,
  expires_at timestamptz not null default now() + interval '30 minutes',
  shown_log bigint                              -- the message that showed the question
);
alter table salon_private.site_wa_testers enable row level security;
alter table salon_private.site_wa_chats enable row level security;
alter table salon_private.site_wa_chat_log enable row level security;
alter table salon_private.site_wa_client_pending enable row level security;
revoke all on salon_private.site_wa_testers, salon_private.site_wa_chats, salon_private.site_wa_chat_log, salon_private.site_wa_client_pending from public, anon, authenticated;

-- ---------- Small helpers ----------

-- The two switches. The team's assistant is on unless switched off; the clients' is off unless switched on.
create or replace function salon_private.site_wa_on(p_who text) returns boolean
language sql stable security definer set search_path = pg_catalog as $$
  select case p_who when 'clients' then coalesce((select data -> 'whatsapp' -> 'clients' = 'true'::jsonb from salon.site_settings where id = 1), false)
    else coalesce((select data -> 'whatsapp' -> 'team' is distinct from 'false'::jsonb from salon.site_settings where id = 1), true) end
$$;

-- A phone number as typed on a booking, in the form WhatsApp uses: digits with country code.
create or replace function salon_private.site_wa_norm(p text) returns text
language sql immutable set search_path = pg_catalog as $$
  select case when x like '+%' then replace(x, '+', '') when x like '00%' then substr(x, 3)
              when x ~ '^(69|2)[0-9]+$' and length(x) = 10 then '30' || x else x end
  from (select regexp_replace(coalesce(p, ''), '[^0-9+]', '', 'g') x) d
$$;

-- May this phone use the clients' assistant right now?
create or replace function salon_private.site_wa_client_ok(p_secret text, p_phone text) returns boolean
language sql stable security definer set search_path = pg_catalog as $$
  select salon_private.site_wa_ok(p_secret) and p_phone ~ '^[0-9]{8,15}$' and (
    exists (select 1 from salon_private.site_wa_testers t where t.phone = p_phone)
    or (salon_private.site_wa_on('clients') and (salon_private.site_wa_staff(p_phone)).id is null))
$$;

create or replace function salon_private.site_wa_clock(p timestamptz, p_lang text) returns text
language sql stable set search_path = pg_catalog as $$
  select case when p_lang = 'en' then to_char(p at time zone 'Europe/Athens', 'FMDay FMDD FMMonth, HH24:MI') else salon_private.site_when(p, false) end
$$;

create or replace function salon_private.site_wa_services(p_ids text[], p_lang text) returns text
language sql stable set search_path = pg_catalog as $$
  select string_agg(case when p_lang = 'en' then coalesce(nullif(s.name_en, ''), s.name) else s.name end, ' + ' order by s.sort, s.id)
  from salon.site_services s where s.id = any(p_ids)
$$;

create or replace function salon_private.site_wa_eur(p numeric) returns text
language sql immutable set search_path = pg_catalog as $$
  select case when p = trunc(p) then trunc(p)::text else to_char(p, 'FM999990.00') end || '€'
$$;

-- Start times as runs: [["09:00","11:45"],["15:00","15:00"]] means every step from first to last.
create or replace function salon_private.site_wa_runs(p_starts timestamptz[], p_step int) returns jsonb
language sql stable set search_path = pg_catalog as $$
  select coalesce(jsonb_agg(jsonb_build_array(to_char(g.a, 'HH24:MI'), to_char(g.b, 'HH24:MI')) order by g.a), '[]'::jsonb)
  from (select min(z) a, max(z) b from (select z, z - row_number() over (order by z) * make_interval(mins => p_step) grp
    from (select t at time zone 'Europe/Athens' z from unnest(p_starts) t) x) y group by grp) g
$$;

-- ---------- Which assistant answers ----------

-- Same as before for admins, with three more answers:
--   client  not an admin (or a test number), and the clients' assistant is open to them
--   off     a linked admin, but the team's assistant is switched off
--   unknown nobody we answer: send nothing back
create or replace function salon.site_wa_inbound(p_secret text, p_phone text, p_wa_id text, p_body text) returns jsonb
language plpgsql volatile security definer set search_path = salon, public, extensions as $$
declare
  v_staff salon.site_staff;
  v_code text;
  v_link salon.site_wa_codes;
  v_today int; v_all int;
  v_pending salon.site_wa_pending;
  v_since timestamptz;
begin
  if not salon_private.site_wa_ok(p_secret) then return jsonb_build_object('status', 'unauthorized'); end if;
  p_phone := regexp_replace(coalesce(p_phone, ''), '\D', '', 'g');
  if p_phone = '' then return jsonb_build_object('status', 'unknown'); end if;
  if p_wa_id is not null and exists (select 1 from site_wa_log where wa_id = p_wa_id) then return jsonb_build_object('status', 'dup'); end if;

  v_staff := salon_private.site_wa_staff(p_phone);
  if v_staff.id is null then
    v_code := substring(coalesce(p_body, '') from '^\s*\D{0,12}?(\d{6})\s*$');
    if v_code is not null then
      -- only a code made for this very number, 5 tries at most
      update site_wa_codes set tries = tries + 1 where phone = p_phone and expires_at > now() returning * into v_link;
      if v_link.phone is not null and (v_link.tries > 5 or v_link.code_hash <> encode(sha256(convert_to(v_code, 'UTF8')), 'hex')) then
        v_link := null;
      end if;
      if v_link.staff_id is not null then
        delete from site_wa_codes where phone = p_phone;
        delete from site_wa_pending where phone = p_phone; -- nothing proposed under an earlier link survives
        insert into site_wa_admins (phone, staff_id) values (p_phone, v_link.staff_id)
          on conflict (phone) do update set staff_id = excluded.staff_id, linked_at = now();
        v_staff := salon_private.site_wa_staff(p_phone);
        if v_staff.id is not null then
          insert into site_wa_log (phone, wa_id, role, body) values (p_phone, p_wa_id, 'user', '[link code]');
          return jsonb_build_object('status', 'linked', 'staff_name', v_staff.name);
        end if;
      end if;
    end if;
    return jsonb_build_object('status', case when salon_private.site_wa_client_ok(p_secret, p_phone) then 'client' else 'unknown' end);
  end if;
  -- An admin trying the clients' assistant from their own phone.
  if exists (select 1 from salon_private.site_wa_testers t where t.phone = p_phone) then return jsonb_build_object('status', 'client'); end if;
  if not salon_private.site_wa_on('team') then return jsonb_build_object('status', 'off'); end if;

  select linked_at into v_since from site_wa_admins where phone = p_phone;
  select count(*) filter (where phone in (select phone from site_wa_admins where staff_id = v_staff.id)), count(*) into v_today, v_all from site_wa_log
    where role = 'user' and created_at > date_trunc('day', now() at time zone 'Europe/Athens') at time zone 'Europe/Athens';
  insert into site_wa_log (phone, wa_id, role, body) values (p_phone, p_wa_id, 'user', left(coalesce(p_body, ''), 4000));
  delete from site_wa_log where created_at < now() - interval '30 days';
  delete from site_wa_pending where expires_at < now();
  select * into v_pending from site_wa_pending where phone = p_phone;

  return jsonb_build_object(
    'status', 'ok',
    'staff_id', v_staff.id, 'staff_name', v_staff.name,
    'used_today', v_today, 'used_today_all', v_all,
    'pending', case when v_pending.phone is null then null else jsonb_build_object('id', v_pending.id, 'summary', v_pending.summary, 'shown_at', v_pending.shown_at) end,
    'history', coalesce((select jsonb_agg(jsonb_build_object('role', role, 'body', body, 'at', created_at) order by id)
      from (select * from site_wa_log where phone = p_phone and created_at > greatest(now() - interval '12 hours', v_since)
              and (p_wa_id is null or wa_id is distinct from p_wa_id) order by id desc limit 16) h), '[]'::jsonb));
end $$;

-- ---------- The clients' assistant (website server, TRYON_SECRET) ----------

-- Records a client's message. status:
--   dup      already handled            off      not open to this phone
--   paused   a person is answering      capped   daily limit just reached: say so once
--   silent   over the limit already     ok       answer it
create or replace function salon.site_wa_client_inbound(p_secret text, p_phone text, p_wa_id text, p_name text, p_kind text, p_body text, p_per_day int, p_per_day_all int) returns jsonb
language plpgsql volatile security definer set search_path = pg_catalog as $$
declare
  c salon_private.site_wa_chats; v_id bigint; v_mine int; v_all int; v_last bigint; 
  v_day timestamptz := date_trunc('day', now() at time zone 'Europe/Athens') at time zone 'Europe/Athens';
  p salon_private.site_wa_client_pending;
begin
  if not salon_private.site_wa_client_ok(p_secret, p_phone) then return jsonb_build_object('status', 'off'); end if;
  select count(*) filter (where phone = p_phone), count(*) into v_mine, v_all
    from salon_private.site_wa_chat_log where role = 'user' and created_at > v_day;
  -- Somebody flooding the number: stop even writing it down.
  if v_mine >= greatest(p_per_day, 1) * 3 then return jsonb_build_object('status', 'silent'); end if;

  select max(id) into v_last from salon_private.site_wa_chat_log where phone = p_phone and role <> 'user';
  insert into salon_private.site_wa_chat_log (phone, wa_id, role, kind, body)
    values (p_phone, p_wa_id, 'user', coalesce(p_kind, 'text'), left(coalesce(p_body, ''), 2000))
    on conflict (wa_id) where wa_id is not null do nothing returning id into v_id;
  if v_id is null then return jsonb_build_object('status', 'dup'); end if;
  insert into salon_private.site_wa_chats as x (phone, name) values (p_phone, left(regexp_replace(coalesce(p_name, ''), '[[:cntrl:]]+', ' ', 'g'), 80))
    on conflict (phone) do update set last_at = now(), last_in_at = now(), name = case when excluded.name <> '' then excluded.name else x.name end
    returning * into c;

  if c.paused_until > now() then
    update salon_private.site_wa_chats set needs_reply = true, reason = coalesce(reason, 'new_message') where phone = p_phone;
    return jsonb_build_object('status', 'paused');
  end if;
  -- Pressing Yes on something already asked costs nothing and always works.
  if p_kind <> 'button' and (v_mine >= p_per_day or v_all >= p_per_day_all) then
    if c.capped_on = (now() at time zone 'Europe/Athens')::date then return jsonb_build_object('status', 'silent'); end if;
    update salon_private.site_wa_chats set capped_on = (now() at time zone 'Europe/Athens')::date, needs_reply = true, reason = 'limit' where phone = p_phone;
    return jsonb_build_object('status', 'capped');
  end if;

  select * into p from salon_private.site_wa_client_pending w where w.phone = p_phone and w.expires_at > now();
  return jsonb_build_object('status', 'ok', 'log_id', v_id,
    -- a typed "yes" counts only straight after the question
    'asked', case when p.id is not null and p.shown_log = v_last then p.id end);
end $$;

create or replace function salon.site_wa_client_claim(p_secret text, p_phone text, p_release boolean default false) returns boolean
language plpgsql volatile security definer set search_path = pg_catalog as $$
declare n int;
begin
  if not salon_private.site_wa_ok(p_secret) then return false; end if;
  if p_release then update salon_private.site_wa_chats set busy_until = null where phone = p_phone; return true; end if;
  update salon_private.site_wa_chats set busy_until = now() + interval '4 minutes' where phone = p_phone and (busy_until is null or busy_until < now());
  get diagnostics n = row_count;
  return n > 0;
end $$;

-- Everything the assistant needs before answering: the conversation, what the salon offers (only
-- what the website shows everyone), and whether the client has already written something newer.
create or replace function salon.site_wa_client_state(p_secret text, p_phone text, p_log_id bigint) returns jsonb
language plpgsql stable security definer set search_path = pg_catalog as $$
declare s jsonb; v_today date := (now() at time zone 'Europe/Athens')::date;
begin
  if not salon_private.site_wa_client_ok(p_secret, p_phone) then return null; end if;
  select data into s from salon.site_settings where id = 1;
  return jsonb_build_object(
    'newer', coalesce((select jsonb_agg(l.body order by l.id) from salon_private.site_wa_chat_log l where l.phone = p_phone and l.role = 'user' and l.kind = 'text' and l.id > p_log_id), '[]'::jsonb),
    -- nothing said to this phone in the last 30 days: the assistant introduces itself
    'first', not exists (select 1 from salon_private.site_wa_chat_log l where l.phone = p_phone and l.role <> 'user' and l.created_at > now() - interval '30 days'),
    'paused', exists (select 1 from salon_private.site_wa_chats c where c.phone = p_phone and c.paused_until > now()),
    'pending', (select w.summary from salon_private.site_wa_client_pending w where w.phone = p_phone and w.expires_at > now() and w.shown_log is not null),
    'history', coalesce((select jsonb_agg(jsonb_build_object('role', h.role, 'body', h.body) order by h.id)
      from (select * from salon_private.site_wa_chat_log l where l.phone = p_phone and l.id < p_log_id and l.created_at > now() - interval '24 hours' order by l.id desc limit 24) h), '[]'::jsonb),
    'salon', jsonb_build_object(
      'name', s ->> 'name', 'address', s ->> 'address', 'map', s ->> 'map_url', 'phone', s ->> 'phone', 'instagram', s ->> 'instagram',
      'hours_sunday_first', s -> 'hours',
      'book_ahead_until', v_today + greatest(1, least(365, coalesce((s ->> 'booking_window_days')::int, 60))) - 1,
      'services', (select jsonb_agg(jsonb_build_object('id', v.id, 'category', v.category, 'name', v.name, 'name_en', v.name_en, 'about', nullif(left(v.description, 300), ''), 'price', v.price) order by v.sort, v.id) from salon.site_services v where v.active),
      'team', (select jsonb_agg(jsonb_strip_nulls(jsonb_build_object('id', t.id, 'name', t.name, 'title', nullif(t.title, ''), 'only_services', case when cardinality(t.service_ids) > 0 then to_jsonb(t.service_ids) end)) order by t.sort, t.id) from salon.site_staff t where t.active and t.listed),
      'offers', coalesce((select jsonb_agg(jsonb_build_object('title', d.title, 'text', d.body, 'percent', d.percent)) from salon.site_deals d
        where d.active and not d.members_only and d.group_min <= 1 and (d.valid_to is null or d.valid_to >= v_today)), '[]'::jsonb)));
end $$;

-- Read-only lookups: free times (as the booking page shows them) and this phone's own bookings.
create or replace function salon.site_wa_client_tool(p_secret text, p_phone text, p_name text, p_args jsonb default '{}'::jsonb) returns jsonb
language plpgsql stable security definer set search_path = pg_catalog as $$
declare
  a jsonb := coalesce(p_args, '{}'::jsonb); v_ids text[]; v_from date; v_to date; v_today date := (now() at time zone 'Europe/Athens')::date;
  v_last date; v_step int; v_id uuid; v_token text; r jsonb;
begin
  if not salon_private.site_wa_client_ok(p_secret, p_phone) then return jsonb_build_object('error', 'off'); end if;

  if p_name = 'my_bookings' then
    return jsonb_build_object(
      'upcoming', coalesce((select jsonb_agg(jsonb_build_object('booking_id', b.id, 'when', salon_private.site_wa_local(b.starts_at), 'services', b.service_names, 'with', s.name,
          'name', b.customer_name, 'to_pay', coalesce(b.price, 0) - coalesce(b.discount, 0)) order by b.starts_at)
        from salon.site_bookings b join salon.site_staff s on s.id = b.staff_id
        where b.kind = 'booking' and b.status = 'confirmed' and b.starts_at > now() and salon_private.site_wa_norm(b.customer_phone) = p_phone), '[]'::jsonb),
      'past', coalesce((select jsonb_agg(jsonb_build_object('when', salon_private.site_wa_local(x.starts_at), 'services', x.service_names, 'with', x.name, 'status', x.status) order by x.starts_at desc)
        from (select b.starts_at, b.service_names, s.name, b.status from salon.site_bookings b join salon.site_staff s on s.id = b.staff_id
          where b.kind = 'booking' and (b.starts_at <= now() or b.status <> 'confirmed') and salon_private.site_wa_norm(b.customer_phone) = p_phone
          order by b.starts_at desc limit 5) x), '[]'::jsonb));

  elsif p_name = 'free_times' then
    if nullif(a ->> 'booking_id', '') is not null then
      -- times for moving one of their own bookings: its own slot counts as free
      begin v_id := (a ->> 'booking_id')::uuid; exception when others then return jsonb_build_object('error', 'no such booking'); end;
      select b.manage_token, b.service_ids into v_token, v_ids from salon.site_bookings b
        where b.id = v_id and b.kind = 'booking' and b.status = 'confirmed' and b.starts_at > now() and salon_private.site_wa_norm(b.customer_phone) = p_phone;
      if v_token is null then return jsonb_build_object('error', 'no such booking'); end if;
    else
      select array_agg(distinct x) into v_ids from jsonb_array_elements_text(case when jsonb_typeof(a -> 'service_ids') = 'array' then a -> 'service_ids' else '[]'::jsonb end) x;
    end if;
    select greatest(1, least(60, coalesce((data ->> 'slot_step_minutes')::int, 15))), v_today + greatest(1, least(365, coalesce((data ->> 'booking_window_days')::int, 60))) - 1
      into v_step, v_last from salon.site_settings where id = 1;
    v_from := salon_private.site_wa_day(a ->> 'from', v_today);
    if v_from < v_today then v_from := v_today; end if;
    if v_from > v_last then return jsonb_build_object('error', 'too far ahead', 'last_day', v_last); end if;
    v_to := least(greatest(salon_private.site_wa_day(a ->> 'to', v_from), v_from), v_from + 13, v_last);
    begin
      select jsonb_build_object('step_minutes', v_step, 'last_day_open_for_booking', v_last, 'days', coalesce(jsonb_agg(jsonb_build_object('date', d.day, 'weekday', to_char(d.day, 'FMDay'), 'status', d.status,
          'starts', salon_private.site_wa_runs(d.starts_at, v_step)) order by d.day), '[]'::jsonb)) into r
        from salon.site_date_available_starts_v2(v_ids, nullif(nullif(a ->> 'staff_id', ''), 'any'), v_from, v_to - v_from + 1, v_id, v_token) d;
    exception when others then
      return jsonb_build_object('error', case when sqlerrm = 'no_services' then 'unknown service id' else 'lookup failed' end);
    end;
    return r;
  end if;
  return jsonb_build_object('error', 'unknown lookup');
end $$;

-- Prepares one change and the question the client will see. Nothing is changed here.
create or replace function salon.site_wa_client_propose(p_secret text, p_phone text, p_action jsonb, p_lang text default 'el') returns jsonb
language plpgsql volatile security definer set search_path = pg_catalog as $$
declare
  a jsonb := coalesce(p_action, '{}'::jsonb); en boolean := p_lang = 'en'; v_kind text := p_action ->> 'kind';
  b salon.site_bookings; v_ids text[]; v_staff text; v_at timestamptz; v_day date; v_starts timestamptz[]; v_who text;
  v_name text; v_note text; v_mail text; v_price numeric; v_off numeric; v_id uuid; v_sum text; v_act jsonb;
begin
  if not salon_private.site_wa_client_ok(p_secret, p_phone) then return jsonb_build_object('error', 'off'); end if;
  if v_kind is null or v_kind not in ('book', 'move', 'cancel') then return jsonb_build_object('error', 'unknown change'); end if;

  if v_kind in ('move', 'cancel') then
    begin v_id := (a ->> 'booking_id')::uuid; exception when others then v_id := null; end;
    select * into b from salon.site_bookings x where x.id = v_id and x.kind = 'booking' and x.status = 'confirmed' and x.starts_at > now()
      and salon_private.site_wa_norm(x.customer_phone) = p_phone;
    if b.id is null then return jsonb_build_object('error', 'no such upcoming booking on this phone number; use my_bookings'); end if;
    v_ids := b.service_ids;
  else
    select array_agg(distinct x) into v_ids from jsonb_array_elements_text(case when jsonb_typeof(a -> 'service_ids') = 'array' then a -> 'service_ids' else '[]'::jsonb end) x;
    if coalesce(cardinality(v_ids), 0) = 0 or cardinality(v_ids) <> (select count(*) from salon.site_services s where s.active and s.id = any(v_ids)) then
      return jsonb_build_object('error', 'unknown service id');
    end if;
    v_name := btrim(regexp_replace(coalesce(a ->> 'name', ''), '[[:space:][:cntrl:]]+', ' ', 'g'));
    if v_name !~ '^[^ ]{2,} .*[^ ]{2,}$' or length(v_name) > 80 or v_name ~ '[0-9<>@/]' then return jsonb_build_object('error', 'ask the client for first name and surname'); end if;
    v_note := nullif(left(btrim(coalesce(a ->> 'note', '')), 500), '');
    v_mail := nullif(lower(btrim(coalesce(a ->> 'email', ''))), '');
    if v_mail is not null and (v_mail !~ '^[^@[:space:]<>"]+@[^@[:space:]<>"]+\.[a-z]{2,}$' or length(v_mail) > 200) then return jsonb_build_object('error', 'that email looks wrong; ask again or leave it out'); end if;
    if (select count(*) from salon.site_bookings x where x.status = 'confirmed' and x.starts_at > now() and salon_private.site_wa_norm(x.customer_phone) = p_phone) >= 6 then
      return jsonb_build_object('error', 'this phone already has 6 upcoming bookings, the most allowed; pass it to the salon');
    end if;
  end if;

  if v_kind = 'cancel' then
    v_sum := case when en then 'Cancel this appointment?' else 'Να ακυρωθεί αυτό το ραντεβού;' end || E'\n\n' || salon_private.site_wa_clock(b.starts_at, p_lang) || E'\n' || coalesce(salon_private.site_wa_services(v_ids, p_lang), b.service_names)
      || E'\n' || (select case when en then 'With ' else 'Με: ' end || s.name from salon.site_staff s where s.id = b.staff_id);
    v_act := jsonb_build_object('kind', 'cancel', 'booking_id', b.id);
  else
    -- staff: a team member's id, "any", or (when moving) left out to stay with the same person
    v_staff := nullif(a ->> 'staff_id', '');
    if v_staff is null and v_kind = 'move' then v_staff := b.staff_id; end if;
    if v_staff = 'any' then v_staff := null; end if;
    if v_staff is not null then
      select s.name into v_who from salon.site_staff s where s.id = v_staff and s.active and s.listed and (cardinality(s.service_ids) = 0 or s.service_ids @> v_ids);
      if v_who is null then return jsonb_build_object('error', 'that team member does not do this; offer someone else or "any"'); end if;
    end if;
    if coalesce(a ->> 'time', '') !~ '^([01]?[0-9]|2[0-3]):[0-5][0-9]$' then return jsonb_build_object('error', 'time must be HH:MM'); end if;
    v_day := salon_private.site_wa_day(a ->> 'date', null);
    if v_day is null then return jsonb_build_object('error', 'date must be YYYY-MM-DD'); end if;
    v_at := (v_day + (a ->> 'time')::time) at time zone 'Europe/Athens';
    begin
      select d.starts_at into v_starts from salon.site_date_available_starts(v_ids, v_staff, v_day, 1, b.id, b.manage_token) d;
    exception when others then
      return jsonb_build_object('error', case sqlerrm when 'invalid_range' then 'that day is in the past or too far ahead' when 'no_services' then 'a service of this booking is no longer offered; pass it to the salon' else 'lookup failed' end);
    end;
    if v_starts is null or not v_at = any(v_starts) then
      return jsonb_build_object('error', 'not free at that time', 'free_that_day', coalesce(salon_private.site_wa_runs(v_starts, (select greatest(1, least(60, coalesce((data ->> 'slot_step_minutes')::int, 15))) from salon.site_settings where id = 1)), '[]'::jsonb));
    end if;
    if v_kind = 'move' and v_at = b.starts_at and v_staff is not distinct from b.staff_id then return jsonb_build_object('error', 'that is when the booking already is'); end if;
    if v_kind = 'book' then
      select sum(s.price) into v_price from salon.site_services s where s.id = any(v_ids);
      select f.discount into v_off from salon.site_deal_for(null, v_at, v_ids) f;
      v_sum := case when en then 'Shall I book it?' else 'Να το κλείσω;' end || E'\n\n' || salon_private.site_wa_clock(v_at, p_lang) || E'\n' || salon_private.site_wa_services(v_ids, p_lang)
        || E'\n' || case when v_who is not null then case when en then 'With ' else 'Με: ' end || v_who when en then 'With whoever is free' else 'Με όποια τεχνίτρια είναι διαθέσιμη' end
        || E'\n' || case when en then 'Price: ' else 'Τιμή: ' end || salon_private.site_wa_eur(v_price - coalesce(v_off, 0))
        || case when coalesce(v_off, 0) > 0 then case when en then ' (offer included)' else ' (με την προσφορά)' end else '' end
        || E'\n' || case when en then 'Name: ' else 'Όνομα: ' end || v_name
        || coalesce(E'\n' || case when en then 'Note: ' else 'Σημείωση: ' end || left(v_note, 300), '')
        || coalesce(E'\nEmail: ' || v_mail, '');
      v_act := jsonb_build_object('kind', 'book', 'service_ids', to_jsonb(v_ids), 'staff_id', v_staff, 'at', v_at, 'name', v_name, 'note', v_note, 'email', v_mail);
    else
      v_sum := case when en then 'Move your appointment?' else 'Να αλλάξω το ραντεβού;' end || E'\n\n' || salon_private.site_wa_services(v_ids, p_lang)
        || E'\n' || case when en then 'From: ' else 'Από: ' end || salon_private.site_wa_clock(b.starts_at, p_lang)
        || E'\n' || case when en then 'To: ' else 'Σε: ' end || salon_private.site_wa_clock(v_at, p_lang)
        || E'\n' || case when v_who is not null then case when en then 'With ' else 'Με: ' end || v_who when en then 'With whoever is free' else 'Με όποια τεχνίτρια είναι διαθέσιμη' end;
      v_act := jsonb_build_object('kind', 'move', 'booking_id', b.id, 'staff_id', v_staff, 'at', v_at);
    end if;
  end if;

  delete from salon_private.site_wa_client_pending w where w.phone = p_phone;
  insert into salon_private.site_wa_client_pending (phone, action, summary) values (p_phone, v_act, v_sum) returning id into v_id;
  return jsonb_build_object('ok', true, 'id', v_id, 'summary', v_sum);
end $$;

-- The question reached the client's phone.
create or replace function salon.site_wa_client_shown(p_secret text, p_phone text, p_id uuid) returns void
language plpgsql volatile security definer set search_path = pg_catalog as $$
declare v_log bigint; v_sum text;
begin
  if not salon_private.site_wa_ok(p_secret) then raise exception 'unauthorized'; end if;
  select summary into v_sum from salon_private.site_wa_client_pending where phone = p_phone and id = p_id;
  if v_sum is null then return; end if;
  insert into salon_private.site_wa_chat_log (phone, role, body) values (p_phone, 'assistant', v_sum || E'\n[Ναι / Όχι]') returning id into v_log;
  update salon_private.site_wa_client_pending set shown_log = v_log, expires_at = now() + interval '30 minutes' where phone = p_phone and id = p_id;
end $$;

-- The client answered Yes or No. Yes does exactly what the question said, through the website's own
-- booking functions, so open days, the booking window, free times and the limits per phone all hold.
create or replace function salon.site_wa_client_confirm(p_secret text, p_phone text, p_id uuid, p_yes boolean, p_lang text default 'el') returns jsonb
language plpgsql volatile security definer set search_path = pg_catalog as $$
declare p salon_private.site_wa_client_pending; a jsonb; b salon.site_bookings; r record; v_at timestamptz; v_starts timestamptz[]; v_ids text[];
begin
  if not salon_private.site_wa_client_ok(p_secret, p_phone) then return jsonb_build_object('error', 'off'); end if;
  delete from salon_private.site_wa_client_pending w where w.phone = p_phone and w.id = p_id and w.expires_at > now() and w.shown_log is not null returning * into p;
  if p.id is null then return jsonb_build_object('error', 'nothing_waiting'); end if;
  if p_yes is not true then return jsonb_build_object('ok', true); end if;
  a := p.action;
  begin
    if a ->> 'kind' in ('move', 'cancel') then
      select * into b from salon.site_bookings x where x.id = (a ->> 'booking_id')::uuid and x.kind = 'booking' and x.status = 'confirmed' and x.starts_at > now()
        and salon_private.site_wa_norm(x.customer_phone) = p_phone;
      if b.id is null then raise exception 'not_found'; end if;
    end if;
    if a ->> 'kind' = 'cancel' then
      perform salon.site_cancel(b.id, b.manage_token);
      return jsonb_build_object('done', true, 'kind', 'cancel', 'when', salon_private.site_wa_clock(b.starts_at, p_lang), 'services', coalesce(salon_private.site_wa_services(b.service_ids, p_lang), b.service_names));
    end if;
    v_at := (a ->> 'at')::timestamptz;
    v_ids := case when b.id is not null then b.service_ids else array(select jsonb_array_elements_text(a -> 'service_ids')) end;
    -- still free, and still at least 30 minutes from now, as on the booking page
    select d.starts_at into v_starts from salon.site_date_available_starts(v_ids, a ->> 'staff_id', (v_at at time zone 'Europe/Athens')::date, 1, b.id, b.manage_token) d;
    if v_starts is null or not v_at = any(v_starts) then raise exception 'slot_taken'; end if;
    perform set_config('salon.wa_client', '1', true); -- the number is proven by WhatsApp itself (see site_bookings_guard)
    if a ->> 'kind' = 'move' then
      select * into r from salon.site_reschedule(b.id, b.manage_token, a ->> 'staff_id', v_at);
    else
      select * into r from salon.site_book(v_ids, a ->> 'staff_id', v_at, a ->> 'name',
        case when p_phone ~ '^30[0-9]{10}$' then substr(p_phone, 3) else '+' || p_phone end, coalesce(a ->> 'email', ''), coalesce(a ->> 'note', ''));
    end if;
    perform set_config('salon.wa_client', '', true);
    return jsonb_build_object('done', true, 'kind', a ->> 'kind', 'when', salon_private.site_wa_clock(r.starts_at, p_lang), 'services', salon_private.site_wa_services(v_ids, p_lang), 'with', r.staff_name);
  exception when others then
    return jsonb_build_object('done', false, 'error', left(sqlerrm, 80));
  end;
end $$;

-- What was sent to the client.
create or replace function salon.site_wa_client_reply(p_secret text, p_phone text, p_body text) returns void
language plpgsql volatile security definer set search_path = pg_catalog as $$
begin
  if not salon_private.site_wa_ok(p_secret) then raise exception 'unauthorized'; end if;
  insert into salon_private.site_wa_chat_log (phone, role, body) values (p_phone, 'assistant', left(coalesce(p_body, ''), 4000));
  update salon_private.site_wa_chats set last_at = now() where phone = p_phone;
end $$;

-- The assistant passes the conversation to the salon: it shows in Admin > WhatsApp as waiting.
create or replace function salon.site_wa_client_handoff(p_secret text, p_phone text, p_reason text) returns boolean
language plpgsql volatile security definer set search_path = pg_catalog as $$
begin
  if not salon_private.site_wa_ok(p_secret) then return false; end if;
  update salon_private.site_wa_chats set needs_reply = true, reason = left(regexp_replace(coalesce(p_reason, ''), '[[:cntrl:]]+', ' ', 'g'), 300) where phone = p_phone;
  return found;
end $$;

-- ---------- Admin > WhatsApp (signed-in admins) ----------

create or replace function salon.site_wa_desk() returns jsonb
language plpgsql stable security definer set search_path = pg_catalog as $$
begin
  if salon.site_is_admin() is not true then raise exception 'not_admin'; end if;
  return jsonb_build_object(
    'testers', coalesce((select jsonb_agg(t.phone order by t.added_at) from salon_private.site_wa_testers t), '[]'::jsonb),
    'chats', coalesce((select jsonb_agg(jsonb_build_object('phone', c.phone, 'name', c.name, 'last_at', c.last_at, 'needs_reply', c.needs_reply, 'reason', c.reason,
        'paused', coalesce(c.paused_until > now(), false), 'last', (select left(l.body, 140) from salon_private.site_wa_chat_log l where l.phone = c.phone order by l.id desc limit 1))
        order by c.needs_reply desc, c.last_at desc)
      from (select * from salon_private.site_wa_chats order by needs_reply desc, last_at desc limit 100) c), '[]'::jsonb));
end $$;

create or replace function salon.site_wa_waiting() returns int
language sql stable security definer set search_path = pg_catalog as $$
  select case when salon.site_is_admin() then (select count(*)::int from salon_private.site_wa_chats where needs_reply) else 0 end
$$;

create or replace function salon.site_wa_chat(p_phone text) returns jsonb
language plpgsql stable security definer set search_path = pg_catalog as $$
begin
  if salon.site_is_admin() is not true then raise exception 'not_admin'; end if;
  return (select jsonb_build_object('phone', c.phone, 'name', c.name, 'needs_reply', c.needs_reply, 'reason', c.reason, 'paused', coalesce(c.paused_until > now(), false),
      'can_reply', c.last_in_at > now() - interval '23 hours 55 minutes',
      'messages', coalesce((select jsonb_agg(jsonb_build_object('id', m.id, 'role', m.role, 'body', m.body, 'at', m.created_at) order by m.id)
        from (select * from salon_private.site_wa_chat_log l where l.phone = c.phone order by l.id desc limit 200) m), '[]'::jsonb))
    from salon_private.site_wa_chats c where c.phone = p_phone);
end $$;

-- done: nothing left to answer. resume: the assistant answers this client again. pause: it stays quiet for 12 hours.
create or replace function salon.site_wa_chat_set(p_phone text, p_what text) returns void
language plpgsql volatile security definer set search_path = pg_catalog as $$
begin
  if salon.site_is_admin() is not true then raise exception 'not_admin'; end if;
  if p_what = 'done' then update salon_private.site_wa_chats set needs_reply = false, reason = null where phone = p_phone;
  elsif p_what = 'resume' then update salon_private.site_wa_chats set paused_until = null, needs_reply = false, reason = null where phone = p_phone;
  elsif p_what = 'pause' then update salon_private.site_wa_chats set paused_until = now() + interval '12 hours' where phone = p_phone;
  else raise exception 'bad_request'; end if;
end $$;

-- A person's answer that WhatsApp accepted. The assistant then stays out of the chat for 12 hours.
create or replace function salon.site_wa_chat_sent(p_phone text, p_body text) returns void
language plpgsql volatile security definer set search_path = pg_catalog as $$
begin
  if salon.site_is_admin() is not true then raise exception 'not_admin'; end if;
  insert into salon_private.site_wa_chat_log (phone, role, body) values (p_phone, 'salon', left(coalesce(p_body, ''), 4000));
  update salon_private.site_wa_chats set last_at = now(), needs_reply = false, reason = null, paused_until = now() + interval '12 hours' where phone = p_phone;
  delete from salon_private.site_wa_client_pending where phone = p_phone;
end $$;

create or replace function salon.site_wa_tester_set(p_phone text, p_on boolean) returns text
language plpgsql volatile security definer set search_path = pg_catalog as $$
declare v text := salon_private.site_wa_norm(p_phone);
begin
  if salon.site_is_admin() is not true then raise exception 'not_admin'; end if;
  if v !~ '^[0-9]{10,15}$' then raise exception 'bad_phone'; end if;
  if p_on then
    if (select count(*) from salon_private.site_wa_testers) >= 10 then raise exception 'too_many'; end if;
    insert into salon_private.site_wa_testers (phone) values (v) on conflict do nothing;
  else delete from salon_private.site_wa_testers where phone = v; end if;
  return v;
end $$;

-- ---------- Booking limits ----------

-- As before, plus one case: a booking confirmed in the WhatsApp chat. All of those reach the database
-- from the website's own server, so "bookings per connection" counts per client phone instead, and no
-- email code is asked (WhatsApp has already proved the number). Every other limit is the same.
create or replace function salon.site_bookings_guard() returns trigger
language plpgsql security definer set search_path to 'salon', 'public', 'extensions' as $function$
declare
  key text := right(regexp_replace(new.customer_phone, '[^0-9]', '', 'g'), 10);
  v_mail text := lower(nullif(trim(new.customer_email), ''));
  v_why text; v_conn text; v_coded boolean; v_moving boolean; v_upcoming int; v_today int;
  v_wa boolean := coalesce(current_setting('salon.wa_client', true), '') = '1'; -- set only inside site_wa_client_confirm
begin
  if coalesce(current_setting('request.jwt.claims', true), '') = '' or site_is_admin() or (site_me()).id is not null then return new; end if;
  if coalesce(new.kind, 'booking') = 'booking' then
    v_why := salon_private.site_online_day_ok(new.starts_at);
    if v_why is not null then raise exception '%', v_why; end if;
  end if;
  if not site_phone_ok(new.customer_phone) then raise exception 'bad_phone'; end if;
  v_coded := v_mail is not null and lower(coalesce(auth.jwt() ->> 'email', '')) = v_mail;
  v_moving := coalesce(current_setting('salon.rescheduling', true), '') = '1';
  if site_verify_on() and not v_moving and not v_coded and not v_wa then raise exception 'need_code'; end if;

  perform pg_advisory_xact_lock(hashtext('salon-phone-' || key));
  select count(*) into v_upcoming from site_bookings b where b.status = 'confirmed' and b.starts_at > now()
    and (right(regexp_replace(b.customer_phone, '[^0-9]', '', 'g'), 10) = key or (v_coded and lower(b.customer_email) = v_mail));
  if v_upcoming >= 6 then raise exception 'too_many'; end if;
  if v_moving or v_coded then return new; end if;

  -- Unverified requests are rate limited without demanding an email.
  select count(*) into v_today from site_bookings b where b.created_at > now() - interval '1 day'
    and right(regexp_replace(b.customer_phone, '[^0-9]', '', 'g'), 10) = key;
  if v_today >= 6 then raise exception 'too_many'; end if;
  perform pg_advisory_xact_lock(hashtext('salon-book-conn'));
  v_conn := case when v_wa then encode(sha256(convert_to('wa|' || key || '|' || (select secret_hash from site_tryon_config limit 1), 'UTF8')), 'hex') else salon_private.site_conn() end;
  if (select count(*) from salon_private.site_book_conn c where c.conn = v_conn and c.at > now() - interval '1 hour') >= 8
     or (select count(*) from salon_private.site_book_conn c where c.conn = v_conn and c.at > now() - interval '1 day') >= 20
     or (select count(*) from salon_private.site_book_conn c where c.at > now() - interval '1 hour') >= 40 then
    raise exception 'booking_rate_limited';
  end if;
  insert into salon_private.site_book_conn (conn) values (v_conn);
  return new;
end $function$;

-- ---------- Permissions and clean-up ----------

revoke execute on function salon_private.site_wa_on(text), salon_private.site_wa_norm(text), salon_private.site_wa_client_ok(text, text), salon_private.site_wa_clock(timestamptz, text),
  salon_private.site_wa_services(text[], text), salon_private.site_wa_eur(numeric), salon_private.site_wa_runs(timestamptz[], int) from public, anon, authenticated;
revoke execute on function salon.site_wa_client_inbound(text, text, text, text, text, text, int, int), salon.site_wa_client_claim(text, text, boolean), salon.site_wa_client_state(text, text, bigint),
  salon.site_wa_client_tool(text, text, text, jsonb), salon.site_wa_client_propose(text, text, jsonb, text), salon.site_wa_client_shown(text, text, uuid),
  salon.site_wa_client_confirm(text, text, uuid, boolean, text), salon.site_wa_client_reply(text, text, text), salon.site_wa_client_handoff(text, text, text) from public;
grant execute on function salon.site_wa_client_inbound(text, text, text, text, text, text, int, int), salon.site_wa_client_claim(text, text, boolean), salon.site_wa_client_state(text, text, bigint),
  salon.site_wa_client_tool(text, text, text, jsonb), salon.site_wa_client_propose(text, text, jsonb, text), salon.site_wa_client_shown(text, text, uuid),
  salon.site_wa_client_confirm(text, text, uuid, boolean, text), salon.site_wa_client_reply(text, text, text), salon.site_wa_client_handoff(text, text, text) to anon, authenticated;
revoke execute on function salon.site_wa_desk(), salon.site_wa_waiting(), salon.site_wa_chat(text), salon.site_wa_chat_set(text, text), salon.site_wa_chat_sent(text, text), salon.site_wa_tester_set(text, boolean) from public, anon;
grant execute on function salon.site_wa_desk(), salon.site_wa_waiting(), salon.site_wa_chat(text), salon.site_wa_chat_set(text, text), salon.site_wa_chat_sent(text, text), salon.site_wa_tester_set(text, boolean) to authenticated;

select cron.schedule('salon-wa-chats', '41 3 * * *', $$delete from salon_private.site_wa_chat_log where created_at < now() - interval '90 days'; delete from salon_private.site_wa_chats where last_at < now() - interval '90 days'; delete from salon_private.site_wa_client_pending where expires_at < now()$$);
