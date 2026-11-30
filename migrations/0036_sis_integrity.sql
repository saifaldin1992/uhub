-- uhub 0036: phase 8 — integrity checks for backup and restore (docs/sis/11 §11.3). Run after every restore, and from time to
-- time on the live database: every number has a valid check digit and matches its parts, nothing is duplicated, every
-- counter is at or above the highest sequence it issued, and the history is complete. Reads only; for the platform owner
-- and the service role (it returns counts, never names).

create or replace function sis_integrity_check() returns table (check_name text, ok boolean, detail text)
language plpgsql stable security definer set search_path = public as $$
declare n bigint;
begin
  if not (is_platform_owner() or current_user in ('postgres', 'service_role')) then raise exception 'not allowed'; end if;

  select count(*) into n from person_records where not damm_valid(trim(full_number));
  check_name := 'every full number has a valid Damm check digit'; ok := n = 0; detail := n || ' invalid'; return next;

  select count(*) into n from person_records r join institutions i on i.code = r.institution_code
    where substr(r.full_number, 1, 7) <> i.number or substr(r.full_number, 8, 4)::int <> r.issue_year
       or substr(r.full_number, 12, 1)::int <> r.category or substr(r.full_number, 13, 5)::int <> r.seq
       or r.record_number <> substr(r.full_number, 8, 11);
  check_name := 'every full number matches its institution, year, category and sequence'; ok := n = 0;
  detail := n || ' mismatched'; return next;

  select count(*) into n from (select full_number from person_records group by 1 having count(*) > 1) x;
  check_name := 'no full number is used twice'; ok := n = 0; detail := n || ' duplicated'; return next;

  select count(*) into n from (select r.institution_code, r.issue_year, r.category, max(r.seq) m from person_records r group by 1, 2, 3) x
    left join record_counters c using (institution_code, issue_year, category) where c.last_seq is null or c.last_seq < x.m;
  check_name := 'every counter is at or above the highest sequence issued'; ok := n = 0; detail := n || ' behind'; return next;

  select count(*) into n from person_records r where not exists (select 1 from persons p where p.id = r.person_id);
  check_name := 'every record belongs to an existing person'; ok := n = 0; detail := n || ' orphaned'; return next;

  select count(*) into n from person_records r where not exists (select 1 from record_status_events e where e.record_id = r.id
    and e.event = 'ISSUED');
  check_name := 'every record has its issue event in the history'; ok := n = 0; detail := n || ' without history'; return next;

  select count(*) into n from persons where uid is not null and not is_valid_uid(trim(uid));
  check_name := 'every personal number is valid (16 digits Luhn or 18 digits Damm)'; ok := n = 0; detail := n || ' invalid'; return next;

  check_name := 'row counts (compare with the source after a restore)'; ok := true;
  detail := format('institutions %s · persons %s · records %s · events %s · enrolments %s · assignments %s · audit %s',
    (select count(*) from institutions), (select count(*) from persons), (select count(*) from person_records),
    (select count(*) from record_status_events), (select count(*) from academic_enrollments),
    (select count(*) from employment_assignments), (select count(*) from audit_events));
  return next;
end $$;

revoke execute on function sis_integrity_check() from public, anon;
grant execute on function sis_integrity_check() to authenticated, service_role;
