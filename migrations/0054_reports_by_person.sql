-- uhub 0054: reports count the PERSON once although every number is now its own account (decision 11, 0052): accounts
-- linked by link_group are one person in «الأشخاص», «الطلاب المسجلون الآن», the list of people with several numbers and the
-- platform totals. Records are still counted one by one.

-- the people with several numbers: grouped over linked accounts; the file link opens the latest account
create or replace function sis_multi_record_persons(p_inst character) returns table(person_id uuid, full_name text, records bigint, numbers text)
language sql stable security definer set search_path to 'public' as $function$
  select (array_agg(p.id order by r.issued_at desc))[1], (array_agg(p.full_name order by r.issued_at desc))[1], count(*),
    string_agg(trim(r.full_number), ' · ' order by r.issued_at)
  from person_records r join persons p on p.id = r.person_id
  where r.institution_code = p_inst and r.status <> 'cancelled' and (has_role('university_admin', p_inst) or has_role('auditor', p_inst))
  group by coalesce(p.link_group, p.id) having count(*) > 1 order by count(*) desc, 2 limit 200;
$function$;

-- the statistics: the same body, counting a person over their linked accounts
do $$
declare d text := pg_get_functiondef('sis_stats'::regproc);
begin
  if position('human' in d) = 0 then
    d := replace(d, 'with recs as (select * from person_records where institution_code = p_inst and can_see_category(p_inst, category)),',
      'with recs as (select r0.*, coalesce(p0.link_group, p0.id) as human from person_records r0 join persons p0 on p0.id = r0.person_id'
      || ' where r0.institution_code = p_inst and can_see_category(p_inst, r0.category)),');
    d := replace(d, 'select e.*, r.person_id from academic_enrollments', 'select e.*, r.human as person_id from academic_enrollments');
    d := replace(d, '''unique_persons'', (select count(distinct person_id) from recs', '''unique_persons'', (select count(distinct human) from recs');
    d := replace(d, '(select person_id from recs where status <> ''cancelled'' group by person_id having count(*) > 1)',
      '(select human from recs where status <> ''cancelled'' group by human having count(*) > 1)');
    if position('human' in d) = 0 or position('r.human as person_id' in d) = 0 then raise exception 'sis_stats did not match'; end if;
    execute d;
  end if;
end $$;

create or replace function owner_platform_stats() returns jsonb language sql stable security definer set search_path to 'public' as $function$
  select case when not is_platform_owner() then null else jsonb_build_object(
    'by_type', (select coalesce(jsonb_object_agg(type, n), '{}') from (select type, count(*) n from institutions group by 1) x),
    'by_governorate', (select coalesce(jsonb_agg(jsonb_build_object('code', g.code, 'name', g.name_ar, 'n', coalesce(x.n, 0)) order by g.code), '[]')
                       from governorates g left join (select gov, count(*) n from institutions group by 1) x on x.gov = g.code where g.active),
    'records', (select count(*) from person_records where status <> 'cancelled'),
    'persons', (select count(distinct coalesce(p.link_group, p.id)) from person_records r join persons p on p.id = r.person_id
                where r.status <> 'cancelled')) end;
$function$;
