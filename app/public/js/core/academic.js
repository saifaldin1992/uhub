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
