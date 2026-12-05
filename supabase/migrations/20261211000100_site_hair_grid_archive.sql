-- Optional 30-day archive of freshly generated hair grids. No account, IP,
-- uploaded original bytes, visitor ID, or plaintext deletion token is retained.
-- This migration is atomic: refuse to install write paths if the purge cannot run.
begin;

create table salon_private.hair_grid_archive (
  ref uuid primary key,
  created_at timestamptz not null default statement_timestamp(),
  expires_at timestamptz not null default (statement_timestamp() + interval '720 hours'),
  consent_version text not null check (consent_version = 'salon-grid-archive-v1'),
  deletion_hash text not null check (deletion_hash ~ '^[a-f0-9]{64}$'),
  image_jpeg bytea not null check (octet_length(image_jpeg) between 20 and 3000000),
  check (expires_at = created_at + interval '720 hours')
);
alter table salon_private.hair_grid_archive enable row level security; -- intentionally no policies
revoke all on salon_private.hair_grid_archive from public, anon, authenticated, service_role;
create index hair_grid_archive_expiry on salon_private.hair_grid_archive (expires_at);
create index hair_grid_archive_created on salon_private.hair_grid_archive (created_at desc, ref desc);

create function salon_private.hair_grid_archive_purge() returns void
language sql security definer set search_path = pg_catalog
as $$ delete from salon_private.hair_grid_archive where expires_at <= statement_timestamp() $$;
revoke all on function salon_private.hair_grid_archive_purge() from public, anon, authenticated, service_role;
select cron.schedule('salon-hair-grid-archive-purge', '*/5 * * * *', 'select salon_private.hair_grid_archive_purge()');

create function salon_private.hair_grid_archive_purge_armed() returns boolean
language sql volatile security definer set search_path = pg_catalog
as $$
  select coalesce(current_setting('cron.launch_active_jobs', true), 'off') = 'on'
    and coalesce(current_setting('cron.log_run', true), 'off') = 'on'
    and exists (
      select 1 from cron.job
      where jobname = 'salon-hair-grid-archive-purge' and active
        and schedule = '*/5 * * * *' and database = current_database() and username = current_user
        and command = 'select salon_private.hair_grid_archive_purge()'
    )
$$;
revoke all on function salon_private.hair_grid_archive_purge_armed() from public, anon, authenticated, service_role;

create function salon.hair_grid_archive_ready(p_secret text) returns boolean
language sql volatile security definer set search_path = pg_catalog
as $$
  select case when p_secret is not null and length(p_secret) between 16 and 512 and exists (
    select 1 from salon.site_tryon_config
    where secret_hash = encode(sha256(convert_to(p_secret, 'UTF8')), 'hex')
  ) then salon_private.hair_grid_archive_purge_armed()
    and coalesce((
      select r.status = 'succeeded' and r.end_time >= statement_timestamp() - interval '12 minutes'
      from cron.job j join cron.job_run_details r on r.jobid = j.jobid
      where j.jobname = 'salon-hair-grid-archive-purge' and j.database = current_database()
        and j.username = current_user and r.end_time is not null
      order by r.runid desc limit 1
    ), false)
    else false end
$$;
revoke all on function salon.hair_grid_archive_ready(text) from public, anon, authenticated, service_role;
grant execute on function salon.hair_grid_archive_ready(text) to anon;

create function salon.hair_grid_archive_save(p_secret text, p_ref uuid, p_token_hash text, p_policy text, p_jpeg_b64 text)
returns timestamptz
language plpgsql security definer set search_path = pg_catalog
as $$
declare
  v_image bytea;
  v_expires timestamptz;
begin
  if not salon.hair_grid_archive_ready(p_secret) then return null; end if;
  if p_ref is null or p_token_hash is null or p_token_hash !~ '^[a-f0-9]{64}$'
    or p_policy is distinct from 'salon-grid-archive-v1'
    or p_jpeg_b64 is null or length(p_jpeg_b64) > 4000000 then return null; end if;
  begin
    v_image := decode(p_jpeg_b64, 'base64');
  exception when invalid_parameter_value or invalid_text_representation then
    return null;
  end;
  if octet_length(v_image) not between 20 and 3000000
    or substring(v_image from 1 for 3) <> decode('ffd8ff', 'hex')
    or substring(v_image from greatest(1,octet_length(v_image)-1) for 2) <> decode('ffd9', 'hex')
    then return null; end if;

  insert into salon_private.hair_grid_archive(ref, consent_version, deletion_hash, image_jpeg)
    values (p_ref, p_policy, p_token_hash, v_image)
    on conflict (ref) do nothing returning expires_at into v_expires;
  return v_expires;
