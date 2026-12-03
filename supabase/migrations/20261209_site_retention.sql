-- How long personal data is kept (matches the Privacy page):
--   page-view counts 13 months; sent booking emails 90 days; WhatsApp assistant messages 90 days;
--   bookings and shop reservations: names, phones, emails and notes removed 3 years after the date.
create or replace function salon_private.site_retention() returns void
language plpgsql security definer set search_path = salon, public as $$
begin
  delete from salon.site_hits where at < now() - interval '13 months';
  delete from salon.site_mail where sent_at is not null and sent_at < now() - interval '90 days';
  delete from salon.site_wa_log where created_at < now() - interval '90 days';
  update salon.site_bookings set customer_name = '-', customer_phone = '', customer_email = null, notes = null
    where ends_at < now() - interval '3 years' and customer_name <> '-';
  update salon.site_orders set customer_name = '-', customer_phone = '', customer_email = null, notes = null
    where created_at < now() - interval '3 years' and customer_name <> '-';
end $$;
revoke all on function salon_private.site_retention() from public, anon, authenticated;
select cron.schedule('salon-retention', '17 3 * * *', 'select salon_private.site_retention()');

-- "Delete my card" on /account (was left out when the club went live).
create or replace function salon.site_club_leave() returns void
language plpgsql security definer set search_path = salon, public, extensions as $$
begin
  if auth.uid() is null then return; end if;
  perform site_circle_leave();
  update site_bookings set member_id = null where member_id = auth.uid();
  update site_orders set member_id = null where member_id = auth.uid();
  delete from site_members where id = auth.uid();
end $$;
grant execute on function salon.site_club_leave() to authenticated;
