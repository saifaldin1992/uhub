-- uhub 0069 (performance plan, phase 1 — docs/performance-2026-12.md): the read rules of the large tables decide WHO the
-- caller is ONCE per request instead of once per row. Before: has_role(...) per row, each finding the caller again through
-- current_person_id() (several lookups); a list of 2,000 records ran tens of thousands of lookups. After: the caller's
-- institutions per role, member institutions, courses taught and students taught are computed once (a subquery the planner runs
-- once and hashes, the pattern Supabase documents) and each row is a cheap comparison. THE RULES ARE THE SAME: each new expression is
-- the old one written set-wise (has_role(r, x) ≡ x in my_role_insts(r), member_institution(x) ≡ x in my_member_insts(),
-- teaches(c) ≡ c in my_taught_courses(), teacher_of_student(s) ≡ s in my_taught_students()); the switch was checked on
-- staging by comparing, for every kind of account, exactly which rows each table showed before and after (ops/rls-dryrun-0069.sql).
-- The functions has_role, can_see_person, etc. stay as they are for the server functions that use them. The rules are changed
-- in place (alter policy): nothing is dropped.

/** Institutions where the caller holds one of these roles, in an active institution (as has_role). */
create or replace function my_role_insts(p_roles text[]) returns setof char(3) language sql stable security definer
  set search_path = public as $$
  select distinct ra.scope_code::char(3) from role_assignments ra join institutions i on i.code = ra.scope_code
  where ra.person_id = current_person_id() and ra.scope_type = 'university' and ra.revoked_at is null and ra.role = any (p_roles)
    and i.status = 'active';
$$;
/** Institutions the caller belongs to (as member_institution). */
create or replace function my_member_insts() returns setof char(3) language sql stable security definer set search_path = public as $$
  with me as (select current_person_id() id)
  select distinct x from (
    select institution_code x from students, me where person_id = me.id
    union select institution_code from teachers, me where person_id = me.id
    union select scope_code::char(3) from role_assignments, me where person_id = me.id and scope_type = 'university' and revoked_at is null) s;
$$;
/** Courses the caller teaches (as teaches). */
create or replace function my_taught_courses() returns setof uuid language sql stable security definer set search_path = public as $$
  select id from courses where teacher_id = current_person_id();
$$;
/** Students enrolled in a course the caller teaches (as teacher_of_student). */
create or replace function my_taught_students() returns setof uuid language sql stable security definer set search_path = public as $$
  select distinct e.student_id from enrollments e join courses c on c.id = e.course_id
  where c.teacher_id = current_person_id();
$$;
revoke execute on function my_role_insts(text[]), my_member_insts(), my_taught_courses(), my_taught_students() from public, anon;
grant execute on function my_role_insts(text[]), my_member_insts(), my_taught_courses(), my_taught_students() to authenticated;

-- numbers and their events: can_see_category written set-wise
alter policy person_records_read on person_records using (
  person_id = (select current_person_id())
  or institution_code in (select my_role_insts('{university_admin,auditor,card_officer}'))
  or (category = 1 and institution_code in (select my_role_insts('{registrar}')))
  or (category in (2, 3, 4) and institution_code in (select my_role_insts('{hr}'))));
alter policy record_status_events_read on record_status_events using (exists (
  select 1 from person_records r where r.id = record_status_events.record_id and (
    r.person_id = (select current_person_id())
    or r.institution_code in (select my_role_insts('{university_admin,auditor,card_officer}'))
    or (r.category = 1 and r.institution_code in (select my_role_insts('{registrar}')))
    or (r.category in (2, 3, 4) and r.institution_code in (select my_role_insts('{hr}'))))));

alter policy audit_select on audit_log using (
  ((select is_platform_owner()) and (action like 'institution.%' or action like 'platform.%' or action like 'import.%'))
  or institution_code in (select my_role_insts('{university_admin}')));

