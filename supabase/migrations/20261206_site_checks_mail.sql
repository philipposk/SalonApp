-- Booking checks, marked deal times, and booking emails (confirmation, reminders, salon alerts).

-- ---------- 1. Deals on marked times ----------
-- slots: [{"d":"2026-12-09","f":"10:00","t":"12:00"}, ...]. When a deal has any, it applies only inside them
-- and its days/times rule is ignored.
alter table salon.site_deals add column if not exists slots jsonb not null default '[]'::jsonb;

create or replace function salon.site_deal_for(p_member uuid, p_starts timestamptz, p_service_ids text[], p_skip uuid default null)
returns table (deal_id uuid, discount numeric)
language plpgsql stable security definer set search_path = salon, public, extensions as $$
declare v_local timestamp := p_starts at time zone 'Europe/Athens'; d site_deals; v_base numeric; v_best numeric := 0; v_id uuid; v_n int;
begin
  for d in select * from site_deals x where x.active
      and (x.valid_from is null or v_local::date >= x.valid_from) and (x.valid_to is null or v_local::date <= x.valid_to)
      and (
        (jsonb_array_length(x.slots) = 0
          and (cardinality(x.days) = 0 or extract(dow from v_local)::int = any(x.days))
          and (x.from_time is null or v_local::time >= x.from_time) and (x.to_time is null or v_local::time < x.to_time))
        or exists (select 1 from jsonb_array_elements(x.slots) s
          where (s ->> 'd')::date = v_local::date and v_local::time >= (s ->> 'f')::time and v_local::time < (s ->> 't')::time)
      )
      and (not x.members_only or p_member is not null)
  loop
    if d.group_min > 1 then
      if p_member is null then continue; end if;
      select count(distinct b.member_id) into v_n from site_bookings b
        where b.status = 'confirmed' and b.member_id in (select site_scope(p_member)) and b.member_id <> p_member
          and (b.starts_at at time zone 'Europe/Athens')::date = v_local::date and (p_skip is null or b.id <> p_skip);
      if v_n + 1 < d.group_min then continue; end if;
    end if;
    select coalesce(sum(s.price), 0) into v_base from site_services s
      where s.id = any(p_service_ids) and (cardinality(d.service_ids) = 0 or s.id = any(d.service_ids));
    if round(v_base * d.percent / 100.0, 2) > v_best then v_best := round(v_base * d.percent / 100.0, 2); v_id := d.id; end if;
  end loop;
  if v_id is not null then return query select v_id, v_best; end if;
end $$;

-- Quiet hours become marked times. Pre-marked: Tuesday to Thursday 10:00-14:00 for the next two weeks; the owner edits them.
update salon.site_deals set
  body = 'Σημειωμένες ώρες, για τα μέλη.', body_en = 'Marked times, for members.',
  slots = (select coalesce(jsonb_agg(jsonb_build_object('d', to_char(g, 'YYYY-MM-DD'), 'f', '10:00', 't', '14:00') order by g), '[]'::jsonb)
           from generate_series((now() at time zone 'Europe/Athens')::date, (now() at time zone 'Europe/Athens')::date + 13, interval '1 day') g
           where extract(dow from g) in (2, 3, 4))
where id = '00000000-0000-4000-8000-000000000001' and jsonb_array_length(slots) = 0;

-- Internal helpers live in a schema the website API does not expose.
create schema if not exists salon_private;

-- ---------- 2. Checks on what was picked ----------
-- Same rules the booking page shows as hints (site/src/lib/checks.ts). Saved on the booking for the salon to see.
alter table salon.site_bookings add column if not exists flags text[] not null default '{}';

create or replace function salon_private.site_booking_flags(p_service_ids text[], p_phone text, p_starts timestamptz, p_id uuid)
returns text[] language plpgsql stable security definer set search_path = salon, public, extensions as $$
declare f text[] := '{}'; c record; key text := right(regexp_replace(coalesce(p_phone, ''), '[^0-9]', '', 'g'), 10);
  colour text[] := array['manicure','gel-nails','gel-reinforced','builder','extensions-fill','acrylic-nails','pedicure','pedi-gel'];
begin
  for c in select s.category, count(*) n from site_services s where s.id = any(p_service_ids) and s.category <> 'Extra' group by s.category loop
    if c.n > 1 then f := f || case c.category when 'Μανικιούρ' then 'two_mani' when 'Πεντικιούρ' then 'two_pedi' else 'two_same' end; end if;
  end loop;
  if p_service_ids && array['french-ombre','nail-art'] and not (p_service_ids && colour) then f := f || 'extra_no_colour'::text; end if;
  if p_service_ids @> array['gel-removal','gel-removal-cut'] then f := f || 'two_removals'::text; end if;
  if p_service_ids @> array['extensions-removal','extensions-fill'] then f := f || 'remove_and_fill'::text; end if;
  if key <> '' and exists (select 1 from site_bookings b where b.status = 'confirmed' and b.id <> coalesce(p_id, '00000000-0000-0000-0000-000000000000'::uuid)
      and right(regexp_replace(b.customer_phone, '[^0-9]', '', 'g'), 10) = key
      and (b.starts_at at time zone 'Europe/Athens')::date = (p_starts at time zone 'Europe/Athens')::date) then
    f := f || 'same_day'::text;
  end if;
  return f;
