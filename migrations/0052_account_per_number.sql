-- uhub 0052: every number is its own account (decision 11, owner 2026-12-01). A new number for someone who already has one
-- in the institution (readmission, a new programme, a graduate appointed, a student who becomes a teacher…) now creates a NEW
-- person row — a separate account with its own password, two-step verification, contact data and notices — linked to the
-- earlier one by `link_group`. The link is for the institution's own offices only (history, duplicates); the account holder
-- never sees it and it plays no part in signing in or in permissions.
-- Additive: the signature of sis_create_member does not change, so the previous app version keeps working.

alter table persons add column if not exists link_group uuid;
create index if not exists persons_link_group on persons (link_group) where link_group is not null;

create or replace function sis_create_member(p_inst character, p_category smallint, p_full_name text, p_unit text DEFAULT '00',
  p_reason text DEFAULT NULL, p_person uuid DEFAULT NULL, p_previous uuid DEFAULT NULL, p_department uuid DEFAULT NULL,
  p_stage smallint DEFAULT 1, p_section text DEFAULT NULL, p_shift text DEFAULT 'morning', p_degree text DEFAULT 'bachelor',
  p_job_title text DEFAULT NULL, p_rank text DEFAULT NULL, p_birth date DEFAULT NULL, p_gender text DEFAULT NULL, p_mother text DEFAULT NULL)
returns table(person_id uuid, record_id uuid, full_number character, needs_login boolean)
language plpgsql security definer set search_path to 'public' as $function$
#variable_conflict use_column
declare
  pid uuid; earlier persons; grp uuid; unit org_units; dept org_units; rec record; reason text; yr int := extract(year from now())::int;
begin
  if not (case when p_category = 1 then inst_registrar(p_inst) else inst_hr(p_inst) end) then
    raise exception 'not allowed to issue this category of number'; end if;
  reason := coalesce(p_reason, case p_category when 1 then 'NEW_ADMISSION' when 2 then 'APPOINTMENT_TEACHING'
                                               when 3 then 'APPOINTMENT_STAFF' else 'CONTRACT_EXTERNAL' end);
  if not exists (select 1 from record_reasons where code = reason and kind = 'issue' and active) then raise exception 'unknown issue reason'; end if;
  if reason like 'READMISSION%' and p_previous is null then raise exception 'a readmission must name the previous record'; end if;
  select * into unit from org_units where institution_code = p_inst and code = coalesce(nullif(trim(p_unit), ''), '00');
  if unit.id is null then raise exception 'unit not found in this institution'; end if;
  if p_category in (1, 2, 4) and unit.legacy_faculty is null then raise exception 'choose a college, institute or center'; end if;
  if p_department is not null then
    select * into dept from org_units where id = p_department and parent_id = unit.id;
    if dept.id is null then raise exception 'the department is not inside this unit'; end if;
  end if;

  if p_person is null then
    if coalesce(length(trim(p_full_name)), 0) not between 3 and 120 then raise exception 'full name is required (3 to 120 characters)'; end if;
    insert into persons(full_name, institution_code, password_hash, must_change_password, birth_date, gender, mother_name)
    values (trim(p_full_name), p_inst, 'external-auth', true, p_birth, p_gender, nullif(trim(p_mother), ''))
    returning id into pid;
  else
    -- the same person again: a new account, linked to the earlier one for the institution's offices only
    select * into earlier from persons where id = p_person and institution_code = p_inst;
    if earlier.id is null then raise exception 'the person does not belong to this institution'; end if;
    update persons set link_group = coalesce(link_group, id) where id = earlier.id returning link_group into grp;
    insert into persons(full_name, full_name_en, institution_code, password_hash, must_change_password, birth_date, gender,
                        mother_name, link_group)
    values (earlier.full_name, earlier.full_name_en, p_inst, 'external-auth', true, earlier.birth_date, earlier.gender,
            earlier.mother_name, grp)
    returning id into pid;
  end if;

  select * into rec from sis_issue_internal(p_inst, pid, p_category, reason, p_previous);
  update persons set uid = rec.full_number where id = pid and uid is null;

  if p_category = 1 then
    insert into academic_enrollments(institution_code, record_id, unit_id, department_id, degree, shift, stage)
    values (p_inst, rec.record_id, unit.id, dept.id, p_degree, p_shift, p_stage);
    insert into students(person_id, institution_code, faculty_code, department_id, enrollment_year, level, section, shift, degree)
    values (pid, p_inst, unit.legacy_faculty, dept.legacy_department, yr, coalesce(p_stage, 1), nullif(trim(p_section), ''), p_shift, p_degree)
    on conflict on constraint students_pkey do update set faculty_code = excluded.faculty_code, department_id = excluded.department_id,
      level = excluded.level, section = excluded.section, shift = excluded.shift, degree = excluded.degree, status = 'active';
    insert into role_assignments(person_id, role, scope_type, scope_code, granted_by)
    values (pid, 'student', 'university', p_inst, current_person_id())
    on conflict (person_id, role, scope_type, scope_code) do update set revoked_at = null;
  else
    insert into employment_assignments(institution_code, record_id, unit_id, job_title, academic_rank, contract_type)
    values (p_inst, rec.record_id, unit.id,
            coalesce(nullif(trim(p_job_title), ''), case p_category when 3 then 'موظف إداري' else 'تدريسي' end), p_rank,
            case p_category when 4 then 'external' else 'permanent' end);
    if p_category in (2, 4) then
      insert into teachers(person_id, institution_code, faculty_code, hire_year, permissions)
      values (pid, p_inst, unit.legacy_faculty, yr, array['grades','attendance'])
      on conflict on constraint teachers_pkey do update set faculty_code = excluded.faculty_code;
    end if;
    insert into role_assignments(person_id, role, scope_type, scope_code, granted_by)
    values (pid, case p_category when 3 then 'registrar' else 'teacher' end, 'university', p_inst, current_person_id())
    on conflict (person_id, role, scope_type, scope_code) do update set revoked_at = null;
  end if;
  perform log_audit('person.created', rec.full_number, jsonb_build_object('category', p_category, 'reason', reason,
    'linked', p_person is not null), p_inst);
  return query select pid, rec.record_id, rec.full_number, true;
