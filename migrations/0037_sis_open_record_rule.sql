-- uhub 0037: refines 0035 rule 3. A second open student record is refused only in the SAME programme (docs/sis/10.2).
-- When no programme is recorded, an issue with reason NEW_PROGRAM (e.g. postgraduate study, decision D5) is by definition a
-- different programme and is allowed; any other student issue with no programme counts as the same one and is refused.

create or replace function sis_one_open_student_record() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.category = 1 and exists (select 1 from person_records r where r.person_id = new.person_id
       and r.institution_code = new.institution_code and r.category = 1 and r.status in ('active', 'suspended')
       and ((new.program_id is not null and r.program_id = new.program_id)
            or (new.program_id is null and r.program_id is null and new.issue_reason <> 'NEW_PROGRAM'))) then
    raise exception 'the student already has an open record in this programme';
  end if;
  return new;
end $$;
