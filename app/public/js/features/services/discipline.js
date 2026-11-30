// Student: disciplinary record (المخالفات والعقوبات الانضباطية) decided by the institution's discipline committee.
import { recordsScreen, recordsCard } from './record-parts.js';

const pill = (r) => (r.open ? '<span class="pill bad">نافذة</span>' : '<span class="pill">منتهية</span>');

export const view = recordsScreen('discipline', (rows) => `
  <div class="card notice"><p class="small">يُسجَّل هنا ما تقرره لجنة الانضباط في مؤسستك من مخالفات وعقوبات، مع حالة كل عقوبة.</p></div>
  ${recordsCard('المخالفات والعقوبات', rows, { empty: 'سجلك الانضباطي نظيف.', stateHead: 'الحالة', stateCell: pill })}`);
