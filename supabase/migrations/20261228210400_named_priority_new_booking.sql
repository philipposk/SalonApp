begin;
set local lock_timeout='3s';
set local statement_timeout='20s';
-- Forward-only priority upgrade after both archived Dec28 hotfixes; do not replay history.
do $$ begin if (select md5(prosrc) from pg_proc where oid='salon.site_book(text[],text,timestamptz,text,text,text,text)'::regprocedure) is distinct from '466abb569eec4b29f7757a4c64a85670' then raise exception 'Unexpected installed definition: salon.site_book';end if;end $$;
do $$ begin if (select md5(prosrc) from pg_proc where oid='salon.site_admin_edit_booking(uuid,text,text,date,time,text[],text,text,text,text,boolean,numeric,numeric)'::regprocedure) is distinct from '7a094904d28fde0e23017bc59e786fbc' then raise exception 'Unexpected installed definition: salon.site_admin_edit_booking';end if;end $$;
do $$ begin if (select md5(prosrc) from pg_proc where oid='salon.site_bookings_guard()'::regprocedure) is distinct from 'f1e813f9edd96e4534ce4328a8c7d6f1' then raise exception 'Unexpected installed definition: salon.site_bookings_guard';end if;end $$;
do $$ begin if (select md5(prosrc) from pg_proc where oid='salon_private.site_mail_queue(salon.site_bookings,text)'::regprocedure) is distinct from 'b1630660aadfd14250799f8a4879ab20' then raise exception 'Unexpected installed definition: salon_private.site_mail_queue';end if;end $$;
do $$ begin if (select md5(prosrc) from pg_proc where oid='salon_private.site_mail_flush()'::regprocedure) is distinct from 'f1990b564ddf590d5a8c7babdfe42ec7' then raise exception 'Unexpected installed definition: salon_private.site_mail_flush';end if;end $$;
do $$ begin if (select md5(prosrc) from pg_proc where oid='salon.site_lookup_full(uuid,text)'::regprocedure) is distinct from '7d7f4c7836ccc28c796dcd2536da1cd6' then raise exception 'Unexpected reader: site_lookup_full';end if;end $$;
do $$ begin if (select md5(prosrc) from pg_proc where oid='salon.site_club_bookings()'::regprocedure) is distinct from 'ff00c8e5c33ba1e9300e587a8ce03b86' then raise exception 'Unexpected reader: site_club_bookings';end if;end $$;
do $$ begin if (select md5(prosrc) from pg_proc where oid='salon.site_customer_visit(uuid,text)'::regprocedure) is distinct from '1d10f843f240cff7a44ef1daaeca3244' then raise exception 'Unexpected reader: site_customer_visit';end if;end $$;
-- Additive staged-off named priority. Existing rows are fixed forever unless individually classified.
alter table salon.site_bookings add column assignment_flexible boolean not null default false;
create table salon_private.dot_priority_gate (id boolean primary key default true check(id), enabled boolean not null default false);
insert into salon_private.dot_priority_gate values(true,false);
alter table salon_private.dot_priority_gate enable row level security;
revoke all on salon_private.dot_priority_gate from public,anon,authenticated;
create table salon_private.dot_priority_events (
 id bigint generated always as identity primary key,
 booking_id uuid not null references salon.site_bookings(id) on delete cascade,
 old_staff text not null, new_staff text not null, starts_at timestamptz not null,
 changed_at timestamptz not null default now(), check(old_staff<>new_staff));
create table salon_private.dot_priority_notices(
 event_id bigint not null references salon_private.dot_priority_events(id) on delete cascade,
 recipient text not null, starts_at timestamptz not null,
 direction text not null check(direction in ('received','released','admin')), seen_at timestamptz,
 primary key(event_id,recipient));
alter table salon_private.dot_priority_events enable row level security;
alter table salon_private.dot_priority_notices enable row level security;
revoke all on salon_private.dot_priority_events,salon_private.dot_priority_notices from public,anon,authenticated;
revoke update(assignment_flexible) on salon.site_bookings from public,anon,authenticated;
create function salon_private.dot_priority_enabled() returns boolean language sql stable set search_path=pg_catalog as $$
 select coalesce((select enabled from salon_private.dot_priority_gate where id),false)
$$;
-- Existing live dated-hours authority.
create function salon_private.dot_priority_windows(p_staff text,p_day date)
returns table(opens_at time,closes_at time)
language sql stable set search_path=pg_catalog as $$
 select greatest((h.hours->>'open')::time,(t.data->'hours'->extract(dow from p_day)::int->>'open')::time),
 least((h.hours->>'close')::time,(t.data->'hours'->extract(dow from p_day)::int->>'close')::time)
 from salon.site_staff s cross join salon.site_settings t
 cross join lateral (select salon.site_staff_day_hours(s.id,p_day) hours) h
 where s.id=p_staff and s.active and s.listed and t.id=1
 and jsonb_typeof(h.hours)='object'
 and jsonb_typeof(t.data->'hours'->extract(dow from p_day)::int)='object'
