-- Emily Club: optional client accounts, stamp card, prepaid credit, gift cards,
-- family and friends groups, members' deals and a monthly plan.
-- Booking without an account keeps working exactly as before.
-- Every stamp and every euro of credit is a line in site_ledger; balances are sums, never edited numbers.
set search_path = salon, public, extensions;

-- ---------- Tables ----------
create table if not exists salon.site_circles (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null,
  name text not null default '',
  invite_code text unique not null default upper(substr(encode(extensions.gen_random_bytes(8), 'hex'), 1, 8)),
  created_at timestamptz not null default now()
);

create table if not exists salon.site_members (
  id uuid primary key references auth.users(id) on delete cascade,
  email text not null,
  name text not null default '',
  phone text not null default '',
  birth_day int check (birth_day between 1 and 31),
  birth_month int check (birth_month between 1 and 12),
  marketing boolean not null default false,
  marketing_at timestamptz,
  circle_id uuid references salon.site_circles(id) on delete set null,
  card_code text unique not null default upper(substr(encode(extensions.gen_random_bytes(8), 'hex'), 1, 6)),
  referred_by uuid,
  stripe_customer_id text,
  created_at timestamptz not null default now()
);
create index if not exists site_members_circle on salon.site_members (circle_id);
create index if not exists site_members_email on salon.site_members (lower(email));

create table if not exists salon.site_ledger (
  id bigint generated always as identity primary key,
  member_id uuid not null references salon.site_members(id) on delete cascade,
  kind text not null check (kind in ('stamp', 'credit')),
  delta numeric(8,2) not null,
  reason text not null check (reason in ('visit', 'reward', 'topup', 'gift', 'referral', 'redeem', 'subscription', 'adjust', 'expire', 'refund')),
  booking_id uuid,
  ref text,            -- payment or visit reference; unique, so nothing is ever counted twice
  staff_id text,
  note text,
  created_at timestamptz not null default now()
);
create unique index if not exists site_ledger_ref on salon.site_ledger (ref) where ref is not null;
create index if not exists site_ledger_member on salon.site_ledger (member_id, kind);

create table if not exists salon.site_deals (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  title_en text,
  body text not null default '',
  body_en text,
  percent int not null default 10 check (percent between 1 and 90),
  service_ids text[] not null default '{}',   -- empty = every service
  days int[] not null default '{}',           -- 0 = Sunday ... 6 = Saturday; empty = every day
  from_time time,
  to_time time,
  valid_from date,
  valid_to date,
  members_only boolean not null default true,
  group_min int not null default 1,           -- 2+ = people of the same group booked on the same day
  active boolean not null default true,
  sort int not null default 0,
  created_at timestamptz not null default now()
);

create table if not exists salon.site_plans (
  id text primary key,
  kind text not null check (kind in ('topup', 'gift', 'subscription')),
  name text not null,
  name_en text,
  price numeric(8,2) not null check (price > 0),
  credit numeric(8,2) not null check (credit > 0),  -- what the client gets to spend (per month for a subscription)
  active boolean not null default true,
  sort int not null default 0
);

create table if not exists salon.site_gift_cards (
  id uuid primary key default gen_random_uuid(),
  code text unique not null,
  amount numeric(8,2) not null check (amount > 0),
  buyer_id uuid,
  buyer_name text,
  recipient_name text,
  ref text unique,
  sold_by text,
  redeemed_by uuid,
  redeemed_at timestamptz,
  expires_at timestamptz not null default now() + interval '12 months',
  created_at timestamptz not null default now()
);

create table if not exists salon.site_subscriptions (
  member_id uuid primary key references salon.site_members(id) on delete cascade,
  plan_id text not null,
  stripe_subscription_id text unique,
  status text not null default 'active',
  cancel_at_period_end boolean not null default false,
  current_period_end timestamptz,
  updated_at timestamptz not null default now()
);

alter table salon.site_bookings add column if not exists member_id uuid;
alter table salon.site_bookings add column if not exists deal_id uuid;
alter table salon.site_bookings add column if not exists discount numeric(8,2);
alter table salon.site_orders add column if not exists member_id uuid;
create index if not exists site_bookings_member on salon.site_bookings (member_id);

