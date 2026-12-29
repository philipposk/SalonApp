-- Booking messages on WhatsApp, for clients who made the booking themselves.
--   One message per event, never both: email when the client gave one, WhatsApp when they didn't,
--   or when email can't deliver it (daily limit used up, address refused).
--   Sent on WhatsApp: confirmation, new time, cancellation by the salon, reminder the day before.
--   Off until an admin turns it on (Admin > WhatsApp, site_settings.data.whatsapp.bookings).
--   Bookings made before this file, or typed in by the salon, never get a WhatsApp message (notify_wa).
-- The website sends them (/api/whatsapp/notify): it has the WhatsApp keys, the database only keeps the list.
do $$ begin
  if (select md5(prosrc) from pg_proc where oid = 'salon_private.site_mail_queue(salon.site_bookings,text)'::regprocedure) is distinct from 'b1630660aadfd14250799f8a4879ab20'
     or (select md5(prosrc) from pg_proc where oid = 'salon_private.site_mail_flush()'::regprocedure) is distinct from 'e2b90c098452cdbbb56d0ed167571689'
     or (select md5(prosrc) from pg_proc where oid = 'salon.site_wa_client_confirm(text,text,uuid,boolean,text)'::regprocedure) is distinct from '9bfeb190863db215ddadb587c49edab8' then
    raise exception 'Mail or WhatsApp functions changed: reconcile before applying';
  end if;
end $$;

alter table salon.site_bookings add column if not exists notify_wa boolean not null default false;
alter table salon.site_mail
  add column if not exists channel text not null default 'email' check (channel in ('email', 'whatsapp')),
  add column if not exists to_phone text,                 -- set only when WhatsApp may be used for this message
  add column if not exists wa jsonb,                      -- template, lang, params, key (for the manage link)
  add column if not exists wa_id text,                    -- WhatsApp's id of the sent message
  add column if not exists switched int not null default 0, -- 1: moved from email to WhatsApp, 2: and back
  add column if not exists delivered_at timestamptz,
  add column if not exists replied_at timestamptz;        -- the client wrote back and was told where to change the booking
create index if not exists site_mail_wa_id on salon.site_mail (wa_id) where wa_id is not null;
create index if not exists site_mail_to_phone on salon.site_mail (to_phone, id desc) where channel = 'whatsapp';

-- What WhatsApp reports about any message this number sent (bookings, team briefs, chats), by WhatsApp's id.
create table if not exists salon_private.site_wa_delivery (
  wa_id text primary key, status text not null check (status in ('sent', 'delivered', 'read', 'failed')), error text, at timestamptz not null default now()
);
alter table salon_private.site_wa_delivery enable row level security;
revoke all on salon_private.site_wa_delivery from public, anon, authenticated;
select cron.schedule('salon-wa-delivery', '45 3 * * *', $$delete from salon_private.site_wa_delivery where at < now() - interval '90 days'$$);

-- On for everyone, or only for the test numbers while the switch is off.
create or replace function salon_private.site_wa_notify_on(p_phone text) returns boolean
language sql stable security definer set search_path = pg_catalog as $$
  select coalesce((select data -> 'whatsapp' -> 'bookings' = 'true'::jsonb from salon.site_settings where id = 1), false)
    or exists (select 1 from salon_private.site_wa_testers t where t.phone = p_phone)
$$;

-- Greek numbers must be mobiles; for other countries any full number is tried.
create or replace function salon_private.site_wa_mobile(p_phone text) returns boolean
language sql immutable set search_path = pg_catalog as $$
  select coalesce(case when p_phone like '30%' then p_phone ~ '^3069[0-9]{8}$' else p_phone ~ '^[1-9][0-9]{9,14}$' end, false)
$$;

-- Did the client make this booking? Bookings the team types in stay without WhatsApp messages (except test numbers).
create or replace function salon.site_bookings_wa() returns trigger
language plpgsql security definer set search_path = pg_catalog as $$
begin
  new.notify_wa := coalesce(new.kind, 'booking') = 'booking' and (
    (coalesce(current_setting('request.jwt.claims', true), '') <> '' and salon.site_is_staff() is not true)
    or exists (select 1 from salon_private.site_wa_testers t where t.phone = salon_private.site_wa_norm(new.customer_phone)));
  return new;
