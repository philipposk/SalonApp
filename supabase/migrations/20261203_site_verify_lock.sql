-- Two bookings for the same phone at the same moment could both pass the per-phone limits.
-- Take a short per-phone lock inside the guard so they are checked one after the other.
create or replace function salon.site_bookings_guard() returns trigger
language plpgsql security definer set search_path = salon, public, extensions as $$
declare key text := right(regexp_replace(new.customer_phone, '[^0-9]', '', 'g'), 10);
begin
  if coalesce(current_setting('request.jwt.claims', true), '') = '' or site_is_admin() or (site_me()).id is not null then return new; end if;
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
