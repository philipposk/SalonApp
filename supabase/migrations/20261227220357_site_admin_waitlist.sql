-- Additive, no booking/availability authority replacement. No seed data or existing row writes.
begin;
create schema if not exists salon_private;
create table salon_private.site_waitlist (
 id uuid primary key,
 revision integer not null default 1 check(revision>0),
 wanted_at timestamptz not null,
 service_ids text[] not null check(cardinality(service_ids) between 1 and 20),
 service_names text not null,
 preferred_staff text,
 customer_name text not null check(length(customer_name) between 1 and 120),
 customer_phone text check(customer_phone is null or length(customer_phone)<=30),
 notes text check(notes is null or length(notes)<=2000),
 status text not null default 'waiting' check(status in ('waiting','contacted','resolved','cancelled')),
 booking_id uuid unique references salon.site_bookings(id) on delete set null,
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now(),
 created_by text not null,
 updated_by text not null
);
create index site_waitlist_active_wanted on salon_private.site_waitlist(wanted_at,id) where status in ('waiting','contacted');
alter table salon_private.site_waitlist enable row level security;
revoke all on salon_private.site_waitlist from public,anon,authenticated;
-- No direct SELECT policy. Only admin-checked narrowed RPCs; no token, actor or internal columns returned.
create function salon_private.site_waitlist_phone(p_phone text) returns text
language sql immutable set search_path=pg_catalog as $$
 select case when p_phone is null or btrim(p_phone)='' or btrim(p_phone)='-' or regexp_replace(p_phone,'[^0-9]','','g') ~ '^0+$' then null else btrim(p_phone) end
$$;
revoke all on function salon_private.site_waitlist_phone(text) from public,anon,authenticated;
create function salon.site_admin_waitlist_create(p_id uuid,p_wanted_at timestamptz,p_service_ids text[],p_preferred_staff text,p_name text,p_phone text,p_notes text) returns uuid
language plpgsql security definer set search_path=pg_catalog as $$
declare v_name text:=btrim(coalesce(p_name,'')); v_phone text:=salon_private.site_waitlist_phone(p_phone); v_note text:=nullif(btrim(coalesce(p_notes,'')),''); v_names text; v_count int; v_actor text; v_existing salon_private.site_waitlist;
begin
 if salon.site_is_admin() is not true then raise exception 'not_admin'; end if;
 select (salon.site_me()).id into v_actor;
 if p_id is null or p_wanted_at is null or p_wanted_at<now() or p_wanted_at>now()+interval '366 days' then raise exception 'invalid_request'; end if;
 if length(v_name) not between 1 and 120 or v_name ~ '[[:cntrl:]]' or length(v_note)>2000 then raise exception 'invalid_details'; end if;
 if v_phone is not null and (length(v_phone)>30 or v_phone !~ '^[+0-9() -]+$' or length(regexp_replace(v_phone,'[^0-9]','','g')) not between 6 and 20) then raise exception 'invalid_phone'; end if;
 if coalesce(cardinality(p_service_ids),0) not between 1 and 20 or exists(select 1 from unnest(p_service_ids) x where x is null) then raise exception 'invalid_services'; end if;
 select count(*)::int,string_agg(s.name,' + ' order by s.sort,s.id) into v_count,v_names from salon.site_services s where s.active and s.id=any(p_service_ids);
 if v_count<>cardinality(p_service_ids) then raise exception 'invalid_services'; end if;
 if p_preferred_staff is not null and not exists(select 1 from salon.site_staff s where s.id=p_preferred_staff and s.active and s.listed and (cardinality(s.service_ids)=0 or s.service_ids @> p_service_ids)) then raise exception 'invalid_staff'; end if;
 insert into salon_private.site_waitlist(id,wanted_at,service_ids,service_names,preferred_staff,customer_name,customer_phone,notes,created_by,updated_by)
 values(p_id,p_wanted_at,p_service_ids,v_names,p_preferred_staff,v_name,v_phone,v_note,v_actor,v_actor) on conflict(id) do nothing;
 select * into v_existing from salon_private.site_waitlist w where w.id=p_id;
 if v_existing.wanted_at is distinct from p_wanted_at or v_existing.service_ids is distinct from p_service_ids or v_existing.preferred_staff is distinct from p_preferred_staff or v_existing.customer_name is distinct from v_name or v_existing.customer_phone is distinct from v_phone or v_existing.notes is distinct from v_note then raise exception 'request_conflict'; end if;
 return p_id;
