-- uhub 0059: the presidency reads the whole institution as a dean reads a college (owner's decision 2026-12-01).
-- رئيس الجامعة and his two معاونين (0058) pass the dean's check for every college of their institution, and their
-- leadership list holds one entry per college (the screens offer them all, as for anyone who leads more than one).
-- Reading only: it grants nothing that a dean cannot do.

create or replace function is_presidency(p_inst char(3)) returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from role_assignments ra where ra.person_id = current_person_id() and ra.scope_type = 'university'
      and ra.scope_code = p_inst and ra.revoked_at is null and ra.role in ('president', 'vice_president_academic', 'vice_president_admin'))
    and institution_status(p_inst) = 'active';
$$;

create or replace function is_dean_of(p_inst character, p_fac character) returns boolean language sql stable security definer
  set search_path = public as $$
  select (exists (select 1 from role_assignments ra where ra.person_id = current_person_id() and ra.role = 'dean'
      and ra.scope_type = 'faculty' and ra.scope_code = p_inst || ':' || p_fac and ra.revoked_at is null)
    or is_presidency(p_inst))
    and institution_status(p_inst) = 'active'
$$;

create or replace function my_leadership() returns table(role text, institution_code character, faculty_code character, faculty_name text,
  department_id uuid, department_name text)
language sql stable security definer set search_path = public as $$
  select ra.role, f.institution_code, f.code, f.name, null::uuid, null::text
    from role_assignments ra join faculties f on ra.scope_code = f.institution_code || ':' || f.code
    where ra.person_id = current_person_id() and ra.role = 'dean' and ra.scope_type = 'faculty' and ra.revoked_at is null
  union all
  select ra.role, d.institution_code, d.faculty_code, f.name, d.id, d.name
    from role_assignments ra join departments d on ra.scope_code = d.id::text
    join faculties f on f.institution_code = d.institution_code and f.code = d.faculty_code
    where ra.person_id = current_person_id() and ra.role = 'head_of_department' and ra.scope_type = 'department' and ra.revoked_at is null
  union all
  select ra.role, f.institution_code, f.code, f.name, null::uuid, null::text
    from role_assignments ra join faculties f on f.institution_code = ra.scope_code
    where ra.person_id = current_person_id() and ra.scope_type = 'university' and ra.revoked_at is null
      and ra.role in ('president', 'vice_president_academic', 'vice_president_admin')
$$;

revoke execute on function is_presidency(char) from public, anon;
grant execute on function is_presidency(char) to authenticated;
