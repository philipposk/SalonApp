-- Website traffic, counted by the site itself (no cookies, no third-party trackers).
-- One row per page view or event. The visitor id is a hash of IP + browser + day + a server secret,
-- so the same person can't be followed from one day to the next and the IP is never stored.
create table if not exists salon.site_hits (
  id bigint generated always as identity primary key,
  at timestamptz not null default now(),
  day date not null default (now() at time zone 'Europe/Athens')::date,
  visitor text not null,
  ev text not null default 'view',      -- view | book | order | club | gift | tryon | error
  path text not null,
  source text not null default 'direct', -- where the visit came from: Google, Instagram, QR, ...
  campaign text,
  country text,
  device text,                           -- mobile | tablet | desktop
  lang text,
  detail text
);
create index if not exists site_hits_day on salon.site_hits (day, visitor);
alter table salon.site_hits enable row level security;
revoke all on salon.site_hits from anon, authenticated;

-- Called only by the site's server (/api/hit) with the server secret shared with the try-on counter.
create or replace function salon.site_hit(p_secret text, p_visitor text, p_ev text, p_path text, p_source text,
  p_campaign text, p_country text, p_device text, p_lang text, p_detail text)
returns boolean language plpgsql security definer set search_path = salon, public as $$
declare v_day date := (now() at time zone 'Europe/Athens')::date;
begin
  if not exists (select 1 from site_tryon_config
                 where secret_hash = encode(sha256(convert_to(coalesce(p_secret, ''), 'UTF8')), 'hex')) then
    return false;
  end if;
  if length(coalesce(p_visitor, '')) < 16 or coalesce(p_path, '') = '' then return false; end if;
  -- A runaway script or a bot can't flood the table: at most 300 rows per visitor per day.
  if (select count(*) from site_hits where day = v_day and visitor = p_visitor) >= 300 then return false; end if;
  insert into site_hits (day, visitor, ev, path, source, campaign, country, device, lang, detail)
  values (v_day, left(p_visitor, 40),
          case when p_ev in ('view','book','order','club','gift','tryon','error') then p_ev else 'view' end,
          left(p_path, 200), left(coalesce(nullif(p_source, ''), 'direct'), 60), left(nullif(p_campaign, ''), 80),
          left(nullif(p_country, ''), 2), left(nullif(p_device, ''), 10), left(nullif(p_lang, ''), 5), left(nullif(p_detail, ''), 300));
  return true;
end $$;
revoke all on function salon.site_hit(text, text, text, text, text, text, text, text, text, text) from public;
grant execute on function salon.site_hit(text, text, text, text, text, text, text, text, text, text) to anon, authenticated, service_role;

-- Admin > Traffic: everything the screen shows for the last p_days days, in one call.
create or replace function salon.site_traffic(p_days int default 30)
returns jsonb language plpgsql stable security definer set search_path = salon, public as $$
declare
  v_from date := (now() at time zone 'Europe/Athens')::date - greatest(least(coalesce(p_days, 30), 400), 1) + 1;
  r jsonb;
begin
  if not site_is_admin() then raise exception 'forbidden'; end if;
  with h as (select * from site_hits where day >= v_from),
  v as (select * from h where ev = 'view'),
  -- a visitor's source is the one they arrived with that day
  vs as (select distinct on (day, visitor) day, visitor, source from h order by day, visitor, at)
  select jsonb_build_object(
    'from', v_from,
    'views', (select count(*) from v),
    'visitors', (select count(*) from (select distinct day, visitor from v) x),
    'events', coalesce((select jsonb_object_agg(ev, n) from (select ev, count(*) n from h where ev <> 'view' group by ev) x), '{}'::jsonb),
    'days', coalesce((select jsonb_agg(jsonb_build_object('d', d, 'visitors', vis, 'views', vw, 'book', bk) order by d) from (
        select day d, count(distinct visitor) filter (where ev = 'view') vis, count(*) filter (where ev = 'view') vw, count(*) filter (where ev = 'book') bk
        from h group by day) x), '[]'::jsonb),
    'sources', coalesce((select jsonb_agg(jsonb_build_object('k', source, 'visitors', n, 'book', b) order by n desc) from (
        select vs.source, count(*) n,
          (select count(*) from h where h.ev = 'book' and h.source = vs.source) b
        from vs group by vs.source order by n desc limit 15) x), '[]'::jsonb),
    'pages', coalesce((select jsonb_agg(jsonb_build_object('k', path, 'views', n) order by n desc) from (
        select path, count(*) n from v group by path order by n desc limit 15) x), '[]'::jsonb),
    'countries', coalesce((select jsonb_agg(jsonb_build_object('k', country, 'visitors', n) order by n desc) from (
        select coalesce(country, '?') country, count(distinct (day, visitor)) n from v group by 1 order by n desc limit 10) x), '[]'::jsonb),
    'devices', coalesce((select jsonb_agg(jsonb_build_object('k', device, 'visitors', n) order by n desc) from (
        select coalesce(device, '?') device, count(distinct (day, visitor)) n from v group by 1 order by n desc) x), '[]'::jsonb),
    'campaigns', coalesce((select jsonb_agg(jsonb_build_object('k', campaign, 'visitors', n) order by n desc) from (
        select campaign, count(distinct (day, visitor)) n from h where campaign is not null group by 1 order by n desc limit 10) x), '[]'::jsonb),
    'errors', coalesce((select jsonb_agg(jsonb_build_object('at', at, 'path', path, 'detail', detail) order by at desc) from (
        select at, path, detail from h where ev = 'error' order by at desc limit 20) x), '[]'::jsonb)
  ) into r;
  return r;
end $$;
revoke all on function salon.site_traffic(int) from public, anon;
grant execute on function salon.site_traffic(int) to authenticated;
