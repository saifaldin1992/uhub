-- Phase 8 database checks (docs/sis/10): T10 capacity warnings, the extra cases of 10.2, isolation between institutions
-- (T15) and the separation of duties of docs/sis/08. Everything runs inside one transaction and is rolled back, so the
-- staging data is unchanged. Run it in the SQL editor (or through the Supabase tool) on STAGING only; it returns one row
-- per check: name, ok, info.
begin;
create temp table chk(n serial, name text, ok boolean, info text) on commit drop;
grant all on chk to authenticated;
grant usage on sequence chk_n_seq to authenticated;

do $$
declare
  admin_auth uuid := (select auth_user_id from persons p join role_assignments a on a.person_id = p.id
                      where a.role = 'university_admin' and a.scope_code = '022' and a.revoked_at is null limit 1);
  owner_auth uuid := (select auth_user_id from persons p join role_assignments a on a.person_id = p.id
                      where a.role = 'platform_owner' and a.revoked_at is null limit 1);
  helper uuid := (select id from persons where id = '3e15e85c-793c-46ea-909b-e28587769d64');
  helper_auth uuid := (select auth_user_id from persons where id = '3e15e85c-793c-46ea-909b-e28587769d64');
  yr int := extract(year from now())::int;
  rec record; msg text; n int; ok boolean; any_rec uuid;
