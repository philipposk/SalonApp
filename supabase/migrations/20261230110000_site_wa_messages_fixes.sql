-- Small fixes to the booking messages (review of PR 102).

-- 1. Saving a send result and saving Meta's delivery report for the same message no longer overlap,
--    so a failed delivery can't be overwritten by "sent".
create or replace function salon.site_wa_notify_result(p_secret text, p_id bigint, p_wa_id text, p_error text default null, p_retry boolean default false) returns void
language plpgsql volatile security definer set search_path = pg_catalog as $$
declare d salon_private.site_wa_delivery;
begin
  if not salon_private.site_wa_ok(p_secret) then raise exception 'unauthorized'; end if;
  if p_wa_id is not null then
    -- the delivery report can get here first, or at the same moment: one at a time per message
    perform pg_advisory_xact_lock(hashtext('salon-wa-' || p_wa_id));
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

create or replace function salon.site_wa_delivery_set(p_secret text, p_wa_id text, p_status text, p_error text default null) returns void
language plpgsql volatile security definer set search_path = pg_catalog as $$
begin
  if not salon_private.site_wa_ok(p_secret) then raise exception 'unauthorized'; end if;
  perform pg_advisory_xact_lock(hashtext('salon-wa-' || p_wa_id));
  insert into salon_private.site_wa_delivery as d (wa_id, status, error) values (p_wa_id, p_status, left(p_error, 300))
    on conflict (wa_id) do update set status = excluded.status, error = excluded.error, at = now()
      where array_position(array['sent', 'failed', 'delivered', 'read'], excluded.status) > array_position(array['sent', 'failed', 'delivered', 'read'], d.status);
  if p_status = 'failed' then
    update salon.site_mail m set status = 400, error = left(p_error, 300) where m.wa_id = p_wa_id and m.channel = 'whatsapp' and m.delivered_at is null;
  elsif p_status in ('delivered', 'read') then
    update salon.site_mail m set status = 200, error = null, delivered_at = coalesce(m.delivered_at, now()) where m.wa_id = p_wa_id and m.channel = 'whatsapp';
  end if;
end $$;

-- 2. When WhatsApp gave no answer, the message may have gone out: don't also send it by email.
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
      and ((x.sent_at > now() - interval '1 day' and x.status >= 400 and coalesce(x.error, '') not like 'no answer%') or (x.sent_at is null and not salon_private.site_wa_notify_on(x.to_phone)));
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

-- 3. "Call them" also lists clients whose message expired because the website couldn't send it for 6 hours
--    (only while the messages are switched on: before that, nothing was promised).
create or replace function salon.site_wa_notify_failed() returns jsonb
language plpgsql stable security definer set search_path = pg_catalog as $$
begin
  if salon.site_is_admin() is not true then raise exception 'not_admin'; end if;
  return coalesce((select jsonb_agg(jsonb_build_object('id', x.id, 'kind', x.kind, 'name', x.customer_name, 'phone', x.to_phone, 'starts_at', x.starts_at) order by x.starts_at)
    from (select distinct on (b.id) m.id, m.kind, m.status, m.error, m.to_phone, b.customer_name, b.starts_at from salon.site_mail m join salon.site_bookings b on b.id = m.booking_id
      where m.channel = 'whatsapp' and m.to_email = '' and m.superseded_at is null and m.sent_at > now() - interval '30 days' and (m.attempts > 0 or m.error = 'expired') and b.starts_at > now()
        and (b.status = 'confirmed' or m.kind = 'cancelled')
      order by b.id, m.id desc) x where (x.status >= 400 or (x.error = 'expired' and salon_private.site_wa_notify_on(x.to_phone)))
        and not exists (select 1 from salon_private.site_sms s where s.mail_id = x.id and s.ok)), '[]'::jsonb);
end $$;
