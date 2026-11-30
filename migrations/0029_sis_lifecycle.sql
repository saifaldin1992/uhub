-- uhub 0029: phase 5 — admission and the life of a student record (docs/sis/06). Results (pass / fail / repeat stage),
-- postponement, interruption, resumption, internal transfer, and ending (graduation, withdrawal, dismissal,
-- deregistration, transfer out). The number never changes for these; a return after an ending is always a NEW number
-- (decision D14). Every step is a status event with its decision, and the academic affiliation keeps its history.

-- ---------- an ended record never becomes active again (D14) ----------
create or replace function guard_person_records() returns trigger language plpgsql set search_path = public as $$
begin
  if tg_op = 'DELETE' then raise exception 'records are never deleted'; end if;
  if (new.person_id, new.institution_code, new.issue_year, new.category, new.seq, new.record_number, new.full_number,
      new.issue_reason, new.issued_by, new.issued_at)
     is distinct from (old.person_id, old.institution_code, old.issue_year, old.category, old.seq, old.record_number,
      old.full_number, old.issue_reason, old.issued_by, old.issued_at) then
    raise exception 'the identity of a record number never changes';
  end if;
  if old.status = 'cancelled' then raise exception 'a cancelled number stays cancelled'; end if;
  if old.status = 'ended' and new.status <> 'ended' then raise exception 'an ended record never becomes active again'; end if;
  return new;
end $$;

-- a readmission needs an ended previous record of the same person (D14)
create or replace function check_readmission() returns trigger language plpgsql set search_path = public as $$
begin
  if new.issue_reason like 'READMISSION%' and not exists (select 1 from person_records p where p.id = new.previous_record_id
       and p.person_id = new.person_id and p.status = 'ended') then
    raise exception 'a readmission must follow an ended record of the same person';
  end if;
  return new;
end $$;
drop trigger if exists person_records_readmission on person_records;
create trigger person_records_readmission before insert on person_records for each row execute function check_readmission();

-- ---------- a decision (administrative order) when a number or date is given ----------
create or replace function sis_decision(p_inst char(3), p_kind text, p_number text, p_date date, p_summary text) returns uuid
language plpgsql security definer set search_path = public as $$
declare d uuid;
begin
  if coalesce(trim(p_number), '') = '' and p_date is null then return null; end if;
  insert into decisions(institution_code, kind, number, decided_on, summary)
  values (p_inst, p_kind, nullif(trim(p_number), ''), coalesce(p_date, current_date), nullif(trim(p_summary), ''))
  returning id into d;
  return d;
end $$;

-- the current academic affiliation of a record is closed and, optionally, a new one opens (history is kept)
create or replace function sis_reenroll(p_record uuid, p_unit uuid, p_department uuid, p_stage smallint, p_shift text,
  p_decision uuid, p_open boolean default true) returns void
language plpgsql security definer set search_path = public as $$
declare cur academic_enrollments; r person_records;
begin
  select * into r from person_records where id = p_record;
  select * into cur from academic_enrollments where record_id = p_record and valid_to is null;
  if cur.id is not null then update academic_enrollments set valid_to = current_date where id = cur.id; end if;
  if not p_open then return; end if;
  insert into academic_enrollments(institution_code, record_id, unit_id, department_id, program_id, degree, shift, stage, decision_id)
  values (r.institution_code, p_record, coalesce(p_unit, cur.unit_id), case when p_unit is null then cur.department_id else p_department end,
          cur.program_id, coalesce(cur.degree, 'bachelor'), coalesce(p_shift, cur.shift, 'morning'), coalesce(p_stage, cur.stage, 1), p_decision);
end $$;

-- ---------- one step in the life of a student record ----------
-- events: PASSED (next stage), FAILED and REPEAT_STAGE (same stage, new year), POSTPONED and INTERRUPTED (suspended),
-- RESUMED (active again), and the endings GRADUATED, WITHDRAWN, DISMISSED_ACADEMIC, DISMISSED_DISCIPLINARY, DEREGISTERED,
-- TRANSFERRED_OUT.
create or replace function sis_student_event(p_record uuid, p_event text, p_note text default null,
  p_decision_number text default null, p_decision_date date default null) returns text
language plpgsql security definer set search_path = public as $$
declare
  r person_records; cur academic_enrollments; k text; d uuid; next_status text; legacy text;
