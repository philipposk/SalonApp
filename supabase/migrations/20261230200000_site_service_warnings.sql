-- Warns one person when a service the salon pays for or depends on is running out or has stopped.
-- Plain code: no AI, and nothing is called just to see if it works, except two balances read once a day.
--   claude, openrouter, voice   the website reports how its real calls went (site_service_report)
--   whatsapp                    Meta's delivery reports, plus refusals the website reports
--   email                       Resend writes how much of the quota is used on every answer we already get
--   sms                         BudgetSMS credit, once a day, only while SMS is switched on
-- One message when something changes, one reminder after 3 days, one when it works again.
-- By email; if email itself is the problem, on WhatsApp while that person's 24-hour window is open.

create table if not exists salon_private.site_service_to (
  id int primary key default 1 check (id = 1),
  email text,
  phone text          -- digits with country code
);
create table if not exists salon_private.site_services (
  id text primary key check (id in ('claude', 'openrouter', 'voice', 'whatsapp', 'email', 'sms')),
  down boolean not null default false,
  why text not null default 'other' check (why in ('money', 'key', 'quota', 'other')),
  fails int not null default 0,        -- in a row
  fail_from timestamptz,               -- the first of them
  fail_at timestamptz,                 -- the last of them
  low boolean not null default false,
  value numeric,                       -- what is left (openrouter $, sms €) or used (email today, whatsapp this month)
  read_at timestamptz,                 -- when the balance was last asked for
  request_id bigint,
  told text not null default 'ok' check (told in ('ok', 'low', 'down')),
  down_told_at timestamptz,
  low_told_at timestamptz,
  reminded boolean not null default false
);
insert into salon_private.site_services (id) values ('claude'), ('openrouter'), ('voice'), ('whatsapp'), ('email'), ('sms') on conflict do nothing;
create table if not exists salon_private.site_service_notes (
  id bigserial primary key,
  service text not null references salon_private.site_services(id),
  kind text not null check (kind in ('low', 'down', 'still', 'ok')),
  subject text not null,
  body text not null,
  at timestamptz not null default now(),
  next_at timestamptz not null default now(),
  tries int not null default 0,
  request_id bigint,
  sent_at timestamptz,
  via text
);
alter table salon_private.site_service_to enable row level security;
alter table salon_private.site_services enable row level security;
alter table salon_private.site_service_notes enable row level security;
revoke all on salon_private.site_service_to, salon_private.site_services, salon_private.site_service_notes from public, anon, authenticated;
revoke all on sequence salon_private.site_service_notes_id_seq from public, anon, authenticated;

-- How a call went. No money or a refused key counts at once; anything else after 3 failures in a row over 10 minutes.
create or replace function salon_private.site_service_mark(p_id text, p_ok boolean, p_why text default 'other') returns void
language plpgsql volatile security definer set search_path = pg_catalog as $$
begin
  if p_ok then
    update salon_private.site_services set down = false, fails = 0, fail_from = null where id = p_id and (down or fails > 0);
  else
    update salon_private.site_services s set fail_at = now(),
        fails = case when s.fail_at > now() - interval '1 day' then s.fails else 0 end + 1,
        fail_from = case when s.fail_at > now() - interval '1 day' then coalesce(s.fail_from, now()) else now() end,
        why = case when s.down and p_why = 'other' then s.why else p_why end
      where s.id = p_id;
    update salon_private.site_services s set down = true
      where s.id = p_id and not s.down and (p_why <> 'other' or (s.fails >= 3 and s.fail_from < now() - interval '10 minutes'));
  end if;
end $$;

-- From the website: how a real call went, or a balance it read.
create or replace function salon.site_service_report(p_secret text, p_id text, p_ok boolean, p_why text default 'other', p_value numeric default null) returns void
language plpgsql volatile security definer set search_path = pg_catalog as $$
begin
  if not salon_private.site_wa_ok(p_secret) then raise exception 'unauthorized'; end if;
  if p_id not in ('claude', 'openrouter', 'voice', 'whatsapp') or coalesce(p_why, '') not in ('money', 'key', 'other') then raise exception 'bad_value'; end if;
  if p_value is not null then
    update salon_private.site_services set value = p_value, low = p_value < 3 where id = p_id;
    p_ok := p_value > 0.02; p_why := 'money';
  end if;
  perform salon_private.site_service_mark(p_id, p_ok, p_why);
