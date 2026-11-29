-- uhub: platform owner powers (apply AFTER security.sql and profile-access.sql)
--   Platform owner CAN:  see the list of institutions and their status, suspend or restrict an institution,
--                        read platform-level audit entries (institution.*, platform.*, import.*).
--   Platform owner CANNOT: read any student, teacher, grade, attendance, message, or anything the
--                        institution adds for its people.
--
-- Institution status:
--   active      normal use
--   restricted  members can still read their own data; administrative powers and all writes are paused
--   suspended   nobody from the institution can use the system (reads and writes)

alter table institutions add column if not exists status text not null default 'active'
  check (status in ('active','restricted','suspended'));

create or replace function institution_status(p_inst char) returns text
language sql stable security definer set search_path = public as $$
  select status from institutions where code = p_inst
$$;

-- a suspended institution locks out its members completely: current_person_id() returns null
create or replace function current_person_id() returns uuid
language sql stable security definer set search_path = public as $$
  select p.id from persons p
  where p.auth_user_id = auth.uid() and p.is_active
    and not exists (
      select 1 from institutions i
      where i.status = 'suspended' and (
            i.code in (select institution_code from students where person_id = p.id)
         or i.code in (select institution_code from teachers where person_id = p.id)
         or i.code in (select scope_code from role_assignments ra
                       where ra.person_id = p.id and ra.scope_type = 'university' and ra.revoked_at is null)))
$$;

-- administrative powers exist only in an active institution
create or replace function has_role(p_role text, p_inst char) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from role_assignments ra
    where ra.person_id = current_person_id() and ra.role = p_role
      and ra.scope_type = 'university' and ra.scope_code = p_inst and ra.revoked_at is null)
    and institution_status(p_inst) = 'active'
$$;

-- teachers write (grades, attendance) only in an active institution
create or replace function teacher_can(p_course uuid, p_perm text) returns boolean
language sql stable security definer set search_path = public as $$
  select teaches(p_course)
     and exists (select 1 from teachers t where t.person_id = current_person_id() and p_perm = any(t.permissions))
     and institution_status((select c.institution_code from courses c where c.id = p_course)) = 'active'
$$;

-- platform owner actions (each one is written to the audit log)
create or replace function set_institution_status(p_code char, p_status text, p_reason text)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not is_platform_owner() then raise exception 'only the platform owner can change institution status'; end if;
  if p_status not in ('active','restricted','suspended') then raise exception 'unknown status'; end if;
  if coalesce(length(trim(p_reason)),0) < 5 then raise exception 'a reason is required'; end if;
  update institutions set status = p_status where code = p_code;
  perform log_audit('institution.status_changed', p_code, jsonb_build_object('status', p_status, 'reason', p_reason), p_code);
end $$;

-- audit visibility: the platform owner sees only platform-level entries, never per-person actions
drop policy if exists audit_select on audit_log;
create policy audit_select on audit_log for select using (
  (is_platform_owner() and (action like 'institution.%' or action like 'platform.%' or action like 'import.%'))
  or (institution_code is not null and has_role('university_admin', institution_code)));

-- the platform owner sees institutions, not what is inside them (faculties stay institution-only)
drop policy if exists fac_select on faculties;
create policy fac_select on faculties for select using (member_institution(institution_code));
