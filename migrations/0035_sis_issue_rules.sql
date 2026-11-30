-- uhub 0035: phase 8 — what the database checks (app/tests/sis-checks.sql) found.
-- 1) T10: the 70 % and 90 % warnings were raised only by issue_record_number; accounts are created through
--    sis_issue_internal, which did not raise them. The warnings now come from a trigger on every new record, whatever path
--    issued it (each warning still fires once per year and category).
-- 2) A clear message when a sequence is full (instead of the counter's check constraint).
-- 3) docs/sis/10.2: a person cannot hold two open student records in the same programme of the same institution.
-- 4) Decision D11: a new institution cannot be placed in a reserved (inactive) governorate such as Halabja (19).

create or replace function sis_capacity_warn() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.seq >= 70000 then
    update record_counters set warned_70 = now() where institution_code = new.institution_code and issue_year = new.issue_year
      and category = new.category and warned_70 is null;
    if found then insert into audit_events(institution_code, action, table_name, reason) values (new.institution_code,
      'numbering.capacity_70', 'record_counters', format('year %s category %s', new.issue_year, new.category)); end if;
  end if;
  if new.seq >= 90000 then
    update record_counters set warned_90 = now() where institution_code = new.institution_code and issue_year = new.issue_year
      and category = new.category and warned_90 is null;
    if found then insert into audit_events(institution_code, action, table_name, reason) values (new.institution_code,
      'numbering.capacity_90', 'record_counters', format('year %s category %s', new.issue_year, new.category)); end if;
  end if;
  return new;
end $$;
drop trigger if exists person_records_capacity on person_records;
create trigger person_records_capacity after insert on person_records for each row execute function sis_capacity_warn();

create or replace function sis_one_open_student_record() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.category = 1 and exists (select 1 from person_records r where r.person_id = new.person_id
       and r.institution_code = new.institution_code and r.category = 1 and r.status in ('active', 'suspended')
       and r.program_id is not distinct from new.program_id) then
    raise exception 'the student already has an open record in this programme';
  end if;
  return new;
end $$;
drop trigger if exists person_records_one_open_student on person_records;
create trigger person_records_one_open_student before insert on person_records for each row
  execute function sis_one_open_student_record();

create or replace function sis_issue_internal(p_inst character, p_person uuid, p_category smallint, p_reason text,
  p_previous uuid default null, p_decision uuid default null, p_admission uuid default null, p_program uuid default null)
returns table (record_id uuid, full_number character)
language plpgsql security definer set search_path = public as $$
declare inst institutions; yr smallint := extract(year from now())::smallint; s int; body text; rid uuid; v_full char(18);
begin
  select * into inst from institutions where code = p_inst;
  if inst.number is null then raise exception 'activate the institution number first'; end if;
  if exists (select 1 from record_counters c where c.institution_code = p_inst and c.issue_year = yr and c.category = p_category
             and c.last_seq >= 99999) then raise exception 'no numbers left for this year and category'; end if;
  insert into record_counters(institution_code, issue_year, category, last_seq) values (p_inst, yr, p_category, 1)
  on conflict (institution_code, issue_year, category) do update set last_seq = record_counters.last_seq + 1
  returning last_seq into s;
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

create or replace function create_institution(p_code character, p_name text, p_gov character, p_type text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not is_platform_owner() then raise exception 'only the platform owner can create institutions'; end if;
  if p_code !~ '^[0-9]{3}$' then raise exception 'institution code must be 3 digits'; end if;
  if not exists (select 1 from governorates where code = p_gov and active) then
    raise exception 'governorate code must be an active governorate (01 to 18)'; end if;
  if p_type not in ('university','technical_university','college','institute') then raise exception 'unknown institution type'; end if;
  if coalesce(length(trim(p_name)), 0) < 3 then raise exception 'institution name is required'; end if;
  if exists (select 1 from institutions where code = p_code) then raise exception 'institution code already exists'; end if;
  insert into institutions(code, name, gov, type) values (p_code, trim(p_name), p_gov, p_type);
  update institutions set number = next_institution_number(institution_type_digit(p_type, 'public'), p_gov), activated_at = now()
    where code = p_code;
  perform log_audit('institution.created', p_code, jsonb_build_object('name', trim(p_name), 'gov', p_gov, 'type', p_type), p_code);
end $$;

revoke execute on function sis_capacity_warn(), sis_one_open_student_record() from public, anon, authenticated;
grant execute on all functions in schema public to service_role;