end
$$;
revoke all on function salon.hair_grid_archive_save(text, uuid, text, text, text) from public, anon, authenticated, service_role;
grant execute on function salon.hair_grid_archive_save(text, uuid, text, text, text) to anon;

create function salon.hair_grid_archive_list(p_limit integer default 50, p_offset integer default 0)
returns table(ref uuid, created_at timestamptz, expires_at timestamptz, bytes integer)
language plpgsql stable security definer set search_path = pg_catalog
as $$
begin
  if auth.uid() is null or salon.site_is_admin() is not true then return; end if;
  return query select a.ref, a.created_at, a.expires_at, octet_length(a.image_jpeg)
    from salon_private.hair_grid_archive a
    where a.expires_at > statement_timestamp() order by a.created_at desc, a.ref desc
    limit least(greatest(coalesce(p_limit,50),1),100) offset greatest(coalesce(p_offset,0),0);
end
$$;
revoke all on function salon.hair_grid_archive_list(integer, integer) from public, anon, authenticated, service_role;
grant execute on function salon.hair_grid_archive_list(integer, integer) to authenticated;

create function salon.hair_grid_archive_download(p_ref uuid) returns text
language plpgsql stable security definer set search_path = pg_catalog
as $$
declare v_jpeg text;
begin
  if auth.uid() is null or salon.site_is_admin() is not true then return null; end if;
  select replace(encode(a.image_jpeg, 'base64'), chr(10), '') into v_jpeg
    from salon_private.hair_grid_archive a where a.ref = p_ref and a.expires_at > statement_timestamp();
  return v_jpeg;
end
$$;
revoke all on function salon.hair_grid_archive_download(uuid) from public, anon, authenticated, service_role;
grant execute on function salon.hair_grid_archive_download(uuid) to authenticated;

create function salon.hair_grid_archive_delete(p_ref uuid, p_token text default null)
returns boolean
language plpgsql security definer set search_path = pg_catalog
as $$
begin
  if auth.uid() is not null and salon.site_is_admin() then
    delete from salon_private.hair_grid_archive a where a.ref = p_ref;
  elsif p_token is not null and length(p_token) = 43 and p_token ~ '^[A-Za-z0-9_-]{43}$' then
    delete from salon_private.hair_grid_archive a where a.ref = p_ref
      and a.deletion_hash = encode(sha256(convert_to(p_token,'UTF8')), 'hex');
  else return false;
  end if;
  return found;
end
$$;
revoke all on function salon.hair_grid_archive_delete(uuid, text) from public, anon, authenticated, service_role;
grant execute on function salon.hair_grid_archive_delete(uuid, text) to anon, authenticated;

-- Confirm direct access remains closed even if schema default ACLs change; no
-- public access to image-bearing RPCs. The pg_cron job must be active.
do $$
begin
  if to_regclass('cron.job_run_details') is null
    or not salon_private.hair_grid_archive_purge_armed()
    or not (select relrowsecurity from pg_class where oid = 'salon_private.hair_grid_archive'::regclass)
    or has_table_privilege('anon','salon_private.hair_grid_archive','SELECT,INSERT,UPDATE,DELETE,TRUNCATE')
    or has_table_privilege('authenticated','salon_private.hair_grid_archive','SELECT,INSERT,UPDATE,DELETE,TRUNCATE')
    or has_function_privilege('anon','salon.hair_grid_archive_list(integer, integer)','EXECUTE')
    or has_function_privilege('anon','salon.hair_grid_archive_download(uuid)','EXECUTE')
    or has_function_privilege('authenticated','salon_private.hair_grid_archive_purge()','EXECUTE')
    or has_function_privilege('anon','salon_private.hair_grid_archive_purge()','EXECUTE')
  then raise exception 'Hair archive safety checks did not pass; migration rolled back';
  end if;
end
$$;
notify pgrst, 'reload schema';
commit;
