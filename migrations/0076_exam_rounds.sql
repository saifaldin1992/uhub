-- uhub 0076: exam rounds (second, and third by ministerial decision) and promotion between stages — the owner's rules of
-- 2 December 2026, the same for every university; the institution sets what is marked as its own (docs/sis/rounds-promotion.md).
--   pass: 50 and above. Round 2: those who failed round 1 and those absent with an excuse (for them it counts as a first attempt).
--   Absent without an excuse: failed, no further round. Round 3: opened for all institutions by the platform owner (ministerial
--   decision), for those who did not pass round 2 (failed, or absent with an excuse). A round 2/3 score is kept as it is or capped
--   at the institution's resit_cap (not when every earlier attempt was an excused absence). Promotion after the last round: up to
--   max_carry failed subjects of the stage (institution; default 2) → promoted carrying them; more → repeats the stage, retaking only
--   the failed subjects. A carried subject failed again is not counted in the new stage.
-- Additive: new tables and functions, one new nullable column (grades.absence). Nothing is deleted (D10).

-- ---------- the institution's rules ----------
create table if not exists academic_rules (
  institution_code char(3) primary key references institutions(code),
  resit_cap numeric(5,2) check (resit_cap is null or resit_cap between 50 and 100),   -- null: the score as it is
  max_carry smallint not null default 2 check (max_carry between 0 and 10),
  updated_at timestamptz not null default now(),
  updated_by uuid references persons(id)
);
alter table academic_rules enable row level security;
revoke all on academic_rules from anon;
revoke truncate, references, trigger on academic_rules from authenticated;
create policy academic_rules_read on academic_rules for select using (institution_code in (select my_member_insts()));

create or replace function academic_rules_save(p_inst char, p_cap numeric, p_max_carry int) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not inst_admin(p_inst) then raise exception 'not allowed'; end if;
  if p_cap is not null and (p_cap < 50 or p_cap > 100) then raise exception 'the round score cap must be between 50 and 100'; end if;
  if p_max_carry is null or p_max_carry < 0 or p_max_carry > 10 then raise exception 'the carried subjects must be between 0 and 10'; end if;
  insert into academic_rules(institution_code, resit_cap, max_carry, updated_at, updated_by)
  values (p_inst, p_cap, p_max_carry, now(), current_person_id())
  on conflict (institution_code) do update set resit_cap = excluded.resit_cap, max_carry = excluded.max_carry,
    updated_at = now(), updated_by = excluded.updated_by;
  perform log_audit('academic.rules_saved', p_inst, jsonb_build_object('resit_cap', p_cap, 'max_carry', p_max_carry), p_inst);
end $$;

-- ---------- round 1: absence from the exam (the teacher writes it with the score, under the grades rules) ----------
alter table grades add column if not exists absence text check (absence in ('excused', 'unexcused'));

-- ---------- rounds 2 and 3 ----------
create table if not exists resit_grades (
  institution_code char(3) not null references institutions(code),
  student_id uuid not null,
  course_id uuid not null,
  semester text not null,
  round smallint not null check (round in (2, 3)),
  score numeric(5,2) check (score between 0 and 100),
  absence text check (absence in ('excused', 'unexcused')),
  published boolean not null default false,
  updated_at timestamptz not null default now(),
  updated_by uuid references persons(id),
  primary key (student_id, course_id, semester, round),
  foreign key (student_id, course_id, semester) references enrollments(student_id, course_id, semester),
  check (score is null or absence is null)
);
create index if not exists resit_grades_course on resit_grades (course_id, semester, round);
alter table resit_grades enable row level security;
revoke all on resit_grades from anon;
revoke truncate, references, trigger on resit_grades from authenticated;
create policy resit_grades_read on resit_grades for select using (
  (student_id = (select current_person_id()) and published and (select has_capability('view_grades')))
  or course_id in (select my_taught_courses())
  or institution_code in (select my_role_insts('{university_admin,registrar}')));

-- ---------- round 3: opened for every institution by the platform owner (ministerial decision) ----------
create table if not exists round_three_windows (
  id uuid primary key default gen_random_uuid(),
  decision text not null check (length(trim(decision)) between 3 and 200),
  opened_at timestamptz not null default now(),
  opened_by uuid references persons(id),
  closed_at timestamptz,
  closed_by uuid references persons(id)
);
create unique index if not exists round_three_one_open on round_three_windows ((closed_at is null)) where closed_at is null;   -- one open at a time
alter table round_three_windows enable row level security;
revoke all on round_three_windows from anon;
revoke truncate, references, trigger on round_three_windows from authenticated;
create policy round_three_read on round_three_windows for select to authenticated using (true);

