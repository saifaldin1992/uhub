-- uhub: university schema (PostgreSQL / Supabase compatible)
-- Unified student / staff numbers are INTERNAL to the app (not government numbers).
-- Format (16 digits, stored as text):
--   Student: YYYY | GG | UUU | FF | SSSS | C     first digit 0-8
--   Staff:   9YYYY | GG | UUU | FF | SSS | C     first digit 9
--   YYYY enrollment/hire year, GG governorate, UUU university code,
--   FF faculty code, SSSS/SSS sequence inside (year, university, faculty), C Luhn check digit

create extension if not exists pgcrypto;

-- ---------- number helpers ----------
create or replace function luhn_check(p text) returns int
language plpgsql immutable as $$
declare s int := 0; d int; dbl boolean := true; i int;
begin
  for i in reverse length(p)..1 loop
    d := substr(p, i, 1)::int;
    if dbl then d := d * 2; if d > 9 then d := d - 9; end if; end if;
    s := s + d; dbl := not dbl;
  end loop;
  return (10 - s % 10) % 10;
end $$;

create or replace function is_valid_uid(u text) returns boolean
language sql immutable as $$
  select u ~ '^[0-9]{16}$'
     and luhn_check(substr(u, 1, 15)) = substr(u, 16, 1)::int
$$;

-- ---------- organisation ----------
create table institutions (
  code        char(3) primary key,                 -- UUU
  name        text not null,
  gov         char(2) not null,                    -- GG (Iraqi governorate code)
  type        text not null default 'university'
              check (type in ('university','institute','college','school')),
  created_at  timestamptz not null default now()
);

create table faculties (
  institution_code char(3) not null references institutions(code) on delete cascade,
  code            char(2) not null,                -- FF
  name            text not null,
  primary key (institution_code, code)
);

create table departments (
  institution_code char(3) not null,
  faculty_code    char(2) not null,
  id              uuid primary key default gen_random_uuid(),
  name            text not null,
  foreign key (institution_code, faculty_code) references faculties(institution_code, code) on delete cascade
);

-- ---------- people ----------
create table persons (
  id            uuid primary key default gen_random_uuid(),
  uid           char(16) not null unique,          -- unified number (identifier, not a secret)
  full_name     text not null,
  email         text unique,
  phone         text,
  password_hash text not null,                     -- bcrypt/argon2 via auth provider, never plain text
  is_active     boolean not null default true,
  created_at    timestamptz not null default now(),
  constraint uid_valid check (is_valid_uid(uid))
);

create table students (
  person_id        uuid primary key references persons(id) on delete cascade,
  institution_code  char(3) not null references institutions(code),
  faculty_code     char(2) not null,
  department_id    uuid references departments(id),
  enrollment_year  int not null,
  level            int not null default 1,
  grade            int,                             -- school grade (schools only)
  status           text not null default 'active' check (status in ('active','suspended','graduated','withdrawn')),
  foreign key (institution_code, faculty_code) references faculties(institution_code, code)
);

create table teachers (
  person_id        uuid primary key references persons(id) on delete cascade,
  institution_code  char(3) not null references institutions(code),
  faculty_code     char(2) not null,
  hire_year        int not null,
  permissions      text[] not null default '{}',    -- grades, attendance, assignments, announcements, exams
  foreign key (institution_code, faculty_code) references faculties(institution_code, code)
);

-- ---------- roles (permissions are granted by role + scope, never by number alone) ----------
create table roles (
  name text primary key,                           -- student, teacher, registrar, dean, university_admin, ...
  description text
);
insert into roles(name, description) values
  ('student','Student'),('teacher','Teacher'),('registrar','Registration office'),
  ('dean','Faculty dean'),('university_admin','University administrator')
on conflict do nothing;

create table role_assignments (
  id           uuid primary key default gen_random_uuid(),
  person_id    uuid not null references persons(id) on delete cascade,
  role         text not null references roles(name),
  scope_type   text not null check (scope_type in ('university','faculty','department','course')),
  scope_code   text not null,                      -- university code, faculty key, department id or course id
  granted_by   uuid references persons(id),
  granted_at   timestamptz not null default now(),
  revoked_at   timestamptz,
  unique (person_id, role, scope_type, scope_code)
);

