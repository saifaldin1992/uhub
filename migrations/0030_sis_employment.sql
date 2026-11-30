-- uhub 0030: phase 6 — employment records (teaching staff 2, administrative staff 3, external lecturers 4) and the academic
-- record tied to the student record. Moving between units, a new position, academic rank or job title, leave and return
-- keep the number; ending the service closes the record. Course registrations and grades remember the student record
-- they belong to, so a readmitted student's earlier results stay with the earlier number.

insert into record_reasons(code, kind, name_ar, name_en) values
  ('ON_LEAVE', 'event', 'إجازة', 'On leave'),
  ('TITLE_CHANGE', 'event', 'تغيير المسمى الوظيفي', 'Job title change')
on conflict (code) do nothing;

-- ---------- a change of unit, job title, academic rank, position or contract (same number) ----------
create or replace function sis_staff_change(p_record uuid, p_unit text default null, p_job_title text default null,
  p_rank text default null, p_position text default null, p_contract text default null, p_note text default null,
  p_decision_number text default null, p_decision_date date default null) returns text
language plpgsql security definer set search_path = public as $$
declare r person_records; cur employment_assignments; unit org_units; d uuid; ev text; pos text; rk text;
begin
  select * into r from person_records where id = p_record for update;
  if r.id is null or r.category not in (2, 3, 4) then raise exception 'employment record not found'; end if;
  if not inst_hr(r.institution_code) then raise exception 'not allowed'; end if;
  if r.status <> 'active' then raise exception 'the record is not active'; end if;
  select * into cur from employment_assignments where record_id = p_record and valid_to is null order by created_at desc limit 1;
  if nullif(trim(p_unit), '') is not null then
    select * into unit from org_units where institution_code = r.institution_code and code = trim(p_unit);
    if unit.id is null then raise exception 'unit not found in this institution'; end if;
  end if;
  pos := case when p_position is null then cur.position else nullif(trim(p_position), '') end;
  rk := case when p_rank is null then cur.academic_rank else nullif(trim(p_rank), '') end;
  ev := case when unit.id is not null and unit.id is distinct from cur.unit_id then 'UNIT_TRANSFER'
             when pos is distinct from cur.position then 'POSITION_CHANGE'
             when rk is distinct from cur.academic_rank then 'RANK_CHANGE'
             else 'TITLE_CHANGE' end;
  d := sis_decision(r.institution_code, 'assignment', p_decision_number, p_decision_date, p_note);
  if cur.id is not null then update employment_assignments set valid_to = current_date where id = cur.id; end if;
  insert into employment_assignments(institution_code, record_id, unit_id, job_title, academic_rank, position, contract_type, decision_id)
  values (r.institution_code, p_record, coalesce(unit.id, cur.unit_id),
          coalesce(nullif(trim(p_job_title), ''), cur.job_title, case r.category when 3 then 'موظف إداري' else 'تدريسي' end),
          rk, pos, coalesce(nullif(trim(p_contract), ''), cur.contract_type, 'permanent'), d);
  insert into record_status_events(institution_code, record_id, from_status, to_status, event, note, decision_id, effective_on)
  values (r.institution_code, p_record, r.status, r.status, ev, nullif(trim(p_note), ''), d, coalesce(p_decision_date, current_date));
  -- today's teaching screens read the legacy teachers row
  if unit.legacy_faculty is not null and r.category in (2, 4) then
    update teachers set faculty_code = unit.legacy_faculty where person_id = r.person_id and institution_code = r.institution_code;
  end if;
  return ev;
end $$;

-- ---------- leave, return, and the end of service ----------
create or replace function sis_staff_event(p_record uuid, p_event text, p_note text default null,
  p_decision_number text default null, p_decision_date date default null) returns text
