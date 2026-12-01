-- uhub 0060 (owner's decision 2026-12-01): the institution exports its lists (Excel and print) by category, filtered by college,
-- department, stage, section, study type, degree, contract and record status, with the columns of the «الحقول» page.
--   * Only shown (visible, active) fields leave the server; a sensitive field only for an office that manages its section.
--   * Who: the offices that see the category (can_see_category): the admin, the auditor, the card officer; the registration
--     office for students; HR for the staff categories.
--   * Every export is audited (category, filters, number of rows and columns).
-- Additive only.

/** The choices for the list filters: colleges, departments and the students' sections. */
create or replace function institution_list_options(p_inst char(3)) returns jsonb language plpgsql stable security definer
  set search_path = public as $$
begin
  if not (inst_reader(p_inst) or has_role('card_officer', p_inst)) then raise exception 'not allowed'; end if;
  return jsonb_build_object(
    'units', (select coalesce(jsonb_agg(jsonb_build_object('id', id, 'name', name_ar) order by name_ar), '[]') from org_units
              where institution_code = p_inst and kind in ('college', 'institute', 'center') and valid_to is null),
    'departments', (select coalesce(jsonb_agg(jsonb_build_object('id', id, 'name', name_ar, 'unit', parent_id) order by name_ar), '[]')
                    from org_units where institution_code = p_inst and kind = 'department' and valid_to is null),
    'sections', (select coalesce(jsonb_agg(s order by s), '[]') from (select distinct section s from students
                 where institution_code = p_inst and coalesce(section, '') <> '') x));
end $$;

/** One category's list: { columns: [{key, label}], rows: [[value per column]], total, capped }. One row per record number. */
create or replace function institution_list(p_inst char(3), p_category smallint, p_filters jsonb default '{}', p_fields text[] default null)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  sec text := case p_category when 1 then 'student' when 2 then 'teaching' when 3 then 'staff' when 4 then 'external' end;
  f jsonb := coalesce(p_filters, '{}'::jsonb);
  st text := coalesce(nullif(f->>'status', ''), 'active');
  cols jsonb; out_rows jsonb; total int; cap int := 20000;
begin
  if sec is null then raise exception 'unknown category'; end if;
  if not can_see_category(p_inst, p_category) then raise exception 'not allowed'; end if;
  if st not in ('active', 'suspended', 'ended', 'cancelled', 'all') then raise exception 'unknown status'; end if;
  perform fields_ensure(p_inst);
  select coalesce(jsonb_agg(jsonb_build_object('key', d.key, 'label', d.label) order by (d.section = 'common') desc, d.position), '[]')
    into cols from field_definitions d
   where d.institution_code = p_inst and d.active and d.visible and d.section in ('common', sec)
     and (not d.sensitive or fields_can_manage(p_inst, d.section))
     and (p_fields is null or d.key = any (p_fields));

  with recs as (
    select r.* from person_records r where r.institution_code = p_inst and r.category = p_category
      and case when st = 'all' then r.status <> 'cancelled' else r.status = st end),
  base as (
    select r.id rid, r.person_id, r.record_number, r.full_number, r.status, r.issued_at, r.issue_reason, r.issue_year, r.started_on,
      r.admission_id, r.program_id r_program, p.full_name, p.full_name_en, p.gender, p.birth_date, p.mother_name, p.email, p.phone,
      e.stage, e.shift, e.degree, coalesce(e.program_id, r.program_id) program_id, s.section, s.enrollment_year,
      a.job_title, a.academic_rank, a.position, a.contract_type, a.valid_from a_from,
      coalesce(e.unit_id, case when au.kind = 'department' then au.parent_id else au.id end) col_id,
      coalesce(e.department_id, case when au.kind = 'department' then au.id end) dep_id
    from recs r join persons p on p.id = r.person_id
    left join lateral (select * from academic_enrollments x where x.record_id = r.id
                       order by (x.valid_to is null) desc, x.valid_from desc, x.created_at desc limit 1) e on p_category = 1
    left join lateral (select * from employment_assignments x where x.record_id = r.id
                       order by (x.valid_to is null) desc, x.valid_from desc, x.created_at desc limit 1) a on p_category <> 1
    left join org_units au on au.id = a.unit_id
    left join students s on s.person_id = r.person_id and p_category = 1),
  filt as (
    select b.* from base b where
      (nullif(f->>'unit', '') is null or b.col_id::text = f->>'unit')
      and (nullif(f->>'department', '') is null or b.dep_id::text = f->>'department')
      and (nullif(f->>'stage', '') is null or b.stage::text = f->>'stage')
      and (nullif(f->>'section', '') is null or b.section = f->>'section')
      and (nullif(f->>'shift', '') is null or b.shift = f->>'shift')
      and (nullif(f->>'degree', '') is null or b.degree = f->>'degree')
      and (nullif(f->>'contract', '') is null or b.contract_type = f->>'contract')),
  lst as (
  select jsonb_build_object(
      'number', b.record_number, 'personal_number', b.full_number, 'full_name', b.full_name, 'full_name_en', b.full_name_en,
      'category', p_category::text, 'position', b.position, 'unit', cu.name_ar, 'department', du.name_ar, 'gender', b.gender,
      'birth_date', b.birth_date::text, 'mother_name', b.mother_name, 'email', b.email, 'phone', b.phone, 'record_status', b.status,
      'issued', to_char(b.issued_at, 'YYYY-MM-DD') || ' — '
        || coalesce((select rr.name_ar from record_reasons rr where rr.code = b.issue_reason limit 1), b.issue_reason),
      'card', (select c.card_number || '|' || c.status from cards c where c.record_id = b.rid order by c.issued_at desc limit 1),
      'stage', b.stage::text, 'section', b.section, 'shift', b.shift, 'degree', b.degree,
      'channel', (select ad.channel from admissions ad where ad.id = b.admission_id),
      'enrollment_year', coalesce(b.enrollment_year, b.issue_year)::text,
      'program', (select pr.name_ar from programs pr where pr.id = b.program_id),
      'job_title', b.job_title, 'academic_rank', b.academic_rank, 'contract_type', b.contract_type,
      'start_date', coalesce(b.started_on, b.a_from)::text,
      'staff_job_title', b.job_title, 'staff_contract_type', b.contract_type, 'staff_start_date', coalesce(b.started_on, b.a_from)::text,
      'ext_job_title', b.job_title, 'ext_contract_type', b.contract_type)
    || coalesce((select jsonb_object_agg(d.key, v.value) from field_values v join field_definitions d on d.id = v.field_id
                 where v.person_id = b.person_id and not d.is_system), '{}'::jsonb) o,
    b.full_name name
  from filt b left join org_units cu on cu.id = b.col_id left join org_units du on du.id = b.dep_id),
  page as (select l.o, l.name from lst l order by l.name limit cap)
  select (select count(*) from lst),
    (select coalesce(jsonb_agg((select coalesce(jsonb_agg(p.o -> (c.c->>'key') order by c.n), '[]')
                                from jsonb_array_elements(cols) with ordinality c(c, n)) order by p.name), '[]') from page p)
    into total, out_rows;
  perform log_audit('lists.exported', sec, jsonb_build_object('category', p_category, 'filters', f, 'rows', least(total, cap),
    'columns', jsonb_array_length(cols)), p_inst);
  return jsonb_build_object('columns', cols, 'rows', out_rows, 'total', total, 'capped', total > cap);
end $$;

revoke execute on function institution_list(char, smallint, jsonb, text[]) from public, anon;
grant execute on function institution_list(char, smallint, jsonb, text[]) to authenticated;
revoke execute on function institution_list_options(char) from public, anon;
grant execute on function institution_list_options(char) to authenticated;
