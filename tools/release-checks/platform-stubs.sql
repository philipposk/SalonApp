
create role anon;create role authenticated;create role service_role;
create schema extensions;create extension pgcrypto with schema extensions;
create schema auth;create table auth.users(id uuid primary key);
create function auth.uid() returns uuid language sql stable as $$select null::uuid$$;
create function auth.jwt() returns jsonb language sql stable as $$select coalesce(nullif(current_setting('request.jwt.claims',true),''),'{}')::jsonb$$;
create schema storage;create table storage.buckets(id text primary key,name text,public boolean,file_size_limit bigint,allowed_mime_types text[]);
create table storage.objects(id uuid primary key,bucket_id text,name text);
alter table storage.objects enable row level security;
create function storage.foldername(text) returns text[] language sql immutable as $$select string_to_array($1,'/')$$;
create schema net;create table net._http_response(id bigint,status_code int,content text,headers jsonb,error_msg text,created timestamptz default now());
create table net.calls(id bigserial,url text,body jsonb,params jsonb);
create function net.http_post(url text,body jsonb default '{}',params jsonb default '{}',headers jsonb default '{}',timeout_milliseconds int default 5000) returns bigint language sql as $$insert into net.calls(url,body) values(url,body) returning id$$;
create function net.http_get(url text,params jsonb default '{}',headers jsonb default '{}',timeout_milliseconds int default 5000) returns bigint language sql as $$insert into net.calls(url,params) values(url,params) returning id$$;
create schema vault;create table vault.decrypted_secrets(name text,decrypted_secret text);
create schema cron;create function cron.schedule(text,text,text) returns bigint language sql as $$select 1::bigint$$;
alter table auth.users add column email text,add column email_confirmed_at timestamptz,add column encrypted_password text,add column updated_at timestamptz,add column last_sign_in_at timestamptz,add column deleted_at timestamptz,add column banned_until timestamptz,add column is_anonymous boolean not null default false;
create table auth.sessions(id uuid primary key,user_id uuid references auth.users,created_at timestamptz default now());
