-- Virtual try-on: daily counters that cap how many AI hairstyle previews are made
-- (per visitor and for the whole salon), so the AI bill stays predictable.
-- Visitors are an anonymous hash; no photos are ever stored.
create table if not exists salon.site_tryon_usage (
  day date not null default current_date,
  visitor text not null,
  n int not null default 0,
  primary key (day, visitor)
);
alter table salon.site_tryon_usage enable row level security; -- no policies: only the function below touches it

create or replace function salon.site_tryon_take(p_visitor text, p_per_day int, p_cap int, p_take boolean default true)
returns jsonb
language plpgsql security definer set search_path = salon, public as $$
declare
  v_total int;
  v_mine int;
begin
  if length(coalesce(p_visitor, '')) < 16 then
    return jsonb_build_object('ok', false, 'reason', 'visitor');
  end if;
  perform pg_advisory_xact_lock(hashtext('site_tryon_take'));
  select coalesce(sum(n), 0) into v_total from site_tryon_usage where day = current_date;
  select coalesce(max(n), 0) into v_mine from site_tryon_usage where day = current_date and visitor = p_visitor;
  if v_mine >= p_per_day then
    return jsonb_build_object('ok', false, 'reason', 'visitor', 'left', 0);
  end if;
  if v_total >= p_cap then
    return jsonb_build_object('ok', false, 'reason', 'cap', 'left', 0);
  end if;
  if not p_take then
    return jsonb_build_object('ok', true, 'left', least(p_per_day - v_mine, p_cap - v_total));
  end if;
  insert into site_tryon_usage (day, visitor, n) values (current_date, p_visitor, 1)
    on conflict (day, visitor) do update set n = site_tryon_usage.n + 1;
  if random() < 0.02 then
    delete from site_tryon_usage where day < current_date - 60;
  end if;
  return jsonb_build_object('ok', true, 'left', least(p_per_day - v_mine - 1, p_cap - v_total - 1));
end $$;

revoke all on function salon.site_tryon_take(text, int, int, boolean) from public;
grant execute on function salon.site_tryon_take(text, int, int, boolean) to anon, authenticated, service_role;

-- For the staff portal / owner: how many previews were made per day.
create or replace view salon.site_tryon_daily as
  select day, sum(n)::int as previews, count(*)::int as visitors from salon.site_tryon_usage group by day order by day desc;
revoke all on salon.site_tryon_daily from anon, authenticated;
