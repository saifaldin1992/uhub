-- uhub 0017: sections, course announcements, assignments, academic calendar, grade publication time,
-- and the details shown with attendance corrections. Additive only: compatible with the previous app version.

-- ---------- sections (شعب) inside a level ----------
alter table students add column if not exists section text check (section is null or length(trim(section)) between 1 and 10);

-- ---------- when a grade became visible to the student (used by notifications) ----------
alter table grades add column if not exists published_at timestamptz;
create or replace function stamp_grade_publication() returns trigger language plpgsql set search_path = public as $$
begin
  if new.published and (tg_op = 'INSERT' or not coalesce(old.published, false) or new.score is distinct from old.score) then
    new.published_at := now();
  elsif not new.published then
    new.published_at := null;
  end if;
  return new;
end $$;
drop trigger if exists grades_publication_time on grades;
create trigger grades_publication_time before insert or update on grades for each row execute function stamp_grade_publication();

-- ---------- attendance corrections: what, who and when, for the administration's list ----------
alter table attendance_corrections add column if not exists course_id uuid references courses(id) on delete cascade;
alter table attendance_corrections add column if not exists student_id uuid references persons(id) on delete cascade;
alter table attendance_corrections add column if not exists on_date date;
update attendance_corrections c set course_id = a.course_id, student_id = a.student_id, on_date = a.on_date
  from attendance a where a.id = c.attendance_id and c.course_id is null;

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
  insert into attendance_corrections(attendance_id, institution_code, old_status, new_status, reason, requested_by,
                                     course_id, student_id, on_date)
  values (p_attendance, inst, a.status, p_status, trim(p_reason), current_person_id(), a.course_id, a.student_id, a.on_date)
  returning id into cid;
  perform log_audit('attendance.correction_requested', p_attendance::text, jsonb_build_object('from', a.status, 'to', p_status), inst);
  return cid;
end $$;

-- ---------- course announcements (teachers with the 'announcements' permission) ----------
alter table announcements add column if not exists course_id uuid references courses(id) on delete cascade;
create index if not exists announcements_course_idx on announcements(course_id);

drop policy if exists ann_select on announcements;
create policy ann_select on announcements for select using (
  has_role('university_admin', institution_code)
  or author_id = current_person_id()
  or (course_id is not null and (teaches(course_id)
      or exists (select 1 from enrollments e where e.course_id = announcements.course_id and e.student_id = current_person_id())))
  or (course_id is null and member_institution(institution_code)
      and (audience = 'all'
        or (audience = 'students' and exists (select 1 from students s where s.person_id = current_person_id()
                                               and s.institution_code = announcements.institution_code))
        or (audience = 'teachers' and exists (select 1 from teachers t where t.person_id = current_person_id()
                                               and t.institution_code = announcements.institution_code)))
      and (faculty_code is null
        or exists (select 1 from students s where s.person_id = current_person_id() and s.institution_code = announcements.institution_code
                     and s.faculty_code = announcements.faculty_code
                     and (announcements.department_id is null or s.department_id = announcements.department_id))
        or exists (select 1 from teachers t where t.person_id = current_person_id() and t.institution_code = announcements.institution_code
                     and t.faculty_code = announcements.faculty_code
                     and (announcements.department_id is null or t.department_id = announcements.department_id)))));

create or replace function teacher_post_course_announcement(p_course uuid, p_title text, p_body text) returns uuid
language plpgsql security definer set search_path = public as $$
declare aid uuid; inst char(3);
begin
  if not teacher_can(p_course, 'announcements') then raise exception 'you may not post announcements for this course'; end if;
  if coalesce(length(trim(p_title)), 0) < 3 then raise exception 'a title is required'; end if;
  select institution_code into inst from courses where id = p_course;
  insert into announcements(institution_code, course_id, author_id, title, body, audience)
  values (inst, p_course, current_person_id(), trim(p_title), nullif(trim(p_body), ''), 'students') returning id into aid;
  perform log_audit('announcement.posted', aid::text, jsonb_build_object('title', trim(p_title), 'course', p_course), inst);
  return aid;