begin
  -- run the following statements as a signed-in person
  create or replace function pg_temp.as_user(u uuid) returns void language plpgsql as $f$
  begin
    perform set_config('request.jwt.claims', json_build_object('sub', u, 'role', 'authenticated')::text, true);
    perform set_config('role', 'authenticated', true);
  end $f$;
  create or replace function pg_temp.as_system() returns void language plpgsql as $f$
  begin perform set_config('role', 'postgres', true); end $f$;
  create or replace function pg_temp.res(p_name text, p_ok boolean, p_info text default '') returns void language sql as $f$
    insert into pg_temp.chk(name, ok, info) values (p_name, p_ok, p_info) $f$;

  -- ---------- T10: capacity warnings at 70 % and 90 %, and the end of the sequence ----------
  insert into record_counters(institution_code, issue_year, category, last_seq) values ('022', yr, 4, 69999)
  on conflict (institution_code, issue_year, category) do update set last_seq = 69999, warned_70 = null, warned_90 = null;
  perform pg_temp.as_user(admin_auth);
  select * into rec from sis_create_member('022', 4::smallint, 'محاضر اختبار السعة', '12', 'CONTRACT_EXTERNAL');
  perform pg_temp.as_system();
  select c.warned_70 is not null and c.warned_90 is null into ok from record_counters c
    where institution_code = '022' and issue_year = yr and category = 4;
  perform pg_temp.res('T10 the 70,000th number raises the 70 % warning (not yet 90 %)', ok and exists (select 1 from audit_events
    where institution_code = '022' and action = 'numbering.capacity_70' and at > now() - interval '1 minute'), rec.full_number);
  update record_counters set last_seq = 89999 where institution_code = '022' and issue_year = yr and category = 4;
  perform pg_temp.as_user(admin_auth);
  select * into rec from sis_create_member('022', 4::smallint, 'محاضر اختبار السعة 2', '12', 'CONTRACT_EXTERNAL');
  select used >= 0.9 into ok from numbering_capacity('022') where issue_year = yr and category = 4;
  perform pg_temp.as_system();
  perform pg_temp.res('T10 the 90,000th number raises the 90 % warning; the screen shows 90 %', ok and exists (select 1 from audit_events
    where institution_code = '022' and action = 'numbering.capacity_90' and at > now() - interval '1 minute'), rec.full_number);
  update record_counters set last_seq = 99999 where institution_code = '022' and issue_year = yr and category = 4;
  perform pg_temp.as_user(admin_auth);
  begin
    perform sis_create_member('022', 4::smallint, 'محاضر بعد النفاد', '12', 'CONTRACT_EXTERNAL');
    perform pg_temp.as_system(); perform pg_temp.res('no number after 99,999', false, 'issued');
  exception when others then perform pg_temp.as_system(); perform pg_temp.res('no number after 99,999', sqlerrm like '%no numbers left%', sqlerrm);
  end;

  -- ---------- 10.2: what can never change ----------
  select id into any_rec from person_records where institution_code = '022' and status = 'active' limit 1;
  begin update person_records set full_number = '101000120269999990' where id = any_rec;
    perform pg_temp.res('the full number cannot be edited (even by the database owner)', false, 'updated');
  exception when others then perform pg_temp.res('the full number cannot be edited (even by the database owner)', true, sqlerrm); end;
  begin delete from person_records where id = any_rec;
    perform pg_temp.res('a record cannot be deleted', false, 'deleted');
  exception when others then perform pg_temp.res('a record cannot be deleted', true, sqlerrm); end;
  begin delete from audit_events where id = (select id from audit_events limit 1);
    perform pg_temp.res('an audit event cannot be deleted', false, 'deleted');
  exception when others then perform pg_temp.res('an audit event cannot be deleted', true, sqlerrm); end;
  begin update audit_events set reason = 'x' where id = (select id from audit_events limit 1);
    perform pg_temp.res('an audit event cannot be edited', false, 'updated');
  exception when others then perform pg_temp.res('an audit event cannot be edited', true, sqlerrm); end;
  begin delete from record_status_events where id = (select id from record_status_events limit 1);
    perform pg_temp.res('a record event cannot be deleted', false, 'deleted');
  exception when others then perform pg_temp.res('a record event cannot be deleted', true, sqlerrm); end;
  begin update institutions set number = '1010002' where code = '022';
    perform pg_temp.res('the institution number is fixed once people exist', false, 'updated');
  exception when others then perform pg_temp.res('the institution number is fixed once people exist', true, sqlerrm); end;

  -- ---------- 10.2: invalid institution numbers ----------
  insert into institutions(code, name, gov, type) values ('996', 'مؤسسة فحص', '01', 'university');
  perform pg_temp.as_user(owner_auth);
  begin perform owner_activate_institution('996', '6010001', 'check-six');
    perform pg_temp.as_system(); perform pg_temp.res('a reserved type digit (6) is refused', false, 'accepted');
  exception when others then perform pg_temp.as_system(); perform pg_temp.res('a reserved type digit (6) is refused', true, sqlerrm); end;
  perform pg_temp.as_user(owner_auth);
  begin perform owner_activate_institution('996', '1990001', 'check-gov');
    perform pg_temp.as_system(); perform pg_temp.res('a governorate that does not exist (99) is refused', false, 'accepted');
  exception when others then perform pg_temp.as_system(); perform pg_temp.res('a governorate that does not exist (99) is refused', true, sqlerrm); end;
  perform pg_temp.as_user(owner_auth);
  begin perform create_institution('995', 'مؤسسة حلبجة', '19', 'university');
    perform pg_temp.as_system(); perform pg_temp.res('Halabja (19, reserved, inactive) cannot be chosen for a new institution', false, 'accepted');
  exception when others then perform pg_temp.as_system();
    perform pg_temp.res('Halabja (19, reserved, inactive) cannot be chosen for a new institution', true, sqlerrm); end;

  -- ---------- 10.2: a second active student record for the same person ----------
  perform pg_temp.as_user(admin_auth);
  begin
    perform issue_record_number('022', 'e6ccdf88-40ef-42ef-b565-a3d7116ff0ec'::uuid, 1::smallint, 'NEW_ADMISSION', null, null, null, null);
    perform pg_temp.as_system(); perform pg_temp.res('a student with an active record cannot get a second one', false, 'issued');
  exception when others then perform pg_temp.as_system();
    perform pg_temp.res('a student with an active record cannot get a second one', true, sqlerrm); end;

  -- ---------- T15: isolation between institutions ----------
  perform pg_temp.as_user(admin_auth);
  select count(*) into n from person_records where institution_code <> '022';
  perform pg_temp.as_system(); perform pg_temp.res('T15 an admin reads no record of another institution', n = 0, n::text);
  perform pg_temp.as_user(admin_auth);
  select count(*) into n from persons p where not exists (select 1 from person_records r where r.person_id = p.id and r.institution_code = '022')
    and not exists (select 1 from role_assignments a where a.person_id = p.id and a.scope_code = '022')
    and p.institution_code is distinct from '022' and p.id <> (select id from persons where auth_user_id = admin_auth);
  perform pg_temp.as_system(); perform pg_temp.res('T15 an admin reads no person of another institution', n = 0, n::text);
  perform pg_temp.as_user(admin_auth);
  begin perform sis_stats('101');
    perform pg_temp.as_system(); perform pg_temp.res('T15 no statistics of another institution', false, 'returned');
  exception when others then perform pg_temp.as_system(); perform pg_temp.res('T15 no statistics of another institution', true, sqlerrm); end;
  perform pg_temp.as_user(admin_auth);
  begin perform sis_create_member('101', 1::smallint, 'محاولة عبر المؤسسات', '01', 'NEW_ADMISSION');
    perform pg_temp.as_system(); perform pg_temp.res('T15 an admin cannot issue in another institution', false, 'issued');
  exception when others then perform pg_temp.as_system(); perform pg_temp.res('T15 an admin cannot issue in another institution', true, sqlerrm); end;
  perform pg_temp.as_user(owner_auth);
  select count(*) into n from person_records;
  perform pg_temp.as_system(); perform pg_temp.res('the owner reads no record (counts only through owner_platform_stats)', n = 0, n::text);

  -- ---------- docs/sis/08: separation of duties (a teacher given one role at a time) ----------
  insert into role_assignments(person_id, role, scope_type, scope_code) values (helper, 'registrar', 'university', '022')
    on conflict (person_id, role, scope_type, scope_code) do update set revoked_at = null;
  perform pg_temp.as_user(helper_auth);
  begin perform sis_create_member('022', 3::smallint, 'محاولة التسجيل', '00', 'APPOINTMENT_STAFF');
    perform pg_temp.as_system(); perform pg_temp.res('the registration office cannot issue a staff number', false, 'issued');
  exception when others then perform pg_temp.as_system(); perform pg_temp.res('the registration office cannot issue a staff number', true, sqlerrm); end;
  perform pg_temp.as_user(helper_auth);
  begin perform cancel_record_number(any_rec, 'ISSUED_IN_ERROR');
    perform pg_temp.as_system(); perform pg_temp.res('the registration office cannot cancel a number (D12)', false, 'cancelled');
  exception when others then perform pg_temp.as_system(); perform pg_temp.res('the registration office cannot cancel a number (D12)', true, sqlerrm); end;
  perform pg_temp.as_user(helper_auth);
  select (sis_stats('022') ->> 'admin_staff_now')::int into n;
  perform pg_temp.as_system(); perform pg_temp.res('the registration office sees student statistics only', n = 0, n::text);
  update role_assignments set revoked_at = now() where person_id = helper and role = 'registrar' and revoked_at is null;

  insert into role_assignments(person_id, role, scope_type, scope_code) values (helper, 'hr', 'university', '022')
    on conflict (person_id, role, scope_type, scope_code) do update set revoked_at = null;
  perform pg_temp.as_user(helper_auth);
  begin perform sis_create_member('022', 1::smallint, 'محاولة الموارد', '12', 'NEW_ADMISSION');
    perform pg_temp.as_system(); perform pg_temp.res('human resources cannot issue a student number', false, 'issued');
  exception when others then perform pg_temp.as_system(); perform pg_temp.res('human resources cannot issue a student number', true, sqlerrm); end;
  perform pg_temp.as_user(helper_auth);
  select (sis_stats('022') ->> 'students_now')::int into n;
  perform pg_temp.as_system(); perform pg_temp.res('human resources sees staff statistics only', n = 0, n::text);
  update role_assignments set revoked_at = now() where person_id = helper and role = 'hr' and revoked_at is null;

  insert into role_assignments(person_id, role, scope_type, scope_code) values (helper, 'auditor', 'university', '022')
    on conflict (person_id, role, scope_type, scope_code) do update set revoked_at = null;
  perform pg_temp.as_user(helper_auth);
  begin perform sis_create_member('022', 1::smallint, 'محاولة المدقق', '12', 'NEW_ADMISSION');
    perform pg_temp.as_system(); perform pg_temp.res('the auditor cannot issue numbers', false, 'issued');
  exception when others then perform pg_temp.as_system(); perform pg_temp.res('the auditor cannot issue numbers', true, sqlerrm); end;
  perform pg_temp.as_user(helper_auth);
  select count(*) into n from audit_events where institution_code = '022';
  perform pg_temp.as_system(); perform pg_temp.res('the auditor reads the audit trail', n > 0, n::text);

  -- ---------- F-PER-2: possible duplicates ----------
  perform pg_temp.as_user(admin_auth);
  select count(*) into n from sis_possible_duplicates('022', (select full_name from persons where id = 'e6ccdf88-40ef-42ef-b565-a3d7116ff0ec'));
  perform pg_temp.as_system(); perform pg_temp.res('a person with the same name is reported as a possible duplicate', n >= 1, n::text);
  perform pg_temp.as_user(owner_auth);
  select count(*) into n from sis_possible_duplicates('022', (select full_name from persons where id = 'e6ccdf88-40ef-42ef-b565-a3d7116ff0ec'));
  perform pg_temp.as_system(); perform pg_temp.res('the owner gets no names from the duplicate check', n = 0, n::text);
end $$;

select name, ok, left(info, 120) info from chk order by n;
rollback;
