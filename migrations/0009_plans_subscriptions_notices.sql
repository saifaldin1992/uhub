-- uhub 0009: plans, institution subscriptions with enforced limits, institution contact details,
-- platform notices. Everything here is managed by the platform owner only.

-- ---------- institution contact details ----------
alter table institutions add column if not exists contact_name  text;
alter table institutions add column if not exists contact_email text;
alter table institutions add column if not exists contact_phone text;

-- ---------- plans ----------
create table if not exists plans (
  code          text primary key check (code ~ '^[a-z0-9_-]{2,30}$'),
  name          text not null,
  max_students  int check (max_students is null or max_students >= 0),   -- null = unlimited
  max_teachers  int check (max_teachers is null or max_teachers >= 0),
  price_iqd     numeric(14,0) check (price_iqd is null or price_iqd >= 0),  -- per year; null = by agreement
  active        boolean not null default true,
  created_at    timestamptz not null default now()
);
insert into plans(code, name, max_students, max_teachers, price_iqd) values
  ('trial',      'تجريبية',  200,   20,   0),
  ('basic',      'أساسية',   2000,  150,  null),
  ('standard',   'قياسية',   10000, 600,  null),
  ('enterprise', 'مؤسسية',   null,  null, null)
on conflict (code) do nothing;

-- ---------- subscriptions (one per institution) ----------
create table if not exists subscriptions (
  institution_code char(3) primary key references institutions(code) on delete cascade,
  plan_code   text not null references plans(code),
  status      text not null default 'trial' check (status in ('trial','active','past_due','cancelled')),
  starts_on   date not null default current_date,
  ends_on     date,
  notes       text,
  updated_by  uuid references persons(id),
  updated_at  timestamptz not null default now(),
  check (ends_on is null or ends_on >= starts_on)
);

-- ---------- platform notices ----------
create table if not exists platform_notices (
  id          uuid primary key default gen_random_uuid(),
  title       text not null check (length(trim(title)) between 3 and 200),
  body        text not null check (length(trim(body)) between 3 and 5000),
  audience    text not null default 'admins' check (audience in ('admins','all')),
  created_by  uuid references persons(id),
  created_at  timestamptz not null default now()
);

-- ---------- RLS ----------
alter table plans enable row level security;
alter table subscriptions enable row level security;
alter table platform_notices enable row level security;
revoke all on plans, subscriptions, platform_notices from anon, authenticated;
grant select on plans, subscriptions, platform_notices to authenticated;
grant all on plans, subscriptions, platform_notices to service_role;

create policy plans_select on plans for select to authenticated using (true);
create policy subs_select on subscriptions for select to authenticated
  using (is_platform_owner() or has_role('university_admin', institution_code));
create policy notices_select on platform_notices for select to authenticated using (
  is_platform_owner() or audience = 'all'
  or exists (select 1 from role_assignments ra where ra.person_id = current_person_id()
               and ra.role = 'university_admin' and ra.revoked_at is null));

-- ---------- owner functions ----------
create or replace function owner_upsert_plan(p_code text, p_name text, p_max_students int, p_max_teachers int, p_price numeric, p_active boolean)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not is_platform_owner() then raise exception 'only the platform owner can manage plans'; end if;
  if coalesce(length(trim(p_name)), 0) < 2 then raise exception 'plan name is required'; end if;
  insert into plans(code, name, max_students, max_teachers, price_iqd, active)
  values (p_code, trim(p_name), p_max_students, p_max_teachers, p_price, coalesce(p_active, true))
  on conflict (code) do update set name = excluded.name, max_students = excluded.max_students,
    max_teachers = excluded.max_teachers, price_iqd = excluded.price_iqd, active = excluded.active;
  perform log_audit('platform.plan_changed', p_code,
    jsonb_build_object('name', trim(p_name), 'max_students', p_max_students, 'max_teachers', p_max_teachers, 'price_iqd', p_price), null);
end $$;

create or replace function owner_set_subscription(p_code char, p_plan text, p_status text, p_starts date, p_ends date, p_notes text)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not is_platform_owner() then raise exception 'only the platform owner can manage subscriptions'; end if;
  if not exists (select 1 from institutions where code = p_code) then raise exception 'institution not found'; end if;
  if not exists (select 1 from plans where code = p_plan) then raise exception 'plan not found'; end if;
  insert into subscriptions(institution_code, plan_code, status, starts_on, ends_on, notes, updated_by, updated_at)
  values (p_code, p_plan, p_status, coalesce(p_starts, current_date), p_ends, nullif(trim(p_notes), ''), current_person_id(), now())
  on conflict (institution_code) do update set plan_code = excluded.plan_code, status = excluded.status,
    starts_on = excluded.starts_on, ends_on = excluded.ends_on, notes = excluded.notes,
    updated_by = excluded.updated_by, updated_at = now();
  perform log_audit('institution.subscription_changed', p_code,
    jsonb_build_object('plan', p_plan, 'status', p_status, 'ends_on', p_ends), p_code);
end $$;

