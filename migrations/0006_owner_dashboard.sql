-- uhub 0006: platform owner dashboard
-- The owner sees aggregate numbers only (never names, grades or any person's data),
-- creates institutions, and changes their status (set_institution_status from 0003).

-- per-institution overview: counts only
create or replace function owner_overview()
returns table(code char(3), name text, gov char(2), type text, status text, created_at timestamptz,
              students bigint, teachers bigint, admins bigint)
language plpgsql stable security definer set search_path = public as $$
begin
  if not is_platform_owner() then raise exception 'only the platform owner can view the overview'; end if;
  return query
    select i.code, i.name, i.gov, i.type, i.status, i.created_at,
      (select count(*) from students s where s.institution_code = i.code),
      (select count(*) from teachers t where t.institution_code = i.code),
      (select count(*) from role_assignments ra where ra.scope_type = 'university' and ra.scope_code = i.code
         and ra.role = 'university_admin' and ra.revoked_at is null)
    from institutions i order by i.code;
end $$;

-- create an institution (code: 3 digits, governorate: 01..19)
create or replace function create_institution(p_code char, p_name text, p_gov char, p_type text)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not is_platform_owner() then raise exception 'only the platform owner can create institutions'; end if;
  if p_code !~ '^[0-9]{3}$' then raise exception 'institution code must be 3 digits'; end if;
  if p_gov !~ '^(0[1-9]|1[0-9])$' then raise exception 'governorate code must be 01 to 19'; end if;
  if p_type not in ('university','institute','college','school') then raise exception 'unknown institution type'; end if;
  if coalesce(length(trim(p_name)), 0) < 3 then raise exception 'institution name is required'; end if;
  if exists (select 1 from institutions where code = p_code) then raise exception 'institution code already exists'; end if;
  insert into institutions(code, name, gov, type) values (p_code, trim(p_name), p_gov, p_type);
  perform log_audit('institution.created', p_code, jsonb_build_object('name', trim(p_name), 'gov', p_gov, 'type', p_type), p_code);
end $$;

revoke execute on function owner_overview() from public, anon;
revoke execute on function create_institution(char, text, char, text) from public, anon;
grant execute on function owner_overview(), create_institution(char, text, char, text) to authenticated;