-- ---------- Settings and helpers ----------
-- Club rules live in site_settings.data -> 'club'; anything missing falls back to these defaults.
create or replace function salon.site_club_cfg() returns jsonb
language sql stable security definer set search_path = salon, public, extensions as $$
  select jsonb_build_object('enabled', true, 'stamp_min', 15, 'stamps_needed', 10, 'stamp_reward', 10, 'referral', 5,
                            'birthday', true, 'prepaid', true, 'gift', true, 'subscription', true, 'online', false, 'circle_max', 5)
         || coalesce((select data -> 'club' from site_settings where id = 1), '{}'::jsonb)
$$;

create or replace function salon.site_is_staff() returns boolean
language sql stable security definer set search_path = salon, public, extensions as $$
  select exists (select 1 from site_staff where lower(email) = lower(auth.jwt() ->> 'email') and active)
$$;

-- The member and everyone in the same group: stamps and credit are shared inside a group.
create or replace function salon.site_scope(p_member uuid) returns setof uuid
language sql stable security definer set search_path = salon, public, extensions as $$
  select m2.id from site_members m join site_members m2 on m2.id = m.id or (m.circle_id is not null and m2.circle_id = m.circle_id)
  where m.id = p_member
$$;

create or replace function salon.site_balance(p_member uuid, p_kind text) returns numeric
language sql stable security definer set search_path = salon, public, extensions as $$
  select coalesce(sum(delta), 0) from site_ledger where kind = p_kind and member_id in (select site_scope(p_member))
$$;

create or replace function salon.site_code(p_len int) returns text
language sql volatile set search_path = salon, public, extensions as $$
  select string_agg(substr('ABCDEFGHJKLMNPQRSTUVWXYZ23456789', 1 + (get_byte(extensions.gen_random_bytes(1), 0) % 32), 1), '') from generate_series(1, p_len)
$$;

-- Full stamp card -> credit, automatically.
create or replace function salon.site_reward_check(p_member uuid) returns void
language plpgsql security definer set search_path = salon, public, extensions as $$
declare cfg jsonb := site_club_cfg(); v_need int := (cfg ->> 'stamps_needed')::int; v_reward numeric := (cfg ->> 'stamp_reward')::numeric;
begin
  if v_need < 1 then return; end if;
  while site_balance(p_member, 'stamp') >= v_need loop
    insert into site_ledger (member_id, kind, delta, reason) values (p_member, 'stamp', -v_need, 'reward');
    insert into site_ledger (member_id, kind, delta, reason) values (p_member, 'credit', v_reward, 'reward');
  end loop;
end $$;

-- ---------- Deals ----------
-- Best deal for a visit. Used when a booking is created, so the browser can never invent a discount.
create or replace function salon.site_deal_for(p_member uuid, p_starts timestamptz, p_service_ids text[], p_skip uuid default null)
returns table (deal_id uuid, discount numeric)
language plpgsql stable security definer set search_path = salon, public, extensions as $$
declare v_local timestamp := p_starts at time zone 'Europe/Athens'; d site_deals; v_base numeric; v_best numeric := 0; v_id uuid; v_n int;
begin
  for d in select * from site_deals x where x.active
      and (x.valid_from is null or v_local::date >= x.valid_from) and (x.valid_to is null or v_local::date <= x.valid_to)
      and (cardinality(x.days) = 0 or extract(dow from v_local)::int = any(x.days))
      and (x.from_time is null or v_local::time >= x.from_time) and (x.to_time is null or v_local::time < x.to_time)
      and (not x.members_only or p_member is not null)
  loop
    if d.group_min > 1 then
      if p_member is null then continue; end if;
      select count(distinct b.member_id) into v_n from site_bookings b
        where b.status = 'confirmed' and b.member_id in (select site_scope(p_member)) and b.member_id <> p_member
          and (b.starts_at at time zone 'Europe/Athens')::date = v_local::date and (p_skip is null or b.id <> p_skip);
      if v_n + 1 < d.group_min then continue; end if;
    end if;
    select coalesce(sum(s.price), 0) into v_base from site_services s
      where s.id = any(p_service_ids) and (cardinality(d.service_ids) = 0 or s.id = any(d.service_ids));
    if round(v_base * d.percent / 100.0, 2) > v_best then v_best := round(v_base * d.percent / 100.0, 2); v_id := d.id; end if;
  end loop;
  if v_id is not null then return query select v_id, v_best; end if;
end $$;

