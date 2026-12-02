-- Shop: products the salon sells, and reserve-for-pickup orders (pay in the salon).
create table if not exists salon.site_products (
  id text primary key,
  name text not null,
  brand text not null default '',
  category text not null default '',
  description text not null default '',
  price numeric(8,2) not null default 0,
  image text,
  in_stock boolean not null default true,
  active boolean not null default true,
  sort int not null default 0,
  created_at timestamptz not null default now()
);

create table if not exists salon.site_orders (
  id uuid primary key default gen_random_uuid(),
  items jsonb not null,          -- [{id, name, price, qty}]
  total numeric(8,2) not null,
  customer_name text not null,
  customer_phone text not null,
  customer_email text,
  notes text,
  status text not null default 'new' check (status in ('new', 'ready', 'collected', 'cancelled')),
  created_at timestamptz not null default now()
);

alter table salon.site_products enable row level security;
alter table salon.site_orders enable row level security;

create policy "products read" on salon.site_products for select using (active or site_is_admin());
create policy "products admin" on salon.site_products for all using (site_is_admin()) with check (site_is_admin());
create policy "orders admin read" on salon.site_orders for select using (site_is_admin());
create policy "orders admin update" on salon.site_orders for update using (site_is_admin()) with check (site_is_admin());

grant select on salon.site_products to anon;
grant select, insert, update, delete on salon.site_products, salon.site_orders to authenticated, service_role;

-- Prices come from the table, never from the browser.
create or replace function salon.site_reserve(p_items jsonb, p_name text, p_phone text, p_email text, p_notes text)
returns table (id uuid, total numeric)
language plpgsql security definer set search_path = salon, public, extensions as $$
#variable_conflict use_column
declare v_items jsonb; v_total numeric; v_row site_orders;
begin
  if coalesce(trim(p_name), '') = '' or coalesce(trim(p_phone), '') = '' then raise exception 'missing_details'; end if;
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

grant execute on function salon.site_reserve(jsonb, text, text, text, text) to anon, authenticated;

-- Starter catalogue: brands Greek salons commonly stock. Prices are estimates until the salon edits them in /admin.
insert into salon.site_products (id, name, brand, category, description, price, sort) values
('opi-big-red-apple','Nail Lacquer Big Red Apple 15ml','OPI','Νύχια','The classic true red in OPI''s long-wear lacquer.',13.20,1),
('opi-infinite-bubble-bath','Infinite Shine Bubble Bath 15ml','OPI','Νύχια','Sheer pink nude with a gel-like shine, no lamp needed.',15.40,2),
('essie-ballet-slippers','Ballet Slippers 13.5ml','Essie','Νύχια','The iconic soft sheer pink.',11.00,3),
('essie-gel-couture-wicked','Gel Couture Wicked 13.5ml','Essie','Νύχια','Deep wine red with a gel-like finish.',13.20,4),
('cnd-solaroil','SolarOil Cuticle Oil 15ml','CND','Νύχια','Jojoba and vitamin E oil for soft cuticles and stronger nails.',16.50,5),
('apivita-cuticle-oil','Nail & Cuticle Oil 15ml','Apivita','Νύχια','Nourishing oil with almond and propolis.',15.40,6),
('nail-files','Nail files 180/240, set of 10','Emily Nail Bar','Νύχια','The same professional files we use in the studio.',6.00,7),
('apivita-honey-shampoo','Herbs & Honey Shampoo 250ml','Apivita','Μαλλιά','Moisturising shampoo for dry hair.',18.15,8),
('apivita-propolis-mask','Propolis Hair Mask 200ml','Apivita','Μαλλιά','Repairing mask for damaged and coloured hair.',24.20,9),
('korres-argan-oil','Argan & Olive Hair Oil 100ml','Korres','Μαλλιά','Light oil for shine and frizz control.',26.40,10),
('gift-card-30','Gift card 30€','Emily Nail Bar','Δώρο','A gift card for any treatment or product in the studio.',30.00,11),
('gift-card-50','Gift card 50€','Emily Nail Bar','Δώρο','A gift card for any treatment or product in the studio.',50.00,12)
on conflict (id) do nothing;
