-- "Find my appointments" for a client on a device that doesn't have them, after proving who they are:
--   WhatsApp: they write to the salon from their own phone and get a private link (15 minutes, opens once).
--   Email:    a sign-in code to the address on the booking; the website's server checks it, then asks here.
-- Both give the device the same per-booking access it gets when booking online. Nothing here can be used
-- without the website server's secret, and neither way says whether somebody else has a booking.

create table if not exists salon_private.site_find_links (
  key_hash text primary key,                    -- sha256 of the key; the key itself is only in the message
  phone text not null,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default now() + interval '15 minutes',
  used_at timestamptz
);
create index if not exists site_find_links_phone on salon_private.site_find_links (phone, created_at);
create table if not exists salon_private.site_find_tries (who text not null, at timestamptz not null default now()); -- who: a salted hash
create index if not exists site_find_tries_who on salon_private.site_find_tries (who, at);
alter table salon_private.site_find_links enable row level security;
alter table salon_private.site_find_tries enable row level security;
revoke all on salon_private.site_find_links, salon_private.site_find_tries from public, anon, authenticated;

-- The bookings of one proved phone (as WhatsApp writes it) or one proved email. No names, notes or prices:
-- somebody else may have typed this number or address on their booking.
create or replace function salon_private.site_find_rows(p_phone text, p_email text) returns jsonb
language sql stable security definer set search_path = pg_catalog as $$
  with mine as (
    select b.id, b.manage_token, b.starts_at, b.ends_at, b.status, b.staff_id, s.name as staff_name, b.service_names as services, b.service_ids
    from salon.site_bookings b join salon.site_staff s on s.id = b.staff_id
    where b.kind = 'booking' and b.status in ('confirmed', 'done')
      and ((p_phone <> '' and salon_private.site_wa_norm(b.customer_phone) = p_phone) or (p_email <> '' and lower(btrim(b.customer_email)) = p_email)))
  select jsonb_build_object(
    'upcoming', coalesce((select jsonb_agg(to_jsonb(u) order by u.starts_at) from (select * from mine where status = 'confirmed' and starts_at > now() and length(manage_token) = 32 order by starts_at limit 12) u), '[]'::jsonb),
    'past', coalesce((select jsonb_agg(jsonb_build_object('starts_at', p.starts_at, 'staff_name', p.staff_name, 'services', p.services) order by p.starts_at desc)
      from (select * from mine where starts_at <= now() and starts_at > now() - interval '1 year' order by starts_at desc limit 20) p), '[]'::jsonb))
$$;

-- A new link for the phone that is writing on WhatsApp. Any earlier link of that phone stops working.
create or replace function salon.site_wa_client_link(p_secret text, p_phone text) returns jsonb
language plpgsql volatile security definer set search_path = pg_catalog as $$
declare v_key text := replace(gen_random_uuid()::text, '-', ''); r jsonb;
begin
  if not salon_private.site_wa_client_ok(p_secret, p_phone) then return jsonb_build_object('error', 'off'); end if;
  r := salon_private.site_find_rows(p_phone, '');
  if jsonb_array_length(r -> 'upcoming') + jsonb_array_length(r -> 'past') = 0 then return jsonb_build_object('error', 'none'); end if;
  perform pg_advisory_xact_lock(hashtext('salon-find-' || p_phone));
  if (select count(*) from salon_private.site_find_links l where l.phone = p_phone and l.created_at > now() - interval '1 day') >= 10
     or (select count(*) from salon_private.site_find_links l where l.phone = p_phone and l.created_at > now() - interval '15 minutes') >= 4 then
    return jsonb_build_object('error', 'too_many');
  end if;
  update salon_private.site_find_links set used_at = now() where phone = p_phone and used_at is null;
  insert into salon_private.site_find_links (key_hash, phone) values (encode(sha256(convert_to(v_key, 'UTF8')), 'hex'), p_phone);
  return jsonb_build_object('key', v_key);
end $$;

-- Opens a link, once. Null: wrong, used or expired, without saying which.
create or replace function salon.site_find_open(p_secret text, p_key text) returns jsonb
language plpgsql volatile security definer set search_path = pg_catalog as $$
declare v_phone text;
begin
  if not salon_private.site_wa_ok(p_secret) then return null; end if;
  update salon_private.site_find_links set used_at = now()
    where key_hash = encode(sha256(convert_to(coalesce(p_key, ''), 'UTF8')), 'hex') and used_at is null and expires_at > now()
    returning phone into v_phone;
  if v_phone is null then return null; end if;
  return salon_private.site_find_rows(v_phone, '');
end $$;

-- May this address and this connection try a code now? Counted before the code is checked, right or wrong.
create or replace function salon.site_find_try(p_secret text, p_email text, p_ip text) returns boolean
language plpgsql volatile security definer set search_path = pg_catalog as $$
declare v_salt text := (select secret_hash from salon.site_tryon_config limit 1); m text; c text;
begin
  if not salon_private.site_wa_ok(p_secret) then return false; end if;
  m := encode(sha256(convert_to('find-mail|' || lower(btrim(coalesce(p_email, ''))) || '|' || v_salt, 'UTF8')), 'hex');
  c := encode(sha256(convert_to('find-conn|' || coalesce(p_ip, '') || '|' || current_date || '|' || v_salt, 'UTF8')), 'hex');
  perform pg_advisory_xact_lock(hashtext('salon-find-try'));
  if (select count(*) from salon_private.site_find_tries t where t.who = m and t.at > now() - interval '15 minutes') >= 5
     or (select count(*) from salon_private.site_find_tries t where t.who = c and t.at > now() - interval '1 hour') >= 20 then return false; end if;
  insert into salon_private.site_find_tries (who) values (m), (c);
  return true;
end $$;

-- After the website's server has checked the emailed code itself.
create or replace function salon.site_find_email(p_secret text, p_email text) returns jsonb
language sql stable security definer set search_path = pg_catalog as $$
  select case when salon_private.site_wa_ok(p_secret) and p_email like '%_@_%' then salon_private.site_find_rows('', lower(btrim(p_email))) end
$$;

revoke execute on function salon_private.site_find_rows(text, text) from public, anon, authenticated;
revoke execute on function salon.site_wa_client_link(text, text), salon.site_find_open(text, text), salon.site_find_try(text, text, text), salon.site_find_email(text, text) from public;
grant execute on function salon.site_wa_client_link(text, text), salon.site_find_open(text, text), salon.site_find_try(text, text, text), salon.site_find_email(text, text) to anon, authenticated;

select cron.schedule('salon-find-links', '47 3 * * *', $$delete from salon_private.site_find_links where created_at < now() - interval '2 days'; delete from salon_private.site_find_tries where at < now() - interval '1 day'$$);