end $function$;

-- one open student record per programme: now checked across the linked accounts of the same person
create or replace function sis_one_open_student_record() returns trigger language plpgsql security definer set search_path = public as $$
declare grp uuid := (select coalesce(link_group, id) from persons where id = new.person_id);
begin
  if new.category = 1 and exists (select 1 from person_records r join persons p on p.id = r.person_id
       where coalesce(p.link_group, p.id) = grp
       and r.institution_code = new.institution_code and r.category = 1 and r.status in ('active', 'suspended')
       and ((new.program_id is not null and r.program_id = new.program_id)
            or (new.program_id is null and r.program_id is null and new.issue_reason <> 'NEW_PROGRAM'))) then
    raise exception 'the student already has an open record in this programme';
  end if;
  return new;
end $$;

/** The other numbers of the same person in this institution — for the offices that may see that person (not the holder). */
create or replace function person_links(p_person uuid) returns table (person_id uuid, full_number text, category smallint,
  status text, issued_at timestamptz)
language sql stable security definer set search_path = public as $$
  select r.person_id, trim(r.full_number), r.category, r.status, r.issued_at
  from persons me join persons o on o.link_group = me.link_group and o.id <> me.id and o.institution_code = me.institution_code
  join person_records r on r.person_id = o.id and r.institution_code = me.institution_code
  where me.id = p_person and me.link_group is not null and can_see_person(o.id) and o.id <> current_person_id()
  order by r.issued_at;
$$;

revoke execute on function person_links(uuid) from public, anon;
grant execute on function person_links(uuid) to authenticated;
revoke execute on function sis_one_open_student_record() from public, anon, authenticated;
grant execute on all functions in schema public to service_role;
