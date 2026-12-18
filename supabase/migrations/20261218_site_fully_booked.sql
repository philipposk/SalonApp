-- Admin > Online booking: how far ahead clients can book (site_settings.data.booking_window_days)
-- and a "fully booked" switch (data.fully_booked) with days the admin opens one by one
-- (data.open_days, YYYY-MM-DD in Athens time). The website shows the same rules
-- (site/src/lib/bookingWindow.ts); this makes the database refuse online bookings that
-- break them. Team members and admins (desk, staff portal) are never limited.

create or replace function salon_private.site_online_day_ok(p_starts timestamptz)
returns text language plpgsql stable security definer set search_path = salon, public, extensions as $$
declare
  v jsonb; v_day date := (p_starts at time zone 'Europe/Athens')::date;
  v_today date := (now() at time zone 'Europe/Athens')::date; v_window int := 60;
begin
  select data into v from site_settings where id = 1;
  if v is null then return null; end if;
  if jsonb_typeof(v -> 'booking_window_days') = 'number' then
    v_window := least(365, greatest(1, round((v ->> 'booking_window_days')::numeric)::int));
  end if;
  if v_day >= v_today + v_window then return 'too_far'; end if;
  if v -> 'fully_booked' = 'true'::jsonb
     and not (jsonb_typeof(v -> 'open_days') = 'array' and (v -> 'open_days') ? to_char(v_day, 'YYYY-MM-DD')) then
    return 'fully_booked';
  end if;
  return null;
end $$;
revoke all on function salon_private.site_online_day_ok(timestamptz) from public, anon, authenticated;

create or replace function salon.site_bookings_guard() returns trigger
language plpgsql security definer set search_path = salon, public, extensions as $$
declare key text := right(regexp_replace(new.customer_phone, '[^0-9]', '', 'g'), 10); v_why text;
begin
  if coalesce(current_setting('request.jwt.claims', true), '') = '' or site_is_admin() or (site_me()).id is not null then return new; end if;
  if coalesce(new.kind, 'booking') = 'booking' then
    v_why := salon_private.site_online_day_ok(new.starts_at);
    if v_why is not null then raise exception '%', v_why; end if;
  end if;
  if not site_phone_ok(new.customer_phone) then raise exception 'bad_phone'; end if;
  if site_verify_on() and coalesce(current_setting('salon.rescheduling', true), '') <> '1'
     and (coalesce(new.customer_email, '') = '' or lower(coalesce(auth.jwt() ->> 'email', '')) <> lower(new.customer_email)) then
    raise exception 'need_code';
  end if;
  perform pg_advisory_xact_lock(hashtext('salon-phone-' || key));
  if (select count(*) from site_bookings b where b.status = 'confirmed' and b.starts_at > now()
        and right(regexp_replace(b.customer_phone, '[^0-9]', '', 'g'), 10) = key) >= 3 then raise exception 'too_many'; end if;
  if (select count(*) from site_bookings b where b.created_at > now() - interval '1 day'
        and right(regexp_replace(b.customer_phone, '[^0-9]', '', 'g'), 10) = key) >= 6 then raise exception 'too_many'; end if;
  return new;
end $$;
