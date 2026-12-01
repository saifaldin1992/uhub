-- Proof that a rewrite of read rules (row level security) changes nothing but speed: for a sample of real accounts of every
-- role, the exact rows each table shows are fingerprinted (count + hash of the keys) before and after the new rules, in ONE
-- transaction. Any difference raises an error and the whole transaction, the new rules included, is rolled back.
-- Usage: paste this file with the migration in place of the line «-- @MIGRATION» and run it once on staging.
create temp table rls_snap(phase text, who uuid, tbl text, n bigint, h text) on commit drop;

create or replace function pg_temp.rls_fingerprint(p_phase text) returns void language plpgsql as $$
declare u uuid; t text[]; n bigint; h text;
  tabs text[][] := array[
    ['person_records', 'id::text'], ['record_status_events', 'id::text'], ['audit_log', 'id::text'], ['persons', 'id::text'],
    ['students', 'person_id::text'], ['teachers', 'person_id::text'], ['role_assignments', 'id::text'], ['courses', 'id::text'],
    ['class_meetings', 'id::text'], ['exams', 'id::text'], ['enrollments', 'student_id::text||course_id::text||semester'],
    ['grades', 'student_id::text||course_id::text||semester'], ['attendance', 'id::text'], ['student_fees', 'id::text'],
    ['student_records', 'id::text'], ['academic_enrollments', 'id::text'], ['employment_assignments', 'id::text'],
    ['cards', 'id::text'], ['card_events', 'id::text'], ['access_events', 'id::text']];
begin
  for u in
    select distinct p.auth_user_id from (
      select ra.person_id, row_number() over (partition by ra.role order by ra.granted_at) rn from role_assignments ra
      where ra.revoked_at is null) x
    join persons p on p.id = x.person_id where p.auth_user_id is not null and x.rn <= 3
    union select auth_user_id from persons where uid in ('101000120263000012', '101000120262000018', '101000120261002012')
      and auth_user_id is not null
  loop
    perform set_config('request.jwt.claims', json_build_object('sub', u, 'role', 'authenticated')::text, true);
    foreach t slice 1 in array tabs loop
      execute 'set local role authenticated';
      execute format('select count(*), md5(coalesce(string_agg(%s, '','' order by %s), '''')) from %I', t[2], t[2], t[1]) into n, h;
      execute 'reset role';
      insert into rls_snap values (p_phase, u, t[1], n, h);
    end loop;
  end loop;
end $$;

select pg_temp.rls_fingerprint('before');
-- @MIGRATION
select pg_temp.rls_fingerprint('after');

do $$
declare bad text;
begin
  select string_agg(format('%s for %s: %s rows before, %s after', a.tbl, a.who, b.n, a.n), '; ') into bad
  from rls_snap a join rls_snap b on b.who = a.who and b.tbl = a.tbl and b.phase = 'before'
  where a.phase = 'after' and (a.n, a.h) is distinct from (b.n, b.h);
  if bad is not null then raise exception 'the new rules show different rows: %', bad; end if;
end $$;

select count(distinct who) accounts, count(distinct tbl) tables, sum(n) filter (where phase = 'after') rows_checked,
  'identical before and after' result from rls_snap;
