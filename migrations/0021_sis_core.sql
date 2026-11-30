-- uhub 0021: core of the Iraqi university information system (docs/sis/03-erd.md, 04-data-dictionary.md).
-- People, the 18-digit record numbers, organisational units, programs, admissions, academic and employment
-- affiliations, decisions, status history and an append-only audit trail. Additive: the old tables stay in use until
-- the screens move over (phase 4). Tenant key: institutions.code (internal, never shown).

-- ---------- new roles ----------
insert into roles(name, description) values
  ('hr', 'Human resources: teaching and administrative staff records'),
  ('auditor', 'Read-only reviewer of the institution''s records and audit trail')
on conflict (name) do nothing;

-- who may do what inside an institution
create or replace function inst_admin(p char) returns boolean language sql stable security definer set search_path = public as
  $$ select has_role('university_admin', p) $$;
create or replace function inst_registrar(p char) returns boolean language sql stable security definer set search_path = public as
  $$ select has_role('university_admin', p) or has_role('registrar', p) $$;
create or replace function inst_hr(p char) returns boolean language sql stable security definer set search_path = public as
  $$ select has_role('university_admin', p) or has_role('hr', p) $$;
create or replace function inst_reader(p char) returns boolean language sql stable security definer set search_path = public as
  $$ select has_role('university_admin', p) or has_role('registrar', p) or has_role('hr', p) or has_role('auditor', p) $$;
/** May the caller see records of this category in this institution? (registrar: students; HR: staff). */
create or replace function can_see_category(p char, c smallint) returns boolean language sql stable security definer
  set search_path = public as $$
  select has_role('university_admin', p) or has_role('auditor', p)
    or (c = 1 and has_role('registrar', p)) or (c in (2,3,4) and has_role('hr', p));
$$;

-- ---------- reason lists (docs/sis/06; owner-managed, approved as proposed) ----------
create table if not exists record_reasons (
  code     text primary key check (code ~ '^[A-Z_]{3,40}$'),
  kind     text not null check (kind in ('issue','end','cancel','event')),
  name_ar  text not null,
  name_en  text not null,
  active   boolean not null default true
);
insert into record_reasons(code, kind, name_ar, name_en) values
  ('NEW_ADMISSION','issue','قبول جديد','New admission'),
  ('READMISSION_AFTER_WITHDRAWAL','issue','قبول جديد بعد ترك الدراسة','Readmission after withdrawal'),
  ('READMISSION_AFTER_DISMISSAL','issue','قبول جديد بعد الفصل','Readmission after dismissal'),
  ('READMISSION_AFTER_DEREGISTRATION','issue','قبول جديد بعد ترقين القيد','Readmission after deregistration'),
  ('NEW_PROGRAM','issue','قبول في برنامج مستقل أو دراسات عليا','Admission to a separate program'),
  ('TRANSFER_IN','issue','انتقال وارد من مؤسسة أخرى','Transfer in'),
  ('APPOINTMENT_TEACHING','issue','تعيين في الهيئة التدريسية','Teaching appointment'),
  ('APPOINTMENT_STAFF','issue','تعيين موظف إداري','Staff appointment'),
  ('CONTRACT_EXTERNAL','issue','تعاقد أو محاضر خارجي','External contract'),
  ('REAPPOINTMENT','issue','إعادة تعيين','Reappointment'),
  ('GRADUATED','end','تخرج','Graduated'), ('WITHDRAWN','end','انسحاب','Withdrawn'),
  ('DISMISSED_ACADEMIC','end','فصل لأسباب علمية','Academic dismissal'),
  ('DISMISSED_DISCIPLINARY','end','فصل انضباطي','Disciplinary dismissal'),
  ('DEREGISTERED','end','ترقين قيد','Deregistered'), ('TRANSFERRED_OUT','end','انتقال إلى مؤسسة أخرى','Transferred out'),
  ('RESIGNED','end','استقالة','Resigned'), ('RETIRED','end','تقاعد','Retired'), ('CONTRACT_ENDED','end','انتهاء عقد','Contract ended'),
  ('TRANSFERRED_OUT_SERVICE','end','نقل خدمات خارج المؤسسة','Service transferred out'), ('DECEASED','end','وفاة','Deceased'),
  ('ISSUED_IN_ERROR','cancel','صدر بالخطأ','Issued in error'), ('DUPLICATE_PERSON','cancel','تكرار ملف الشخص','Duplicate person'),
  ('ADMISSION_REVOKED','cancel','إلغاء القبول قبل المباشرة','Admission revoked'),
  ('NO_SHOW','cancel','عدم المباشرة أو عدم إكمال التسجيل','No show'), ('LEGAL_ORDER','cancel','قرار إداري أو قضائي','Legal order'),
  ('PASSED','event','نجاح','Passed'), ('FAILED','event','رسوب','Failed'), ('REPEAT_STAGE','event','إعادة مرحلة','Repeat stage'),
  ('INTERNAL_TRANSFER','event','انتقال داخلي بين الأقسام أو الكليات','Internal transfer'),
  ('SHIFT_CHANGE','event','تغيير نوع الدراسة','Shift change'), ('POSTPONED','event','تأجيل','Postponed'),
  ('INTERRUPTED','event','انقطاع','Interrupted'), ('RESUMED','event','مباشرة بعد تأجيل أو انقطاع','Resumed'),
  ('UNIT_TRANSFER','event','نقل وظيفي داخلي','Unit transfer'), ('POSITION_CHANGE','event','تغيير منصب','Position change'),
  ('RANK_CHANGE','event','ترقية علمية','Academic rank change'), ('ISSUED','event','إصدار الرقم','Number issued'),
  ('CANCELLED','event','إلغاء الرقم','Number cancelled')
