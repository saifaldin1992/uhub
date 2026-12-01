-- uhub — STAGING ONLY (aszkcsuxfdhxrmsrvawn). Never run on production. Owner's decision 2026-12-01 (D13).
-- Retires the earlier 16-digit numbers of the test accounts created before the standard (docs/sis/07):
--   1. a person with an open record takes that record's 18-digit number as their personal number (الرقم الشخصي); the
--      sign-in identifier no longer carries the old number, so the old number stops signing in;
--   2. test leftovers with no open record are switched off (is_active = false) — nothing is deleted;
--   3. the platform owner's account keeps its number (no institution, no record).
-- persons.uid is immutable by design (forbid_uid_change); the guard is lifted only inside this one transaction.
begin;
create temporary table legacy_map on commit drop as
  select p.id, p.auth_user_id, p.uid as old_uid, r.full_number as new_uid
  from persons p join person_records r on r.person_id = p.id and r.status in ('active', 'suspended')
  where length(trim(p.uid)) = 16;

alter table persons disable trigger persons_uid_immutable;
update persons p set uid = m.new_uid from legacy_map m where p.id = m.id;
alter table persons enable trigger persons_uid_immutable;

update auth.users u set email = 'p-' || m.id || '@accounts.uhub.example' from legacy_map m where u.id = m.auth_user_id;
update auth.identities i set identity_data = i.identity_data || jsonb_build_object('email', 'p-' || m.id || '@accounts.uhub.example')
  from legacy_map m where i.user_id = m.auth_user_id and i.provider = 'email';

update persons p set is_active = false
  where length(trim(p.uid)) = 16 and p.is_active
    and not exists (select 1 from role_assignments ra where ra.person_id = p.id and ra.role = 'platform_owner');

select (select count(*) from legacy_map) converted,
       (select count(*) from persons where length(trim(uid)) = 16 and is_active) still_16_active,
       (select count(*) from persons where length(trim(uid)) = 16) still_16_total;
commit;
