-- Product-level attempt cap across all paid hair providers. No images or visitor
-- identities are stored. Attempts are reservations made before the external call
-- and are never refunded: a timeout does not mean the provider was not charged.
create table if not exists salon.site_tryon_paid_usage (
  month_utc date not null,
  provider text not null check (provider in ('openai', 'openrouter')),
  n integer not null check (n >= 0),
  primary key (month_utc, provider)
);
alter table salon.site_tryon_paid_usage enable row level security;
revoke all on salon.site_tryon_paid_usage from public, anon, authenticated;

create or replace function salon.site_tryon_paid_use(
  p_secret text, p_provider text, p_provider_cap integer, p_month_cap integer, p_consume boolean
) returns jsonb
language plpgsql security definer set search_path = pg_catalog, salon as $$
declare
  v_month date := date_trunc('month', statement_timestamp() at time zone 'UTC')::date;
  v_total integer;
  v_provider integer;
  v_left integer;
begin
  if not exists (select 1 from salon.site_tryon_config
    where secret_hash = encode(sha256(convert_to(coalesce(p_secret, ''), 'UTF8')), 'hex')) then
    return jsonb_build_object('ok', false, 'reason', 'unauthorized', 'left', 0);
  end if;
  if p_provider is null or p_provider not in ('openai', 'openrouter') or p_consume is null then
    return jsonb_build_object('ok', false, 'reason', 'bad_request', 'left', 0);
  end if;
  perform pg_advisory_xact_lock(hashtext('site_tryon_paid_use/v1'));
  select coalesce(sum(n), 0)::integer, coalesce(sum(n) filter (where provider = p_provider), 0)::integer
    into v_total, v_provider from salon.site_tryon_paid_usage where month_utc = v_month;
  v_left := least(least(greatest(coalesce(p_month_cap, 0), 0), 16) - v_total,
                  least(greatest(coalesce(p_provider_cap, 0), 0), 16) - v_provider);
  if v_left <= 0 then return jsonb_build_object('ok', false, 'reason', 'month_cap', 'left', 0); end if;
  if p_consume then
    insert into salon.site_tryon_paid_usage as u (month_utc, provider, n) values (v_month, p_provider, 1)
      on conflict (month_utc, provider) do update set n = u.n + 1;
    v_left := v_left - 1;
  end if;
  return jsonb_build_object('ok', true, 'left', v_left);
end $$;

revoke all on function salon.site_tryon_paid_use(text, text, integer, integer, boolean) from public;
grant execute on function salon.site_tryon_paid_use(text, text, integer, integer, boolean) to anon, authenticated, service_role;
