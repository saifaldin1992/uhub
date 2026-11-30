-- uhub 0032: phase 7 — statistics and reports (docs/sis/09). Computed on the server, returned as counts only.
-- The five measures are kept apart: unique persons, records issued, students enrolled now, students in an academic year,
-- and new admissions in an issue year. An academic year Y runs from 1 September Y to 31 August Y+1.

create or replace function sis_stats(p_inst char(3), p_year int default null) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare
  y int := coalesce(p_year, case when extract(month from now()) >= 9 then extract(year from now())::int
                                 else extract(year from now())::int - 1 end);
  y_from date := make_date(y, 9, 1); y_to date := make_date(y + 1, 8, 31);
  res jsonb;
begin
  if not inst_reader(p_inst) then raise exception 'not allowed'; end if;
  with recs as (select * from person_records where institution_code = p_inst),
  cur as (select e.*, r.person_id from academic_enrollments e join recs r on r.id = e.record_id
          where e.valid_to is null and r.status = 'active' and r.category = 1),
  yr as (select distinct on (e.record_id) e.*, r.person_id from academic_enrollments e join recs r on r.id = e.record_id
         where r.category = 1 and e.valid_from <= y_to and coalesce(e.valid_to, y_to) >= y_from
         order by e.record_id, e.valid_from desc, e.created_at desc),
  staff as (select a.*, r.category from employment_assignments a join recs r on r.id = a.record_id
            where a.valid_to is null and r.status = 'active'),
  ev as (select s.event, count(*) n from record_status_events s join recs r on r.id = s.record_id
         where s.effective_on between y_from and y_to group by s.event),
  units as (select id, name_ar from org_units where institution_code = p_inst)
  select jsonb_build_object(
    'academic_year', y,
    'unique_persons', (select count(distinct person_id) from recs where status <> 'cancelled'),
    'records_issued', (select count(*) from recs),
    'records_by_status', (select coalesce(jsonb_object_agg(status, n), '{}') from (select status, count(*) n from recs group by status) x),
    'students_now', (select count(distinct person_id) from cur),
    'students_in_year', (select count(distinct person_id) from yr),
    'new_admissions', (select count(*) from recs where category = 1 and issue_year = y
                        and issue_reason in ('NEW_ADMISSION','NEW_PROGRAM','TRANSFER_IN')),
    'readmissions', (select count(*) from recs where category = 1 and issue_year = y and issue_reason like 'READMISSION%'),
    'teaching_now', (select count(distinct record_id) from staff where category in (2, 4)),
    'admin_staff_now', (select count(distinct record_id) from staff where category = 3),
    'multi_record_persons', (select count(*) from (select person_id from recs where status <> 'cancelled' group by person_id having count(*) > 1) x),
    'by_unit', (select coalesce(jsonb_agg(jsonb_build_object('name', u.name_ar, 'now', x.now_n, 'year', x.year_n) order by u.name_ar), '[]')
                from (select coalesce(c.unit_id, y2.unit_id) uid, count(distinct c.person_id) now_n, count(distinct y2.person_id) year_n
                      from cur c full join yr y2 on y2.record_id = c.record_id group by 1) x join units u on u.id = x.uid),
    'by_department', (select coalesce(jsonb_agg(jsonb_build_object('name', u.name_ar, 'n', n) order by u.name_ar), '[]')
                      from (select department_id, count(distinct person_id) n from cur where department_id is not null group by 1) x
                      join units u on u.id = x.department_id),
    'by_stage', (select coalesce(jsonb_object_agg(coalesce(stage, 0), n), '{}') from (select stage, count(distinct person_id) n from cur group by 1) x),
    'by_shift', (select coalesce(jsonb_object_agg(coalesce(shift, 'none'), n), '{}') from (select shift, count(distinct person_id) n from cur group by 1) x),
    'by_degree', (select coalesce(jsonb_object_agg(coalesce(degree, 'none'), n), '{}') from (select degree, count(distinct person_id) n from cur group by 1) x),
    'events', (select coalesce(jsonb_object_agg(event, n), '{}') from ev),
    'staff_by_unit', (select coalesce(jsonb_agg(jsonb_build_object('name', u.name_ar, 'teaching', x.t, 'admin', x.a) order by u.name_ar), '[]')
                      from (select unit_id, count(*) filter (where category in (2, 4)) t, count(*) filter (where category = 3) a
                            from staff group by 1) x join units u on u.id = x.unit_id),
    'staff_by_rank', (select coalesce(jsonb_object_agg(coalesce(academic_rank, 'none'), n), '{}')
                      from (select academic_rank, count(*) n from staff where category in (2, 4) group by 1) x),
    'staff_by_contract', (select coalesce(jsonb_object_agg(coalesce(contract_type, 'none'), n), '{}')
                          from (select contract_type, count(*) n from staff group by 1) x),
    'numbers', (select coalesce(jsonb_agg(jsonb_build_object('year', issue_year, 'category', category, 'issued', n, 'cancelled', c,
                  'last', last_seq) order by issue_year desc, category), '[]')
                from (select r.issue_year, r.category, count(*) n, count(*) filter (where r.status = 'cancelled') c, max(k.last_seq) last_seq
                      from recs r left join record_counters k on k.institution_code = p_inst and k.issue_year = r.issue_year
                        and k.category = r.category group by 1, 2) x),
    'cancel_reasons', (select coalesce(jsonb_object_agg(coalesce(cancel_reason, 'none'), n), '{}')
                       from (select cancel_reason, count(*) n from recs where status = 'cancelled' group by 1) x)
  ) into res;
  return res;
end $$;

/** People with more than one record (readmissions, change of category) — names for the admin and the auditor only. */
create or replace function sis_multi_record_persons(p_inst char(3)) returns table (person_id uuid, full_name text, records bigint,
  numbers text)
language sql stable security definer set search_path = public as $$
  select p.id, p.full_name, count(*), string_agg(trim(r.full_number), ' · ' order by r.issued_at)
  from person_records r join persons p on p.id = r.person_id
  where r.institution_code = p_inst and r.status <> 'cancelled' and (has_role('university_admin', p_inst) or has_role('auditor', p_inst))
  group by p.id, p.full_name having count(*) > 1 order by count(*) desc, p.full_name limit 200;
$$;

/** Owner (R10): institutions by type and governorate, and numbers issued — no personal data. */
create or replace function owner_platform_stats() returns jsonb language sql stable security definer set search_path = public as $$
  select case when not is_platform_owner() then null else jsonb_build_object(
    'by_type', (select coalesce(jsonb_object_agg(type, n), '{}') from (select type, count(*) n from institutions group by 1) x),
    'by_governorate', (select coalesce(jsonb_agg(jsonb_build_object('code', g.code, 'name', g.name_ar, 'n', coalesce(x.n, 0)) order by g.code), '[]')
                       from governorates g left join (select gov, count(*) n from institutions group by 1) x on x.gov = g.code where g.active),
    'records', (select count(*) from person_records where status <> 'cancelled'),
    'persons', (select count(distinct person_id) from person_records where status <> 'cancelled')) end;
$$;

revoke execute on function sis_stats(char, int), sis_multi_record_persons(char), owner_platform_stats() from public, anon;
grant execute on function sis_stats(char, int), sis_multi_record_persons(char), owner_platform_stats() to authenticated;
grant execute on all functions in schema public to service_role;
