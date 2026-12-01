# Review of the database migrations 0001–0063 (2026-12-01)

There is no file 0000: the series starts at `0001_base_schema.sql`. 63 files, about 6,500 lines.

## How the review was done

1. **Replay from zero.** All 63 files were applied in order to an empty PostgreSQL 16 with minimal stand-ins for what
   Supabase provides (roles, `auth`, `storage`, `cron`). Result: **all 63 apply without an error.**
2. **Re-run.** The files 0038–0063 (the ones still to go to production) were applied a second time: they are re-runnable
   except four `create policy` lines in **0046** (`numbering_settings_insert/update`, `record_reasons_insert/update`).
3. **Staging against the files.** A fingerprint of every column, constraint, index, trigger, policy, RLS switch, function
   and grant was compared between the replay and the staging database.
   - Columns, constraints, indexes, triggers, policies, RLS: **identical**.
   - Functions: **identical in logic**. 29 functions differ only in spacing, and 6 of them (`access_daily`,
     `set_capability_denial`, `sis_create_member`, `sis_staff_change`, `sis_staff_event`, `sis_student_event`) also lost their
     `--` comments when they were pasted into the SQL editor. With comments and spacing removed they are the same text.
   - Grants: staging is stricter than the files alone produce (see finding 4).
4. **Production against the files 0001–0037.** Identical. The only extra object is Supabase's own `rls_auto_enable`.
   Production has one person (the owner), no institution and no record, so 0038–0063 touch no real data.
5. **Supabase advisors** on staging (security and performance), and a read of every policy, every `SECURITY DEFINER`
   function and every delete path.

## What is sound

- Every table has row level security on. The 4 tables with no policy (`card_keys`, `field_values`, `id_counters`,
  `tenant_tables`) are reached only through functions: intended.
- Every `SECURITY DEFINER` function pins `search_path`.
- Only two functions are open to visitors who are not signed in, both on purpose: `institution_by_link` (the join page) and
  `log_client_error` (error reports from the sign-in page). The service-only functions (`institution_export`,
  `institution_export_check`) are closed to signed-in users too.
- The tables opened to everyone hold reference data only (reasons, roles, plans, governorates, institution types,
  numbering settings, the platform's support contacts).
- Every file from 0038 on is additive (no dropped table or column, no type change).
- 30 tables are protected against deletion or change by triggers (records, decisions, cards, access, audit logs…).

## Findings

| # | Level | Finding | Proposed fix |
|---|---|---|---|
| 1 | Medium | `student_fees` rows (fees, payments, and since 0057 the card fees) can be **deleted** by the registration office (policy `sfee_del`, 0018). This contradicts "no deletion" (D10) for a financial ledger. | Forbid deletion; a mistake is corrected with a counter-entry (discount or refund), which the screen already offers. |
| 2 | Medium | `student_records` (discipline, custody, academic actions, advisor notes) can be deleted by the office, and an advisor note by its author (policy `srec_del`). | Forbid deletion, or keep it only for advisor notes; decide which. |
| 3 | Medium | Removing a student from a course (`enrollments` delete) **silently deletes** that course's grade and component scores (cascade). The office can do it from the course page. | Refuse the removal when a grade or a component score exists (as 0049 does for courses). |
| 4 | Low | The files rely on Supabase's default grants. New tables give `TRUNCATE` (and on some, all rights) to the `anon` and `authenticated` roles; row level security blocks reads and writes but does not apply to `TRUNCATE`. Not reachable through the API, but it should not be granted. | `revoke truncate` on every table from `anon, authenticated`, and revoke `anon` rights on internal tables. |
| 5 | Low | `grade_parts_save` (0062): when a teacher clears every component of a student, the course grade keeps its last total instead of being cleared. | Clear the grade when no component is left. |
| 6 | Low | `log_client_error` accepts any number of different messages from visitors: a script could fill the table. | A daily cap (e.g. 5,000 new rows per day). |
| 7 | Low | 0046 cannot be applied twice (four `create policy` without `drop policy if exists`). Applied in one go, as planned, it works. | None needed now; future files drop before creating. |
| 8 | Low | 63 foreign keys without an index (mostly `created_by`/`updated_by`). The ones that matter as data grows: `grade_parts.component_id`, `field_values.institution_code`, `employment_assignments.unit_id`, `academic_enrollments.unit_id/department_id`, `attendance_corrections.student_id/course_id`. | Index those few. |
| 9 | Settings | Leaked-password protection is off (Supabase Auth setting, not a migration). | Turn it on in Supabase → Authentication (already on the owner's list). |

## Before the production release

- Apply 0038–0063 in order, each file once, after the production backup; the README table lists them.
- 0040 and 0044 schedule `pg_cron` jobs: pg_cron must be on in production (it is used since 0010).
- 0038 and 0045 create private storage buckets (`on conflict` safe).
- The fixes above would come as one new file (0064), applied to staging and tested first.

## Follow-up (same day)

The owner decided: 1 — fees are never deleted (counter-entry instead); 2 — file entries are never deleted, except an advisor
note by its author (option ب); 3 — a student with a grade stays in the course (as 0049). All fixes are in **0064**, applied to
staging and tested (`tests/e2e-review-fixes.js`, 7 checks; the services test now tidies with a counter-entry and closes its
entries instead of deleting them).
