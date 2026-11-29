-- uhub 0007: explicit privileges for the service role (server-side functions only).
-- The projects were created without automatic API grants, so service_role had no table privileges.
-- service_role never reaches the browser; it is used only inside Edge Functions.
grant usage on schema public to service_role;
grant all on all tables in schema public to service_role;
grant all on all sequences in schema public to service_role;
grant execute on all functions in schema public to service_role;
alter default privileges in schema public grant all on tables to service_role;
alter default privileges in schema public grant all on sequences to service_role;
alter default privileges in schema public grant execute on functions to service_role;
