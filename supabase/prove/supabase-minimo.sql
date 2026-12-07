-- Il minimo di Supabase che le migrazioni si aspettano, per provarle su un Postgres
-- qualsiasi (PGlite in memoria, nelle prove del sito e del gestionale): ruoli, schema
-- `auth` con `auth.uid()` e `auth.jwt()`, schema `storage`, permessi predefiniti.
--
-- Non va mai applicato a un progetto Supabase vero: lì tutto questo esiste già.
-- Le funzioni leggono i claims come fa Supabase: da `request.jwt.claims` (JSON) oppure,
-- per compatibilità, da `request.jwt.claim.sub`.

create role anon nologin;
create role authenticated nologin;
create role service_role nologin bypassrls;

create schema auth;
create table auth.users (
  id uuid primary key,
  email text,
  created_at timestamptz not null default now()
);

create function auth.jwt() returns jsonb language sql stable
  as $$
    select coalesce(
      nullif(current_setting('request.jwt.claim', true), ''),
      nullif(current_setting('request.jwt.claims', true), '')
    )::jsonb
  $$;

create function auth.uid() returns uuid language sql stable
  as $$
    select coalesce(
      nullif(current_setting('request.jwt.claim.sub', true), ''),
      (nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'sub')
    )::uuid
  $$;

create function auth.role() returns text language sql stable
  as $$
    select coalesce(
      nullif(current_setting('request.jwt.claim.role', true), ''),
      (nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'role')
    )::text
  $$;

grant usage on schema auth to anon, authenticated, service_role;

create schema storage;
create table storage.buckets (
  id text primary key, name text not null, public boolean default false,
  file_size_limit bigint, allowed_mime_types text[]
);
create table storage.objects (
  id uuid primary key default gen_random_uuid(),
  bucket_id text references storage.buckets (id),
  name text,
  owner uuid,
  metadata jsonb,
  created_at timestamptz default now()
);
alter table storage.objects enable row level security;

-- Come in Supabase: il primo pezzo del percorso di un file è la sua «cartella».
create function storage.foldername(name text) returns text[] language sql immutable
  as $$ select (string_to_array(name, '/'))[1:array_length(string_to_array(name, '/'), 1) - 1] $$;

grant usage on schema storage to anon, authenticated, service_role;

-- Come in Supabase: le tabelle, le sequenze e le funzioni nuove di `public` sono aperte
-- a tutti per difetto. Per questo ogni migrazione toglie i permessi e li ridà uno per uno.
grant usage on schema public to anon, authenticated, service_role;
alter default privileges in schema public grant all on tables to anon, authenticated, service_role;
alter default privileges in schema public grant all on sequences to anon, authenticated, service_role;
alter default privileges in schema public grant all on functions to anon, authenticated, service_role;
