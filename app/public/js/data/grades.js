// Grade components (migration 0062): the institution's template and the teacher's component scores of a course.
import { db, rpc } from './client.js';

export const gradeTemplate = (code) => db.from('grade_components').select('id,label,max_score,position')
  .eq('institution_code', code).eq('active', true).order('position');
export const saveGradeTemplate = (code, items) => rpc('grade_template_save', { p_inst: code, p_items: items });
export const gradeParts = (courseId) => db.from('grade_parts').select('student_id,semester,component_id,score').eq('course_id', courseId);
/** rows: [{ student_id, semester, parts: { component_id: score or null } }] */
export const saveGradeParts = (courseId, rows, publish = false) =>
  rpc('grade_parts_save', { p_course: courseId, p_rows: rows, p_publish: publish });
/** A student's component scores of published grades (row level security), as Map(course|semester → "label score · …"). */
export async function myGradeParts(personId) {
  const { data: parts } = await db.from('grade_parts').select('course_id,semester,component_id,score').eq('student_id', personId);
  if (!parts?.length) return new Map();
  const { data: comps } = await db.from('grade_components').select('id,label,position').in('id', [...new Set(parts.map((p) => p.component_id))]);
  const c = new Map((comps || []).map((x) => [x.id, x]));
  const out = new Map();
  [...parts].sort((a, b) => (c.get(a.component_id)?.position || 0) - (c.get(b.component_id)?.position || 0)).forEach((p) => {
    const k = `${p.course_id}|${p.semester}`;
    out.set(k, [out.get(k), `${c.get(p.component_id)?.label || ''} ${Number(p.score)}`].filter(Boolean).join(' · '));
  });
  return out;
}