-- A signed-in member's booking is tied to the account and gets the best deal.
create or replace function salon.site_bookings_member() returns trigger
language plpgsql security definer set search_path = salon, public, extensions as $$
declare v_deal record;
begin
  if not (site_club_cfg() ->> 'enabled')::boolean then return new; end if;
  if new.member_id is null and auth.uid() is not null and not site_is_staff()
     and exists (select 1 from site_members where id = auth.uid()) then
    new.member_id := auth.uid();
  end if;
  if new.deal_id is null then
    select * into v_deal from site_deal_for(new.member_id, new.starts_at, new.service_ids);
    if v_deal.deal_id is not null then new.deal_id := v_deal.deal_id; new.discount := v_deal.discount; end if;
  end if;
  return new;
end $$;
create or replace trigger site_bookings_member before insert on salon.site_bookings for each row execute function salon.site_bookings_member();

-- When a second person of a group books the same day, the first one's booking gets the group deal too.
create or replace function salon.site_bookings_group() returns trigger
language plpgsql security definer set search_path = salon, public, extensions as $$
declare b site_bookings; v_deal record;
begin
  if new.member_id is null then return new; end if;
  for b in select * from site_bookings x where x.status = 'confirmed' and x.id <> new.id and x.discount is null
      and x.member_id in (select site_scope(new.member_id)) and x.member_id <> new.member_id
      and (x.starts_at at time zone 'Europe/Athens')::date = (new.starts_at at time zone 'Europe/Athens')::date
  loop
    select * into v_deal from site_deal_for(b.member_id, b.starts_at, b.service_ids, b.id);
    if v_deal.deal_id is not null then update site_bookings set deal_id = v_deal.deal_id, discount = v_deal.discount where id = b.id; end if;
  end loop;
  return new;
end $$;
create or replace trigger site_bookings_group after insert on salon.site_bookings for each row execute function salon.site_bookings_group();

-- A finished visit earns a stamp; the first finished visit of an invited friend rewards both.
create or replace function salon.site_bookings_done() returns trigger
language plpgsql security definer set search_path = salon, public, extensions as $$
declare cfg jsonb := site_club_cfg(); v_ref numeric := (cfg ->> 'referral')::numeric; v_by uuid;
begin
  if new.status <> 'done' or old.status = 'done' or new.member_id is null or not (cfg ->> 'enabled')::boolean then return new; end if;
  if not exists (select 1 from site_members where id = new.member_id) then return new; end if;
  if coalesce(new.price, 0) - coalesce(new.discount, 0) >= (cfg ->> 'stamp_min')::numeric then
    insert into site_ledger (member_id, kind, delta, reason, booking_id, ref, staff_id)
      values (new.member_id, 'stamp', 1, 'visit', new.id, 'visit:' || new.id, (site_me()).id) on conflict do nothing;
    perform site_reward_check(new.member_id);
  end if;
  select referred_by into v_by from site_members where id = new.member_id;
  if v_by is not null and v_ref > 0 and exists (select 1 from site_members where id = v_by) then
    insert into site_ledger (member_id, kind, delta, reason, booking_id, ref) values (new.member_id, 'credit', v_ref, 'referral', new.id, 'referral:' || new.member_id) on conflict do nothing;
    if found then
      insert into site_ledger (member_id, kind, delta, reason, booking_id, ref) values (v_by, 'credit', v_ref, 'referral', new.id, 'referred:' || new.member_id) on conflict do nothing;
    end if;
  end if;
  return new;
end $$;
create or replace trigger site_bookings_done after update of status on salon.site_bookings for each row execute function salon.site_bookings_done();

