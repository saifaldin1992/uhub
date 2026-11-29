// Academic calculations shared by the student screens. Pure functions, no data access.

/** Iraqi grading bands for a percentage score. */
const BANDS = [[90, 'امتياز'], [80, 'جيد جداً'], [70, 'جيد'], [60, 'متوسط'], [50, 'مقبول'], [0, 'راسب']];
export const rating = (score) => (score === null || score === undefined ? '—' : BANDS.find(([min]) => Number(score) >= min)[1]);
export const passed = (score) => Number(score) >= 50;

/** Average of scores weighted by course credits: rows = [{ score, credits }]. Null when nothing is graded. */
export function weightedAverage(rows) {
  const graded = rows.filter((r) => r.score !== null && r.score !== undefined);
  const credits = graded.reduce((a, r) => a + (Number(r.credits) || 1), 0);
  if (!credits) return null;
  return graded.reduce((a, r) => a + Number(r.score) * (Number(r.credits) || 1), 0) / credits;
}

/** Attendance thresholds: a warning from 10 % absence, danger from 15 %. */
export const ABSENCE_WARN = 10;
export const ABSENCE_DANGER = 15;

/** { present, absent, excused, total, rate } for a list of attendance records. */
export function absenceStats(records) {
  const count = (s) => records.filter((r) => r.status === s).length;
  const total = records.length;
  const absent = count('absent');
  return { present: count('present'), absent, excused: count('excused'), total, rate: total ? (absent / total) * 100 : 0 };
}

export const absenceLevel = (rate) => (rate >= ABSENCE_DANGER ? 'bad' : rate >= ABSENCE_WARN ? 'warn' : 'ok');
export const pct = (n) => `${Math.round(n)}%`;

/* ---------- study systems ---------- */
export const STUDY_SYSTEMS = { annual: 'سنوي', semester: 'فصلي (كورسات)', credit: 'مقررات (ساعات معتمدة)' };
export const TERM_KINDS = { year: 'سنة دراسية', semester: 'فصل دراسي', summer: 'فصل صيفي' };

/** The study system in force for a faculty: its own setting, otherwise the institution's. */
export const systemOf = (institutionSystem, facultySystem) => facultySystem || institutionSystem || 'semester';
export const termWord = (system) => (system === 'annual' ? 'السنة الدراسية' : 'الفصل');

/** Grade points out of 4 for the credit-hours system (default bands; an institution may confirm its own). */
const POINTS = [[90, 4], [80, 3], [70, 2], [60, 1.5], [50, 1], [0, 0]];
export const gradePoints = (score) => POINTS.find(([min]) => Number(score) >= min)[1];

/** GPA out of 4 weighted by credits, and the credits of passed courses. rows = [{ score, credits }]. */
export function gpa(rows) {
  const graded = rows.filter((r) => r.score !== null && r.score !== undefined);
  const credits = graded.reduce((a, r) => a + (Number(r.credits) || 0), 0);
  return credits ? graded.reduce((a, r) => a + gradePoints(r.score) * (Number(r.credits) || 0), 0) / credits : null;
}
export const earnedCredits = (rows) => rows.filter((r) => passed(r.score)).reduce((a, r) => a + (Number(r.credits) || 0), 0);
