-- Change the time of an existing booking (same services), in one step.
create or replace function salon.site_lookup_full(p_id uuid, p_token text)
returns table (id uuid, starts_at timestamptz, status text, staff_id text, staff_name text, services text, service_ids text[])
language sql stable security definer set search_path = salon, public, extensions as $$
  select b.id, b.starts_at, b.status, b.staff_id, s.name, b.service_names, b.service_ids
  from site_bookings b join site_staff s on s.id = b.staff_id
  where b.id = p_id and b.manage_token = p_token
$$;

-- Frees the old slot and books the new one; if the new time fails, nothing changes.
create or replace function salon.site_reschedule(p_id uuid, p_token text, p_staff_id text, p_starts_at timestamptz)
returns table (id uuid, staff_id text, staff_name text, starts_at timestamptz, ends_at timestamptz, token text)
language plpgsql security definer set search_path = salon, public, extensions as $$
#variable_conflict use_column
declare v_old site_bookings;
begin
  select * into v_old from site_bookings b where b.id = p_id and b.manage_token = p_token and b.status = 'confirmed' for update;
  if v_old.id is null then raise exception 'not_found'; end if;
  update site_bookings b set status = 'cancelled' where b.id = v_old.id;
  return query select * from site_book(v_old.service_ids, p_staff_id, p_starts_at, v_old.customer_name, v_old.customer_phone, v_old.customer_email, v_old.notes);
end $$;

grant execute on function salon.site_lookup_full(uuid, text) to anon, authenticated;
grant execute on function salon.site_reschedule(uuid, text, text, timestamptz) to anon, authenticated;
