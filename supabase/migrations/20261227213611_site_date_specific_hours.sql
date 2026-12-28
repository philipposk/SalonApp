begin;
-- Private review candidate. No production employee or date values are stored here.

create table salon_private.dot_staff_date_hours(
 staff_id text not null references salon.site_staff(id) on delete cascade,
 day date not null, hours jsonb not null,
 primary key(staff_id,day),
 constraint dot_date_hours_valid check (
   hours='null'::jsonb or (jsonb_typeof(hours)='object' and hours ?& array['open','close'] and
     hours->>'open' ~ '^(0[0-9]|1[0-9]|2[0-3]):[0-5][0-9]$' and hours->>'close' ~ '^(0[0-9]|1[0-9]|2[0-3]):[0-5][0-9]$' and hours->>'open' < hours->>'close'))
);
alter table salon_private.dot_staff_date_hours enable row level security;
revoke all on salon_private.dot_staff_date_hours from public,anon,authenticated;

create function salon.site_staff_day_hours(p_staff text,p_day date) returns jsonb
language sql stable set search_path=pg_catalog,salon as $$
 select coalesce((select o.hours from salon_private.dot_staff_date_hours o where o.staff_id=p_staff and o.day=p_day),
   (select s.hours->extract(dow from p_day)::int from salon.site_staff s where s.id=p_staff));
$$;
revoke all on function salon.site_staff_day_hours(text,date) from public,anon,authenticated;

create function salon_private.dot_staff_date_lock(p_staff text,p_day date) returns void
language sql set search_path=pg_catalog as $$
 select pg_advisory_xact_lock(hashtextextended('dot_staff_date_hours:'||p_staff||':'||to_char(p_day,'YYYY-MM-DD'),0));
$$;
revoke all on function salon_private.dot_staff_date_lock(text,date) from public,anon,authenticated;

create function salon.site_admin_date_hours_get(p_staff text,p_day date)
returns table(mode text,hours jsonb) language plpgsql stable security definer set search_path=pg_catalog,salon as $$
begin
 if not salon.site_is_admin() then raise exception 'not_admin'; end if;
 if p_day is null or not exists(select 1 from salon.site_staff s where s.id=p_staff and s.active) then raise exception 'staff_missing'; end if;
 return query select case when o.day is null then 'weekly' when o.hours='null'::jsonb then 'closed' else 'open' end,
 coalesce(o.hours,s.hours->extract(dow from p_day)::int,'null'::jsonb)
 from salon.site_staff s left join salon_private.dot_staff_date_hours o on o.staff_id=s.id and o.day=p_day where s.id=p_staff;
end $$;
create function salon.site_admin_date_hours(p_staff text,p_day date,p_mode text,p_open text,p_close text)
returns table(mode text,hours jsonb) language plpgsql security definer set search_path=pg_catalog,salon as $$
declare h jsonb; shop jsonb; lo timestamptz; hi timestamptz; new_lo timestamptz; new_hi timestamptz;
begin
 if not salon.site_is_admin() then raise exception 'not_admin'; end if;
 if p_day is null or p_day < (now() at time zone 'Europe/Athens')::date or p_day > (now() at time zone 'Europe/Athens')::date+365 then raise exception 'invalid_date'; end if;
 if not exists(select 1 from salon.site_staff s where s.id=p_staff and s.active and s.listed) then raise exception 'staff_missing'; end if;
 if p_mode not in ('weekly','open','closed') or p_mode is null then raise exception 'invalid_mode'; end if;
 perform salon_private.dot_staff_date_lock(p_staff,p_day);
 if p_mode='open' then
   if p_open is null or p_close is null or p_open !~ '^(0[0-9]|1[0-9]|2[0-3]):[0-5][0-9]$' or p_close !~ '^(0[0-9]|1[0-9]|2[0-3]):[0-5][0-9]$' or p_open>=p_close then raise exception 'invalid_hours'; end if;
   h:=jsonb_build_object('open',p_open,'close',p_close);
   select data->'hours'->extract(dow from p_day)::int into shop from salon.site_settings where id=1;
   if jsonb_typeof(shop) is distinct from 'object' or p_open::time<(shop->>'open')::time or p_close::time>(shop->>'close')::time then raise exception 'outside_shop_hours'; end if;
 elsif p_mode='closed' then h:='null'::jsonb;
 else select coalesce(s.hours->extract(dow from p_day)::int,'null'::jsonb) into h from salon.site_staff s where s.id=p_staff; end if;
 lo:=p_day::timestamp at time zone 'Europe/Athens'; hi:=(p_day+1)::timestamp at time zone 'Europe/Athens';
 if jsonb_typeof(h)='object' then
  new_lo:=(p_day+(h->>'open')::time) at time zone 'Europe/Athens';
  new_hi:=(p_day+(h->>'close')::time) at time zone 'Europe/Athens';
 end if;
 if exists(select 1 from salon.site_bookings b where b.staff_id=p_staff and b.status='confirmed' and b.kind='booking'
  and b.starts_at<hi and b.ends_at>lo and (new_lo is null or new_hi is null or b.starts_at<new_lo or b.ends_at>new_hi)) then
  raise exception 'appointment_conflict';
 end if;
 if p_mode='weekly' then delete from salon_private.dot_staff_date_hours o where o.staff_id=p_staff and o.day=p_day;
 else insert into salon_private.dot_staff_date_hours(staff_id,day,hours) values(p_staff,p_day,h)
  on conflict(staff_id,day) do update set hours=excluded.hours; end if;
 return query select * from salon.site_admin_date_hours_get(p_staff,p_day);