end $$;

-- Email, WhatsApp and SMS: read from what the database already has.
create or replace function salon_private.site_service_check() returns void
language plpgsql volatile security definer set search_path = pg_catalog as $$
declare d numeric; m numeric; t timestamptz; q boolean; k boolean; s salon_private.site_services; c record; v text;
begin
  -- Email. The numbers are for the whole Resend account, and only its free plan sends them (100 a day, 3,000 a month, UTC).
  select case when r.headers ->> 'x-resend-daily-quota' ~ '^\d+$' then (r.headers ->> 'x-resend-daily-quota')::numeric end,
         case when r.headers ->> 'x-resend-monthly-quota' ~ '^\d+$' then (r.headers ->> 'x-resend-monthly-quota')::numeric end, r.created into d, m, t
    from net._http_response r where r.headers ? 'x-resend-daily-quota' order by r.id desc limit 1;
  if (t at time zone 'UTC')::date is distinct from (now() at time zone 'UTC')::date then d := null; end if;
  q := coalesce(d >= 100, false) or exists (select 1 from salon.site_mail x where x.error like '%daily_quota_exceeded%' and x.channel = 'email' and x.superseded_at is null
    and (x.sent_at is null or x.status = 429) and x.created_at > now() - interval '2 days');
  k := exists (select 1 from salon.site_mail x where x.channel = 'email' and x.status in (401, 403) and x.sent_at > now() - interval '1 day'
    and not exists (select 1 from salon.site_mail y where y.channel = 'email' and y.status = 200 and y.sent_at > x.sent_at));
  update salon_private.site_services set value = d, low = coalesce(d >= 80, false) or coalesce(m >= 2700, false) where id = 'email';
  perform salon_private.site_service_mark('email', not (q or k), case when q then 'quota' else 'key' end);

  -- WhatsApp. 1,000 free replies a month; booking messages and briefs (templates) are charged apart from them.
  select count(*) into d from salon_private.site_wa_delivery w where w.status <> 'failed' and w.at >= date_trunc('month', now())
    and not exists (select 1 from salon.site_mail x where x.wa_id = w.wa_id);
  update salon_private.site_services set value = d, low = d >= 800 where id = 'whatsapp';
  select case when w.error ~ '^131042' then 'money' else 'key' end, w.at into v, t from salon_private.site_wa_delivery w
    where w.status = 'failed' and w.error ~ '^(190|368|131031|131042) ' and w.at > now() - interval '1 day' order by w.at desc limit 1;
  select * into s from salon_private.site_services where id = 'whatsapp';
  t := greatest(t, s.fail_at);
  if exists (select 1 from salon_private.site_wa_delivery w where w.status in ('delivered', 'read') and w.at > coalesce(t, '-infinity')) then
    perform salon_private.site_service_mark('whatsapp', true);
  elsif v is not null and not s.down then perform salon_private.site_service_mark('whatsapp', false, v); end if;

  -- SMS credit: "OK 12.34000". Asked once a day; the answer is there at the next run.
  select * into s from salon_private.site_services where id = 'sms';
  if s.request_id is not null then
    select r.status_code, r.content::text body into c from net._http_response r where r.id = s.request_id;
    if found then
      if c.status_code = 200 and c.body ~ '^OK [0-9]+(\.[0-9]+)?\s*$' then
        d := btrim(substr(c.body, 4))::numeric;
        update salon_private.site_services set value = d, low = d < 3 where id = 'sms';
        perform salon_private.site_service_mark('sms', d >= 0.10, 'money');
      elsif c.body like 'ERR%' then perform salon_private.site_service_mark('sms', false, 'key'); end if;
      update salon_private.site_services set request_id = null where id = 'sms';
    end if;
  end if;
  if coalesce((select data #> '{whatsapp,sms}' = 'true'::jsonb and data #> '{whatsapp,bookings}' = 'true'::jsonb from salon.site_settings where id = 1), false) then
    if s.read_at is null or s.read_at < now() - interval '23 hours' then
      select max(decrypted_secret) filter (where name = 'budgetsms_username') u, max(decrypted_secret) filter (where name = 'budgetsms_userid') i, max(decrypted_secret) filter (where name = 'budgetsms_handle') h
        into c from vault.decrypted_secrets where name like 'budgetsms%';
      if c.u is not null and c.i is not null and c.h is not null then
        update salon_private.site_services set read_at = now(), request_id = net.http_get(url := 'https://api.budgetsms.net/checkcredit/',
          params := jsonb_build_object('username', c.u, 'userid', c.i, 'handle', c.h)) where id = 'sms';
      end if;
    end if;
  else
    update salon_private.site_services set down = false, low = false, fails = 0, read_at = null, request_id = null, told = 'ok' where id = 'sms' and (down or low or read_at is not null);
  end if;
end $$;

create or replace function salon_private.site_service_text(s salon_private.site_services, p_kind text) returns table (subject text, body text)
language sql immutable set search_path = pg_catalog as $$
  with n as (select case s.id when 'claude' then 'Claude' when 'openrouter' then 'OpenRouter' when 'voice' then 'Ηχητικά στο WhatsApp'
      when 'whatsapp' then 'WhatsApp' when 'email' then 'Email (Resend)' else 'SMS (BudgetSMS)' end nm,
    case s.id when 'claude' then 'https://platform.claude.com/spending/billing' when 'openrouter' then 'https://openrouter.ai/settings/credits'
      when 'whatsapp' then 'https://business.facebook.com/wa/manage/home/' when 'email' then 'https://resend.com/settings/usage'
      when 'sms' then 'https://www.budgetsms.net/' end link)
  select case p_kind when 'low' then nm || ': τελειώνει' when 'down' then nm || ': σταμάτησε' when 'still' then nm || ': ακόμα δεν δουλεύει' else nm || ': δουλεύει ξανά' end,
  case p_kind when 'ok' then 'Όλα εντάξει, δεν χρειάζεται να κάνεις κάτι.'
  when 'low' then case s.id
    when 'openrouter' then 'Έμειναν ' || to_char(s.value, 'FM990.00') || ' δολάρια. Όταν τελειώσουν, τα ηχητικά στο WhatsApp θα παίρνουν πάλι την απάντηση «μόνο γραπτά μηνύματα» και δεν θα υπάρχει εφεδρεία αν πέσει το Claude.'
    when 'sms' then 'Έμειναν ' || to_char(s.value, 'FM990.00') || ' ευρώ. Όταν τελειώσουν, δεν θα φεύγουν SMS σε πελάτες που δεν έχουν ούτε email ούτε WhatsApp.'
    when 'whatsapp' then 'Στάλθηκαν ' || s.value::int || ' μηνύματα αυτόν τον μήνα. Τα πρώτα 1.000 είναι δωρεάν. Μετά, χωρίς κάρτα στο Meta, οι απαντήσεις δεν θα φτάνουν στους πελάτες. Με κάρτα, χρεώνονται.'
    else 'Πλησιάζει το όριο του δωρεάν πλάνου (100 email την ημέρα, 3.000 τον μήνα)' || coalesce(', σήμερα έφυγαν ' || s.value::int, '') || '. Αν το περάσει, τα email στους πελάτες θα καθυστερήσουν.' end
  else case s.why when 'money' then 'Τελείωσε το υπόλοιπο ή υπάρχει πρόβλημα με την πληρωμή. ' when 'key' then 'Δεν δέχεται το κλειδί μας ή ο λογαριασμός έχει περιορισμό. '
      when 'quota' then 'Συμπληρώθηκε το όριο email του δωρεάν πλάνου για σήμερα. ' else 'Οι τελευταίες προσπάθειες απέτυχαν όλες. ' end
    || case s.id when 'claude' then 'Οι βοηθοί στο WhatsApp απαντούν στο μεταξύ μέσω του OpenRouter.'
      when 'openrouter' then 'Τα ηχητικά στο WhatsApp παίρνουν την απάντηση «μόνο γραπτά μηνύματα» και δεν υπάρχει εφεδρεία αν πέσει το Claude.'
      when 'voice' then 'Όποιος στέλνει ηχητικό παίρνει την απάντηση «μόνο γραπτά μηνύματα». Τα γραπτά δουλεύουν κανονικά.'
      when 'whatsapp' then 'Οι απαντήσεις δεν φτάνουν στους πελάτες.'
      when 'email' then case when s.why = 'quota' then 'Όσα περιμένουν θα φύγουν μόνα τους μετά τις 2-3 τη νύχτα.' else 'Οι επιβεβαιώσεις των ραντεβού δεν φεύγουν με email.' end
      else 'Δεν φεύγουν SMS.' end end
  || case when p_kind <> 'ok' and link is not null then E'\n\n' || link else '' end from n
$$;

-- What is worth a message.
create or replace function salon_private.site_service_tell() returns void
language plpgsql volatile security definer set search_path = pg_catalog as $$
declare s salon_private.site_services; k text; x record;
begin
  for s in select * from salon_private.site_services for update loop
    k := null;
    if s.down then
      if s.told <> 'down' then
        if s.down_told_at is null or s.down_told_at < now() - interval '20 hours' then k := 'down'; end if;
      elsif not s.reminded and s.down_told_at < now() - interval '3 days' then k := 'still'; end if;
    elsif s.told = 'down' then k := 'ok';
    elsif s.low and s.told = 'ok' and (s.low_told_at is null or s.low_told_at < now() - interval '7 days') then k := 'low';
    elsif not s.low and s.told = 'low' then update salon_private.site_services set told = 'ok' where id = s.id; end if;
    continue when k is null;
    update salon_private.site_services set told = case k when 'ok' then case when s.low then 'low' else 'ok' end when 'low' then 'low' else 'down' end,
      reminded = k = 'still', down_told_at = case when k = 'down' then now() else down_told_at end, low_told_at = case when k = 'low' then now() else low_told_at end where id = s.id;
    -- Older news about the same service that never got out is replaced by this.
    delete from salon_private.site_service_notes n where n.service = s.id and n.sent_at is null and n.request_id is null;
    select * into x from salon_private.site_service_text(s, k);
    insert into salon_private.site_service_notes (service, kind, subject, body) values (s.id, k, x.subject, x.body);
  end loop;
end $$;

-- Notes that email can't take now, if WhatsApp can (Meta allows free text for 24 hours after the person's last message).
create or replace function salon_private.site_service_wa() returns table (id bigint, phone text, body text)
language sql stable security definer set search_path = pg_catalog as $$
  select n.id, t.phone, n.subject || E'\n\n' || n.body from salon_private.site_service_notes n, salon_private.site_service_to t
  where n.sent_at is null and n.request_id is null and n.tries between 1 and 99 and n.at > now() - interval '3 days' and t.phone is not null and n.service <> 'whatsapp'
    and (exists (select 1 from salon.site_wa_log l where l.phone = t.phone and l.role = 'user' and l.created_at > now() - interval '23 hours')
      or exists (select 1 from salon_private.site_wa_chat_log l where l.phone = t.phone and l.role = 'user' and l.created_at > now() - interval '23 hours'))
$$;

-- Runs every 5 minutes from pg_cron.
create or replace function salon_private.site_service_tick() returns void
language plpgsql volatile security definer set search_path = pg_catalog as $$
declare v_to text := (select email from salon_private.site_service_to where id = 1); v_key text; n record;
begin
  perform salon_private.site_service_check();
  if v_to is null and (select phone from salon_private.site_service_to where id = 1) is null then return; end if;
  perform salon_private.site_service_tell();
  update salon_private.site_service_notes x set request_id = null, sent_at = case when r.status_code between 200 and 299 then now() end,
      via = case when r.status_code between 200 and 299 then 'email' end, next_at = now() + interval '1 hour'
    from net._http_response r where r.id = x.request_id and x.sent_at is null;
  -- no answer at all after an hour: it may have gone out, so not again
  update salon_private.site_service_notes x set request_id = null, sent_at = now(), via = 'email?' where x.request_id is not null and x.sent_at is null and x.next_at < now() - interval '1 hour';
  select decrypted_secret into v_key from vault.decrypted_secrets where name = 'resend_api_key';
  if v_to is not null and v_key is not null then
    for n in select x.* from salon_private.site_service_notes x where x.sent_at is null and x.request_id is null and x.next_at <= now() and x.tries < 72 order by x.id for update skip locked loop
      update salon_private.site_service_notes set tries = tries + 1, next_at = now(), request_id = net.http_post(url := 'https://api.resend.com/emails',
        headers := jsonb_build_object('Authorization', 'Bearer ' || v_key, 'Content-Type', 'application/json'),
        body := jsonb_build_object('from', salon_private.site_mail_cfg() ->> 'from', 'to', jsonb_build_array(v_to), 'subject', n.subject, 'text', n.body)) where id = n.id;
    end loop;
  end if;
  -- The website reads the OpenRouter credit (once a day) and sends what email couldn't.
  if exists (select 1 from salon_private.site_service_wa()) or exists (select 1 from salon_private.site_services where id = 'openrouter' and (read_at is null or read_at < now() - interval '23 hours')) then
    perform net.http_post(url := (salon_private.site_mail_cfg() ->> 'site') || '/api/services', body := '{}'::jsonb, headers := '{"Content-Type":"application/json"}'::jsonb, timeout_milliseconds := 20000);
  end if;
  delete from salon_private.site_service_notes where at < now() - interval '90 days';
end $$;

-- Each thing is handed to the website once.
create or replace function salon.site_service_claim(p_secret text) returns jsonb
language plpgsql volatile security definer set search_path = pg_catalog as $$
declare j jsonb; v_check boolean;
begin
  if not salon_private.site_wa_ok(p_secret) then raise exception 'unauthorized'; end if;
  perform pg_advisory_xact_lock(hashtext('salon-service-claim'));
  update salon_private.site_services set read_at = now() where id = 'openrouter' and (read_at is null or read_at < now() - interval '23 hours');
  v_check := found;
  with w as materialized (select * from salon_private.site_service_wa()),
  u as (update salon_private.site_service_notes n set sent_at = now(), via = 'whatsapp' from w where n.id = w.id)
  select coalesce(jsonb_agg(jsonb_build_object('id', w.id, 'phone', w.phone, 'body', w.body)), '[]'::jsonb) into j from w;
  return jsonb_build_object('openrouter', v_check, 'notes', j);
end $$;
-- WhatsApp didn't take it: back to email, and not to WhatsApp again.
create or replace function salon.site_service_unsent(p_secret text, p_id bigint) returns void
language plpgsql volatile security definer set search_path = pg_catalog as $$
begin
  if not salon_private.site_wa_ok(p_secret) then raise exception 'unauthorized'; end if;
  update salon_private.site_service_notes set sent_at = null, via = null, next_at = now() + interval '1 hour', at = now() - interval '3 days' where id = p_id and via = 'whatsapp';
end $$;

revoke execute on function salon_private.site_service_mark(text, boolean, text), salon_private.site_service_check(), salon_private.site_service_text(salon_private.site_services, text),
  salon_private.site_service_tell(), salon_private.site_service_wa(), salon_private.site_service_tick() from public, anon, authenticated;
revoke execute on function salon.site_service_report(text, text, boolean, text, numeric), salon.site_service_claim(text), salon.site_service_unsent(text, bigint) from public;
grant execute on function salon.site_service_report(text, text, boolean, text, numeric), salon.site_service_claim(text), salon.site_service_unsent(text, bigint) to anon, authenticated;
select cron.schedule('salon-services', '*/5 * * * *', 'select salon_private.site_service_tick()');
