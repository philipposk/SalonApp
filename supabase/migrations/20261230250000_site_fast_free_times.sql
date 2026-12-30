-- Free times, 50 times faster (0.7 s to 0.015 s for 14 days). Same rules, same answers: the opening rules
-- were asked again for every start time of every technician; now once per day, and the bookings are read once.
create or replace function salon.site_date_available_starts(p_service_ids text[], p_artist text, p_from date, p_days integer, p_id uuid default null::uuid, p_token text default null::text)
 returns table(day date, starts_at timestamp with time zone[])
 language plpgsql stable security definer set search_path to 'pg_catalog', 'salon'
as $function$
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
 open_days as materialized (select a.d from days a where salon_private.site_online_day_ok((a.d+time '12:00') at time zone 'Europe/Athens') is null),
 qualified as (select s.id from salon.site_staff s where s.active and s.listed and (p_artist is null or s.id=p_artist) and (cardinality(s.service_ids)=0 or s.service_ids @> ids)),
 intervals as materialized (select q.id,d.d,salon.site_staff_day_hours(q.id,d.d) h,cfg->'hours'->extract(dow from d.d)::int shop from qualified q cross join open_days d),
 bounds as materialized (select i.id,i.d,greatest((i.h->>'open')::time,(i.shop->>'open')::time) lo,least((i.h->>'close')::time,(i.shop->>'close')::time) hi from intervals i
  where jsonb_typeof(i.h)='object' and jsonb_typeof(i.shop)='object'),
 busy as materialized (select b2.staff_id,b2.starts_at s,b2.ends_at e from salon.site_bookings b2 where b2.status='confirmed' and (p_id is null or b2.id<>p_id)
  and b2.ends_at>(p_from::timestamp at time zone 'Europe/Athens') and b2.starts_at<((p_from+p_days+1)::timestamp at time zone 'Europe/Athens')),
 times as materialized (select b.id,b.d,(t at time zone 'Europe/Athens') z from bounds b
  cross join lateral generate_series(b.d+b.lo,b.d+b.hi-make_interval(mins=>dur),make_interval(mins=>step)) t),
 grouped as (select s.d,array_agg(distinct s.z order by s.z) ts from times s where s.z>=now()+interval '30 min'
   and not exists(select 1 from busy x where x.staff_id=s.id and x.s<s.z+make_interval(mins=>dur) and x.e>s.z) group by s.d)
 select a.d,coalesce(g.ts,array[]::timestamptz[]) from days a left join grouped g on g.d=a.d order by a.d;
end $function$;

-- On a weak connection a client can press Book again after minutes without knowing the first try worked.
-- The very same request now gets the same booking back for 10 minutes instead of 1, never a second one.
do $$
declare d text := pg_get_functiondef('salon.site_book(text[],text,timestamptz,text,text,text,text)'::regprocedure);
begin
  if position('interval ''10 minutes'' and b.status = ''confirmed''' in d) > 0 then return; end if;
  if (length(d) - length(replace(d, 'b.created_at > now() - interval ''1 minute''', ''))) <> length('b.created_at > now() - interval ''1 minute''') then
    raise exception 'site_book is not the version this change was written for';
  end if;
  execute replace(d, 'b.created_at > now() - interval ''1 minute''', 'b.created_at > now() - interval ''10 minutes''');
end $$;
