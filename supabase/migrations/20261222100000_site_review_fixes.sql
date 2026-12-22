-- Fixes from the Dec 22 review: bookings, team access, permissions, email retries, retention.
set search_path = salon, public, extensions;

-- ---------- 1. What a booking may contain ----------
-- The phone goes into a tel: link in the salon's email, so only phone characters are kept.
create or replace function salon.site_bookings_clean() returns trigger
language plpgsql set search_path = salon, public, extensions as $$
begin
  new.customer_phone := left(regexp_replace(coalesce(new.customer_phone, ''), '[^0-9+() -]', '', 'g'), 30);
  new.customer_name := left(regexp_replace(new.customer_name, '[[:cntrl:]]+', ' ', 'g'), 120);
  new.customer_email := left(new.customer_email, 200);
  new.notes := left(new.notes, 2000);
  return new;
end $$;
-- BEFORE triggers run in name order: this one comes before site_bookings_flags and site_bookings_guard.
create or replace trigger site_bookings_clean before insert or update of customer_name, customer_phone, customer_email, notes
  on salon.site_bookings for each row execute function salon.site_bookings_clean();

-- Same as before, plus: a request repeated within a minute returns the same booking, every service
-- must exist, and closing time is compared with the full
-- date and time (a visit running past midnight used to count as "before closing").
create or replace function salon.site_book(
  p_service_ids text[], p_staff_id text, p_starts_at timestamptz,
  p_name text, p_phone text, p_email text, p_notes text
) returns table (id uuid, staff_id text, staff_name text, starts_at timestamptz, ends_at timestamptz, token text)
language plpgsql security definer set search_path = salon, public, extensions as $$
#variable_conflict use_column
declare
  v_dur int; v_price numeric; v_names text; v_found int; v_end timestamptz; v_staff site_staff; v_dow int; v_local timestamp; v_local_end timestamp;
  v_day jsonb; v_salon jsonb; v_row site_bookings; v_open_found boolean := false;
begin
  if p_starts_at < now() then raise exception 'past'; end if;
  if coalesce(trim(p_name), '') = '' or coalesce(trim(p_phone), '') = '' then raise exception 'missing_details'; end if;
  select sum(duration), sum(price), string_agg(name, ' + ' order by sort), count(*) into v_dur, v_price, v_names, v_found
    from site_services where id = any(p_service_ids) and active;
  if v_dur is null or v_found <> (select count(distinct x) from unnest(p_service_ids) x) then raise exception 'no_services'; end if;
  v_end := p_starts_at + make_interval(mins => v_dur);
  v_local := p_starts_at at time zone 'Europe/Athens';
  v_local_end := v_local + make_interval(mins => v_dur);
  v_dow := extract(dow from v_local);

  -- On a weak connection the phone can send the same request twice: answer with the booking just made.
  if not site_is_staff() then
    perform pg_advisory_xact_lock(hashtext('salon-book-' || trim(p_phone)));
    select b.* into v_row from site_bookings b
      where b.created_at > now() - interval '1 minute' and b.status = 'confirmed' and b.kind = 'booking'
        and b.starts_at = p_starts_at and b.service_ids = p_service_ids and (p_staff_id is null or b.staff_id = p_staff_id)
        and b.customer_name = trim(p_name) and b.customer_phone = trim(p_phone)
        and b.customer_email is not distinct from nullif(trim(p_email), '') and b.notes is not distinct from nullif(trim(p_notes), '')
      limit 1;
    if v_row.id is not null then
      return query select v_row.id, v_row.staff_id, s.name, v_row.starts_at, v_row.ends_at, v_row.manage_token from site_staff s where s.id = v_row.staff_id;
      return;
    end if;
  end if;

  select data -> 'hours' -> v_dow into v_salon from site_settings where id = 1;

  for v_staff in
    select * from site_staff s
    where s.active and s.listed and (p_staff_id is null or s.id = p_staff_id)
      and (cardinality(s.service_ids) = 0 or s.service_ids @> p_service_ids)
    order by (select count(*) from site_bookings b where b.staff_id = s.id and b.status = 'confirmed' and b.starts_at::date = p_starts_at::date), s.sort
  loop
    v_day := v_staff.hours -> v_dow;
    continue when v_day is null or jsonb_typeof(v_day) = 'null';
    continue when v_local::time < (v_day ->> 'open')::time or v_local_end > v_local::date + (v_day ->> 'close')::time;
    continue when v_salon is not null and jsonb_typeof(v_salon) = 'object' and (v_local::time < (v_salon ->> 'open')::time or v_local_end > v_local::date + (v_salon ->> 'close')::time);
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

