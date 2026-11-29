-- uhub: staff reads a student profile through this function. Every read is written to the audit log.
-- The student is NOT notified (by design). The log is visible only to the platform owner and the
-- institution's university admin, never to the student.
create or replace function view_student_profile(p_uid char(16))
returns table(uid char(16), full_name text, email text, phone text, institution_code char(3),
              faculty_code char(2), enrollment_year int, level int, grade int, status text)
language plpgsql security definer set search_path = public as $$
declare pid uuid; inst char(3);
begin
  select p.id, s.institution_code into pid, inst
    from persons p join students s on s.person_id = p.id where p.uid = p_uid;
  if pid is null then raise exception 'no student with this number'; end if;
  if not can_see_person(pid) then raise exception 'not allowed'; end if;
  perform log_audit('student.profile_viewed', p_uid, '{}'::jsonb, inst);
  return query select p.uid, p.full_name, p.email, p.phone, s.institution_code, s.faculty_code,
                      s.enrollment_year, s.level, s.grade, s.status
               from persons p join students s on s.person_id = p.id where p.id = pid;
end $$;
