-- uhub 0064 (review of 0001–0063, docs/review-migrations-2026-12.md; owner's decisions 2026-12-01):
--   1. The fee ledger (student_fees) is never deleted: a mistake is corrected by a counter-entry (discount or refund).
--   2. A student's administrative records (discipline, custody, academic actions) are never deleted; an advisor note may be
--      deleted by the advisor who wrote it.
--   3. A student is not removed from a course while he has a grade or a component score in it (as 0049 for courses).
--   4. Grants: visitors (anon) read the four public reference tables only; nobody but the owner of the tables truncates.
--   5. Clearing every component clears the course grade; 6. a daily cap on visitors' error reports; 7. indexes.
-- Additive in effect: the previous app only meets a clear refusal where it used to delete.

-- 1. the fee ledger
drop policy if exists sfee_del on student_fees;
drop trigger if exists student_fees_no_delete on student_fees;
create trigger student_fees_no_delete before delete on student_fees for each row execute function forbid_delete();

-- 2. administrative records: only an advisor note, by its author
drop policy if exists srec_del on student_records;
create policy srec_del on student_records for delete
  using (category = 'advisor_note' and created_by = current_person_id());
create or replace function guard_student_records_delete() returns trigger language plpgsql set search_path = public as $$
begin
  if old.category <> 'advisor_note' then raise exception 'student records are never deleted'; end if;
  return old;
end $$;
drop trigger if exists student_records_guard_delete on student_records;
create trigger student_records_guard_delete before delete on student_records for each row execute function guard_student_records_delete();
revoke execute on function guard_student_records_delete() from public, anon, authenticated;

-- 3. a student with a grade stays in the course
create or replace function guard_enrollment_delete() returns trigger language plpgsql set search_path = public as $$
begin
  if exists (select 1 from grades g where g.student_id = old.student_id and g.course_id = old.course_id and g.semester = old.semester
               and g.score is not null)
     or exists (select 1 from grade_parts p where p.student_id = old.student_id and p.course_id = old.course_id and p.semester = old.semester) then
    raise exception 'the student has a grade in this course: he cannot be removed';
  end if;
  return old;
end $$;
drop trigger if exists enrollments_guard_delete on enrollments;
create trigger enrollments_guard_delete before delete on enrollments for each row execute function guard_enrollment_delete();
revoke execute on function guard_enrollment_delete() from public, anon, authenticated;

-- 4. grants (row level security does not apply to TRUNCATE)
revoke select, insert, update, delete, truncate, references, trigger on all tables in schema public from anon;
grant select on governorates, institution_types, platform_settings, record_categories to anon;
revoke truncate, references, trigger on all tables in schema public from authenticated;

-- 5. the course grade follows its components
create or replace function grade_parts_save(p_course uuid, p_rows jsonb, p_publish boolean default false) returns int
language plpgsql security definer set search_path = public as $$
declare inst char(3) := (select institution_code from courses where id = p_course); r jsonb; k text; v text; c grade_components;
  total numeric; done int := 0;
begin
  if not teacher_can(p_course, 'grades') then raise exception 'not allowed'; end if;
  for r in select * from jsonb_array_elements(p_rows) loop
    if not exists (select 1 from enrollments e where e.course_id = p_course and e.student_id = (r->>'student_id')::uuid
                   and e.semester = r->>'semester') then raise exception 'the student is not enrolled in this course'; end if;
    for k, v in select * from jsonb_each_text(coalesce(r->'parts', '{}'::jsonb)) loop
      select * into c from grade_components where id = k::uuid and institution_code = inst and active;
      if c.id is null then raise exception 'unknown grade component'; end if;
      if v is null or trim(v) = '' then
        delete from grade_parts where student_id = (r->>'student_id')::uuid and course_id = p_course and semester = r->>'semester'
          and component_id = c.id;
      else
        if trim(v) !~ '^[0-9]+(\.[0-9]+)?$' or trim(v)::numeric > c.max_score then
          raise exception 'a score is outside its component''s range'; end if;
        insert into grade_parts(institution_code, student_id, course_id, semester, component_id, score, updated_by)
        values (inst, (r->>'student_id')::uuid, p_course, r->>'semester', c.id, trim(v)::numeric, current_person_id())
        on conflict (student_id, course_id, semester, component_id)
          do update set score = excluded.score, updated_at = now(), updated_by = current_person_id();
      end if;
    end loop;
    select sum(p.score) into total from grade_parts p join grade_components gc on gc.id = p.component_id and gc.active
     where p.student_id = (r->>'student_id')::uuid and p.course_id = p_course and p.semester = r->>'semester';
    if total is not null then
      insert into grades(student_id, course_id, semester, score, published)
      values ((r->>'student_id')::uuid, p_course, r->>'semester', least(total, 100), coalesce(p_publish, false))
      on conflict (student_id, course_id, semester)
        do update set score = excluded.score, published = grades.published or coalesce(p_publish, false);
    else   -- every component cleared: the course grade is cleared too (it used to keep its last total)
      update grades set score = null where student_id = (r->>'student_id')::uuid and course_id = p_course and semester = r->>'semester';
    end if;
    done := done + 1;
  end loop;
  perform log_audit('grades.parts_saved', p_course::text, jsonb_build_object('students', done, 'published', coalesce(p_publish, false)), inst);
  return done;
end $$;

-- 6. visitors' error reports
create or replace function log_client_error(p_message text, p_source text default null, p_view text default null,
  p_version text default null, p_inst text default null) returns void
language plpgsql security definer set search_path = public as $$
declare m text := left(regexp_replace(coalesce(p_message, ''), '\s+', ' ', 'g'), 300);
  s text := left(regexp_replace(coalesce(p_source, ''), '[?#].*$', ''), 200);
  v text := left(coalesce(p_view, ''), 40); fp text;
begin
  if m = '' then return; end if;
  fp := encode(extensions.digest(m || '|' || s || '|' || v, 'sha256'), 'hex');
  -- at most 5,000 different reports a day (a repeated one only counts up): a script cannot fill the table
  if not exists (select 1 from client_errors where day = (now() at time zone 'Asia/Baghdad')::date and fingerprint = fp)
     and (select count(*) from client_errors where day = (now() at time zone 'Asia/Baghdad')::date) >= 5000 then return; end if;
  insert into client_errors(fingerprint, message, source, view, app_version, institution_code)
  values (fp, m, nullif(s, ''), nullif(v, ''), left(p_version, 40),
          case when p_inst ~ '^[0-9]{3}$' and exists (select 1 from institutions where code = p_inst) then p_inst end)
  on conflict (day, fingerprint) do update set count = least(client_errors.count + 1, 1000000), last_at = now();
end $$;

-- 7. indexes for the lists that grow
create index if not exists grade_parts_component on grade_parts (component_id);
create index if not exists field_values_inst on field_values (institution_code);
create index if not exists employment_assignments_unit on employment_assignments (unit_id);
create index if not exists academic_enrollments_unit on academic_enrollments (unit_id);
create index if not exists academic_enrollments_department on academic_enrollments (department_id);
create index if not exists attendance_corrections_student on attendance_corrections (student_id);
create index if not exists attendance_corrections_course on attendance_corrections (course_id);
