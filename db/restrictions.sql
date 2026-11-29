-- uhub: per-person restrictions, capability denials, user notices, appeals
-- Apply LAST (after security.sql, profile-access.sql, platform-owner.sql, accounts.sql).
--
-- Levels for a student or teacher:
--   normal   no restriction
--   limited  the capabilities listed in person_capability_denials are denied; everything else works
--   blocked  the person cannot use the system at all (they still see a notice and can appeal)
--
-- Capabilities:
--   view_grades, edit_profile, report                      (student-facing)
--   grades, attendance, assignments, announcements, exams  (teacher-facing: reduces a teacher's permissions)

-- ---------- tables ----------
alter table persons add column if not exists restriction text not null default 'normal'
  check (restriction in ('normal','limited','blocked'));

create table if not exists person_capability_denials (
  person_id   uuid not null references persons(id) on delete cascade,
  capability  text not null check (capability in ('view_grades','edit_profile','report','grades','attendance','assignments','announcements','exams')),
  set_by      uuid references persons(id),
  set_at      timestamptz not null default now(),
  primary key (person_id, capability)
);

create table if not exists person_restriction_log (        -- internal, append-only, with the reason
  id          bigint generated always as identity primary key,
  person_id   uuid not null references persons(id),
  institution_code char(3) not null,
  event       text not null,                              -- restriction.set / denial.set / denial.lifted / appeal.decided
  detail      text not null,
  set_by      uuid references persons(id),
  at          timestamptz not null default now()
);

create table if not exists restriction_appeals (
  id          uuid primary key default gen_random_uuid(),
  person_id   uuid not null references persons(id),
  message     text not null check (length(message) between 10 and 2000),
  status      text not null default 'pending' check (status in ('pending','accepted','rejected')),
  decided_by  uuid references persons(id),
  decided_at  timestamptz,
  created_at  timestamptz not null default now()
);

-- ---------- helpers ----------
-- the user's own person id, even when blocked this returns NULL (blocked = no access)
create or replace function current_person_id() returns uuid
language sql stable security definer set search_path = public as $$
  select p.id from persons p
  where p.auth_user_id = auth.uid() and p.is_active and p.restriction <> 'blocked'
    and not exists (
      select 1 from institutions i
      where i.status = 'suspended' and (
            i.code in (select institution_code from students where person_id = p.id)
         or i.code in (select institution_code from teachers where person_id = p.id)
         or i.code in (select scope_code from role_assignments ra
                       where ra.person_id = p.id and ra.scope_type = 'university' and ra.revoked_at is null)))
$$;

-- is the current user allowed this capability?
create or replace function has_capability(p_cap text) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from persons p where p.id = current_person_id() and (
           p.restriction = 'normal'
        or (p.restriction = 'limited' and not exists (
              select 1 from person_capability_denials d where d.person_id = p.id and d.capability = p_cap))))
$$;

create or replace function teacher_can(p_course uuid, p_perm text) returns boolean
language sql stable security definer set search_path = public as $$
  select teaches(p_course)
     and exists (select 1 from teachers t where t.person_id = current_person_id() and p_perm = any(t.permissions))
     and has_capability(p_perm)
     and institution_status((select c.institution_code from courses c where c.id = p_course)) = 'active'
$$;

-- institution of a student or teacher (NULL for others)
create or replace function person_institution(p uuid) returns char
language sql stable security definer set search_path = public as $$
  select coalesce((select institution_code from students where person_id = p),
                  (select institution_code from teachers where person_id = p))
$$;

-- only the university admin of this person's institution may restrict or appeal-decide
create or replace function admin_of_person(p uuid) returns char
language plpgsql stable security definer set search_path = public as $$
declare inst char(3) := person_institution(p);
begin
  if inst is null then raise exception 'person is not a student or teacher'; end if;
  if not has_role('university_admin', inst) then raise exception 'only the university admin can do this'; end if;
  return inst;
end $$;

-- ---------- admin actions (each one is logged with its reason) ----------
create or replace function set_person_restriction(p_person uuid, p_level text, p_reason text)
returns void language plpgsql security definer set search_path = public as $$
declare inst char(3);
begin
  inst := admin_of_person(p_person);
  if p_person = current_person_id() then raise exception 'you cannot restrict yourself'; end if;
  if p_level not in ('normal','limited','blocked') then raise exception 'unknown level'; end if;
  if coalesce(length(trim(p_reason)),0) < 5 then raise exception 'a reason is required'; end if;
  update persons set restriction = p_level where id = p_person;
  if p_level = 'normal' then delete from person_capability_denials where person_id = p_person; end if;
  insert into person_restriction_log(person_id, institution_code, event, detail, set_by)
    values (p_person, inst, 'restriction.set', p_level || ': ' || p_reason, current_person_id());
  perform log_audit('person.restriction_changed', p_person::text, jsonb_build_object('level', p_level), inst);
end $$;

