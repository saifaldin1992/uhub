-- uhub 0012: administrative staff (registrar) and the admin's staff management.
-- Additive only: compatible with the previous app version.

-- the dashboard summary is also available to the registration office
create or replace function admin_institution_summary(p_inst char)
returns table(students bigint, active_students bigint, teachers bigint, courses bigint, faculties bigint,
              restricted bigint, pending_appeals bigint, max_students int, max_teachers int)
language plpgsql stable security definer set search_path = public as $$
begin
  if not (has_role('university_admin', p_inst) or has_role('registrar', p_inst)) then
    raise exception 'only the institution administration can view this summary'; end if;
  return query select
    (select count(*) from students s where s.institution_code = p_inst),
    (select count(*) from students s where s.institution_code = p_inst and s.status = 'active'),
    (select count(*) from teachers t where t.institution_code = p_inst),
    (select count(*) from courses c where c.institution_code = p_inst),
    (select count(*) from faculties f where f.institution_code = p_inst),
    (select count(*) from persons p where p.restriction <> 'normal' and person_institution(p.id) = p_inst),
    (select count(*) from restriction_appeals a where a.status = 'pending' and person_institution(a.person_id) = p_inst),
    (select pl.max_students from subscriptions su join plans pl on pl.code = su.plan_code where su.institution_code = p_inst),
    (select pl.max_teachers from subscriptions su join plans pl on pl.code = su.plan_code where su.institution_code = p_inst);
end $$;

-- the institution's administrative staff (people holding an administrative role, teachers included)
create or replace function admin_institution_staff(p_inst char)
returns table(person_id uuid, uid char(16), full_name text, roles text[], is_teacher boolean,
              must_change_password boolean, since timestamptz)
language plpgsql stable security definer set search_path = public as $$
begin
  if not has_role('university_admin', p_inst) then raise exception 'only the university admin can list staff'; end if;
  return query
    select p.id, p.uid, p.full_name, array_agg(ra.role order by ra.role),
      exists (select 1 from teachers t where t.person_id = p.id and t.institution_code = p_inst),
      p.must_change_password, min(ra.granted_at)
    from role_assignments ra join persons p on p.id = ra.person_id
    where ra.scope_type = 'university' and ra.scope_code = p_inst and ra.revoked_at is null and ra.role in ('registrar')
    group by p.id, p.uid, p.full_name, p.must_change_password
    order by p.full_name;
end $$;

-- grant or revoke an administrative role; the person must already belong to the institution
create or replace function admin_set_staff_role(p_inst char, p_person uuid, p_role text, p_on boolean)
returns void language plpgsql security definer set search_path = public as $$
declare who char(16);
begin
  if not has_role('university_admin', p_inst) then raise exception 'only the university admin can change staff roles'; end if;
  if p_role not in ('registrar') then raise exception 'unknown staff role'; end if;
  if p_person = current_person_id() then raise exception 'you cannot change your own roles'; end if;
  if not exists (select 1 from teachers t where t.person_id = p_person and t.institution_code = p_inst)
     and not exists (select 1 from role_assignments ra where ra.person_id = p_person and ra.scope_type = 'university'
                     and ra.scope_code = p_inst) then
    raise exception 'this person does not belong to the institution'; end if;
  if p_on then
    insert into role_assignments(person_id, role, scope_type, scope_code, granted_by)
    values (p_person, p_role, 'university', p_inst, current_person_id())
    on conflict (person_id, role, scope_type, scope_code)
    do update set revoked_at = null, granted_at = now(), granted_by = current_person_id();
  else
    update role_assignments set revoked_at = now()
    where person_id = p_person and role = p_role and scope_type = 'university' and scope_code = p_inst and revoked_at is null;
  end if;
  select uid into who from persons where id = p_person;
  perform log_audit('staff.role_changed', who, jsonb_build_object('role', p_role, 'granted', p_on), p_inst);
end $$;

revoke execute on function admin_institution_staff(char), admin_set_staff_role(char, uuid, text, boolean) from public, anon;
grant execute on function admin_institution_staff(char), admin_set_staff_role(char, uuid, text, boolean) to authenticated;
grant execute on all functions in schema public to service_role;