-- ---------- number sequences ----------
create table id_counters (
  year            int  not null,
  institution_code char(3) not null references institutions(code),
  faculty_code    char(2) not null,
  kind            text not null check (kind in ('student','staff')),
  last_seq        int  not null default 0,
  primary key (year, institution_code, faculty_code, kind)
);

create or replace function next_uid(p_kind text, p_year int, p_gov char, p_uni char, p_fac char)
returns char(16) language plpgsql as $$
declare seq int; payload text;
begin
  insert into id_counters(year, institution_code, faculty_code, kind, last_seq)
  values (p_year, p_uni, p_fac, p_kind, 1)
  on conflict (year, institution_code, faculty_code, kind)
  do update set last_seq = id_counters.last_seq + 1
  returning last_seq into seq;

  if p_kind = 'student' then
    payload := p_year::text || p_gov || p_uni || p_fac || lpad(seq::text, 4, '0');
  else
    payload := '9' || p_year::text || p_gov || p_uni || p_fac || lpad(seq::text, 3, '0');
  end if;
  return payload || luhn_check(payload)::text;
end $$;

-- ---------- academic ----------
create table courses (
  id              uuid primary key default gen_random_uuid(),
  institution_code char(3) not null references institutions(code),
  faculty_code    char(2) not null,
  code            text not null,
  name            text not null,
  credits         int not null default 3,
  teacher_id      uuid references persons(id),
  unique (institution_code, code),
  foreign key (institution_code, faculty_code) references faculties(institution_code, code)
);

create table class_meetings (
  id          uuid primary key default gen_random_uuid(),
  course_id   uuid not null references courses(id) on delete cascade,
  day_of_week smallint not null check (day_of_week between 0 and 6),  -- 0 = Sunday
  start_time  time not null,
  end_time    time not null,
  room        text
);

create table enrollments (
  student_id  uuid not null references students(person_id) on delete cascade,
  course_id   uuid not null references courses(id) on delete cascade,
  semester    text not null,                       -- e.g. 2026-1
  primary key (student_id, course_id, semester)
);

create table grades (
  student_id  uuid not null,
  course_id   uuid not null,
  semester    text not null,
  score       numeric(5,2) check (score between 0 and 100),
  published   boolean not null default false,
  primary key (student_id, course_id, semester),
  foreign key (student_id, course_id, semester) references enrollments(student_id, course_id, semester) on delete cascade
);

create table attendance (
  id          bigint generated always as identity primary key,
  student_id  uuid not null,
  course_id   uuid not null references courses(id) on delete cascade,
  on_date     date not null,
  status      text not null check (status in ('present','absent','excused')),
  recorded_by uuid references persons(id),
  recorded_at timestamptz not null default now()
);

create table exams (
  id          uuid primary key default gen_random_uuid(),
  course_id   uuid not null references courses(id) on delete cascade,
  exam_date   date not null,
  start_time  time not null,
  room        text
);

create table announcements (
  id              uuid primary key default gen_random_uuid(),
  institution_code char(3) not null references institutions(code),
  author_id       uuid references persons(id),
  title           text not null,
  body            text,
  created_at      timestamptz not null default now()
);

-- ---------- audit ----------
create table audit_log (
  id         bigint generated always as identity primary key,
  actor_id   uuid references persons(id),
  action     text not null,                        -- e.g. role.grant, grade.publish
  target     text,
  details    jsonb,
  at         timestamptz not null default now()
);

-- ---------- row level security (Supabase) ----------
alter table persons enable row level security;
alter table students enable row level security;
alter table grades enable row level security;
alter table attendance enable row level security;

-- a student reads only their own published grades
create policy student_reads_own_grades on grades for select
  using (student_id = auth.uid() and published);

-- a student reads only their own profile
create policy student_reads_own_person on persons for select
  using (id = auth.uid());

-- Teacher/registrar/dean/admin policies are added per scope (faculty, course) after
-- the role_assignments are in place; they must not be granted from client code.