-- ---------- Member functions ----------
create or replace function salon.site_club_join(p_name text, p_phone text, p_birth_day int, p_birth_month int, p_marketing boolean, p_ref text default null)
returns void language plpgsql security definer set search_path = salon, public, extensions as $$
declare v_email text := lower(auth.jwt() ->> 'email'); v_new boolean; v_by uuid;
begin
  if auth.uid() is null or coalesce(v_email, '') = '' then raise exception 'not_signed_in'; end if;
  if coalesce(trim(p_name), '') = '' then raise exception 'missing_details'; end if;
  if coalesce(trim(p_phone), '') <> '' and not site_phone_ok(p_phone) then raise exception 'bad_phone'; end if;
  v_new := not exists (select 1 from site_members where id = auth.uid());
  if v_new and coalesce(trim(p_ref), '') <> '' then
    select id into v_by from site_members where card_code = upper(trim(p_ref)) and id <> auth.uid();
  end if;
  insert into site_members (id, email, name, phone, birth_day, birth_month, marketing, marketing_at, referred_by)
  values (auth.uid(), v_email, trim(p_name), coalesce(trim(p_phone), ''), p_birth_day, p_birth_month, coalesce(p_marketing, false), case when p_marketing then now() end, v_by)
  on conflict (id) do update set name = excluded.name, phone = excluded.phone, email = excluded.email,
    -- the birthday can be set once, so it can't be moved to collect the treat again
    birth_day = coalesce(site_members.birth_day, excluded.birth_day), birth_month = coalesce(site_members.birth_month, excluded.birth_month),
    marketing = excluded.marketing, marketing_at = case when excluded.marketing and not site_members.marketing then now() else site_members.marketing_at end;
  -- earlier guest bookings made with this (verified) email move into the account
  update site_bookings set member_id = auth.uid() where member_id is null and lower(customer_email) = v_email;
  update site_orders set member_id = auth.uid() where member_id is null and lower(customer_email) = v_email;
end $$;

create or replace function salon.site_club_me() returns jsonb
language plpgsql stable security definer set search_path = salon, public, extensions as $$
declare m site_members; v_circle jsonb; v_sub jsonb;
begin
  select * into m from site_members where id = auth.uid();
  if m.id is null then return null; end if;
  if m.circle_id is not null then
    select jsonb_build_object('name', c.name, 'invite_code', c.invite_code, 'owner', c.owner_id = m.id,
      'members', (select jsonb_agg(jsonb_build_object('name', x.name, 'me', x.id = m.id) order by x.created_at) from site_members x where x.circle_id = c.id))
    into v_circle from site_circles c where c.id = m.circle_id;
  end if;
  select jsonb_build_object('status', s.status, 'plan_id', s.plan_id, 'period_end', s.current_period_end, 'cancel', s.cancel_at_period_end)
    into v_sub from site_subscriptions s where s.member_id = m.id;
  return jsonb_build_object(
    'id', m.id, 'email', m.email, 'name', m.name, 'phone', m.phone, 'birth_day', m.birth_day, 'birth_month', m.birth_month,
    'marketing', m.marketing, 'card_code', m.card_code,
    'stamps', site_balance(m.id, 'stamp'), 'credit', site_balance(m.id, 'credit'),
    'birthday_now', m.birth_month = extract(month from (now() at time zone 'Europe/Athens'))::int,
    'circle', v_circle, 'sub', v_sub,
    'gifts', coalesce((select jsonb_agg(jsonb_build_object('code', g.code, 'amount', g.amount, 'used', g.redeemed_at is not null, 'recipient', g.recipient_name) order by g.created_at desc)
                       from site_gift_cards g where g.buyer_id = m.id), '[]'::jsonb),
    'ledger', coalesce((select jsonb_agg(l) from (select kind, delta, reason, created_at from site_ledger
                        where member_id in (select site_scope(m.id)) order by id desc limit 15) l), '[]'::jsonb));
end $$;

create or replace function salon.site_club_bookings()
returns table (id uuid, starts_at timestamptz, status text, services text, service_ids text[], staff_id text, staff_name text, token text, price numeric, discount numeric)
language sql stable security definer set search_path = salon, public, extensions as $$
  select b.id, b.starts_at, b.status, b.service_names, b.service_ids, b.staff_id, s.name, b.manage_token, b.price, b.discount
  from site_bookings b join site_staff s on s.id = b.staff_id
  where auth.uid() is not null and b.member_id = auth.uid() order by b.starts_at desc limit 40
$$;

create or replace function salon.site_circle_create(p_name text) returns void
language plpgsql security definer set search_path = salon, public, extensions as $$
declare v_id uuid;
begin
  if not exists (select 1 from site_members where id = auth.uid()) then raise exception 'not_member'; end if;
  if (select circle_id from site_members where id = auth.uid()) is not null then raise exception 'in_circle'; end if;
  insert into site_circles (owner_id, name) values (auth.uid(), coalesce(nullif(trim(p_name), ''), 'Παρέα')) returning id into v_id;
  update site_members set circle_id = v_id where id = auth.uid();
