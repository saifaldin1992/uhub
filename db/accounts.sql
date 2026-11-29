-- uhub: account rules (apply AFTER security.sql)
--  * the unified number (uid) is issued once and can never change
--  * students and teachers can change their own password
--  * the university can reset a password; the user must then change it at next sign-in
--  * passwords themselves live in Supabase Auth; this file only holds the flags and rules

alter table persons add column if not exists must_change_password boolean not null default false;

-- 1. uid is immutable (defence in depth: even a service role running this file cannot change it)
create or replace function forbid_uid_change() returns trigger language plpgsql as $$
begin
  if new.uid is distinct from old.uid then
    raise exception 'the unified number of a person cannot be changed';
  end if;
  return new;
end $$;
drop trigger if exists persons_uid_immutable on persons;
create trigger persons_uid_immutable before update of uid on persons
  for each row execute function forbid_uid_change();

-- 2. the signed-in user clears the flag after changing their own password (called by the app)
create or replace function complete_password_change() returns void
language sql security definer set search_path = public as $$
  update persons set must_change_password = false where id = current_person_id()
$$;

-- 3. a university admin marks a person for password change after a reset.
--    The actual new password is set by the server (Supabase Admin API), see tools/provision-accounts.js.
create or replace function flag_password_reset(p_target uuid) returns void
language plpgsql security definer set search_path = public as $$
declare inst char(3);
begin
  select institution_code into inst from students where person_id = p_target
  union all
  select institution_code from teachers where person_id = p_target
  limit 1;
  if inst is null then raise exception 'person is not a student or teacher'; end if;
  if not has_role('university_admin', inst) then raise exception 'only the university admin can reset passwords'; end if;
  update persons set must_change_password = true where id = p_target;
  perform log_audit('account.password_reset', p_target::text, '{}'::jsonb, inst);
end $$;

-- 4. only the person themself may read the flag; admins may read it for their institution
create or replace function my_account_status() returns table(uid char(16), must_change_password boolean)
language sql stable security definer set search_path = public as $$
  select p.uid, p.must_change_password from persons p where p.id = current_person_id()
$$;
