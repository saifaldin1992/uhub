-- uhub: security foundation (apply AFTER schema.sql)
-- Supabase Auth owns passwords and sessions. This file defines who may read/write what.

-- ============================================================
-- 0. identity link and small schema changes
-- ============================================================
alter table persons alter column password_hash drop not null;           -- passwords move to Supabase Auth
alter table persons add column if not exists auth_user_id uuid unique references auth.users(id) on delete set null;
alter table persons add column if not exists is_active boolean not null default true;

alter table role_assignments drop constraint if exists role_assignments_scope_type_check;
alter table role_assignments add constraint role_assignments_scope_type_check
  check (scope_type in ('platform','university','faculty','department','course'));

insert into roles(name, description) values
  ('platform_owner','Platform owner (uhub). No access to student records.'),
  ('safety_officer','University safety officer. Handles reports and access requests.')
on conflict do nothing;

alter table audit_log add column if not exists institution_code char(3);

-- ============================================================
-- 1. helper functions (SECURITY DEFINER so policies can use them without recursion)
-- ============================================================
create or replace function current_person_id() returns uuid
language sql stable security definer set search_path = public as $$
  select id from persons where auth_user_id = auth.uid() and is_active
$$;

create or replace function has_role(p_role text, p_inst char) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from role_assignments ra
    where ra.person_id = current_person_id() and ra.role = p_role
      and ra.scope_type = 'university' and ra.scope_code = p_inst and ra.revoked_at is null)
$$;

create or replace function is_platform_owner() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from role_assignments ra
    where ra.person_id = current_person_id() and ra.role = 'platform_owner'
      and ra.scope_type = 'platform' and ra.revoked_at is null)
$$;

-- is the current user a student, teacher, or holder of any role in this institution?
create or replace function member_institution(p_inst char) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from students where person_id = current_person_id() and institution_code = p_inst)
      or exists (select 1 from teachers where person_id = current_person_id() and institution_code = p_inst)
      or exists (select 1 from role_assignments ra where ra.person_id = current_person_id()
                   and ra.scope_type = 'university' and ra.scope_code = p_inst and ra.revoked_at is null)
$$;

-- the current user teaches this course
create or replace function teaches(p_course uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from courses where id = p_course and teacher_id = current_person_id())
$$;

-- the current user teaches this course AND holds the given permission
create or replace function teacher_can(p_course uuid, p_perm text) returns boolean
language sql stable security definer set search_path = public as $$
  select teaches(p_course) and exists (select 1 from teachers t
    where t.person_id = current_person_id() and p_perm = any(t.permissions))
$$;

-- the given student is enrolled in at least one course taught by the current user
create or replace function teacher_of_student(p_student uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from enrollments e join courses c on c.id = e.course_id
    where e.student_id = p_student and c.teacher_id = current_person_id())
$$;

