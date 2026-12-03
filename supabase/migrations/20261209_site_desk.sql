-- Front desk (tablet) and a light check against fake bookings.
set search_path = salon, public, extensions;

-- ---------- 1. Blocked time ----------
-- A team member's one-off time off is a site_bookings row with kind = 'block'. The overlap rule
-- and site_busy then keep the website from offering that time. No emails, deals, flags or stamps.
alter table salon.site_bookings add column if not exists kind text not null default 'booking' check (kind in ('booking', 'block'));

create or replace function salon.site_block_time(p_staff_id text, p_from timestamptz, p_to timestamptz, p_reason text default null)
returns uuid language plpgsql security definer set search_path = salon, public, extensions as $$
declare v_id uuid;
begin
  if not (site_is_admin() or (site_me()).id = p_staff_id) then raise exception 'forbidden'; end if;
  if p_to <= p_from or p_to - p_from > interval '24 hours' then raise exception 'bad_range'; end if;
  if not exists (select 1 from site_staff where id = p_staff_id and active) then raise exception 'not_found'; end if;
  begin
    insert into site_bookings (kind, staff_id, service_ids, service_names, starts_at, ends_at, customer_name, customer_phone, notes)
    values ('block', p_staff_id, '{}', 'Not available', p_from, p_to, 'Not available', '-', nullif(trim(coalesce(p_reason, '')), ''))
    returning id into v_id;
  exception when exclusion_violation then raise exception 'slot_taken';
  end;
  return v_id;
end $$;
revoke all on function salon.site_block_time(text, timestamptz, timestamptz, text) from public;
grant execute on function salon.site_block_time(text, timestamptz, timestamptz, text) to authenticated;

create or replace function salon.site_bookings_mail() returns trigger
language plpgsql security definer set search_path = salon, public, extensions as $$
declare moving boolean := coalesce(current_setting('salon.rescheduling', true), '') = '1';
begin
  if new.kind = 'block' then return null; end if;
  if tg_op = 'INSERT' then
    if new.status = 'confirmed' then perform salon_private.site_mail_queue(new, case when moving then 'moved' else 'new' end); end if;
  elsif old.status = 'confirmed' and new.status = 'cancelled' and not moving then
    -- Cancelled by the team: tell the client. Cancelled by the client (manage link): tell the salon.
    perform salon_private.site_mail_queue(new, case when site_is_staff() then 'cancelled_by_salon' else 'cancelled' end);
  end if;
  begin perform salon_private.site_mail_flush(); exception when others then null; end;
  return null;
end $$;

create or replace function salon.site_bookings_member() returns trigger
language plpgsql security definer set search_path = salon, public, extensions as $$
declare v_deal record;
begin
  if new.kind = 'block' then return new; end if;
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

-- ---------- 2. New clients ----------
-- A light check against fake bookings: a website booking from a phone number the salon has never
-- seen (no earlier booking that wasn't cancelled, and not a club member) is marked "new_client".
-- The salon calls once to confirm and taps "Called, OK" (which removes the mark).
-- Regular clients and bookings made by the team are never marked.
create or replace function salon.site_bookings_flags() returns trigger
language plpgsql security definer set search_path = salon, public, extensions as $$
declare key text := right(regexp_replace(coalesce(new.customer_phone, ''), '[^0-9]', '', 'g'), 10);
begin
  if new.kind = 'block' then return new; end if;
  new.flags := salon_private.site_booking_flags(new.service_ids, new.customer_phone, new.starts_at, new.id);
  if coalesce(current_setting('request.jwt.claims', true), '') <> '' and not site_is_staff()
     and new.member_id is null and key <> ''
     and not exists (select 1 from site_bookings b where b.id <> new.id and b.kind = 'booking' and b.status in ('confirmed', 'done')
       and right(regexp_replace(b.customer_phone, '[^0-9]', '', 'g'), 10) = key) then
    new.flags := new.flags || 'new_client'::text;
  end if;
  return new;
end $$;

create or replace function salon_private.site_flag_text(f text) returns text language sql immutable as $$
  select case f when 'two_mani' then 'Δύο μανικιούρ μαζί' when 'two_pedi' then 'Δύο πεντικιούρ μαζί' when 'two_same' then 'Δύο υπηρεσίες ίδιου είδους'
    when 'extra_no_colour' then 'Γαλλικό ή σχέδια χωρίς βαφή' when 'two_removals' then 'Δύο αφαιρέσεις ημιμόνιμου'
    when 'remove_and_fill' then 'Αφαίρεση και συντήρηση τεχνητών μαζί' when 'same_day' then 'Δεύτερο ραντεβού την ίδια μέρα'
    when 'new_client' then 'Νέα πελάτισσα: πάρτε ένα τηλέφωνο να επιβεβαιώσετε' else f end
$$;