begin
  select * into r from person_records where id = p_record for update;
  if r.id is null or r.category <> 1 then raise exception 'student record not found'; end if;
  if not inst_registrar(r.institution_code) then raise exception 'not allowed'; end if;
  if r.status in ('ended','cancelled') then raise exception 'this record is closed; a return needs a new admission and a new number'; end if;
  select kind into k from record_reasons where code = p_event and active;
  if k is null or k not in ('event','end') or p_event in ('ISSUED','CANCELLED','UNIT_TRANSFER','POSITION_CHANGE','RANK_CHANGE',
     'INTERNAL_TRANSFER','SHIFT_CHANGE') or p_event in ('RESIGNED','RETIRED','CONTRACT_ENDED','TRANSFERRED_OUT_SERVICE') then
    raise exception 'this event does not apply to a student record'; end if;
  if p_event = 'RESUMED' and r.status <> 'suspended' then raise exception 'only a postponed or interrupted record can resume'; end if;
  if p_event in ('PASSED','FAILED','REPEAT_STAGE','POSTPONED','INTERRUPTED') and r.status <> 'active' then
    raise exception 'the record is not active'; end if;
  select * into cur from academic_enrollments where record_id = p_record and valid_to is null;
  d := sis_decision(r.institution_code, case when k = 'end' then case p_event when 'GRADUATED' then 'graduation'
         when 'WITHDRAWN' then 'withdrawal' when 'TRANSFERRED_OUT' then 'transfer' else 'dismissal' end else 'other' end,
       p_decision_number, p_decision_date, p_note);

  next_status := case when k = 'end' then 'ended' when p_event in ('POSTPONED','INTERRUPTED') then 'suspended'
                      when p_event = 'RESUMED' then 'active' else r.status end;
  if p_event = 'PASSED' then
    if coalesce(cur.stage, 1) >= 7 then raise exception 'the last stage was reached; record a graduation instead'; end if;
    perform sis_reenroll(p_record, null, null, (coalesce(cur.stage, 1) + 1)::smallint, null, d);
  elsif p_event in ('FAILED','REPEAT_STAGE') then
    perform sis_reenroll(p_record, null, null, coalesce(cur.stage, 1)::smallint, null, d);
  elsif k = 'end' then
    perform sis_reenroll(p_record, null, null, null, null, d, false);
  end if;
  if next_status <> r.status then
    update person_records set status = next_status,
      end_reason = case when k = 'end' then p_event else end_reason end,
      ended_on = case when k = 'end' then coalesce(p_decision_date, current_date) else ended_on end,
      decision_id = case when k = 'end' then coalesce(d, decision_id) else decision_id end
    where id = p_record;
  end if;
  insert into record_status_events(institution_code, record_id, from_status, to_status, event, note, decision_id, effective_on)
  values (r.institution_code, p_record, r.status, next_status, p_event, nullif(trim(p_note), ''), d, coalesce(p_decision_date, current_date));

  -- the screens of today read the legacy students row
  legacy := case when k = 'end' then case p_event when 'GRADUATED' then 'graduated' else 'withdrawn' end
                  when next_status = 'suspended' then 'suspended' else 'active' end;
  update students s set status = legacy,
    level = coalesce((select stage from academic_enrollments e where e.record_id = p_record and e.valid_to is null), s.level)
  where s.person_id = r.person_id and s.institution_code = r.institution_code;
  return next_status;
end $$;

-- ---------- internal transfer: another college, institute or department, or another study shift; same number ----------
create or replace function sis_internal_transfer(p_record uuid, p_unit text, p_department uuid default null, p_shift text default null,
  p_note text default null, p_decision_number text default null, p_decision_date date default null) returns void
language plpgsql security definer set search_path = public as $$
declare r person_records; unit org_units; dept org_units; cur academic_enrollments; d uuid; ev text;
begin
  select * into r from person_records where id = p_record for update;
  if r.id is null or r.category <> 1 then raise exception 'student record not found'; end if;
  if not inst_registrar(r.institution_code) then raise exception 'not allowed'; end if;
  if r.status <> 'active' then raise exception 'the record is not active'; end if;
  select * into unit from org_units where institution_code = r.institution_code and code = trim(p_unit);
  if unit.id is null or unit.legacy_faculty is null then raise exception 'choose a college, institute or center'; end if;
  if p_department is not null then
    select * into dept from org_units where id = p_department and parent_id = unit.id;
    if dept.id is null then raise exception 'the department is not inside this unit'; end if;
  end if;
  if p_shift is not null and p_shift not in ('morning','evening') then raise exception 'invalid shift'; end if;
  select * into cur from academic_enrollments where record_id = p_record and valid_to is null;
  ev := case when cur.unit_id = unit.id and cur.department_id is not distinct from dept.id then 'SHIFT_CHANGE' else 'INTERNAL_TRANSFER' end;
  d := sis_decision(r.institution_code, 'transfer', p_decision_number, p_decision_date, p_note);
  perform sis_reenroll(p_record, unit.id, dept.id, cur.stage, p_shift, d);
  insert into record_status_events(institution_code, record_id, from_status, to_status, event, note, decision_id, effective_on)
  values (r.institution_code, p_record, r.status, r.status, ev, nullif(trim(p_note), ''), d, coalesce(p_decision_date, current_date));
  update students set faculty_code = unit.legacy_faculty, department_id = dept.legacy_department,
    shift = coalesce(p_shift, shift) where person_id = r.person_id and institution_code = r.institution_code;
end $$;

-- ---------- the admission decision behind a student record ----------
create or replace function sis_record_admission(p_record uuid, p_channel text, p_academic_year text default null,
  p_decision_number text default null, p_decision_date date default null) returns uuid
language plpgsql security definer set search_path = public as $$
declare r person_records; d uuid; a uuid;
begin
  select * into r from person_records where id = p_record;
  if r.id is null or r.category <> 1 then raise exception 'student record not found'; end if;
  if not inst_registrar(r.institution_code) then raise exception 'not allowed'; end if;
  d := sis_decision(r.institution_code, case when r.issue_reason like 'READMISSION%' then 'readmission' else 'admission' end,
                    p_decision_number, p_decision_date, null);
  insert into admissions(institution_code, person_id, channel, academic_year, status, decision_id, record_id)
  values (r.institution_code, r.person_id, p_channel, nullif(trim(p_academic_year), ''), 'enrolled', d, p_record) returning id into a;
  update person_records set admission_id = a, decision_id = coalesce(decision_id, d) where id = p_record;
  return a;
end $$;

-- ---------- execution rights ----------
revoke execute on function sis_decision(char, text, text, date, text), sis_reenroll(uuid, uuid, uuid, smallint, text, uuid, boolean),
  check_readmission() from public, anon, authenticated;
revoke execute on function sis_student_event(uuid, text, text, text, date), sis_internal_transfer(uuid, text, uuid, text, text, text, date),
  sis_record_admission(uuid, text, text, text, date) from public, anon;
grant execute on function sis_student_event(uuid, text, text, text, date), sis_internal_transfer(uuid, text, uuid, text, text, text, date),
  sis_record_admission(uuid, text, text, text, date) to authenticated;
grant execute on all functions in schema public to service_role;