$$;
create function salon_private.dot_priority_fits(p_staff text,p_start timestamptz,p_end timestamptz,p_ids text[])
returns boolean language sql stable set search_path=pg_catalog as $$
 select p_end>p_start and exists (
 select from salon.site_staff s where s.id=p_staff and s.active and s.listed
 and (cardinality(s.service_ids)=0 or s.service_ids @> p_ids)
 and exists(select from salon_private.dot_priority_windows(s.id,(p_start at time zone 'Europe/Athens')::date) w
 where w.opens_at is not null and w.closes_at>w.opens_at
 and p_start>=(((p_start at time zone 'Europe/Athens')::date+w.opens_at) at time zone 'Europe/Athens')
 and p_end<=(((p_start at time zone 'Europe/Athens')::date+w.closes_at) at time zone 'Europe/Athens')))
$$;
-- One blocker only: no chained/heavy reshuffling. The entire actual original reservation must fit.
create function salon_private.dot_priority_candidate(p_staff text,p_start timestamptz,p_end timestamptz,p_skip uuid)
returns table(booking_id uuid,replacement text) language sql stable set search_path=pg_catalog as $$
 with occupied as (
 select b.* from salon.site_bookings b
 where b.staff_id=p_staff and b.status='confirmed' and b.id is distinct from p_skip
 and tstzrange(b.starts_at,b.ends_at) && tstzrange(p_start,p_end)
 ), movable as (
 select b.* from occupied b where (select count(*) from occupied)=1 and b.kind='booking'
 and b.assignment_flexible and b.starts_at>=now()+interval '30 minutes'
 and cardinality(b.service_ids)>0 and array_position(b.service_ids,null) is null
 and (select count(*) from salon.site_services z where z.active and z.id=any(b.service_ids))=cardinality(b.service_ids)
 and not exists(select from salon.site_mail m where m.booking_id=b.id and m.kind in ('confirm','moved','r24','r2') and m.superseded_at is null and m.html not like '%χωρίς προτίμηση τεχνίτριας%')
 and not exists(select from salon.site_mail m where m.booking_id=b.id and m.kind in ('salon_new','salon_moved') and m.superseded_at is null and (m.sent_at is null or m.status is null or m.status=429 or m.status between 500 and 599))
 )
 select b.id,s.id from movable b cross join salon.site_staff s
 where salon_private.dot_priority_enabled() and s.id<>p_staff
 and salon_private.dot_priority_fits(s.id,b.starts_at,b.ends_at,b.service_ids)
 and not exists(select from salon.site_bookings x where x.staff_id=s.id and x.status='confirmed' and x.id is distinct from p_skip and tstzrange(x.starts_at,x.ends_at)&&tstzrange(b.starts_at,b.ends_at))
 order by s.sort,s.id limit 1
$$;
create function salon_private.dot_priority_reassign(p_staff text,p_start timestamptz,p_end timestamptz,p_skip uuid default null)
returns void language plpgsql volatile set search_path=pg_catalog as $$
declare c record; verified record; oldrow salon.site_bookings;
begin
 select * into c from salon_private.dot_priority_candidate(p_staff,p_start,p_end,p_skip);
 if not found then return; end if;
 select b.* into oldrow from salon.site_bookings b where b.id=c.booking_id for update nowait;
 if not found then return; end if;
 -- Preserve the live date writer lock contract for both old and replacement technician.
 perform salon_private.dot_staff_date_lock(p_staff,(oldrow.starts_at at time zone 'Europe/Athens')::date);
 perform salon_private.dot_staff_date_lock(c.replacement,(oldrow.starts_at at time zone 'Europe/Athens')::date);
 -- Shared global writer lock precedes this. Direct staff/config edits held at row locks.
 perform 1 from salon.site_staff s where s.id in (p_staff,c.replacement) order by s.id for share nowait;
 perform 1 from salon.site_settings t where t.id=1 for share nowait;
 perform 1 from salon.site_services z where z.id=any(oldrow.service_ids) order by z.id for share nowait;
 select * into verified from salon_private.dot_priority_candidate(p_staff,p_start,p_end,p_skip);
 if not found or verified.booking_id<>c.booking_id or verified.replacement<>c.replacement then return; end if;
 update salon.site_bookings b set staff_id=c.replacement where b.id=c.booking_id;
 insert into salon_private.dot_priority_events(booking_id,old_staff,new_staff,starts_at) values(c.booking_id,p_staff,c.replacement,oldrow.starts_at);
 -- No queued customer or staff messages are changed or sent by the transfer.
