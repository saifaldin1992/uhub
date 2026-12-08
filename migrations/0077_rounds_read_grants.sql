-- uhub 0077: signed-in users may read the new tables of 0076 — always within their row rules (academic_rules: their institutions;
-- resit_grades: the student's own published, the teacher's courses, the office; round_three_windows: everyone signed in;
-- promotion_log and carried_courses: the person and the office). 0076 left out the explicit read grant every new table needs on
-- this project (as section_settings in 0066, grade_components in 0062). Writes stay with the functions only.
grant select on academic_rules, resit_grades, round_three_windows, promotion_log, carried_courses to authenticated;