end $$;

create or replace function salon.site_circle_join(p_code text) returns void
language plpgsql security definer set search_path = salon, public, extensions as $$
declare v_id uuid;
begin
  if not exists (select 1 from site_members where id = auth.uid()) then raise exception 'not_member'; end if;
  if (select circle_id from site_members where id = auth.uid()) is not null then raise exception 'in_circle'; end if;
  select id into v_id from site_circles where invite_code = upper(trim(p_code)) for update;
  if v_id is null then raise exception 'not_found'; end if;
  if (select count(*) from site_members where circle_id = v_id) >= (site_club_cfg() ->> 'circle_max')::int then raise exception 'circle_full'; end if;
  update site_members set circle_id = v_id where id = auth.uid();
end $$;

-- Leaving takes your own stamps and credit lines with you. When the owner leaves, the group closes.
create or replace function salon.site_circle_leave() returns void
language plpgsql security definer set search_path = salon, public, extensions as $$
declare v_id uuid;
begin
  select circle_id into v_id from site_members where id = auth.uid();
  if v_id is null then return; end if;
  if exists (select 1 from site_circles where id = v_id and owner_id = auth.uid()) then
    update site_members set circle_id = null where circle_id = v_id;
    update site_circles set invite_code = 'CLOSED-' || id::text where id = v_id;
  else
    update site_members set circle_id = null where id = auth.uid();
  end if;
end $$;

create or replace function salon.site_gift_redeem(p_code text) returns numeric
language plpgsql security definer set search_path = salon, public, extensions as $$
declare g site_gift_cards;
begin
  if not exists (select 1 from site_members where id = auth.uid()) then raise exception 'not_member'; end if;
  select * into g from site_gift_cards where code = upper(regexp_replace(coalesce(p_code, ''), '[^A-Za-z0-9]', '', 'g')) for update;
  if g.id is null or g.redeemed_at is not null or g.expires_at < now() then raise exception 'bad_code'; end if;
  update site_gift_cards set redeemed_by = auth.uid(), redeemed_at = now() where id = g.id;
  insert into site_ledger (member_id, kind, delta, reason, ref) values (auth.uid(), 'credit', g.amount, 'gift', 'gift:' || g.id);
  return g.amount;
end $$;

-- Removes the club account and its card. Past bookings stay with the salon as guest bookings.
create or replace function salon.site_club_leave() returns void
language plpgsql security definer set search_path = salon, public, extensions as $$
begin
  if auth.uid() is null then return; end if;
  perform site_circle_leave();
  update site_bookings set member_id = null where member_id = auth.uid();
  update site_orders set member_id = null where member_id = auth.uid();
  delete from site_members where id = auth.uid();
end $$;

-- ---------- Admin functions ----------
create or replace function salon.site_staff_members(p_q text default '')
returns table (id uuid, name text, phone text, email text, card_code text, stamps numeric, credit numeric, birthday_now boolean, sub_status text, grp text, joined timestamptz)
language plpgsql stable security definer set search_path = salon, public, extensions as $$
declare q text := lower(trim(coalesce(p_q, ''))); qd text := regexp_replace(coalesce(p_q, ''), '[^0-9]', '', 'g');
begin
  if not site_is_admin() then raise exception 'forbidden'; end if;
  return query
    select m.id, m.name, m.phone, m.email, m.card_code, site_balance(m.id, 'stamp'), site_balance(m.id, 'credit'),
           coalesce(m.birth_month = extract(month from (now() at time zone 'Europe/Athens'))::int, false),
           (select s.status from site_subscriptions s where s.member_id = m.id),
           (select c.name from site_circles c where c.id = m.circle_id), m.created_at
    from site_members m
    where q = '' or lower(m.card_code) = q or lower(m.name) like '%' || q || '%' or lower(m.email) like '%' || q || '%'
       or (length(qd) >= 4 and regexp_replace(m.phone, '[^0-9]', '', 'g') like '%' || qd || '%')
    order by m.created_at desc limit 50;
end $$;

