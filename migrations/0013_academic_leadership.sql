-- uhub 0013: academic leadership — faculty deans and heads of department.
-- Deans and heads read their own faculty / department through checked functions (no broad table access),
-- reassign course teachers inside their scope, and post announcements to their faculty / department.
-- Additive only: compatible with the previous app version.

insert into roles(name, description) values ('head_of_department', 'Head of department') on conflict do nothing;

alter table teachers add column if not exists department_id uuid references departments(id) on delete set null;
alter table courses add column if not exists department_id uuid references departments(id) on delete set null;
alter table announcements add column if not exists faculty_code char(2);
alter table announcements add column if not exists department_id uuid references departments(id) on delete cascade;

-- ---------- scope checks ----------
-- dean scope code: '<institution>:<faculty>' ; head scope code: '<department id>'
create or replace function is_dean_of(p_inst char, p_fac char) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from role_assignments ra where ra.person_id = current_person_id() and ra.role = 'dean'
      and ra.scope_type = 'faculty' and ra.scope_code = p_inst || ':' || p_fac and ra.revoked_at is null)
    and institution_status(p_inst) = 'active'
$$;

create or replace function is_head_of(p_dept uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from role_assignments ra where ra.person_id = current_person_id() and ra.role = 'head_of_department'
      and ra.scope_type = 'department' and ra.scope_code = p_dept::text and ra.revoked_at is null)
    and institution_status((select institution_code from departments where id = p_dept)) = 'active'
$$;