end $$;
create function salon_private.dot_priority_notice_insert() returns trigger
language plpgsql security definer set search_path=pg_catalog as $$
begin
 insert into salon_private.dot_priority_notices(event_id,recipient,starts_at,direction)
 select new.id,s.id,new.starts_at,case when s.id=new.old_staff then 'released' when s.id=new.new_staff then 'received' else 'admin' end
 from salon.site_staff s where s.id in(new.old_staff,new.new_staff) or (s.active and s.is_admin)
 on conflict do nothing;
 return new;
end $$;
create trigger dot_priority_notice_insert after insert on salon_private.dot_priority_events
for each row execute function salon_private.dot_priority_notice_insert();
create function salon.site_assignment_notices()
returns table(event_id bigint,starts_at timestamptz,direction text,changed_at timestamptz)
language plpgsql stable security definer set search_path=pg_catalog as $$
declare actor text:=(salon.site_me()).id;
begin
 if actor is null then raise exception 'forbidden';end if;
 return query select n.event_id,n.starts_at,n.direction,e.changed_at
 from salon_private.dot_priority_notices n join salon_private.dot_priority_events e on e.id=n.event_id
 where n.recipient=actor and n.seen_at is null order by e.id limit 100;
end $$;
create function salon.site_ack_assignment_notice(p_event_id bigint) returns boolean
language plpgsql security definer set search_path=pg_catalog as $$
declare actor text:=(salon.site_me()).id;
begin
 if actor is null then raise exception 'forbidden';end if;
 update salon_private.dot_priority_notices n set seen_at=coalesce(n.seen_at,now())
 where n.event_id=p_event_id and n.recipient=actor;
 return found;
end $$;
create function salon.site_priority_enabled() returns boolean
language sql stable security definer set search_path=pg_catalog as $$ select salon_private.dot_priority_enabled() $$;
create function salon.site_lookup_assignment_preference(p_id uuid,p_token text)
returns boolean language sql stable security definer set search_path=pg_catalog as $$
 select b.assignment_flexible from salon.site_bookings b where b.id=p_id and b.manage_token=p_token and b.kind='booking'
$$;
create function salon.site_named_priority_starts(p_service_ids text[],p_staff text,p_from date,p_days int)
returns table(starts_at timestamptz)
language plpgsql stable security definer set search_path=pg_catalog as $$
declare dur int; found_count int; step_m int;
begin
 if not salon_private.dot_priority_enabled() or p_from is null or p_days not between 1 and 365
 or p_from<(now() at time zone 'Europe/Athens')::date
 or p_from>(now() at time zone 'Europe/Athens')::date+365
 or cardinality(p_service_ids) not between 1 and 32 or array_position(p_service_ids,null) is not null
 then return; end if;
 select sum(s.duration),count(*) into dur,found_count from salon.site_services s where s.id=any(p_service_ids) and s.active;
 if dur is null or dur<=0 or found_count<>cardinality(p_service_ids) then return; end if;
 select greatest(1,least(60,coalesce((t.data->>'slot_step_minutes')::int,15))) into step_m from salon.site_settings t where t.id=1;
 return query with days as (
 select distinct (b.starts_at at time zone 'Europe/Athens')::date d
 from salon.site_bookings b where b.staff_id=p_staff and b.kind='booking' and b.status='confirmed' and b.assignment_flexible
 and b.starts_at>=now()+interval '30 minutes' and (b.starts_at at time zone 'Europe/Athens')::date>=p_from
 and (b.starts_at at time zone 'Europe/Athens')::date<p_from+p_days
 ), grid as (
 select (d.d+x.g) at time zone 'Europe/Athens' t
 from days d cross join lateral salon_private.dot_priority_windows(p_staff,d.d) w
 cross join lateral (select k::time g from generate_series(d.d+w.opens_at,d.d+w.closes_at-make_interval(mins=>dur),make_interval(mins=>step_m)) k) x
 where w.opens_at is not null and w.closes_at>w.opens_at
 )
 select distinct g.t from grid g where g.t>=now()+interval '30 minutes'
 and (salon.site_is_staff() or salon_private.site_online_day_ok(g.t) is null)
 and salon_private.dot_priority_fits(p_staff,g.t,g.t+make_interval(mins=>dur),p_service_ids)
 and exists(select from salon_private.dot_priority_candidate(p_staff,g.t,g.t+make_interval(mins=>dur),null))
 order by 1;
