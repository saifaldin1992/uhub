-- uhub 0068 (performance plan, phase 1 — docs/performance-2026-12.md): everything the app needs about the signed-in account
-- in ONE request instead of nine in a row (restriction, account status, person, student and teacher rows, roles, leadership,
-- institution, security notice). SECURITY INVOKER: it reads with the caller's own row level security, exactly as the separate
-- requests did; the password hash column is never returned. Additive: the previous app keeps its separate requests.

create or replace function my_bootstrap() returns jsonb language plpgsql stable security invoker set search_path = public as $$
declare
  st record; me persons; stu jsonb; tch jsonb; roles jsonb; v_code text;
begin
  select * into st from my_account_status() limit 1;
  if st.uid is null then
    return jsonb_build_object('restriction', (select to_jsonb(r) from my_restriction() r limit 1), 'status', null);
  end if;
  select * into me from persons where id = current_person_id();
  stu := (select to_jsonb(s) from students s where s.person_id = me.id);
  tch := (select to_jsonb(t) from teachers t where t.person_id = me.id);
  roles := coalesce((select jsonb_agg(jsonb_build_object('role', ra.role, 'scope_type', ra.scope_type, 'scope_code', ra.scope_code))
                     from role_assignments ra where ra.person_id = me.id and ra.revoked_at is null), '[]'::jsonb);
  v_code := coalesce(stu->>'institution_code', tch->>'institution_code',
    (select x->>'scope_code' from jsonb_array_elements(roles) x
      where x->>'scope_type' = 'university' and x->>'role' <> 'platform_owner' limit 1));
  return jsonb_build_object(
    'restriction', (select to_jsonb(r) from my_restriction() r limit 1),
    'status', jsonb_build_object('uid', trim(st.uid), 'must_change_password', st.must_change_password),
    'person', to_jsonb(me) - 'password_hash',
    'student', stu, 'teacher', tch, 'roles', roles,
    'leadership', coalesce((select jsonb_agg(to_jsonb(l)) from my_leadership() l), '[]'::jsonb),
    'institution', (select jsonb_build_object('code', i.code, 'name', i.name, 'type', i.type, 'ownership', i.ownership,
                      'number', i.number, 'slug', i.slug) from institutions i where i.code = v_code),
    'security_notice', my_security_notice());
end $$;
revoke execute on function my_bootstrap() from public, anon;
grant execute on function my_bootstrap() to authenticated;
