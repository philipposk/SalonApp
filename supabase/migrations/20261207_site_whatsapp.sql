-- WhatsApp assistant for the salon's admins.
--
-- Who may talk to it: only phone numbers an admin linked from Admin > WhatsApp (a 6-digit code
-- the admin sends to the salon's WhatsApp number). Anyone else gets no answer at all.
-- What it may do: read the salon's data through the fixed questions in site_wa_tool (no free SQL),
-- and change data only through site_wa_confirm, after the admin answered YES to a summary
-- of exactly what will change. The website's server proves itself with TRYON_SECRET, like the
-- try-on and payment functions (its sha256 is in site_tryon_config).

create table if not exists salon.site_wa_admins (
  phone text primary key,                       -- digits only, with country code (as WhatsApp sends it)
  staff_id text not null references salon.site_staff(id) on delete cascade,
  linked_at timestamptz not null default now(),
  busy_until timestamptz                        -- one answer at a time per admin
);
-- A link code works only from the phone number the admin typed when asking for it.
create table if not exists salon.site_wa_codes (
  phone text primary key,
  code_hash text not null,
  staff_id text not null references salon.site_staff(id) on delete cascade,
  expires_at timestamptz not null,
  tries int not null default 0
);
-- The conversation, so a follow-up ("and next week?") has context. Kept 30 days.
create table if not exists salon.site_wa_log (
  id bigserial primary key,
  phone text not null,
  wa_id text,                                   -- WhatsApp message id: a repeated delivery is ignored
  role text not null check (role in ('user', 'assistant')),
  body text not null,
  created_at timestamptz not null default now()
);
create unique index if not exists site_wa_log_wa_id on salon.site_wa_log (wa_id) where wa_id is not null;
create index if not exists site_wa_log_phone on salon.site_wa_log (phone, created_at desc);
-- One change waiting for YES per admin, valid 10 minutes. Yes counts only for this id,
-- and only once the question was actually shown (shown_at).
create table if not exists salon.site_wa_pending (
  phone text primary key,
  id uuid not null default gen_random_uuid(),
  action jsonb not null,
  summary text not null,
  expires_at timestamptz not null,
  shown_at timestamptz
);
alter table salon.site_wa_admins enable row level security;
alter table salon.site_wa_codes enable row level security;
alter table salon.site_wa_log enable row level security;
alter table salon.site_wa_pending enable row level security;
revoke all on salon.site_wa_admins, salon.site_wa_codes, salon.site_wa_log, salon.site_wa_pending from anon, authenticated;

create or replace function salon_private.site_wa_ok(p_secret text) returns boolean
language sql stable security definer set search_path = salon, public as $$
  select exists (select 1 from salon.site_tryon_config where secret_hash = encode(sha256(convert_to(coalesce(p_secret, ''), 'UTF8')), 'hex'))
$$;

-- The admin of a linked number, or null (also null when that person is no longer an active admin).
create or replace function salon_private.site_wa_staff(p_phone text) returns salon.site_staff
language sql stable security definer set search_path = salon, public as $$
  select s.* from salon.site_wa_admins a join salon.site_staff s on s.id = a.staff_id
  where a.phone = p_phone and s.active and s.is_admin limit 1
$$;

-- ---------- Admin screen (signed-in admins) ----------

-- p_phone: the admin's own WhatsApp number with country code; the code is accepted only from it.
create or replace function salon.site_wa_link_code(p_phone text) returns text
language plpgsql volatile security definer set search_path = salon, public, extensions as $$
declare v_code text; v_me salon.site_staff := site_me();
begin
  if v_me.id is null or not coalesce(v_me.is_admin, false) then raise exception 'not_admin'; end if;
  p_phone := regexp_replace(coalesce(p_phone, ''), '\D', '', 'g');
  if length(p_phone) between 8 and 10 and p_phone like '69%' then p_phone := '30' || p_phone; end if; -- a Greek mobile without +30
  if length(p_phone) < 10 or length(p_phone) > 15 then raise exception 'bad_phone'; end if;
  delete from site_wa_codes where staff_id = v_me.id or phone = p_phone or expires_at < now();
  v_code := lpad((('x' || encode(extensions.gen_random_bytes(4), 'hex'))::bit(32)::bigint % 1000000)::text, 6, '0');
  insert into site_wa_codes (phone, code_hash, staff_id, expires_at)
    values (p_phone, encode(sha256(convert_to(v_code, 'UTF8')), 'hex'), v_me.id, now() + interval '10 minutes');
  return v_code;
end $$;

create or replace function salon.site_wa_admin_list() returns table (phone text, staff_id text, staff_name text, linked_at timestamptz)
language sql stable security definer set search_path = salon, public as $$
  select a.phone, a.staff_id, s.name, a.linked_at from site_wa_admins a join site_staff s on s.id = a.staff_id
  where site_is_admin() order by a.linked_at
$$;

create or replace function salon.site_wa_admin_remove(p_phone text) returns void
language plpgsql volatile security definer set search_path = salon, public as $$
begin
  if not site_is_admin() then raise exception 'not_admin'; end if;
  delete from site_wa_admins where phone = p_phone;
  delete from site_wa_pending where phone = p_phone;
  delete from site_wa_codes where phone = p_phone;
end $$;

grant execute on function salon.site_wa_link_code(text), salon.site_wa_admin_list(), salon.site_wa_admin_remove(text) to authenticated;
revoke execute on function salon.site_wa_link_code(text), salon.site_wa_admin_list(), salon.site_wa_admin_remove(text) from anon, public;

-- ---------- Website server (TRYON_SECRET) ----------

-- An incoming message. Returns what the server should do:
--   dup      already handled (WhatsApp delivers twice sometimes)
--   unknown  not a linked admin: send nothing back
--   linked   the message was a valid link code: greet them
--   ok       a linked admin: answer, with the recent conversation and any change waiting for YES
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
    return jsonb_build_object('status', 'unknown');
  end if;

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

create or replace function salon.site_wa_reply(p_secret text, p_phone text, p_body text) returns void
language plpgsql volatile security definer set search_path = salon, public as $$
begin
  if not salon_private.site_wa_ok(p_secret) then raise exception 'unauthorized'; end if;
  insert into site_wa_log (phone, role, body) values (regexp_replace(p_phone, '\D', '', 'g'), 'assistant', left(coalesce(p_body, ''), 4000));
end $$;

-- One message at a time per admin: the server claims the admin before answering and releases after.
create or replace function salon.site_wa_claim(p_secret text, p_phone text, p_release boolean default false) returns boolean
language plpgsql volatile security definer set search_path = salon, public as $$
declare n int; v_staff text;
begin
  if not salon_private.site_wa_ok(p_secret) then return false; end if;
  p_phone := regexp_replace(coalesce(p_phone, ''), '\D', '', 'g');
  if p_release then update site_wa_admins set busy_until = null where phone = p_phone; return true; end if;
  select staff_id into v_staff from site_wa_admins where phone = p_phone;
  perform 1 from site_wa_admins where staff_id = v_staff for update; -- the admin's phones, one claim at a time
  update site_wa_admins set busy_until = now() + interval '5 minutes'
    where phone = p_phone and not exists (select 1 from site_wa_admins o where o.staff_id = v_staff and o.busy_until >= now());
  get diagnostics n = row_count;
  return n > 0;
end $$;

-- The change waiting for this admin's Yes, if any (read again just before acting on a message).
create or replace function salon.site_wa_state(p_secret text, p_phone text) returns jsonb
language sql stable security definer set search_path = salon, public as $$
  select case when salon_private.site_wa_ok(p_secret) then jsonb_build_object('pending',
    (select jsonb_build_object('id', id, 'summary', summary, 'shown_at', shown_at) from site_wa_pending
      where phone = regexp_replace(coalesce(p_phone, ''), '\D', '', 'g') and expires_at > now())) end
$$;

-- The server calls this once the Yes/No question really reached the admin.
create or replace function salon.site_wa_shown(p_secret text, p_phone text, p_id uuid) returns void
language plpgsql volatile security definer set search_path = salon, public as $$
begin
  if not salon_private.site_wa_ok(p_secret) then raise exception 'unauthorized'; end if;
  update site_wa_pending set shown_at = now(), expires_at = now() + interval '10 minutes'
    where phone = regexp_replace(coalesce(p_phone, ''), '\D', '', 'g') and id = p_id;
end $$;

-- ---------- The questions the assistant can ask (read only) ----------

create or replace function salon_private.site_wa_day(p text, p_default date) returns date
language plpgsql immutable as $$
begin
  return coalesce((select d from (select nullif(trim(coalesce(p, '')), '')::date d) x where isfinite(d)), p_default);
exception when others then return p_default;
end $$;

create or replace function salon_private.site_wa_local(t timestamptz) returns text
language sql immutable as $$ select to_char(t at time zone 'Europe/Athens', 'Dy YYYY-MM-DD HH24:MI') $$;

create or replace function salon_private.site_wa_digits(p text) returns text
language sql immutable as $$ select right(regexp_replace(coalesce(p, ''), '\D', '', 'g'), 10) $$;

-- Who a booking belongs to: the phone (last 10 digits), else the email, else the booking itself.
create or replace function salon_private.site_wa_key(p_phone text, p_email text, p_id uuid) returns text
language sql immutable as $$
  select coalesce(case when length(salon_private.site_wa_digits(p_phone)) >= 8 then salon_private.site_wa_digits(p_phone) end,
                  nullif(lower(trim(coalesce(p_email, ''))), ''), 'b:' || p_id::text)
$$;

create or replace function salon.site_wa_tool(p_secret text, p_phone text, p_name text, p_args jsonb default '{}'::jsonb) returns jsonb
language plpgsql stable security definer set search_path = salon, public, extensions as $$
declare
  a jsonb := coalesce(p_args, '{}'::jsonb);
  v_today date := (now() at time zone 'Europe/Athens')::date;
  v_from date; v_to date; v_lo timestamptz; v_hi timestamptz;
  v_q text; v_qd text; v_limit int; v_group text; v_staff text; v_status text;
  r jsonb;
begin
  if not salon_private.site_wa_ok(p_secret) then return jsonb_build_object('error', 'unauthorized'); end if;
  if (salon_private.site_wa_staff(regexp_replace(coalesce(p_phone, ''), '\D', '', 'g'))).id is null then
    return jsonb_build_object('error', 'not_admin');
  end if;

  v_from := salon_private.site_wa_day(a ->> 'from', v_today);
  v_to := salon_private.site_wa_day(a ->> 'to', v_from);
  if v_to < v_from then v_to := v_from; end if;
  if v_to - v_from > 800 then v_to := v_from + 800; end if;
  v_lo := v_from::timestamp at time zone 'Europe/Athens';
  v_hi := (v_to + 1)::timestamp at time zone 'Europe/Athens';
  v_q := nullif(trim(coalesce(a ->> 'query', '')), '');
  v_qd := nullif(salon_private.site_wa_digits(v_q), '');
  if length(coalesce(v_qd, '')) < 4 then v_qd := null; end if;
  v_limit := least(greatest(coalesce((a ->> 'limit')::int, 30), 1), 200);
  v_staff := nullif(trim(coalesce(a ->> 'staff', '')), '');
  v_status := nullif(trim(coalesce(a ->> 'status', '')), '');

  if p_name = 'bookings' then
    -- Appointments in a date range, optionally for one team member, one status, or one client.
    select jsonb_build_object(
      'range', jsonb_build_array(v_from, v_to),
      'total', count(*),
      'rows', coalesce(jsonb_agg(row order by starts_at) filter (where rn <= v_limit), '[]'::jsonb),
      'truncated', count(*) > v_limit)
    into r from (
      select b.starts_at, row_number() over (order by b.starts_at) rn, jsonb_build_object(
        'id', b.id, 'when', salon_private.site_wa_local(b.starts_at), 'minutes', round(extract(epoch from b.ends_at - b.starts_at) / 60),
        'staff', s.name, 'services', b.service_names, 'client', b.customer_name, 'phone', b.customer_phone, 'email', b.customer_email,
        'price', b.price, 'discount', b.discount, 'to_pay', coalesce(b.price, 0) - coalesce(b.discount, 0), 'status', b.status,
        'client_note', left(b.notes, 300), 'flags', b.flags, 'member', b.member_id is not null, 'booked', salon_private.site_wa_local(b.created_at)) row
      from site_bookings b left join site_staff s on s.id = b.staff_id
      where b.starts_at >= v_lo and b.starts_at < v_hi
        and (v_staff is null or b.staff_id = v_staff or s.name ilike v_staff || '%')
        and (v_status is null or b.status = v_status)
        and (v_q is null or b.customer_name ilike '%' || v_q || '%' or b.customer_email ilike '%' || v_q || '%'
             or (v_qd is not null and salon_private.site_wa_digits(b.customer_phone) like '%' || v_qd || '%'))
    ) x;
    return r;

  elsif p_name = 'schedule' then
    -- One day: each working team member's hours, appointments and free gaps.
    select jsonb_build_object(
      'date', v_from, 'weekday', to_char(v_from, 'FMDay'),
      'salon_hours', (select data -> 'hours' -> extract(dow from v_from)::int from site_settings limit 1),
      'team', coalesce(jsonb_agg(t order by sort), '[]'::jsonb)) into r
    from (
      select s.sort, jsonb_build_object(
        'staff_id', s.id, 'name', s.name, 'hours', s.hours -> extract(dow from v_from)::int,
        'appointments', coalesce((select jsonb_agg(jsonb_build_object('id', b.id, 'from', to_char(b.starts_at at time zone 'Europe/Athens', 'HH24:MI'),
            'to', to_char(b.ends_at at time zone 'Europe/Athens', 'HH24:MI'), 'client', b.customer_name, 'services', b.service_names, 'status', b.status) order by b.starts_at)
          from site_bookings b where b.staff_id = s.id and b.starts_at >= v_lo and b.starts_at < (v_from + 1)::timestamp at time zone 'Europe/Athens'), '[]'::jsonb),
        'free', (
          with h as (select (s.hours -> extract(dow from v_from)::int ->> 'open')::time o, (s.hours -> extract(dow from v_from)::int ->> 'close')::time c),
          busy as (select (b.starts_at at time zone 'Europe/Athens')::time bs, (b.ends_at at time zone 'Europe/Athens')::time be
                   from site_bookings b where b.staff_id = s.id and b.status in ('confirmed', 'done') and b.starts_at >= v_lo and b.starts_at < (v_from + 1)::timestamp at time zone 'Europe/Athens'),
          ord as (select greatest(bs, h.o) bs, least(be, h.c) be,
                         max(least(be, h.c)) over (order by bs, be rows between unbounded preceding and 1 preceding) pe
                  from busy, h where be > h.o and bs < h.c),
          gaps as (select coalesce(greatest(pe, h.o), h.o) g0, bs g1 from ord, h
                   union all select coalesce((select max(be) from ord), h.o), h.c from h)
          select coalesce(jsonb_agg(jsonb_build_array(to_char(g0, 'HH24:MI'), to_char(g1, 'HH24:MI')) order by g0), '[]'::jsonb)
          from gaps where g1 > g0
        )) t
      from site_staff s
      where s.active and (s.listed or exists (select 1 from site_bookings b where b.staff_id = s.id and b.starts_at >= v_lo and b.starts_at < (v_from + 1)::timestamp at time zone 'Europe/Athens'))
        and (s.hours -> extract(dow from v_from)::int) is not null and jsonb_typeof(s.hours -> extract(dow from v_from)::int) = 'object'
        and (v_staff is null or s.id = v_staff or s.name ilike v_staff || '%')
    ) z;
    return r;

  elsif p_name = 'stats' then
    -- Counts and money for a date range, grouped by day/week/month/weekday/hour/staff/service/status.
    v_group := coalesce(nullif(a ->> 'group_by', ''), 'none');
    if v_group not in ('none', 'day', 'week', 'month', 'weekday', 'hour', 'staff', 'service', 'status') then v_group := 'none'; end if;
    with b as (
      select b.*, coalesce(b.price, 0) - coalesce(b.discount, 0) pay, s.name staff_name,
        (b.starts_at at time zone 'Europe/Athens') lt
      from site_bookings b left join site_staff s on s.id = b.staff_id
      where b.starts_at >= v_lo and b.starts_at < v_hi and (v_staff is null or b.staff_id = v_staff or s.name ilike v_staff || '%')
    ), keyed as (
      select case v_group
          when 'day' then to_char(lt, 'YYYY-MM-DD Dy') when 'week' then to_char(lt, 'IYYY-"W"IW')
          when 'month' then to_char(lt, 'YYYY-MM') when 'weekday' then to_char(lt, 'ID FMDay')
          when 'hour' then to_char(lt, 'HH24:00') when 'staff' then coalesce(staff_name, staff_id)
          when 'status' then status else 'all' end k, b.*
      from b where v_group <> 'service'
      union all
      select coalesce(sv.name, x.sid), b.*
      from b cross join lateral unnest(b.service_ids) x(sid) left join site_services sv on sv.id = x.sid where v_group = 'service'
    ), agg as (
      select k, jsonb_build_object('group', k,
        'appointments', count(*) filter (where status <> 'cancelled'),
        'done_or_past', count(*) filter (where status = 'done' or (status = 'confirmed' and ends_at < now())),
        'upcoming', count(*) filter (where status = 'confirmed' and starts_at >= now()),
        'cancelled', count(*) filter (where status = 'cancelled'),
        'no_show', count(*) filter (where status = 'no_show'),
        'revenue_earned', case when v_group = 'service' then null else coalesce(sum(pay) filter (where status = 'done' or (status = 'confirmed' and ends_at < now())), 0) end,
        'revenue_booked', case when v_group = 'service' then null else coalesce(sum(pay) filter (where status = 'confirmed' and starts_at >= now()), 0) end,
        'discounts', case when v_group = 'service' then null else sum(coalesce(discount, 0)) filter (where status <> 'cancelled') end,
        'unique_clients', count(distinct salon_private.site_wa_key(customer_phone, customer_email, id)) filter (where status <> 'cancelled'),
        'booked_minutes', coalesce(round(sum(extract(epoch from ends_at - starts_at) / 60) filter (where status <> 'cancelled')), 0)) j
      from keyed group by k
    )
    select jsonb_build_object('range', jsonb_build_array(v_from, v_to), 'group_by', v_group,
      'note', 'Appointments only: revenue = price minus discount; earned = done or already past; booked = still upcoming. Shop orders, gift cards and prepaid top-ups are not included (see shop and club). Service rows count each service in a booking.',
      'rows', coalesce(jsonb_agg(j order by k), '[]'::jsonb)) into r from agg;
    -- new clients in the range (first ever booking falls in it)
    r := r || jsonb_build_object('new_clients_salon_wide', (
      select count(*) from (select salon_private.site_wa_key(customer_phone, customer_email, id) c, min(starts_at) f
        from site_bookings where status <> 'cancelled' group by 1) n where f >= v_lo and f < v_hi));
    return r;

  elsif p_name = 'clients' then
    -- Clients (everyone who booked, joined with Emily Club members), searchable and sortable.
    with c as (
      select salon_private.site_wa_key(b.customer_phone, b.customer_email, b.id) ckey,
        array_agg(distinct lower(b.customer_email)) filter (where coalesce(b.customer_email, '') <> '') emails,
        (array_agg(b.customer_name order by b.created_at desc))[1] name, (array_agg(b.customer_phone order by b.created_at desc))[1] phone,
        (array_agg(b.customer_email order by b.created_at desc))[1] email,
        count(*) filter (where b.status = 'done' or (b.status = 'confirmed' and b.ends_at < now())) visits,
        count(*) filter (where b.status = 'cancelled') cancels, count(*) filter (where b.status = 'no_show') no_shows,
        sum(coalesce(b.price, 0) - coalesce(b.discount, 0)) filter (where b.status = 'done' or (b.status = 'confirmed' and b.ends_at < now())) spent,
        min(b.starts_at) filter (where b.status <> 'cancelled') first_visit,
        max(b.starts_at) filter (where b.status = 'done' or (b.status = 'confirmed' and b.ends_at < now())) last_visit,
        min(b.starts_at) filter (where b.status = 'confirmed' and b.starts_at >= now()) next_visit,
        (array_agg(b.member_id) filter (where b.member_id is not null))[1] member_id
      from site_bookings b group by 1
    ), m as (
      select c.* from c
      where (v_q is null or name ilike '%' || v_q || '%' or email ilike '%' || v_q || '%' or (v_qd is not null and ckey like '%' || v_qd || '%'))
        and (a ->> 'sort' is distinct from 'lapsed' or (last_visit < now() - make_interval(days => coalesce((a ->> 'days')::int, 60)) and next_visit is null))
    ), ranked as (
      select m.*, row_number() over (order by
          case a ->> 'sort' when 'spent' then -coalesce(spent, 0) when 'visits' then -visits else null end nulls last,
          case a ->> 'sort' when 'lapsed' then last_visit end asc nulls last,
          last_visit desc nulls last) rn, count(*) over () total
      from m
    ), page as (
      -- club details only for the rows returned
      select ranked.*, coalesce(member_id, (select mm.id from site_members mm
          where salon_private.site_wa_digits(mm.phone) = ranked.ckey or lower(mm.email) = any(coalesce(ranked.emails, '{}')) limit 1)) mid
      from ranked where rn <= v_limit
    )
    select jsonb_build_object('total', coalesce((select max(total) from ranked), 0), 'rows', coalesce(jsonb_agg(
        jsonb_build_object('name', name, 'phone', phone, 'email', email, 'visits', visits, 'cancels', cancels, 'no_shows', no_shows,
          'spent', coalesce(spent, 0), 'first', salon_private.site_wa_local(first_visit), 'last', salon_private.site_wa_local(last_visit),
          'next', salon_private.site_wa_local(next_visit), 'club_member', mid is not null,
          'credit', case when mid is not null then site_balance(mid, 'credit') end, 'stamps', case when mid is not null then site_balance(mid, 'stamp') end)
        order by rn), '[]'::jsonb)) into r from page;
    return r;

  elsif p_name = 'client' then
    -- One client's full picture: bookings, Emily Club card, ledger, plan, gift cards.
    if v_q is null then return jsonb_build_object('error', 'give a name, phone or email'); end if;
    with ids as (
      select distinct salon_private.site_wa_key(customer_phone, customer_email, id) ckey from site_bookings
      where customer_name ilike '%' || v_q || '%' or customer_email ilike '%' || v_q || '%' or (v_qd is not null and salon_private.site_wa_digits(customer_phone) like '%' || v_qd || '%')
      union
      select salon_private.site_wa_key(phone, email, id) from site_members
      where name ilike '%' || v_q || '%' or email ilike '%' || v_q || '%' or (v_qd is not null and salon_private.site_wa_digits(phone) like '%' || v_qd || '%')
    )
    select jsonb_build_object('matches', count(*), 'clients', coalesce(jsonb_agg(jsonb_build_object(
      'key', i.ckey,
      'bookings', (select jsonb_agg(jsonb_build_object('id', b.id, 'when', salon_private.site_wa_local(b.starts_at), 'staff', s.name, 'services', b.service_names,
          'name', b.customer_name, 'phone', b.customer_phone, 'email', b.customer_email,
          'to_pay', coalesce(b.price, 0) - coalesce(b.discount, 0), 'status', b.status, 'client_note', left(b.notes, 300)) order by b.starts_at desc)
        from (select * from site_bookings b2 where salon_private.site_wa_key(b2.customer_phone, b2.customer_email, b2.id) = i.ckey order by starts_at desc limit 30) b
        left join site_staff s on s.id = b.staff_id),
      'club', (select jsonb_build_object('name', m.name, 'email', m.email, 'phone', m.phone, 'card', m.card_code, 'since', m.created_at::date,
          'birthday', case when m.birth_day is not null then m.birth_day || '/' || m.birth_month end, 'marketing_ok', m.marketing,
          'credit', site_balance(m.id, 'credit'), 'stamps', site_balance(m.id, 'stamp'), 'group', (select c.name from site_circles c where c.id = m.circle_id),
          'plan', (select jsonb_build_object('plan', p.name, 'status', su.status, 'renews_or_ends', su.current_period_end::date, 'cancel_at_end', su.cancel_at_period_end)
                   from site_subscriptions su left join site_plans p on p.id = su.plan_id where su.member_id = m.id),
          'ledger', (select jsonb_agg(jsonb_build_object('at', l.created_at::date, 'kind', l.kind, 'delta', l.delta, 'reason', l.reason, 'note', l.note) order by l.id desc)
                     from (select * from site_ledger where member_id = m.id order by id desc limit 15) l),
          'gift_cards_bought', (select count(*) from site_gift_cards g where g.buyer_id = m.id))
        from site_members m where salon_private.site_wa_key(m.phone, m.email, m.id) = i.ckey or salon_private.site_wa_digits(m.phone) = i.ckey
          or lower(m.email) in (select lower(b3.customer_email) from site_bookings b3 where salon_private.site_wa_key(b3.customer_phone, b3.customer_email, b3.id) = i.ckey)
        limit 1)
      )), '[]'::jsonb)) into r
    from (select * from ids where ckey is not null and ckey <> '' limit 5) i;
    return r;

  elsif p_name = 'club' then
    -- Emily Club, prepaid credit, plans and gift cards in one overview.
    select jsonb_build_object(
      'members', (select count(*) from site_members),
      'members_joined_in_range', (select count(*) from site_members where created_at >= v_lo and created_at < v_hi),
      'marketing_opt_in', (select count(*) from site_members where marketing),
      'credit_outstanding_eur', (select coalesce(sum(delta), 0) from site_ledger where kind = 'credit'),
      'stamps_outstanding', (select coalesce(sum(delta), 0) from site_ledger where kind = 'stamp'),
      'ledger_in_range', (select coalesce(jsonb_agg(jsonb_build_object('kind', kind, 'reason', reason, 'lines', n, 'total', t)), '[]'::jsonb)
        from (select kind, reason, count(*) n, sum(delta) t from site_ledger where created_at >= v_lo and created_at < v_hi group by 1, 2) l),
      'plans', (select coalesce(jsonb_agg(jsonb_build_object('plan', coalesce(p.name, su.plan_id), 'status', su.status, 'count', su.n)), '[]'::jsonb)
        from (select plan_id, status, count(*) n from site_subscriptions group by 1, 2) su left join site_plans p on p.id = su.plan_id),
      'gift_cards', (select jsonb_build_object('sold', count(*), 'sold_eur', coalesce(sum(amount), 0),
          'sold_in_range', count(*) filter (where created_at >= v_lo and created_at < v_hi),
          'sold_in_range_eur', coalesce(sum(amount) filter (where created_at >= v_lo and created_at < v_hi), 0),
          'redeemed', count(*) filter (where redeemed_at is not null),
          'open', count(*) filter (where redeemed_at is null and (expires_at is null or expires_at > now())),
          'open_eur', coalesce(sum(amount) filter (where redeemed_at is null and (expires_at is null or expires_at > now())), 0),
          'expiring_30_days', count(*) filter (where redeemed_at is null and expires_at between now() and now() + interval '30 days'))
        from site_gift_cards),
      'birthdays_next_30_days', (select coalesce(jsonb_agg(jsonb_build_object('name', name, 'phone', phone, 'date', nb) order by nb), '[]'::jsonb)
        from (select name, phone, (select min(d) from (select make_date(y, birth_month,
                  least(birth_day, extract(day from make_date(y, birth_month, 1) + interval '1 month' - interval '1 day')::int)) d
                from unnest(array[extract(year from v_today)::int, extract(year from v_today)::int + 1]) y) dd where d >= v_today) nb
              from site_members where birth_day between 1 and 31 and birth_month between 1 and 12) bd
        where nb <= v_today + 30),
      'range', jsonb_build_array(v_from, v_to)) into r;
    return r;

  elsif p_name = 'shop' then
    -- Products (stock) and shop orders.
    select jsonb_build_object(
      'products', (select coalesce(jsonb_agg(jsonb_build_object('id', id, 'name', name, 'brand', brand, 'category', category, 'price', price,
          'in_stock', in_stock, 'on_site', active) order by sort, name), '[]'::jsonb)
        from site_products where (v_q is null or name ilike '%' || v_q || '%' or brand ilike '%' || v_q || '%' or category ilike '%' || v_q || '%')),
      'orders_in_range', (select coalesce(jsonb_agg(jsonb_build_object('id', id, 'at', salon_private.site_wa_local(created_at), 'client', customer_name,
          'phone', customer_phone, 'items', items, 'total', total, 'status', status) order by created_at desc), '[]'::jsonb)
        from (select * from site_orders where created_at >= v_lo and created_at < v_hi and (v_status is null or status = v_status) order by created_at desc limit v_limit) o),
      'open_orders', (select count(*) from site_orders where status in ('new', 'ready')),
      'range', jsonb_build_array(v_from, v_to)) into r;
    return r;

  elsif p_name = 'catalog' then
    -- Services and prices, the team, deals, plans and salon details.
    select jsonb_build_object(
      'services', (select jsonb_agg(jsonb_build_object('id', id, 'category', category, 'name', name, 'minutes', duration, 'price', price, 'active', active) order by sort) from site_services),
      'team', (select jsonb_agg(jsonb_build_object('id', id, 'name', name, 'title', title, 'admin', is_admin, 'active', active, 'on_site', listed, 'weekly_hours', hours) order by sort) from site_staff),
      'deals', (select jsonb_agg(jsonb_build_object('id', id, 'title', title, 'percent', percent, 'days', days, 'from', from_time, 'to', to_time,
          'valid', jsonb_build_array(valid_from, valid_to), 'members_only', members_only, 'active', active)) from site_deals),
      'plans', (select jsonb_agg(jsonb_build_object('id', id, 'kind', kind, 'name', name, 'price', price, 'credit', credit, 'active', active) order by sort) from site_plans),
      'salon', (select data - 'themes' - 'default_theme' - 'tryon' from site_settings limit 1)) into r;
    return r;
  end if;

  return jsonb_build_object('error', 'unknown tool ' || coalesce(p_name, ''));
end $$;

-- ---------- Changes: proposed, then done only after YES ----------

-- The server stores the change the assistant proposed. The summary shown to the admin is built here
-- from the database, never from the model's words, so YES always means what the admin read.
create or replace function salon.site_wa_propose(p_secret text, p_phone text, p_action jsonb) returns jsonb
language plpgsql volatile security definer set search_path = salon, public as $$
declare
  v_kind text := p_action ->> 'kind';
  v_sum text; v_id uuid;
  b record; p record; d record;
begin
  if not salon_private.site_wa_ok(p_secret) then return jsonb_build_object('error', 'unauthorized'); end if;
  p_phone := regexp_replace(coalesce(p_phone, ''), '\D', '', 'g');
  if (salon_private.site_wa_staff(p_phone)).id is null then return jsonb_build_object('error', 'not_admin'); end if;

  if v_kind = 'booking_status' then
    if coalesce(p_action ->> 'status', '') not in ('cancelled', 'no_show', 'done', 'confirmed') then return jsonb_build_object('error', 'status must be cancelled, no_show, done or confirmed'); end if;
    begin
      select x.*, s.name staff_name into b from site_bookings x left join site_staff s on s.id = x.staff_id where x.id = (p_action ->> 'booking_id')::uuid;
    exception when others then return jsonb_build_object('error', 'booking_id must be the full id from a bookings answer');
    end;
    if b.id is null then return jsonb_build_object('error', 'no such booking'); end if;
    if b.status = p_action ->> 'status' then return jsonb_build_object('error', 'it is already ' || b.status); end if;
    if p_action ->> 'status' in ('done', 'no_show') and b.starts_at > now() then
      return jsonb_build_object('error', 'this appointment has not happened yet; it can only be cancelled');
    end if;
    if p_action ->> 'status' = 'confirmed' and exists (select 1 from site_bookings o where o.staff_id = b.staff_id and o.status = 'confirmed' and o.id <> b.id
        and tstzrange(o.starts_at, o.ends_at) && tstzrange(b.starts_at, b.ends_at)) then
      return jsonb_build_object('error', 'that time is now taken by another booking');
    end if;
    v_sum := format('%s: %s, %s with %s (%s). Now %s, will be %s.%s',
      case p_action ->> 'status' when 'cancelled' then 'Cancel booking' when 'no_show' then 'Mark as no-show' when 'done' then 'Mark as done' else 'Restore booking' end,
      b.customer_name, salon_private.site_wa_local(b.starts_at), coalesce(b.staff_name, b.staff_id), b.service_names, b.status, p_action ->> 'status',
      case
        when p_action ->> 'status' = 'cancelled' and b.status = 'confirmed' and coalesce(b.customer_email, '') <> '' then ' The client gets the usual cancellation email.'
        when p_action ->> 'status' = 'cancelled' and b.status = 'confirmed' then ' The client has no email, so tell them yourself.'
        when p_action ->> 'status' = 'done' and b.member_id is not null then ' As an Emily Club visit it can add a stamp.'
        when p_action ->> 'status' = 'confirmed' then ' The client is not notified; tell them yourself.'
        else '' end);
  elsif v_kind = 'product_stock' then
    select * into p from site_products where id = p_action ->> 'product_id';
    if p.id is null then return jsonb_build_object('error', 'no such product'); end if;
    if (p_action ->> 'in_stock') is null then return jsonb_build_object('error', 'in_stock must be true or false'); end if;
    v_sum := format('Mark %s%s as %s on the shop.', p.name, coalesce(' (' || p.brand || ')', ''), case when (p_action ->> 'in_stock')::boolean then 'IN stock' else 'OUT of stock' end);
  elsif v_kind = 'deal_active' then
    begin select * into d from site_deals where id = (p_action ->> 'deal_id')::uuid;
    exception when others then return jsonb_build_object('error', 'deal_id must be the full id'); end;
    if d.id is null then return jsonb_build_object('error', 'no such deal'); end if;
    if (p_action ->> 'active') is null then return jsonb_build_object('error', 'active must be true or false'); end if;
    v_sum := format('%s the deal "%s" (%s%% off).', case when (p_action ->> 'active')::boolean then 'Switch ON' else 'Switch OFF' end, d.title, d.percent);
  else
    return jsonb_build_object('error', 'this change is not possible from WhatsApp; use the admin page');
  end if;

  if v_kind = 'booking_status' then p_action := p_action || jsonb_build_object('from', b.status); end if; -- applied only if still so
  insert into site_wa_pending (phone, id, action, summary, expires_at, shown_at) values (p_phone, gen_random_uuid(), p_action, v_sum, now() + interval '10 minutes', null)
    on conflict (phone) do update set id = excluded.id, action = excluded.action, summary = excluded.summary, expires_at = excluded.expires_at, shown_at = null
    returning id into v_id;
  return jsonb_build_object('ok', true, 'id', v_id, 'summary', v_sum);
end $$;

-- YES or NO to the waiting change, for that change's id only, once it was shown. Runs without the model.
-- p_yes null = drop it quietly (the admin moved on to something else).
create or replace function salon.site_wa_confirm(p_secret text, p_phone text, p_id uuid, p_yes boolean) returns jsonb
language plpgsql volatile security definer set search_path = salon, public, extensions as $$
declare
  v_staff salon.site_staff;
  v salon.site_wa_pending;
  a jsonb;
  n int := 0;
  v_err text;
begin
  if not salon_private.site_wa_ok(p_secret) then return jsonb_build_object('error', 'unauthorized'); end if;
  p_phone := regexp_replace(coalesce(p_phone, ''), '\D', '', 'g');
  v_staff := salon_private.site_wa_staff(p_phone);
  if v_staff.id is null then return jsonb_build_object('error', 'not_admin'); end if;
  delete from site_wa_pending where phone = p_phone and id = p_id and shown_at is not null returning * into v;
  if v.phone is null or v.expires_at < now() then return jsonb_build_object('error', 'nothing_waiting'); end if;
  if p_yes is not true then return jsonb_build_object('ok', true, 'done', false, 'summary', v.summary); end if;
  a := v.action;
  begin
    -- Act as that admin, so triggers (emails, stamps) see a team member, as in the admin page.
    perform set_config('request.jwt.claims', jsonb_build_object('email', v_staff.email, 'role', 'authenticated')::text, true);
    if a ->> 'kind' = 'booking_status' then
      update site_bookings set status = a ->> 'status' where id = (a ->> 'booking_id')::uuid and status = a ->> 'from';
      get diagnostics n = row_count;
      if n = 0 then v_err := 'the booking changed since I asked, so ask me again'; end if;
    elsif a ->> 'kind' = 'product_stock' then
      update site_products set in_stock = (a ->> 'in_stock')::boolean where id = a ->> 'product_id';
      get diagnostics n = row_count;
    elsif a ->> 'kind' = 'deal_active' then
      update site_deals set active = (a ->> 'active')::boolean where id = (a ->> 'deal_id')::uuid;
      get diagnostics n = row_count;
    end if;
  exception
    when exclusion_violation then v_err := 'that time is now taken by another booking';
    when others then v_err := sqlerrm;
  end;
  -- the waiting change is gone either way: a failed one is never retried by a later "yes"
  insert into site_wa_log (phone, role, body) values (p_phone, 'assistant',
    case when n > 0 then '[done] ' else '[not changed] ' end || v.summary || coalesce(' (' || v_err || ')', ''));
  return jsonb_build_object('ok', n > 0, 'done', n > 0, 'summary', v.summary, 'error', v_err);
end $$;

-- Only the website server (with the secret) calls these; anon may execute, the secret is the gate.
grant execute on function salon.site_wa_inbound(text, text, text, text), salon.site_wa_reply(text, text, text),
  salon.site_wa_claim(text, text, boolean), salon.site_wa_shown(text, text, uuid), salon.site_wa_state(text, text),
  salon.site_wa_tool(text, text, text, jsonb), salon.site_wa_propose(text, text, jsonb), salon.site_wa_confirm(text, text, uuid, boolean) to anon, authenticated;
revoke execute on function salon_private.site_wa_ok(text), salon_private.site_wa_staff(text) from public, anon, authenticated;
