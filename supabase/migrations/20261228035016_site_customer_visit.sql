-- Additive, read-only projection of an upcoming reservation. Never return customer or staff-private fields.
begin;
create or replace function salon.site_customer_visit(p_id uuid, p_token text)
returns table(id uuid, starts_at timestamptz, ends_at timestamptz, status text, staff_id text, staff_name text, services text, service_ids text[])
language sql stable security definer set search_path = '' as $$
 select b.id,b.starts_at,b.ends_at,b.status,b.staff_id,s.name,b.service_names,b.service_ids
 from salon.site_bookings b join salon.site_staff s on s.id=b.staff_id
 where b.id=p_id and b.manage_token=p_token and length(p_token)=32
 and b.status='confirmed' and b.starts_at>now() and b.kind='booking';
$$;
revoke all on function salon.site_customer_visit(uuid,text) from public;
grant execute on function salon.site_customer_visit(uuid,text) to anon,authenticated;
commit;