on conflict (code) do nothing;

create table if not exists numbering_settings (key text primary key, value jsonb not null);
insert into numbering_settings values ('capacity_warnings', '[0.7, 0.9]'), ('record_seq_max', '99999') on conflict (key) do nothing;

-- ---------- people: the stable internal identity ----------
create sequence if not exists person_display_seq;
alter table persons add column if not exists display_code text unique default ('P-' || lpad(nextval('person_display_seq')::text, 6, '0'));
alter table persons add column if not exists institution_code char(3) references institutions(code);
alter table persons add column if not exists full_name_en text;
alter table persons add column if not exists mother_name text check (mother_name is null or length(mother_name) <= 120);
alter table persons add column if not exists birth_date date;
alter table persons add column if not exists gender text check (gender is null or gender in ('m','f'));
alter table persons add column if not exists life_status text not null default 'active' check (life_status in ('active','deceased','merged'));
alter table persons add column if not exists merged_into uuid references persons(id);
update persons p set institution_code = coalesce(
    (select s.institution_code from students s where s.person_id = p.id),
    (select t.institution_code from teachers t where t.person_id = p.id),
    (select r.scope_code::char(3) from role_assignments r where r.person_id = p.id and r.scope_type = 'university'
       and r.role <> 'platform_owner' order by r.granted_at limit 1))
  where p.institution_code is null;

-- ---------- organisational units (colleges, institutes, centers, departments, administrative units) ----------
create table if not exists org_units (
  id               uuid primary key default gen_random_uuid(),
  institution_code char(3) not null references institutions(code),
  parent_id        uuid references org_units(id),
  kind             text not null check (kind in ('presidency','college','institute','center','department','admin_unit')),
  code             text not null check (code ~ '^[A-Za-z0-9-]{1,20}$'),
  name_ar          text not null check (length(trim(name_ar)) between 2 and 200),
  name_en          text,
  valid_from       date not null default current_date,
  valid_to         date check (valid_to is null or valid_to >= valid_from),
  legacy_faculty   char(2),
  legacy_department uuid,
  unique (institution_code, code)
);
create index if not exists org_units_parent_idx on org_units(parent_id);
-- copy the current structure (presidency, faculties, departments)
insert into org_units(institution_code, kind, code, name_ar)
  select code, 'presidency', '00', 'رئاسة المؤسسة' from institutions on conflict do nothing;
insert into org_units(institution_code, parent_id, kind, code, name_ar, legacy_faculty)
  select f.institution_code, (select id from org_units u where u.institution_code = f.institution_code and u.code = '00'),
         f.kind, f.code, f.name, f.code from faculties f on conflict do nothing;
insert into org_units(institution_code, parent_id, kind, code, name_ar, legacy_department)
  select d.institution_code, (select id from org_units u where u.institution_code = d.institution_code and u.code = d.faculty_code),
         'department', d.faculty_code || '-' || substr(replace(d.id::text, '-', ''), 1, 6), d.name, d.id from departments d
  on conflict do nothing;

create table if not exists programs (
  id               uuid primary key default gen_random_uuid(),
  institution_code char(3) not null references institutions(code),
  unit_id          uuid not null references org_units(id),
  department_id    uuid references org_units(id),
  name_ar          text not null,
  name_en          text,
  degree           text not null check (degree in ('technical_diploma','bachelor','higher_diploma','master','phd')),
  active           boolean not null default true
);

-- ---------- decisions (administrative orders) ----------
create table if not exists decisions (
  id               uuid primary key default gen_random_uuid(),
  institution_code char(3) not null references institutions(code),
  kind             text not null check (kind in ('admission','readmission','transfer','dismissal','withdrawal','graduation',
                     'appointment','assignment','termination','cancellation','other')),
  number           text check (number is null or length(number) <= 60),
  decided_on       date not null default current_date,
  summary          text check (summary is null or length(summary) <= 2000),
  created_by       uuid references persons(id) default current_person_id(),
  created_at       timestamptz not null default now()
);

-- ---------- record numbers ----------
create table if not exists record_counters (
  institution_code char(3) not null references institutions(code),
  issue_year       smallint not null check (issue_year between 2000 and 2999),
  category         smallint not null references record_categories(code),
  last_seq         int not null default 0 check (last_seq between 0 and 99999),
  warned_70        timestamptz,
  warned_90        timestamptz,
  primary key (institution_code, issue_year, category)
);