end $$;
revoke all on function salon.site_admin_date_hours(text,date,text,text,text),salon.site_admin_date_hours_get(text,date) from public,anon,authenticated;
grant execute on function salon.site_admin_date_hours(text,date,text,text,text),salon.site_admin_date_hours_get(text,date) to authenticated;

create function salon.site_desk_date_hours(p_day date) returns table(staff_id text,hours jsonb)
language plpgsql stable security definer set search_path=pg_catalog,salon as $$
begin
 if not salon.site_is_staff() then raise exception 'not_staff'; end if;
 return query select o.staff_id,o.hours from salon_private.dot_staff_date_hours o where o.day=p_day;
end $$;
revoke all on function salon.site_desk_date_hours(date) from public,anon,authenticated;
grant execute on function salon.site_desk_date_hours(date) to authenticated;

-- HELD: exact 34ec8bd only. Obtain live authority comparison first and reconcile V2/priority.

do $$ begin if (select md5(prosrc) from pg_proc where oid='salon.site_book(text[],text,timestamptz,text,text,text,text)'::regprocedure) is distinct from 'df759b263e5ed66e8462acf1b48490bc' then raise exception 'Unexpected booking authority: reconcile'; end if; end $$;
create or replace function salon.site_book(
  p_service_ids text[], p_staff_id text, p_starts_at timestamptz,
  p_name text, p_phone text, p_email text, p_notes text
) returns table (id uuid, staff_id text, staff_name text, starts_at timestamptz, ends_at timestamptz, token text)
language plpgsql security definer set search_path = salon, public, extensions as $$
#variable_conflict use_column
declare
  v_dur int; v_price numeric; v_names text; v_found int; v_end timestamptz; v_staff site_staff; v_dow int; v_local timestamp; v_local_end timestamp;
  v_day jsonb; v_salon jsonb; v_row site_bookings; v_open_found boolean := false;
begin
  if p_starts_at < now() then raise exception 'past'; end if;
  if coalesce(trim(p_name), '') = '' or coalesce(trim(p_phone), '') = '' then raise exception 'missing_details'; end if;
  select sum(duration), sum(price), string_agg(name, ' + ' order by sort), count(*) into v_dur, v_price, v_names, v_found
    from site_services where id = any(p_service_ids) and active;
  if v_dur is null or v_found <> (select count(distinct x) from unnest(p_service_ids) x) then raise exception 'no_services'; end if;
  v_end := p_starts_at + make_interval(mins => v_dur);
  v_local := p_starts_at at time zone 'Europe/Athens';
  v_local_end := v_local + make_interval(mins => v_dur);
  v_dow := extract(dow from v_local);

  -- On a weak connection the phone can send the same request twice: answer with the booking just made.
  if not site_is_staff() then
    perform pg_advisory_xact_lock(hashtext('salon-book-' || trim(p_phone)));
    select b.* into v_row from site_bookings b
      where b.created_at > now() - interval '1 minute' and b.status = 'confirmed' and b.kind = 'booking'
        and b.starts_at = p_starts_at and b.service_ids = p_service_ids and (p_staff_id is null or b.staff_id = p_staff_id)
        and b.customer_name = trim(p_name) and b.customer_phone = trim(p_phone)
        and b.customer_email is not distinct from nullif(trim(p_email), '') and b.notes is not distinct from nullif(trim(p_notes), '')
      limit 1;
    if v_row.id is not null then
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
      insert into site_bookings (staff_id, service_ids, service_names, starts_at, ends_at, customer_name, customer_phone, customer_email, notes, price)
      values (v_staff.id, p_service_ids, v_names, p_starts_at, v_end, trim(p_name), trim(p_phone), nullif(trim(p_email), ''), nullif(trim(p_notes), ''), v_price)
      returning * into v_row;
      return query select v_row.id, v_row.staff_id, v_staff.name, v_row.starts_at, v_row.ends_at, v_row.manage_token;
      return;
    exception when exclusion_violation then
      continue;
    end;
  end loop;
  if not v_open_found then raise exception 'outside_hours'; end if;
  raise exception 'slot_taken';
