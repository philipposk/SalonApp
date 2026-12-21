-- SMS reminder to clients the day before, sent through BudgetSMS (budgetsms.net, prepaid, ~€0.047 per SMS to Greece,
-- sender name instead of a number, no registration). One short Greek text = 1 SMS (70 characters), so no link in it.
-- Nothing is sent until the Vault secrets exist: 'budgetsms_username', 'budgetsms_userid', 'budgetsms_handle'.
-- Settings: site_settings.data.sms.client (default on), data.sms.from (sender name, default 'EmilyNails', max 11 characters).
create table if not exists salon.site_sms (
  id bigserial primary key,
  booking_id uuid references salon.site_bookings(id) on delete cascade,
  kind text not null,          -- r24, test
  to_phone text not null,
  body text not null,
  send_after timestamptz not null default now(),
  sent_at timestamptz,
  attempts int not null default 0,
  request_id bigint,
  status int,
  error text,
  created_at timestamptz not null default now()
);
create index if not exists site_sms_due on salon.site_sms (send_after) where sent_at is null;
alter table salon.site_sms enable row level security;
create policy "sms admin read" on salon.site_sms for select using (salon.site_is_admin());
grant select on salon.site_sms to authenticated;
grant all on salon.site_sms to service_role;

-- Greek mobiles typed as 69xxxxxxxx get +30; anything starting with + or 00 is kept as international.
create or replace function salon_private.site_sms_phone(p text) returns text language sql immutable as $$
  select case
    -- Greek numbers: mobiles (69...) only, never landlines.
    when d ~ '^69[0-9]{8}$' then '+30' || d
    when d ~ '^(00)?3069[0-9]{8}$' then '+' || regexp_replace(d, '^00', '')
    when d ~ '^(00)?30' then null
    when d ~ '^00[1-9][0-9]{6,14}$' then '+' || substr(d, 3)
    when coalesce(p, '') ~ '^\s*\+' and d ~ '^[1-9][0-9]{6,14}$' then '+' || d
    else null end
  from (select regexp_replace(coalesce(p, ''), '[^0-9]', '', 'g') d) x
$$;

create or replace function salon_private.site_sms_text(b salon.site_bookings) returns text language sql stable security definer set search_path = salon, public as $$
  -- Under 70 characters so it is billed as one SMS.
  select 'Emily Nail Bar: Σας περιμένουμε αύριο στις ' || to_char(b.starts_at at time zone 'Europe/Athens', 'HH24:MI') || '. Ευχαριστούμε!'
$$;

create or replace function salon_private.site_sms_queue(b salon.site_bookings) returns void
language plpgsql security definer set search_path = salon, public, extensions as $$
declare v_on boolean := coalesce(((select data from site_settings where id = 1) -> 'sms' ->> 'client')::boolean, true);
  v_to text := salon_private.site_sms_phone(b.customer_phone);
begin
  if not v_on or v_to is null then return; end if;
  if b.starts_at - now() > interval '24 hours' then
    insert into site_sms (booking_id, kind, to_phone, body, send_after)
    values (b.id, 'r24', v_to, salon_private.site_sms_text(b), b.starts_at - interval '24 hours');
  end if;
end $$;

-- Sends what is due. Runs every 5 minutes from pg_cron.
create or replace function salon_private.site_sms_flush() returns int
language plpgsql security definer set search_path = salon, public, extensions as $$
declare v_user text; v_uid text; v_handle text; m record; n int := 0; v_left int;
  v_on boolean := coalesce(((select data from site_settings where id = 1) -> 'sms' ->> 'client')::boolean, true);
  v_from text := left(coalesce(nullif((select data from site_settings where id = 1) -> 'sms' ->> 'from', ''), 'EmilyNails'), 11);
