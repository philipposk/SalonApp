-- Virtual try-on: daily counters that cap how many AI hairstyle previews are made
-- (per visitor and for the whole salon), so the AI bill stays predictable.
-- Visitors are an anonymous hash; no photos are ever stored.
-- Only the website's server may change the counters: it proves itself with TRYON_SECRET,
-- whose sha256 is stored in site_tryon_config. Set it once with:
--   insert into salon.site_tryon_config (id, secret_hash) values (1, encode(sha256(convert_to('<TRYON_SECRET>', 'UTF8')), 'hex'))
--   on conflict (id) do update set secret_hash = excluded.secret_hash;
create table if not exists salon.site_tryon_usage (
  day date not null default current_date,
  visitor text not null,
  n int not null default 0,
  primary key (day, visitor)
);
alter table salon.site_tryon_usage enable row level security; -- no policies: only the function below touches it

create table if not exists salon.site_tryon_config (
  id int primary key default 1 check (id = 1),
  secret_hash text not null
);
alter table salon.site_tryon_config enable row level security;
revoke all on salon.site_tryon_usage, salon.site_tryon_config from anon, authenticated;

-- p_delta: 0 = just check, 1 = use one preview, -1 = give one back (the AI call failed)
create or replace function salon.site_tryon_use(p_secret text, p_visitor text, p_per_day int, p_cap int, p_delta int default 1)
returns jsonb
language plpgsql security definer set search_path = salon, public as $$
declare
  v_total int;
  v_mine int;
  v_per int := least(greatest(coalesce(p_per_day, 0), 0), 20);   -- hard ceilings, whatever the caller asks
  v_cap int := least(greatest(coalesce(p_cap, 0), 0), 200);
begin
  if not exists (select 1 from site_tryon_config
                 where secret_hash = encode(sha256(convert_to(coalesce(p_secret, ''), 'UTF8')), 'hex')) then
    return jsonb_build_object('ok', false, 'reason', 'unauthorized', 'left', 0);
  end if;
  if length(coalesce(p_visitor, '')) < 16 then
    return jsonb_build_object('ok', false, 'reason', 'visitor', 'left', 0);
  end if;
  perform pg_advisory_xact_lock(hashtext('site_tryon_use'));
  select coalesce(sum(n), 0) into v_total from site_tryon_usage where day = current_date;
  select coalesce(max(n), 0) into v_mine from site_tryon_usage where day = current_date and visitor = p_visitor;

  if p_delta < 0 then
    update site_tryon_usage set n = greatest(n - 1, 0) where day = current_date and visitor = p_visitor and n > 0;
    if found then v_mine := v_mine - 1; v_total := v_total - 1; end if;
    return jsonb_build_object('ok', true, 'left', greatest(least(v_per - v_mine, v_cap - v_total), 0));
  end if;
  if v_mine >= v_per then
    return jsonb_build_object('ok', false, 'reason', 'visitor', 'left', 0);
  end if;
  if v_total >= v_cap then
    return jsonb_build_object('ok', false, 'reason', 'cap', 'left', 0);
  end if;
  if p_delta = 0 then
    return jsonb_build_object('ok', true, 'left', least(v_per - v_mine, v_cap - v_total));
  end if;
  insert into site_tryon_usage (day, visitor, n) values (current_date, p_visitor, 1)
    on conflict (day, visitor) do update set n = site_tryon_usage.n + 1;
  if random() < 0.02 then
    delete from site_tryon_usage where day < current_date - 60;
  end if;
  return jsonb_build_object('ok', true, 'left', least(v_per - v_mine - 1, v_cap - v_total - 1));
end $$;

revoke all on function salon.site_tryon_use(text, text, int, int, int) from public;
grant execute on function salon.site_tryon_use(text, text, int, int, int) to anon, authenticated, service_role;

-- For the owner: how many previews were made per day.
create or replace view salon.site_tryon_daily as
  select day, sum(n)::int as previews, count(*)::int as visitors from salon.site_tryon_usage group by day order by day desc;
revoke all on salon.site_tryon_daily from anon, authenticated;