end $$;
create function salon.site_admin_waitlist_list(p_query text default '',p_status text default 'pending',p_limit int default 100,p_offset int default 0)
returns table(id uuid,revision int,wanted_at timestamptz,service_ids text[],service_names text,preferred_staff text,preferred_name text,customer_name text,customer_phone text,notes text,status text,booking_id uuid,created_at timestamptz)
language plpgsql stable security definer set search_path=pg_catalog as $$
declare v_q text:=lower(btrim(coalesce(p_query,''))); v_digits text:=regexp_replace(coalesce(p_query,''),'[^0-9]','','g');
begin
 if salon.site_is_admin() is not true then raise exception 'not_admin'; end if;
 if p_status is null or p_status not in ('pending','waiting','contacted','resolved','cancelled','all') or p_limit is null or p_limit not between 1 and 100 or p_offset is null or p_offset not between 0 and 10000 or length(v_q)>160 then raise exception 'invalid_filter'; end if;
 return query select w.id,w.revision,w.wanted_at,w.service_ids,w.service_names,w.preferred_staff,s.name,w.customer_name,w.customer_phone,w.notes,w.status,w.booking_id,w.created_at
 from salon_private.site_waitlist w left join salon.site_staff s on s.id=w.preferred_staff
 where (p_status='all' or (p_status='pending' and w.status in ('waiting','contacted')) or w.status=p_status)
 and (v_q='' or strpos(lower(w.customer_name),v_q)>0 or (w.customer_phone is not null and v_q ~ '^[+0-9() -]+$' and length(v_digits)>=3 and v_digits !~ '^0+$' and strpos(regexp_replace(w.customer_phone,'[^0-9]','','g'),v_digits)>0))
 order by w.wanted_at,w.id limit p_limit offset p_offset;
end $$;
create function salon.site_admin_waitlist_status(p_id uuid,p_revision int,p_status text) returns int
language plpgsql security definer set search_path=pg_catalog as $$
declare v_revision int; v_actor text;
begin
 if salon.site_is_admin() is not true then raise exception 'not_admin'; end if;
 if p_status is null or p_status not in ('waiting','contacted','cancelled') or p_revision is null then raise exception 'invalid_state'; end if;
 select (salon.site_me()).id into v_actor;
 update salon_private.site_waitlist w set status=p_status,revision=w.revision+1,updated_at=now(),updated_by=v_actor
 where w.id=p_id and w.revision=p_revision and w.status in ('waiting','contacted') returning w.revision into v_revision;
 if v_revision is null then raise exception 'stale_request'; end if;
 return v_revision;
end $$;
create function salon.site_admin_waitlist_book(p_id uuid,p_revision int,p_staff text,p_starts_at timestamptz) returns uuid
language plpgsql security definer set search_path=pg_catalog as $$
declare w salon_private.site_waitlist; v_book uuid; v_actor text;
begin
 if salon.site_is_admin() is not true then raise exception 'not_admin'; end if;
 select * into w from salon_private.site_waitlist x where x.id=p_id for update;
 if not found then raise exception 'request_missing'; end if;
 if w.status='resolved' and w.booking_id is not null then return w.booking_id; end if;
 if w.status not in ('waiting','contacted') or p_revision is distinct from w.revision then raise exception 'stale_request'; end if;
 if p_starts_at is null or p_starts_at<now() then raise exception 'past'; end if;
 if w.preferred_staff is not null and p_staff is distinct from w.preferred_staff then raise exception 'preferred_staff_required'; end if;
 select (salon.site_me()).id into v_actor;
 -- Existing authoritative booking RPC validates actual service duration, active qualifications, working day, collisions and customer data; same transaction.
 select b.id into strict v_book from salon.site_book(w.service_ids,p_staff,p_starts_at,w.customer_name,coalesce(w.customer_phone,'-'),'',w.notes) b;
 update salon_private.site_waitlist x set status='resolved',booking_id=v_book,revision=x.revision+1,updated_by=v_actor,updated_at=now() where x.id=p_id;
 return v_book;
end $$;
revoke all on function salon.site_admin_waitlist_create(uuid,timestamptz,text[],text,text,text,text) from public,anon,authenticated;
revoke all on function salon.site_admin_waitlist_list(text,text,int,int) from public,anon,authenticated;
revoke all on function salon.site_admin_waitlist_status(uuid,int,text) from public,anon,authenticated;
revoke all on function salon.site_admin_waitlist_book(uuid,int,text,timestamptz) from public,anon,authenticated;
grant execute on function salon.site_admin_waitlist_create(uuid,timestamptz,text[],text,text,text,text),salon.site_admin_waitlist_list(text,text,int,int),salon.site_admin_waitlist_status(uuid,int,text),salon.site_admin_waitlist_book(uuid,int,text,timestamptz) to authenticated;
commit;
