begin;
-- Additive read-only wrapper. V1 is authoritative for starts (and checks manage capability,
-- date window, current blocking time, and overlap rules). Never expose roster, duration or bookings.
create function salon.site_date_available_starts_v2(p_service_ids text[],p_artist text,p_from date,p_days integer,p_id uuid default null,p_token text default null)
returns table(day date,status text,starts_at timestamptz[])
language plpgsql stable security definer set search_path=pg_catalog,salon as $$
declare ids text[]:=p_service_ids; dur int; cfg jsonb; r record; has_qualified boolean; has_interval boolean; has_fit boolean;
begin
 -- A manage operation uses the previous booking's selection, never an arbitrary caller selection.
 if p_id is not null or p_token is not null then
  select b.service_ids into ids from salon.site_bookings b where b.id=p_id and b.manage_token=p_token
   and b.status='confirmed' and b.kind='booking' and b.starts_at>now();
  if not found then raise exception 'not_found'; end if;
 end if;
 select sum(s.duration) into dur from salon.site_services s where s.active and s.id=any(ids);
 select data into cfg from salon.site_settings where id=1;
 -- A single call to v1 retains whatever verified scheduling/priority rules main uses.
 for r in select a.day,a.starts_at from salon.site_date_available_starts(p_service_ids,p_artist,p_from,p_days,p_id,p_token) a loop
  day:=r.day; starts_at:=r.starts_at;
  if cardinality(starts_at)>0 then status:='free'; return next; continue; end if;
  with qualified as (select s.id from salon.site_staff s where s.active and s.listed and (p_artist is null or s.id=p_artist) and (cardinality(s.service_ids)=0 or s.service_ids @> ids)),
  effective as (select salon.site_staff_day_hours(q.id,r.day) h,cfg->'hours'->extract(dow from r.day)::int shop from qualified q),
  valid_bounds as (select greatest((e.h->>'open')::time,(e.shop->>'open')::time) lo,least((e.h->>'close')::time,(e.shop->>'close')::time) hi from effective e where jsonb_typeof(e.h)='object' and jsonb_typeof(e.shop)='object')
  select exists(select 1 from qualified),exists(select 1 from valid_bounds b where b.lo<b.hi),exists(select 1 from valid_bounds b where b.hi-b.lo>=make_interval(mins=>dur))
  into has_qualified,has_interval,has_fit;
  status:=case when not has_qualified then 'unavailable' when not has_interval then 'closed' when not has_fit then 'unavailable' else 'full' end;
  return next;
 end loop;
end $$;
revoke all on function salon.site_date_available_starts_v2(text[],text,date,integer,uuid,text) from public;
grant execute on function salon.site_date_available_starts_v2(text[],text,date,integer,uuid,text) to anon,authenticated;
commit;
