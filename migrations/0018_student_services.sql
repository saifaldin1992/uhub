-- uhub 0018: student services adapted to Iraqi institutions — academic advisor, requests and official letters
-- (تأييد استمرارية، تأييد تخرج، كشف درجات، تأجيل، استضافة، انتقال ...), student file records (discipline,
-- custody / براءة الذمة, academic actions, advisor notes), tuition instalments for private (أهلية) institutions.
-- Additive only: compatible with the previous app version.

-- ---------- public (حكومية) or private (أهلية) institution ----------
alter table institutions add column if not exists ownership text not null default 'public'
  check (ownership in ('public','private'));

create or replace function admin_set_ownership(p_inst char(3), p_ownership text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not (has_role('university_admin', p_inst) or is_platform_owner()) then raise exception 'not allowed'; end if;
  if p_ownership not in ('public','private') then raise exception 'invalid ownership'; end if;
  update institutions set ownership = p_ownership where code = p_inst;
  perform log_audit('institution.ownership', p_inst, jsonb_build_object('ownership', p_ownership), p_inst);
end $$;

-- ---------- academic advisor (المرشد الأكاديمي) ----------
-- A separate table (not a column on students): a second link from students to persons would make the
-- students→persons join of the previous app version ambiguous.
create table if not exists student_advisors (
  student_id       uuid primary key references students(person_id) on delete cascade,
  advisor_id       uuid not null references teachers(person_id) on delete cascade,
  assigned_at      timestamptz not null default now()
);
create index if not exists student_advisors_advisor_idx on student_advisors(advisor_id);
alter table student_advisors enable row level security;
revoke all on student_advisors from anon, authenticated;
grant select on student_advisors to authenticated;
grant all on student_advisors to service_role;

create or replace function advises(p_student uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from student_advisors where student_id = p_student and advisor_id = current_person_id());
$$;

create or replace function student_office(p_student uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from students s where s.person_id = p_student
    and (has_role('university_admin', s.institution_code) or has_role('registrar', s.institution_code)));
$$;

create or replace function student_institution(p_student uuid) returns char(3)
language sql stable security definer set search_path = public as $$
  select institution_code from students where person_id = p_student;
$$;

create or replace function set_student_advisor(p_student uuid, p_advisor uuid) returns void
language plpgsql security definer set search_path = public as $$
declare inst char(3);
begin
  select institution_code into inst from students where person_id = p_student;
  if inst is null or not student_office(p_student) then raise exception 'not allowed'; end if;
  if p_advisor is not null and not exists (select 1 from teachers where person_id = p_advisor and institution_code = inst) then
    raise exception 'the advisor must be a teacher of the same institution'; end if;
  if p_advisor is null then delete from student_advisors where student_id = p_student;
  else insert into student_advisors(student_id, advisor_id) values (p_student, p_advisor)
       on conflict (student_id) do update set advisor_id = excluded.advisor_id, assigned_at = now();
  end if;
  perform log_audit('student.advisor', p_student::text, jsonb_build_object('advisor', p_advisor), inst);
end $$;

drop policy if exists sadv_select on student_advisors;
create policy sadv_select on student_advisors for select
  using (student_id = current_person_id() or advisor_id = current_person_id() or student_office(student_id));

-- the advisor's students, and the student's advisor (names only)
create or replace function my_advisees() returns table (person_id uuid, uid char(16), full_name text, level int,
  section text, faculty_code char(2), status text)
language sql stable security definer set search_path = public as $$
  select s.person_id, p.uid, p.full_name, s.level, s.section, s.faculty_code, s.status
  from student_advisors a join students s on s.person_id = a.student_id join persons p on p.id = s.person_id
  where a.advisor_id = current_person_id() order by s.level, p.full_name;
$$;

create or replace function my_advisor() returns table (full_name text, email text)
language sql stable security definer set search_path = public as $$
  select p.full_name, p.email from student_advisors a join persons p on p.id = a.advisor_id
  where a.student_id = current_person_id();
$$;

-- ---------- requests and official letters ----------
create table if not exists student_requests (
  id               uuid primary key default gen_random_uuid(),
  institution_code char(3) not null references institutions(code) on delete cascade,
  student_id       uuid not null references persons(id) on delete cascade,
  kind             text not null check (kind in ('continuation','graduation_letter','transcript','no_objection',
                     'postponement','hosting','transfer','recheck','other')),
  details          text check (details is null or length(details) <= 2000),
  status           text not null default 'pending' check (status in ('pending','in_progress','ready','done','rejected')),
  response         text check (response is null or length(response) <= 2000),
  created_at       timestamptz not null default now(),
  decided_at       timestamptz,
  decided_by       uuid references persons(id)
);
create index if not exists student_requests_inst_idx on student_requests(institution_code, status, created_at desc);
create index if not exists student_requests_student_idx on student_requests(student_id, created_at desc);
alter table student_requests enable row level security;
revoke all on student_requests from anon, authenticated;
grant select on student_requests to authenticated;
grant all on student_requests to service_role;
drop policy if exists sreq_select on student_requests;
create policy sreq_select on student_requests for select using (student_id = current_person_id() or student_office(student_id));

create or replace function submit_student_request(p_kind text, p_details text) returns uuid
language plpgsql security definer set search_path = public as $$
declare s students; rid uuid;
begin
  select * into s from students where person_id = current_person_id();
  if s.person_id is null then raise exception 'only students can submit requests'; end if;
  if (select count(*) from student_requests where student_id = s.person_id and status in ('pending','in_progress')) >= 10 then
    raise exception 'too many open requests'; end if;
  if p_kind = 'other' and coalesce(length(trim(p_details)), 0) < 5 then raise exception 'describe the request'; end if;
  insert into student_requests(institution_code, student_id, kind, details)
  values (s.institution_code, s.person_id, p_kind, nullif(trim(p_details), '')) returning id into rid;
  perform log_audit('request.submitted', rid::text, jsonb_build_object('kind', p_kind), s.institution_code);
  return rid;
end $$;

create or replace function cancel_student_request(p_id uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  delete from student_requests where id = p_id and student_id = current_person_id() and status = 'pending';
  if not found then raise exception 'only a pending request of yours can be cancelled'; end if;
end $$;

-- ---------- student file records ----------
create table if not exists student_records (
  id               uuid primary key default gen_random_uuid(),
  institution_code char(3) not null references institutions(code) on delete cascade,
  student_id       uuid not null references persons(id) on delete cascade,
  category         text not null check (category in ('discipline','custody','action','advisor_note')),
  title            text not null check (length(trim(title)) between 2 and 200),
  details          text check (details is null or length(details) <= 2000),
  term             text check (term is null or length(term) <= 40),
  on_date          date not null default current_date,
  open             boolean not null default true,   -- discipline: penalty in force; custody: not returned yet
  created_by       uuid references persons(id) default current_person_id(),
  created_at       timestamptz not null default now()
);
create index if not exists student_records_student_idx on student_records(student_id, category, on_date desc);
alter table student_records enable row level security;
revoke all on student_records from anon, authenticated;
grant select, insert, update, delete on student_records to authenticated;
grant all on student_records to service_role;
drop policy if exists srec_select on student_records;
create policy srec_select on student_records for select
  using (student_id = current_person_id() or student_office(student_id) or (category = 'advisor_note' and advises(student_id)));
drop policy if exists srec_ins on student_records;
create policy srec_ins on student_records for insert with check (
  institution_code = student_institution(student_id)
  and (student_office(student_id) or (category = 'advisor_note' and advises(student_id))));
drop policy if exists srec_upd on student_records;
create policy srec_upd on student_records for update
  using (student_office(student_id) or (category = 'advisor_note' and created_by = current_person_id()))
  with check (student_office(student_id) or (category = 'advisor_note' and created_by = current_person_id()));
drop policy if exists srec_del on student_records;
create policy srec_del on student_records for delete
  using (student_office(student_id) or (category = 'advisor_note' and created_by = current_person_id()));

-- deciding a request; a completed postponement / hosting / transfer is written into the academic actions
create or replace function decide_student_request(p_id uuid, p_status text, p_response text) returns void
language plpgsql security definer set search_path = public as $$
declare r student_requests;
begin
  select * into r from student_requests where id = p_id;
  if r.id is null or not student_office(r.student_id) then raise exception 'not allowed'; end if;
  if p_status not in ('in_progress','ready','done','rejected') then raise exception 'invalid status'; end if;
  if p_status = 'rejected' and coalesce(length(trim(p_response)), 0) < 3 then raise exception 'give the reason for rejection'; end if;
  update student_requests set status = p_status, response = nullif(trim(p_response), ''), decided_at = now(),
    decided_by = current_person_id() where id = p_id;
  if p_status = 'done' and r.status <> 'done' and r.kind in ('postponement','hosting','transfer') then
    insert into student_records(institution_code, student_id, category, title, details, open)
    values (r.institution_code, r.student_id, 'action',
            case r.kind when 'postponement' then 'تأجيل' when 'hosting' then 'استضافة' else 'انتقال' end,
            nullif(trim(coalesce(p_response, r.details)), ''), false);
  end if;
  perform log_audit('request.decided', p_id::text, jsonb_build_object('status', p_status, 'kind', r.kind), r.institution_code);
end $$;

-- ---------- tuition and instalments (private institutions) ----------
create table if not exists student_fees (
  id               uuid primary key default gen_random_uuid(),
  institution_code char(3) not null references institutions(code) on delete cascade,
  student_id       uuid not null references persons(id) on delete cascade,
  kind             text not null check (kind in ('fee','discount','payment','refund')),
  amount_iqd       numeric(14,0) not null check (amount_iqd > 0),
  term             text check (term is null or length(term) <= 40),
  description      text check (description is null or length(description) <= 300),
  reference        text check (reference is null or length(reference) <= 80),
  due_on           date,                            -- instalment due date (fees)
  on_date          date not null default current_date,
  created_by       uuid references persons(id) default current_person_id(),
  created_at       timestamptz not null default now()
);
create index if not exists student_fees_student_idx on student_fees(student_id, on_date);
alter table student_fees enable row level security;
revoke all on student_fees from anon, authenticated;
grant select, insert, delete on student_fees to authenticated;
grant all on student_fees to service_role;
drop policy if exists sfee_select on student_fees;
create policy sfee_select on student_fees for select using (student_id = current_person_id() or student_office(student_id));
drop policy if exists sfee_ins on student_fees;
create policy sfee_ins on student_fees for insert with check (student_office(student_id)
  and institution_code = student_institution(student_id));
drop policy if exists sfee_del on student_fees;
create policy sfee_del on student_fees for delete using (student_office(student_id));

-- ---------- execution rights ----------
revoke execute on function admin_set_ownership(char, text), advises(uuid), student_office(uuid), student_institution(uuid), my_advisees(), my_advisor(),
  set_student_advisor(uuid, uuid), submit_student_request(text, text), cancel_student_request(uuid),
  decide_student_request(uuid, text, text) from public, anon;
grant execute on function admin_set_ownership(char, text), advises(uuid), student_office(uuid), student_institution(uuid), my_advisees(), my_advisor(),
  set_student_advisor(uuid, uuid), submit_student_request(text, text), cancel_student_request(uuid),
  decide_student_request(uuid, text, text) to authenticated;
grant execute on all functions in schema public to service_role;
