-- uhub 0016: performance (indexes, split write policies) and attendance corrections.
-- No change in who may read or write what. Additive only: compatible with the previous app version.

-- ---------- indexes for the lookups every screen makes ----------
create index if not exists enrollments_course_idx       on enrollments(course_id);
create index if not exists attendance_course_date_idx   on attendance(course_id, on_date);
create index if not exists attendance_student_idx       on attendance(student_id);
create index if not exists grades_course_idx            on grades(course_id);
create index if not exists class_meetings_course_idx    on class_meetings(course_id);
create index if not exists exams_course_idx             on exams(course_id);
create index if not exists students_inst_fac_idx        on students(institution_code, faculty_code);
create index if not exists students_department_idx     on students(department_id);
create index if not exists teachers_inst_fac_idx        on teachers(institution_code, faculty_code);
create index if not exists teachers_department_idx     on teachers(department_id);
create index if not exists courses_inst_fac_idx         on courses(institution_code, faculty_code);
create index if not exists courses_teacher_idx          on courses(teacher_id);
create index if not exists courses_department_idx      on courses(department_id);
create index if not exists departments_inst_fac_idx     on departments(institution_code, faculty_code);
create index if not exists announcements_inst_idx       on announcements(institution_code, created_at desc);
create index if not exists announcements_department_idx on announcements(department_id);
create index if not exists announcements_author_idx     on announcements(author_id);
create index if not exists audit_log_inst_idx           on audit_log(institution_code, at desc);
create index if not exists audit_log_actor_idx          on audit_log(actor_id);
create index if not exists role_assignments_scope_idx   on role_assignments(scope_type, scope_code) where revoked_at is null;
create index if not exists restriction_appeals_person_idx on restriction_appeals(person_id);
create index if not exists restriction_log_person_idx   on person_restriction_log(person_id);
create index if not exists institution_requests_inst_idx on institution_requests(institution_code);
create index if not exists subscriptions_plan_idx       on subscriptions(plan_code);
create index if not exists id_counters_inst_idx         on id_counters(institution_code);

-- ---------- split each "for all" write policy into insert / update / delete ----------
-- A "for all" policy is also evaluated on every SELECT. Splitting keeps the exact same conditions
-- (copied from the live policy) while reads only check the read policy.
do $$
declare r record;
begin
  for r in select tablename, policyname, qual, with_check from pg_policies
           where schemaname = 'public' and cmd = 'ALL' and policyname in
             ('inst_write','fac_write','students_write','teachers_write','courses_write','meetings_write',
              'exams_write','enr_write','ra_write','dept_write','terms_write')
  loop
    execute format('create policy %I on public.%I for insert with check (%s)', r.policyname || '_ins', r.tablename,
                   coalesce(r.with_check, r.qual));
    execute format('create policy %I on public.%I for update using (%s) with check (%s)', r.policyname || '_upd', r.tablename,
                   r.qual, coalesce(r.with_check, r.qual));
    execute format('create policy %I on public.%I for delete using (%s)', r.policyname || '_del', r.tablename, r.qual);
    execute format('drop policy %I on public.%I', r.policyname, r.tablename);
  end loop;
end $$;

-- ---------- attendance corrections ----------
-- Attendance stays append-only for teachers. A wrong entry is corrected through a request that the
-- institution's administration approves; the old value is kept in the audit log.
create table if not exists attendance_corrections (
  id               uuid primary key default gen_random_uuid(),
  attendance_id    bigint not null references attendance(id) on delete cascade,
  institution_code char(3) not null references institutions(code),
  old_status       text not null,
  new_status       text not null check (new_status in ('present','absent','excused')),
  reason           text not null check (length(trim(reason)) between 5 and 500),
  requested_by     uuid references persons(id),
  status           text not null default 'pending' check (status in ('pending','approved','rejected')),
  decided_by       uuid references persons(id),
  decided_at       timestamptz,
  decision_note    text,
  created_at       timestamptz not null default now()
);
create index if not exists attendance_corrections_inst_idx on attendance_corrections(institution_code, status);
create index if not exists attendance_corrections_att_idx on attendance_corrections(attendance_id);

alter table attendance_corrections enable row level security;
revoke all on attendance_corrections from anon, authenticated;
grant select on attendance_corrections to authenticated;
grant all on attendance_corrections to service_role;
drop policy if exists corrections_select on attendance_corrections;
create policy corrections_select on attendance_corrections for select using (
  requested_by = current_person_id()
  or has_role('university_admin', institution_code) or has_role('registrar', institution_code));

create or replace function request_attendance_correction(p_attendance bigint, p_status text, p_reason text) returns uuid
language plpgsql security definer set search_path = public as $$
declare a attendance; inst char(3); cid uuid;
begin
  select * into a from attendance where id = p_attendance;
  if a.id is null then raise exception 'attendance record not found'; end if;
  if not teaches(a.course_id) then raise exception 'only the teacher of the course can ask for a correction'; end if;
  if p_status not in ('present','absent','excused') or p_status = a.status then raise exception 'choose a different status'; end if;
  if coalesce(length(trim(p_reason)), 0) < 5 then raise exception 'a reason is required'; end if;
  if exists (select 1 from attendance_corrections where attendance_id = p_attendance and status = 'pending') then
    raise exception 'a correction for this record is already pending'; end if;
  select institution_code into inst from courses where id = a.course_id;
  insert into attendance_corrections(attendance_id, institution_code, old_status, new_status, reason, requested_by)
  values (p_attendance, inst, a.status, p_status, trim(p_reason), current_person_id()) returning id into cid;
  perform log_audit('attendance.correction_requested', p_attendance::text, jsonb_build_object('from', a.status, 'to', p_status), inst);
  return cid;
end $$;

create or replace function decide_attendance_correction(p_id uuid, p_accept boolean, p_note text) returns void
language plpgsql security definer set search_path = public as $$
declare c attendance_corrections;
begin
  select * into c from attendance_corrections where id = p_id;
  if c.id is null then raise exception 'correction not found'; end if;
  if not (has_role('university_admin', c.institution_code) or has_role('registrar', c.institution_code)) then
    raise exception 'only the institution administration can decide corrections'; end if;
  if c.status <> 'pending' then raise exception 'already decided'; end if;
  if p_accept then update attendance set status = c.new_status where id = c.attendance_id; end if;
  update attendance_corrections set status = case when p_accept then 'approved' else 'rejected' end,
    decided_by = current_person_id(), decided_at = now(), decision_note = nullif(trim(p_note), '') where id = p_id;
  perform log_audit('attendance.correction_decided', c.attendance_id::text,
    jsonb_build_object('from', c.old_status, 'to', c.new_status, 'accepted', p_accept), c.institution_code);
end $$;

revoke execute on function request_attendance_correction(bigint, text, text), decide_attendance_correction(uuid, boolean, text) from public, anon;
grant execute on function request_attendance_correction(bigint, text, text), decide_attendance_correction(uuid, boolean, text) to authenticated;
grant execute on all functions in schema public to service_role;
