// Registration office home: institution counts and shortcuts to the screens this role works in.
import { summary } from '../../data/members.js';
import { settings } from '../../data/platform.js';
import { esc, onData } from '../../core/dom.js';
import { fmtId } from '../../core/ids.js';
import { state, officeInst } from '../../core/state.js';
import { errText } from '../../core/ui.js';
import { navigate } from '../../app/router.js';
import { platformNotes } from '../auth/login.js';
import { stat } from '../student/parts.js';

const usage = (n, max) => `${esc(n)}${max ? ` / ${esc(max)}` : ''}`;

export async function view() {
  const [{ data: s, error }, platform] = await Promise.all([summary(officeInst()), settings()]);
  if (error) return errText(error);
  const { person, uid } = state.me;
  return `${platformNotes(platform).maint}
    <div class="card hero"><div class="avatar" aria-hidden="true">${esc(person.full_name.trim()[0] || '')}</div>
      <div><h3>أهلاً، ${esc(person.full_name)}</h3><span class="small muted">التسجيل وشؤون الطلبة</span><br>
      <span class="small id muted">${fmtId(uid)}</span></div></div>
    <div class="grid">${stat(usage(s.students, s.max_students), 'الطلاب', '', 'students')}
      ${stat(s.active_students, 'طلاب مستمرون', '', 'students')}${stat(s.courses, 'المقررات', '', 'instcourses')}
      ${stat(s.faculties, 'الكليات', '', 'faculties')}</div>
    <div class="card"><h3>مهامك</h3>
      <div class="list-row"><span class="grow"><b>ملفات الطلاب</b><br><span class="small muted">البيانات الدراسية، الحالة، المرحلة</span></span>
        <button class="ghost" data-go="students">فتح</button></div>
      <div class="list-row"><span class="grow"><b>المقررات والجداول</b><br><span class="small muted">المحاضرات، الامتحانات، تسجيل الطلاب</span></span>
        <button class="ghost" data-go="instcourses">فتح</button></div>
      <p class="small muted">إنشاء الحسابات والتقييد وتغيير الصلاحيات من مهام مسؤول المؤسسة.</p></div>`;
}

export const bind = () => onData('go', (v) => navigate(v));
