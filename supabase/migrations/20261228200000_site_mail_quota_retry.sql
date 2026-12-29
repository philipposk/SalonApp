-- Customer emails (confirmation, new time, cancellation) were dropped after 3 tries when the mail
-- provider's daily quota was used up. They now wait an hour and try again for up to 30 hours, and
-- customer emails are sent before the salon's own notices. Everything else is unchanged.
do $$ begin
  if (select md5(prosrc) from pg_proc where oid = 'salon_private.site_mail_flush()'::regprocedure) is distinct from 'f1990b564ddf590d5a8c7babdfe42ec7' then
    raise exception 'Unexpected mail worker: reconcile before applying';
  end if;
end $$;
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
  -- Too many at once (429) or a fault at the provider (5xx): not sent, so queue it again, later each time.
  -- A used-up daily quota clears by itself: customer emails wait an hour and keep trying.
  update site_mail x set sent_at = null, request_id = null, status = null,
      send_after = now() + case when x.error like '%daily_quota_exceeded%' then interval '1 hour' else make_interval(mins => 5 * x.attempts) end
    where not (x.kind = 'salon_new' and x.subject not like '% (έλεγχος)' and exists (select 1 from salon.site_bookings b where b.id=x.booking_id and b.flags = '{}'::text[])) and x.sent_at > now() - interval '1 day'
      and (x.status = 429 or x.status between 500 and 599)
      and (x.attempts between 1 and 3
        or (x.attempts between 1 and 30 and x.error like '%daily_quota_exceeded%' and x.kind in ('confirm', 'moved', 'cancelled')));
  -- Reminders for visits that were cancelled, moved or have passed are not sent.
  update site_mail x set sent_at = now(), error = 'skipped'
    where x.sent_at is null and x.kind in ('r24', 'r2', 'confirm', 'moved')
      and (not exists (select 1 from site_bookings b where b.id = x.booking_id and b.status = 'confirmed' and b.starts_at > now()));
  select decrypted_secret into v_key from vault.decrypted_secrets where name = 'resend_api_key';
  if v_key is null then return 0; end if;
  -- Customer emails first, then the salon's own notices.
  for m in select x.* from site_mail x where not (x.kind = 'salon_new' and x.subject not like '% (έλεγχος)' and exists (select 1 from salon.site_bookings b where b.id=x.booking_id and b.flags = '{}'::text[])) and x.sent_at is null and x.send_after <= now() order by (x.kind like 'salon%'), id limit 40 for update skip locked loop
    update site_mail set sent_at = now(), attempts = attempts + 1, request_id = net.http_post(
      url := 'https://api.resend.com/emails',
      headers := jsonb_build_object('Authorization', 'Bearer ' || v_key, 'Content-Type', 'application/json'),
      body := jsonb_build_object('from', v_from, 'to', jsonb_build_array(m.to_email), 'subject', m.subject, 'html', m.html)
    ) where id = m.id;
    n := n + 1;
  end loop;
  return n;
end $function$;
