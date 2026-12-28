DO $$ BEGIN
 IF (SELECT md5(prosrc) FROM pg_proc WHERE oid='salon_private.site_mail_queue(salon.site_bookings,text)'::regprocedure) IS DISTINCT FROM '66bf862a77e563b19169deefb92a702c' THEN RAISE EXCEPTION 'Unexpected mail queue: reconcile before applying'; END IF;
 IF (SELECT md5(prosrc) FROM pg_proc WHERE oid='salon_private.site_mail_flush()'::regprocedure) IS DISTINCT FROM 'b05cde0401d01e75f441a9cf415cf0ed' THEN RAISE EXCEPTION 'Unexpected mail worker: reconcile before applying'; END IF;
END $$;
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
begin
  v_card := '<p style="font-size:18px;margin:0 0 6px"><b>' || salon_private.site_when(b.starts_at) || '</b></p>'
    || '<p style="margin:0 0 16px">' || salon_private.site_html(b.service_names) || case when v_staff <> '' then ', με ' || salon_private.site_html(v_staff) else '' end
    || case when v_pay > 0 then '<br>€' || case when v_pay = trunc(v_pay) then trunc(v_pay)::text else replace(to_char(v_pay, 'FM9999990.00'), '.', ',') end else '' end || '</p>';
  v_foot := '<p style="margin:16px 0;color:#6b5a5c">' || salon_private.site_html(coalesce(s ->> 'address', '')) || '<br><a style="color:#60171D" href="tel:'
    || regexp_replace(coalesce(s ->> 'phone', ''), '\s', '', 'g') || '">' || salon_private.site_html(coalesce(s ->> 'phone', '')) || '</a></p></div>';

  if v_client then
    if p_event in ('new', 'moved') then
      insert into site_mail (booking_id, kind, to_email, subject, html) values (b.id, case p_event when 'new' then 'confirm' else 'moved' end, b.customer_email,
        case p_event when 'new' then 'Το ραντεβού σας, ' else 'Νέα ώρα, ' end || salon_private.site_when(b.starts_at, true),
        v_wrap || v_card || '<p><a style="color:#60171D" href="' || v_manage || '">Αλλαγή ή ακύρωση</a></p>' || v_foot);
      if b.starts_at - now() > interval '26 hours' then
        insert into site_mail (booking_id, kind, to_email, subject, html, send_after) values (b.id, 'r24', b.customer_email,
          'Αύριο ' || to_char(b.starts_at at time zone 'Europe/Athens', 'HH24:MI') || ', ' || v_name,
          v_wrap || '<p style="margin:0 0 12px">Σας περιμένουμε αύριο.</p>' || v_card || '<p><a style="color:#60171D" href="' || v_manage || '">Αλλαγή ή ακύρωση</a></p>' || v_foot,
          b.starts_at - interval '24 hours');
      end if;
      if b.starts_at - now() > interval '4 hours' then
        insert into site_mail (booking_id, kind, to_email, subject, html, send_after) values (b.id, 'r2', b.customer_email,
          'Σε 2 ώρες, ' || to_char(b.starts_at at time zone 'Europe/Athens', 'HH24:MI') || ', ' || v_name,
          v_wrap || v_card || v_foot, b.starts_at - interval '2 hours');
      end if;
    elsif p_event = 'cancelled_by_salon' then
      insert into site_mail (booking_id, kind, to_email, subject, html) values (b.id, 'cancelled', b.customer_email,
        'Ακύρωση ραντεβού, ' || salon_private.site_when(b.starts_at, true),
        v_wrap || '<p style="margin:0 0 12px">Το ραντεβού σας ακυρώθηκε.</p>' || v_card
        || '<p><a style="color:#60171D" href="' || v_site || '/book">Κλείστε νέα ώρα</a></p>' || v_foot);
    end if;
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
CREATE OR REPLACE FUNCTION salon_private.site_mail_flush()
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'salon', 'public', 'extensions'
AS $function$
declare v_key text; m record; n int := 0; v_from text := salon_private.site_mail_cfg() ->> 'from';
begin
  -- Results of earlier sends.
  update site_mail x set status = r.status_code, error = case when r.status_code between 200 and 299 then null else left(coalesce(r.error_msg, r.content::text), 300) end
    from net._http_response r where r.id = x.request_id and x.status is null;
  -- Suppress routine unflagged internal confirmations, preserving flagged/problem notices.
  update site_mail x set superseded_at = now(), sent_at = coalesce(x.sent_at, now()), error = case when x.sent_at is null then coalesce(x.error, 'suppressed_internal_new') else x.error end where x.kind = 'salon_new' and x.subject not like '% (έλεγχος)' and exists (select 1 from salon.site_bookings b where b.id=x.booking_id and b.flags = '{}'::text[]) and x.superseded_at is null and (x.status is null or x.status not between 200 and 299) and (x.sent_at is null or x.status is null or x.status = 429 or x.status between 500 and 599);
  -- Too many at once (429) or a fault at the provider (5xx): not sent, so queue it again, later each time.
  update site_mail x set sent_at = null, request_id = null, status = null, send_after = now() + make_interval(mins => 5 * x.attempts)
    where not (x.kind = 'salon_new' and x.subject not like '% (έλεγχος)' and exists (select 1 from salon.site_bookings b where b.id=x.booking_id and b.flags = '{}'::text[])) and x.sent_at > now() - interval '1 day' and x.attempts between 1 and 3 and (x.status = 429 or x.status between 500 and 599);
  -- Reminders for visits that were cancelled, moved or have passed are not sent.
  update site_mail x set sent_at = now(), error = 'skipped'
    where x.sent_at is null and x.kind in ('r24', 'r2', 'confirm', 'moved')
      and (not exists (select 1 from site_bookings b where b.id = x.booking_id and b.status = 'confirmed' and b.starts_at > now()));
  select decrypted_secret into v_key from vault.decrypted_secrets where name = 'resend_api_key';
  if v_key is null then return 0; end if;
  for m in select x.* from site_mail x where not (x.kind = 'salon_new' and x.subject not like '% (έλεγχος)' and exists (select 1 from salon.site_bookings b where b.id=x.booking_id and b.flags = '{}'::text[])) and x.sent_at is null and x.send_after <= now() order by id limit 40 for update skip locked loop
    update site_mail set sent_at = now(), attempts = attempts + 1, request_id = net.http_post(
      url := 'https://api.resend.com/emails',
      headers := jsonb_build_object('Authorization', 'Bearer ' || v_key, 'Content-Type', 'application/json'),
      body := jsonb_build_object('from', v_from, 'to', jsonb_build_array(m.to_email), 'subject', m.subject, 'html', m.html)
    ) where id = m.id;
    n := n + 1;
  end loop;
  return n;
end $function$
;
update salon.site_mail x set superseded_at = now(), sent_at = coalesce(x.sent_at, now()), error = case when x.sent_at is null then coalesce(x.error, 'suppressed_internal_new') else x.error end where x.kind = 'salon_new' and x.subject not like '% (έλεγχος)' and exists (select 1 from salon.site_bookings b where b.id=x.booking_id and b.flags = '{}'::text[]) and x.superseded_at is null and (x.status is null or x.status not between 200 and 299) and (x.sent_at is null or x.status is null or x.status = 429 or x.status between 500 and 599);