create or replace function set_capability_denial(p_person uuid, p_cap text, p_denied boolean, p_reason text)
returns void language plpgsql security definer set search_path = public as $$
declare inst char(3);
begin
  inst := admin_of_person(p_person);
  if coalesce(length(trim(p_reason)),0) < 5 then raise exception 'a reason is required'; end if;
  if p_denied then
    insert into person_capability_denials(person_id, capability, set_by) values (p_person, p_cap, current_person_id())
      on conflict (person_id, capability) do nothing;
    -- a denial only takes effect for a 'limited' person, so a denial makes the person limited
    update persons set restriction = 'limited' where id = p_person and restriction = 'normal';
  else
    delete from person_capability_denials where person_id = p_person and capability = p_cap;
    -- no denials left: the person is back to normal
    update persons set restriction = 'normal' where id = p_person and restriction = 'limited'
      and not exists (select 1 from person_capability_denials d where d.person_id = p_person);
  end if;
  insert into person_restriction_log(person_id, institution_code, event, detail, set_by)
    values (p_person, inst, case when p_denied then 'denial.set' else 'denial.lifted' end, p_cap || ': ' || p_reason, current_person_id());
  perform log_audit('person.capability_changed', p_person::text, jsonb_build_object('capability', p_cap, 'denied', p_denied), inst);
end $$;

-- every change to a teacher's permission list is audited (who, when, old and new values)
create or replace function audit_teacher_permissions() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.permissions is distinct from old.permissions then
    perform log_audit('teacher.permissions_changed', new.person_id::text,
      jsonb_build_object('old', old.permissions, 'new', new.permissions), new.institution_code);
  end if;
  return new;
end $$;
drop trigger if exists teachers_perm_audit on teachers;
create trigger teachers_perm_audit after update of permissions on teachers
  for each row execute function audit_teacher_permissions();

-- ---------- notices and appeals (work even when the person is blocked) ----------
create or replace function my_restriction()
returns table(level text, message text, denied text[])
language sql stable security definer set search_path = public as $$
  select p.restriction,
    case p.restriction
      when 'blocked' then 'حسابك موقوف حالياً. راجع مكتب القبول في جامعتك، ويمكنك تقديم اعتراض.'
      when 'limited' then 'بعض الخدمات مقيّدة على حسابك. راجع مكتب القبول، ويمكنك تقديم اعتراض.'
      else null end,
    case when p.restriction = 'normal' then null else
      array(select d.capability from person_capability_denials d where d.person_id = p.id) end
  from persons p where p.auth_user_id = auth.uid() and p.restriction <> 'normal'
$$;

create or replace function submit_appeal(p_message text) returns uuid
language plpgsql security definer set search_path = public as $$
declare pid uuid; id uuid;
begin
  select p.id into pid from persons p where p.auth_user_id = auth.uid() and p.restriction <> 'normal';
  if pid is null then raise exception 'there is no restriction on this account'; end if;
  insert into restriction_appeals(person_id, message) values (pid, p_message) returning restriction_appeals.id into id;
  return id;
end $$;

create or replace function decide_appeal(p_appeal uuid, p_accept boolean) returns void
language plpgsql security definer set search_path = public as $$
declare a restriction_appeals; inst char(3);
begin
  select * into a from restriction_appeals where id = p_appeal for update;
  if not found then raise exception 'appeal not found'; end if;
  if a.status <> 'pending' then raise exception 'appeal already decided'; end if;
  inst := admin_of_person(a.person_id);
  update restriction_appeals set status = case when p_accept then 'accepted' else 'rejected' end,
    decided_by = current_person_id(), decided_at = now() where id = p_appeal;
  if p_accept then
    update persons set restriction = 'normal' where id = a.person_id;
    delete from person_capability_denials where person_id = a.person_id;
  end if;
  insert into person_restriction_log(person_id, institution_code, event, detail, set_by)
    values (a.person_id, inst, 'appeal.decided', case when p_accept then 'accepted' else 'rejected' end, current_person_id());
  perform log_audit('person.appeal_decided', p_appeal::text, jsonb_build_object('accepted', p_accept), inst);
end $$;

-- ---------- policies on existing tables ----------
drop policy if exists grades_select on grades;
create policy grades_select on grades for select using (
  (student_id = current_person_id() and published and has_capability('view_grades')) or teaches(course_id)
  or exists (select 1 from courses c where c.id = course_id and (has_role('university_admin', c.institution_code) or has_role('registrar', c.institution_code))));

drop policy if exists persons_update_self on persons;
create policy persons_update_self on persons for update
  using (id = current_person_id() and has_capability('edit_profile'))
  with check (id = current_person_id() and has_capability('edit_profile'));

drop policy if exists rep_insert on safety_reports;
create policy rep_insert on safety_reports for insert with check (
  reporter_id = current_person_id() and member_institution(institution_code) and has_capability('report'));

-- ---------- RLS and grants for the new tables (writes only through the functions above) ----------
alter table person_capability_denials enable row level security;
alter table person_restriction_log enable row level security;
alter table restriction_appeals enable row level security;
revoke insert, update, delete on person_capability_denials, person_restriction_log, restriction_appeals from authenticated;
revoke all on person_restriction_log from authenticated;
grant select on person_capability_denials, restriction_appeals, person_restriction_log to authenticated;

-- true if the current user is the university admin of this person's institution (never raises)
create or replace function is_admin_of(p uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select has_role('university_admin', person_institution(p))
$$;

create policy denials_select on person_capability_denials for select using (
  person_id = current_person_id() or is_admin_of(person_id));
create policy appeals_select on restriction_appeals for select using (
  person_id = current_person_id() or is_admin_of(person_id));
create policy restr_log_select on person_restriction_log for select using (is_admin_of(person_id));
