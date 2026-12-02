-- Review fixes: refuse a reservation if any bag item is gone, refuse a reschedule if a service is gone,
-- and check open orders per phone one at a time.
create or replace function salon.site_reserve(p_items jsonb, p_name text, p_phone text, p_email text, p_notes text)
returns table (id uuid, total numeric)
language plpgsql security definer set search_path = salon, public, extensions as $$
#variable_conflict use_column
declare v_items jsonb; v_total numeric; v_row site_orders; v_missing int;
begin
  if coalesce(trim(p_name), '') = '' or coalesce(trim(p_phone), '') = '' then raise exception 'missing_details'; end if;
  select count(*) into v_missing from jsonb_to_recordset(p_items) as q(id text, qty int)
    where not exists (select 1 from site_products p where p.id = q.id and p.active and p.in_stock);
  if v_missing > 0 then raise exception 'no_items'; end if;
  select jsonb_agg(jsonb_build_object('id', p.id, 'name', p.name, 'brand', p.brand, 'price', p.price, 'qty', least(greatest(q.qty, 1), 20)) order by p.sort),
         sum(p.price * least(greatest(q.qty, 1), 20))
    into v_items, v_total
    from jsonb_to_recordset(p_items) as q(id text, qty int)
    join site_products p on p.id = q.id and p.active and p.in_stock;
  if v_items is null then raise exception 'no_items'; end if;
  insert into site_orders (items, total, customer_name, customer_phone, customer_email, notes)
  values (v_items, v_total, trim(p_name), trim(p_phone), nullif(trim(p_email), ''), nullif(trim(p_notes), ''))
  returning * into v_row;
  return query select v_row.id, v_row.total;
end $$;

create or replace function salon.site_reschedule(p_id uuid, p_token text, p_staff_id text, p_starts_at timestamptz)
returns table (id uuid, staff_id text, staff_name text, starts_at timestamptz, ends_at timestamptz, token text)
language plpgsql security definer set search_path = salon, public, extensions as $$
#variable_conflict use_column
declare v_old site_bookings;
begin
  select * into v_old from site_bookings b where b.id = p_id and b.manage_token = p_token and b.status = 'confirmed' for update;
  if v_old.id is null then raise exception 'not_found'; end if;
  if exists (select 1 from unnest(v_old.service_ids) s(sid) where not exists (select 1 from site_services x where x.id = s.sid and x.active)) then
    raise exception 'not_found';
  end if;
  update site_bookings b set status = 'cancelled' where b.id = v_old.id;
  perform set_config('salon.rescheduling', '1', true);
  return query select * from site_book(v_old.service_ids, p_staff_id, p_starts_at, v_old.customer_name, v_old.customer_phone, v_old.customer_email, v_old.notes);
end $$;

create or replace function salon.site_orders_guard() returns trigger
language plpgsql security definer set search_path = salon, public, extensions as $$
declare key text := right(regexp_replace(new.customer_phone, '[^0-9]', '', 'g'), 10);
begin
  if coalesce(current_setting('request.jwt.claims', true), '') = '' or site_is_admin() then return new; end if;
  if not site_phone_ok(new.customer_phone) then raise exception 'bad_phone'; end if;
  perform pg_advisory_xact_lock(hashtext('salon-order-' || key));
  if (select count(*) from site_orders o where o.status in ('new', 'ready')
        and right(regexp_replace(o.customer_phone, '[^0-9]', '', 'g'), 10) = key) >= 3 then raise exception 'too_many'; end if;
  return new;
end $$;
