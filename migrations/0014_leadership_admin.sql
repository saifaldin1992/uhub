-- uhub 0014: appointing deans and heads of department, and faculty / department announcements.
-- Requires 0013. Additive only: compatible with the previous app version.

-- members see announcements meant for their institution, faculty or department; authors see their own
drop policy if exists ann_select on announcements;
create policy ann_select on announcements for select using (
  has_role('university_admin', institution_code)
  or author_id = current_person_id()
  or (member_institution(institution_code)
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

create or replace function leader_delete_announcement(p_id uuid) returns void
language plpgsql security definer set search_path = public as $$
declare a announcements;
begin
  select * into a from announcements where id = p_id;
  if a.id is null then raise exception 'announcement not found'; end if;
  if a.faculty_code is null or not can_lead(a.institution_code, a.faculty_code, a.department_id) then
    raise exception 'not allowed for this announcement'; end if;
  delete from announcements where id = p_id;
  perform log_audit('announcement.deleted', p_id::text, jsonb_build_object('title', a.title), a.institution_code);
end $$;

-- the admin appoints (or removes, with p_person null) the dean of a faculty or the head of a department;
-- one holder per post, and the holder must be a teacher of that faculty
create or replace function admin_set_leader(p_inst char, p_role text, p_scope text, p_person uuid) returns void
language plpgsql security definer set search_path = public as $$
declare v_fac char(2); v_code text; v_type text;
begin
  if not has_role('university_admin', p_inst) then raise exception 'only the university admin can appoint leaders'; end if;
  if p_role = 'dean' then
    if not exists (select 1 from faculties f where f.institution_code = p_inst and f.code = p_scope) then raise exception 'faculty not found'; end if;
    v_fac := p_scope; v_code := p_inst || ':' || p_scope; v_type := 'faculty';
  elsif p_role = 'head_of_department' then
    select d.faculty_code into v_fac from departments d where d.id::text = p_scope and d.institution_code = p_inst;
    if v_fac is null then raise exception 'department not found'; end if;
    v_code := p_scope; v_type := 'department';
  else
    raise exception 'unknown leadership role';
  end if;
  if p_person is not null and not exists (select 1 from teachers t where t.person_id = p_person
       and t.institution_code = p_inst and t.faculty_code = v_fac) then
    raise exception 'the leader must be a teacher of this faculty'; end if;
  update role_assignments set revoked_at = now()
    where role = p_role and scope_type = v_type and scope_code = v_code and revoked_at is null
      and person_id is distinct from p_person;
  if p_person is not null then
    insert into role_assignments(person_id, role, scope_type, scope_code, granted_by)
    values (p_person, p_role, v_type, v_code, current_person_id())
    on conflict (person_id, role, scope_type, scope_code)
    do update set revoked_at = null, granted_at = now(), granted_by = current_person_id();
  end if;
  perform log_audit('staff.leader_set', v_code, jsonb_build_object('role', p_role, 'person', p_person), p_inst);
end $$;

-- current deans and heads of the institution
create or replace function admin_leaders(p_inst char)
returns table(role text, faculty_code char(2), department_id uuid, person_id uuid, uid char(16), full_name text)
language plpgsql stable security definer set search_path = public as $$
begin
  if not has_role('university_admin', p_inst) then raise exception 'only the university admin can list leaders'; end if;
  return query
    select ra.role, split_part(ra.scope_code, ':', 2)::char(2), null::uuid, p.id, p.uid, p.full_name
      from role_assignments ra join persons p on p.id = ra.person_id
      where ra.role = 'dean' and ra.scope_type = 'faculty' and ra.scope_code like p_inst || ':%' and ra.revoked_at is null
    union all
    select ra.role, d.faculty_code, d.id, p.id, p.uid, p.full_name
      from role_assignments ra join departments d on ra.scope_code = d.id::text and d.institution_code = p_inst
      join persons p on p.id = ra.person_id
      where ra.role = 'head_of_department' and ra.scope_type = 'department' and ra.revoked_at is null;
end $$;

-- ---------- execution rights ----------
revoke execute on function is_dean_of(char, char), is_head_of(uuid), can_lead(char, char, uuid), my_leadership(),
  leader_courses(char, char, uuid), leader_students(char, char, uuid), leader_teachers(char, char, uuid),
  leader_student_record(uuid), leader_assign_teacher(uuid, uuid),
  leader_post_announcement(char, char, uuid, text, text, text), leader_delete_announcement(uuid),
  admin_set_leader(char, text, text, uuid), admin_leaders(char) from public, anon;
grant execute on function is_dean_of(char, char), is_head_of(uuid), can_lead(char, char, uuid), my_leadership(),
  leader_courses(char, char, uuid), leader_students(char, char, uuid), leader_teachers(char, char, uuid),
  leader_student_record(uuid), leader_assign_teacher(uuid, uuid),
  leader_post_announcement(char, char, uuid, text, text, text), leader_delete_announcement(uuid),
  admin_set_leader(char, text, text, uuid), admin_leaders(char) to authenticated;
grant execute on all functions in schema public to service_role;
