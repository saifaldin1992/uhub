-- uhub 0024: phase 4 bridge — new members get 18-digit record numbers while today's screens keep working.
-- * persons.uid widens to hold the first 18-digit number (older 16-digit numbers stay valid); set once, never changed.
-- * sis_create_member: one call creates (or reuses) the person, issues the record number, writes the academic or
--   employment affiliation, and keeps the legacy students / teachers / roles rows the current screens read.
-- * faculties and departments are mirrored into org_units automatically.
-- * existing staging people receive record numbers by the standard (decision D13).

-- ---------- persons.uid: 16-digit (Luhn, older) or 18-digit (Damm, standard); set once ----------
drop trigger if exists persons_uid_immutable on persons;   -- recreated below; a column type cannot change under it
alter table persons alter column uid drop not null;
alter table persons alter column uid type varchar(18) using trim(uid);
create or replace function is_valid_uid(u text) returns boolean language sql immutable set search_path = public as $$
  select (u ~ '^[0-9]{16}$' and luhn_check(substr(u, 1, 15)) = substr(u, 16, 1)::int)
      or (u ~ '^[0-9]{18}$' and damm_valid(u));
$$;
create or replace function forbid_uid_change() returns trigger language plpgsql set search_path = public as $$
begin
  if old.uid is not null and new.uid is distinct from old.uid then
    raise exception 'the unified number of a person cannot be changed';
  end if;
  return new;
end $$;
create trigger persons_uid_immutable before update of uid on persons for each row execute function forbid_uid_change();

-- functions that kept a number in a 16-character variable
do $$
declare f record;
begin
  for f in select p.oid from pg_proc p join pg_namespace n on n.oid = p.pronamespace
           where n.nspname = 'public' and p.proname in ('admin_set_staff_role','admin_change_position','owner_revoke_admin') loop
    execute replace(replace(pg_get_functiondef(f.oid), 'char(16)', 'text'), 'character(16)', 'text');
  end loop;
end $$;
-- the admin may also grant the new roles
do $$
declare d text;
begin
  select pg_get_functiondef('admin_set_staff_role'::regproc) into d;
  execute replace(d, 'p_role not in (''registrar'')', 'p_role not in (''registrar'',''hr'',''auditor'')');
end $$;

-- ---------- issuing without the caller check (used by sis_create_member and the data migration only) ----------
create or replace function sis_issue_internal(p_inst char(3), p_person uuid, p_category smallint, p_reason text,
  p_previous uuid default null, p_decision uuid default null, p_admission uuid default null, p_program uuid default null)
returns table (record_id uuid, full_number char(18))
language plpgsql security definer set search_path = public as $$
declare inst institutions; yr smallint := extract(year from now())::smallint; s int; body text; rid uuid; v_full char(18);
begin
  select * into inst from institutions where code = p_inst;
  if inst.number is null then raise exception 'activate the institution number first'; end if;
  insert into record_counters(institution_code, issue_year, category, last_seq) values (p_inst, yr, p_category, 1)
  on conflict (institution_code, issue_year, category) do update set last_seq = record_counters.last_seq + 1
  returning last_seq into s;
  if s > 99999 then raise exception 'no numbers left for this year and category'; end if;
  body := trim(inst.number) || yr::text || p_category::text || lpad(s::text, 5, '0');
  v_full := (body || damm_check(body)::text)::char(18);
  insert into person_records(person_id, institution_code, issue_year, category, seq, record_number, full_number, issue_reason,
                             previous_record_id, admission_id, program_id, decision_id, issued_by)
  values (p_person, p_inst, yr, p_category, s, substr(v_full, 8, 11), v_full, p_reason, p_previous, p_admission, p_program,
          p_decision, current_person_id())
  returning id into rid;
  insert into record_status_events(institution_code, record_id, from_status, to_status, event, decision_id)
  values (p_inst, rid, null, 'active', 'ISSUED', p_decision);
  return query select rid, v_full;
end $$;

-- the unit (org_units) of a legacy faculty code, and the legacy faculty of a unit
create or replace function unit_of_faculty(p_inst char(3), p_fac char(2)) returns uuid language sql stable security definer
  set search_path = public as $$ select id from org_units where institution_code = p_inst and code = trim(p_fac) $$;

-- ---------- create a member by the standard ----------
create or replace function sis_create_member(p_inst char(3), p_category smallint, p_full_name text, p_unit text default '00',
  p_reason text default null, p_person uuid default null, p_previous uuid default null, p_department uuid default null,
  p_stage smallint default 1, p_section text default null, p_shift text default 'morning', p_degree text default 'bachelor',
  p_job_title text default null, p_rank text default null, p_birth date default null, p_gender text default null,
  p_mother text default null)
returns table (person_id uuid, record_id uuid, full_number char(18), needs_login boolean)
language plpgsql security definer set search_path = public as $$
declare
  pid uuid := p_person; unit org_units; dept org_units; rec record; reason text; yr int := extract(year from now())::int;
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

  if pid is null then
    if coalesce(length(trim(p_full_name)), 0) not between 3 and 120 then raise exception 'full name is required (3 to 120 characters)'; end if;
    insert into persons(full_name, institution_code, password_hash, must_change_password, birth_date, gender, mother_name)
    values (trim(p_full_name), p_inst, 'external-auth', true, p_birth, p_gender, nullif(trim(p_mother), ''))
    returning id into pid;
  elsif not exists (select 1 from persons where id = pid and institution_code = p_inst) then
    raise exception 'the person does not belong to this institution';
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
  perform log_audit('person.created', rec.full_number, jsonb_build_object('category', p_category, 'reason', reason), p_inst);
  return query select pid, rec.record_id, rec.full_number, (select auth_user_id is null from persons where id = pid);
