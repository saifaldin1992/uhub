-- uhub 0056: the integrity check (0055) treats the platform owner as central: the owner's actions recorded in an
-- institution's log (actor_id) are not a reference to another institution's person.
create or replace function institution_export_check(p_inst char(3)) returns table (table_name text, rows bigint, foreign_people bigint)
language plpgsql security definer set search_path = public as $$
declare tt tenant_tables; n bigint; n2 bigint; bad bigint; col text;
begin
  for tt in select * from tenant_tables where scope <> 'central' and to_regclass(tenant_tables.table_name) is not null
             order by tenant_tables.table_name loop
    execute format('select count(*) from %I t where %s', tt.table_name, tenant_condition(tt.table_name, p_inst)) into n;
    bad := 0;
    for col in select a.attname from pg_constraint f join pg_attribute a on a.attrelid = f.conrelid and a.attnum = f.conkey[1]
               where f.conrelid = tt.table_name::regclass and f.contype = 'f' and f.confrelid = 'persons'::regclass loop
      execute format('select count(*) from %I t join persons p on p.id = t.%I where %s and p.institution_code is distinct from %L'
        || ' and not exists (select 1 from role_assignments o where o.person_id = p.id and o.role = ''platform_owner'')',
        tt.table_name, col, tenant_condition(tt.table_name, p_inst), p_inst) into n2;
      bad := bad + n2;
    end loop;
    table_name := tt.table_name; rows := n; foreign_people := bad;
    return next;
  end loop;
end $$;
revoke execute on function institution_export_check(char) from public, anon, authenticated;
grant execute on function institution_export_check(char) to service_role;
