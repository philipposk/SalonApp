-- Additive, review-only. Apply transaction on isolated staging first.
begin;
create table if not exists salon_private.site_booking_edits(
 id bigint generated always as identity primary key,
 booking_id uuid not null,actor text not null,edited_at timestamptz not null default now(),
 fields text[] not null,old_start timestamptz not null,new_start timestamptz not null,
 old_staff text not null,new_staff text not null,old_price numeric,new_price numeric
);
alter table salon_private.site_booking_edits enable row level security;
revoke all on salon_private.site_booking_edits from public,anon,authenticated;
revoke all on sequence salon_private.site_booking_edits_id_seq from public,anon,authenticated;
-- Prevent already-dispatched but not-yet-reported messages from being retried with old content.
-- The existing mail queue leaves all originally sent data intact; mark superseded records as terminal.
alter table salon.site_mail add column if not exists superseded_at timestamptz;
create or replace function salon_private.site_edit_protect_superseded_mail() returns trigger
language plpgsql set search_path=pg_catalog as $$
begin
 if old.superseded_at is not null then
   new.superseded_at:=old.superseded_at;
   if new.sent_at is null then
     -- Existing retry worker attempted to requeue this superseded message. Leave prior
     -- delivery receipt, retry count, and timestamp intact; never send stale content again.
     return old;
   end if;
 end if;
 return new;
end $$;
create trigger site_edit_protect_superseded_mail before update on salon.site_mail for each row execute function salon_private.site_edit_protect_superseded_mail();
revoke all on function salon_private.site_edit_protect_superseded_mail() from public,anon,authenticated;
create or replace function salon.site_admin_booking_edit_load(p_id uuid) returns jsonb
language plpgsql stable security definer set search_path=pg_catalog as $$
declare r jsonb;
begin
 if salon.site_is_admin() is not true then raise exception 'forbidden'; end if;
 select jsonb_build_object('id',b.id,'revision',b.xmin::text,'status',b.status,'staff_id',b.staff_id,
 'service_ids',b.service_ids,'service_names',b.service_names,
 'day',to_char(b.starts_at at time zone 'Europe/Athens','YYYY-MM-DD'),'time',to_char(b.starts_at at time zone 'Europe/Athens','HH24:MI'),
 'minutes',extract(epoch from b.ends_at-b.starts_at)/60,'price',b.price,'discount',b.discount,
 'customer_name',b.customer_name,'customer_phone',b.customer_phone,'customer_email',b.customer_email,'notes',b.notes,
 'editable',b.status='confirmed' and b.starts_at>now(),
 'staff_options',coalesce((select jsonb_agg(jsonb_build_object('id',a.id,'name',a.name) order by a.sort,a.id) from salon.site_staff a where a.active and a.listed),'[]'::jsonb),
 'service_options',coalesce((select jsonb_agg(jsonb_build_object('id',s.id,'name',s.name,'duration',s.duration,'price',s.price,'category',s.category) order by s.sort,s.id)
 from salon.site_services s where s.active),'[]'::jsonb)) into r from salon.site_bookings b where b.id=p_id and b.kind='booking';
 if r is null then raise exception 'not_found'; end if;
 return r;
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
  shift:=artist.hours->extract(dow from p_day)::int; local_end:=end_at at time zone 'Europe/Athens';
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
revoke all on function salon.site_admin_booking_edit_load(uuid),salon.site_admin_edit_booking(uuid,text,text,date,time,text[],text,text,text,text,boolean,numeric,numeric) from public,anon,authenticated;
grant execute on function salon.site_admin_booking_edit_load(uuid),salon.site_admin_edit_booking(uuid,text,text,date,time,text[],text,text,text,text,boolean,numeric,numeric) to authenticated;
select cron.schedule('salon-edit-audit-retention','33 3 * * *',$$delete from salon_private.site_booking_edits where edited_at<now()-interval '90 days'$$);
commit;