create or replace function round_three_is_open() returns boolean language sql stable security definer set search_path = public as
  $$ select exists (select 1 from round_three_windows where closed_at is null) $$;

create or replace function round_three_open(p_decision text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not is_platform_owner() then raise exception 'not allowed'; end if;
  if round_three_is_open() then raise exception 'the third round is already open'; end if;
  insert into round_three_windows(decision, opened_by) values (trim(p_decision), current_person_id());
  perform log_audit('platform.round3_opened', 'round3', jsonb_build_object('decision', trim(p_decision)));
end $$;

create or replace function round_three_close() returns void
language plpgsql security definer set search_path = public as $$
begin
  if not is_platform_owner() then raise exception 'not allowed'; end if;
  update round_three_windows set closed_at = now(), closed_by = current_person_id() where closed_at is null;
  if not found then raise exception 'the third round is not open'; end if;
  perform log_audit('platform.round3_closed', 'round3', '{}'::jsonb);
end $$;

-- ---------- a student's result in one subject, over all rounds ----------
-- pending: a round is still to be entered or published, or the third round is open and the student may still sit it.
create or replace function course_result(p_student uuid, p_course uuid, p_semester text)
returns table(final_score numeric, passed boolean, decided_round smallint, pending boolean)
language plpgsql stable security definer set search_path = public as $$
declare g grades; r2 resit_grades; r3 resit_grades; cap numeric; first_try boolean; s numeric;
begin
  select * into g from grades where student_id = p_student and course_id = p_course and semester = p_semester;
  if g.student_id is null or not g.published or (g.absence is null and g.score is null) then
    return query select null::numeric, false, null::smallint, true; return; end if;
  if g.absence is null and g.score >= 50 then return query select g.score, true, 1::smallint, false; return; end if;
  if g.absence = 'unexcused' then return query select g.score, false, 1::smallint, false; return; end if;
  cap := (select a.resit_cap from academic_rules a join courses c on c.institution_code = a.institution_code where c.id = p_course);
  first_try := g.absence = 'excused';   -- the next sitting is the student's first real attempt: no cap

  select * into r2 from resit_grades where student_id = p_student and course_id = p_course and semester = p_semester and round = 2;
  if r2.student_id is null or not r2.published then return query select null::numeric, false, null::smallint, true; return; end if;
  if r2.absence is null and r2.score >= 50 then
    s := case when first_try or cap is null then r2.score else least(r2.score, cap) end;
    return query select s, true, 2::smallint, false; return; end if;
  if r2.absence = 'unexcused' then return query select r2.score, false, 2::smallint, false; return; end if;
  first_try := first_try and r2.absence = 'excused';

  select * into r3 from resit_grades where student_id = p_student and course_id = p_course and semester = p_semester and round = 3;
  if r3.student_id is not null and r3.published then
    if r3.absence is null and r3.score >= 50 then
      s := case when first_try or cap is null then r3.score else least(r3.score, cap) end;
      return query select s, true, 3::smallint, false; return; end if;
    return query select r3.score, false, 3::smallint, false; return;
  end if;
  if round_three_is_open() then return query select null::numeric, false, null::smallint, true; return; end if;
  return query select r2.score, false, 2::smallint, false;
end $$;

-- ---------- the teacher: who may sit a round, and saving it ----------
create or replace function resit_candidates(p_course uuid, p_round smallint)
returns table(student_id uuid, semester text, full_name text, uid text, r1_score numeric, r1_absence text,
              r2_score numeric, r2_absence text, r2_published boolean, r3_score numeric, r3_absence text, r3_published boolean)
language plpgsql stable security definer set search_path = public as $$
begin
  if not (teaches(p_course) or inst_registrar((select institution_code from courses where id = p_course))) then
    raise exception 'not allowed'; end if;
  return query
  select g.student_id, g.semester, p.full_name, trim(p.uid)::text, g.score, g.absence,
         r2.score, r2.absence, coalesce(r2.published, false), r3.score, r3.absence, coalesce(r3.published, false)
  from grades g join persons p on p.id = g.student_id
  left join resit_grades r2 on r2.student_id = g.student_id and r2.course_id = g.course_id and r2.semester = g.semester and r2.round = 2
  left join resit_grades r3 on r3.student_id = g.student_id and r3.course_id = g.course_id and r3.semester = g.semester and r3.round = 3
  where g.course_id = p_course and g.published
    and (g.absence = 'excused' or (g.absence is null and g.score < 50))
    and (p_round = 2 or (r2.published and (r2.absence = 'excused' or (r2.absence is null and r2.score < 50))))
  order by p.full_name;
end $$;

/** p_rows: [{student_id, semester, score (or null), absence ('excused'|'unexcused'|null)}]. Only eligible students; round 3 only
 *  while it is open. An empty row removes an unpublished draft. */
create or replace function resit_grade_save(p_course uuid, p_round smallint, p_rows jsonb, p_publish boolean default false) returns int
language plpgsql security definer set search_path = public as $$
declare inst char(3) := (select institution_code from courses where id = p_course); r jsonb; sid uuid; sem text;
  sc numeric; ab text; done int := 0;
begin
  if not teacher_can(p_course, 'grades') then raise exception 'not allowed'; end if;
  if p_round not in (2, 3) then raise exception 'unknown round'; end if;
  if p_round = 3 and not round_three_is_open() then raise exception 'the third round is not open'; end if;
  for r in select * from jsonb_array_elements(p_rows) loop
    sid := (r->>'student_id')::uuid; sem := r->>'semester';
    ab := nullif(trim(coalesce(r->>'absence', '')), '');
    sc := case when nullif(trim(coalesce(r->>'score', '')), '') is null then null else trim(r->>'score')::numeric end;
    if ab is not null and ab not in ('excused', 'unexcused') then raise exception 'unknown absence'; end if;
    if sc is not null and (sc < 0 or sc > 100) then raise exception 'a score must be between 0 and 100'; end if;
    if not exists (select 1 from resit_candidates(p_course, p_round) c where c.student_id = sid and c.semester = sem) then
      raise exception 'this student does not sit this round'; end if;
    if sc is null and ab is null then
      delete from resit_grades where student_id = sid and course_id = p_course and semester = sem and round = p_round and not published;
      continue;
    end if;
    insert into resit_grades(institution_code, student_id, course_id, semester, round, score, absence, published, updated_by)
    values (inst, sid, p_course, sem, p_round, case when ab is null then sc end, ab, p_publish, current_person_id())
    on conflict (student_id, course_id, semester, round) do update set score = excluded.score, absence = excluded.absence,
      published = resit_grades.published or excluded.published, updated_at = now(), updated_by = excluded.updated_by;
    done := done + 1;
  end loop;
  return done;
end $$;

-- ---------- the student: own results over all rounds ----------
create or replace function my_course_results()
returns table(course_id uuid, semester text, final_score numeric, passed boolean, decided_round smallint, pending boolean)
language sql stable security definer set search_path = public as $$
  select e.course_id, e.semester, r.final_score, r.passed, r.decided_round, r.pending
  from enrollments e cross join lateral course_result(e.student_id, e.course_id, e.semester) r
  where e.student_id = current_person_id() and has_capability('view_grades')
    and exists (select 1 from grades g where g.student_id = e.student_id and g.course_id = e.course_id
                and g.semester = e.semester and g.published);
$$;

-- ---------- promotion ----------
create table if not exists promotion_log (
  id uuid primary key default gen_random_uuid(),
  institution_code char(3) not null references institutions(code),
  person_id uuid not null references persons(id),
  record_id uuid references person_records(id),
  faculty_code char(2) not null,
  from_stage smallint not null,
  result text not null check (result in ('promoted', 'carry', 'repeat')),
  failed_courses uuid[] not null default '{}',
  semesters text[] not null,
  decision_number text,
  decision_date date,
  decided_at timestamptz not null default now(),
  decided_by uuid references persons(id)
);
create index if not exists promotion_log_person on promotion_log (person_id, decided_at desc);
create index if not exists promotion_log_inst on promotion_log (institution_code, decided_at desc);
alter table promotion_log enable row level security;
revoke all on promotion_log from anon;
revoke truncate, references, trigger on promotion_log from authenticated;
create policy promotion_log_read on promotion_log for select using (
  person_id = (select current_person_id()) or institution_code in (select my_role_insts('{university_admin,registrar,auditor}')));
create trigger promotion_log_no_update before update on promotion_log for each row execute function forbid_update();
create trigger promotion_log_no_delete before delete on promotion_log for each row execute function forbid_delete();

create table if not exists carried_courses (
  institution_code char(3) not null references institutions(code),
  student_id uuid not null references persons(id),
  course_id uuid not null references courses(id),
  from_semester text not null,
  from_stage smallint not null,
  promotion_id uuid references promotion_log(id),
  created_at timestamptz not null default now(),
  primary key (student_id, course_id, from_semester)
);
alter table carried_courses enable row level security;
revoke all on carried_courses from anon;
revoke truncate, references, trigger on carried_courses from authenticated;
create policy carried_courses_read on carried_courses for select using (
  student_id = (select current_person_id()) or institution_code in (select my_role_insts('{university_admin,registrar,auditor}')));
create trigger carried_courses_no_delete before delete on carried_courses for each row execute function forbid_delete();

/** A carried subject still open: not passed in any later sitting of the same course. */
create or replace function carried_open(p_student uuid) returns int language sql stable security definer set search_path = public as $$
  select count(*)::int from carried_courses cc
  where cc.student_id = p_student and not exists (
    select 1 from enrollments e cross join lateral course_result(e.student_id, e.course_id, e.semester) r
    where e.student_id = cc.student_id and e.course_id = cc.course_id and e.semester <> cc.from_semester and r.passed);
$$;

/** The decision for every active student of a faculty and stage, from the subjects of that stage in the given semesters. */
create or replace function promotion_preview(p_inst char, p_faculty text, p_stage smallint, p_semesters text[])
returns table(person_id uuid, record_id uuid, full_name text, uid text, courses int, failed int, pending int, carried int,
              result text, failed_courses jsonb, last_stage boolean)
language plpgsql stable security definer set search_path = public as $$
declare max_carry int := coalesce((select a.max_carry from academic_rules a where a.institution_code = p_inst), 2);
  last boolean := not exists (select 1 from courses c where c.institution_code = p_inst and c.faculty_code = p_faculty
                              and c.stage = p_stage + 1);
begin
  if not inst_registrar(p_inst) then raise exception 'not allowed'; end if;
  if coalesce(array_length(p_semesters, 1), 0) = 0 then raise exception 'choose the semesters of the year'; end if;
  return query
  with st as (
    select s.person_id, p.full_name, trim(p.uid)::text uid,
      (select pr.id from person_records pr where pr.person_id = s.person_id and pr.institution_code = p_inst and pr.category = 1
         and pr.status = 'active' order by pr.issued_at desc limit 1) record_id
    from students s join persons p on p.id = s.person_id
    where s.institution_code = p_inst and s.faculty_code = p_faculty and s.level = p_stage and s.status = 'active'),
  res as (
    select st.person_id, c.id course_id, c.code, c.name, e.semester, r.final_score, r.passed, r.pending
    from st join enrollments e on e.student_id = st.person_id and e.semester = any (p_semesters)
    join courses c on c.id = e.course_id and c.stage = p_stage
    cross join lateral course_result(e.student_id, e.course_id, e.semester) r),
  agg as (
    select res.person_id, count(*)::int n, count(*) filter (where not res.passed and not res.pending)::int nf,
      count(*) filter (where res.pending)::int np,
      coalesce(jsonb_agg(jsonb_build_object('course_id', res.course_id, 'code', res.code, 'name', res.name, 'semester', res.semester,
        'score', res.final_score)) filter (where not res.passed and not res.pending), '[]'::jsonb) fc
    from res group by res.person_id)
  select st.person_id, st.record_id, st.full_name, st.uid, coalesce(agg.n, 0), coalesce(agg.nf, 0), coalesce(agg.np, 0),
    carried_open(st.person_id),
    case when coalesce(agg.n, 0) = 0 then 'no_courses' when agg.np > 0 then 'incomplete' when agg.nf = 0 then 'promoted'
         when agg.nf <= max_carry then 'carry' else 'repeat' end,
    coalesce(agg.fc, '[]'::jsonb), last
  from st left join agg on agg.person_id = st.person_id
  order by st.full_name;
end $$;

/** Applies the decisions of the chosen students: the event in the student's record (PASSED raises the stage, FAILED keeps it),
 *  the decision in promotion_log, the carried subjects. Skips (with the reason) undecided, last-stage, already decided. */
create or replace function promotion_apply(p_inst char, p_faculty text, p_stage smallint, p_semesters text[], p_people uuid[],
  p_decision_number text default null, p_decision_date date default null) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v record; pid uuid; applied int := 0; skipped jsonb := '[]'::jsonb; f jsonb;
begin
  if not inst_registrar(p_inst) then raise exception 'not allowed'; end if;
  for v in select * from promotion_preview(p_inst, p_faculty, p_stage, p_semesters) pv where pv.person_id = any (p_people) loop
    if v.result not in ('promoted', 'carry', 'repeat') then
      skipped := skipped || jsonb_build_object('person_id', v.person_id, 'reason', v.result); continue; end if;
    if v.record_id is null then skipped := skipped || jsonb_build_object('person_id', v.person_id, 'reason', 'no_record'); continue; end if;
    if v.result <> 'repeat' and v.last_stage then
      skipped := skipped || jsonb_build_object('person_id', v.person_id, 'reason', 'last_stage'); continue; end if;
    if exists (select 1 from promotion_log l where l.person_id = v.person_id and l.from_stage = p_stage and l.semesters = p_semesters) then
      skipped := skipped || jsonb_build_object('person_id', v.person_id, 'reason', 'already'); continue; end if;
    -- the formal stage (academic_enrollments) follows the stage the office sees (students.level), then the event moves it
    if (select ae.stage from academic_enrollments ae where ae.record_id = v.record_id and ae.valid_to is null) is distinct from p_stage then
      perform sis_reenroll(v.record_id, null, null, p_stage, null, null); end if;
    perform sis_student_event(v.record_id, case when v.result = 'repeat' then 'FAILED' else 'PASSED' end,
      case v.result when 'promoted' then 'ترحيل: ناجح' when 'carry' then 'ترحيل مع تحميل ' || v.failed || ' مادة'
        else 'راسب: يعيد ' || v.failed || ' مادة' end, p_decision_number, p_decision_date);
    insert into promotion_log(institution_code, person_id, record_id, faculty_code, from_stage, result, failed_courses, semesters,
                              decision_number, decision_date, decided_by)
    values (p_inst, v.person_id, v.record_id, p_faculty, p_stage, v.result,
            array(select (x->>'course_id')::uuid from jsonb_array_elements(v.failed_courses) x), p_semesters,
            nullif(trim(p_decision_number), ''), p_decision_date, current_person_id())
    returning id into pid;
    if v.result = 'carry' then
      for f in select * from jsonb_array_elements(v.failed_courses) loop
        insert into carried_courses(institution_code, student_id, course_id, from_semester, from_stage, promotion_id)
        values (p_inst, v.person_id, (f->>'course_id')::uuid, f->>'semester', p_stage, pid) on conflict do nothing;
      end loop;
    end if;
    applied := applied + 1;
  end loop;
  perform log_audit('promotion.applied', p_faculty || '/' || p_stage,
    jsonb_build_object('applied', applied, 'skipped', jsonb_array_length(skipped), 'semesters', p_semesters), p_inst);
  return jsonb_build_object('applied', applied, 'skipped', skipped);
end $$;

-- ---------- one stage, not two: an edit of the stage in the student's file reaches the formal record ----------
-- Found while trying this migration: editing the stage in the student's file changed students.level only; the formal record
-- (academic_enrollments, kept by the information system) kept the old stage (36 of 436 students on staging). From now on a new
-- stage in the file opens the matching formal enrollment (history kept, as sis_reenroll does). The events of the information
-- system already set both (sis_student_event), so the trigger then finds them equal and does nothing.
create or replace function sync_student_stage() returns trigger language plpgsql security definer set search_path = public as $$
declare rec uuid;
begin
  if new.level is not distinct from old.level or new.level is null then return new; end if;
  select pr.id into rec from person_records pr where pr.person_id = new.person_id and pr.institution_code = new.institution_code
    and pr.category = 1 and pr.status = 'active' order by pr.issued_at desc limit 1;
  if rec is not null and (select ae.stage from academic_enrollments ae where ae.record_id = rec and ae.valid_to is null)
       is distinct from new.level then
    perform sis_reenroll(rec, null, null, new.level::smallint, null, null);
  end if;
  return new;
end $$;
revoke execute on function sync_student_stage() from public, anon, authenticated;
create trigger students_stage_sync after update of level on students for each row execute function sync_student_stage();

-- ---------- grants ----------
revoke execute on function academic_rules_save(char, numeric, int), round_three_is_open(), round_three_open(text), round_three_close(),
  course_result(uuid, uuid, text), resit_candidates(uuid, smallint), resit_grade_save(uuid, smallint, jsonb, boolean),
  my_course_results(), carried_open(uuid), promotion_preview(char, text, smallint, text[]),
  promotion_apply(char, text, smallint, text[], uuid[], text, date) from public, anon;
grant execute on function academic_rules_save(char, numeric, int), round_three_is_open(), round_three_open(text), round_three_close(),
  resit_candidates(uuid, smallint), resit_grade_save(uuid, smallint, jsonb, boolean), my_course_results(),
  promotion_preview(char, text, smallint, text[]), promotion_apply(char, text, smallint, text[], uuid[], text, date) to authenticated;
-- course_result and carried_open are used only inside the functions above (they read any student's results)
revoke execute on function course_result(uuid, uuid, text), carried_open(uuid) from authenticated;

insert into tenant_tables(table_name, scope) values ('academic_rules', 'institution'), ('resit_grades', 'institution'),
  ('round_three_windows', 'central'), ('promotion_log', 'institution'), ('carried_courses', 'institution')
on conflict (table_name) do nothing;