language plpgsql security definer set search_path = public as $$
declare r person_records; d uuid; next_status text; ending boolean;
begin
  select * into r from person_records where id = p_record for update;
  if r.id is null or r.category not in (2, 3, 4) then raise exception 'employment record not found'; end if;
  if not inst_hr(r.institution_code) then raise exception 'not allowed'; end if;
  if r.status in ('ended','cancelled') then raise exception 'this record is closed; a return needs a new appointment and a new number'; end if;
  ending := p_event in ('RESIGNED','RETIRED','CONTRACT_ENDED','TRANSFERRED_OUT_SERVICE','DECEASED');
  if not ending and p_event not in ('ON_LEAVE','RESUMED') then raise exception 'this event does not apply to an employment record'; end if;
  if p_event = 'ON_LEAVE' and r.status <> 'active' then raise exception 'the record is not active'; end if;
  if p_event = 'RESUMED' and r.status <> 'suspended' then raise exception 'only a record on leave can resume'; end if;
  next_status := case when ending then 'ended' when p_event = 'ON_LEAVE' then 'suspended' else 'active' end;
  d := sis_decision(r.institution_code, case when ending then 'termination' else 'assignment' end, p_decision_number, p_decision_date, p_note);
  update person_records set status = next_status,
    end_reason = case when ending then p_event else end_reason end,
    ended_on = case when ending then coalesce(p_decision_date, current_date) else ended_on end,
    decision_id = case when ending then coalesce(d, decision_id) else decision_id end
  where id = p_record;
  insert into record_status_events(institution_code, record_id, from_status, to_status, event, note, decision_id, effective_on)
  values (r.institution_code, p_record, r.status, next_status, p_event, nullif(trim(p_note), ''), d, coalesce(p_decision_date, current_date));
  if ending then
    update employment_assignments set valid_to = coalesce(p_decision_date, current_date) where record_id = p_record and valid_to is null;
    -- the roles of this kind of work end with the service (a student record of the same person keeps its own access)
    update role_assignments set revoked_at = now() where person_id = r.person_id and scope_type = 'university'
      and scope_code = r.institution_code and revoked_at is null
      and role in (case when r.category = 3 then 'registrar' else 'teacher' end, 'hr', 'auditor', 'dean', 'head_of_department');
    if p_event = 'DECEASED' then update persons set life_status = 'deceased' where id = r.person_id; end if;
    -- nothing left active in the institution: the login closes
    if not exists (select 1 from person_records where person_id = r.person_id and status in ('active','suspended')) then
      update persons set is_active = false where id = r.person_id;
    end if;
  end if;
  return next_status;
end $$;

-- a new record (e.g. a graduate appointed as staff) opens the login again
create or replace function reopen_person_on_issue() returns trigger language plpgsql security definer set search_path = public as $$
begin
  update persons set is_active = true where id = new.person_id and not is_active and life_status = 'active';
  return new;
end $$;
drop trigger if exists person_records_reopen on person_records;
create trigger person_records_reopen after insert on person_records for each row execute function reopen_person_on_issue();

-- ---------- course registrations and grades remember the student record ----------
alter table enrollments add column if not exists record_id uuid references person_records(id);
alter table grades add column if not exists record_id uuid references person_records(id);
create or replace function current_student_record(p_person uuid, p_course uuid) returns uuid language sql stable security definer
  set search_path = public as $$
  select pr.id from person_records pr join courses c on c.id = p_course and c.institution_code = pr.institution_code
  where pr.person_id = p_person and pr.category = 1 and pr.status in ('active','suspended') order by pr.issued_at desc limit 1;
$$;
create or replace function stamp_student_record() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.record_id is null then new.record_id := current_student_record(new.student_id, new.course_id); end if;
  return new;
end $$;
drop trigger if exists enrollments_record on enrollments;
create trigger enrollments_record before insert on enrollments for each row execute function stamp_student_record();
drop trigger if exists grades_record on grades;
create trigger grades_record before insert on grades for each row execute function stamp_student_record();
update enrollments e set record_id = current_student_record(e.student_id, e.course_id) where record_id is null;
update grades g set record_id = coalesce((select e.record_id from enrollments e where e.student_id = g.student_id
  and e.course_id = g.course_id and e.semester = g.semester), current_student_record(g.student_id, g.course_id)) where record_id is null;
create index if not exists enrollments_record_idx on enrollments(record_id);
create index if not exists grades_record_idx on grades(record_id);

-- ---------- execution rights ----------
revoke execute on function reopen_person_on_issue(), stamp_student_record(), current_student_record(uuid, uuid) from public, anon, authenticated;
revoke execute on function sis_staff_change(uuid, text, text, text, text, text, text, text, date),
  sis_staff_event(uuid, text, text, text, date) from public, anon;
grant execute on function sis_staff_change(uuid, text, text, text, text, text, text, text, date),
  sis_staff_event(uuid, text, text, text, date) to authenticated;
grant execute on all functions in schema public to service_role;
