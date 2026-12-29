
create role anon;create role authenticated;create role service_role;
create schema extensions;create extension pgcrypto with schema extensions;
create schema auth;create table auth.users(id uuid primary key);
create function auth.uid() returns uuid language sql stable as $$select null::uuid$$;
create function auth.jwt() returns jsonb language sql stable as $$select coalesce(nullif(current_setting('request.jwt.claims',true),''),'{}')::jsonb$$;
create schema storage;create table storage.buckets(id text primary key,name text,public boolean);
create table storage.objects(id uuid primary key,bucket_id text,name text);
alter table storage.objects enable row level security;
create function storage.foldername(text) returns text[] language sql immutable as $$select string_to_array($1,'/')$$;
create schema net;create table net._http_response(id bigint,status_code int,content text);
create schema vault;create table vault.decrypted_secrets(name text,decrypted_secret text);
create schema cron;create function cron.schedule(text,text,text) returns bigint language sql as $$select 1::bigint$$;
alter table auth.users add column email text,add column email_confirmed_at timestamptz,add column encrypted_password text,add column updated_at timestamptz,add column last_sign_in_at timestamptz,add column deleted_at timestamptz;
create table auth.sessions(id uuid primary key,user_id uuid references auth.users,created_at timestamptz default now());
do $$begin if not exists(select 1 from pg_roles where rolname='supabase_auth_admin') then create role supabase_auth_admin login bypassrls; end if; end$$; grant usage on schema auth to supabase_auth_admin; grant select,update on auth.users to supabase_auth_admin;
