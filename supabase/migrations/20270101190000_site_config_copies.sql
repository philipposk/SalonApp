-- Dated copies of everything the admin chooses: salon info, looks, opening days, services and prices, team, hours per date, deals, plans, products, linked phones.
-- site_history has each change for 30 days, for four tables. This is the whole picture on a day, and it doesn't expire after 30 days.
-- No bookings, clients or secrets in here. Only for the database owner: no website role can read it.
--   keep one now:       select salon_private.site_config_keep('why');
--   what is different:  select * from salon_private.site_config_diff(<copy id>);
--   put one thing back: select salon_private.site_config_put_back(<copy id>, 'site_settings', '1', 'hours');   (without the last one: the whole row)
-- Photos are stored as links; the site never deletes the files.
create table if not exists salon_private.site_config_copies (
  id bigint generated always as identity primary key,
  at timestamptz not null default now(),
  note text,            -- null: the nightly copy, kept a year. With a note: kept until someone deletes it.
  data jsonb not null   -- {table: {row key: row}}
);
alter table salon_private.site_config_copies enable row level security;
revoke all on salon_private.site_config_copies from public, anon, authenticated;

-- The tables, and how each names a row.
create or replace function salon_private.site_config_tables() returns table (tbl text, rel regclass, k text)
language sql stable set search_path = pg_catalog as $$
  values ('site_settings', 'salon.site_settings'::regclass, 't.id::text'),
    ('site_services', 'salon.site_services', 't.id::text'),
    ('site_staff', 'salon.site_staff', 't.id::text'),
    ('site_deals', 'salon.site_deals', 't.id::text'),
    ('site_plans', 'salon.site_plans', 't.id::text'),
    ('site_products', 'salon.site_products', 't.id::text'),
    ('dot_staff_date_hours', 'salon_private.dot_staff_date_hours', $k$t.staff_id || ' ' || to_char(t.day, 'YYYY-MM-DD')$k$),
    ('site_wa_admins', 'salon.site_wa_admins', 't.phone::text'),
    ('site_report_prefs', 'salon_private.site_report_prefs', 't.phone::text'),
    ('site_service_to', 'salon_private.site_service_to', 't.id::text')
$$;

create or replace function salon_private.site_config_now() returns jsonb
language plpgsql stable set search_path = pg_catalog as $$
declare c record; r jsonb; v jsonb := '{}';
begin
  for c in select * from salon_private.site_config_tables() loop
    -- these two columns move by themselves, nobody chooses them
    execute format('select coalesce(jsonb_object_agg(%s, to_jsonb(t) - ''updated_at'' - ''busy_until''), ''{}'') from %s t', c.k, c.rel) into r;
    v := v || jsonb_build_object(c.tbl, r);
  end loop;
  return v;
end $$;

-- With no note, a copy is kept only when something changed since the last one.
create or replace function salon_private.site_config_keep(p_note text default null) returns bigint
language plpgsql set search_path = pg_catalog as $$
declare v jsonb := salon_private.site_config_now(); v_id bigint;
begin
  if p_note is null and v = (select data from salon_private.site_config_copies order by id desc limit 1) then return null; end if;
  insert into salon_private.site_config_copies (note, data) values (p_note, v) returning id into v_id;
  return v_id;
end $$;

-- was null: wasn't there then. is_now null: isn't there now. field null: the whole row came or went.
create or replace function salon_private.site_config_diff(p_copy bigint) returns table (tbl text, row_key text, field text, was jsonb, is_now jsonb)
language plpgsql stable set search_path = pg_catalog as $$
#variable_conflict use_column
declare a jsonb; b jsonb := salon_private.site_config_now();
begin
  select data into a from salon_private.site_config_copies where id = p_copy;
  if a is null then raise exception 'not_found'; end if;
  return query
  with o as (select t.key tbl, r.key k, r.value v from jsonb_each(a) t, jsonb_each(t.value) r),
       n as (select t.key tbl, r.key k, r.value v from jsonb_each(b) t, jsonb_each(t.value) r),
       j as (select coalesce(o.tbl, n.tbl) tbl, coalesce(o.k, n.k) k, o.v ov, n.v nv from o full join n on n.tbl = o.tbl and n.k = o.k where o.v is distinct from n.v)
  select j.tbl, j.k, null::text, j.ov, j.nv from j where j.ov is null or j.nv is null
  union all
  select j.tbl, j.k, f.key, x.ov -> f.key, x.nv -> f.key
    from j cross join lateral (select case j.tbl when 'site_settings' then j.ov -> 'data' else j.ov end ov, case j.tbl when 'site_settings' then j.nv -> 'data' else j.nv end nv) x
    cross join lateral (select jsonb_object_keys(x.ov) key union select jsonb_object_keys(x.nv)) f
    where j.ov is not null and j.nv is not null and x.ov -> f.key is distinct from x.nv -> f.key
  order by 1, 2, 3;