create table if not exists admissions (
  id               uuid primary key default gen_random_uuid(),
  institution_code char(3) not null references institutions(code),
  person_id        uuid not null references persons(id),
  program_id       uuid references programs(id),
  channel          text not null check (channel in ('central','parallel','evening','postgraduate','transfer_in','other')),
  academic_year    text check (academic_year ~ '^[0-9]{4}-[0-9]{4}$'),
  status           text not null default 'accepted' check (status in ('applied','accepted','rejected','withdrawn','enrolled')),
  decision_id      uuid references decisions(id),
  created_by       uuid references persons(id) default current_person_id(),
  created_at       timestamptz not null default now()
);

create table if not exists person_records (
  id                 uuid primary key default gen_random_uuid(),
  person_id          uuid not null references persons(id),
  institution_code   char(3) not null references institutions(code),
  issue_year         smallint not null,
  category           smallint not null references record_categories(code),
  seq                int not null check (seq between 1 and 99999),
  record_number      char(11) not null check (record_number ~ '^[0-9]{11}$'),
  full_number        char(18) not null unique check (damm_valid(full_number)),
  status             text not null default 'active' check (status in ('active','suspended','ended','cancelled')),
  issue_reason       text not null references record_reasons(code),
  end_reason         text references record_reasons(code),
  previous_record_id uuid references person_records(id),
  admission_id       uuid references admissions(id),
  program_id         uuid references programs(id),
  decision_id        uuid references decisions(id),
  started_on         date not null default current_date,
  ended_on           date,
  issued_by          uuid references persons(id),
  issued_at          timestamptz not null default now(),
  cancelled_by       uuid references persons(id),
  cancelled_at       timestamptz,
  cancel_reason      text references record_reasons(code),
  unique (institution_code, issue_year, category, seq),
  check (substr(full_number, 8, 11) = record_number),
  check (substr(record_number, 1, 4)::int = issue_year and substr(record_number, 5, 1)::int = category
         and substr(record_number, 6, 5)::int = seq)
);
create index if not exists person_records_person_idx on person_records(person_id);
create index if not exists person_records_inst_idx on person_records(institution_code, category, status);
-- one current student record per person, institution and program
create unique index if not exists person_records_one_active_program on person_records(person_id, institution_code, program_id)
  where category = 1 and status in ('active','suspended') and program_id is not null;
alter table admissions add column if not exists record_id uuid references person_records(id);

-- ---------- affiliations and history ----------
create table if not exists academic_enrollments (
  id               uuid primary key default gen_random_uuid(),
  institution_code char(3) not null references institutions(code),
  record_id        uuid not null references person_records(id),
  unit_id          uuid not null references org_units(id),
  department_id    uuid references org_units(id),
  program_id       uuid references programs(id),
  degree           text not null default 'bachelor' check (degree in ('technical_diploma','bachelor','higher_diploma','master','phd')),
  shift            text not null default 'morning' check (shift in ('morning','evening')),
  stage            smallint check (stage between 1 and 7),
  academic_year    text check (academic_year ~ '^[0-9]{4}-[0-9]{4}$'),
  valid_from       date not null default current_date,
  valid_to         date check (valid_to is null or valid_to >= valid_from),
  decision_id      uuid references decisions(id),
  created_by       uuid references persons(id) default current_person_id(),
  created_at       timestamptz not null default now()
);
create unique index if not exists academic_enrollments_current on academic_enrollments(record_id) where valid_to is null;

create table if not exists employment_assignments (
  id               uuid primary key default gen_random_uuid(),
  institution_code char(3) not null references institutions(code),
  record_id        uuid not null references person_records(id),
  unit_id          uuid not null references org_units(id),
  job_title        text not null check (length(trim(job_title)) between 2 and 120),
  academic_rank    text check (academic_rank is null or academic_rank in
                     ('assistant_lecturer','lecturer','assistant_professor','professor')),
  position         text check (position is null or length(position) <= 120),
  contract_type    text not null default 'permanent' check (contract_type in ('permanent','contract','external','secondment')),
  valid_from       date not null default current_date,
  valid_to         date check (valid_to is null or valid_to >= valid_from),
  decision_id      uuid references decisions(id),
  created_by       uuid references persons(id) default current_person_id(),
  created_at       timestamptz not null default now()
);

create table if not exists record_status_events (
  id               bigint generated always as identity primary key,
  institution_code char(3) not null references institutions(code),
  record_id        uuid not null references person_records(id),
  from_status      text,
  to_status        text not null,
  event            text not null references record_reasons(code),
  note             text check (note is null or length(note) <= 2000),
  decision_id      uuid references decisions(id),
  effective_on     date not null default current_date,
  created_by       uuid references persons(id) default current_person_id(),
  created_at       timestamptz not null default now()
);
create index if not exists record_status_events_record_idx on record_status_events(record_id, created_at);

-- ---------- append-only audit trail ----------
create table if not exists audit_events (
  id               bigint generated always as identity primary key,
  institution_code char(3),
  actor_id         uuid default current_person_id(),
  at               timestamptz not null default now(),
  action           text not null,
  table_name       text,
  row_id           text,
  before           jsonb,
  after            jsonb,
  reason           text
);
create index if not exists audit_events_inst_idx on audit_events(institution_code, at desc);