end $$;

create or replace function salon.site_bookings_flags() returns trigger
language plpgsql security definer set search_path = salon, public, extensions as $$
begin
  new.flags := salon_private.site_booking_flags(new.service_ids, new.customer_phone, new.starts_at, new.id);
  return new;
end $$;
create or replace trigger site_bookings_zflags before insert on salon.site_bookings for each row execute function salon.site_bookings_flags();

-- ---------- 3. Emails ----------
-- Sent through Resend from the database (pg_net), with the API key in Vault as 'resend_api_key'.
-- Switches in site_settings.data.mail: client (confirmation + reminders), salon (new/cancelled booking alerts), from.
create table if not exists salon.site_mail (
  id bigserial primary key,
  booking_id uuid references salon.site_bookings(id) on delete cascade,
  kind text not null,          -- confirm, moved, r24, r2, cancelled, salon_new, salon_moved, salon_cancel
  to_email text not null,
  subject text not null,
  html text not null,
  send_after timestamptz not null default now(),
  sent_at timestamptz,
  request_id bigint,
  status int,
  error text,
  created_at timestamptz not null default now()
);
create index if not exists site_mail_due on salon.site_mail (send_after) where sent_at is null;
alter table salon.site_mail enable row level security;
create policy "mail admin read" on salon.site_mail for select using (salon.site_is_admin());
grant select on salon.site_mail to authenticated;
grant all on salon.site_mail to service_role;

create or replace function salon_private.site_mail_cfg() returns jsonb language sql stable security definer set search_path = salon, public as $$
  select jsonb_build_object('client', true, 'salon', true, 'from', 'Emily Nail Bar <noreply@6x7.gr>', 'site', 'https://emily.6x7.dk')
    || coalesce((select data -> 'mail' from site_settings where id = 1), '{}'::jsonb)
$$;

create or replace function salon_private.site_html(p text) returns text language sql immutable as $$
  select replace(replace(replace(replace(coalesce(p, ''), '&', '&amp;'), '<', '&lt;'), '>', '&gt;'), '"', '&quot;')
$$;

-- "Τρίτη 9 Δεκεμβρίου, 10:00" in Athens time.
create or replace function salon_private.site_when(p timestamptz, p_short boolean default false) returns text language sql immutable as $$
  select case when p_short
    then (array['Κυρ','Δευ','Τρι','Τετ','Πεμ','Παρ','Σαβ'])[extract(dow from l)::int + 1] || ' ' || extract(day from l)::int || ' '
      || (array['Ιαν','Φεβ','Μαρ','Απρ','Μαΐ','Ιουν','Ιουλ','Αυγ','Σεπ','Οκτ','Νοε','Δεκ'])[extract(month from l)::int]
    else (array['Κυριακή','Δευτέρα','Τρίτη','Τετάρτη','Πέμπτη','Παρασκευή','Σάββατο'])[extract(dow from l)::int + 1] || ' ' || extract(day from l)::int || ' '
      || (array['Ιανουαρίου','Φεβρουαρίου','Μαρτίου','Απριλίου','Μαΐου','Ιουνίου','Ιουλίου','Αυγούστου','Σεπτεμβρίου','Οκτωβρίου','Νοεμβρίου','Δεκεμβρίου'])[extract(month from l)::int]
    end || ', ' || to_char(l, 'HH24:MI')
  from (select p at time zone 'Europe/Athens' as l) x
$$;

create or replace function salon_private.site_flag_text(f text) returns text language sql immutable as $$
  select case f when 'two_mani' then 'Δύο μανικιούρ μαζί' when 'two_pedi' then 'Δύο πεντικιούρ μαζί' when 'two_same' then 'Δύο υπηρεσίες ίδιου είδους'
    when 'extra_no_colour' then 'Γαλλικό ή σχέδια χωρίς βαφή' when 'two_removals' then 'Δύο αφαιρέσεις ημιμόνιμου'
    when 'remove_and_fill' then 'Αφαίρεση και συντήρηση τεχνητών μαζί' when 'same_day' then 'Δεύτερο ραντεβού την ίδια μέρα' else f end
$$;

-- Builds and queues the emails for one booking event.
create or replace function salon_private.site_mail_queue(b salon.site_bookings, p_event text)
returns void language plpgsql security definer set search_path = salon, public, extensions as $$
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

  if (cfg ->> 'salon')::boolean and p_event <> 'cancelled_by_salon' then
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
end $$;

