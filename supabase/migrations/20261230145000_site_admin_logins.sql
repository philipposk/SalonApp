-- Own login for each admin.
-- login_only: a person who only signs in. Never on the website or bookable, and not in the Team list.
-- A technician who is also an admin keeps their one row, with login_only false.
set search_path = salon, public, extensions;

alter table salon.site_staff add column if not exists login_only boolean not null default false;
update salon.site_staff set login_only = true where id in ('owner', 'admin-emily') and not listed;
alter table salon.site_staff add constraint site_staff_login_only_hidden check (not (login_only and listed));

create or replace function salon.site_staff_guard() returns trigger language plpgsql set search_path to 'salon', 'public', 'extensions' as $$
begin
  if current_user in ('anon', 'authenticated') and not site_is_admin() then
    new.id := old.id; new.is_admin := old.is_admin; new.email := old.email; new.active := old.active; new.listed := old.listed; new.slug := old.slug; new.sort := old.sort; new.login_only := old.login_only;
  end if;
  if current_user in ('anon', 'authenticated') and old.is_admin and old.active and old.email is not null
     and not (new.is_admin and new.active and new.email is not null)
     and not exists (select 1 from site_staff s where s.id <> old.id and s.is_admin and s.active and s.email is not null) then
    raise exception 'last_admin';
  end if;
  return new;
end $$;

-- No public page for a login, not even by its address. Unlisted technicians keep theirs, as before.
create or replace function salon.site_staff_profile(p_slug text) returns setof salon.site_staff_public
language sql stable security definer set search_path to 'pg_catalog', 'salon' as $$
  select s.id, s.slug, s.name, s.title, s.bio, s.specialties, s.service_ids, s.photo_url, s.gallery,
    case when cfg.show_links is not false then s.instagram end as instagram, '[null,null,null,null,null,null,null]'::jsonb as hours, s.sort,
    case when cfg.show_links is not false then s.social_links else '{}'::jsonb end as social_links
  from salon.site_staff s
  cross join lateral (
    select (select (data -> 'show_staff_socials') is distinct from 'false'::jsonb
      from salon.site_settings where id = 1) as show_links
  ) cfg
  where s.active and not s.login_only and s.slug = p_slug limit 1
$$;

-- Sign-in codes by email, sent by the edge function salon-admin-code.
create table if not exists salon_private.site_code_sends (email text not null, at timestamptz not null default now());
create index if not exists site_code_sends_at on salon_private.site_code_sends (at);
revoke all on salon_private.site_code_sends from public, anon, authenticated;

-- The address to send to, or null: not on the team, or asked too often (one in 45 seconds, 6 an hour, 40 an hour in all).
create or replace function salon.site_admin_code_start(p_email text) returns text
language plpgsql security definer set search_path to 'pg_catalog' as $$
declare v text := (select lower(email) from salon.site_staff where active and lower(email) = lower(btrim(p_email)) limit 1);
begin
  if v is null then return null; end if;
  perform pg_advisory_xact_lock(hashtext('salon.site_code_sends'));
  delete from salon_private.site_code_sends where at < now() - interval '1 hour';
  if exists (select 1 from salon_private.site_code_sends where email = v and at > now() - interval '45 seconds')
    or (select count(*) filter (where email = v) >= 6 or count(*) >= 40 from salon_private.site_code_sends) then return null; end if;
  insert into salon_private.site_code_sends (email) values (v);
  return v;
end $$;

create or replace function salon.site_admin_code_mail(p_email text, p_code text) returns void
language plpgsql security definer set search_path to 'pg_catalog' as $$
declare v_key text := (select decrypted_secret from vault.decrypted_secrets where name = 'resend_api_key');
begin
  if v_key is null then raise exception 'no_mail_key'; end if;
  if p_code !~ '^[0-9]{6,10}$' or not exists (select 1 from salon.site_staff where active and lower(email) = lower(p_email)) then raise exception 'bad_request'; end if;
  perform net.http_post(url := 'https://api.resend.com/emails',
    headers := jsonb_build_object('Authorization', 'Bearer ' || v_key, 'Content-Type', 'application/json'),
    body := jsonb_build_object('from', salon_private.site_mail_cfg() ->> 'from', 'to', jsonb_build_array(p_email),
      'subject', p_code || ' είναι ο κωδικός σύνδεσης',
      'html', '<div style="font-family:-apple-system,Segoe UI,Helvetica,Arial,sans-serif;max-width:480px;margin:0 auto;color:#2b1a1c;line-height:1.5">'
        || '<div style="font-size:13px;letter-spacing:.3em;color:#60171D;margin:8px 0 20px">EMILY NAIL BAR</div>'
        || '<p style="margin:0 0 8px">Κωδικός σύνδεσης στη διαχείριση:</p><p style="font-size:30px;letter-spacing:.2em;margin:0 0 16px"><b>' || p_code || '</b></p>'
        || '<p style="margin:0;color:#6b5a5c">Γράψε τον στη σελίδα σύνδεσης. Αν δεν τον ζήτησες, αγνόησε αυτό το email.</p></div>'));
end $$;

revoke all on function salon.site_admin_code_start(text), salon.site_admin_code_mail(text, text) from public, anon, authenticated;
grant execute on function salon.site_admin_code_start(text), salon.site_admin_code_mail(text, text) to service_role;
