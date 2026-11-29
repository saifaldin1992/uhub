#!/bin/sh
# Rebuilds a clean test database: stub Supabase auth, schema, security layer.
P="psql -h /tmp/pgt -p 55432 -U postgres -v ON_ERROR_STOP=1 -q"
$P -c "drop database if exists uhub_t;" -c "create database uhub_t;" || exit 1
$P -d uhub_t <<'SQL' || exit 1
drop schema if exists auth cascade; create schema auth;
create table auth.users(id uuid primary key);
create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('test.uid', true),'')::uuid $$;
do $$ begin if not exists (select 1 from pg_roles where rolname=$q$anon$q$) then create role anon nologin; end if; if not exists (select 1 from pg_roles where rolname=$q$authenticated$q$) then create role authenticated nologin; end if; end $$;
grant usage on schema public, auth to anon, authenticated;
grant execute on all functions in schema auth to anon, authenticated;
SQL
$P -d uhub_t -f $(dirname "$0")/schema.sql || exit 1
$P -d uhub_t -f $(dirname "$0")/security.sql || exit 1
echo "BASE_OK"
