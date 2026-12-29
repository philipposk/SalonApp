-- SMS as the last resort for booking messages: only when the client gave no email and WhatsApp reported that
-- the number can't get its message (error 131026: usually no WhatsApp on that phone). Sent by BudgetSMS
-- (prepaid, about €0.047 a part to Greek mobiles, sender name instead of a number).
-- Off until an admin turns it on (Admin > WhatsApp, site_settings.data.whatsapp.sms). It needs credit there and
-- the Vault secrets budgetsms_username, budgetsms_userid, budgetsms_handle.
--
-- Greek small letters allow 70 characters per part. Capitals fit the plain SMS alphabet (Latin A for Α, and so
-- on; Greek Γ Δ Θ Λ Ξ Π Σ Φ Ψ Ω are in it), which allows 160: the whole message with its link is one part.

create table if not exists salon_private.site_short_links (
  code text primary key,
  booking_id uuid not null unique references salon.site_bookings(id) on delete cascade
);
create table if not exists salon_private.site_sms (
  mail_id bigint primary key references salon.site_mail(id) on delete cascade, -- the WhatsApp message it replaces; goes with it after 90 days
  to_phone text not null,
  body text not null,
  send_after timestamptz not null default now(),
  sent_at timestamptz,
  attempts int not null default 0,
  request_id bigint,
  ok boolean,                -- BudgetSMS took it / refused it; null while waiting, or if it never answered
  error text,
  created_at timestamptz not null default now()
);
alter table salon_private.site_short_links enable row level security;
alter table salon_private.site_sms enable row level security;

-- Text in the plain SMS alphabet, Greek in capitals. Anything else is left out.
create or replace function salon_private.site_sms_plain(p text) returns text
language sql immutable set search_path = pg_catalog as $$
  select regexp_replace(translate(coalesce(p, ''),
    'αάΑΆβΒγΓδΔεέΕΈζΖηήΗΉθΘιίϊΐΙΊΪκΚλΛμΜνΝξΞοόΟΌπΠρΡσςΣτΤυύϋΰΥΎΫφΦχΧψΨωώΩΏ',
    'AAAABBΓΓΔΔEEEEZZHHHHΘΘIIIIIIIKKΛΛMMNNΞΞOOOOΠΠPPΣΣΣTTYYYYYYYΦΦXXΨΨΩΩΩΩ'), '[^A-Za-z0-9ΓΔΘΛΞΠΣΦΨΩ .,:;/!?()+-]', '', 'g')
$$;

-- A short link to the change page: /m/ and 10 letters or digits that can't be guessed (32^10).
create or replace function salon_private.site_short_code(p_booking uuid) returns text
language plpgsql volatile security definer set search_path = pg_catalog as $$
declare v text; r bytea;
begin
  select l.code into v from salon_private.site_short_links l where l.booking_id = p_booking;
  if v is not null then return v; end if;
  r := extensions.gen_random_bytes(10);
  select string_agg(substr('abcdefghjkmnpqrstuvwxyz23456789w', 1 + get_byte(r, i) % 32, 1), '' order by i) into v from generate_series(0, 9) i;
  insert into salon_private.site_short_links (code, booking_id) values (v, p_booking);
  return v;
end $$;

create or replace function salon.site_short_link(p_code text) returns jsonb
language sql stable security definer set search_path = pg_catalog as $$
  select jsonb_build_object('id', b.id, 'token', b.manage_token) from salon_private.site_short_links l join salon.site_bookings b on b.id = l.booking_id where l.code = p_code
$$;

create or replace function salon_private.site_sms_text(b salon.site_bookings, p_kind text) returns text
language plpgsql volatile security definer set search_path = pg_catalog as $$
declare v_first text := left(salon_private.site_sms_plain(substring(btrim(b.customer_name) from '^[^ -]+')), 20);
  v_when text := salon_private.site_sms_plain(salon_private.site_when(b.starts_at, true)); v_site text := salon_private.site_mail_cfg() ->> 'site'; t text;
begin
  t := case p_kind when 'confirm' then 'το ραντεβού σου στο EMILY NAIL BAR έκλεισε: ' when 'moved' then 'το ραντεβού σου στο EMILY NAIL BAR άλλαξε: '
    when 'r24' then 'σε περιμένουμε στο EMILY NAIL BAR: ' when 'cancelled' then 'ακυρώθηκε το ραντεβού σου στο EMILY NAIL BAR: ' end;
  if t is null then return null; end if;
  return case when length(v_first) between 2 and 19 then upper(v_first) || ', ' else '' end || salon_private.site_sms_plain(t) || v_when || '. '
    || case when p_kind = 'cancelled' then salon_private.site_sms_plain('Νέα ώρα: ') || v_site || '/book'
       else salon_private.site_sms_plain('Αλλαγή ή ακύρωση: ') || v_site || '/m/' || salon_private.site_short_code(b.id) end;
end $$;