-- p_action: stamp (walk-in visit), redeem (spend credit), topup (prepaid card sold at the till, p_plan),
--           link (tie a booking to the member, p_booking), credit / stamps (admin correction by p_amount)
create or replace function salon.site_staff_ledger(p_member uuid, p_action text, p_amount numeric default null, p_plan text default null, p_booking uuid default null, p_note text default null)
returns jsonb language plpgsql security definer set search_path = salon, public, extensions as $$
declare v_staff text := (site_me()).id; pl site_plans;
begin
  if not site_is_admin() then raise exception 'forbidden'; end if;
  if not exists (select 1 from site_members where id = p_member) then raise exception 'not_found'; end if;
  perform pg_advisory_xact_lock(hashtext('site_ledger:' || p_member::text));
  if p_action = 'stamp' then
    insert into site_ledger (member_id, kind, delta, reason, staff_id, note) values (p_member, 'stamp', 1, 'visit', v_staff, p_note);
    perform site_reward_check(p_member);
  elsif p_action = 'redeem' then
    if coalesce(p_amount, 0) <= 0 or p_amount > site_balance(p_member, 'credit') then raise exception 'not_enough'; end if;
    insert into site_ledger (member_id, kind, delta, reason, staff_id, booking_id, note) values (p_member, 'credit', -p_amount, 'redeem', v_staff, p_booking, p_note);
  elsif p_action = 'topup' then
    select * into pl from site_plans where id = p_plan and kind = 'topup';
    if pl.id is null then raise exception 'not_found'; end if;
    insert into site_ledger (member_id, kind, delta, reason, staff_id, note) values (p_member, 'credit', pl.credit, 'topup', v_staff, 'Till: paid ' || pl.price);
  elsif p_action = 'link' then
    update site_bookings set member_id = p_member where id = p_booking and member_id is null;
  elsif p_action in ('credit', 'stamps') then
    if not site_is_admin() or coalesce(p_amount, 0) = 0 then raise exception 'forbidden'; end if;
    insert into site_ledger (member_id, kind, delta, reason, staff_id, note)
      values (p_member, case p_action when 'credit' then 'credit' else 'stamp' end, p_amount, 'adjust', v_staff, p_note);
    if p_action = 'stamps' then perform site_reward_check(p_member); end if;
  else raise exception 'bad_action';
  end if;
  return jsonb_build_object('stamps', site_balance(p_member, 'stamp'), 'credit', site_balance(p_member, 'credit'));
end $$;

-- A gift card sold at the till. Returns the code to hand over.
create or replace function salon.site_staff_gift(p_amount numeric, p_buyer text default null, p_recipient text default null) returns text
language plpgsql security definer set search_path = salon, public, extensions as $$
declare v_code text := site_code(10);
begin
  if not site_is_admin() then raise exception 'forbidden'; end if;
  if coalesce(p_amount, 0) < 5 or p_amount > 500 then raise exception 'bad_amount'; end if;
  insert into site_gift_cards (code, amount, buyer_name, recipient_name, sold_by) values (v_code, p_amount, p_buyer, p_recipient, (site_me()).id);
  return v_code;
end $$;

