-- uhub 0022: rules of the information system core — atomic number issuing, cancelling without reuse, capacity
-- warnings, immutable history, the audit trail and row level security for every new table.

-- ---------- issuing a record number (docs/sis/05, 07) ----------
create or replace function issue_record_number(p_inst char(3), p_person uuid, p_category smallint, p_reason text,
  p_previous uuid default null, p_decision uuid default null, p_admission uuid default null, p_program uuid default null)
returns table (record_id uuid, full_number char(18))
language plpgsql security definer set search_path = public as $$
declare
  inst institutions; yr smallint := extract(year from now())::smallint; s int; body text; rid uuid; v_full char(18);
begin
  select * into inst from institutions where code = p_inst;
  if inst.code is null or inst.number is null then raise exception 'activate the institution number first'; end if;
  if inst.status = 'suspended' then raise exception 'the institution is suspended'; end if;
  if not exists (select 1 from record_categories where code = p_category and allowed) then raise exception 'unknown record category'; end if;
  if not (case when p_category = 1 then inst_registrar(p_inst) else inst_hr(p_inst) end) then
    raise exception 'not allowed to issue this category of number'; end if;
  if not exists (select 1 from record_reasons where code = p_reason and kind = 'issue' and active) then raise exception 'unknown issue reason'; end if;
  if not exists (select 1 from persons where id = p_person and institution_code = p_inst) then
    raise exception 'the person does not belong to this institution'; end if;
  if p_previous is not null and not exists (select 1 from person_records where id = p_previous and person_id = p_person) then
    raise exception 'the previous record belongs to another person'; end if;
  if p_reason like 'READMISSION%' and p_previous is null then raise exception 'a readmission must name the previous record'; end if;

  -- atomic: the counter row is locked by the upsert until the transaction ends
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

  -- capacity warnings at 70 % and 90 %
  if s >= 70000 then
    update record_counters set warned_70 = now() where institution_code = p_inst and issue_year = yr and category = p_category
      and warned_70 is null;
    if found then insert into audit_events(institution_code, action, table_name, reason)
      values (p_inst, 'numbering.capacity_70', 'record_counters', format('year %s category %s', yr, p_category)); end if;
  end if;
  if s >= 90000 then
    update record_counters set warned_90 = now() where institution_code = p_inst and issue_year = yr and category = p_category
      and warned_90 is null;
    if found then insert into audit_events(institution_code, action, table_name, reason)
      values (p_inst, 'numbering.capacity_90', 'record_counters', format('year %s category %s', yr, p_category)); end if;
  end if;
  return query select rid, v_full;
end $$;

-- ---------- cancelling: the number is never reused (decision D12: institution admin only) ----------
create or replace function cancel_record_number(p_record uuid, p_reason text, p_decision uuid default null) returns void
language plpgsql security definer set search_path = public as $$
declare r person_records;
begin
  select * into r from person_records where id = p_record for update;
  if r.id is null or not inst_admin(r.institution_code) then raise exception 'not allowed'; end if;
  if r.status = 'cancelled' then raise exception 'already cancelled'; end if;
  if r.status = 'ended' then raise exception 'an ended record cannot be cancelled'; end if;
  if not exists (select 1 from record_reasons where code = p_reason and kind = 'cancel' and active) then
    raise exception 'unknown cancel reason'; end if;
  update person_records set status = 'cancelled', cancel_reason = p_reason, cancelled_by = current_person_id(), cancelled_at = now()
    where id = p_record;
  insert into record_status_events(institution_code, record_id, from_status, to_status, event, decision_id)
  values (r.institution_code, p_record, r.status, 'cancelled', 'CANCELLED', p_decision);
end $$;

/** Used share of every (year, category) sequence of an institution. */
create or replace function numbering_capacity(p_inst char(3)) returns table (issue_year smallint, category smallint, last_seq int,
  used numeric, warned_70 timestamptz, warned_90 timestamptz)
language sql stable security definer set search_path = public as $$
  select c.issue_year, c.category, c.last_seq, round(c.last_seq / 99999.0, 4), c.warned_70, c.warned_90
  from record_counters c where c.institution_code = p_inst and inst_reader(p_inst) order by 1 desc, 2;
$$;

-- ---------- immutability ----------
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
  return new;
end $$;
drop trigger if exists person_records_guard on person_records;
create trigger person_records_guard before update or delete on person_records for each row execute function guard_person_records();

