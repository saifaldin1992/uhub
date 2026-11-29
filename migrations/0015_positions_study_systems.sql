-- uhub 0015: moving a person between teaching and administration (same unified number), study systems
-- (annual / semester / credit hours) per institution with faculty overrides, and academic terms.
-- Additive only: compatible with the previous app version.

-- ---------- study systems ----------
--   annual    سنوي: one academic year per result
--   semester  فصلي (كورسات): two semesters a year, each course belongs to a semester
--   credit    مقررات (ساعات معتمدة): the student registers courses each term; GPA out of 4 and earned credits
alter table institutions add column if not exists study_system text not null default 'semester'
  check (study_system in ('annual','semester','credit'));
alter table faculties add column if not exists study_system text
  check (study_system is null or study_system in ('annual','semester','credit'));   -- null = the institution's system

-- academic terms; enrollments.semester holds the term code (kept as text for compatibility)
create table if not exists academic_terms (
  id               uuid primary key default gen_random_uuid(),
  institution_code char(3) not null references institutions(code) on delete cascade,
  code             text not null check (code ~ '^[0-9A-Za-z-]{4,20}$'),
  name             text not null check (length(trim(name)) between 2 and 80),
  kind             text not null check (kind in ('year','semester','summer')),
  starts_on        date,
  ends_on          date,
  is_current       boolean not null default false,
  unique (institution_code, code),
  check (ends_on is null or starts_on is null or ends_on >= starts_on)
);
create unique index if not exists academic_terms_one_current on academic_terms(institution_code) where is_current;

alter table academic_terms enable row level security;
revoke all on academic_terms from anon, authenticated;
grant select, insert, update, delete on academic_terms to authenticated;
grant all on academic_terms to service_role;
drop policy if exists terms_select on academic_terms;
create policy terms_select on academic_terms for select using (member_institution(institution_code));
drop policy if exists terms_write on academic_terms;
create policy terms_write on academic_terms for all
  using (has_role('university_admin', institution_code) or has_role('registrar', institution_code))
  with check (has_role('university_admin', institution_code) or has_role('registrar', institution_code));

create or replace function admin_set_study_system(p_inst char, p_fac char, p_system text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not has_role('university_admin', p_inst) then raise exception 'only the university admin can set the study system'; end if;
  if p_fac is null then
    if p_system not in ('annual','semester','credit') then raise exception 'unknown study system'; end if;
    update institutions set study_system = p_system where code = p_inst;
  else
    if p_system is not null and p_system not in ('annual','semester','credit') then raise exception 'unknown study system'; end if;
    update faculties set study_system = p_system where institution_code = p_inst and code = p_fac;
    if not found then raise exception 'faculty not found'; end if;
  end if;
  perform log_audit('institution.study_system_changed', coalesce(p_fac, p_inst), jsonb_build_object('system', p_system), p_inst);
end $$;

-- only one current term per institution
create or replace function set_current_term(p_term uuid) returns void
language plpgsql security definer set search_path = public as $$
declare t academic_terms;
begin
  select * into t from academic_terms where id = p_term;
  if t.id is null then raise exception 'term not found'; end if;
  if not (has_role('university_admin', t.institution_code) or has_role('registrar', t.institution_code)) then
    raise exception 'not allowed'; end if;
  update academic_terms set is_current = false where institution_code = t.institution_code and is_current;
  update academic_terms set is_current = true where id = p_term;
  perform log_audit('institution.current_term_set', t.code, jsonb_build_object('name', t.name), t.institution_code);
end $$;

-- ---------- moving a person between teaching and administration ----------
-- The unified number never changes (it is immutable). Teaching history (grades, attendance) stays attached to
-- the person; the teaching record itself is kept in the audit log when the person leaves teaching.
create or replace function admin_change_position(p_inst char, p_person uuid, p_to text, p_fac char) returns void
language plpgsql security definer set search_path = public as $$
declare t teachers; n int; who char(16);
begin
  if not has_role('university_admin', p_inst) then raise exception 'only the university admin can change positions'; end if;
  if p_person = current_person_id() then raise exception 'you cannot change your own position'; end if;
  select uid into who from persons where id = p_person;
  if p_to = 'staff' then
    select * into t from teachers where person_id = p_person and institution_code = p_inst;
    if t.person_id is null then raise exception 'this person is not a teacher of the institution'; end if;
    select count(*) into n from courses where teacher_id = p_person;
    if n > 0 then raise exception 'reassign the % course(s) of this teacher first', n; end if;
    update role_assignments set revoked_at = now() where person_id = p_person and revoked_at is null and (
         (role = 'dean' and scope_type = 'faculty' and scope_code like p_inst || ':%')
      or (role = 'head_of_department' and scope_type = 'department'
          and scope_code in (select id::text from departments where institution_code = p_inst))
      or (role = 'teacher' and scope_type = 'university' and scope_code = p_inst));
    delete from teachers where person_id = p_person;
    insert into role_assignments(person_id, role, scope_type, scope_code, granted_by)
      values (p_person, 'registrar', 'university', p_inst, current_person_id())
      on conflict (person_id, role, scope_type, scope_code) do update set revoked_at = null, granted_at = now();
    perform log_audit('staff.position_changed', who, jsonb_build_object('to', 'staff', 'faculty', t.faculty_code,
      'hire_year', t.hire_year, 'permissions', t.permissions, 'department', t.department_id), p_inst);
  elsif p_to = 'teacher' then
    if exists (select 1 from teachers where person_id = p_person) then raise exception 'this person is already a teacher'; end if;
    if not exists (select 1 from role_assignments where person_id = p_person and role = 'registrar' and scope_type = 'university'
                   and scope_code = p_inst and revoked_at is null) then
      raise exception 'this person is not administrative staff of the institution'; end if;
    if not exists (select 1 from faculties where institution_code = p_inst and code = p_fac) then raise exception 'faculty not found'; end if;
    insert into teachers(person_id, institution_code, faculty_code, hire_year, permissions)
      values (p_person, p_inst, p_fac, extract(year from now())::int, '{grades,attendance}');   -- plan limits apply here
    update role_assignments set revoked_at = now() where person_id = p_person and role = 'registrar'
      and scope_type = 'university' and scope_code = p_inst and revoked_at is null;
    insert into role_assignments(person_id, role, scope_type, scope_code, granted_by)
      values (p_person, 'teacher', 'university', p_inst, current_person_id())
      on conflict (person_id, role, scope_type, scope_code) do update set revoked_at = null, granted_at = now();
    perform log_audit('staff.position_changed', who, jsonb_build_object('to', 'teacher', 'faculty', p_fac), p_inst);
  else
    raise exception 'unknown position';
  end if;
end $$;

-- ---------- execution rights ----------
revoke execute on function admin_set_study_system(char, char, text), set_current_term(uuid),
  admin_change_position(char, uuid, text, char) from public, anon;
grant execute on function admin_set_study_system(char, char, text), set_current_term(uuid),
  admin_change_position(char, uuid, text, char) to authenticated;
grant execute on all functions in schema public to service_role;