-- people: can_see_person(id) written set-wise
alter policy persons_select on persons using (
  id = (select current_person_id())
  or exists (select 1 from students s where s.person_id = persons.id
             and (s.institution_code in (select my_role_insts('{university_admin,registrar}'))
                  or persons.id in (select my_taught_students())))
  or exists (select 1 from teachers t where t.person_id = persons.id and t.institution_code in (select my_member_insts()))
  or exists (select 1 from person_records r where r.person_id = persons.id and (
       r.institution_code in (select my_role_insts('{university_admin,auditor,card_officer}'))
       or (r.category = 1 and r.institution_code in (select my_role_insts('{registrar}')))
       or (r.category in (2, 3, 4) and r.institution_code in (select my_role_insts('{hr}'))))));
alter policy students_select on students using (
  person_id = (select current_person_id())
  or institution_code in (select my_role_insts('{university_admin,registrar}'))
  or person_id in (select my_taught_students()));
alter policy teachers_select on teachers using (
  person_id = (select current_person_id()) or institution_code in (select my_member_insts()));
alter policy ra_select on role_assignments using (
  person_id = (select current_person_id()) or (select is_platform_owner())
  or (scope_type = 'university' and scope_code::char(3) in (select my_role_insts('{university_admin}'))));

-- teaching
alter policy courses_select on courses using (institution_code in (select my_member_insts()));
alter policy meetings_select on class_meetings using (exists (
  select 1 from courses c where c.id = class_meetings.course_id and c.institution_code in (select my_member_insts())));
alter policy exams_select on exams using (exists (
  select 1 from courses c where c.id = exams.course_id and c.institution_code in (select my_member_insts())));
alter policy enr_select on enrollments using (
  student_id = (select current_person_id()) or course_id in (select my_taught_courses())
  or exists (select 1 from courses c where c.id = enrollments.course_id
             and c.institution_code in (select my_role_insts('{university_admin,registrar}'))));
alter policy grades_select on grades using (
  (student_id = (select current_person_id()) and published and (select has_capability('view_grades')))
  or course_id in (select my_taught_courses())
  or exists (select 1 from courses c where c.id = grades.course_id
             and c.institution_code in (select my_role_insts('{university_admin,registrar}'))));
alter policy att_select on attendance using (
  student_id = (select current_person_id()) or course_id in (select my_taught_courses())
  or exists (select 1 from courses c where c.id = attendance.course_id
             and c.institution_code in (select my_role_insts('{university_admin}'))));

-- the student file
alter policy sfee_select on student_fees using (
  student_id = (select current_person_id())
  or exists (select 1 from students s where s.person_id = student_fees.student_id
             and s.institution_code in (select my_role_insts('{university_admin,registrar}'))));
alter policy srec_select on student_records using (
  student_id = (select current_person_id())
  or exists (select 1 from students s where s.person_id = student_records.student_id
             and s.institution_code in (select my_role_insts('{university_admin,registrar}')))
  or (category = 'advisor_note' and advises(student_id)));

-- the information system and cards
alter policy academic_enrollments_read on academic_enrollments using (
  institution_code in (select my_role_insts('{university_admin,registrar,auditor}'))
  or exists (select 1 from person_records r where r.id = academic_enrollments.record_id and r.person_id = (select current_person_id())));
alter policy employment_assignments_read on employment_assignments using (
  institution_code in (select my_role_insts('{university_admin,hr,auditor}'))
  or exists (select 1 from person_records r where r.id = employment_assignments.record_id and r.person_id = (select current_person_id())));
alter policy cards_read on cards using (
  institution_code in (select my_role_insts('{university_admin,card_officer,auditor}')) or person_id = (select current_person_id()));
alter policy card_events_read on card_events using (
  institution_code in (select my_role_insts('{university_admin,card_officer,auditor}'))
  or exists (select 1 from cards c where c.id = card_events.card_id and c.person_id = (select current_person_id())));
alter policy access_events_read on access_events using (
  institution_code in (select my_role_insts('{university_admin,card_officer,auditor}')));
