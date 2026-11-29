// The student's published grades (row level security returns published grades only).
import { sb } from '../../core/config.js';
import { esc } from '../../core/dom.js';
import { state } from '../../core/state.js';
import { table, errText } from '../../core/ui.js';
import { coursesById } from './data.js';

export async function view() {
  const { data, error } = await sb.from('grades').select('*').eq('student_id', state.me.person.id);
  if (error) return errText(error);
  const courses = await coursesById([...new Set((data || []).map((g) => g.course_id))]);
  const body = (data || []).map((g) => `<tr><td>${esc(courses.get(g.course_id)?.name)}</td>
    <td class="id">${esc(g.semester)}</td><td>${esc(g.score ?? '—')}</td></tr>`);
  return `<div class="card"><h3>العلامات المنشورة</h3>${table(['المقرر', 'الفصل', 'العلامة'], body)}</div>`;
}