end $$;
create function salon_private.dot_priority_book_impl(
  p_service_ids text[], p_staff_id text, p_starts_at timestamptz,
  p_name text, p_phone text, p_email text, p_notes text, p_choice text
) returns table (id uuid, staff_id text, staff_name text, starts_at timestamptz, ends_at timestamptz, token text)
language plpgsql security definer set search_path = salon, public, extensions as $$
#variable_conflict use_column
declare
  v_dur int; v_price numeric; v_names text; v_found int; v_end timestamptz; v_staff site_staff; v_dow int; v_local timestamp; v_local_end timestamp;
  v_day jsonb; v_salon jsonb; v_row site_bookings; v_open_found boolean := false;
begin
  perform pg_advisory_xact_lock(276171,0);
  if p_choice not in ('fixed','named','flexible') or p_choice is null
  or (p_choice='named' and p_staff_id is null) or (p_choice='flexible' and p_staff_id is not null) then raise exception 'invalid_preference';end if;
  if p_choice in ('flexible','named') and not salon_private.dot_priority_enabled() then raise exception 'priority_disabled';end if;
  if coalesce(current_setting('request.jwt.claims',true),'')<>'' and not site_is_staff() and not site_phone_ok(p_phone) then raise exception 'bad_phone';end if;
  if p_starts_at < now() then raise exception 'past'; end if;
  if coalesce(trim(p_name), '') = '' or coalesce(trim(p_phone), '') = '' then raise exception 'missing_details'; end if;
  select sum(duration), sum(price), string_agg(name, ' + ' order by sort), count(*) into v_dur, v_price, v_names, v_found
    from site_services where id = any(p_service_ids) and active;
  if v_dur is null or v_found <> (select count(distinct x) from unnest(p_service_ids) x) then raise exception 'no_services'; end if;
  if cardinality(p_service_ids) not between 1 and 32 or array_position(p_service_ids,null) is not null or cardinality(p_service_ids) <> v_found then raise exception 'no_services'; end if;
  if v_dur<=0 then raise exception 'no_services'; end if;
  v_end := p_starts_at + make_interval(mins => v_dur);
  v_local := p_starts_at at time zone 'Europe/Athens';
  v_local_end := v_local + make_interval(mins => v_dur);
  v_dow := extract(dow from v_local);

  -- On a weak connection the phone can send the same request twice: answer with the booking just made.
  if not site_is_staff() then
    perform pg_advisory_xact_lock(hashtext('salon-book-' || trim(p_phone)));
    select b.* into v_row from site_bookings b
      where b.created_at > now() - interval '1 minute' and b.status = 'confirmed' and b.kind = 'booking'
        and b.starts_at = p_starts_at and b.service_ids = p_service_ids and (p_staff_id is null or b.staff_id = p_staff_id or b.assignment_flexible)
        and b.customer_name = trim(p_name) and b.customer_phone = trim(p_phone)
        and b.customer_email is not distinct from nullif(trim(p_email), '') and b.notes is not distinct from nullif(trim(p_notes), '')
      limit 1;
    if v_row.id is not null then
      if v_row.assignment_flexible is distinct from (p_choice='flexible') then raise exception 'preference_changed';end if;
      return query select v_row.id, v_row.staff_id, s.name, v_row.starts_at, v_row.ends_at, v_row.manage_token from site_staff s where s.id = v_row.staff_id;
      return;
    end if;
  end if;

  select data -> 'hours' -> v_dow into v_salon from site_settings where id = 1;

  for v_staff in
    select * from site_staff s
    where s.active and s.listed and (p_staff_id is null or s.id = p_staff_id)
      and (cardinality(s.service_ids) = 0 or s.service_ids @> p_service_ids)
    order by (select count(*) from site_bookings b where b.staff_id = s.id and b.status = 'confirmed' and b.starts_at::date = p_starts_at::date), s.sort
  loop
    perform salon_private.dot_staff_date_lock(v_staff.id,v_local::date);
    v_day := salon.site_staff_day_hours(v_staff.id,v_local::date);
    continue when v_day is null or jsonb_typeof(v_day) = 'null';
    continue when v_local::time < (v_day ->> 'open')::time or v_local_end > v_local::date + (v_day ->> 'close')::time;
    continue when v_salon is not null and jsonb_typeof(v_salon) = 'object' and (v_local::time < (v_salon ->> 'open')::time or v_local_end > v_local::date + (v_salon ->> 'close')::time);
    continue when v_salon is not null and jsonb_typeof(v_salon) = 'null';
    v_open_found := true;
    begin
      -- This invocation has a positive named preference, not a legacy singleton inference.
      if p_choice in ('named','flexible') and salon_private.dot_priority_enabled() then
        perform 1 from salon.site_staff s where s.id=v_staff.id for share nowait;
        perform 1 from salon.site_settings t where t.id=1 for share nowait;
        perform 1 from salon.site_services z where z.id=any(p_service_ids) order by z.id for share nowait;
        if not salon_private.dot_priority_fits(v_staff.id,p_starts_at,v_end,p_service_ids) then continue; end if;
        if (select count(*) from salon.site_services z where z.id=any(p_service_ids) and z.active)<>v_found
        or (select sum(z.duration) from salon.site_services z where z.id=any(p_service_ids)) is distinct from v_dur
        or (select sum(z.price) from salon.site_services z where z.id=any(p_service_ids)) is distinct from v_price then
          raise exception 'price_changed';
        end if;
        if p_choice='named' then perform salon_private.dot_priority_reassign(v_staff.id,p_starts_at,v_end,null);end if;
      end if;
      insert into site_bookings (staff_id, service_ids, service_names, starts_at, ends_at, customer_name, customer_phone, customer_email, notes, price, assignment_flexible)
      values (v_staff.id, p_service_ids, v_names, p_starts_at, v_end, trim(p_name), trim(p_phone), nullif(trim(p_email), ''), nullif(trim(p_notes), ''), v_price, p_choice='flexible')
      returning * into v_row;
      return query select v_row.id, v_row.staff_id, v_staff.name, v_row.starts_at, v_row.ends_at, v_row.manage_token;
      return;
    exception when exclusion_violation or lock_not_available then
      continue;
    end;
  end loop;
  if not v_open_found then raise exception 'outside_hours'; end if;
  raise exception 'slot_taken';
