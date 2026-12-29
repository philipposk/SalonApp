-- Owner, Dec 28: lower the public booking limits again (the afternoon hotfix made them very
-- loose). Signed-in team and admin devices are not limited at all: the first line of the
-- guard returns early for them, and that stays as it is.
-- Public limits, old -> new:
--   upcoming bookings per phone      10 -> 6
--   bookings per phone per day       12 -> 6
--   per connection (IP) per hour     50 -> 8
--   per connection (IP) per day     150 -> 20
--   all public bookings per hour    100 -> 40
-- Opening day (Dec 28) peaks for comparison: 3 per phone per day, 3 per connection per hour,
-- 7 per connection per day, 11 public bookings in one hour.
do $$ begin
  if (select md5(prosrc) from pg_proc where oid = 'salon.site_bookings_guard()'::regprocedure)
     is distinct from 'f1e813f9edd96e4534ce4328a8c7d6f1' then
    raise exception 'site_bookings_guard changed since this migration was written';
  end if;
end $$;

create or replace function salon.site_bookings_guard()
 returns trigger
 language plpgsql
 security definer
 set search_path to 'salon', 'public', 'extensions'
as $function$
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
  if v_upcoming >= 6 then raise exception 'too_many'; end if;
  if v_moving or v_coded then return new; end if;

  -- Unverified requests are rate limited without demanding an email.
  select count(*) into v_today from site_bookings b where b.created_at > now() - interval '1 day'
    and right(regexp_replace(b.customer_phone, '[^0-9]', '', 'g'), 10) = key;
  if v_today >= 6 then raise exception 'too_many'; end if;
  perform pg_advisory_xact_lock(hashtext('salon-book-conn'));
  v_conn := salon_private.site_conn();
  if (select count(*) from salon_private.site_book_conn c where c.conn = v_conn and c.at > now() - interval '1 hour') >= 8
     or (select count(*) from salon_private.site_book_conn c where c.conn = v_conn and c.at > now() - interval '1 day') >= 20
     or (select count(*) from salon_private.site_book_conn c where c.at > now() - interval '1 hour') >= 40 then
    raise exception 'booking_rate_limited';
  end if;
  insert into salon_private.site_book_conn (conn) values (v_conn);
  return new;
end $function$;
