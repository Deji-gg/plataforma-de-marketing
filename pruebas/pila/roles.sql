-- Roles mínimos que Supabase ya trae creados. Solo para la pila de pruebas.
create role anon nologin noinherit;
create role authenticated nologin noinherit;
create role service_role nologin noinherit bypassrls;
create role authenticator login noinherit password 'pruebas';
grant anon, authenticated, service_role to authenticator;
create role supabase_auth_admin login createrole password 'pruebas';
alter role supabase_auth_admin set search_path = auth;
create schema auth authorization supabase_auth_admin;
grant create on database postgres to supabase_auth_admin;
grant usage on schema auth to anon, authenticated, service_role;
