-- Admin client search (Admin > find a client's bookings, cancel one that was found).
-- These objects went live on Dec 27 2026 without a migration record. This file was rebuilt on
-- Dec 28 from the live definitions (pg_get_functiondef, table columns, constraints, grants, cron job)
-- so the repo can recreate them. It is written to be safe to run where they already exist.
begin;
create table if not exists salon_private.site_client_search_audit(
 actor text not null,
 minute timestamptz not null,
 action text not null check (action = any (array['lookup'::text, 'cancel'::text])),
 attempts integer not null check (attempts > 0),
 primary key (actor, minute, action)
);
alter table salon_private.site_client_search_audit enable row level security;
revoke all on salon_private.site_client_search_audit from public,anon,authenticated;

create or replace function salon_private.site_client_search_audit(action_name text)
 returns void
 language plpgsql
 security definer
 set search_path to 'pg_catalog'
as $function$
declare actor_id text; n integer;
begin
 if salon.site_is_admin() is not true then raise exception 'forbidden'; end if;
 actor_id:=(salon.site_me()).id;
 if actor_id is null then raise exception 'forbidden'; end if;
 delete from salon_private.site_client_search_audit where minute<now()-interval '7 days';
 insert into salon_private.site_client_search_audit(actor,minute,action,attempts) values(actor_id,date_trunc('minute',now()),action_name,1)
 on conflict(actor,minute,action) do update set attempts=site_client_search_audit.attempts+1 returning attempts into n;
 if n>60 then raise exception 'too_many_searches'; end if;
end $function$;

create or replace function salon_private.site_client_search_name(v text)
 returns text
 language sql
 immutable strict
 set search_path to 'pg_catalog'
as $function$
 select lower(translate(v,'ΑΒΓΔΕΖΗΘΙΚΛΜΝΞΟΠΡΣΤΥΦΧΨΩΆΈΉΊΌΎΏΪΫάέήίόύώϊϋΐΰς','αβγδεζηθικλμνξοπρστυφχψωαεηιουωιυαεηιουωιυιυσ'));
$function$;

create or replace function salon_private.site_client_search_phone(v text)
 returns text
 language sql
 immutable strict
 set search_path to 'pg_catalog'
as $function$
 select case when d ~ '^0030[0-9]{10}$' then right(d,10) when d ~ '^30[0-9]{10}$' then right(d,10) else d end
 from (select regexp_replace(v,'[^0-9]','','g') d) q;
$function$;

create or replace function salon.site_find_client_bookings(p_query text)
 returns table(id uuid, staff_id text, staff_name text, starts_at timestamp with time zone, ends_at timestamp with time zone, customer_name text, customer_phone text, status text, service_names text)
 language plpgsql
 security definer
 set search_path to 'pg_catalog'
as $function$
declare term text:=trim(p_query); digits text; isphone boolean;
begin
 if salon.site_is_admin() is not true then raise exception 'forbidden'; end if;
 if term is null or length(term)>100 then raise exception 'invalid_search'; end if;
 isphone:=term ~ '^[0-9+(). -]+$';digits:=salon_private.site_client_search_phone(term);
 if (isphone and length(digits)<4) or (not isphone and length(term)<3) then raise exception 'invalid_search'; end if;
 perform salon_private.site_client_search_audit('lookup');
 return query select b.id,b.staff_id,coalesce(s.name,'—'),b.starts_at,b.ends_at,b.customer_name,b.customer_phone,b.status,b.service_names
 from salon.site_bookings b left join salon.site_staff s on s.id=b.staff_id
 where b.kind='booking' and b.customer_name<>'-' and b.starts_at>=now()-interval '3 years'
 and (case when isphone then right(salon_private.site_client_search_phone(b.customer_phone),length(digits))=digits
          else strpos(salon_private.site_client_search_name(b.customer_name),salon_private.site_client_search_name(term))>0 end)
 order by (b.status='confirmed' and b.starts_at>=now()) desc,
 case when b.status='confirmed' and b.starts_at>=now() then b.starts_at end asc,b.starts_at desc,b.id limit 40;
end $function$;

create or replace function salon.site_cancel_found_booking(p_id uuid, p_start timestamp with time zone, p_staff text, p_name text, p_phone text)
 returns boolean
 language plpgsql
 security definer
 set search_path to 'pg_catalog'
as $function$
declare n integer;
begin
 if salon.site_is_admin() is not true then raise exception 'forbidden'; end if;
 perform salon_private.site_client_search_audit('cancel');
 update salon.site_bookings b set status='cancelled' where b.id=p_id and b.kind='booking' and b.status='confirmed'
 and b.starts_at=p_start and b.starts_at>=now() and b.staff_id=p_staff and b.customer_name=p_name and b.customer_phone=p_phone;
 get diagnostics n=row_count;
 return n=1;
end $function$;

revoke all on function salon_private.site_client_search_audit(text),salon_private.site_client_search_name(text),salon_private.site_client_search_phone(text) from public,anon,authenticated;
revoke all on function salon.site_find_client_bookings(text),salon.site_cancel_found_booking(uuid,timestamptz,text,text,text) from public,anon,authenticated;
grant execute on function salon.site_find_client_bookings(text),salon.site_cancel_found_booking(uuid,timestamptz,text,text,text) to authenticated;
select cron.schedule('salon-client-lookup-audit-retention','29 3 * * *',$$delete from salon_private.site_client_search_audit where minute<now()-interval '7 days'$$);
commit;
