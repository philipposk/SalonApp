-- Tells the same person as the other service warnings when the website is down.
-- Every 5 minutes the database asks the live site for free times, so this also notices a site that opens but can't read the salon's data.
-- (GitHub's timer in site-watch.yml is a second pair of eyes for the day the database itself is down; it has been unreliable.)
alter table salon_private.site_services drop constraint if exists site_services_id_check;
alter table salon_private.site_services add constraint site_services_id_check check (id in ('claude', 'openrouter', 'voice', 'whatsapp', 'email', 'sms', 'site'));
insert into salon_private.site_services (id) values ('site') on conflict do nothing;

-- The site answers 503 when it can't read the free times. "No free times for this service" is an answer, not an outage.
-- Reads the last answer, then asks again. Three bad answers in a row over 10 minutes count as down (site_service_mark).
create or replace function salon_private.site_watch() returns void
language plpgsql volatile security definer set search_path = pg_catalog as $$
declare s salon_private.site_services; r record; v_service text;
begin
  select * into s from salon_private.site_services where id = 'site' for update;
  if s.request_id is not null then
    select x.status_code, x.content::text body into r from net._http_response x where x.id = s.request_id;
    if found then
      perform salon_private.site_service_mark('site', coalesce(r.status_code = 200 and r.body ~ '"(online_booking|services)":', false));
    end if; -- no answer row at all: our own sender is behind, which says nothing about the site
  end if;
  select x.id into v_service from salon.site_services x where x.active order by x.id limit 1;
  update salon_private.site_services set read_at = now(), request_id =
    net.http_get(url := (salon_private.site_mail_cfg() ->> 'site') || '/api/availability', params := case when v_service is null then '{}'::jsonb else jsonb_build_object('service', v_service) end, timeout_milliseconds := 25000) where id = 'site';
end $$;
revoke all on function salon_private.site_watch() from public, anon, authenticated;

-- The words, and a new outage is told again after an hour instead of the next day.
do $do$
declare d text;
begin
  d := pg_get_functiondef('salon_private.site_service_text(salon_private.site_services, text)'::regprocedure);
  if position('when ''site''' in d) = 0 then
    if position('when ''email'' then ''Email (Resend)''' in d) = 0 or position('else ''Δεν φεύγουν SMS.''' in d) = 0 or position('when ''sms'' then ''https://www.budgetsms.net/''' in d) = 0 then raise exception 'site_service_text is not the version this changes'; end if;
    d := replace(d, 'when ''email'' then ''Email (Resend)''', 'when ''email'' then ''Email (Resend)'' when ''site'' then ''Η σελίδα''');
    d := replace(d, 'else ''Δεν φεύγουν SMS.''', 'when ''site'' then ''Οι πελάτες δεν μπορούν να κλείσουν ραντεβού online.'' else ''Δεν φεύγουν SMS.''');
    d := replace(d, 'when ''sms'' then ''https://www.budgetsms.net/''', 'when ''sms'' then ''https://www.budgetsms.net/'' when ''site'' then ''https://emilynailbar.gr''');
    execute d;
  end if;
  d := pg_get_functiondef('salon_private.site_service_tell()'::regprocedure);
  if position('''site''' in d) = 0 then
    if position('now() - interval ''20 hours''' in d) = 0 then raise exception 'site_service_tell is not the version this changes'; end if;
    execute replace(d, 'now() - interval ''20 hours''', 'now() - (case when s.id = ''site'' then interval ''1 hour'' else interval ''20 hours'' end)');
  end if;
end $do$;

select cron.schedule('salon-site-watch', '*/5 * * * *', 'select salon_private.site_watch()');