-- ---------- Website server (card payments) ----------
-- The server proves itself with the same secret as the try-on counters (site_tryon_config).
-- p_kind: topup | gift | sub_paid | sub_status. p_ref is the payment id, so a repeated notice changes nothing.
create or replace function salon.site_pay_apply(p_secret text, p_kind text, p_ref text, p_member uuid, p_plan text, p_data jsonb default '{}'::jsonb)
returns jsonb language plpgsql security definer set search_path = salon, public, extensions as $$
declare pl site_plans; v_code text;
begin
  if not exists (select 1 from site_tryon_config where secret_hash = encode(sha256(convert_to(coalesce(p_secret, ''), 'UTF8')), 'hex')) then
    return jsonb_build_object('ok', false, 'reason', 'unauthorized');
  end if;
  if p_kind = 'customer' then
    update site_members set stripe_customer_id = p_ref where id = p_member;
    return jsonb_build_object('ok', true);
  end if;
  if p_kind = 'sub_status' then
    update site_subscriptions set status = coalesce(p_data ->> 'status', status), cancel_at_period_end = coalesce((p_data ->> 'cancel')::boolean, cancel_at_period_end),
      current_period_end = coalesce((p_data ->> 'period_end')::timestamptz, current_period_end), updated_at = now()
      where stripe_subscription_id = p_ref;
    return jsonb_build_object('ok', found);
  end if;
  select * into pl from site_plans where id = p_plan;
  if pl.id is null or not exists (select 1 from site_members where id = p_member) then return jsonb_build_object('ok', false, 'reason', 'not_found'); end if;
  if coalesce(p_ref, '') = '' then return jsonb_build_object('ok', false, 'reason', 'no_ref'); end if;
  if p_kind = 'topup' and pl.kind = 'topup' then
    insert into site_ledger (member_id, kind, delta, reason, ref, note) values (p_member, 'credit', pl.credit, 'topup', p_ref, 'Card: paid ' || pl.price) on conflict do nothing;
  elsif p_kind = 'gift' and pl.kind = 'gift' then
    select code into v_code from site_gift_cards where ref = p_ref;
    if v_code is null then
      v_code := site_code(10);
      insert into site_gift_cards (code, amount, buyer_id, buyer_name, recipient_name, ref)
        values (v_code, pl.credit, p_member, (select name from site_members where id = p_member), nullif(p_data ->> 'recipient', ''), p_ref);
    end if;
    return jsonb_build_object('ok', true, 'code', v_code);
  elsif p_kind = 'sub_paid' and pl.kind = 'subscription' then
    insert into site_ledger (member_id, kind, delta, reason, ref, note) values (p_member, 'credit', pl.credit, 'subscription', p_ref, 'Monthly plan: paid ' || pl.price) on conflict do nothing;
    insert into site_subscriptions (member_id, plan_id, stripe_subscription_id, status, current_period_end)
      values (p_member, pl.id, p_data ->> 'subscription', 'active', (p_data ->> 'period_end')::timestamptz)
      on conflict (member_id) do update set plan_id = excluded.plan_id, stripe_subscription_id = excluded.stripe_subscription_id, status = 'active',
        cancel_at_period_end = false, current_period_end = coalesce(excluded.current_period_end, site_subscriptions.current_period_end), updated_at = now();
  else
    return jsonb_build_object('ok', false, 'reason', 'bad_kind');
  end if;
  return jsonb_build_object('ok', true);
end $$;

-- What the server needs to start a checkout for the signed-in member.
create or replace function salon.site_pay_context(p_secret text, p_member uuid, p_plan text) returns jsonb
language plpgsql stable security definer set search_path = salon, public, extensions as $$
declare cfg jsonb := site_club_cfg(); pl site_plans; m site_members;
begin
  if not exists (select 1 from site_tryon_config where secret_hash = encode(sha256(convert_to(coalesce(p_secret, ''), 'UTF8')), 'hex')) then
    return jsonb_build_object('ok', false, 'reason', 'unauthorized');
  end if;
  select * into m from site_members where id = p_member;
  if m.id is null then return jsonb_build_object('ok', false, 'reason', 'not_member'); end if;
  if p_plan is not null then
    select * into pl from site_plans where id = p_plan and active;
    if pl.id is null then return jsonb_build_object('ok', false, 'reason', 'not_found'); end if;
    if not (cfg ->> 'online')::boolean or not (cfg ->> (case pl.kind when 'topup' then 'prepaid' else pl.kind end))::boolean then
      return jsonb_build_object('ok', false, 'reason', 'off');
    end if;
  end if;
  return jsonb_build_object('ok', true, 'email', m.email, 'customer', m.stripe_customer_id, 'plan', to_jsonb(pl),
    'subscription', (select stripe_subscription_id from site_subscriptions where member_id = m.id and status in ('active', 'past_due', 'trialing')));
end $$;

-- ---------- Access ----------
alter table salon.site_members enable row level security;
alter table salon.site_circles enable row level security;
alter table salon.site_ledger enable row level security;
alter table salon.site_deals enable row level security;
alter table salon.site_plans enable row level security;
alter table salon.site_gift_cards enable row level security;
alter table salon.site_subscriptions enable row level security;

-- Members read their own data through the functions above. Only admins see members, balances and gift cards,
-- and only admins write deals and plans. Other team members just mark visits as done.
create policy "members admin read" on salon.site_members for select using (site_is_admin());
create policy "ledger admin read" on salon.site_ledger for select using (site_is_admin());
create policy "gift admin read" on salon.site_gift_cards for select using (site_is_admin());
create policy "subs admin read" on salon.site_subscriptions for select using (site_is_admin());
create policy "circles admin read" on salon.site_circles for select using (site_is_admin());
create policy "deals read" on salon.site_deals for select using (active or site_is_admin());
create policy "deals admin" on salon.site_deals for all using (site_is_admin()) with check (site_is_admin());
create policy "plans read" on salon.site_plans for select using (active or site_is_admin());
create policy "plans admin" on salon.site_plans for all using (site_is_admin()) with check (site_is_admin());

