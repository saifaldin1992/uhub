// Student: academic actions on the student's record (تأجيل، استضافة، انتقال، إيقاف قيد، إعادة قيد ...).
import { recordsScreen, recordsCard } from './record-parts.js';

export const view = recordsScreen('action', (rows) =>
  recordsCard('الحركات الأكاديمية', rows, { empty: 'لا توجد حركات أكاديمية على قيدك.' }));
