-- A quiet human check for online bookings.
-- The booking form now sends the booking through the website (/api/book), which tells the database
-- (a) the visitor's own address, so the limits per connection keep counting per visitor and not per web server,
-- and (b) whether a real browser sent it. With site_settings.data.human_check = true, a public booking that
-- did not pass asks for the emailed code (the step the form already has) instead of going through.
-- Off by default: until it is switched on the verdicts are only counted.
-- Signed-in team, moves of an existing booking, the clients' WhatsApp assistant and bookings confirmed
-- with an emailed code are never asked.

create table if not exists salon_private.site_book_checks (
  at timestamptz not null default now(),
  verdict text not null,
  app boolean not null default false,
  passed boolean not null
);
create index if not exists site_book_checks_at on salon_private.site_book_checks (at);
alter table salon_private.site_book_checks enable row level security;

create or replace function salon.site_human_on() returns boolean
language sql stable security definer set search_path to 'salon', 'public' as $$
  select coalesce((select (data->>'human_check')::boolean from site_settings where id = 1), false)
$$;

-- Only the website's server can call this usefully: it needs the server secret.
create or replace function salon.site_book_web(
  p_secret text, p_ip text, p_human boolean, p_verdict text, p_app boolean,
  p_service_ids text[], p_staff_id text, p_starts_at timestamptz, p_name text, p_phone text, p_email text, p_notes text)
returns table(id uuid, staff_id text, staff_name text, starts_at timestamptz, ends_at timestamptz, token text)
language plpgsql security definer set search_path to 'salon', 'public', 'extensions' as $$
begin
  if not salon_private.site_wa_ok(p_secret) then raise exception 'forbidden'; end if;
  -- Both last for this one booking only.
  perform set_config('salon.web_ip', coalesce(trim(p_ip), ''), true);
  perform set_config('salon.human', case when p_human then '1' else '0' end, true);
  insert into salon_private.site_book_checks (verdict, app, passed)
    values (left(coalesce(p_verdict, ''), 20), coalesce(p_app, false), coalesce(p_human, false));
  return query select b.id, b.staff_id, b.staff_name, b.starts_at, b.ends_at, b.token
    from site_book(p_service_ids, p_staff_id, p_starts_at, p_name, p_phone, p_email, p_notes) b;
end $$;
revoke all on function salon.site_book_web(text, text, boolean, text, boolean, text[], text, timestamptz, text, text, text, text) from public;
grant execute on function salon.site_book_web(text, text, boolean, text, boolean, text[], text, timestamptz, text, text, text, text) to anon, authenticated;
revoke all on function salon.site_human_on() from public;
grant execute on function salon.site_human_on() to anon, authenticated;

create or replace function salon_private.site_conn() returns text
language plpgsql stable security definer set search_path to 'salon', 'public', 'extensions' as $$
declare h jsonb := nullif(current_setting('request.headers', true), '')::jsonb; ip text; v_salt text;
begin
  -- A booking that came through the website carries the visitor's own address (set in site_book_web, behind the server secret).
  -- Otherwise cf-connecting-ip is set by the network edge and can't be faked by the caller.
  ip := nullif(trim(coalesce(nullif(current_setting('salon.web_ip', true), ''), h ->> 'cf-connecting-ip', split_part(h ->> 'x-forwarded-for', ',', 1))), '');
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
language plpgsql security definer set search_path to 'salon', 'public', 'extensions' as $$
declare
  key text := right(regexp_replace(new.customer_phone, '[^0-9]', '', 'g'), 10);
  v_mail text := lower(nullif(trim(new.customer_email), ''));
  v_why text; v_conn text; v_coded boolean; v_moving boolean; v_upcoming int; v_today int;
  v_wa boolean := coalesce(current_setting('salon.wa_client', true), '') = '1'; -- set only inside site_wa_client_confirm
  v_human boolean := coalesce(current_setting('salon.human', true), '') = '1'; -- set only inside site_book_web
begin
  if coalesce(current_setting('request.jwt.claims', true), '') = '' or site_is_admin() or (site_me()).id is not null then return new; end if;
  if coalesce(new.kind, 'booking') = 'booking' then
    v_why := salon_private.site_online_day_ok(new.starts_at);
    if v_why is not null then raise exception '%', v_why; end if;
  end if;
  if not site_phone_ok(new.customer_phone) then raise exception 'bad_phone'; end if;
  v_coded := v_mail is not null and lower(coalesce(auth.jwt() ->> 'email', '')) = v_mail;
  v_moving := coalesce(current_setting('salon.rescheduling', true), '') = '1';
  if site_verify_on() and not v_moving and not v_coded and not v_wa then raise exception 'need_code'; end if;
  -- The quiet human check: a booking that no real browser sent through the website asks for the emailed code.
  if site_human_on() and not v_human and not v_moving and not v_coded and not v_wa then raise exception 'need_code'; end if;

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
  v_conn := case when v_wa then encode(sha256(convert_to('wa|' || key || '|' || (select secret_hash from site_tryon_config limit 1), 'UTF8')), 'hex') else salon_private.site_conn() end;
  if (select count(*) from salon_private.site_book_conn c where c.conn = v_conn and c.at > now() - interval '1 hour') >= 8
     or (select count(*) from salon_private.site_book_conn c where c.conn = v_conn and c.at > now() - interval '1 day') >= 20
     or (select count(*) from salon_private.site_book_conn c where c.at > now() - interval '1 hour') >= 40 then
    raise exception 'booking_rate_limited';
  end if;
  insert into salon_private.site_book_conn (conn) values (v_conn);
  return new;
end $$;