create or replace function owner_update_institution(p_code char, p_name text, p_contact_name text, p_contact_email text, p_contact_phone text)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not is_platform_owner() then raise exception 'only the platform owner can edit institutions'; end if;
  if coalesce(length(trim(p_name)), 0) < 3 then raise exception 'institution name is required'; end if;
  if p_contact_email is not null and p_contact_email <> '' and p_contact_email !~* '^[^@\s]+@[^@\s]+\.[^@\s]+$' then
    raise exception 'invalid e-mail'; end if;
  update institutions set name = trim(p_name), contact_name = nullif(trim(p_contact_name), ''),
    contact_email = nullif(trim(p_contact_email), ''), contact_phone = nullif(trim(p_contact_phone), '')
  where code = p_code;
  if not found then raise exception 'institution not found'; end if;
  perform log_audit('institution.updated', p_code, jsonb_build_object('name', trim(p_name)), p_code);
end $$;

create or replace function owner_post_notice(p_title text, p_body text, p_audience text)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not is_platform_owner() then raise exception 'only the platform owner can post platform notices'; end if;
  insert into platform_notices(title, body, audience, created_by) values (trim(p_title), trim(p_body), p_audience, current_person_id());
  perform log_audit('platform.notice_posted', null, jsonb_build_object('title', trim(p_title), 'audience', p_audience), null);
end $$;

-- the overview now includes the subscription and plan limits (still counts only)
drop function if exists owner_overview();
create function owner_overview()
returns table(code char(3), name text, gov char(2), type text, status text, created_at timestamptz,
              students bigint, teachers bigint, admins bigint,
              contact_name text, contact_email text, contact_phone text,
              plan_code text, plan_name text, sub_status text, starts_on date, ends_on date, sub_notes text,
              max_students int, max_teachers int)
language plpgsql stable security definer set search_path = public as $$
begin
  if not is_platform_owner() then raise exception 'only the platform owner can view the overview'; end if;
  return query
    select i.code, i.name, i.gov, i.type, i.status, i.created_at,
      (select count(*) from students s where s.institution_code = i.code),
      (select count(*) from teachers t where t.institution_code = i.code),
      (select count(*) from role_assignments ra where ra.scope_type = 'university' and ra.scope_code = i.code
         and ra.role = 'university_admin' and ra.revoked_at is null),
      i.contact_name, i.contact_email, i.contact_phone,
      sub.plan_code, p.name, sub.status, sub.starts_on, sub.ends_on, sub.notes, p.max_students, p.max_teachers
    from institutions i
    left join subscriptions sub on sub.institution_code = i.code
    left join plans p on p.code = sub.plan_code
    order by i.code;
end $$;

-- approving a join request also copies the contact details and starts a 30-day trial
create or replace function approve_institution_request(p_request uuid, p_code char)
returns void language plpgsql security definer set search_path = public as $$
declare r institution_requests;
begin
  if not is_platform_owner() then raise exception 'only the platform owner can decide requests'; end if;
  select * into r from institution_requests where id = p_request for update;
  if not found then raise exception 'request not found'; end if;
  if r.status <> 'pending' then raise exception 'request already decided'; end if;
  perform create_institution(p_code, r.institution_name, r.gov, r.type);
  update institutions set contact_name = r.contact_name, contact_email = r.contact_email, contact_phone = r.contact_phone
    where code = p_code;
  insert into subscriptions(institution_code, plan_code, status, starts_on, ends_on, notes, updated_by)
    values (p_code, 'trial', 'trial', current_date, current_date + 30, 'فترة تجريبية بعد قبول طلب الانضمام', current_person_id())
    on conflict (institution_code) do nothing;
  update institution_requests set status = 'approved', decided_by = current_person_id(), decided_at = now(),
    institution_code = p_code where id = p_request;
  perform log_audit('institution.request_approved', p_code, jsonb_build_object('name', r.institution_name), p_code);
end $$;

-- ---------- enforce plan limits on new students and teachers ----------
create or replace function enforce_plan_limits() returns trigger
language plpgsql security definer set search_path = public as $$
declare lim int; cnt bigint;
begin
  if tg_table_name = 'students' then
    select p.max_students into lim from subscriptions s join plans p on p.code = s.plan_code where s.institution_code = new.institution_code;
    select count(*) into cnt from students where institution_code = new.institution_code;
  else
    select p.max_teachers into lim from subscriptions s join plans p on p.code = s.plan_code where s.institution_code = new.institution_code;
    select count(*) into cnt from teachers where institution_code = new.institution_code;
  end if;
  if lim is not null and cnt >= lim then
    raise exception 'plan limit reached for institution % (% of %)', new.institution_code, cnt, lim;
  end if;
  return new;
end $$;
drop trigger if exists students_plan_limit on students;
create trigger students_plan_limit before insert on students for each row execute function enforce_plan_limits();
drop trigger if exists teachers_plan_limit on teachers;
create trigger teachers_plan_limit before insert on teachers for each row execute function enforce_plan_limits();

-- ---------- execution rights ----------
revoke execute on function owner_upsert_plan(text, text, int, int, numeric, boolean),
  owner_set_subscription(char, text, text, date, date, text),
  owner_update_institution(char, text, text, text, text),
  owner_post_notice(text, text, text), owner_overview(), enforce_plan_limits() from public, anon;
grant execute on function owner_upsert_plan(text, text, int, int, numeric, boolean),
  owner_set_subscription(char, text, text, date, date, text),
  owner_update_institution(char, text, text, text, text),
  owner_post_notice(text, text, text), owner_overview() to authenticated;
grant execute on all functions in schema public to service_role;
