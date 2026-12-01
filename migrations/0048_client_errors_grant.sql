-- uhub 0048: the platform owner reads the reported browser errors (0047). The table had row-level security (owner only)
-- but no table grant, so the read was refused. Nobody writes it directly: errors arrive only through log_client_error.
grant select on client_errors to authenticated;
revoke insert, update, delete, truncate on client_errors from anon, authenticated;