end $$;

-- ---------- faculties and departments mirrored into org_units ----------
create or replace function mirror_faculty() returns trigger language plpgsql security definer set search_path = public as $$
begin
  insert into org_units(institution_code, kind, code, name_ar) values (new.institution_code, 'presidency', '00', 'رئاسة المؤسسة')
  on conflict do nothing;
  insert into org_units(institution_code, parent_id, kind, code, name_ar, legacy_faculty)
  values (new.institution_code, unit_of_faculty(new.institution_code, '00'), new.kind, new.code, new.name, new.code)
  on conflict (institution_code, code) do update set name_ar = excluded.name_ar, kind = excluded.kind;
  return new;
end $$;
drop trigger if exists faculties_mirror on faculties;
create trigger faculties_mirror after insert or update on faculties for each row execute function mirror_faculty();

create or replace function mirror_department() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'UPDATE' and exists (select 1 from org_units where legacy_department = new.id) then
    update org_units set name_ar = new.name where legacy_department = new.id;
  else
    insert into org_units(institution_code, parent_id, kind, code, name_ar, legacy_department)
    values (new.institution_code, unit_of_faculty(new.institution_code, new.faculty_code), 'department',
            new.faculty_code || '-' || substr(replace(new.id::text, '-', ''), 1, 6), new.name, new.id)
    on conflict do nothing;
  end if;
  return new;
end $$;
drop trigger if exists departments_mirror on departments;
create trigger departments_mirror after insert or update on departments for each row execute function mirror_department();
-- units of institutions created after 0021 (presidency) and faculties added since
insert into org_units(institution_code, kind, code, name_ar) select code, 'presidency', '00', 'رئاسة المؤسسة' from institutions
on conflict do nothing;
insert into org_units(institution_code, parent_id, kind, code, name_ar, legacy_faculty)
  select f.institution_code, unit_of_faculty(f.institution_code, '00'), f.kind, f.code, f.name, f.code from faculties f
on conflict do nothing;

/** Owner: how many numbers each institution issued this year, without any personal data. */
create or replace function owner_numbering_overview() returns table (institution_code char(3), name text, number char(7),
  issue_year smallint, category smallint, last_seq int, used numeric)
language sql stable security definer set search_path = public as $$
  select i.code, i.name, i.number, c.issue_year, c.category, c.last_seq, round(c.last_seq / 99999.0, 4)
  from record_counters c join institutions i on i.code = c.institution_code
  where is_platform_owner() order by c.last_seq desc;
$$;

-- ---------- D13: existing staging people get record numbers by the standard ----------
do $$
declare r record; rec record;
begin
  for r in
    select p.id, p.institution_code as inst,
      case when s.person_id is not null then 1 when t.person_id is not null then 2 else 3 end as cat,
      coalesce(s.faculty_code, t.faculty_code, '00') as fac, s.department_id, s.level, s.shift, s.degree
    from persons p
    join institutions i on i.code = p.institution_code and i.number is not null
    left join students s on s.person_id = p.id
    left join teachers t on t.person_id = p.id
    where not exists (select 1 from person_records pr where pr.person_id = p.id)
      and (s.person_id is not null or t.person_id is not null
           or exists (select 1 from role_assignments ra where ra.person_id = p.id and ra.scope_type = 'university'
                        and ra.role in ('registrar','university_admin') and ra.revoked_at is null))
    order by p.created_at
  loop
    select * into rec from sis_issue_internal(r.inst, r.id, r.cat::smallint,
      case r.cat when 1 then 'NEW_ADMISSION' when 2 then 'APPOINTMENT_TEACHING' else 'APPOINTMENT_STAFF' end);
    if r.cat = 1 then
      insert into academic_enrollments(institution_code, record_id, unit_id, department_id, degree, shift, stage)
      values (r.inst, rec.record_id, coalesce(unit_of_faculty(r.inst, r.fac), unit_of_faculty(r.inst, '00')),
              (select id from org_units where legacy_department = r.department_id), coalesce(r.degree, 'bachelor'),
              coalesce(r.shift, 'morning'), least(greatest(coalesce(r.level, 1), 1), 7));
    else
      insert into employment_assignments(institution_code, record_id, unit_id, job_title)
      values (r.inst, rec.record_id, coalesce(unit_of_faculty(r.inst, r.fac), unit_of_faculty(r.inst, '00')),
              case r.cat when 2 then 'تدريسي' else 'موظف إداري' end);
    end if;
  end loop;
end $$;

-- ---------- execution rights ----------
revoke execute on function sis_issue_internal(char, uuid, smallint, text, uuid, uuid, uuid, uuid), mirror_faculty(), mirror_department()
  from public, anon, authenticated;
revoke execute on function sis_create_member(char, smallint, text, text, text, uuid, uuid, uuid, smallint, text, text, text, text,
  text, date, text, text), owner_numbering_overview(), unit_of_faculty(char, char) from public, anon;
grant execute on function sis_create_member(char, smallint, text, text, text, uuid, uuid, uuid, smallint, text, text, text, text,
  text, date, text, text), owner_numbering_overview(), unit_of_faculty(char, char) to authenticated;
grant execute on all functions in schema public to service_role;
