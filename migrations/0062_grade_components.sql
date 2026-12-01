-- uhub 0062 (owner's decisions 2026-12-01): the grade components («مكوّنات الدرجة»). The institution sets one template
-- (e.g. السعي 40، الامتحان النهائي 60), totalling 100; the registration office or the admin edits it. The teacher enters
-- each component per student (on screen, or from an Excel/CSV sheet he exported for his course and section); the course grade
-- (grades.score) is the sum of the components entered. Same rule as the grade itself: only a teacher of the course holding the
-- «grades» permission writes (teacher_can). A component that holds scores is switched off, never deleted (D10).
-- Additive only: with no template the previous app and the direct grade entry are unchanged.

create table if not exists grade_components (
  id uuid primary key default gen_random_uuid(),
  institution_code char(3) not null references institutions(code),
  label text not null check (length(trim(label)) between 2 and 40),
  max_score numeric(5,2) not null check (max_score > 0 and max_score <= 100),
  position int not null default 100,
  active boolean not null default true,
  updated_at timestamptz not null default now(),
  updated_by uuid references persons(id)
);
create index if not exists grade_components_inst on grade_components (institution_code, position);

create table if not exists grade_parts (
  institution_code char(3) not null references institutions(code),
  student_id uuid not null,
  course_id uuid not null,
  semester text not null,
  component_id uuid not null references grade_components(id),
  score numeric(5,2) not null check (score >= 0 and score <= 100),
  updated_at timestamptz not null default now(),
  updated_by uuid references persons(id),
  primary key (student_id, course_id, semester, component_id),
  foreign key (student_id, course_id, semester) references enrollments(student_id, course_id, semester) on delete cascade
);
create index if not exists grade_parts_course on grade_parts (course_id);
alter table grade_components enable row level security;
alter table grade_parts enable row level security;

-- the template: read by the institution's people; written through grade_template_save
drop policy if exists grade_components_read on grade_components;
create policy grade_components_read on grade_components for select to authenticated
  using (inst_reader(institution_code)
         or exists (select 1 from persons p where p.id = current_person_id() and p.institution_code = grade_components.institution_code));
grant select on grade_components to authenticated;

-- the parts: the course's teacher and the offices that read grades; the student once the grade is published
drop policy if exists grade_parts_read on grade_parts;
create policy grade_parts_read on grade_parts for select to authenticated using (
  teaches(course_id) or has_role('university_admin', institution_code) or has_role('registrar', institution_code)
  or (student_id = current_person_id() and has_capability('view_grades') and exists (select 1 from grades g where g.student_id = grade_parts.student_id
       and g.course_id = grade_parts.course_id and g.semester = grade_parts.semester and g.published)));
grant select on grade_parts to authenticated;

/** Saves the institution's template: [{id?, label, max}] in order, 1 to 8 components totalling 100. A component left out is
 *  switched off; its maximum cannot fall below a score already entered. */
create or replace function grade_template_save(p_inst char(3), p_items jsonb) returns void
language plpgsql security definer set search_path = public as $$
declare it jsonb; n int := 0; cid uuid; keep uuid[] := '{}';
begin
  if not (has_role('university_admin', p_inst) or has_role('registrar', p_inst)) then raise exception 'not allowed'; end if;
  if jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) not between 1 and 8 then
    raise exception 'the template needs one to eight components'; end if;
  if (select sum((x->>'max')::numeric) from jsonb_array_elements(p_items) x) <> 100 then
    raise exception 'the components must total 100'; end if;
  for it in select * from jsonb_array_elements(p_items) loop
    n := n + 1;
    cid := nullif(it->>'id', '')::uuid;
    if cid is not null and exists (select 1 from grade_components where id = cid and institution_code = p_inst) then
      if exists (select 1 from grade_parts where component_id = cid and score > (it->>'max')::numeric) then
        raise exception 'a score already entered is above the new maximum'; end if;
      update grade_components set label = trim(it->>'label'), max_score = (it->>'max')::numeric, position = n, active = true,
        updated_at = now(), updated_by = current_person_id() where id = cid;
    else
      insert into grade_components(institution_code, label, max_score, position, updated_by)
      values (p_inst, trim(it->>'label'), (it->>'max')::numeric, n, current_person_id()) returning id into cid;
    end if;
    keep := keep || cid;
  end loop;
  update grade_components set active = false, updated_at = now(), updated_by = current_person_id()
   where institution_code = p_inst and active and not (id = any (keep));
  perform log_audit('grades.template_saved', p_inst, jsonb_build_object('components', jsonb_array_length(p_items)), p_inst);
end $$;

/** The teacher saves component scores: [{student_id, semester, parts: {component_id: score or null}}]. Each score is checked
 *  against its component's maximum; the course grade becomes the sum of the components entered (published when asked). */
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
    end if;
    done := done + 1;
  end loop;
  perform log_audit('grades.parts_saved', p_course::text, jsonb_build_object('students', done, 'published', coalesce(p_publish, false)), inst);
  return done;
end $$;

revoke execute on function grade_template_save(char, jsonb), grade_parts_save(uuid, jsonb, boolean) from public, anon;
grant execute on function grade_template_save(char, jsonb), grade_parts_save(uuid, jsonb, boolean) to authenticated;
insert into tenant_tables(table_name, scope) values ('grade_components', 'institution'), ('grade_parts', 'institution')
on conflict (table_name) do nothing;
