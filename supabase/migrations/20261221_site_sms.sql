-- SMS reminders to clients (the day before and 2 hours before), sent through textbee.dev
-- (an Android phone's SIM acts as the gateway, free up to 300 SMS a month).
-- Nothing is sent until the Vault secret 'textbee_api_key' exists ('textbee_device_id' is optional: picks the phone).
-- Switch: site_settings.data.sms.client (default on).
create table if not exists salon.site_sms (
  id bigserial primary key,
  booking_id uuid references salon.site_bookings(id) on delete cascade,
  kind text not null,          -- r24, r2, test
  to_phone text not null,
  body text not null,
  send_after timestamptz not null default now(),
  sent_at timestamptz,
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
    when d ~ '^00[1-9][0-9]{6,14}$' then '+' || substr(d, 3)
    when coalesce(p, '') ~ '^\s*\+' and d ~ '^[1-9][0-9]{6,14}$' then '+' || d
    when d ~ '^69[0-9]{8}$' then '+30' || d
    when d ~ '^3069[0-9]{8}$' then '+' || d
    else null end
  from (select regexp_replace(coalesce(p, ''), '[^0-9]', '', 'g') d) x
$$;

create or replace function salon_private.site_sms_queue(b salon.site_bookings) returns void
language plpgsql security definer set search_path = salon, public, extensions as $$
declare s jsonb := (select data from site_settings where id = 1);
  v_on boolean := coalesce((s -> 'sms' ->> 'client')::boolean, true);
  v_to text := salon_private.site_sms_phone(b.customer_phone);
  v_name text := coalesce(s ->> 'name', 'Emily Nail Bar');
  v_time text := to_char(b.starts_at at time zone 'Europe/Athens', 'HH24:MI');
  v_site text := salon_private.site_mail_cfg() ->> 'site';
  v_manage text := v_site || '/book/manage?id=' || b.id || '&token=' || coalesce(b.manage_token, '');
begin
  if not v_on or v_to is null then return; end if;
  if b.starts_at - now() > interval '26 hours' then
    insert into site_sms (booking_id, kind, to_phone, body, send_after) values (b.id, 'r24', v_to,
      v_name || ': Σας περιμένουμε αύριο στις ' || v_time || '. Αλλαγή/ακύρωση: ' || v_manage,
      b.starts_at - interval '24 hours');
  end if;
  if b.starts_at - now() > interval '4 hours' then
    insert into site_sms (booking_id, kind, to_phone, body, send_after) values (b.id, 'r2', v_to,
      v_name || ': Σας περιμένουμε σήμερα στις ' || v_time || '.', b.starts_at - interval '2 hours');
  end if;
end $$;

-- Sends what is due. Runs every 5 minutes from pg_cron.
create or replace function salon_private.site_sms_flush() returns int
language plpgsql security definer set search_path = salon, public, extensions as $$
declare v_key text; v_dev text; m record; n int := 0;
begin
  update site_sms x set status = r.status_code, error = case when r.status_code between 200 and 299 then null else left(coalesce(r.error_msg, r.content::text), 300) end
    from net._http_response r where r.id = x.request_id and x.status is null;
  -- Reminders for visits that were cancelled, moved or have passed are not sent.
  update site_sms x set sent_at = now(), error = 'skipped'
    where x.sent_at is null and x.kind in ('r24', 'r2')
      and not exists (select 1 from site_bookings b where b.id = x.booking_id and b.status = 'confirmed' and b.starts_at > now());
  select decrypted_secret into v_key from vault.decrypted_secrets where name = 'textbee_api_key';
  select decrypted_secret into v_dev from vault.decrypted_secrets where name = 'textbee_device_id';
  if v_key is null then return 0; end if;
  -- Free plan: 50 a day. Keep a margin.
  if (select count(*) from site_sms where sent_at > now() - interval '24 hours' and request_id is not null) >= 45 then return 0; end if;
  for m in select * from site_sms where sent_at is null and send_after <= now() order by id limit 10 for update skip locked loop
    update site_sms set sent_at = now(), request_id = net.http_post(
      url := 'https://api.textbee.dev/api/v1/gateway/send-sms',
      headers := jsonb_build_object('x-api-key', v_key, 'Content-Type', 'application/json'),
      body := jsonb_build_object('recipients', jsonb_build_array(m.to_phone), 'message', m.body)
        || case when v_dev is not null then jsonb_build_object('deviceId', v_dev) else '{}'::jsonb end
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

-- Bookings already in the diary get their reminders too.
insert into salon.site_sms (booking_id, kind, to_phone, body, send_after)
select b.id, k.kind, salon_private.site_sms_phone(b.customer_phone),
  coalesce((select data ->> 'name' from salon.site_settings where id = 1), 'Emily Nail Bar')
    || case k.kind when 'r24' then ': Σας περιμένουμε αύριο στις ' else ': Σας περιμένουμε σήμερα στις ' end
    || to_char(b.starts_at at time zone 'Europe/Athens', 'HH24:MI') || '.',
  b.starts_at - k.lead
from salon.site_bookings b
cross join (values ('r24', interval '24 hours'), ('r2', interval '2 hours')) k(kind, lead)
where b.status = 'confirmed' and b.starts_at - k.lead > now()
  and salon_private.site_sms_phone(b.customer_phone) is not null
  and not exists (select 1 from salon.site_sms x where x.booking_id = b.id and x.kind = k.kind);

select cron.schedule('salon-sms', '*/5 * * * *', 'select salon_private.site_sms_flush()');
