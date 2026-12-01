-- uhub 0051: «أمن الحسابات» search (0050) — a number search only when the text is a number. A name that happened to
-- contain a digit matched everyone whose number contains that digit.
create or replace function security_people(p_inst char(3), p_query text) returns table (person_id uuid, full_name text,
  number text, category smallint, mfa boolean, admin_only boolean)
language plpgsql stable security definer set search_path = public as $$
declare q text := nullif(trim(coalesce(p_query, '')), ''); digits text := regexp_replace(coalesce(p_query, ''), '\D', '', 'g');
  by_number boolean := coalesce(p_query, '') ~ '^[0-9\s]+$' and length(regexp_replace(coalesce(p_query, ''), '\D', '', 'g')) >= 4;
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
      and (case when by_number then r.full_number like '%' || digits || '%' else p.full_name ilike '%' || q || '%' end)
    order by p.id, r.issued_at desc
    limit 50;
end $$;
revoke execute on function security_people(char, text) from public, anon;
grant execute on function security_people(char, text) to authenticated;