-- may the caller lead this scope? (faculty when p_dept is null, otherwise the department)
create or replace function can_lead(p_inst char, p_fac char, p_dept uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select has_role('university_admin', p_inst) or is_dean_of(p_inst, p_fac)
      or (p_dept is not null and is_head_of(p_dept)
          and exists (select 1 from departments d where d.id = p_dept and d.institution_code = p_inst and d.faculty_code = p_fac))
$$;

-- the caller's leadership posts
create or replace function my_leadership()
returns table(role text, institution_code char(3), faculty_code char(2), faculty_name text, department_id uuid, department_name text)
language sql stable security definer set search_path = public as $$
  select ra.role, f.institution_code, f.code, f.name, null::uuid, null::text
    from role_assignments ra join faculties f on ra.scope_code = f.institution_code || ':' || f.code
    where ra.person_id = current_person_id() and ra.role = 'dean' and ra.scope_type = 'faculty' and ra.revoked_at is null
  union all
  select ra.role, d.institution_code, d.faculty_code, f.name, d.id, d.name
    from role_assignments ra join departments d on ra.scope_code = d.id::text
    join faculties f on f.institution_code = d.institution_code and f.code = d.faculty_code
    where ra.person_id = current_person_id() and ra.role = 'head_of_department' and ra.scope_type = 'department' and ra.revoked_at is null
$$;

-- ---------- reading the scope (counts and averages; every function checks the scope first) ----------
create or replace function leader_courses(p_inst char, p_fac char, p_dept uuid)
returns table(id uuid, code text, name text, credits int, teacher_id uuid, teacher_name text, students bigint,
              graded bigint, published bigint, avg_score numeric, failing bigint, absence_rate numeric)
language plpgsql stable security definer set search_path = public as $$
begin
  if not can_lead(p_inst, p_fac, p_dept) then raise exception 'not allowed for this faculty or department'; end if;
  return query select c.id, c.code, c.name, c.credits, c.teacher_id, tp.full_name,
    (select count(*) from enrollments e where e.course_id = c.id),
    (select count(*) from grades g where g.course_id = c.id and g.score is not null),
    (select count(*) from grades g where g.course_id = c.id and g.published),
    (select round(avg(g.score), 1) from grades g where g.course_id = c.id),
    (select count(*) from grades g where g.course_id = c.id and g.score < 50),
    (select round(100.0 * count(*) filter (where a.status = 'absent') / nullif(count(*), 0), 1) from attendance a where a.course_id = c.id)
  from courses c left join persons tp on tp.id = c.teacher_id
  where c.institution_code = p_inst and c.faculty_code = p_fac and (p_dept is null or c.department_id = p_dept)
  order by c.code;
end $$;

create or replace function leader_students(p_inst char, p_fac char, p_dept uuid)
returns table(person_id uuid, uid char(16), full_name text, level int, grade int, status text, restriction text,
              department_id uuid, courses bigint, avg_score numeric, failing bigint, absence_rate numeric)
language plpgsql stable security definer set search_path = public as $$
begin
  if not can_lead(p_inst, p_fac, p_dept) then raise exception 'not allowed for this faculty or department'; end if;
  return query select s.person_id, p.uid, p.full_name, s.level, s.grade, s.status, p.restriction, s.department_id,
    (select count(*) from enrollments e where e.student_id = s.person_id),
    (select round(avg(g.score), 1) from grades g where g.student_id = s.person_id),
    (select count(*) from grades g where g.student_id = s.person_id and g.score < 50),
    (select round(100.0 * count(*) filter (where a.status = 'absent') / nullif(count(*), 0), 1) from attendance a where a.student_id = s.person_id)
  from students s join persons p on p.id = s.person_id
  where s.institution_code = p_inst and s.faculty_code = p_fac and (p_dept is null or s.department_id = p_dept)
  order by p.full_name;
end $$;

create or replace function leader_teachers(p_inst char, p_fac char, p_dept uuid)
returns table(person_id uuid, uid char(16), full_name text, department_id uuid, courses bigint, students bigint,
              graded bigint, published bigint)
language plpgsql stable security definer set search_path = public as $$
begin
  if not can_lead(p_inst, p_fac, p_dept) then raise exception 'not allowed for this faculty or department'; end if;
  return query select t.person_id, p.uid, p.full_name, t.department_id,
    (select count(*) from courses c where c.teacher_id = t.person_id),
    (select count(*) from enrollments e join courses c on c.id = e.course_id where c.teacher_id = t.person_id),
    (select count(*) from grades g join courses c on c.id = g.course_id where c.teacher_id = t.person_id and g.score is not null),
    (select count(*) from grades g join courses c on c.id = g.course_id where c.teacher_id = t.person_id and g.published)
  from teachers t join persons p on p.id = t.person_id
  where t.institution_code = p_inst and t.faculty_code = p_fac and (p_dept is null or t.department_id = p_dept)
  order by p.full_name;
end $$;

-- one student's academic record; each read is written to the institution's audit log (the student is not notified)
create or replace function leader_student_record(p_person uuid) returns jsonb
language plpgsql security definer set search_path = public as $$
declare s students; who persons; result jsonb;
begin
  select * into s from students where person_id = p_person;
  if s.person_id is null then raise exception 'student not found'; end if;
  if not (can_lead(s.institution_code, s.faculty_code, null)
          or (s.department_id is not null and can_lead(s.institution_code, s.faculty_code, s.department_id))) then
    raise exception 'not allowed for this student'; end if;
  select * into who from persons where id = p_person;
  select jsonb_build_object(
    'uid', who.uid, 'full_name', who.full_name, 'level', s.level, 'grade', s.grade, 'status', s.status,
    'restriction', who.restriction, 'enrollment_year', s.enrollment_year,
    'department', (select name from departments where id = s.department_id),
    'courses', coalesce((select jsonb_agg(jsonb_build_object('code', c.code, 'name', c.name, 'credits', c.credits,
        'semester', e.semester, 'score', g.score, 'published', g.published,
        'absent', (select count(*) from attendance a where a.student_id = p_person and a.course_id = c.id and a.status = 'absent'),
        'sessions', (select count(*) from attendance a where a.student_id = p_person and a.course_id = c.id)) order by c.code)
      from enrollments e join courses c on c.id = e.course_id
      left join grades g on g.student_id = e.student_id and g.course_id = e.course_id and g.semester = e.semester
      where e.student_id = p_person), '[]'::jsonb)) into result;
  perform log_audit('student.profile_viewed', who.uid, jsonb_build_object('by', 'academic_leader'), s.institution_code);
  return result;
end $$;

-- ---------- leader actions ----------
create or replace function leader_assign_teacher(p_course uuid, p_teacher uuid) returns void
language plpgsql security definer set search_path = public as $$
declare c courses;
begin
  select * into c from courses where id = p_course;
  if c.id is null then raise exception 'course not found'; end if;
  if not (can_lead(c.institution_code, c.faculty_code, null)
          or (c.department_id is not null and can_lead(c.institution_code, c.faculty_code, c.department_id))) then
    raise exception 'not allowed for this course'; end if;
  if p_teacher is not null and not exists (select 1 from teachers t where t.person_id = p_teacher
       and t.institution_code = c.institution_code and t.faculty_code = c.faculty_code) then
    raise exception 'the teacher must belong to the same faculty'; end if;
  update courses set teacher_id = p_teacher where id = p_course;
  perform log_audit('course.teacher_assigned', c.code, jsonb_build_object('teacher', p_teacher), c.institution_code);
end $$;

create or replace function leader_post_announcement(p_inst char, p_fac char, p_dept uuid, p_title text, p_body text, p_audience text)
returns uuid language plpgsql security definer set search_path = public as $$
declare aid uuid;
begin
  if not can_lead(p_inst, p_fac, p_dept) then raise exception 'not allowed for this faculty or department'; end if;
  if coalesce(length(trim(p_title)), 0) < 3 then raise exception 'a title is required'; end if;
  if p_audience not in ('all','students','teachers') then raise exception 'unknown audience'; end if;
  insert into announcements(institution_code, faculty_code, department_id, author_id, title, body, audience)
  values (p_inst, p_fac, p_dept, current_person_id(), trim(p_title), nullif(trim(p_body), ''), p_audience) returning id into aid;
  perform log_audit('announcement.posted', aid::text, jsonb_build_object('title', trim(p_title), 'faculty', p_fac), p_inst);
  return aid;
end $$;
