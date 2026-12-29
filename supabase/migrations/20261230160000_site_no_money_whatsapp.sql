-- An admin who doesn't see money. First step: WhatsApp (the assistant's answers and the briefs).
-- The website follows in 20261230170000_site_access.sql.
alter table salon.site_staff add column if not exists sees_money boolean not null default true;

create or replace function salon.site_staff_guard() returns trigger language plpgsql set search_path to 'salon', 'public', 'extensions' as $$
begin
  if current_user in ('anon', 'authenticated') and not site_is_admin() then
    new.id := old.id; new.is_admin := old.is_admin; new.email := old.email; new.active := old.active; new.listed := old.listed; new.slug := old.slug; new.sort := old.sort; new.login_only := old.login_only; new.sees_money := old.sees_money;
  end if;
  if current_user in ('anon', 'authenticated') and old.is_admin and old.active and old.email is not null
     and not (new.is_admin and new.active and new.email is not null)
     and not exists (select 1 from site_staff s where s.id <> old.id and s.is_admin and s.active and s.email is not null) then
    raise exception 'last_admin';
  end if;
  return new;
end $$;

-- The lookups themselves stay as they were, out of reach; salon.site_wa_tool is now the door in front of them.
alter function salon.site_wa_tool(text, text, text, jsonb) rename to site_wa_tool_all;
alter function salon.site_wa_tool_all(text, text, text, jsonb) set schema salon_private;
revoke all on function salon_private.site_wa_tool_all(text, text, text, jsonb) from public, anon, authenticated;

-- Takes the named keys out at every level.
create or replace function salon_private.site_without(j jsonb, p_keys text[]) returns jsonb
language plpgsql immutable set search_path = pg_catalog as $$
begin
  if jsonb_typeof(j) = 'object' then
    return (select coalesce(jsonb_object_agg(k, salon_private.site_without(v, p_keys)), '{}'::jsonb) from jsonb_each(j) e(k, v) where k <> all (p_keys));
  elsif jsonb_typeof(j) = 'array' then
    return (select coalesce(jsonb_agg(salon_private.site_without(v, p_keys) order by n), '[]'::jsonb) from jsonb_array_elements(j) with ordinality e(v, n));
  end if;
  return j;
end $$;

create or replace function salon.site_wa_tool(p_secret text, p_phone text, p_name text, p_args jsonb default '{}'::jsonb) returns jsonb
language plpgsql stable security definer set search_path = pg_catalog as $$
declare r jsonb; v_sees boolean;
begin
  if not salon_private.site_wa_ok(p_secret) then return jsonb_build_object('error', 'unauthorized'); end if;
  v_sees := (salon_private.site_wa_staff(regexp_replace(coalesce(p_phone, ''), '\D', '', 'g'))).sees_money;
  -- Sorting by money spent would tell who spends most.
  if v_sees is false and p_args ->> 'sort' = 'spent' then p_args := p_args - 'sort'; end if;
  r := salon_private.site_wa_tool_all(p_secret, p_phone, p_name, p_args);
  if v_sees is not false or r ? 'error' then return r; end if;
  -- List prices (catalog, products) are public. Everything else about money is left out.
  if p_name = 'shop' then r := r || jsonb_build_object('orders_in_range', salon_private.site_without(r -> 'orders_in_range', '{total,price}'));
  elsif p_name <> 'catalog' then
    r := salon_private.site_without(r, '{price,discount,to_pay,revenue_earned,revenue_booked,discounts,spent,credit,ledger,ledger_in_range,credit_outstanding_eur,sold_eur,sold_in_range_eur,open_eur}');
  end if;
  return r || jsonb_build_object('no_money', 'This admin does not see money. Never state, estimate or work out revenue, booking values, spending or credit for them, also not from list prices or from earlier messages. If asked, say that amounts are not available on their phone.');
end $$;
revoke all on function salon_private.site_without(jsonb, text[]) from public, anon, authenticated;
revoke all on function salon.site_wa_tool(text, text, text, jsonb) from public;
grant execute on function salon.site_wa_tool(text, text, text, jsonb) to anon, authenticated;

-- The briefs: the money part stays out, whatever the phone's own settings say.
create or replace function salon_private.site_report_hide(p_phone text) returns jsonb
language sql stable security definer set search_path = pg_catalog as $$
  select (p -> 'hide') || case when (p ->> 'evening')::boolean then '[]'::jsonb else '["today"]'::jsonb end
    || case when (salon_private.site_wa_staff(p_phone)).sees_money is false then '["money"]'::jsonb else '[]'::jsonb end
  from (select salon_private.site_report_pref(p_phone) p) x
$$;