-- Runs every 5 minutes from pg_cron.
create or replace function salon_private.site_sms_flush() returns int
language plpgsql volatile security definer set search_path = pg_catalog as $$
declare c record; m record; n int := 0; v_left int;
  v_on boolean := coalesce((select data -> 'whatsapp' -> 'sms' = 'true'::jsonb and data -> 'whatsapp' -> 'bookings' = 'true'::jsonb from salon.site_settings where id = 1), false);
begin
  -- BudgetSMS answers "OK <id>" or "ERR <code>".
  update salon_private.site_sms x set ok = (r.status_code = 200 and coalesce(r.content::text, '') like 'OK%'), error = case when r.status_code = 200 and coalesce(r.content::text, '') like 'OK%' then null else left(coalesce(r.error_msg, r.content::text, 'no answer'), 200) end
    from net._http_response r where r.id = x.request_id and x.ok is null;
  -- A refused one (no credit, for example) was not sent: try again, 3 times at most. No answer: it may have gone out, so never again.
  update salon_private.site_sms x set sent_at = null, request_id = null, ok = null, send_after = now() + x.attempts * interval '20 minutes'
    where x.ok = false and x.error like 'ERR%' and x.attempts < 3;
  if not v_on then return 0; end if;

  insert into salon_private.site_sms (mail_id, to_phone, body)
    select w.id, w.to_phone, salon_private.site_sms_text(b, w.kind) from salon.site_mail w join salon.site_bookings b on b.id = w.booking_id
    where w.channel = 'whatsapp' and w.to_email = '' and w.status = 400 and w.error like '131026%' and w.delivered_at is null and w.superseded_at is null
      and w.kind in ('confirm', 'moved', 'r24', 'cancelled') and w.sent_at > now() - interval '6 hours' and w.to_phone ~ '^3069[0-9]{8}$'
      and not exists (select 1 from salon_private.site_sms s where s.mail_id = w.id);

  select max(decrypted_secret) filter (where name = 'budgetsms_username') u, max(decrypted_secret) filter (where name = 'budgetsms_userid') i, max(decrypted_secret) filter (where name = 'budgetsms_handle') h
    into c from vault.decrypted_secrets where name like 'budgetsms%';
  if c.u is null or c.i is null or c.h is null then return 0; end if;
  -- A ceiling on the cost: 100 a day and 1500 a month (about €70).
  select least(20, 100 - count(*) filter (where x.sent_at > now() - interval '1 day'), 1500 - count(*)) into v_left from salon_private.site_sms x where x.sent_at > now() - interval '30 days';
  if v_left <= 0 then return 0; end if;
  for m in select x.*, w.kind from salon_private.site_sms x join salon.site_mail w on w.id = x.mail_id join salon.site_bookings b on b.id = w.booking_id
      where x.sent_at is null and x.attempts < 3 and x.send_after <= now() and x.created_at > now() - interval '6 hours' and b.starts_at > now()
        and (b.status = 'confirmed' or w.kind = 'cancelled') and w.superseded_at is null
      order by x.mail_id limit v_left for update of x skip locked loop
    update salon_private.site_sms x set sent_at = now(), attempts = x.attempts + 1, error = null, request_id = net.http_get(
      url := 'https://api.budgetsms.net/sendsms/',
      params := jsonb_build_object('username', c.u, 'userid', c.i, 'handle', c.h, 'from', 'EmilyNails', 'to', m.to_phone, 'msg', m.body, 'customid', 'emily-' || m.mail_id || '-' || (m.attempts + 1)))
      where x.mail_id = m.mail_id;
    n := n + 1;
  end loop;
  return n;
end $$;
select cron.schedule('salon-sms', '*/5 * * * *', 'select salon_private.site_sms_flush()');

-- As before, but a client who got the SMS is not on the "call them" list.
create or replace function salon.site_wa_notify_failed() returns jsonb
language plpgsql stable security definer set search_path = pg_catalog as $$
begin
  if salon.site_is_admin() is not true then raise exception 'not_admin'; end if;
  return coalesce((select jsonb_agg(jsonb_build_object('id', x.id, 'kind', x.kind, 'name', x.customer_name, 'phone', x.to_phone, 'starts_at', x.starts_at) order by x.starts_at)
    from (select distinct on (b.id) m.id, m.kind, m.status, m.to_phone, b.customer_name, b.starts_at from salon.site_mail m join salon.site_bookings b on b.id = m.booking_id
      where m.channel = 'whatsapp' and m.to_email = '' and m.superseded_at is null and m.sent_at > now() - interval '30 days' and m.attempts > 0 and b.starts_at > now()
        and (b.status = 'confirmed' or m.kind = 'cancelled')
      order by b.id, m.id desc) x where x.status >= 400
        and not exists (select 1 from salon_private.site_sms s where s.mail_id = x.id and s.ok)), '[]'::jsonb);
end $$;

revoke all on salon_private.site_short_links, salon_private.site_sms from public, anon, authenticated;
revoke execute on function salon_private.site_sms_plain(text), salon_private.site_short_code(uuid), salon_private.site_sms_text(salon.site_bookings, text), salon_private.site_sms_flush() from public, anon, authenticated;
revoke execute on function salon.site_short_link(text) from public;
grant execute on function salon.site_short_link(text) to anon, authenticated;
