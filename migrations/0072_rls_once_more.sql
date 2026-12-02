-- uhub 0072 (performance plan; found by the load test, docs/performance-2026-12.md): four more read rules decided per ROW.
-- The worst: reading the caller's own institution at sign-in (my_bootstrap) asked member_institution() for every institution of the
-- platform: 170 ms of the 186 ms of a sign-in on staging, and it grows with every new institution. Written set-wise as in 0069,
-- THE SAME RULES: member_institution(x) ≡ x in my_member_insts(), has_role(r, x) ≡ x in my_role_insts(r),
-- is_platform_owner() computed once. Checked on staging account by account (identical rows before and after). Changed in place.
alter policy inst_select on institutions using (
  (select is_platform_owner()) or code in (select my_member_insts()));
alter policy org_units_read on org_units using (institution_code in (select my_member_insts()));
alter policy calendar_select on calendar_events using (institution_code in (select my_member_insts()));
alter policy audit_events_read on audit_events using (
  (institution_code is not null and institution_code in (select my_role_insts('{university_admin,auditor}')))
  or (institution_code is null and (select is_platform_owner())));
