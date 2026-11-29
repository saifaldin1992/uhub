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
const STUDY = { id: 'study', label: 'الدراسة', icon: 'book', tone: 'green',
  children: [['schedule', 'الجدول'], ['exams', 'الامتحانات'], ['grades', 'العلامات']] };
const TEACH = { id: 'teach', label: 'التدريس', icon: 'book', tone: 'green',
  children: [['schedule', 'الجدول'], ['courses', 'مقرراتي']] };
const ADMIN = { id: 'admin', label: 'إدارة المؤسسة', icon: 'people', tone: 'indigo',
  children: [['people', 'الأشخاص'], ['appeals', 'الاعتراضات']] };
const ACCOUNT = { id: 'account', label: 'الحساب', icon: 'person', tone: 'gray',
  children: [['profile', 'الملف الشخصي'], ['password', 'كلمة المرور']] };

export function menuFor() {
  const me = state.me;
  const m = isOwner() ? [...OWNER_MENU] : [HOME];
  if (me.student) m.push(STUDY);
  if (me.teacher) m.push(TEACH);
  if (adminOf().length) m.push(ADMIN);
  m.push(ACCOUNT);
  return m;
}

/** Flat list of every screen the current user can open: { view, label, group? }. */
export const allViews = () => [
  ...menuFor().flatMap((g) => (g.children
    ? g.children.map(([view, label]) => ({ view, label, group: g.id }))
    : [{ view: g.view, label: g.label }])),
  ...(isOwner() ? OWNER_HIDDEN : []),
];