end $$;
create or replace trigger site_bookings_wa before insert on salon.site_bookings for each row execute function salon.site_bookings_wa();

CREATE OR REPLACE FUNCTION salon_private.site_mail_queue(b salon.site_bookings, p_event text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'salon', 'public', 'extensions'
AS $function$
declare cfg jsonb := salon_private.site_mail_cfg(); s jsonb := (select data from site_settings where id = 1);
  v_staff text := coalesce((select name from site_staff where id = b.staff_id), '');
  v_name text := coalesce(s ->> 'name', 'Emily Nail Bar'); v_site text := cfg ->> 'site';
  v_manage text := v_site || '/book/manage?id=' || b.id || '&token=' || coalesce(b.manage_token, '');
  v_pay numeric := coalesce(b.price, 0) - coalesce(b.discount, 0);
  v_card text; v_foot text; v_wrap text := '<div style="font-family:-apple-system,Segoe UI,Helvetica,Arial,sans-serif;max-width:480px;margin:0 auto;color:#2b1a1c;line-height:1.5">'
    || '<div style="font-size:13px;letter-spacing:.3em;color:#60171D;margin:8px 0 20px">EMILY NAIL BAR</div>';
  v_client boolean := (cfg ->> 'client')::boolean and coalesce(b.customer_email, '') ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$';
  v_to text; v_flags text := '';
  -- WhatsApp: only for bookings the client made (notify_wa), to a mobile, while the switch is on.
  v_phone text := salon_private.site_wa_norm(b.customer_phone);
  v_wa boolean := (cfg ->> 'client')::boolean and b.notify_wa and b.starts_at > now() and salon_private.site_wa_mobile(v_phone) and salon_private.site_wa_notify_on(v_phone);
  v_chat boolean := coalesce(current_setting('salon.wa_client', true), '') = '1'; -- booked in the WhatsApp chat, which has just confirmed it
  v_lang text := case when v_phone ~ '^(30|357)' then 'el' else 'en' end;
  v_msg jsonb;
begin
  v_card := '<p style="font-size:18px;margin:0 0 6px"><b>' || salon_private.site_when(b.starts_at) || '</b></p>'
    || '<p style="margin:0 0 16px">' || salon_private.site_html(b.service_names) || case when v_staff <> '' then ', με ' || salon_private.site_html(v_staff) else '' end
    || case when v_pay > 0 then '<br>€' || case when v_pay = trunc(v_pay) then trunc(v_pay)::text else replace(to_char(v_pay, 'FM9999990.00'), '.', ',') end else '' end || '</p>';
  v_foot := '<p style="margin:16px 0;color:#6b5a5c">' || salon_private.site_html(coalesce(s ->> 'address', '')) || '<br><a style="color:#60171D" href="tel:'
    || regexp_replace(coalesce(s ->> 'phone', ''), '\s', '', 'g') || '">' || salon_private.site_html(coalesce(s ->> 'phone', '')) || '</a></p></div>';

  if not v_client and not v_wa then null;
  elsif p_event in ('new', 'moved', 'cancelled_by_salon') then
    -- One message per event. A client with an email gets it there; WhatsApp takes over if email can't (see site_mail_flush).
    if v_wa then
      v_msg := jsonb_build_object('lang', v_lang, 'key', replace(b.id::text, '-', '') || b.manage_token, 'params', jsonb_build_array(
        salon_private.site_wa_clock(b.starts_at, v_lang),
        left(regexp_replace(coalesce(salon_private.site_wa_services(b.service_ids, v_lang), b.service_names), '[[:space:]]+', ' ', 'g'), 300) || case when v_pay > 0 then ', ' || salon_private.site_wa_eur(v_pay) else '' end,
        coalesce(nullif(regexp_replace(v_staff, '[[:space:]]+', ' ', 'g'), ''), v_name)));
    end if;
    insert into site_mail (booking_id, kind, to_email, subject, html, send_after, channel, to_phone, wa)
    select b.id, x.kind, case when v_client then b.customer_email else '' end, x.subject, case when v_client then x.html else '' end, x.at,
      case when v_client then 'email' else 'whatsapp' end, case when v_wa and x.tpl is not null then v_phone end, case when v_wa and x.tpl is not null then v_msg || jsonb_build_object('template', x.tpl) end
    from (values
      ('confirm', p_event = 'new' and not v_chat, 'booking_confirmed', now(), 'Το ραντεβού σας, ' || salon_private.site_when(b.starts_at, true),
        v_wrap || v_card || '<p><a style="color:#60171D" href="' || v_manage || '">Αλλαγή ή ακύρωση</a></p>' || v_foot),
      ('moved', p_event = 'moved' and not v_chat, 'booking_moved', now(), 'Νέα ώρα, ' || salon_private.site_when(b.starts_at, true),
        v_wrap || v_card || '<p><a style="color:#60171D" href="' || v_manage || '">Αλλαγή ή ακύρωση</a></p>' || v_foot),
      ('r24', p_event in ('new', 'moved') and b.starts_at - now() > interval '26 hours', 'booking_reminder', b.starts_at - interval '24 hours',
        'Αύριο ' || to_char(b.starts_at at time zone 'Europe/Athens', 'HH24:MI') || ', ' || v_name,
        v_wrap || '<p style="margin:0 0 12px">Σας περιμένουμε αύριο.</p>' || v_card || '<p><a style="color:#60171D" href="' || v_manage || '">Αλλαγή ή ακύρωση</a></p>' || v_foot),
      -- the 2-hour reminder is by email only: each WhatsApp message costs money
      ('r2', p_event in ('new', 'moved') and v_client and b.starts_at - now() > interval '4 hours', null, b.starts_at - interval '2 hours',
        'Σε 2 ώρες, ' || to_char(b.starts_at at time zone 'Europe/Athens', 'HH24:MI') || ', ' || v_name,
        v_wrap || v_card || '<p><a style="color:#60171D" href="' || v_manage || '">Αλλαγή ή ακύρωση</a></p>' || v_foot),
      ('cancelled', p_event = 'cancelled_by_salon', 'booking_cancelled', now(), 'Ακύρωση ραντεβού, ' || salon_private.site_when(b.starts_at, true),
        v_wrap || '<p style="margin:0 0 12px">Το ραντεβού σας ακυρώθηκε.</p>' || v_card || '<p><a style="color:#60171D" href="' || v_site || '/book">Κλείστε νέα ώρα</a></p>' || v_foot)
    ) x(kind, wanted, tpl, at, subject, html) where x.wanted;
  end if;

  if (cfg ->> 'salon')::boolean and p_event <> 'cancelled_by_salon' and (p_event <> 'new' or b.flags is null or cardinality(b.flags) > 0) then
    if cardinality(b.flags) > 0 then
      v_flags := '<p style="background:#f6e7e8;border-radius:8px;padding:10px 12px;margin:0 0 16px"><b>Έλεγχος:</b> '
        || (select string_agg(salon_private.site_flag_text(x), ', ') from unnest(b.flags) x) || '</p>';
    end if;
    for v_to in select distinct lower(e) from (
        select email e from site_staff where active and is_admin and coalesce(email, '') <> ''
        union all select email from site_staff where id = b.staff_id and active and coalesce(email, '') <> ''
        union all select s ->> 'email' where coalesce(s ->> 'email', '') <> '') t
    loop
      insert into site_mail (booking_id, kind, to_email, subject, html) values (b.id,
        case p_event when 'new' then 'salon_new' when 'moved' then 'salon_moved' else 'salon_cancel' end, v_to,
        case p_event when 'new' then 'Νέο ραντεβού: ' when 'moved' then 'Αλλαγή ώρας: ' else 'Ακύρωση: ' end
          || b.customer_name || ', ' || salon_private.site_when(b.starts_at, true) || case when cardinality(b.flags) > 0 then ' (έλεγχος)' else '' end,
        v_wrap || v_flags || v_card
        || '<p style="margin:0 0 16px">' || salon_private.site_html(b.customer_name) || '<br><a style="color:#60171D" href="tel:' || regexp_replace(b.customer_phone, '\s', '', 'g') || '">'
        || salon_private.site_html(b.customer_phone) || '</a>' || case when coalesce(b.customer_email, '') <> '' then '<br>' || salon_private.site_html(b.customer_email) else '' end
        || case when coalesce(b.notes, '') <> '' then '<br><i>' || salon_private.site_html(b.notes) || '</i>' else '' end
        || case when b.member_id is not null then '<br>Μέλος Emily Club' else '' end || '</p>'
        || '<p><a style="color:#60171D" href="' || v_site || '/admin">Ραντεβού</a></p></div>');
    end loop;
  end if;
end $function$
;

create or replace function salon_private.site_mail_flush()
 returns integer
 language plpgsql
 security definer
 set search_path to 'salon', 'public', 'extensions'
as $function$
declare v_key text; m record; n int := 0; v_from text := salon_private.site_mail_cfg() ->> 'from';
begin
  -- Results of earlier sends.
  update site_mail x set status = r.status_code, error = case when r.status_code between 200 and 299 then null else left(coalesce(r.error_msg, r.content::text), 300) end
    from net._http_response r where r.id = x.request_id and x.status is null;
  -- Suppress routine unflagged internal confirmations, preserving flagged/problem notices.
  update site_mail x set superseded_at = now(), sent_at = coalesce(x.sent_at, now()), error = case when x.sent_at is null then coalesce(x.error, 'suppressed_internal_new') else x.error end where x.kind = 'salon_new' and x.subject not like '% (έλεγχος)' and exists (select 1 from salon.site_bookings b where b.id=x.booking_id and b.flags = '{}'::text[]) and x.superseded_at is null and (x.status is null or x.status not between 200 and 299) and (x.sent_at is null or x.status is null or x.status = 429 or x.status between 500 and 599);
  -- Email can't deliver it (daily limit used up, or the address was refused): send it on WhatsApp instead.
  update site_mail x set channel = 'whatsapp', switched = 1, sent_at = null, request_id = null, status = null, attempts = 0, send_after = now()
    where x.channel = 'email' and x.switched = 0 and x.to_phone is not null and x.superseded_at is null and x.sent_at > now() - interval '1 day'
      and ((x.status = 429 and x.error like '%daily_quota_exceeded%') or x.status in (400, 422)) and salon_private.site_wa_notify_on(x.to_phone);
  -- And back, once, if WhatsApp couldn't deliver it or was switched off meanwhile.
  update site_mail x set channel = 'email', switched = 2, sent_at = null, request_id = null, status = null, attempts = 0, send_after = now()
    where x.channel = 'whatsapp' and x.to_email <> '' and x.superseded_at is null and x.created_at > now() - interval '60 days'
      and ((x.sent_at > now() - interval '1 day' and x.status >= 400) or (x.sent_at is null and not salon_private.site_wa_notify_on(x.to_phone)));
  -- Too many at once (429) or a fault at the provider (5xx): not sent, so queue it again, later each time.
  -- A used-up daily quota clears by itself: customer emails wait an hour and keep trying.
  update site_mail x set sent_at = null, request_id = null, status = null,
      send_after = now() + case when x.error like '%daily_quota_exceeded%' then interval '1 hour' else make_interval(mins => 5 * x.attempts) end
    where x.channel = 'email' and not (x.kind = 'salon_new' and x.subject not like '% (έλεγχος)' and exists (select 1 from salon.site_bookings b where b.id=x.booking_id and b.flags = '{}'::text[])) and x.sent_at > now() - interval '1 day'
      and (x.status = 429 or x.status between 500 and 599)
      and (x.attempts between 1 and 3
        or (x.attempts between 1 and 30 and x.error like '%daily_quota_exceeded%' and x.kind in ('confirm', 'moved', 'cancelled')));
  -- Reminders for visits that were cancelled, moved or have passed are not sent.
  update site_mail x set sent_at = now(), error = 'skipped'
    where x.sent_at is null and x.kind in ('r24', 'r2', 'confirm', 'moved')
      and (not exists (select 1 from site_bookings b where b.id = x.booking_id and b.status = 'confirmed' and b.starts_at > now()));
  -- WhatsApp messages that waited too long (switched off, or the website didn't answer) are dropped, not sent late.
  update site_mail x set sent_at = now(), error = 'expired'
    where x.sent_at is null and x.channel = 'whatsapp' and (x.send_after < now() - interval '6 hours'
      or (x.kind = 'r24' and exists (select 1 from site_bookings b where b.id = x.booking_id and b.starts_at < now() + interval '3 hours')));
  -- The website holds the WhatsApp keys: tell it there is something to send (it takes the list from site_wa_notify_claim).
  if exists (select 1 from site_mail x where x.sent_at is null and x.channel = 'whatsapp' and x.send_after <= now() and salon_private.site_wa_notify_on(x.to_phone)) then
    perform net.http_post(url := (salon_private.site_mail_cfg() ->> 'site') || '/api/whatsapp/notify', body := '{}'::jsonb,
      headers := '{"Content-Type":"application/json"}'::jsonb, timeout_milliseconds := 20000);
  end if;
  select decrypted_secret into v_key from vault.decrypted_secrets where name = 'resend_api_key';
  if v_key is null then return 0; end if;
  -- Customer emails first, then the salon's own notices.
  for m in select x.* from site_mail x where x.channel = 'email' and not (x.kind = 'salon_new' and x.subject not like '% (έλεγχος)' and exists (select 1 from salon.site_bookings b where b.id=x.booking_id and b.flags = '{}'::text[])) and x.sent_at is null and x.send_after <= now() order by (x.kind like 'salon%'), id limit 40 for update skip locked loop
    update site_mail set sent_at = now(), attempts = attempts + 1, request_id = net.http_post(
      url := 'https://api.resend.com/emails',
      headers := jsonb_build_object('Authorization', 'Bearer ' || v_key, 'Content-Type', 'application/json'),
      body := jsonb_build_object('from', v_from, 'to', jsonb_build_array(m.to_email), 'subject', m.subject, 'html', m.html)
    ) where id = m.id;
    n := n + 1;
  end loop;
  return n;
end $function$;

-- As before, plus the key for the change link shown in the chat.
create or replace function salon.site_wa_client_confirm(p_secret text, p_phone text, p_id uuid, p_yes boolean, p_lang text default 'el') returns jsonb
language plpgsql volatile security definer set search_path = pg_catalog as $$
declare p salon_private.site_wa_client_pending; a jsonb; b salon.site_bookings; r record; v_at timestamptz; v_starts timestamptz[]; v_ids text[];
begin
  if not salon_private.site_wa_client_ok(p_secret, p_phone) then return jsonb_build_object('error', 'off'); end if;
  delete from salon_private.site_wa_client_pending w where w.phone = p_phone and w.id = p_id and w.expires_at > now() and w.shown_log is not null returning * into p;
  if p.id is null then return jsonb_build_object('error', 'nothing_waiting'); end if;
  if p_yes is not true then return jsonb_build_object('ok', true); end if;
  a := p.action;
  begin
    if a ->> 'kind' in ('move', 'cancel') then
      select * into b from salon.site_bookings x where x.id = (a ->> 'booking_id')::uuid and x.kind = 'booking' and x.status = 'confirmed' and x.starts_at > now()
        and salon_private.site_wa_norm(x.customer_phone) = p_phone;
      if b.id is null then raise exception 'not_found'; end if;
    end if;
    if a ->> 'kind' = 'cancel' then
      perform salon.site_cancel(b.id, b.manage_token);
      return jsonb_build_object('done', true, 'kind', 'cancel', 'when', salon_private.site_wa_clock(b.starts_at, p_lang), 'services', coalesce(salon_private.site_wa_services(b.service_ids, p_lang), b.service_names));
    end if;
    v_at := (a ->> 'at')::timestamptz;
    v_ids := case when b.id is not null then b.service_ids else array(select jsonb_array_elements_text(a -> 'service_ids')) end;
    -- still free, and still at least 30 minutes from now, as on the booking page
    select d.starts_at into v_starts from salon.site_date_available_starts(v_ids, a ->> 'staff_id', (v_at at time zone 'Europe/Athens')::date, 1, b.id, b.manage_token) d;
    if v_starts is null or not v_at = any(v_starts) then raise exception 'slot_taken'; end if;
    perform set_config('salon.wa_client', '1', true); -- the number is proven by WhatsApp itself (see site_bookings_guard)
    if a ->> 'kind' = 'move' then
      select * into r from salon.site_reschedule(b.id, b.manage_token, a ->> 'staff_id', v_at);
    else
      select * into r from salon.site_book(v_ids, a ->> 'staff_id', v_at, a ->> 'name',
        case when p_phone ~ '^30[0-9]{10}$' then substr(p_phone, 3) else '+' || p_phone end, coalesce(a ->> 'email', ''), coalesce(a ->> 'note', ''));
    end if;
    perform set_config('salon.wa_client', '', true);
    return jsonb_build_object('done', true, 'kind', a ->> 'kind', 'when', salon_private.site_wa_clock(r.starts_at, p_lang), 'services', salon_private.site_wa_services(v_ids, p_lang), 'with', r.staff_name, 'key', replace(r.id::text, '-', '') || r.token);
  exception when others then
    return jsonb_build_object('done', false, 'error', left(sqlerrm, 80));
  end;
end $$;

-- ---------- The website's side (TRYON_SECRET, like the assistants) ----------

-- Takes what is due, at most 20 at a time and 240 a day (Meta lets a new business write to 250 people a day).
-- A taken message is never taken again unless the website reports a passing fault, so nobody gets it twice.
create or replace function salon.site_wa_notify_claim(p_secret text) returns table (id bigint, phone text, msg jsonb)
language plpgsql volatile security definer set search_path = pg_catalog as $$
#variable_conflict use_column
declare v_left int;
begin
  if not salon_private.site_wa_ok(p_secret) then raise exception 'unauthorized'; end if;
  perform pg_advisory_xact_lock(hashtext('salon-wa-notify'));
  select 240 - count(*) into v_left from salon.site_mail m where m.channel = 'whatsapp' and m.sent_at > now() - interval '1 day' and m.attempts > 0;
  return query update salon.site_mail u set sent_at = now(), attempts = u.attempts + 1, status = null, error = null
    where u.id in (select m.id from salon.site_mail m join salon.site_bookings b on b.id = m.booking_id
      where m.channel = 'whatsapp' and m.sent_at is null and m.superseded_at is null and m.send_after <= now() and m.send_after > now() - interval '6 hours'
        and salon_private.site_wa_notify_on(m.to_phone) and b.starts_at > now() and (b.status = 'confirmed' or m.kind = 'cancelled')
      order by m.id limit greatest(0, least(20, v_left)) for update of m skip locked)
    returning u.id, u.to_phone, u.wa;
end $$;

-- What WhatsApp said when the message was handed over. p_retry: a passing fault, try again in a few minutes.
create or replace function salon.site_wa_notify_result(p_secret text, p_id bigint, p_wa_id text, p_error text default null, p_retry boolean default false) returns void
language plpgsql volatile security definer set search_path = pg_catalog as $$
declare d salon_private.site_wa_delivery;
begin
  if not salon_private.site_wa_ok(p_secret) then raise exception 'unauthorized'; end if;
  if p_wa_id is not null then
    -- the delivery report can get here first
    select * into d from salon_private.site_wa_delivery x where x.wa_id = p_wa_id;
    update salon.site_mail m set wa_id = p_wa_id, status = case when d.status = 'failed' then 400 else 200 end, error = d.error,
      delivered_at = case when d.status in ('delivered', 'read') then d.at end where m.id = p_id and m.channel = 'whatsapp';
  elsif p_retry then
    update salon.site_mail m set sent_at = case when m.attempts < 4 then null else m.sent_at end, status = case when m.attempts < 4 then null else 503 end,
      send_after = case when m.attempts < 4 then now() + make_interval(mins => 5 * m.attempts) else m.send_after end, error = left(p_error, 300) where m.id = p_id and m.channel = 'whatsapp' and m.wa_id is null;
  else
    update salon.site_mail m set status = 400, error = left(p_error, 300) where m.id = p_id and m.channel = 'whatsapp' and m.wa_id is null;
  end if;
end $$;

-- What happened to a message afterwards, from Meta's delivery reports. Reports can come out of order: never step back.
create or replace function salon.site_wa_delivery_set(p_secret text, p_wa_id text, p_status text, p_error text default null) returns void
language plpgsql volatile security definer set search_path = pg_catalog as $$
begin
  if not salon_private.site_wa_ok(p_secret) then raise exception 'unauthorized'; end if;
  insert into salon_private.site_wa_delivery as d (wa_id, status, error) values (p_wa_id, p_status, left(p_error, 300))
    on conflict (wa_id) do update set status = excluded.status, error = excluded.error, at = now()
      where array_position(array['sent', 'failed', 'delivered', 'read'], excluded.status) > array_position(array['sent', 'failed', 'delivered', 'read'], d.status);
  if p_status = 'failed' then
    update salon.site_mail m set status = 400, error = left(p_error, 300) where m.wa_id = p_wa_id and m.channel = 'whatsapp' and m.delivered_at is null;
  elsif p_status in ('delivered', 'read') then
    update salon.site_mail m set status = 200, error = null, delivered_at = coalesce(m.delivered_at, now()) where m.wa_id = p_wa_id and m.channel = 'whatsapp';
  end if;
end $$;

-- A client answered one of these messages while the clients' assistant is off: where to send them, at most twice a day.
create or replace function salon.site_wa_notify_reply(p_secret text, p_phone text) returns jsonb
language plpgsql volatile security definer set search_path = pg_catalog as $$
declare m salon.site_mail; b salon.site_bookings;
begin
  if not salon_private.site_wa_ok(p_secret) then raise exception 'unauthorized'; end if;
  if exists (select 1 from salon.site_mail x where x.channel = 'whatsapp' and x.to_phone = p_phone and x.replied_at > now() - interval '12 hours') then return null; end if;
  select * into m from salon.site_mail x where x.channel = 'whatsapp' and x.to_phone = p_phone and x.status = 200 and x.sent_at > now() - interval '14 days' order by x.id desc limit 1 for update;
  if m.id is null then return null; end if;
  update salon.site_mail x set replied_at = now() where x.id = m.id;
  select * into b from salon.site_bookings x where x.id = m.booking_id and x.status = 'confirmed' and x.starts_at > now();
  return jsonb_build_object('lang', m.wa ->> 'lang', 'key', case when b.id is not null then m.wa ->> 'key' end, 'call', (select data ->> 'phone' from salon.site_settings where id = 1));
end $$;

-- Admin > WhatsApp: upcoming clients whose message didn't arrive, so the salon can call them.
create or replace function salon.site_wa_notify_failed() returns jsonb
language plpgsql stable security definer set search_path = pg_catalog as $$
begin
  if salon.site_is_admin() is not true then raise exception 'not_admin'; end if;
  return coalesce((select jsonb_agg(jsonb_build_object('id', x.id, 'kind', x.kind, 'name', x.customer_name, 'phone', x.to_phone, 'starts_at', x.starts_at) order by x.starts_at)
    from (select distinct on (b.id) m.id, m.kind, m.status, m.to_phone, b.customer_name, b.starts_at from salon.site_mail m join salon.site_bookings b on b.id = m.booking_id
      where m.channel = 'whatsapp' and m.to_email = '' and m.superseded_at is null and m.sent_at > now() - interval '30 days' and m.attempts > 0 and b.starts_at > now()
        and (b.status = 'confirmed' or m.kind = 'cancelled')
      order by b.id, m.id desc) x where x.status >= 400), '[]'::jsonb);
end $$;

revoke execute on function salon_private.site_wa_notify_on(text), salon_private.site_wa_mobile(text) from public, anon, authenticated;
revoke execute on function salon.site_bookings_wa(), salon.site_wa_notify_failed() from public, anon;
grant execute on function salon.site_wa_notify_failed() to authenticated;
revoke execute on function salon.site_wa_notify_claim(text), salon.site_wa_notify_result(text, bigint, text, text, boolean), salon.site_wa_delivery_set(text, text, text, text), salon.site_wa_notify_reply(text, text) from public;
grant execute on function salon.site_wa_notify_claim(text), salon.site_wa_notify_result(text, bigint, text, text, boolean), salon.site_wa_delivery_set(text, text, text, text), salon.site_wa_notify_reply(text, text) to anon, authenticated;
