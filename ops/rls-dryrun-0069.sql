-- Dry run of 0069 for ONE account: fingerprints the rows the account sees in 20 tables under the current rules, applies the new
-- rules, fingerprints again and then raises on purpose, so EVERYTHING (the new rules included) is rolled back. Usage, after creating
-- the helper functions of 0069: create this function, call select ops_rls_0069_dryrun('<auth user id>'); per account (one call each:
-- the message says IDENTICAL or MISMATCH), then drop function ops_rls_0069_dryrun(uuid); before applying 0069 for real.
create or replace function ops_rls_0069_dryrun(p_who uuid) returns void language plpgsql set search_path = public as $fn$
declare t text[]; n bigint; h text; bad text; rows bigint := 0;
  tabs text[][] := array[['person_records','id::text'],['record_status_events','id::text'],['audit_log','id::text'],['persons','id::text'],
    ['students','person_id::text'],['teachers','person_id::text'],['role_assignments','id::text'],['courses','id::text'],
    ['class_meetings','id::text'],['exams','id::text'],['enrollments','student_id::text||course_id::text||semester'],
    ['grades','student_id::text||course_id::text||semester'],['attendance','id::text'],['student_fees','id::text'],
    ['student_records','id::text'],['academic_enrollments','id::text'],['employment_assignments','id::text'],
    ['cards','id::text'],['card_events','id::text'],['access_events','id::text']];
  before text[] := '{}';