begin
  -- The queue holds a copy of the phone number: keep it only 30 days.
  delete from site_sms where created_at < now() - interval '30 days';
  -- Results of earlier sends: BudgetSMS answers "OK <id>" or "ERR <code>".
  update site_sms x set status = r.status_code,
      error = case when r.status_code between 200 and 299 and coalesce(r.content, '') like 'OK%' then null else left(coalesce(r.error_msg, r.content, 'no answer'), 300) end
    from net._http_response r where r.id = x.request_id and x.status is null;
  -- A send BudgetSMS refused ("ERR ...", e.g. no credit) or that failed before reaching it (HTTP error)
  -- is tried again, up to 3 times, 20 minutes apart. A refused send was not delivered, so this cannot duplicate.
  update site_sms set sent_at = null, request_id = null, status = null, send_after = greatest(send_after, now() + attempts * interval '20 minutes')
    where sent_at is not null and status is not null and error is not null and error <> 'skipped' and attempts < 3
      and (error like 'ERR%' or status not between 200 and 299);
  -- A request with no answer may still have been delivered: it is marked, never resent.
  update site_sms x set error = 'no answer'
    where x.sent_at < now() - interval '10 minutes' and x.status is null and x.request_id is not null and x.error is null
      and not exists (select 1 from net._http_response r where r.id = x.request_id);
  -- Reminders for visits that were cancelled, moved or have passed are not sent,
  -- nor a "tomorrow" text that is more than 6 hours late.
  update site_sms x set sent_at = now(), error = 'skipped'
    where x.sent_at is null and x.kind in ('r24', 'r2')
      and (x.send_after < now() - interval '6 hours'
        or not exists (select 1 from site_bookings b where b.id = x.booking_id and b.status = 'confirmed' and b.starts_at > now()
          -- "Tomorrow" must still be true on the Athens calendar.
          and (x.kind <> 'r24' or x.send_after > now() or (b.starts_at at time zone 'Europe/Athens')::date = (now() at time zone 'Europe/Athens')::date + 1)));
  if not v_on then return 0; end if;
  select decrypted_secret into v_user from vault.decrypted_secrets where name = 'budgetsms_username';
  select decrypted_secret into v_uid from vault.decrypted_secrets where name = 'budgetsms_userid';
  select decrypted_secret into v_handle from vault.decrypted_secrets where name = 'budgetsms_handle';
  if v_user is null or v_uid is null or v_handle is null then return 0; end if;
  -- Safety cap against a runaway loop.
  v_left := least(20, 200 - (select count(*) from site_sms where sent_at > now() - interval '24 hours' and request_id is not null)::int);
  if v_left <= 0 then return 0; end if;
  for m in select * from site_sms where sent_at is null and send_after <= now() and attempts < 3 order by id limit v_left for update skip locked loop
    update site_sms set sent_at = now(), attempts = attempts + 1, error = null, request_id = net.http_get(
      url := 'https://api.budgetsms.net/sendsms/',
      params := jsonb_build_object('username', v_user, 'userid', v_uid, 'handle', v_handle,
        'msg', m.body, 'from', v_from, 'to', ltrim(m.to_phone, '+'), 'customid', 'emily-' || m.id || '-' || (m.attempts + 1))
    ) where id = m.id;
    n := n + 1;
  end loop;
  return n;
end $$;

create or replace function salon.site_bookings_sms() returns trigger
language plpgsql security definer set search_path = salon, public, extensions as $$
begin
  if new.status = 'confirmed' then
    begin perform salon_private.site_sms_queue(new); exception when others then null; end;
  end if;
  return null;
end $$;
create or replace trigger site_bookings_sms after insert on salon.site_bookings for each row execute function salon.site_bookings_sms();

-- Bookings already in the diary get their reminder too.
insert into salon.site_sms (booking_id, kind, to_phone, body, send_after)
select b.id, 'r24', salon_private.site_sms_phone(b.customer_phone), salon_private.site_sms_text(b), b.starts_at - interval '24 hours'
from salon.site_bookings b
where b.status = 'confirmed' and b.starts_at > now() + interval '24 hours'
  and salon_private.site_sms_phone(b.customer_phone) is not null
  and not exists (select 1 from salon.site_sms x where x.booking_id = b.id and x.kind = 'r24');

select cron.schedule('salon-sms', '*/5 * * * *', 'select salon_private.site_sms_flush()');