create or replace function forbid_delete() returns trigger language plpgsql as $$
begin raise exception '% rows are never deleted', tg_table_name; end $$;
do $$
declare t text;
begin
  foreach t in array array['record_status_events','decisions','audit_events','admissions','academic_enrollments',
                           'employment_assignments','org_units','record_counters'] loop
    execute format('drop trigger if exists %I on %I', t || '_no_delete', t);
    execute format('create trigger %I before delete on %I for each row execute function forbid_delete()', t || '_no_delete', t);
  end loop;
end $$;
-- the audit trail and the status history are append-only
create or replace function forbid_update() returns trigger language plpgsql as $$
begin raise exception '% rows are never changed', tg_table_name; end $$;
drop trigger if exists audit_events_no_update on audit_events;
create trigger audit_events_no_update before update on audit_events for each row execute function forbid_update();
drop trigger if exists record_status_events_no_update on record_status_events;
create trigger record_status_events_no_update before update on record_status_events for each row execute function forbid_update();

-- the institution number is fixed once a record number was issued under it
create or replace function guard_institution_number() returns trigger language plpgsql set search_path = public as $$
begin
  if old.number is not null and new.number is distinct from old.number
     and exists (select 1 from person_records where institution_code = old.code) then
    raise exception 'the institution number is already fixed and cannot change';
  end if;
  return new;
end $$;
drop trigger if exists institutions_number_guard on institutions;
create trigger institutions_number_guard before update of number on institutions for each row execute function guard_institution_number();

-- ---------- audit trail: who, when, before, after ----------
create or replace function audit_row() returns trigger language plpgsql security definer set search_path = public as $$
declare b jsonb; a jsonb;
begin
  if tg_op <> 'INSERT' then b := to_jsonb(old); end if;
  if tg_op <> 'DELETE' then a := to_jsonb(new); end if;
  insert into audit_events(institution_code, action, table_name, row_id, before, after)
  values (coalesce(a, b)->>'institution_code', lower(tg_op), tg_table_name, coalesce(a, b)->>'id', b, a);
  return coalesce(new, old);
end $$;
do $$
declare t text;
begin
  foreach t in array array['person_records','org_units','programs','decisions','admissions','academic_enrollments',
                           'employment_assignments','record_status_events'] loop
    execute format('drop trigger if exists %I on %I', t || '_audit', t);
    execute format('create trigger %I after insert or update or delete on %I for each row execute function audit_row()', t || '_audit', t);
  end loop;
end $$;

-- ---------- row level security ----------
do $$
declare t text;
begin
  foreach t in array array['record_reasons','numbering_settings','org_units','programs','decisions','record_counters','admissions',
                           'person_records','academic_enrollments','employment_assignments','record_status_events','audit_events'] loop
    execute format('alter table %I enable row level security', t);
    execute format('revoke all on %I from anon, authenticated', t);
    execute format('grant all on %I to service_role', t);
  end loop;
end $$;

-- reference lists: everyone signed in reads; the owner writes
grant select on record_reasons, numbering_settings to authenticated;
grant insert, update on record_reasons, numbering_settings to authenticated;
drop policy if exists record_reasons_read on record_reasons;
create policy record_reasons_read on record_reasons for select using (true);
drop policy if exists record_reasons_write on record_reasons;
create policy record_reasons_write on record_reasons for all using (is_platform_owner()) with check (is_platform_owner());
drop policy if exists numbering_settings_read on numbering_settings;
create policy numbering_settings_read on numbering_settings for select using (true);
drop policy if exists numbering_settings_write on numbering_settings;
create policy numbering_settings_write on numbering_settings for all using (is_platform_owner()) with check (is_platform_owner());

-- structure: members read, the admin writes
grant select, insert, update on org_units, programs to authenticated;
drop policy if exists org_units_read on org_units;
create policy org_units_read on org_units for select using (member_institution(institution_code));
drop policy if exists org_units_ins on org_units;
create policy org_units_ins on org_units for insert with check (inst_admin(institution_code));
drop policy if exists org_units_upd on org_units;
create policy org_units_upd on org_units for update using (inst_admin(institution_code)) with check (inst_admin(institution_code));
drop policy if exists programs_read on programs;
create policy programs_read on programs for select using (member_institution(institution_code));
drop policy if exists programs_ins on programs;
create policy programs_ins on programs for insert with check (inst_admin(institution_code));
drop policy if exists programs_upd on programs;
create policy programs_upd on programs for update using (inst_admin(institution_code)) with check (inst_admin(institution_code));

