// Student: items in the student's custody (كتب المكتبة، أجهزة المختبر، الهوية ...) and the clearance status
// (براءة الذمة) needed before graduation, transfer or postponement.
import { recordsScreen, recordsCard } from './record-parts.js';

const pill = (r) => (r.open ? '<span class="pill bad">غير مُسلَّمة</span>' : '<span class="pill ok">مُسلَّمة</span>');

export const view = recordsScreen('custody', (rows) => {
  const open = rows.filter((r) => r.open).length;
  const status = open
    ? `<div class="card notice"><h3>براءة الذمة: غير مكتملة</h3><p>بذمتك ${open} من المواد غير المُسلَّمة. سلّمها للجهة المعنية لتكتمل براءة ذمتك.</p></div>`
    : '<div class="card"><h3>براءة الذمة <span class="pill ok">مكتملة</span></h3><p class="small muted">لا توجد مواد بذمتك.</p></div>';
  return `${status}${recordsCard('العهد المسجلة باسمك', rows, { empty: 'لا توجد عهد مسجلة.', stateHead: 'الحالة', stateCell: pill })}`;
});
