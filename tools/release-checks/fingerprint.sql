-- One line per function, table, policy, index, constraint and trigger of the salon schemas.
-- Run it on the live database and on a rebuilt one, and compare: a difference is a change someone made outside the repo.
select 'function ' || n.nspname || '.' || p.proname || '(' || pg_get_function_identity_arguments(p.oid) || ') ' || left(md5(regexp_replace(p.prosrc, '\s+', '', 'g') || p.prosecdef::text || p.provolatile::text), 8)
  || case when has_function_privilege('anon', p.oid, 'execute') then ' anon' else '' end || case when has_function_privilege('authenticated', p.oid, 'execute') then ' signed-in' else '' end as line
  from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname in ('salon', 'salon_private')
union all select 'table ' || c.table_schema || '.' || c.table_name || ' ' || left(md5(string_agg(c.column_name || c.data_type || c.is_nullable, ',' order by c.column_name collate "C")), 8)
  from information_schema.columns c where c.table_schema in ('salon', 'salon_private') group by c.table_schema, c.table_name
union all select 'policy ' || schemaname || '.' || tablename || ' ' || policyname || ' ' || left(md5(regexp_replace(coalesce(qual, '') || coalesce(with_check, '') || cmd || roles::text, '\s+', '', 'g')), 8)
  from pg_policies where schemaname in ('salon', 'salon_private')
union all select 'index ' || schemaname || '.' || indexname from pg_indexes where schemaname in ('salon', 'salon_private')
union all select 'constraint ' || n.nspname || '.' || c.conname || ' ' || left(md5(pg_get_constraintdef(c.oid)), 8) from pg_constraint c join pg_namespace n on n.oid = c.connamespace
  where n.nspname in ('salon', 'salon_private') and c.contype not in ('n', 't')
union all select 'trigger ' || c.relname || '.' || t.tgname from pg_trigger t join pg_class c on c.oid = t.tgrelid join pg_namespace n on n.oid = c.relnamespace
  where n.nspname in ('salon', 'salon_private') and not t.tgisinternal
order by 1;
