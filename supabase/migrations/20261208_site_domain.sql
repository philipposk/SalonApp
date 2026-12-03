-- The salon moved to its own domain: links in emails point to https://emilynailbar.gr.
create or replace function salon_private.site_mail_cfg() returns jsonb language sql stable security definer set search_path = salon, public as $$
  select jsonb_build_object('client', true, 'salon', true, 'from', 'Emily Nail Bar <noreply@6x7.gr>', 'site', 'https://emilynailbar.gr')
    || coalesce((select data -> 'mail' from site_settings where id = 1), '{}'::jsonb)
$$;