-- Sends what is due. Runs from the booking triggers (sends on commit) and every 5 minutes from pg_cron.
create or replace function salon_private.site_mail_flush() returns int
language plpgsql security definer set search_path = salon, public, extensions as $$
declare v_key text; m record; n int := 0; v_from text := salon_private.site_mail_cfg() ->> 'from';
begin
  -- Results of earlier sends.
  update site_mail x set status = r.status_code, error = case when r.status_code between 200 and 299 then null else left(coalesce(r.error_msg, r.content::text), 300) end
    from net._http_response r where r.id = x.request_id and x.status is null;
  -- Reminders for visits that were cancelled, moved or have passed are not sent.
  update site_mail x set sent_at = now(), error = 'skipped'
    where x.sent_at is null and x.kind in ('r24', 'r2', 'confirm', 'moved')
      and (not exists (select 1 from site_bookings b where b.id = x.booking_id and b.status = 'confirmed' and b.starts_at > now()));
  select decrypted_secret into v_key from vault.decrypted_secrets where name = 'resend_api_key';
  if v_key is null then return 0; end if;
  for m in select * from site_mail where sent_at is null and send_after <= now() order by id limit 40 for update skip locked loop
    update site_mail set sent_at = now(), request_id = net.http_post(
      url := 'https://api.resend.com/emails',
      headers := jsonb_build_object('Authorization', 'Bearer ' || v_key, 'Content-Type', 'application/json'),
      body := jsonb_build_object('from', v_from, 'to', jsonb_build_array(m.to_email), 'subject', m.subject, 'html', m.html)
    ) where id = m.id;
    n := n + 1;
  end loop;
  return n;
end $$;

create or replace function salon.site_bookings_mail() returns trigger
language plpgsql security definer set search_path = salon, public, extensions as $$
declare moving boolean := coalesce(current_setting('salon.rescheduling', true), '') = '1';
begin
  if tg_op = 'INSERT' then
    if new.status = 'confirmed' then perform salon_private.site_mail_queue(new, case when moving then 'moved' else 'new' end); end if;
  elsif old.status = 'confirmed' and new.status = 'cancelled' and not moving then
    -- Cancelled by the team: tell the client. Cancelled by the client (manage link): tell the salon.
    perform salon_private.site_mail_queue(new, case when site_is_staff() then 'cancelled_by_salon' else 'cancelled' end);
  end if;
  begin perform salon_private.site_mail_flush(); exception when others then null; end;
  return null;
end $$;
create or replace trigger site_bookings_mail after insert or update of status on salon.site_bookings for each row execute function salon.site_bookings_mail();

-- Moving a booking: mark it before the old one is cancelled, so the move sends one "new time" email, not a cancellation.
create or replace function salon.site_reschedule(p_id uuid, p_token text, p_staff_id text, p_starts_at timestamptz)
returns table (id uuid, staff_id text, staff_name text, starts_at timestamptz, ends_at timestamptz, token text)
language plpgsql security definer set search_path = salon, public, extensions as $$
#variable_conflict use_column
declare v_old site_bookings;
begin
  select * into v_old from site_bookings b where b.id = p_id and b.manage_token = p_token and b.status = 'confirmed' for update;
  if v_old.id is null then raise exception 'not_found'; end if;
  if exists (select 1 from unnest(v_old.service_ids) s(sid) where not exists (select 1 from site_services x where x.id = s.sid and x.active)) then
    raise exception 'not_found';
  end if;
  perform set_config('salon.rescheduling', '1', true);
  perform set_config('salon.member', coalesce(v_old.member_id::text, ''), true);
  update site_bookings b set status = 'cancelled' where b.id = v_old.id;
  return query select * from site_book(v_old.service_ids, p_staff_id, p_starts_at, v_old.customer_name, v_old.customer_phone, v_old.customer_email, v_old.notes);
end $$;

create or replace function salon.site_bookings_member() returns trigger
language plpgsql security definer set search_path = salon, public, extensions as $$
declare v_deal record;
begin
  if not (site_club_cfg() ->> 'enabled')::boolean then return new; end if;
  if new.member_id is null and auth.uid() is not null and not site_is_staff()
     and exists (select 1 from site_members where id = auth.uid()) then
    new.member_id := auth.uid();
  end if;
  -- A moved booking keeps its club member, so the deal is worked out again for the new time.
  if new.member_id is null and current_setting('salon.rescheduling', true) = '1' and coalesce(current_setting('salon.member', true), '') <> '' then
    new.member_id := current_setting('salon.member', true)::uuid;
  end if;
  if new.deal_id is null then
    select * into v_deal from site_deal_for(new.member_id, new.starts_at, new.service_ids);
    if v_deal.deal_id is not null then new.deal_id := v_deal.deal_id; new.discount := v_deal.discount; end if;
  end if;
  return new;
end $$;

select cron.schedule('salon-mail', '*/5 * * * *', 'select salon_private.site_mail_flush()');
