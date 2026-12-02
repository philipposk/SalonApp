-- Emily Nail Bar client website: services, team, bookings, settings.
-- Lives in its own "salon" schema so it can share a Supabase project with other apps.
-- After applying, add "salon" to the API's exposed schemas (Project settings > Data API).

create extension if not exists btree_gist with schema extensions;
create schema if not exists salon;
grant usage on schema salon to anon, authenticated, service_role;
set search_path = salon, public, extensions;

create table if not exists salon.site_settings (
  id int primary key default 1 check (id = 1),
  data jsonb not null default '{}'::jsonb,
  updated_at timestamptz default now()
);
insert into salon.site_settings (id, data) values (1, '{}') on conflict do nothing;

create table if not exists salon.site_services (
  id text primary key,
  category text not null default 'Hands',
  name text not null,
  description text not null default '',
  duration int not null check (duration between 5 and 600),
  price numeric(8,2) not null default 0,
  popular boolean not null default false,
  active boolean not null default true,
  sort int not null default 0
);

create table if not exists salon.site_staff (
  id text primary key default substr(md5(random()::text), 1, 10),
  slug text unique not null,
  name text not null,
  title text not null default '',
  bio text not null default '',
  specialties text[] not null default '{}',
  service_ids text[] not null default '{}',
  photo_url text,
  gallery text[] not null default '{}',
  instagram text,
  hours jsonb not null default '[null,{"open":"10:00","close":"20:00"},{"open":"10:00","close":"20:00"},{"open":"10:00","close":"20:00"},{"open":"10:00","close":"20:00"},{"open":"10:00","close":"20:00"},{"open":"10:00","close":"16:00"}]',
  email text unique,
  is_admin boolean not null default false,
  active boolean not null default true,
  listed boolean not null default true,
  sort int not null default 0
);

create table if not exists salon.site_bookings (
  id uuid primary key default gen_random_uuid(),
  staff_id text not null references salon.site_staff(id),
  service_ids text[] not null,
  service_names text not null,
  starts_at timestamptz not null,
  ends_at timestamptz not null,
  customer_name text not null,
  customer_phone text not null,
  customer_email text,
  notes text,
  price numeric(8,2),
  status text not null default 'confirmed' check (status in ('confirmed','cancelled','no_show','done')),
  manage_token text not null default encode(extensions.gen_random_bytes(16), 'hex'),
  created_at timestamptz not null default now(),
  -- the database itself refuses double bookings
  constraint site_no_overlap exclude using gist (staff_id with =, tstzrange(starts_at, ends_at) with &&) where (status = 'confirmed')
);
create index if not exists site_bookings_starts on salon.site_bookings (starts_at);

-- Public view of the team without emails/admin flags
create or replace view salon.site_staff_public with (security_invoker = false) as
  select id, slug, name, title, bio, specialties, service_ids, photo_url, gallery, instagram, hours, sort
  from salon.site_staff where active and listed;

-- Helpers
create or replace function salon.site_me() returns salon.site_staff
language sql stable security definer set search_path = salon, public, extensions as $$
  select * from site_staff where lower(email) = lower(auth.jwt() ->> 'email') and active limit 1
$$;
create or replace function salon.site_is_admin() returns boolean
language sql stable security definer set search_path = salon, public, extensions as $$
  select coalesce((select is_admin from site_staff where lower(email) = lower(auth.jwt() ->> 'email') and active limit 1), false)
$$;

-- RLS
alter table salon.site_settings enable row level security;
alter table salon.site_services enable row level security;
alter table salon.site_staff enable row level security;
alter table salon.site_bookings enable row level security;

drop policy if exists "settings read" on salon.site_settings;
create policy "settings read" on salon.site_settings for select using (true);
drop policy if exists "settings admin" on salon.site_settings;
create policy "settings admin" on salon.site_settings for update using (site_is_admin()) with check (site_is_admin());

drop policy if exists "services read" on salon.site_services;
create policy "services read" on salon.site_services for select using (active or site_is_admin());
drop policy if exists "services admin" on salon.site_services;
create policy "services admin" on salon.site_services for all using (site_is_admin()) with check (site_is_admin());

drop policy if exists "staff self read" on salon.site_staff;
create policy "staff self read" on salon.site_staff for select using (lower(email) = lower(auth.jwt() ->> 'email') or site_is_admin());
drop policy if exists "staff self update" on salon.site_staff;
create policy "staff self update" on salon.site_staff for update
  using (lower(email) = lower(auth.jwt() ->> 'email') or site_is_admin())
  with check (lower(email) = lower(auth.jwt() ->> 'email') or site_is_admin());
drop policy if exists "staff admin insert" on salon.site_staff;
create policy "staff admin insert" on salon.site_staff for insert with check (site_is_admin());

-- Non-admins cannot promote themselves or change their own email
-- (Not security definer: current_user is the API role, so SQL editor / service role edits are unaffected.)
create or replace function salon.site_staff_guard() returns trigger language plpgsql set search_path = salon, public, extensions as $$
begin
  if current_user in ('anon', 'authenticated') and not site_is_admin() then
    new.id := old.id; new.is_admin := old.is_admin; new.email := old.email; new.active := old.active; new.listed := old.listed; new.slug := old.slug; new.sort := old.sort;
  end if;
  return new;
end $$;
drop trigger if exists site_staff_guard on salon.site_staff;
create trigger site_staff_guard before update on salon.site_staff for each row execute function salon.site_staff_guard();

drop policy if exists "bookings staff read" on salon.site_bookings;
create policy "bookings staff read" on salon.site_bookings for select using (staff_id = (site_me()).id or site_is_admin());
drop policy if exists "bookings staff update" on salon.site_bookings;
create policy "bookings staff update" on salon.site_bookings for update using (staff_id = (site_me()).id or site_is_admin());

