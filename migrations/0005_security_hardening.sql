-- uhub: security hardening (applied to uhub-staging as migration uhub_05_security_hardening)
-- apply AFTER restrictions.sql
revoke execute on all functions in schema public from anon;
revoke execute on all functions in schema public from public;
grant execute on function current_person_id(), has_role(text, char), has_capability(text), is_platform_owner(),
  member_institution(char), teaches(uuid), teacher_can(uuid, text), teacher_of_student(uuid), can_see_person(uuid),
  institution_status(char), person_institution(uuid), admin_of_person(uuid), is_admin_of(uuid),
  set_person_restriction(uuid, text, text), set_capability_denial(uuid, text, boolean, text),
  set_institution_status(char, text, text), flag_password_reset(uuid), complete_password_change(),
  my_account_status(), my_restriction(), submit_appeal(text), decide_appeal(uuid, boolean),
  approve_safety_access(uuid), view_student_profile(char)
  to authenticated;

revoke execute on function log_audit(text, text, jsonb, char) from authenticated;
revoke execute on function next_uid(text, int, char, char, char) from authenticated;
revoke execute on function luhn_check(text) from authenticated;
revoke execute on function is_valid_uid(text) from authenticated;
revoke execute on function forbid_change() from authenticated;
revoke execute on function forbid_uid_change() from authenticated;
revoke execute on function audit_teacher_permissions() from authenticated;

alter function luhn_check(text) set search_path = public;
alter function is_valid_uid(text) set search_path = public;
alter function next_uid(text, int, char, char, char) set search_path = public;
alter function forbid_change() set search_path = public;
alter function forbid_uid_change() set search_path = public;

grant select, insert, update, delete on departments to authenticated;
create policy dept_select on departments for select using (member_institution(institution_code));
create policy dept_write on departments for all using (has_role('university_admin', institution_code))
  with check (has_role('university_admin', institution_code));
