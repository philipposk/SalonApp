-- Undo for mistakes: what a booking, team member, service or the settings said before each change or deletion, and who changed it.
-- The nightly Supabase backup can only bring back the whole database, with every other app in it, and up to a day old.
-- Kept 30 days. Only for the database owner: no website role can read it.
create table if not exists salon_private.site_history (
  id bigint generated always as identity primary key,
  at timestamptz not null default now(),
  tbl text not null,
  row_id text not null,
  op text not null check (op in ('update', 'delete')),
  actor text not null,   -- the signed-in email, 'client' (website, no login) or 'database: <role>' (another tool, a timer)
  was jsonb not null     -- update: only the columns that changed, as they were. delete: the whole row.
);
create index if not exists site_history_row on salon_private.site_history (tbl, row_id, id desc);
create index if not exists site_history_at on salon_private.site_history (at);
alter table salon_private.site_history enable row level security;
revoke all on salon_private.site_history from public, anon, authenticated;

create or replace function salon_private.site_history_keep() returns trigger
language plpgsql security definer set search_path = pg_catalog as $$
declare o jsonb := to_jsonb(old); n jsonb; w jsonb; c jsonb;
begin
  if tg_op = 'UPDATE' then
    n := to_jsonb(new);
    -- The 3-year clean-up removes names for good: no copy here.
    if tg_table_name = 'site_bookings' and n ->> 'customer_name' = '-' and (o ->> 'ends_at')::timestamptz < now() - interval '3 years' then return null; end if;
    select jsonb_object_agg(e.key, e.value) into w from jsonb_each(o) e where e.value is distinct from n -> e.key;
    if w is null then return null; end if;
  else w := o; end if;
  c := nullif(current_setting('request.jwt.claims', true), '')::jsonb;
  insert into salon_private.site_history (tbl, row_id, op, actor, was) values (tg_table_name, o ->> 'id', lower(tg_op),
    case when c is null then 'database: ' || session_user else coalesce(nullif(c ->> 'email', ''), case when c ->> 'role' = 'anon' then 'client' else coalesce(c ->> 'role', '?') end) end, w);
  return null;
exception when others then
  raise warning 'site_history: %', sqlerrm; -- a booking never fails because of this copy
  return null;
end $$;

create or replace trigger zz_site_history after update or delete on salon.site_bookings for each row execute function salon_private.site_history_keep();
create or replace trigger zz_site_history after update or delete on salon.site_staff for each row execute function salon_private.site_history_keep();
create or replace trigger zz_site_history after update or delete on salon.site_services for each row execute function salon_private.site_history_keep();
create or replace trigger zz_site_history after update or delete on salon.site_settings for each row execute function salon_private.site_history_keep();

-- Puts one change back: select salon_private.site_history_undo(<id>). The undo is itself a change, so it can be undone too.
-- For a booking the normal rules still hold: a time that was taken meanwhile is refused.
create or replace function salon_private.site_history_undo(p_id bigint) returns text
language plpgsql security definer set search_path = pg_catalog as $$
declare h salon_private.site_history; v_cols text; v_n int;
begin
  select * into h from salon_private.site_history where id = p_id;
  if h.id is null then raise exception 'not_found'; end if;
  if h.tbl not in ('site_bookings', 'site_staff', 'site_services', 'site_settings') then raise exception 'bad_table'; end if;
  select string_agg(format('%I', a.attname), ', ' order by a.attnum) into v_cols from pg_attribute a
    where a.attrelid = format('salon.%I', h.tbl)::regclass and a.attnum > 0 and not a.attisdropped and a.attgenerated = '' and h.was ? a.attname;
  if h.op = 'delete' then
    execute format('insert into salon.%1$I (%2$s) select %2$s from jsonb_populate_record(null::salon.%1$I, $1)', h.tbl, v_cols) using h.was;
  else
    execute format('update salon.%1$I t set (%2$s) = (select %2$s from jsonb_populate_record(null::salon.%1$I, $1)) where t.id::text = $2', h.tbl, v_cols) using h.was, h.row_id;
  end if;
  get diagnostics v_n = row_count;
  if v_n <> 1 then raise exception 'row_gone'; end if;
  return h.op || ' of ' || h.tbl || ' ' || h.row_id || ' put back';
end $$;
revoke all on function salon_private.site_history_keep(), salon_private.site_history_undo(bigint) from public, anon, authenticated;

select cron.schedule('salon-history', '51 3 * * *', $$delete from salon_private.site_history where at < now() - interval '30 days'$$);
