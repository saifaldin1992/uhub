// Side-menu structure per role. A group has `children` (an accordion submenu); a leaf has `view`.
import { state, adminOf, isOwner } from '../core/state.js';

const OWNER_MENU = [
  { view: 'owner', label: 'لوحة المالك', icon: 'gauge', tone: 'blue' },
  { id: 'inst', label: 'المؤسسات', icon: 'building', tone: 'green',
    children: [['institutions', 'كل المؤسسات'], ['requests', 'طلبات الانضمام']] },
  { id: 'billing', label: 'الفوترة', icon: 'card', tone: 'orange',
    children: [['subscriptions', 'الاشتراكات'], ['payments', 'المدفوعات'], ['plans', 'خطط الاشتراك']] },
  { id: 'comm', label: 'التواصل', icon: 'megaphone', tone: 'pink', children: [['notices', 'إشعارات المنصة']] },
  { id: 'logs', label: 'السجلات', icon: 'list', tone: 'gray', children: [['platformlog', 'سجل المنصة']] },
  { id: 'settings', label: 'الإعدادات', icon: 'gear', tone: 'gray', children: [['settings', 'إعدادات المنصة']] },
];
// screens opened from inside another screen (not listed in the menu); `group` keeps its menu section highlighted
const OWNER_HIDDEN = [{ view: 'institution', label: 'تفاصيل المؤسسة', group: 'inst' }];
const HOME = { view: 'home', label: 'الرئيسية', icon: 'home', tone: 'blue' };
const STUDENT_HOME = { view: 'mydash', label: 'الرئيسية', icon: 'home', tone: 'blue' };
const STUDY = { id: 'study', label: 'الدراسة', icon: 'book', tone: 'green',
  children: [['mycourses', 'المقررات المسجلة'], ['schedule', 'الجدول'], ['exams', 'الامتحانات'],
    ['grades', 'العلامات وكشف الدرجات'], ['myattendance', 'الحضور والغياب']] };
const TEACH = { id: 'teach', label: 'التدريس', icon: 'book', tone: 'green',
  children: [['schedule', 'الجدول'], ['courses', 'مقرراتي']] };
// institution admin
const ADMIN_MENU = [
  { view: 'instdash', label: 'لوحة المؤسسة', icon: 'gauge', tone: 'blue' },
  { id: 'people', label: 'الأشخاص', icon: 'people', tone: 'indigo', children: [['students', 'الطلاب'], ['teachers', 'المدرّسون']] },
  { id: 'academic', label: 'الشؤون العلمية', icon: 'book', tone: 'green',
    children: [['faculties', 'الكليات والأقسام'], ['instcourses', 'المقررات والجداول']] },
  { id: 'instcomm', label: 'التواصل', icon: 'megaphone', tone: 'pink', children: [['announcements', 'الإعلانات']] },
  { id: 'follow', label: 'المتابعة', icon: 'list', tone: 'orange', children: [['appeals', 'الاعتراضات'], ['instlog', 'سجل المؤسسة']] },
];
const ADMIN_HIDDEN = [
  { view: 'student', label: 'ملف الطالب', group: 'people' },
  { view: 'teacher', label: 'ملف المدرّس', group: 'people' },
  { view: 'course', label: 'تفاصيل المقرر', group: 'academic' },
];
const ACCOUNT = { id: 'account', label: 'الحساب', icon: 'person', tone: 'gray',
  children: [['profile', 'الملف الشخصي'], ['password', 'كلمة المرور']] };

export function menuFor() {
  const me = state.me;
  const admin = adminOf().length > 0;
  const home = me.student && !me.teacher ? STUDENT_HOME : HOME;
  const m = isOwner() ? [...OWNER_MENU] : admin ? [...ADMIN_MENU] : [home];
  if (me.student) m.push(STUDY);
  if (me.teacher) m.push(TEACH);
  m.push(ACCOUNT);
  return m;
}

/** Flat list of every screen the current user can open: { view, label, group? }. */
export const allViews = () => [
  ...menuFor().flatMap((g) => (g.children
    ? g.children.map(([view, label]) => ({ view, label, group: g.id }))
    : [{ view: g.view, label: g.label }])),
  ...(isOwner() ? OWNER_HIDDEN : []),
  ...(adminOf().length ? ADMIN_HIDDEN : []),
];
