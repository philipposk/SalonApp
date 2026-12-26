-- Online bookings: ask for an email code when something looks unusual, instead of blocking.
--   * Signed-in team: no limits (as before).
--   * Everyone else books without extra steps until one of these is reached, then confirms an
--     email code once and carries on:
--       - 3 upcoming bookings on one phone number (was a hard stop, which blocked families)
--       - 6 bookings on one phone number in a day (was a hard stop)
--       - 5 online bookings in a day from one internet connection
--       - 15 unconfirmed online bookings in an hour for the whole salon (a flood)
--   * Even with a code, one phone number or one email holds at most 10 upcoming bookings.
-- A shared connection (salon Wi-Fi, a family, a mobile network) is therefore never locked out.
-- The connection is kept only as a scrambled value that changes daily,
-- for at most 2 days.

create table if not exists salon_private.site_book_conn (
  id bigint generated always as identity primary key,
  at timestamptz not null default now(),
  conn text
);
create index if not exists site_book_conn_at on salon_private.site_book_conn (at);
alter table salon_private.site_book_conn enable row level security;

-- Today's scrambled id of the caller's internet connection, or null when unknown.
create or replace function salon_private.site_conn() returns text
language plpgsql stable security definer set search_path = salon, public, extensions as $$
declare h jsonb := nullif(current_setting('request.headers', true), '')::jsonb; ip text; v_salt text;
begin
  -- cf-connecting-ip is set by the network edge and can't be faked by the caller.
  ip := nullif(trim(coalesce(h ->> 'cf-connecting-ip', split_part(h ->> 'x-forwarded-for', ',', 1))), '');
  if ip is null then return null; end if;
  -- One home gets a whole IPv6 /64, so only that part counts.
  begin
    if family(ip::inet) = 6 then ip := host(network(set_masklen(ip::inet, 64))); end if;
  exception when others then return null;
  end;
  select secret_hash into v_salt from site_tryon_config limit 1;
  if v_salt is null then return null; end if;
  return encode(sha256(convert_to(ip || '|' || v_salt || '|' || (now() at time zone 'Europe/Athens')::date, 'UTF8')), 'hex');
end $$;

create or replace function salon.site_bookings_guard() returns trigger
language plpgsql security definer set search_path = salon, public, extensions as $$
declare
  key text := right(regexp_replace(new.customer_phone, '[^0-9]', '', 'g'), 10);
  v_mail text := lower(nullif(trim(new.customer_email), ''));
  v_why text; v_conn text; v_coded boolean; v_moving boolean; v_upcoming int; v_today int;
begin
  if coalesce(current_setting('request.jwt.claims', true), '') = '' or site_is_admin() or (site_me()).id is not null then return new; end if;
  if coalesce(new.kind, 'booking') = 'booking' then
    v_why := salon_private.site_online_day_ok(new.starts_at);
    if v_why is not null then raise exception '%', v_why; end if;
  end if;
  if not site_phone_ok(new.customer_phone) then raise exception 'bad_phone'; end if;
  v_coded := v_mail is not null and lower(coalesce(auth.jwt() ->> 'email', '')) = v_mail;
  v_moving := coalesce(current_setting('salon.rescheduling', true), '') = '1';
  if site_verify_on() and not v_moving and not v_coded then raise exception 'need_code'; end if;

  perform pg_advisory_xact_lock(hashtext('salon-phone-' || key));
  select count(*) into v_upcoming from site_bookings b where b.status = 'confirmed' and b.starts_at > now()
    and (right(regexp_replace(b.customer_phone, '[^0-9]', '', 'g'), 10) = key or (v_coded and lower(b.customer_email) = v_mail));
  if v_upcoming >= 10 then raise exception 'too_many'; end if;
  if v_moving or v_coded then return new; end if;

  -- No code yet: these only ask for one.
  select count(*) into v_today from site_bookings b where b.created_at > now() - interval '1 day'
    and right(regexp_replace(b.customer_phone, '[^0-9]', '', 'g'), 10) = key;
  if v_upcoming >= 3 or v_today >= 6 then raise exception 'need_code'; end if;
  perform pg_advisory_xact_lock(hashtext('salon-book-conn'));
  v_conn := salon_private.site_conn();
  if (select count(*) from salon_private.site_book_conn c where c.conn = v_conn and c.at > now() - interval '1 day') >= 5
     or (select count(*) from salon_private.site_book_conn c where c.at > now() - interval '1 hour') >= 15 then
    raise exception 'need_code';
  end if;
  insert into salon_private.site_book_conn (conn) values (v_conn);
  return new;
end $$;

-- Nightly clean-up, so the promise on the privacy page holds.
select cron.schedule('salon-book-conn', '25 1 * * *', $$delete from salon_private.site_book_conn where at < now() - interval '1 day'$$);
