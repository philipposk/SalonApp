-- Who can sign in and what they see (Admin > Team > Access). Levels:
--   full      is_admin
--   no_money  is_admin, not sees_money   everything except amounts, orders, club and statistics
--   team      desk                       the calendar and all bookings, nothing else (the salon's shared login)
--   own       a technician's own page and bookings
-- Everything asks site_is_admin(), so a new screen or table is closed to the last two unless it is opened here.
alter table salon.site_staff add column if not exists desk boolean not null default false;
alter table salon.site_staff add column if not exists access boolean not null default true; -- false = can't sign in; page, bookings and history stay
alter table salon.site_staff add constraint site_staff_desk_not_admin check (not (desk and is_admin));

create or replace function salon.site_me() returns salon.site_staff
language sql stable security definer set search_path to 'salon', 'public', 'extensions' as $$
  select * from site_staff where lower(email) = lower(nullif(auth.jwt() ->> 'email', '')) and active and access limit 1
$$;
create or replace function salon.site_is_admin() returns boolean
language sql stable security definer set search_path to 'salon', 'public', 'extensions' as $$ select coalesce((site_me()).is_admin, false) $$;
create or replace function salon.site_is_staff() returns boolean
language sql stable security definer set search_path to 'salon', 'public', 'extensions' as $$ select (site_me()).id is not null $$;
create or replace function salon.site_sees_money() returns boolean
language sql stable security definer set search_path to 'salon', 'public', 'extensions' as $$ select coalesce(m.is_admin and m.sees_money, false) from site_me() m $$;
create or replace function salon.site_is_desk() returns boolean
language sql stable security definer set search_path to 'salon', 'public', 'extensions' as $$ select coalesce(m.is_admin or m.desk, false) from site_me() m $$;
create or replace function salon.site_can_sign_in(p_email text) returns boolean
language sql stable security definer set search_path to 'salon', 'public' as $$
  select exists (select 1 from site_staff where active and access and lower(email) = lower(trim(p_email)))
$$;
revoke all on function salon.site_sees_money(), salon.site_is_desk() from public;
grant execute on function salon.site_sees_money(), salon.site_is_desk() to anon, authenticated, service_role;

-- What one booking costs: people who see money; the technician whose booking it is; the front desk on the day, to charge the client.
create or replace function salon_private.site_price_ok(p_staff text, p_at timestamptz) returns boolean
language sql stable security definer set search_path = pg_catalog as $$
  select coalesce((m.is_admin and m.sees_money) or (not m.is_admin and m.id = p_staff)
    or (m.desk and (p_at at time zone 'Europe/Athens')::date = (now() at time zone 'Europe/Athens')::date), false) from salon.site_me() m
$$;
create or replace function salon.site_booking_prices(p_ids uuid[]) returns table (id uuid, price numeric, discount numeric)
language sql stable security definer set search_path = pg_catalog as $$
  select b.id, b.price, b.discount from salon.site_bookings b where b.id = any (p_ids) and salon_private.site_price_ok(b.staff_id, b.starts_at)
$$;
revoke all on function salon.site_booking_prices(uuid[]), salon_private.site_price_ok(text, timestamptz) from public, anon, authenticated;
grant execute on function salon.site_booking_prices(uuid[]) to authenticated;

-- One word changes inside functions that otherwise stay as they are. Stops if a function is not what we expect.
do $do$
declare r record; v_old text; v_new text;
begin
  for r in select * from (values
    -- the front desk works with every booking
    ('salon.site_block_time(text,timestamptz,timestamptz,text)', 'site_is_admin()', 'site_is_desk()'),
    ('salon.site_cancel_found_booking(uuid,timestamptz,text,text,text)', 'site_is_admin()', 'site_is_desk()'),
    ('salon.site_find_client_bookings(text)', 'site_is_admin()', 'site_is_desk()'),
    ('salon_private.site_client_search_audit(text)', 'site_is_admin()', 'site_is_desk()'),
    ('salon.site_admin_book(text[],text,timestamptz,text,text,text,text)', 'site_is_admin()', 'site_is_desk()'),
    ('salon.site_admin_booking_edit_load(uuid)', 'site_is_admin()', 'site_is_desk()'),
    ('salon.site_admin_booking_edit_load(uuid)', '''price'',b.price,''discount'',b.discount', '''price'',case when salon_private.site_price_ok(b.staff_id,b.starts_at) then b.price end,''discount'',case when salon_private.site_price_ok(b.staff_id,b.starts_at) then b.discount end'),
    ('salon.site_admin_edit_booking(uuid,text,text,date,time,text[],text,text,text,text,boolean,numeric,numeric)', 'site_is_admin()', 'site_is_desk()'),
    ('salon.site_admin_edit_booking(uuid,text,text,date,time,text[],text,text,text,text,boolean,numeric,numeric)', 'final_price is distinct from p_expected_price or', '(salon.site_sees_money() and final_price is distinct from p_expected_price) or'),
    ('salon.site_booking_followups(uuid[])', 'site_is_admin()', 'site_is_desk()'),
    ('salon.site_save_booking_followup(uuid,text[],text,boolean,text)', 'site_is_admin()', 'site_is_desk()'),
    ('salon.site_admin_waitlist_create(uuid,timestamptz,text[],text,text,text,text)', 'site_is_admin()', 'site_is_desk()'),
    ('salon.site_admin_waitlist_list(text,text,integer,integer)', 'site_is_admin()', 'site_is_desk()'),
    ('salon.site_admin_waitlist_status(uuid,integer,text)', 'site_is_admin()', 'site_is_desk()'),
    ('salon.site_admin_waitlist_book(uuid,integer,text,timestamptz)', 'site_is_admin()', 'site_is_desk()'),
    -- amounts
    ('salon.site_staff_members(text)', 'site_is_admin()', 'site_sees_money()'),
    ('salon.site_staff_ledger(uuid,text,numeric,text,uuid,text)', 'site_is_admin()', 'site_sees_money()'),
    ('salon.site_staff_gift(numeric,text,text)', 'site_is_admin()', 'site_sees_money()'),
    ('salon.site_gift_sell(numeric,text,text,text,text,text)', 'site_is_admin()', 'site_sees_money()'),
    ('salon.site_report_week()', 'site_is_admin()', 'site_sees_money()'),
    ('salon.site_reports_list(text,timestamptz,uuid)', 'site_is_admin()', 'site_sees_money()'),
    ('salon.site_report_send_now(text,text)', 'site_is_admin()', 'site_sees_money()'),
    ('salon.site_report_phones()', 'site_is_admin()', 'site_sees_money()'),
    ('salon.site_report_phone_set(text,jsonb)', 'site_is_admin()', 'site_sees_money()'),
    ('salon.site_widget_data(text)', 'd.names, d.money)', 'd.names, d.money and coalesce((select s.sees_money from salon.site_staff s where s.id = d.staff_id), false))'),
    ('salon.site_widget_data(text)', 's.active and s.is_admin', 's.active and s.access and s.is_admin'),
    -- only a full admin decides whose phone is whose
    ('salon.site_wa_admin_remove(text)', 'site_is_admin()', 'site_sees_money()'),
    -- switched off
    ('salon_private.site_wa_staff(text)', 's.active and s.is_admin', 's.active and s.access and s.is_admin'),
    ('salon_private.site_push_may(salon.site_staff)', 's.active and s.is_admin', 's.active and s.access and s.is_admin'),
    ('salon.site_admin_code_start(text)', 'where active and', 'where active and access and'),
    -- the salon's booking emails carry the amount
    ('salon_private.site_mail_queue(salon.site_bookings,text)', 'where active and is_admin and', 'where active and access and is_admin and sees_money and')
  ) x(fn, a, b) loop
    v_old := pg_get_functiondef(r.fn::regprocedure); v_new := replace(v_old, r.a, r.b);
    if v_new = v_old then raise exception 'not found in %: %', r.fn, r.a; end if;
    execute v_new;
  end loop;
end $do$;

drop policy "bookings staff read" on salon.site_bookings;
create policy "bookings staff read" on salon.site_bookings for select using ((select salon.site_is_desk()) or staff_id = (select (salon.site_me()).id));
drop policy "bookings staff update" on salon.site_bookings;
create policy "bookings staff update" on salon.site_bookings for update using ((select salon.site_is_desk()) or staff_id = (select (salon.site_me()).id));
do $do$
declare r record;
begin
  for r in select * from (values ('orders admin read', 'site_orders'), ('ledger admin read', 'site_ledger'), ('gift admin read', 'site_gift_cards'), ('subs admin read', 'site_subscriptions'), ('mail admin read', 'site_mail')) x(p, t) loop
    execute format('alter policy %I on salon.%I using (salon.site_sees_money())', r.p, r.t);
  end loop;
end $do$;
alter policy "orders admin update" on salon.site_orders using (salon.site_sees_money());
alter policy "staff self read" on salon.site_staff using (id = (salon.site_me()).id or salon.site_is_admin());
alter policy "staff self update" on salon.site_staff using (id = (salon.site_me()).id or salon.site_is_admin()) with check (id = (salon.site_me()).id or salon.site_is_admin());
alter policy "staff admin insert" on salon.site_staff with check (salon.site_sees_money() or (salon.site_is_admin() and not is_admin and not desk and email is null));

create or replace function salon.site_staff_guard() returns trigger language plpgsql set search_path to 'salon', 'public', 'extensions' as $$
begin
  if current_user in ('anon', 'authenticated') then
    if not site_is_admin() then
      new.id := old.id; new.active := old.active; new.listed := old.listed; new.slug := old.slug; new.sort := old.sort;
    end if;
    if not site_sees_money() then -- only a full admin changes who can do what
      new.is_admin := old.is_admin; new.email := old.email; new.login_only := old.login_only; new.sees_money := old.sees_money; new.desk := old.desk; new.access := old.access;
      if old.is_admin or old.desk or old.login_only then new.active := old.active; end if;
    end if;
    if old.is_admin and old.sees_money and old.active and old.access and old.email is not null
       and not (new.is_admin and new.sees_money and new.active and new.access and new.email is not null)
       and not exists (select 1 from site_staff s where s.id <> old.id and s.is_admin and s.sees_money and s.active and s.access and s.email is not null) then
      raise exception 'last_admin';
    end if;
  end if;
  return new;
end $$;

-- ---------- The access screen ----------
create or replace function salon_private.site_level(s salon.site_staff) returns text
language sql immutable set search_path = pg_catalog as $$
  select case when s.is_admin and s.sees_money then 'full' when s.is_admin then 'no_money' when s.desk then 'team' else 'own' end
$$;

create or replace function salon.site_access_list() returns jsonb
language plpgsql stable security definer set search_path = pg_catalog as $$
declare me salon.site_staff := salon.site_me();
begin
  if salon.site_sees_money() is not true then raise exception 'forbidden'; end if;
  return jsonb_build_object(
    'people', (select coalesce(jsonb_agg(jsonb_build_object('id', s.id, 'name', s.name, 'email', coalesce(s.email, ''), 'level', salon_private.site_level(s), 'on', s.access, 'me', s.id = me.id,
        'technician', not s.login_only, 'account', u.id is not null, 'last', u.last_sign_in_at,
        'phones', (select coalesce(jsonb_agg(a.phone order by a.linked_at), '[]'::jsonb) from salon.site_wa_admins a where a.staff_id = s.id))
        order by s.id <> me.id, not s.access, not s.is_admin, s.sort, s.name), '[]'::jsonb)
      from salon.site_staff s left join lateral (select x.id, x.last_sign_in_at from auth.users x where lower(x.email) = lower(s.email) and x.deleted_at is null limit 1) u on true
      where s.active and (s.email is not null or s.is_admin or s.desk)),
    'team', (select coalesce(jsonb_agg(jsonb_build_object('id', s.id, 'name', s.name) order by s.sort, s.name), '[]'::jsonb)
      from salon.site_staff s where s.active and not s.login_only and s.email is null and not s.is_admin and not s.desk));
end $$;

-- p_id null = someone new. Answers with the list, or {"error": why}.
create or replace function salon.site_access_save(p_id text, p_set jsonb) returns jsonb
language plpgsql security definer set search_path = pg_catalog as $$
declare me salon.site_staff; s salon.site_staff; v_level text; v_on boolean; v_name text; v_email text; v_new text;
begin
  perform pg_advisory_xact_lock(hashtext('salon.site_access'));
  me := salon.site_me(); -- read after the lock: two admins can't switch each other off at the same moment
  if salon.site_sees_money() is not true then raise exception 'forbidden'; end if;
  if p_id is not null then
    select * into s from salon.site_staff x where x.id = p_id and x.active for update;
    if s.id is null then return '{"error":"not_found"}'; end if;
  end if;
  v_level := coalesce(p_set ->> 'level', case when p_id is null then null else salon_private.site_level(s) end);
  v_on := coalesce((p_set ->> 'on')::boolean, s.access, true);
  v_name := btrim(regexp_replace(coalesce(p_set ->> 'name', s.name, ''), '[[:space:][:cntrl:]]+', ' ', 'g'));
  v_email := case when p_set ? 'email' then nullif(lower(btrim(p_set ->> 'email')), '') else s.email end;
  if v_level is null or v_level not in ('full', 'no_money', 'team', 'own') then return '{"error":"bad_level"}'; end if;
  if length(v_name) not between 1 and 60 then return '{"error":"bad_name"}'; end if;
  if v_email is not null and (length(v_email) > 200 or v_email !~ '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$') then return '{"error":"bad_email"}'; end if;
  if v_email is null and p_id is null then return '{"error":"bad_email"}'; end if;
  if v_email is not null and exists (select 1 from salon.site_staff x where lower(x.email) = v_email and x.id is distinct from p_id) then return '{"error":"email_taken"}'; end if;
  if v_level = 'own' and (p_id is null or s.login_only) then return '{"error":"own_needs_page"}'; end if;
  -- Nobody changes their own access, so at least one full admin (you) always remains.
  if p_id = me.id and (v_level <> 'full' or not v_on or v_email is distinct from lower(s.email)) then return '{"error":"yourself"}'; end if;
  if p_id is null then
    v_new := 'a-' || substr(replace(gen_random_uuid()::text, '-', ''), 1, 10);
    insert into salon.site_staff (id, slug, name, title, email, listed, login_only, is_admin, sees_money, desk, sort)
      values (v_new, v_new, v_name, 'Admin', v_email, false, true, v_level in ('full', 'no_money'), v_level <> 'no_money', v_level = 'team', 97);
  else
    update salon.site_staff x set name = case when s.login_only then v_name else s.name end, email = v_email, access = v_on,
      is_admin = v_level in ('full', 'no_money'), sees_money = v_level <> 'no_money', desk = v_level = 'team' where x.id = p_id;
    -- The shared salon login has many devices signed in: end them all. Personal accounts lose access at once
    -- anyway, and may be in use on 6x7's other sites.
    if salon_private.site_level(s) = 'team' and not v_on and s.access then delete from auth.sessions z using auth.users u where u.id = z.user_id and lower(u.email) = lower(s.email); end if;
  end if;
  return salon.site_access_list();
end $$;

-- A new password for the salon's shared login. The browser never gets a key that can do this.
create or replace function salon.site_access_password(p_id text, p_password text, p_sign_out boolean) returns jsonb
language plpgsql security definer set search_path = pg_catalog as $$
declare v_user uuid; v_n int := 0;
begin
  if salon.site_sees_money() is not true then raise exception 'forbidden'; end if;
  if p_password is null or length(p_password) < 10 or octet_length(p_password) > 72 or p_password <> btrim(p_password) then return '{"error":"bad_password"}'; end if;
  select u.id into v_user from salon.site_staff s join auth.users u on lower(u.email) = lower(s.email) and u.deleted_at is null where s.id = p_id and s.active and s.desk;
  if v_user is null then return '{"error":"no_account"}'; end if;
  update auth.users set encrypted_password = extensions.crypt(p_password, extensions.gen_salt('bf', 10)), updated_at = now() where id = v_user;
  if p_sign_out then delete from auth.sessions where user_id = v_user; get diagnostics v_n = row_count; end if;
  return jsonb_build_object('ok', true, 'signed_out', v_n);
end $$;

-- Whoever holds the salon's tablet can't change that login's password or email and lock the others out.
create or replace function salon_private.site_desk_login_lock() returns trigger
language plpgsql security definer set search_path = pg_catalog as $$
begin
  if exists (select 1 from salon.site_staff s where s.desk and s.active and lower(s.email) = lower(old.email)) then raise exception 'managed_by_the_salon'; end if;
  return new;
end $$;
drop trigger if exists salon_desk_login_lock on auth.users;
create trigger salon_desk_login_lock before update on auth.users for each row
  when (session_user = 'supabase_auth_admin' and (old.encrypted_password is distinct from new.encrypted_password or old.email is distinct from new.email))
  execute function salon_private.site_desk_login_lock();

-- Give a linked WhatsApp phone to the right person, and make a link code for someone else's phone.
create or replace function salon.site_access_phone(p_phone text, p_staff text) returns jsonb
language plpgsql security definer set search_path = pg_catalog as $$
begin
  if salon.site_sees_money() is not true then raise exception 'forbidden'; end if;
  if not exists (select 1 from salon.site_staff s where s.id = p_staff and s.active and s.access and s.is_admin) then return '{"error":"not_admin"}'; end if;
  update salon.site_wa_admins set staff_id = p_staff where phone = p_phone;
  if not found then return '{"error":"not_found"}'; end if;
  return salon.site_access_list();
end $$;

drop function salon.site_wa_link_code(text);
create function salon.site_wa_link_code(p_phone text, p_staff text default null) returns text
language plpgsql security definer set search_path to 'salon', 'public', 'extensions' as $$
declare v_code text; v_me salon.site_staff := site_me(); v_for text := coalesce(p_staff, v_me.id);
begin
  if v_me.id is null or not coalesce(v_me.is_admin, false) or (v_for <> v_me.id and not site_sees_money()) then raise exception 'not_admin'; end if;
  if not exists (select 1 from site_staff s where s.id = v_for and s.active and s.access and s.is_admin) then raise exception 'not_admin'; end if;
  p_phone := regexp_replace(coalesce(p_phone, ''), '\D', '', 'g');
  if length(p_phone) between 8 and 10 and p_phone like '69%' then p_phone := '30' || p_phone; end if; -- a Greek mobile without +30
  if length(p_phone) < 10 or length(p_phone) > 15 then raise exception 'bad_phone'; end if;
  delete from site_wa_codes where staff_id = v_for or phone = p_phone or expires_at < now();
  v_code := lpad((('x' || encode(extensions.gen_random_bytes(4), 'hex'))::bit(32)::bigint % 1000000)::text, 6, '0');
  insert into site_wa_codes (phone, code_hash, staff_id, expires_at)
    values (p_phone, encode(sha256(convert_to(v_code, 'UTF8')), 'hex'), v_for, now() + interval '10 minutes');
  return v_code;
end $$;

revoke all on function salon.site_access_list(), salon.site_access_save(text, jsonb), salon.site_access_password(text, text, boolean), salon.site_access_phone(text, text), salon.site_wa_link_code(text, text),
  salon_private.site_level(salon.site_staff), salon_private.site_desk_login_lock() from public, anon, authenticated;
grant execute on function salon.site_access_list(), salon.site_access_save(text, jsonb), salon.site_access_password(text, text, boolean), salon.site_access_phone(text, text), salon.site_wa_link_code(text, text) to authenticated;
notify pgrst, 'reload schema';