begin
  perform set_config('request.jwt.claims', json_build_object('sub', p_who, 'role', 'authenticated')::text, true);
  foreach t slice 1 in array tabs loop
    execute 'set local role authenticated';
    execute format('select count(*), md5(coalesce(string_agg(%s, '','' order by %s), '''')) from %I', t[2], t[2], t[1]) into n, h;
    execute 'reset role';
    before := before || (t[1] || ':' || n || ':' || h);
  end loop;
  execute $q$alter policy person_records_read on person_records using (
  person_id = (select current_person_id())
  or institution_code in (select my_role_insts('{university_admin,auditor,card_officer}'))
  or (category = 1 and institution_code in (select my_role_insts('{registrar}')))
  or (category in (2, 3, 4) and institution_code in (select my_role_insts('{hr}'))))$q$;
  execute $q$alter policy record_status_events_read on record_status_events using (exists (
  select 1 from person_records r where r.id = record_status_events.record_id and (
    r.person_id = (select current_person_id())
    or r.institution_code in (select my_role_insts('{university_admin,auditor,card_officer}'))
    or (r.category = 1 and r.institution_code in (select my_role_insts('{registrar}')))
    or (r.category in (2, 3, 4) and r.institution_code in (select my_role_insts('{hr}'))))))$q$;
  execute $q$alter policy audit_select on audit_log using (
  ((select is_platform_owner()) and (action like 'institution.%' or action like 'platform.%' or action like 'import.%'))
  or institution_code in (select my_role_insts('{university_admin}')))$q$;
  execute $q$alter policy persons_select on persons using (
  id = (select current_person_id())
  or exists (select 1 from students s where s.person_id = persons.id
             and (s.institution_code in (select my_role_insts('{university_admin,registrar}'))
                  or persons.id in (select my_taught_students())))
  or exists (select 1 from teachers t where t.person_id = persons.id and t.institution_code in (select my_member_insts()))
  or exists (select 1 from person_records r where r.person_id = persons.id and (
       r.institution_code in (select my_role_insts('{university_admin,auditor,card_officer}'))
       or (r.category = 1 and r.institution_code in (select my_role_insts('{registrar}')))
       or (r.category in (2, 3, 4) and r.institution_code in (select my_role_insts('{hr}'))))))$q$;
  execute $q$alter policy students_select on students using (
  person_id = (select current_person_id())
  or institution_code in (select my_role_insts('{university_admin,registrar}'))
  or person_id in (select my_taught_students()))$q$;
  execute $q$alter policy teachers_select on teachers using (
  person_id = (select current_person_id()) or institution_code in (select my_member_insts()))$q$;
  execute $q$alter policy ra_select on role_assignments using (
  person_id = (select current_person_id()) or (select is_platform_owner())
  or (scope_type = 'university' and scope_code::char(3) in (select my_role_insts('{university_admin}'))))$q$;
  execute $q$alter policy courses_select on courses using (institution_code in (select my_member_insts()))$q$;
  execute $q$alter policy meetings_select on class_meetings using (exists (
  select 1 from courses c where c.id = class_meetings.course_id and c.institution_code in (select my_member_insts())))$q$;
  execute $q$alter policy exams_select on exams using (exists (
  select 1 from courses c where c.id = exams.course_id and c.institution_code in (select my_member_insts())))$q$;
  execute $q$alter policy enr_select on enrollments using (
  student_id = (select current_person_id()) or course_id in (select my_taught_courses())
  or exists (select 1 from courses c where c.id = enrollments.course_id
             and c.institution_code in (select my_role_insts('{university_admin,registrar}'))))$q$;
  execute $q$alter policy grades_select on grades using (
  (student_id = (select current_person_id()) and published and (select has_capability('view_grades')))
  or course_id in (select my_taught_courses())
  or exists (select 1 from courses c where c.id = grades.course_id
             and c.institution_code in (select my_role_insts('{university_admin,registrar}'))))$q$;
  execute $q$alter policy att_select on attendance using (
  student_id = (select current_person_id()) or course_id in (select my_taught_courses())
  or exists (select 1 from courses c where c.id = attendance.course_id
             and c.institution_code in (select my_role_insts('{university_admin}'))))$q$;
  execute $q$alter policy sfee_select on student_fees using (
  student_id = (select current_person_id())
  or exists (select 1 from students s where s.person_id = student_fees.student_id
             and s.institution_code in (select my_role_insts('{university_admin,registrar}'))))$q$;
  execute $q$alter policy srec_select on student_records using (
  student_id = (select current_person_id())
  or exists (select 1 from students s where s.person_id = student_records.student_id
             and s.institution_code in (select my_role_insts('{university_admin,registrar}')))
  or (category = 'advisor_note' and advises(student_id)))$q$;
  execute $q$alter policy academic_enrollments_read on academic_enrollments using (
  institution_code in (select my_role_insts('{university_admin,registrar,auditor}'))
  or exists (select 1 from person_records r where r.id = academic_enrollments.record_id and r.person_id = (select current_person_id())))$q$;
  execute $q$alter policy employment_assignments_read on employment_assignments using (
  institution_code in (select my_role_insts('{university_admin,hr,auditor}'))
  or exists (select 1 from person_records r where r.id = employment_assignments.record_id and r.person_id = (select current_person_id())))$q$;
  execute $q$alter policy cards_read on cards using (
  institution_code in (select my_role_insts('{university_admin,card_officer,auditor}')) or person_id = (select current_person_id()))$q$;
  execute $q$alter policy card_events_read on card_events using (
  institution_code in (select my_role_insts('{university_admin,card_officer,auditor}'))
  or exists (select 1 from cards c where c.id = card_events.card_id and c.person_id = (select current_person_id())))$q$;
  execute $q$alter policy access_events_read on access_events using (
  institution_code in (select my_role_insts('{university_admin,card_officer,auditor}')))$q$;
  foreach t slice 1 in array tabs loop
    execute 'set local role authenticated';
    execute format('select count(*), md5(coalesce(string_agg(%s, '','' order by %s), '''')) from %I', t[2], t[2], t[1]) into n, h;
    execute 'reset role';
    rows := rows + n;
    if not ((t[1] || ':' || n || ':' || h) = any (before)) then bad := coalesce(bad || '; ', '') || t[1] || ' now ' || n; end if;
  end loop;
  raise exception 'DRY RUN (rolled back) for % — %', p_who, coalesce('MISMATCH: ' || bad, 'IDENTICAL: 20 tables, ' || rows || ' rows');
end $fn$;
revoke execute on function ops_rls_0069_dryrun(uuid) from public, anon, authenticated;
