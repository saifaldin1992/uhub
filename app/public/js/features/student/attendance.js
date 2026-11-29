// Student: attendance per course (with the absence warning thresholds) and the full record.
import { studentOverview } from '../../data/study.js';
import { esc } from '../../core/dom.js';
import { ATTENDANCE } from '../../core/labels.js';
import { state } from '../../core/state.js';
import { table } from '../../core/ui.js';
import { absenceStats, ABSENCE_WARN, ABSENCE_DANGER } from '../../core/academic.js';
import { absenceBar } from './parts.js';

export async function view() {
  const o = await studentOverview(state.me.person.id);
  const perCourse = [...o.courses.values()].map((c) => {
    const recs = o.attendance.filter((a) => a.course_id === c.id);
    const s = absenceStats(recs);
    return `<tr><td><b>${esc(c.name)}</b></td><td>${s.present}</td><td>${s.absent}</td><td>${s.excused}</td>
      <td>${absenceBar(recs)}</td></tr>`;
  });
  const records = o.attendance.map((a) => `<tr><td class="id small">${esc(a.on_date)}</td>
    <td>${esc(o.courses.get(a.course_id)?.name || '—')}</td>
    <td><span class="pill ${a.status === 'absent' ? 'bad' : a.status === 'present' ? 'ok' : ''}">${ATTENDANCE[a.status] || esc(a.status)}</span></td></tr>`);
  return `<div class="card"><h3>ملخص الحضور</h3>
      <p class="small muted">يظهر تنبيه عند بلوغ الغياب ${ABSENCE_WARN}% في أي مقرر، ويصبح خطراً عند ${ABSENCE_DANGER}%.</p>
      ${table(['المقرر', 'حضور', 'غياب', 'بعذر', 'النسبة'], perCourse)}</div>
    <div class="card"><h3>سجل الحضور</h3>${table(['التاريخ', 'المقرر', 'الحالة'], records)}</div>`;
}