revoke all on salon.site_members, salon.site_circles, salon.site_ledger, salon.site_gift_cards, salon.site_subscriptions, salon.site_deals, salon.site_plans from anon, authenticated;
grant select on salon.site_members, salon.site_circles, salon.site_ledger, salon.site_gift_cards, salon.site_subscriptions to authenticated;
grant select on salon.site_deals, salon.site_plans to anon;
grant select, insert, update, delete on salon.site_deals, salon.site_plans to authenticated;
grant all on salon.site_members, salon.site_circles, salon.site_ledger, salon.site_gift_cards, salon.site_subscriptions, salon.site_deals, salon.site_plans to service_role;

revoke all on function salon.site_scope(uuid), salon.site_balance(uuid, text), salon.site_reward_check(uuid), salon.site_code(int),
  salon.site_deal_for(uuid, timestamptz, text[], uuid), salon.site_club_join(text, text, int, int, boolean, text), salon.site_club_me(),
  salon.site_club_bookings(), salon.site_circle_create(text), salon.site_circle_join(text), salon.site_circle_leave(), salon.site_gift_redeem(text),
  salon.site_club_leave(), salon.site_staff_members(text), salon.site_staff_ledger(uuid, text, numeric, text, uuid, text), salon.site_staff_gift(numeric, text, text),
  salon.site_pay_apply(text, text, text, uuid, text, jsonb), salon.site_pay_context(text, uuid, text) from public, anon, authenticated;
grant execute on function salon.site_club_join(text, text, int, int, boolean, text), salon.site_club_me(), salon.site_club_bookings(),
  salon.site_circle_create(text), salon.site_circle_join(text), salon.site_circle_leave(), salon.site_gift_redeem(text), salon.site_club_leave(),
  salon.site_staff_members(text), salon.site_staff_ledger(uuid, text, numeric, text, uuid, text), salon.site_staff_gift(numeric, text, text) to authenticated;
grant execute on function salon.site_pay_apply(text, text, text, uuid, text, jsonb), salon.site_pay_context(text, uuid, text) to anon, authenticated, service_role;
grant execute on function salon.site_club_cfg(), salon.site_is_staff() to anon, authenticated, service_role;

-- ---------- Starting content (the owner edits all of it under Admin) ----------
insert into salon.site_plans (id, kind, name, name_en, price, credit, sort) values
  ('topup-60', 'topup', 'Κάρτα €60', 'Card €60', 60, 65, 1),
  ('topup-120', 'topup', 'Κάρτα €120', 'Card €120', 120, 135, 2),
  ('topup-200', 'topup', 'Κάρτα Παρέας €200', 'Group card €200', 200, 230, 3),
  ('gift-20', 'gift', 'Δωροκάρτα €20', 'Gift card €20', 20, 20, 4),
  ('gift-30', 'gift', 'Δωροκάρτα €30', 'Gift card €30', 30, 30, 5),
  ('gift-50', 'gift', 'Δωροκάρτα €50', 'Gift card €50', 50, 50, 6),
  ('sub-month', 'subscription', 'Μηνιαίο πλάνο', 'Monthly plan', 20, 24, 7)
on conflict (id) do nothing;

insert into salon.site_deals (id, title, title_en, body, body_en, percent, days, to_time, members_only, group_min, sort) values
  ('00000000-0000-4000-8000-000000000001', 'Ήσυχες ώρες', 'Quiet hours', 'Τρίτη έως Πέμπτη πριν τις 14:00, για τα μέλη.', 'Tuesday to Thursday before 14:00, for members.', 10, '{2,3,4}', '14:00', true, 1, 1),
  ('00000000-0000-4000-8000-000000000002', 'Ελάτε παρέα', 'Come together', 'Δύο ή περισσότερα άτομα από την ίδια Παρέα την ίδια μέρα, Τρίτη έως Πέμπτη.', 'Two or more people from the same group on the same day, Tuesday to Thursday.', 10, '{2,3,4}', null, true, 2, 2)
on conflict (id) do nothing;
