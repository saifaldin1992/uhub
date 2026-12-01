// Platform owner: browser errors reported automatically in the last 30 days — the error, where it happened (file and screen),
// how many times and when last. No names or accounts are collected; the institution code shows only where it happened.
import { recentErrors } from '../../data/errors.js';
import { esc } from '../../core/dom.js';
import { table, errText, fmtDateTime } from '../../core/ui.js';

export async function view() {
  const { data, error } = await recentErrors(30);
  if (error) return errText(error);
  const rows = (data || []).map((r) => `<tr><td class="id small">${esc(r.day)}</td><td class="small" dir="ltr">${esc(r.message)}</td>
    <td class="id small" dir="ltr">${esc(r.source || '')}</td><td class="small">${esc(r.view || '')}</td><td class="id">${esc(r.institution_code || '')}</td>
    <td><b>${esc(r.count)}</b></td><td class="id small">${esc(fmtDateTime(r.last_at))}</td></tr>`);
  const total = (data || []).reduce((a, r) => a + r.count, 0);
  return `<div class="card"><h3>أخطاء المنصة (آخر 30 يوماً)</h3>
    <p class="small muted">تُسجَّل أخطاء المتصفح تلقائياً عند المستخدمين، ويُعدّ الخطأ نفسه مرة واحدة في اليوم مع عدد تكراره. لا تُجمع أسماء ولا حسابات.
      المجموع: <b>${total}</b></p>
    ${table(['اليوم', 'الخطأ', 'الملف', 'الشاشة', 'المؤسسة', 'المرات', 'آخر مرة'], rows)}</div>`;
}