-- Same as before, plus: only a visit that has not started can be moved.
create or replace function salon.site_reschedule(p_id uuid, p_token text, p_staff_id text, p_starts_at timestamptz)
returns table (id uuid, staff_id text, staff_name text, starts_at timestamptz, ends_at timestamptz, token text)
language plpgsql security definer set search_path = salon, public, extensions as $$
#variable_conflict use_column
declare v_old site_bookings;
begin
  select * into v_old from site_bookings b where b.id = p_id and b.manage_token = p_token and b.status = 'confirmed' and b.starts_at > now() for update;
  if v_old.id is null then raise exception 'not_found'; end if;
  if exists (select 1 from unnest(v_old.service_ids) s(sid) where not exists (select 1 from site_services x where x.id = s.sid and x.active)) then
    raise exception 'not_found';
  end if;
  perform set_config('salon.rescheduling', '1', true);
  perform set_config('salon.member', coalesce(v_old.member_id::text, ''), true);
  update site_bookings b set status = 'cancelled' where b.id = v_old.id;
  return query select * from site_book(v_old.service_ids, p_staff_id, p_starts_at, v_old.customer_name, v_old.customer_phone, v_old.customer_email, v_old.notes);
end $$;

-- ---------- 2. Team access ----------
-- An empty email must never match a login that has no email.
alter table salon.site_staff add constraint site_staff_email_filled check (email is null or (email <> '' and email = btrim(email)));

create or replace function salon.site_me() returns salon.site_staff
language sql stable security definer set search_path = salon, public, extensions as $$
  select * from site_staff where lower(email) = lower(nullif(auth.jwt() ->> 'email', '')) and active limit 1
$$;
create or replace function salon.site_is_admin() returns boolean
language sql stable security definer set search_path = salon, public, extensions as $$
  select coalesce((select is_admin from site_staff where lower(email) = lower(nullif(auth.jwt() ->> 'email', '')) and active limit 1), false)
$$;
create or replace function salon.site_is_staff() returns boolean
language sql stable security definer set search_path = salon, public, extensions as $$
  select exists (select 1 from site_staff where lower(email) = lower(nullif(auth.jwt() ->> 'email', '')) and active)
$$;

-- Working hours: seven days, each a day off or a start and a later end. A blank time used to
-- make every "anyone" booking on that weekday fail.
create or replace function salon.site_hours_ok(h jsonb) returns boolean
language sql immutable as $$
  select case when jsonb_typeof(h) <> 'array' then false else jsonb_array_length(h) = 7 and not exists (
    select 1 from jsonb_array_elements(h) d
    where jsonb_typeof(d) <> 'null' and not coalesce(
      d ->> 'open' ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$' and d ->> 'close' ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$' and d ->> 'open' < d ->> 'close', false)
  ) end
$$;
alter table salon.site_staff add constraint site_staff_hours_valid check (hours is null or salon.site_hours_ok(hours));

-- As before, plus: the last admin who can sign in cannot be removed by a tap in the app.
create or replace function salon.site_staff_guard() returns trigger language plpgsql set search_path = salon, public, extensions as $$
begin
  if current_user in ('anon', 'authenticated') and not site_is_admin() then
    new.id := old.id; new.is_admin := old.is_admin; new.email := old.email; new.active := old.active; new.listed := old.listed; new.slug := old.slug; new.sort := old.sort;
  end if;
  if current_user in ('anon', 'authenticated') and old.is_admin and old.active and old.email is not null
     and not (new.is_admin and new.active and new.email is not null)
     and not exists (select 1 from site_staff s where s.id <> old.id and s.is_admin and s.active and s.email is not null) then
    raise exception 'last_admin';
  end if;
  return new;
end $$;

-- ---------- 3. Permissions ----------
-- The app only ever changes a booking's status and its check marks. Everything else goes through functions.
revoke insert, update, delete on salon.site_bookings from authenticated;
grant update (status, flags) on salon.site_bookings to authenticated;
revoke insert, update, delete on salon.site_staff_public from authenticated;

