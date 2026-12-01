-- uhub 0046: platform review — indexes for the lookups that grow with data (access events, exceptions, cards, records), and
-- one write policy per action on two reference tables (a single read policy, no overlapping SELECT policies).
-- Additive only: no column, function or data changes; the previous app version keeps working.

-- ---------- access control ----------
create index if not exists access_events_card on access_events (card_id, at desc);
create index if not exists access_events_point on access_events (point_id, at desc);
create index if not exists access_grants_inst_status on access_grants (institution_code, status, valid_to);
create index if not exists access_grants_person on access_grants (person_id);
create index if not exists access_grants_zone on access_grants (zone_id);
create index if not exists access_points_inst on access_points (institution_code);
create index if not exists access_points_device on access_points (device_id);
create index if not exists access_points_zone on access_points (zone_id);
create index if not exists access_rules_inst on access_rules (institution_code);
create index if not exists access_rules_zone on access_rules (zone_id);
create index if not exists access_zones_parent on access_zones (parent_id);
create index if not exists devices_inst on devices (institution_code);

-- ---------- cards ----------
create index if not exists cards_record on cards (record_id);
create index if not exists cards_replaces on cards (replaces_card_id) where replaces_card_id is not null;

-- ---------- people and records ----------
create index if not exists persons_inst on persons (institution_code);
create index if not exists persons_merged_into on persons (merged_into) where merged_into is not null;
create index if not exists person_records_program on person_records (program_id) where program_id is not null;
create index if not exists person_records_previous on person_records (previous_record_id) where previous_record_id is not null;
create index if not exists record_status_events_inst on record_status_events (institution_code, created_at desc);
create index if not exists admissions_inst on admissions (institution_code);
create index if not exists admissions_person on admissions (person_id);
create index if not exists admissions_record on admissions (record_id) where record_id is not null;
create index if not exists academic_enrollments_inst on academic_enrollments (institution_code);
create index if not exists academic_enrollments_program on academic_enrollments (program_id);
create index if not exists employment_assignments_inst on employment_assignments (institution_code);
create index if not exists employment_assignments_record on employment_assignments (record_id);
create index if not exists programs_inst on programs (institution_code);
create index if not exists programs_unit on programs (unit_id);
create index if not exists programs_department on programs (department_id);
create index if not exists decisions_inst on decisions (institution_code);
create index if not exists student_fees_inst on student_fees (institution_code);
create index if not exists safety_reports_inst on safety_reports (institution_code);
create index if not exists safety_access_requests_inst on safety_access_requests (institution_code);
create index if not exists safety_access_requests_report on safety_access_requests (report_id);

-- ---------- reference tables: everyone reads; only the platform owner adds or edits (no delete, D10) ----------
drop policy if exists numbering_settings_write on numbering_settings;
create policy numbering_settings_insert on numbering_settings for insert to authenticated with check (is_platform_owner());
create policy numbering_settings_update on numbering_settings for update to authenticated using (is_platform_owner()) with check (is_platform_owner());
drop policy if exists record_reasons_write on record_reasons;
create policy record_reasons_insert on record_reasons for insert to authenticated with check (is_platform_owner());
create policy record_reasons_update on record_reasons for update to authenticated using (is_platform_owner()) with check (is_platform_owner());