-- the current user may see this person's profile
create or replace function can_see_person(p uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select p = current_person_id()
    or exists (select 1 from students s where s.person_id = p
         and (has_role('university_admin', s.institution_code) or has_role('registrar', s.institution_code)
              or teacher_of_student(p)))
    or exists (select 1 from teachers t where t.person_id = p and member_institution(t.institution_code))
$$;

-- ============================================================
-- 2. grants: deny by default, then RLS decides row access
-- ============================================================
revoke all on all tables in schema public from anon, authenticated;
grant select, insert, update, delete on all tables in schema public to authenticated;
revoke insert, update, delete on audit_log from authenticated;   -- written only by functions
revoke all on id_counters from authenticated;                                  -- internal sequence, no client access
-- profile edits: only contact fields can be changed by the user
revoke update on persons from authenticated;
grant update (email, phone) on persons to authenticated;

-- ============================================================
-- 3. enable RLS everywhere
-- ============================================================
do $$ declare t text; begin
  for t in select tablename from pg_tables where schemaname='public' loop
    execute format('alter table %I enable row level security', t);
  end loop;
end $$;

-- ============================================================
-- 4. policies
-- ============================================================
-- remove legacy policies from schema.sql (they compared persons.id with auth.uid())
drop policy if exists student_reads_own_grades on grades;
drop policy if exists student_reads_own_person on persons;

-- institutions
create policy inst_select on institutions for select using (is_platform_owner() or member_institution(code));
create policy inst_write  on institutions for all using (is_platform_owner()) with check (is_platform_owner());

-- faculties
create policy fac_select on faculties for select using (member_institution(institution_code) or is_platform_owner());
create policy fac_write  on faculties for all using (has_role('university_admin', institution_code))
  with check (has_role('university_admin', institution_code));

-- persons: a user reads people they may see; writes only their own contact fields
create policy persons_select on persons for select using (can_see_person(id));
create policy persons_update_self on persons for update using (id = current_person_id()) with check (id = current_person_id());

-- students
create policy students_select on students for select using (
  person_id = current_person_id() or has_role('university_admin', institution_code)
  or has_role('registrar', institution_code) or teacher_of_student(person_id));
create policy students_write on students for all using (
  has_role('university_admin', institution_code) or has_role('registrar', institution_code))
  with check (has_role('university_admin', institution_code) or has_role('registrar', institution_code));

-- teachers
create policy teachers_select on teachers for select using (
  person_id = current_person_id() or member_institution(institution_code));
create policy teachers_write on teachers for all using (
  has_role('university_admin', institution_code) or has_role('registrar', institution_code))
  with check (has_role('university_admin', institution_code) or has_role('registrar', institution_code));

-- courses
create policy courses_select on courses for select using (member_institution(institution_code));
create policy courses_write on courses for all using (
  has_role('university_admin', institution_code) or has_role('registrar', institution_code))
  with check (has_role('university_admin', institution_code) or has_role('registrar', institution_code));

-- class meetings and exams follow their course
create policy meetings_select on class_meetings for select using (
  exists (select 1 from courses c where c.id = course_id and member_institution(c.institution_code)));
create policy meetings_write on class_meetings for all using (
  exists (select 1 from courses c where c.id = course_id and (has_role('university_admin', c.institution_code) or has_role('registrar', c.institution_code))))
  with check (exists (select 1 from courses c where c.id = course_id and (has_role('university_admin', c.institution_code) or has_role('registrar', c.institution_code))));
create policy exams_select on exams for select using (
  exists (select 1 from courses c where c.id = course_id and member_institution(c.institution_code)));
create policy exams_write on exams for all using (
  exists (select 1 from courses c where c.id = course_id and (has_role('university_admin', c.institution_code) or has_role('registrar', c.institution_code))))
  with check (exists (select 1 from courses c where c.id = course_id and (has_role('university_admin', c.institution_code) or has_role('registrar', c.institution_code))));

-- enrollments
create policy enr_select on enrollments for select using (
  student_id = current_person_id() or teaches(course_id)
  or exists (select 1 from courses c where c.id = course_id and (has_role('university_admin', c.institution_code) or has_role('registrar', c.institution_code))));
create policy enr_write on enrollments for all using (
  exists (select 1 from courses c where c.id = course_id and (has_role('university_admin', c.institution_code) or has_role('registrar', c.institution_code))))
  with check (exists (select 1 from courses c where c.id = course_id and (has_role('university_admin', c.institution_code) or has_role('registrar', c.institution_code))));

-- grades: a student sees only published grades of own courses; teachers with 'grades' permission write
create policy grades_select on grades for select using (
  (student_id = current_person_id() and published) or teaches(course_id)
  or exists (select 1 from courses c where c.id = course_id and (has_role('university_admin', c.institution_code) or has_role('registrar', c.institution_code))));
create policy grades_insert on grades for insert with check (teacher_can(course_id, 'grades'));
create policy grades_update on grades for update using (teacher_can(course_id, 'grades')) with check (teacher_can(course_id, 'grades'));
create policy grades_delete on grades for delete using (
  exists (select 1 from courses c where c.id = course_id and has_role('university_admin', c.institution_code)));

-- attendance: append-only for teachers; no update or delete policy
create policy att_select on attendance for select using (
  student_id = current_person_id() or teaches(course_id)
  or exists (select 1 from courses c where c.id = course_id and has_role('university_admin', c.institution_code)));
create policy att_insert on attendance for insert with check (teacher_can(course_id, 'attendance'));

-- announcements
create policy ann_select on announcements for select using (member_institution(institution_code));
create policy ann_insert on announcements for insert with check (
  has_role('university_admin', institution_code)
  or exists (select 1 from teachers t where t.person_id = current_person_id()
       and t.institution_code = announcements.institution_code and 'announcements' = any(t.permissions)));

-- roles: a university admin grants roles inside their own institution, never platform_owner
create policy ra_select on role_assignments for select using (
  person_id = current_person_id() or is_platform_owner()
  or (scope_type = 'university' and has_role('university_admin', scope_code)));
create policy ra_write on role_assignments for all using (
  is_platform_owner() or (scope_type = 'university' and has_role('university_admin', scope_code) and role not in ('platform_owner','university_admin')))
  with check (
  is_platform_owner() or (scope_type = 'university' and has_role('university_admin', scope_code) and role not in ('platform_owner','university_admin')));

-- roles table: read-only for everyone signed in
create policy roles_select on roles for select using (true);

-- audit log: read by platform owner and by the institution's admin; written only by log_audit()
create policy audit_select on audit_log for select using (
  is_platform_owner() or (institution_code is not null and has_role('university_admin', institution_code)));

-- ============================================================
-- 5. safety: reports, dual-control access requests, access log
-- ============================================================
create table if not exists safety_reports (
  id               uuid primary key default gen_random_uuid(),
  institution_code char(3) not null references institutions(code),
  reporter_id      uuid not null references persons(id),
  reported_id      uuid references persons(id),
  category         text not null check (category in ('blackmail','harassment','threat','other')),
  description      text not null,
  status           text not null default 'open' check (status in ('open','under_review','closed')),
  created_at       timestamptz not null default now()
);

create table if not exists safety_access_requests (
  id               uuid primary key default gen_random_uuid(),
  institution_code char(3) not null references institutions(code),
  report_id        uuid not null references safety_reports(id),
  requested_by     uuid not null references persons(id),
  approved_by      uuid references persons(id),
  reason           text not null,
  status           text not null default 'pending' check (status in ('pending','approved','denied','expired')),
  expires_at       timestamptz,
  created_at       timestamptz not null default now(),
  constraint two_people check (approved_by is null or approved_by <> requested_by)
);

create table if not exists safety_access_log (
  id          bigint generated always as identity primary key,
  request_id  uuid references safety_access_requests(id),
  actor_id    uuid references persons(id),
  action      text not null,
  at          timestamptz not null default now()
);

grant select, insert, update on safety_reports, safety_access_requests to authenticated;
revoke insert, update, delete on safety_access_log from authenticated;
grant select on safety_access_log to authenticated;
grant select on audit_log to authenticated;                                    -- reads filtered by RLS; writes only via log_audit()

alter table safety_reports enable row level security;
alter table safety_access_requests enable row level security;
alter table safety_access_log enable row level security;

-- a member may file a report in their own institution; only the reporter and the safety officer read it
create policy rep_insert on safety_reports for insert with check (
  reporter_id = current_person_id() and member_institution(institution_code));
create policy rep_select on safety_reports for select using (
  reporter_id = current_person_id() or has_role('safety_officer', institution_code));
create policy rep_update on safety_reports for update using (has_role('safety_officer', institution_code))
  with check (has_role('safety_officer', institution_code));

-- the safety officer requests access; a DIFFERENT university admin approves (dual control)
create policy req_insert on safety_access_requests for insert with check (
  requested_by = current_person_id() and has_role('safety_officer', institution_code));
create policy req_select on safety_access_requests for select using (
  requested_by = current_person_id() or has_role('university_admin', institution_code));
create policy req_update on safety_access_requests for update using (
  has_role('university_admin', institution_code) and requested_by <> current_person_id())
  with check (has_role('university_admin', institution_code));

create policy sal_select on safety_access_log for select using (
  has_role('safety_officer', (select institution_code from safety_access_requests r where r.id = request_id))
  or has_role('university_admin', (select institution_code from safety_access_requests r where r.id = request_id)));

-- ============================================================
-- 6. append-only protection and audit helpers
-- ============================================================
create or replace function forbid_change() returns trigger language plpgsql as $$
begin raise exception 'table % is append-only', tg_table_name; end $$;

drop trigger if exists audit_no_change on audit_log;
create trigger audit_no_change before update or delete on audit_log
  for each row execute function forbid_change();
drop trigger if exists sal_no_change on safety_access_log;
create trigger sal_no_change before update or delete on safety_access_log
  for each row execute function forbid_change();

create or replace function log_audit(p_action text, p_target text, p_details jsonb, p_inst char default null)
returns void language sql security definer set search_path = public as $$
  insert into audit_log(actor_id, action, target, details, institution_code)
  values (current_person_id(), p_action, p_target, p_details, p_inst)
$$;

-- approve a pending access request: sets a 24-hour window and writes both logs
create or replace function approve_safety_access(p_request uuid) returns void
language plpgsql security definer set search_path = public as $$
declare r safety_access_requests; begin
  select * into r from safety_access_requests where id = p_request for update;
  if not found then raise exception 'request not found'; end if;
  if r.status <> 'pending' then raise exception 'request is %', r.status; end if;
  if not has_role('university_admin', r.institution_code) then raise exception 'not allowed'; end if;
  if r.requested_by = current_person_id() then raise exception 'the requester cannot approve their own request'; end if;
  update safety_access_requests set status='approved', approved_by=current_person_id(), expires_at=now()+interval '24 hours'
    where id = p_request;
  insert into safety_access_log(request_id, actor_id, action) values (p_request, current_person_id(), 'approved');
  perform log_audit('safety.access_approved', p_request::text, jsonb_build_object('expires_in_hours',24), r.institution_code);
end $$;
