-- uhub 0026: the staff list of the institution admin shows the new roles (human resources, auditor) next to registration.
do $$
declare d text;
begin
  select pg_get_functiondef('admin_institution_staff'::regproc) into d;
  execute replace(d, 'ra.role in (''registrar'')', 'ra.role in (''registrar'',''hr'',''auditor'')');
end $$;
