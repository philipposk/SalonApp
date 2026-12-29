-- Keeps the promise on the Privacy page for data added after the first retention job:
-- the waiting list goes 12 months after its last update; staff notes on a booking go with the
-- client's details, 3 years after the visit. Everything else is unchanged.
do $$ begin
  if md5(pg_get_functiondef('salon_private.site_retention()'::regprocedure)) <> '2311a2018368e459bee31d26b5c47529' then
    raise exception 'site_retention changed: reconcile before applying';
  end if;
end $$;
create or replace function salon_private.site_retention() returns void
language plpgsql security definer set search_path = salon, public as $$
begin
  delete from salon.site_hits where at < now() - interval '13 months';
  delete from salon.site_mail where sent_at is not null and sent_at < now() - interval '90 days';
  delete from salon.site_wa_log where created_at < now() - interval '90 days';
  delete from salon_private.site_waitlist where updated_at < now() - interval '12 months';
  delete from salon_private.dot_booking_followups f using salon.site_bookings b
    where b.id = f.booking_id and b.ends_at < now() - interval '3 years';
  update salon.site_bookings set customer_name = '-', customer_phone = '', customer_email = null, notes = null, member_id = null
    where ends_at < now() - interval '3 years' and (customer_name <> '-' or member_id is not null);
  update salon.site_orders set customer_name = '-', customer_phone = '', customer_email = null, notes = null
    where created_at < now() - interval '3 years' and customer_name <> '-';
end $$;