grant select on salon.site_staff_public to anon, authenticated;
-- Row access is decided by the RLS policies above; these grants only let the API roles reach the tables.
grant select, insert, update, delete on all tables in schema salon to authenticated, service_role;
grant select on salon.site_settings, salon.site_services to anon;

-- Busy blocks only (no customer details) for the booking calendar
create or replace function salon.site_busy(range_start timestamptz, range_end timestamptz)
returns table (staff_id text, starts_at timestamptz, ends_at timestamptz)
language sql stable security definer set search_path = salon, public, extensions as $$
  select staff_id, starts_at, ends_at from site_bookings
  where status = 'confirmed' and starts_at < range_end and ends_at > range_start
$$;

-- Create a booking atomically. p_staff_id null = first free eligible person.
create or replace function salon.site_book(
  p_service_ids text[], p_staff_id text, p_starts_at timestamptz,
  p_name text, p_phone text, p_email text, p_notes text
) returns table (id uuid, staff_id text, staff_name text, starts_at timestamptz, ends_at timestamptz, token text)
language plpgsql security definer set search_path = salon, public, extensions as $$
#variable_conflict use_column
declare
  v_dur int; v_price numeric; v_names text; v_end timestamptz; v_staff site_staff; v_dow int; v_local timestamp;
  v_day jsonb; v_salon jsonb; v_row site_bookings; v_open_found boolean := false;
begin
  if p_starts_at < now() then raise exception 'past'; end if;
  if coalesce(trim(p_name), '') = '' or coalesce(trim(p_phone), '') = '' then raise exception 'missing_details'; end if;
  select sum(duration), sum(price), string_agg(name, ' + ' order by sort) into v_dur, v_price, v_names
    from site_services where id = any(p_service_ids) and active;
  if v_dur is null then raise exception 'no_services'; end if;
  v_end := p_starts_at + make_interval(mins => v_dur);
  v_local := p_starts_at at time zone 'Europe/Athens';
  v_dow := extract(dow from v_local);
  select data -> 'hours' -> v_dow into v_salon from site_settings where id = 1;

  for v_staff in
    select * from site_staff s
    where s.active and s.listed and (p_staff_id is null or s.id = p_staff_id)
      and (cardinality(s.service_ids) = 0 or s.service_ids @> p_service_ids)
    order by (select count(*) from site_bookings b where b.staff_id = s.id and b.status = 'confirmed' and b.starts_at::date = p_starts_at::date), s.sort
  loop
    v_day := v_staff.hours -> v_dow;
    continue when v_day is null or jsonb_typeof(v_day) = 'null';
    continue when v_local::time < (v_day ->> 'open')::time or (v_local + make_interval(mins => v_dur))::time > (v_day ->> 'close')::time;
    continue when v_salon is not null and jsonb_typeof(v_salon) = 'object' and (v_local::time < (v_salon ->> 'open')::time or (v_local + make_interval(mins => v_dur))::time > (v_salon ->> 'close')::time);
    continue when v_salon is not null and jsonb_typeof(v_salon) = 'null';
    v_open_found := true;
    begin
      insert into site_bookings (staff_id, service_ids, service_names, starts_at, ends_at, customer_name, customer_phone, customer_email, notes, price)
      values (v_staff.id, p_service_ids, v_names, p_starts_at, v_end, trim(p_name), trim(p_phone), nullif(trim(p_email), ''), nullif(trim(p_notes), ''), v_price)
      returning * into v_row;
      return query select v_row.id, v_row.staff_id, v_staff.name, v_row.starts_at, v_row.ends_at, v_row.manage_token;
      return;
    exception when exclusion_violation then
      continue;
    end;
  end loop;
  if not v_open_found then raise exception 'outside_hours'; end if;
  raise exception 'slot_taken';
end $$;

create or replace function salon.site_lookup(p_id uuid, p_token text)
returns table (id uuid, starts_at timestamptz, status text, staff_name text, services text)
language sql stable security definer set search_path = salon, public, extensions as $$
  select b.id, b.starts_at, b.status, s.name, b.service_names from site_bookings b join site_staff s on s.id = b.staff_id
  where b.id = p_id and b.manage_token = p_token
$$;

create or replace function salon.site_cancel(p_id uuid, p_token text) returns void
language plpgsql security definer set search_path = salon, public, extensions as $$
begin
  update site_bookings b set status = 'cancelled' where b.id = p_id and b.manage_token = p_token and b.status = 'confirmed' and b.starts_at > now();
  if not found then raise exception 'not_found'; end if;
end $$;

grant execute on function salon.site_busy(timestamptz, timestamptz) to anon, authenticated;
grant execute on function salon.site_book(text[], text, timestamptz, text, text, text, text) to anon, authenticated;
grant execute on function salon.site_lookup(uuid, text) to anon, authenticated;
grant execute on function salon.site_cancel(uuid, text) to anon, authenticated;

-- Photo storage: public read, each signed-in person writes in their own folder
insert into storage.buckets (id, name, public) values ('salon-media', 'salon-media', true) on conflict (id) do nothing;
drop policy if exists "salon media read" on storage.objects;
create policy "salon media read" on storage.objects for select using (bucket_id = 'salon-media');
drop policy if exists "salon media write own" on storage.objects;
create policy "salon media write own" on storage.objects for insert to authenticated
  with check (bucket_id = 'salon-media' and (storage.foldername(name))[1] = auth.uid()::text and salon.site_me() is not null);
drop policy if exists "salon media delete own" on storage.objects;
create policy "salon media delete own" on storage.objects for delete to authenticated
  using (bucket_id = 'salon-media' and (storage.foldername(name))[1] = auth.uid()::text);