end $$;
create function salon.site_book_priority(
 p_service_ids text[],p_staff_id text,p_starts_at timestamptz,p_name text,p_phone text,p_email text,p_notes text,p_choice text
) returns table(id uuid,staff_id text,staff_name text,starts_at timestamptz,ends_at timestamptz,token text,assignment_flexible boolean)
language plpgsql security definer set search_path=pg_catalog as $$
declare r record;
begin
 select * into r from salon_private.dot_priority_book_impl(p_service_ids,p_staff_id,p_starts_at,p_name,p_phone,p_email,p_notes,p_choice);
 return query select r.id,r.staff_id,r.staff_name,r.starts_at,r.ends_at,r.token,b.assignment_flexible from salon.site_bookings b where b.id=r.id;
end $$;
create or replace function salon.site_admin_edit_booking(
 p_id uuid,p_revision text,p_staff text,p_day date,p_time time,p_services text[],p_name text,p_phone text,p_notes text,p_email text,p_notify boolean,p_expected_price numeric,p_expected_minutes numeric
) returns jsonb language plpgsql security definer set search_path=pg_catalog as $$
declare old salon.site_bookings; edited salon.site_bookings; rev text; start_at timestamptz; end_at timestamptz;
 local_start timestamp; local_end timestamp; artist salon.site_staff; store jsonb; shift jsonb;
 svc_count int; dur int; base_price numeric; svc_names text; final_price numeric; final_names text;
 service_change boolean; schedule_change boolean; mail_floor bigint; already_reminded text[]; changed text[]:='{}';
 nm text:=trim(p_name); ph text:=nullif(trim(p_phone),''); em text:=nullif(trim(p_email),''); nt text:=nullif(trim(p_notes),'');