end $$;

-- Puts one row, or one field of it, back as it was in the copy. Keeps a copy of how things are first, so this can be taken back too.
create or replace function salon_private.site_config_put_back(p_copy bigint, p_tbl text, p_row text, p_field text default null) returns text
language plpgsql set search_path = pg_catalog as $$
declare c record; d jsonb; o jsonb; v_cols text; v_vals text; v_n int; v_before bigint;
begin
  select * into c from salon_private.site_config_tables() t where t.tbl = p_tbl;
  if c.tbl is null then raise exception 'bad_table'; end if;
  select data into d from salon_private.site_config_copies where id = p_copy;
  if d is null then raise exception 'not_found'; end if;
  o := d -> p_tbl -> p_row;
  if o is null then raise exception 'row_not_in_copy'; end if;
  v_before := salon_private.site_config_keep('before putting back ' || concat_ws(' ', p_tbl, p_row, p_field) || ' from copy ' || p_copy);
  if p_tbl = 'site_settings' and p_field is not null then
    if not (o -> 'data' ? p_field or exists (select 1 from salon.site_settings s where s.id::text = p_row and s.data ? p_field)) then raise exception 'bad_field'; end if;
    update salon.site_settings s set updated_at = now(),
      data = case when o -> 'data' ? p_field then s.data || jsonb_build_object(p_field, o -> 'data' -> p_field) else s.data - p_field end
      where s.id::text = p_row;
    get diagnostics v_n = row_count;
  else
    -- A closed day is a JSON null in a column that can't be empty, and jsonb_populate_record would make it empty.
    select string_agg(format('%I', a.attname), ', ' order by a.attnum),
        string_agg(format(case when a.attnotnull and a.atttypid = 'jsonb'::regtype then 'coalesce(%I, ''null''::jsonb)' else '%I' end, a.attname), ', ' order by a.attnum)
      into v_cols, v_vals from pg_attribute a
      where a.attrelid = c.rel and a.attnum > 0 and not a.attisdropped and a.attgenerated = '' and o ? a.attname and (p_field is null or a.attname = p_field);
    if v_cols is null then raise exception 'bad_field'; end if;
    execute format('update %1$s t set (%2$s) = (select %4$s from jsonb_populate_record(null::%1$s, $1)) where %3$s = $2', c.rel, v_cols, c.k, v_vals) using o, p_row;
    get diagnostics v_n = row_count;
    if v_n = 0 and p_field is null then
      execute format('insert into %1$s (%2$s) select %3$s from jsonb_populate_record(null::%1$s, $1)', c.rel, v_cols, v_vals) using o;
      get diagnostics v_n = row_count;
    end if;
  end if;
  if v_n <> 1 then raise exception 'row_gone'; end if;
  return concat_ws(' ', p_tbl, p_row, p_field) || ' put back; how it was before: copy ' || v_before;
end $$;
revoke all on function salon_private.site_config_tables(), salon_private.site_config_now(), salon_private.site_config_keep(text),
  salon_private.site_config_diff(bigint), salon_private.site_config_put_back(bigint, text, text, text) from public, anon, authenticated;

select cron.schedule('salon-config-copy', '5 1 * * *', $$select salon_private.site_config_keep()$$);
select cron.schedule('salon-config-copy-clean', '55 3 * * *', $$delete from salon_private.site_config_copies where note is null and at < now() - interval '1 year'$$);