end $$;

create or replace function teacher_delete_course_announcement(p_id uuid) returns void
language plpgsql security definer set search_path = public as $$
declare a announcements;
begin
  select * into a from announcements where id = p_id;
  if a.id is null or a.course_id is null then raise exception 'announcement not found'; end if;
  if not (a.author_id = current_person_id() or teacher_can(a.course_id, 'announcements')) then raise exception 'not allowed'; end if;
  delete from announcements where id = p_id;
end $$;

-- ---------- assignments ----------
create table if not exists assignments (
  id          uuid primary key default gen_random_uuid(),
  course_id   uuid not null references courses(id) on delete cascade,
  title       text not null check (length(trim(title)) between 3 and 200),
  description text check (description is null or length(description) <= 5000),
  due_at      timestamptz,
  created_by  uuid references persons(id) default current_person_id(),
  created_at  timestamptz not null default now()
);
create index if not exists assignments_course_idx on assignments(course_id, due_at);
alter table assignments enable row level security;
revoke all on assignments from anon, authenticated;
grant select, insert, update, delete on assignments to authenticated;
grant all on assignments to service_role;
drop policy if exists assignments_select on assignments;
create policy assignments_select on assignments for select using (
  teaches(course_id)
  or exists (select 1 from enrollments e where e.course_id = assignments.course_id and e.student_id = current_person_id())
  or exists (select 1 from courses c where c.id = course_id
             and (has_role('university_admin', c.institution_code) or has_role('registrar', c.institution_code))));
drop policy if exists assignments_ins on assignments;
create policy assignments_ins on assignments for insert with check (teacher_can(course_id, 'assignments'));
drop policy if exists assignments_upd on assignments;
create policy assignments_upd on assignments for update using (teacher_can(course_id, 'assignments'))
  with check (teacher_can(course_id, 'assignments'));
drop policy if exists assignments_del on assignments;
create policy assignments_del on assignments for delete using (teacher_can(course_id, 'assignments'));

-- ---------- academic calendar ----------
create table if not exists calendar_events (
  id               uuid primary key default gen_random_uuid(),
  institution_code char(3) not null references institutions(code) on delete cascade,
  title            text not null check (length(trim(title)) between 3 and 200),
  kind             text not null default 'event' check (kind in ('holiday','exams','registration','event')),
  starts_on        date not null,
  ends_on          date,
  created_by       uuid references persons(id) default current_person_id(),
  check (ends_on is null or ends_on >= starts_on)
);
create index if not exists calendar_events_inst_idx on calendar_events(institution_code, starts_on);
alter table calendar_events enable row level security;
revoke all on calendar_events from anon, authenticated;
grant select, insert, update, delete on calendar_events to authenticated;
grant all on calendar_events to service_role;
drop policy if exists calendar_select on calendar_events;
create policy calendar_select on calendar_events for select using (member_institution(institution_code));
drop policy if exists calendar_ins on calendar_events;
create policy calendar_ins on calendar_events for insert
  with check (has_role('university_admin', institution_code) or has_role('registrar', institution_code));
drop policy if exists calendar_upd on calendar_events;
create policy calendar_upd on calendar_events for update
  using (has_role('university_admin', institution_code) or has_role('registrar', institution_code))
  with check (has_role('university_admin', institution_code) or has_role('registrar', institution_code));
drop policy if exists calendar_del on calendar_events;
create policy calendar_del on calendar_events for delete
  using (has_role('university_admin', institution_code) or has_role('registrar', institution_code));

-- ---------- execution rights ----------
revoke execute on function teacher_post_course_announcement(uuid, text, text), teacher_delete_course_announcement(uuid),
  stamp_grade_publication() from public, anon;
grant execute on function teacher_post_course_announcement(uuid, text, text), teacher_delete_course_announcement(uuid) to authenticated;
grant execute on all functions in schema public to service_role;
