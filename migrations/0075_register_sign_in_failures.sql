-- uhub 0075: the sign-in failure counts (0071) are registered in tenant_tables like every table (decision 10, as 0062 and 0066
-- do): central, they stay with the platform. Found while preparing the production release; migrations/tenancy.json already had it.
insert into tenant_tables(table_name, scope) values ('sign_in_failures', 'central') on conflict (table_name) do nothing;
