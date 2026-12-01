-- uhub 0061 (owner's decision 2026-12-01): the section («الشعبة») is set per course, not per student — a student may sit in
-- section A of one course and section B of another. The enrolment carries its own section; the registration office or the
-- admin sets it (the enrolment's write policy). Empty means no section. The students' class section stays as it is and is the
-- default when a group is enrolled. Additive only: the previous app ignores the column.

alter table enrollments add column if not exists section text;
do $$ begin
  alter table enrollments add constraint enrollments_section_check
    check (section is null or (length(trim(section)) between 1 and 10 and section = trim(section)));
exception when duplicate_object then null; end $$;
create index if not exists enrollments_course_section on enrollments (course_id, section);

-- existing enrolments start in the student's class section (until the office changes it per course)
update enrollments e set section = trim(s.section) from students s
 where s.person_id = e.student_id and e.section is null and length(trim(coalesce(s.section, ''))) between 1 and 10;