end $$;

-- Exact current independently verified admin edit definition, not staged quantity/priority.

do $$ begin
 if md5(pg_get_functiondef('salon.site_admin_edit_booking(uuid,text,text,date,time,text[],text,text,text,text,boolean,numeric,numeric)'::regprocedure)) is distinct from '6787d94c5fe787f83d7a120b111b3c2b'
 or (select md5(prosrc) from pg_proc where oid='salon.site_admin_edit_booking(uuid,text,text,date,time,text[],text,text,text,text,boolean,numeric,numeric)'::regprocedure) is distinct from '4eb344ef2d6cbb9becc46268a3725167' then raise exception 'Unexpected admin booking edit authority: reconcile first'; end if;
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
 update salon.site_bookings b set staff_id=p_staff,service_ids=p_services,service_names=final_names,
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


-- Every returned date contains only service-qualified open appointment times.
-- No shift intervals, raw booking rows, or reason for absence.
-- For moves, supplied id+token must authorize the actual existing confirmed appointment.
create function salon.site_date_available_starts(p_service_ids text[],p_artist text,p_from date,p_days int,p_id uuid default null,p_token text default null)
returns table(day date,starts_at timestamptz[])
language plpgsql stable security definer set search_path=pg_catalog,salon as $$
declare ids text[]:=p_service_ids; dur int; found_count int; cfg jsonb; step int; today date:=(now() at time zone 'Europe/Athens')::date; horizon int;
begin
 if p_from is null or p_days is null or p_days not between 1 and 14 then raise exception 'invalid_range';end if;
 if p_id is not null or p_token is not null then
  select b.service_ids into ids from salon.site_bookings b where b.id=p_id and b.manage_token=p_token and b.status='confirmed' and b.kind='booking' and b.starts_at>now();
  if not found then raise exception 'not_found';end if;
 end if;
 select sum(s.duration),count(*) into dur,found_count from salon.site_services s where s.active and s.id=any(ids);
 if coalesce(cardinality(ids),0) not between 1 and 32 or dur<=0 or dur is null or found_count<>cardinality(ids) then raise exception 'no_services';end if;
 select data into cfg from salon.site_settings where id=1;
 if cfg is null then raise exception 'settings_missing';end if;
 step:=greatest(1,least(60,coalesce((cfg->>'slot_step_minutes')::int,15)));
 horizon:=greatest(1,least(365,coalesce((cfg->>'booking_window_days')::int,60)));
 if p_from<today or p_from>=today+horizon then raise exception 'invalid_range';end if;
 return query with days as (select p_from+k as d from generate_series(0,p_days-1) k where p_from+k<today+horizon),
 qualified as (select s.id from salon.site_staff s where s.active and s.listed and (p_artist is null or s.id=p_artist) and (cardinality(s.service_ids)=0 or s.service_ids @> ids)),
 intervals as (select q.id,d.d,salon.site_staff_day_hours(q.id,d.d) h,cfg->'hours'->extract(dow from d.d)::int shop from qualified q cross join days d),
 bounds as (select i.id,i.d,greatest((i.h->>'open')::time,(i.shop->>'open')::time) lo,least((i.h->>'close')::time,(i.shop->>'close')::time) hi from intervals i
  where jsonb_typeof(i.h)='object' and jsonb_typeof(i.shop)='object'),
 starts as (select b.id,b.d,(t at time zone 'Europe/Athens') z from bounds b
  cross join lateral generate_series(b.d+b.lo,b.d+b.hi-make_interval(mins=>dur),make_interval(mins=>step)) t
  where (t at time zone 'Europe/Athens')>=now()+interval '30 min'
   and salon_private.site_online_day_ok(t at time zone 'Europe/Athens') is null
   and not exists(select 1 from salon.site_bookings b2 where b2.staff_id=b.id and b2.status='confirmed'
    and (p_id is null or b2.id<>p_id) and b2.starts_at<(t at time zone 'Europe/Athens')+make_interval(mins=>dur) and b2.ends_at>(t at time zone 'Europe/Athens'))),
 grouped as (select s.d,array_agg(distinct s.z order by s.z) ts from starts s group by s.d)
 select a.d,coalesce(g.ts,array[]::timestamptz[]) from days a left join grouped g on g.d=a.d order by a.d;
end $$;
revoke all on function salon.site_date_available_starts(text[],text,date,int,uuid,text) from public;
grant execute on function salon.site_date_available_starts(text[],text,date,int,uuid,text) to anon,authenticated;

commit;
