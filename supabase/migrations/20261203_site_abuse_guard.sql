-- Basic protection against fake or spam bookings (no SMS needed):
-- a real-looking phone number, and limits per phone.
create or replace function salon.site_phone_ok(p_phone text) returns boolean
language plpgsql immutable set search_path = salon, public, extensions as $$
declare d text := regexp_replace(coalesce(p_phone, ''), '[^0-9+]', '', 'g'); n text;
begin
  if d like '+%' then d := substr(d, 2); elsif d like '00%' then d := substr(d, 3); elsif length(d) = 10 then d := '30' || d; end if;
  if d !~ '^[0-9]{10,15}$' then return false; end if;
  if d like '30%' then
    n := substr(d, 3);
    if n !~ '^(69[0-9]{8}|2[0-9]{9})$' then return false; end if;      -- Greek mobile or landline
  else
    n := right(d, 8);
  end if;
  if right(n, 8) ~ '^([0-9])\1{7}$' then return false; end if;          -- 69 0000 0000 and friends
  if right(n, 8) in ('12345678', '23456789', '87654321', '98765432') then return false; end if;
  return true;
end $$;

create or replace function salon.site_bookings_guard() returns trigger
language plpgsql security definer set search_path = salon, public, extensions as $$
declare key text := right(regexp_replace(new.customer_phone, '[^0-9]', '', 'g'), 10);
begin
  -- Only website requests (with an API token) are checked; staff and admins are not limited.
  if coalesce(current_setting('request.jwt.claims', true), '') = '' or site_is_admin() then return new; end if;
  if not site_phone_ok(new.customer_phone) then raise exception 'bad_phone'; end if;
  if (select count(*) from site_bookings b where b.status = 'confirmed' and b.starts_at > now()
        and right(regexp_replace(b.customer_phone, '[^0-9]', '', 'g'), 10) = key) >= 3 then raise exception 'too_many'; end if;
  if (select count(*) from site_bookings b where b.created_at > now() - interval '1 day'
        and right(regexp_replace(b.customer_phone, '[^0-9]', '', 'g'), 10) = key) >= 6 then raise exception 'too_many'; end if;
  return new;
end $$;
create or replace trigger site_bookings_guard before insert on salon.site_bookings for each row execute function salon.site_bookings_guard();

create or replace function salon.site_orders_guard() returns trigger
language plpgsql security definer set search_path = salon, public, extensions as $$
declare key text := right(regexp_replace(new.customer_phone, '[^0-9]', '', 'g'), 10);
begin
  -- Only website requests (with an API token) are checked; staff and admins are not limited.
  if coalesce(current_setting('request.jwt.claims', true), '') = '' or site_is_admin() then return new; end if;
  if not site_phone_ok(new.customer_phone) then raise exception 'bad_phone'; end if;
  if (select count(*) from site_orders o where o.status in ('new', 'ready')
        and right(regexp_replace(o.customer_phone, '[^0-9]', '', 'g'), 10) = key) >= 3 then raise exception 'too_many'; end if;
  return new;
end $$;
create or replace trigger site_orders_guard before insert on salon.site_orders for each row execute function salon.site_orders_guard();