-- The club lockdown from 20261204_site_club.sql never ran on the live database.
revoke all on function salon.site_scope(uuid), salon.site_balance(uuid, text), salon.site_reward_check(uuid), salon.site_code(int),
  salon.site_deal_for(uuid, timestamptz, text[], uuid), salon.site_club_join(text, text, int, int, boolean, text), salon.site_club_me(),
  salon.site_club_bookings(), salon.site_circle_create(text), salon.site_circle_join(text), salon.site_circle_leave(), salon.site_gift_redeem(text),
  salon.site_club_leave(), salon.site_staff_members(text), salon.site_staff_ledger(uuid, text, numeric, text, uuid, text), salon.site_staff_gift(numeric, text, text),
  salon.site_gift_sell(numeric, text, text, text, text, text) from public, anon, authenticated;
grant execute on function salon.site_club_join(text, text, int, int, boolean, text), salon.site_club_me(), salon.site_club_bookings(),
  salon.site_circle_create(text), salon.site_circle_join(text), salon.site_circle_leave(), salon.site_gift_redeem(text), salon.site_club_leave(),
  salon.site_staff_members(text), salon.site_staff_ledger(uuid, text, numeric, text, uuid, text), salon.site_staff_gift(numeric, text, text),
  salon.site_gift_sell(numeric, text, text, text, text, text) to authenticated;

-- ---------- 4. Emails the provider turned away for a moment are tried again (3 more times) ----------
alter table salon.site_mail add column if not exists attempts int not null default 0;
create or replace function salon_private.site_mail_flush() returns int
language plpgsql security definer set search_path = salon, public, extensions as $$
declare v_key text; m record; n int := 0; v_from text := salon_private.site_mail_cfg() ->> 'from';
begin
  -- Results of earlier sends.
  update site_mail x set status = r.status_code, error = case when r.status_code between 200 and 299 then null else left(coalesce(r.error_msg, r.content::text), 300) end
    from net._http_response r where r.id = x.request_id and x.status is null;
  -- Too many at once (429) or a fault at the provider (5xx): not sent, so queue it again, later each time.
  update site_mail x set sent_at = null, request_id = null, status = null, send_after = now() + make_interval(mins => 5 * x.attempts)
    where x.sent_at > now() - interval '1 day' and x.attempts between 1 and 3 and (x.status = 429 or x.status between 500 and 599);
  -- Reminders for visits that were cancelled, moved or have passed are not sent.
  update site_mail x set sent_at = now(), error = 'skipped'
    where x.sent_at is null and x.kind in ('r24', 'r2', 'confirm', 'moved')
      and (not exists (select 1 from site_bookings b where b.id = x.booking_id and b.status = 'confirmed' and b.starts_at > now()));
  select decrypted_secret into v_key from vault.decrypted_secrets where name = 'resend_api_key';
  if v_key is null then return 0; end if;
  for m in select * from site_mail where sent_at is null and send_after <= now() order by id limit 40 for update skip locked loop
    update site_mail set sent_at = now(), attempts = attempts + 1, request_id = net.http_post(
      url := 'https://api.resend.com/emails',
      headers := jsonb_build_object('Authorization', 'Bearer ' || v_key, 'Content-Type', 'application/json'),
      body := jsonb_build_object('from', v_from, 'to', jsonb_build_array(m.to_email), 'subject', m.subject, 'html', m.html)
    ) where id = m.id;
    n := n + 1;
  end loop;
  return n;
end $$;

-- ---------- 5. After 3 years a visit keeps nothing that leads back to the client ----------
create or replace function salon_private.site_retention() returns void
language plpgsql security definer set search_path = salon, public as $$
begin
  delete from salon.site_hits where at < now() - interval '13 months';
  delete from salon.site_mail where sent_at is not null and sent_at < now() - interval '90 days';
  delete from salon.site_wa_log where created_at < now() - interval '90 days';
  update salon.site_bookings set customer_name = '-', customer_phone = '', customer_email = null, notes = null, member_id = null
    where ends_at < now() - interval '3 years' and (customer_name <> '-' or member_id is not null);
  update salon.site_orders set customer_name = '-', customer_phone = '', customer_email = null, notes = null
    where created_at < now() - interval '3 years' and customer_name <> '-';
end $$;
revoke all on function salon_private.site_retention() from public, anon, authenticated;
