-- uhub 0031: a person is visible to whoever may see one of their record numbers (docs/sis/08): the institution admin and
-- the auditor every category, the registration office students, human resources the staff categories. Before, staff who
-- were neither students nor teachers were hidden even from the admin.
create or replace function can_see_person(p uuid) returns boolean language sql stable security definer set search_path = public as $$
  select p = current_person_id()
    or exists (select 1 from students s where s.person_id = p
         and (has_role('university_admin', s.institution_code) or has_role('registrar', s.institution_code) or teacher_of_student(p)))
    or exists (select 1 from teachers t where t.person_id = p and member_institution(t.institution_code))
    or exists (select 1 from person_records r where r.person_id = p and can_see_category(r.institution_code, r.category));
$$;