-- decisions and admissions: registration office / HR write, never delete
grant select, insert on decisions to authenticated;
drop policy if exists decisions_read on decisions;
create policy decisions_read on decisions for select using (inst_reader(institution_code));
drop policy if exists decisions_ins on decisions;
create policy decisions_ins on decisions for insert
  with check (inst_registrar(institution_code) or inst_hr(institution_code));
grant select, insert, update on admissions to authenticated;
drop policy if exists admissions_read on admissions;
create policy admissions_read on admissions for select using (inst_registrar(institution_code) or has_role('auditor', institution_code)
  or person_id = current_person_id());
drop policy if exists admissions_ins on admissions;
create policy admissions_ins on admissions for insert with check (inst_registrar(institution_code));
drop policy if exists admissions_upd on admissions;
create policy admissions_upd on admissions for update using (inst_registrar(institution_code)) with check (inst_registrar(institution_code));

-- record numbers: read only here; written by issue_record_number / cancel_record_number
grant select on person_records, record_counters, record_status_events to authenticated;
drop policy if exists person_records_read on person_records;
create policy person_records_read on person_records for select
  using (person_id = current_person_id() or can_see_category(institution_code, category));
drop policy if exists record_counters_read on record_counters;
create policy record_counters_read on record_counters for select using (inst_reader(institution_code));
drop policy if exists record_status_events_read on record_status_events;
create policy record_status_events_read on record_status_events for select using (exists (select 1 from person_records r
  where r.id = record_id and (r.person_id = current_person_id() or can_see_category(r.institution_code, r.category))));

-- affiliations
grant select, insert, update on academic_enrollments, employment_assignments to authenticated;
drop policy if exists academic_enrollments_read on academic_enrollments;
create policy academic_enrollments_read on academic_enrollments for select using (inst_registrar(institution_code)
  or has_role('auditor', institution_code) or exists (select 1 from person_records r where r.id = record_id and r.person_id = current_person_id()));
drop policy if exists academic_enrollments_ins on academic_enrollments;
create policy academic_enrollments_ins on academic_enrollments for insert with check (inst_registrar(institution_code));
drop policy if exists academic_enrollments_upd on academic_enrollments;
create policy academic_enrollments_upd on academic_enrollments for update
  using (inst_registrar(institution_code)) with check (inst_registrar(institution_code));
drop policy if exists employment_assignments_read on employment_assignments;
create policy employment_assignments_read on employment_assignments for select using (inst_hr(institution_code)
  or has_role('auditor', institution_code) or exists (select 1 from person_records r where r.id = record_id and r.person_id = current_person_id()));
drop policy if exists employment_assignments_ins on employment_assignments;
create policy employment_assignments_ins on employment_assignments for insert with check (inst_hr(institution_code));
drop policy if exists employment_assignments_upd on employment_assignments;
create policy employment_assignments_upd on employment_assignments for update
  using (inst_hr(institution_code)) with check (inst_hr(institution_code));

-- audit trail: the admin and the auditor of the institution read; the platform owner reads platform-level events only
grant select on audit_events to authenticated;
drop policy if exists audit_events_read on audit_events;
create policy audit_events_read on audit_events for select using (
  (institution_code is not null and (has_role('university_admin', institution_code) or has_role('auditor', institution_code)))
  or (institution_code is null and is_platform_owner()));

-- ---------- execution rights ----------
revoke execute on function issue_record_number(char, uuid, smallint, text, uuid, uuid, uuid, uuid),
  cancel_record_number(uuid, text, uuid), numbering_capacity(char), inst_admin(char), inst_registrar(char), inst_hr(char),
  inst_reader(char), can_see_category(char, smallint), audit_row(), guard_person_records(), guard_institution_number(),
  forbid_delete(), forbid_update() from public, anon;
grant execute on function issue_record_number(char, uuid, smallint, text, uuid, uuid, uuid, uuid),
  cancel_record_number(uuid, text, uuid), numbering_capacity(char), inst_admin(char), inst_registrar(char), inst_hr(char),
  inst_reader(char), can_see_category(char, smallint) to authenticated;
grant execute on all functions in schema public to service_role;