begin
 if salon.site_is_admin() is not true then raise exception 'forbidden'; end if;
 if p_revision is null or p_day is null or p_time is null or p_staff is null or p_notify is null or p_services is null
 or cardinality(p_services)<1 or cardinality(p_services)>20 or cardinality(p_services)<>(select count(distinct k) from unnest(p_services) k)
 or nm is null or nm='' or nm='-' or length(nm)>120 or nm ~ '[[:cntrl:]]'
 or length(coalesce(ph,''))>30 or coalesce(ph,'') !~ '^[0-9+() -]*$'
 or length(coalesce(em,''))>200 or (em is not null and em !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$')
 or length(coalesce(nt,''))>2000 then raise exception 'invalid_details'; end if;
 select b.* into old from salon.site_bookings b where b.id=p_id and b.kind='booking' for update;
 if not found then raise exception 'not_found'; end if;
 select b.xmin::text into rev from salon.site_bookings b where b.id=p_id;
 if rev is distinct from p_revision then raise exception 'stale_booking'; end if;
 if old.status<>'confirmed' or old.starts_at<=now() then raise exception 'not_editable'; end if;
 -- Preserve exact old seconds for a contact-only change or existing minute-aligned time.
 local_start:=p_day+p_time;
 start_at:=case when local_start=date_trunc('minute',old.starts_at at time zone 'Europe/Athens')
  then old.starts_at else local_start at time zone 'Europe/Athens' end;
 if start_at<=now() or start_at at time zone 'Europe/Athens'<>local_start and start_at<>old.starts_at then raise exception 'invalid_time'; end if;
 service_change:=not (old.service_ids @> p_services and p_services @> old.service_ids);
 if not service_change then p_services:=old.service_ids; end if;
 schedule_change:=service_change or p_staff<>old.staff_id or start_at<>old.starts_at;
 final_price:=old.price;final_names:=old.service_names;end_at:=start_at+(old.ends_at-old.starts_at);
 if schedule_change then
  perform 1 from salon.site_services s where s.id=any(p_services) for share;
  select count(*),sum(s.duration),sum(s.price),string_agg(s.name,' + ' order by s.sort,s.id)
  into svc_count,dur,base_price,svc_names from salon.site_services s where s.active and s.id=any(p_services);
  if svc_count<>cardinality(p_services) or dur is null or dur<=0 then raise exception 'inactive_service'; end if;
  -- Existing discounts are promises recorded with the original booking: never silently remove or
  -- attach an old group deal to a new service. Require separate resolution if changing discounted services.
  if service_change and (old.deal_id is not null or coalesce(old.discount,0)>0) then raise exception 'discount_review'; end if;
  if service_change then final_price:=base_price;final_names:=svc_names;end_at:=start_at+make_interval(mins=>dur); end if;
 if final_price is distinct from p_expected_price or extract(epoch from end_at-start_at)/60 is distinct from p_expected_minutes then raise exception 'price_changed'; end if;
  select * into artist from salon.site_staff s where s.id=p_staff and s.active and s.listed for share;
  if not found or (cardinality(artist.service_ids)>0 and not artist.service_ids @> p_services) then raise exception 'staff_not_qualified'; end if;
  select data->'hours'->extract(dow from p_day)::int into store from salon.site_settings where id=1 for share;
  perform salon_private.dot_staff_date_lock(artist.id,p_day);
  shift:=salon.site_staff_day_hours(artist.id,p_day); local_end:=end_at at time zone 'Europe/Athens';
  if jsonb_typeof(shift) is distinct from 'object' or jsonb_typeof(store) is distinct from 'object'
    or coalesce((start_at at time zone 'Europe/Athens')::time < (shift->>'open')::time or local_end>p_day+(shift->>'close')::time,true)
    or coalesce((start_at at time zone 'Europe/Athens')::time < (store->>'open')::time or local_end>p_day+(store->>'close')::time,true)
  then raise exception 'outside_hours'; end if;
 end if;
 ph:=coalesce(ph,'-');
 if old.customer_name is distinct from nm then changed:=array_append(changed,'name');end if;
 if old.customer_phone is distinct from ph then changed:=array_append(changed,'phone');end if;
 if old.customer_email is distinct from em then changed:=array_append(changed,'email');end if;
 if old.notes is distinct from nt then changed:=array_append(changed,'notes');end if;
 if service_change then changed:=array_append(changed,'services');end if;
 if start_at<>old.starts_at then changed:=array_append(changed,'time');end if;
 if p_staff<>old.staff_id then changed:=array_append(changed,'staff');end if;
 if cardinality(changed)=0 then return salon.site_admin_booking_edit_load(p_id);end if;
 -- Preserve UUID, manage token, created time, member/deal and status. Exclusion constraint
 -- enforces overlaps (including blocks) in the DB even with concurrent booking writers.
 begin
 update salon.site_bookings b set assignment_flexible=false,staff_id=p_staff,service_ids=p_services,service_names=final_names,
 starts_at=start_at,ends_at=end_at,price=final_price,customer_name=nm,customer_phone=ph,customer_email=em,notes=nt,
 flags=case when schedule_change or old.customer_phone is distinct from ph then
 salon_private.site_booking_flags(p_services,ph,start_at,p_id)||case when 'new_client'=any(old.flags) then array['new_client'] else '{}'::text[] end else old.flags end
 where b.id=p_id returning * into edited;
 exception when exclusion_violation then raise exception 'slot_taken'; end;
 insert into salon_private.site_booking_edits(booking_id,actor,fields,old_start,new_start,old_staff,new_staff,old_price,new_price)
 values(p_id,(salon.site_me()).id,changed,old.starts_at,edited.starts_at,old.staff_id,edited.staff_id,old.price,edited.price);
 -- Queued messages may contain stale booking details. Preserve sent history, retire old pending
 -- or retryable messages, rebuild reminders from the same existing queue. Never send 'new'.
 -- A message already in flight cannot be recalled; a same-time edit never repeats a previously
 -- dispatched reminder. Only explicit checkbox permits an immediate moved/update notice.
 perform 1 from salon.site_mail m where m.booking_id=p_id for update;
 select coalesce(max(m.id),0),coalesce(array_agg(distinct m.kind) filter (where m.kind in ('r24','r2') and m.sent_at is not null and m.request_id is not null and lower(m.to_email)=lower(coalesce(edited.customer_email,''))),'{}')
 into mail_floor,already_reminded from salon.site_mail m where m.booking_id=p_id;
 update salon.site_mail m set sent_at=coalesce(m.sent_at,now()),superseded_at=now(),error=case when m.sent_at is null then 'superseded_by_edit' else m.error end
 where m.booking_id=p_id and m.kind in ('confirm','moved','r24','r2','salon_new','salon_moved')
 and m.superseded_at is null and (m.sent_at is null or m.status is null or m.status=429 or m.status between 500 and 599);
 perform salon_private.site_mail_queue(edited,'moved');
 update salon.site_mail m set sent_at=now(),superseded_at=now(),error='suppressed_by_edit' where m.booking_id=p_id and m.id>mail_floor and m.sent_at is null and
 ((not p_notify and m.kind in ('moved','salon_moved')) or
  (old.starts_at=edited.starts_at and m.kind=any(already_reminded)));
 return salon.site_admin_booking_edit_load(p_id);
end $$;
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
  v_card text; v_client_card text; v_foot text; v_wrap text := '<div style="font-family:-apple-system,Segoe UI,Helvetica,Arial,sans-serif;max-width:480px;margin:0 auto;color:#2b1a1c;line-height:1.5">'
    || '<div style="font-size:13px;letter-spacing:.3em;color:#60171D;margin:8px 0 20px">EMILY NAIL BAR</div>';
  v_client boolean := (cfg ->> 'client')::boolean and coalesce(b.customer_email, '') ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$';
  v_to text; v_flags text := '';
begin
  v_card := '<p style="font-size:18px;margin:0 0 6px"><b>' || salon_private.site_when(b.starts_at) || '</b></p>'
    || '<p style="margin:0 0 16px">' || salon_private.site_html(b.service_names) || case when v_staff <> '' then ', με ' || salon_private.site_html(v_staff) else '' end
    || case when v_pay > 0 then '<br>€' || case when v_pay = trunc(v_pay) then trunc(v_pay)::text else replace(to_char(v_pay, 'FM9999990.00'), '.', ',') end else '' end || '</p>';
  v_foot := '<p style="margin:16px 0;color:#6b5a5c">' || salon_private.site_html(coalesce(s ->> 'address', '')) || '<br><a style="color:#60171D" href="tel:'
    || regexp_replace(coalesce(s ->> 'phone', ''), '\s', '', 'g') || '">' || salon_private.site_html(coalesce(s ->> 'phone', '')) || '</a></p></div>';

  v_client_card:=case when b.assignment_flexible and v_staff<>'' then replace(v_card,', με '||salon_private.site_html(v_staff),', χωρίς προτίμηση τεχνίτριας (η τεχνίτρια μπορεί να αλλάξει, η ώρα και η υπηρεσία παραμένουν ίδια)') else v_card end;
  if v_client then
    if p_event in ('new', 'moved') then
      insert into site_mail (booking_id, kind, to_email, subject, html) values (b.id, case p_event when 'new' then 'confirm' else 'moved' end, b.customer_email,
        case p_event when 'new' then 'Το ραντεβού σας, ' else 'Νέα ώρα, ' end || salon_private.site_when(b.starts_at, true),
        v_wrap || v_client_card || '<p><a style="color:#60171D" href="' || v_manage || '">Αλλαγή ή ακύρωση</a></p>' || v_foot);
      if b.starts_at - now() > interval '26 hours' then
        insert into site_mail (booking_id, kind, to_email, subject, html, send_after) values (b.id, 'r24', b.customer_email,
          'Αύριο ' || to_char(b.starts_at at time zone 'Europe/Athens', 'HH24:MI') || ', ' || v_name,
          v_wrap || '<p style="margin:0 0 12px">Σας περιμένουμε αύριο.</p>' || v_client_card || '<p><a style="color:#60171D" href="' || v_manage || '">Αλλαγή ή ακύρωση</a></p>' || v_foot,
          b.starts_at - interval '24 hours');
      end if;
      if b.starts_at - now() > interval '4 hours' then
        insert into site_mail (booking_id, kind, to_email, subject, html, send_after) values (b.id, 'r2', b.customer_email,
          'Σε 2 ώρες, ' || to_char(b.starts_at at time zone 'Europe/Athens', 'HH24:MI') || ', ' || v_name,
          v_wrap || v_client_card || v_foot, b.starts_at - interval '2 hours');
      end if;
    elsif p_event = 'cancelled_by_salon' then
      insert into site_mail (booking_id, kind, to_email, subject, html) values (b.id, 'cancelled', b.customer_email,
        'Ακύρωση ραντεβού, ' || salon_private.site_when(b.starts_at, true),
        v_wrap || '<p style="margin:0 0 12px">Το ραντεβού σας ακυρώθηκε.</p>' || v_client_card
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
end $function$;
create or replace function salon.site_lookup_full(p_id uuid, p_token text)
returns table (id uuid, starts_at timestamptz, status text, staff_id text, staff_name text, services text, service_ids text[])
language sql stable security definer set search_path = salon, public, extensions as $$
  select b.id, b.starts_at, b.status, case when b.assignment_flexible then 'any' else b.staff_id end, case when b.assignment_flexible then 'Any technician / Χωρίς προτίμηση' else s.name end, b.service_names, b.service_ids
  from site_bookings b join site_staff s on s.id = b.staff_id
  where b.id = p_id and b.manage_token = p_token
$$;
create or replace function salon.site_club_bookings()
returns table (id uuid, starts_at timestamptz, status text, services text, service_ids text[], staff_id text, staff_name text, token text, price numeric, discount numeric)
language sql stable security definer set search_path = salon, public, extensions as $$
  select b.id, b.starts_at, b.status, b.service_names, b.service_ids, case when b.assignment_flexible then 'any' else b.staff_id end, case when b.assignment_flexible then 'Any technician / Χωρίς προτίμηση' else s.name end, b.manage_token, b.price, b.discount
  from site_bookings b join site_staff s on s.id = b.staff_id
  where auth.uid() is not null and b.member_id = auth.uid() order by b.starts_at desc limit 40
$$;

create or replace function salon.site_customer_visit(p_id uuid, p_token text)
returns table(id uuid, starts_at timestamptz, ends_at timestamptz, status text, staff_id text, staff_name text, services text, service_ids text[])
language sql stable security definer set search_path = '' as $$
 select b.id,b.starts_at,b.ends_at,b.status,case when b.assignment_flexible then 'any' else b.staff_id end,case when b.assignment_flexible then 'Any technician / Χωρίς προτίμηση' else s.name end,b.service_names,b.service_ids
 from salon.site_bookings b join salon.site_staff s on s.id=b.staff_id
 where b.id=p_id and b.manage_token=p_token and length(p_token)=32
 and b.status='confirmed' and b.starts_at>now() and b.kind='booking';
$$;
revoke all on function salon.site_customer_visit(uuid,text) from public;
grant execute on function salon.site_customer_visit(uuid,text) to anon,authenticated;

-- Preview only adds confirmed eligible displacements to the authoritative public status reader.
create function salon.site_priority_date_available_starts_v2(p_service_ids text[],p_artist text,p_from date,p_days integer,p_id uuid default null,p_token text default null)
returns table(day date,status text,starts_at timestamptz[]) language sql stable security definer set search_path=pg_catalog,salon as $$
 select v.day,case when cardinality(u.t)>0 then 'free' else v.status end,u.t
 from salon.site_date_available_starts_v2(p_service_ids,p_artist,p_from,p_days,p_id,p_token) v
 cross join lateral (select coalesce(array_agg(distinct t order by t),array[]::timestamptz[]) t from (
 select unnest(v.starts_at) t union all
 select x.starts_at from salon.site_named_priority_starts(p_service_ids,p_artist,v.day,1) x
 where p_artist is not null and p_id is null and p_token is null and salon_private.site_online_day_ok(x.starts_at) is null
 ) x) u
$$;
revoke all on function salon_private.dot_priority_enabled(),salon_private.dot_priority_windows(text,date),
salon_private.dot_priority_fits(text,timestamptz,timestamptz,text[]),salon_private.dot_priority_candidate(text,timestamptz,timestamptz,uuid),
salon_private.dot_priority_reassign(text,timestamptz,timestamptz,uuid),salon_private.dot_priority_notice_insert(),
salon_private.dot_priority_book_impl(text[],text,timestamptz,text,text,text,text,text) from public,anon,authenticated,service_role;
revoke all on function salon.site_priority_enabled(),salon.site_lookup_assignment_preference(uuid,text),
salon.site_named_priority_starts(text[],text,date,int),salon.site_assignment_notices(),salon.site_ack_assignment_notice(bigint),
salon.site_priority_date_available_starts_v2(text[],text,date,int,uuid,text),
salon.site_book_priority(text[],text,timestamptz,text,text,text,text,text) from public,anon,authenticated;
grant execute on function salon.site_priority_enabled(),salon.site_lookup_assignment_preference(uuid,text),
salon.site_named_priority_starts(text[],text,date,int),salon.site_priority_date_available_starts_v2(text[],text,date,int,uuid,text),
salon.site_book_priority(text[],text,timestamptz,text,text,text,text,text) to anon,authenticated,service_role;
grant execute on function salon.site_assignment_notices(),salon.site_ack_assignment_notice(bigint) to authenticated;
do $$ begin
 if has_column_privilege('authenticated','salon.site_bookings','assignment_flexible','UPDATE') or
 has_column_privilege('anon','salon.site_bookings','assignment_flexible','UPDATE') then
 raise exception 'Unexpected assignment write grants';end if;
end $$;
commit;
