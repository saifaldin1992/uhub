-- uhub 0067: fixes the check of 0066. It read new.institution_code, which an enrolment row does not have, so every section
-- written for an enrolment failed. The institution is now read through the row as JSON (students) or the course (enrolments).
create or replace function check_section_name() returns trigger language plpgsql security definer set search_path = public as $$
declare inst char(3); allowed text[];
begin
  if new.section is null or (tg_op = 'UPDATE' and new.section is not distinct from old.section) then return new; end if;
  if tg_table_name = 'students' then inst := to_jsonb(new)->>'institution_code';
  else inst := (select c.institution_code from courses c where c.id = (to_jsonb(new)->>'course_id')::uuid);
  end if;
  select names into allowed from section_settings where institution_code = inst;
  if coalesce(array_length(allowed, 1), 0) > 0 and not (new.section = any (allowed)) then
    raise exception 'the section is not in the institution''s list of sections';
  end if;
  return new;
end $$;
revoke execute on function check_section_name() from public, anon, authenticated;
