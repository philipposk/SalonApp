-- Staff sign-in is invite-only: the website only sends a sign-in email to addresses an admin added under Team.
-- Returns true/false and nothing else; the sign-in page shows the same message either way.
create or replace function salon.site_can_sign_in(p_email text) returns boolean
language sql stable security definer set search_path = salon, public as $$
  select exists (select 1 from site_staff where active and lower(email) = lower(trim(p_email)))
$$;
revoke all on function salon.site_can_sign_in(text) from public;
grant execute on function salon.site_can_sign_in(text) to anon, authenticated;

-- The starter contact email was a placeholder; contact details are set by the owner under Salon info.
update salon.site_settings set data = jsonb_set(data, '{email}', '""') where id = 1 and data ->> 'email' = 'info@emilysnailbar.gr';
