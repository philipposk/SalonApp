begin;
-- Keep identical public view/profile row type. Staff shift times are private; authenticated
-- admin scheduling continues to use its separately authorized roster/profile functions.
create or replace view salon.site_staff_public with (security_invoker = false) as
  select s.id, s.slug, s.name, s.title, s.bio, s.specialties, s.service_ids, s.photo_url, s.gallery,
    case when cfg.show_links is not false then s.instagram end as instagram, '[null,null,null,null,null,null,null]'::jsonb as hours, s.sort,
    case when cfg.show_links is not false then s.social_links else '{}'::jsonb end as social_links
  from salon.site_staff s
  cross join lateral (
    select (select (data -> 'show_staff_socials') is distinct from 'false'::jsonb
      from salon.site_settings where id = 1) as show_links
  ) cfg
  where s.active and s.listed;

-- Preserve the direct-link behavior for active, unlisted staff and apply the same masking.
create or replace function salon.site_staff_profile(p_slug text)
returns setof salon.site_staff_public
language sql stable security definer set search_path = pg_catalog, salon as $$
  select s.id, s.slug, s.name, s.title, s.bio, s.specialties, s.service_ids, s.photo_url, s.gallery,
    case when cfg.show_links is not false then s.instagram end as instagram, '[null,null,null,null,null,null,null]'::jsonb as hours, s.sort,
    case when cfg.show_links is not false then s.social_links else '{}'::jsonb end as social_links
  from salon.site_staff s
  cross join lateral (
    select (select (data -> 'show_staff_socials') is distinct from 'false'::jsonb
      from salon.site_settings where id = 1) as show_links
  ) cfg
  where s.active and s.slug = p_slug limit 1
$$;

-- Existing privileged Desk API returned only exception rows and supplemented them with public weekly shifts.
-- Once public shifts are masked, preserve exactly the legacy selected-day view: public listed active team,
-- the authenticated staff's own record, existing date exceptions and admin's active team. No raw week or PII.
do $$begin if (select md5(prosrc) from pg_proc where oid='salon.site_desk_date_hours(date)'::regprocedure) is distinct from 'eafbaf5895dbc7e5a5a58c24d0faedd6' then raise exception 'Unexpected Desk date-hours authority: reconcile'; end if;end$$;
create or replace function salon.site_desk_date_hours(p_day date) returns table(staff_id text,hours jsonb)
language plpgsql stable security definer set search_path=pg_catalog,salon as $$
begin
 if not salon.site_is_staff() then raise exception 'not_staff'; end if;
 return query select s.id,coalesce(salon.site_staff_day_hours(s.id,p_day),'null'::jsonb) from salon.site_staff s
 where p_day is not null and s.active and (s.listed or salon.site_is_admin() or s.id=(salon.site_me()).id
 or exists(select 1 from salon_private.dot_staff_date_hours o where o.staff_id=s.id and o.day=p_day))
 order by s.sort,s.id;
end $$;
revoke all on function salon.site_desk_date_hours(date) from public,anon,authenticated;
grant execute on function salon.site_desk_date_hours(date) to authenticated;
commit;
