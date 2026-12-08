// Exam rounds (second, and third by ministerial decision) and promotion between stages (migration 0076,
// docs/sis/rounds-promotion.md). Every rule is decided by the server; these functions only ask and save.
import { db, rpc } from './client.js';

/* the institution's rules: the round score cap (null: as it is) and the number of subjects a student may carry */
export const academicRules = async (code) => {
  const { data, error } = await db.from('academic_rules').select('resit_cap,max_carry').eq('institution_code', code).maybeSingle();
  return { data: data || { resit_cap: null, max_carry: 2 }, error };
};
export const saveAcademicRules = (code, cap, maxCarry) =>
  rpc('academic_rules_save', { p_inst: code, p_cap: cap, p_max_carry: maxCarry });

/* the third round: opened for every institution by the platform owner (ministerial decision) */
export const roundThree = async () => {
  const { data, error } = await db.from('round_three_windows').select('id,decision,opened_at,closed_at')
    .order('opened_at', { ascending: false }).limit(5);
  return { data: { open: (data || []).find((w) => !w.closed_at) || null, history: data || [] }, error };
};
export const openRoundThree = (decision) => rpc('round_three_open', { p_decision: decision });
export const closeRoundThree = () => rpc('round_three_close');

/* the teacher: absence from the round-1 exam, and the students who sit round 2 or 3 */
export const setExamAbsence = (studentId, courseId, semester, absence) => db.from('grades')
  .upsert({ student_id: studentId, course_id: courseId, semester, absence }, { onConflict: 'student_id,course_id,semester' }).select();
export const resitCandidates = (courseId, round) => rpc('resit_candidates', { p_course: courseId, p_round: round });
export const saveResits = (courseId, round, rows, publish = false) =>
  rpc('resit_grade_save', { p_course: courseId, p_round: round, p_rows: rows, p_publish: publish });

/* the student: results over all rounds, and the subjects carried from earlier stages */
export const myCourseResults = () => rpc('my_course_results');
export const myCarried = (personId) => db.from('carried_courses').select('course_id,from_semester,from_stage,created_at')
  .eq('student_id', personId);

/* the office: promotion of a faculty's stage after the last round */
export const promotionPreview = (code, faculty, stage, semesters) =>
  rpc('promotion_preview', { p_inst: code, p_faculty: faculty, p_stage: stage, p_semesters: semesters });
export const promotionApply = (code, faculty, stage, semesters, people, number, date) => rpc('promotion_apply', {
  p_inst: code, p_faculty: faculty, p_stage: stage, p_semesters: semesters, p_people: people,
  p_decision_number: number || null, p_decision_date: date || null,
});
/** The semesters an institution's courses have been taught in (to choose those of the year). */
export async function semestersOf(code) {
  const { data, error } = await db.from('enrollments').select('semester, course:courses!inner(institution_code)')
    .eq('course.institution_code', code).limit(5000);
  return { data: [...new Set((data || []).map((e) => e.semester))].sort().reverse(), error };
}
