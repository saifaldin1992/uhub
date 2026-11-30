-- uhub 0025: functions that return persons.uid in a "character" column must cast the widened varchar(18) value
-- (0024) to that column type, or PostgreSQL refuses the result. bpchar without a length keeps all 18 digits.
do $$
declare f record;
begin
  for f in select p.oid from pg_proc p join pg_namespace n on n.oid = p.pronamespace
           where n.nspname = 'public' and p.proname in ('admin_institution_staff','admin_leaders','leader_students','leader_teachers',
             'my_account_status','my_advisees','owner_institution_admins','view_student_profile') loop
    execute regexp_replace(pg_get_functiondef(f.oid), '\mp\.uid\M(?!::)', 'p.uid::bpchar', 'g');
  end loop;
end $$;
