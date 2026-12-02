-- Optional email code before a website booking counts. Admin switch: site_settings.data->>'verify_email'.
-- When on, a website booking must come from a signed-in visitor whose email matches the booking email.
-- Staff, admins, server calls and reschedules of an existing booking are not affected.
create or replace function salon.site_verify_on() returns boolean
language sql stable security definer set search_path = salon, public as $$
  select coalesce((select (data->>'verify_email')::boolean from site_settings where id = 1), false)
$$;
grant execute on function salon.site_verify_on() to anon, authenticated;

create or replace function salon.site_bookings_guard() returns trigger
language plpgsql security definer set search_path = salon, public, extensions as $$
declare key text := right(regexp_replace(new.customer_phone, '[^0-9]', '', 'g'), 10);
begin
  -- Only website requests (with an API token) are checked; staff and admins are not limited.
  if coalesce(current_setting('request.jwt.claims', true), '') = '' or site_is_admin() or (site_me()).id is not null then return new; end if;
  if not site_phone_ok(new.customer_phone) then raise exception 'bad_phone'; end if;
  if site_verify_on() and coalesce(current_setting('salon.rescheduling', true), '') <> '1'
     and (coalesce(new.customer_email, '') = '' or lower(coalesce(auth.jwt() ->> 'email', '')) <> lower(new.customer_email)) then
    raise exception 'need_code';
  end if;
  if (select count(*) from site_bookings b where b.status = 'confirmed' and b.starts_at > now()
        and right(regexp_replace(b.customer_phone, '[^0-9]', '', 'g'), 10) = key) >= 3 then raise exception 'too_many'; end if;
  if (select count(*) from site_bookings b where b.created_at > now() - interval '1 day'
        and right(regexp_replace(b.customer_phone, '[^0-9]', '', 'g'), 10) = key) >= 6 then raise exception 'too_many'; end if;
  return new;
end $$;

create or replace function salon.site_reschedule(p_id uuid, p_token text, p_staff_id text, p_starts_at timestamptz)
returns table (id uuid, staff_id text, staff_name text, starts_at timestamptz, ends_at timestamptz, token text)
language plpgsql security definer set search_path = salon, public, extensions as $$
#variable_conflict use_column
declare v_old site_bookings;
begin
  select * into v_old from site_bookings b where b.id = p_id and b.manage_token = p_token and b.status = 'confirmed' for update;
  if v_old.id is null then raise exception 'not_found'; end if;
  update site_bookings b set status = 'cancelled' where b.id = v_old.id;
  perform set_config('salon.rescheduling', '1', true);
  return query select * from site_book(v_old.service_ids, p_staff_id, p_starts_at, v_old.customer_name, v_old.customer_phone, v_old.customer_email, v_old.notes);
end $$;

-- The "Emily" staff placeholder has no email yet; it should not carry admin rights when someone is linked to it.
update salon.site_staff set is_admin = false where id = 'emily' and email is null;
