-- The private link of a booking stops a day after the appointment (before, it kept showing what was booked).
create or replace function salon.site_lookup(p_id uuid, p_token text)
returns table (id uuid, starts_at timestamptz, status text, staff_name text, services text)
language sql stable security definer set search_path = salon, public, extensions as $$
  select b.id, b.starts_at, b.status, s.name, b.service_names from site_bookings b join site_staff s on s.id = b.staff_id
  where b.id = p_id and b.manage_token = p_token and b.starts_at > now() - interval '1 day'
$$;
create or replace function salon.site_lookup_full(p_id uuid, p_token text)
returns table (id uuid, starts_at timestamptz, status text, staff_id text, staff_name text, services text, service_ids text[])
language sql stable security definer set search_path = salon, public, extensions as $$
  select b.id, b.starts_at, b.status, b.staff_id, s.name, b.service_names, b.service_ids
  from site_bookings b join site_staff s on s.id = b.staff_id
  where b.id = p_id and b.manage_token = p_token and b.starts_at > now() - interval '1 day'
$$;
create or replace function salon.site_short_link(p_code text) returns jsonb
language sql stable security definer set search_path = pg_catalog as $$
  select jsonb_build_object('id', b.id, 'token', b.manage_token) from salon_private.site_short_links l join salon.site_bookings b on b.id = l.booking_id
  where l.code = p_code and b.starts_at > now() - interval '1 day'
$$;

-- "Find my appointments" by SMS, for clients with only a phone: the same private link WhatsApp gives, good for
-- 30 minutes and one opening. Only while booking SMS are on. Sent to the phone itself, and only if it has an
-- upcoming booking without an email. The answer is the same either way, so it never tells who has a booking.
alter table salon_private.site_find_links add column if not exists sms_id bigint; -- the pg_net request, when it went by SMS
create or replace function salon.site_find_sms(p_secret text, p_phone text, p_ip text) returns text
language plpgsql volatile security definer set search_path = pg_catalog as $$
declare v_phone text := salon_private.site_wa_norm(p_phone); v_key text := replace(gen_random_uuid()::text, '-', ''); v_id bigint; c record;
  v_conn text := encode(sha256(convert_to('find-sms|' || coalesce(p_ip, '') || '|' || current_date || '|' || (select secret_hash from salon.site_tryon_config limit 1), 'UTF8')), 'hex');
begin
  if not salon_private.site_wa_ok(p_secret) or not coalesce((select data -> 'whatsapp' -> 'sms' = 'true'::jsonb and data -> 'whatsapp' -> 'bookings' = 'true'::jsonb from salon.site_settings where id = 1), false) then return 'off'; end if;
  if v_phone !~ '^3069[0-9]{8}$' then return 'bad_phone'; end if;
  perform pg_advisory_xact_lock(hashtext('salon-find-sms'));
  if (select count(*) from salon_private.site_find_tries t where t.who = v_conn and t.at > now() - interval '1 hour') >= 6 then return 'too_many'; end if;
  insert into salon_private.site_find_tries (who) values (v_conn);
  if not exists (select 1 from salon.site_bookings b where b.kind = 'booking' and b.status = 'confirmed' and b.starts_at > now() and coalesce(btrim(b.customer_email), '') = '' and salon_private.site_wa_norm(b.customer_phone) = v_phone)
     or (select count(*) from salon_private.site_find_links l where l.phone = v_phone and l.sms_id is not null and l.created_at > now() - interval '1 day') >= 2  -- a phone
     or (select count(*) from salon_private.site_find_links l where l.sms_id is not null and l.created_at > now() - interval '1 day') >= 30                        -- everybody
  then return 'ok'; end if;
  select max(decrypted_secret) filter (where name = 'budgetsms_username') u, max(decrypted_secret) filter (where name = 'budgetsms_userid') i, max(decrypted_secret) filter (where name = 'budgetsms_handle') h
    into c from vault.decrypted_secrets where name like 'budgetsms%';
  if c.u is null or c.i is null or c.h is null then return 'off'; end if;
  v_id := net.http_get(url := 'https://api.budgetsms.net/sendsms/', params := jsonb_build_object('username', c.u, 'userid', c.i, 'handle', c.h, 'from', 'EmilyNails', 'to', v_phone,
    'msg', 'EMILY NAIL BAR: ' || salon_private.site_sms_plain('Δες τα ραντεβού σου, ισχύει 30 λεπτά: ') || (salon_private.site_mail_cfg() ->> 'site') || '/book/manage#k=' || v_key));
  update salon_private.site_find_links set used_at = now() where phone = v_phone and used_at is null;
  insert into salon_private.site_find_links (key_hash, phone, sms_id, expires_at) values (encode(sha256(convert_to(v_key, 'UTF8')), 'hex'), v_phone, v_id, now() + interval '30 minutes');
  return 'ok';
end $$;
revoke execute on function salon.site_find_sms(text, text, text) from public;
grant execute on function salon.site_find_sms(text, text, text) to anon, authenticated;
