-- uhub 0050: account security (owner's decision 2026-12-01). The institution admin may delegate the sensitive account actions
-- to an employee with the role «أمن الحسابات» (security_officer): resetting a member's password and resetting their
-- two-step verification (when the phone was lost). Each action needs a written reason and the confirmation that the person's
-- identity was checked in person; it is audited, and the person sees a notice at the next sign-in.
-- The admins and the security officers themselves are reset only by the institution admin (and admins by the platform owner).
-- Additive only: the previous app version keeps working.

insert into roles(name, description) values ('security_officer', 'Account security: resets passwords and two-step verification')
on conflict (name) do nothing;

/** The admin or a security officer of the institution. */
create or replace function inst_security(p char) returns boolean language sql stable security definer set search_path = public as
  $$ select has_role('university_admin', p) or has_role('security_officer', p) $$;

-- the admin may grant the new role
do $$
declare d text;
begin
  select pg_get_functiondef('admin_set_staff_role'::regproc) into d;
  if position('security_officer' in d) = 0 then
    execute replace(d, '''card_officer'')', '''card_officer'',''security_officer'')');
  end if;
  select pg_get_functiondef('admin_institution_staff'::regproc) into d;
  if position('security_officer' in d) = 0 then
    execute replace(d, '''card_officer'')', '''card_officer'',''security_officer'')');
  end if;
end $$;

-- the notice a person sees at the next sign-in after a reset (kind, when); cleared when they confirm reading it
alter table persons add column if not exists security_notice jsonb;

/** People of the institution for the security screen: name, number, category, whether two-step verification is on, and
 *  whether only the admin may reset them (admins and security officers). No other personal data. */
create or replace function security_people(p_inst char(3), p_query text) returns table (person_id uuid, full_name text,
  number text, category smallint, mfa boolean, admin_only boolean)
language plpgsql stable security definer set search_path = public as $$
declare q text := nullif(trim(coalesce(p_query, '')), '');
begin
  if not inst_security(p_inst) then raise exception 'not allowed'; end if;
  if q is null or length(q) < 2 then return; end if;
  return query
    select distinct on (p.id) p.id, p.full_name, r.full_number::text, r.category,
      exists (select 1 from auth.mfa_factors f where f.user_id = p.auth_user_id and f.status = 'verified'),
      exists (select 1 from role_assignments ra where ra.person_id = p.id and ra.revoked_at is null and ra.scope_code = p_inst
              and ra.role in ('university_admin', 'security_officer'))
    from person_records r join persons p on p.id = r.person_id
    where r.institution_code = p_inst and r.status in ('active', 'suspended')
      and (p.full_name ilike '%' || q || '%'
           or (regexp_replace(q, '\D', '', 'g') <> '' and r.full_number like '%' || regexp_replace(q, '\D', '', 'g') || '%'))
    order by p.id, r.issued_at desc
    limit 50;
end $$;

/** The signed-in person's pending security notice, and its confirmation. */
create or replace function my_security_notice() returns jsonb language sql stable security definer set search_path = public as
  $$ select security_notice from persons where id = current_person_id() $$;
create or replace function ack_security_notice() returns void language sql security definer set search_path = public as
  $$ update persons set security_notice = null where id = current_person_id() $$;

revoke execute on function inst_security(char), security_people(char, text), my_security_notice(), ack_security_notice()
  from public, anon;
grant execute on function inst_security(char), security_people(char, text), my_security_notice(), ack_security_notice() to authenticated;
grant execute on all functions in schema public to service_role;
