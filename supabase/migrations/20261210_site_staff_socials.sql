-- Optional links follow the existing own-row / administrator staff RLS.
-- A blank/missing setting preserves the Instagram already shown on the site.
begin;
alter table salon.site_staff
  add column if not exists social_links jsonb not null default '{}'::jsonb;

alter table salon.site_staff add constraint site_staff_social_links_supported check (
  case when jsonb_typeof(social_links) = 'object' then
    (social_links - 'facebook' - 'tiktok' - 'youtube') = '{}'::jsonb
    and (not social_links ? 'facebook' or (
      jsonb_typeof(social_links -> 'facebook') = 'string'
      and length(social_links ->> 'facebook') <= 512
      and (social_links ->> 'facebook') ~ '^https://((www|m)\.)?facebook\.com/[^[:space:]\\]+$'))
    and (not social_links ? 'tiktok' or (
      jsonb_typeof(social_links -> 'tiktok') = 'string'
      and length(social_links ->> 'tiktok') <= 512
      and (social_links ->> 'tiktok') ~ '^https://(www\.)?tiktok\.com/[^[:space:]\\]+$'))
    and (not social_links ? 'youtube' or (
      jsonb_typeof(social_links -> 'youtube') = 'string'
      and length(social_links ->> 'youtube') <= 512
      and (social_links ->> 'youtube') ~ '^https://((www|m)\.)?youtube\.com/[^[:space:]\\]+$'))
  else false end
);

-- The extra field must be appended to keep the view's existing column order and grants.
create or replace view salon.site_staff_public with (security_invoker = false) as
  select s.id, s.slug, s.name, s.title, s.bio, s.specialties, s.service_ids, s.photo_url, s.gallery,
    case when cfg.show_links is not false then s.instagram end as instagram, s.hours, s.sort,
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
language sql stable security definer set search_path = salon, public, extensions as $$
  select s.id, s.slug, s.name, s.title, s.bio, s.specialties, s.service_ids, s.photo_url, s.gallery,
    case when cfg.show_links is not false then s.instagram end as instagram, s.hours, s.sort,
    case when cfg.show_links is not false then s.social_links else '{}'::jsonb end as social_links
  from site_staff s
  cross join lateral (
    select (select (data -> 'show_staff_socials') is distinct from 'false'::jsonb
      from site_settings where id = 1) as show_links
  ) cfg
  where s.active and s.slug = p_slug limit 1
$$;
commit;
