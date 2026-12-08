// Side-menu structure per role. A group has `children` (an accordion submenu); a leaf has `view`.
import { state, adminOf, registrarOf, hrOf, auditorOf, cardsOf, securityOf, isOwner, leadScope } from '../core/state.js';

const OWNER_MENU = [
  { view: 'owner', label: 'لوحة المالك', icon: 'gauge', tone: 'blue' },
  { id: 'inst', label: 'المؤسسات', icon: 'building', tone: 'green',
    children: [['institutions', 'كل المؤسسات'], ['instnumbers', 'أرقام المؤسسات وروابطها'], ['requests', 'طلبات الانضمام']] },
  { id: 'billing', label: 'الفوترة', icon: 'card', tone: 'orange',
    children: [['subscriptions', 'الاشتراكات'], ['payments', 'المدفوعات'], ['plans', 'خطط الاشتراك']] },
  { id: 'comm', label: 'التواصل', icon: 'megaphone', tone: 'pink', children: [['notices', 'إشعارات المنصة']] },
  { id: 'logs', label: 'السجلات', icon: 'list', tone: 'gray', children: [['platformlog', 'سجل المنصة'], ['platformerrors', 'أخطاء المنصة']] },
  { id: 'settings', label: 'الإعدادات', icon: 'gear', tone: 'gray', children: [['settings', 'إعدادات المنصة']] },
];
// screens opened from inside another screen (not listed in the menu); `group` keeps its menu section highlighted
const OWNER_HIDDEN = [{ view: 'institution', label: 'تفاصيل المؤسسة', group: 'inst' }, { view: 'invoice', label: 'إيصال دفع', group: 'billing' },
  { view: 'instcard', label: 'بطاقة المؤسسة', group: 'inst' }];
const HOME = { view: 'home', label: 'الرئيسية', icon: 'home', tone: 'blue' };
const STUDENT_HOME = { view: 'mydash', label: 'الرئيسية', icon: 'home', tone: 'blue' };
// student menus, adapted from the e-services portals of Iraqi universities
const STUDY = { id: 'study', label: 'أكاديمي', icon: 'book', tone: 'green',
  children: [['mycourses', 'المقررات والخطة الدراسية'], ['schedule', 'الجدول الأسبوعي'],
    ['grades', 'النتائج والسجل الأكاديمي'], ['actions', 'الحركات الأكاديمية'],
    ['advisor', 'المرشد الأكاديمي']] };
const MINE = { id: 'mine', label: 'شؤوني', icon: 'person', tone: 'indigo',
  children: [['exams', 'جدول الامتحانات'], ['myattendance', 'الغيابات'], ['myassign', 'الواجبات الدراسية'],
    ['discipline', 'الانضباط'], ['clearance', 'العهد وبراءة الذمة']] };
const REQUESTS = { view: 'myrequests', label: 'الطلبات والوثائق', icon: 'list', tone: 'orange' };
const FEES = { view: 'fees', label: 'الأقساط الدراسية', icon: 'card', tone: 'pink' };
const TEACHER_HOME = { view: 'tdash', label: 'الرئيسية', icon: 'home', tone: 'blue' };
const TEACH = { id: 'teach', label: 'التدريس', icon: 'book', tone: 'green',
  children: [['courses', 'مقرراتي'], ['schedule', 'الجدول'], ['exams', 'الامتحانات'], ['advisees', 'الإرشاد الأكاديمي']] };
const TEACH_HIDDEN = [{ view: 'tcourse', label: 'المقرر', group: 'teach' }];
// academic leadership (dean of a faculty, head of a department)
const PRESIDENCY = ['president', 'vice_president_academic', 'vice_president_admin'];
const leadGroup = (s) => ({ id: 'lead', label: s.dept ? 'رئاسة القسم' : PRESIDENCY.includes(s.role) ? 'رئاسة الجامعة' : 'العمادة',
  icon: 'gauge', tone: 'orange',
  children: [['leaddash', s.dept ? 'لوحة القسم' : 'لوحة الكلية'], ['leadstudents', 'الطلاب'], ['leadteachers', 'المدرّسون'],
    ['leadcourses', 'المقررات'], ['leadann', 'الإعلانات']] });
const LEAD_HIDDEN = [{ view: 'leadstudent', label: 'السجل الأكاديمي', group: 'lead' }];
// administrative staff (registration office)
const STAFF_HOME = { view: 'staffdash', label: 'الرئيسية', icon: 'home', tone: 'blue' };
const OFFICE = { id: 'office', label: 'الشؤون الإدارية', icon: 'people', tone: 'indigo',
  children: [['students', 'الطلاب'], ['instcourses', 'المقررات والجداول'], ['faculties', 'الكليات والأقسام'],
    ['studysys', 'الفترات الدراسية'], ['sections', 'الشعب'], ['gradetpl', 'مكوّنات الدرجة'], ['acadrules', 'القواعد الدراسية'],
    ['promotion', 'الترحيل بين المراحل'], ['calendar', 'التقويم الأكاديمي'], ['srequests', 'طلبات الطلاب'],
    ['corrections', 'تصحيح الحضور'], ['recnumbers', 'إدارة الأرقام'], ['fields', 'الحقول'], ['lists', 'القوائم والتصدير'],
    ['reports', 'الإحصائيات والتقارير']] };
// human resources and the auditor (information system roles, docs/sis/08)
const HR = { id: 'hrgroup', label: 'الموارد البشرية', icon: 'people', tone: 'green',
  children: [['recnumbers', 'إدارة الأرقام'], ['fields', 'الحقول'], ['lists', 'القوائم والتصدير'], ['reports', 'الإحصائيات والتقارير']] };
const AUDIT = { id: 'auditgroup', label: 'التدقيق', icon: 'list', tone: 'gray',
  children: [['recnumbers', 'الأرقام الصادرة'], ['lists', 'القوائم والتصدير'], ['audit', 'سجل التدقيق'],
    ['reports', 'الإحصائيات والتقارير'], ['cardlog', 'سجل البطاقات']] };
// identity cards (docs/cards): the card office; the admin also sets the numbering
const cardsGroup = (admin) => ({ id: 'cardsgroup', label: 'الهويات والبطاقات', icon: 'person', tone: 'indigo',
  children: [['cards', 'لوحة البطاقات'], ['cardsearch', 'إصدار البطاقات'], ['cardlist', 'كل البطاقات'], ['cardlog', 'سجل البطاقات'],
    ...(admin ? [['cardsettings', 'إعدادات البطاقات']] : [])] });
// access control: zones, devices, policies, exceptions, events (the admin edits; the card office registers exceptions)
const ACCESS = { id: 'accessgroup', label: 'الدخول والأجهزة', icon: 'list', tone: 'green',
  children: [['accesszones', 'المناطق ونقاط الوصول'], ['accesspolicies', 'سياسات الدخول'], ['accessgrants', 'الاستثناءات'], ['accesselevators', 'المصاعد'],
    ['accessdevices', 'الأجهزة والمزامنة'], ['accessevents', 'أحداث الدخول']] };
// the employee the admin delegated the account resets to (security_officer)
const SECURITY = { view: 'accountsec', label: 'أمن الحسابات', icon: 'person', tone: 'red' };
const CARDS_HIDDEN = [{ view: 'cardperson', label: 'ملف البطاقات', group: 'cardsgroup' },
  { view: 'cardprint', label: 'طباعة البطاقة', group: 'cardsgroup' }];
const OFFICE_HIDDEN = [
  { view: 'student', label: 'ملف الطالب', group: 'office' },
  { view: 'course', label: 'تفاصيل المقرر', group: 'office' },
];
// institution admin
const ADMIN_MENU = [
  { view: 'instdash', label: 'لوحة المؤسسة', icon: 'gauge', tone: 'blue' },
  { id: 'people', label: 'الأشخاص', icon: 'people', tone: 'indigo',
    children: [['students', 'الطلاب'], ['teachers', 'المدرّسون'], ['staff', 'الكادر الإداري'], ['import', 'استيراد من ملف'],
      ['recnumbers', 'إدارة الأرقام'], ['fields', 'الحقول'], ['lists', 'القوائم والتصدير'], ['accountsec', 'أمن الحسابات']] },
  { id: 'academic', label: 'الشؤون العلمية', icon: 'book', tone: 'green',
    children: [['faculties', 'الكليات والأقسام'], ['instcourses', 'المقررات والجداول'],
      ['studysys', 'النظام الدراسي والفترات'], ['sections', 'الشعب'], ['gradetpl', 'مكوّنات الدرجة'], ['acadrules', 'القواعد الدراسية'],
      ['promotion', 'الترحيل بين المراحل'], ['calendar', 'التقويم الأكاديمي']] },
  { id: 'instcomm', label: 'التواصل', icon: 'megaphone', tone: 'pink', children: [['announcements', 'الإعلانات']] },
  { id: 'follow', label: 'المتابعة', icon: 'list', tone: 'orange',
    children: [['srequests', 'طلبات الطلاب'], ['appeals', 'الاعتراضات'], ['corrections', 'تصحيح الحضور'],
      ['instlog', 'سجل المؤسسة'], ['audit', 'سجل التدقيق'], ['reports', 'الإحصائيات والتقارير']] },
];
const ADMIN_HIDDEN = [
  { view: 'student', label: 'ملف الطالب', group: 'people' },
  { view: 'teacher', label: 'ملف المدرّس', group: 'people' },
  { view: 'course', label: 'تفاصيل المقرر', group: 'academic' },
  { view: 'faculty', label: 'الكلية', group: 'academic' },
  { view: 'employee', label: 'الملف الوظيفي', group: 'people' },
];
const HR_HIDDEN = [{ view: 'employee', label: 'الملف الوظيفي', group: 'hrgroup' }];
const ACCOUNT = { id: 'account', label: 'الحساب', icon: 'person', tone: 'gray',
  children: [['profile', 'الملف الشخصي'], ['mycard', 'بطاقتي'], ['password', 'كلمة المرور'], ['mfa', 'التحقق بخطوتين'],
    ['appearance', 'المظهر']] };

const office = () => registrarOf().length > 0 && !adminOf().length;

function homeFor(me) {
  if (me.teacher) return TEACHER_HOME;
  if (me.student) return STUDENT_HOME;
  if (office()) return STAFF_HOME;
  return HOME;
}

export function menuFor() {
  const me = state.me;
  const m = isOwner() ? [...OWNER_MENU] : adminOf().length ? [...ADMIN_MENU] : [homeFor(me)];
  if (me.student) m.push(STUDY, MINE, REQUESTS);
  if (me.student) m.push(FEES);   // public institutions too: parallel and evening students pay instalments
  if (me.teacher) m.push(TEACH);
  if (leadScope()) m.push(leadGroup(leadScope()));
  if (office()) m.push(OFFICE);
  if (!adminOf().length && hrOf().length) m.push(HR);
  if (!adminOf().length && auditorOf().length) m.push(AUDIT);
  if (adminOf().length || cardsOf().length) m.push(cardsGroup(adminOf().length > 0), ACCESS);
  if (!adminOf().length && securityOf().length) m.push(SECURITY);
  // «بطاقتي» only for someone who belongs to an institution (the platform owner has no card)
  m.push(me.person?.institution_code ? ACCOUNT : { ...ACCOUNT, children: ACCOUNT.children.filter(([v]) => v !== 'mycard') });
  return m;
}

/** Flat list of every screen the current user can open: { view, label, group? }. */
export const allViews = () => [
  ...menuFor().flatMap((g) => (g.children
    ? g.children.map(([view, label]) => ({ view, label, group: g.id }))
    : [{ view: g.view, label: g.label }])),
  ...(isOwner() ? OWNER_HIDDEN : []),
  ...(adminOf().length ? ADMIN_HIDDEN : []),
  ...(office() ? OFFICE_HIDDEN : []),
  ...(state.me?.teacher ? TEACH_HIDDEN : []),
  ...(leadScope() ? LEAD_HIDDEN : []),
  ...(!adminOf().length && hrOf().length ? HR_HIDDEN : []),
  ...(adminOf().length || cardsOf().length ? CARDS_HIDDEN : []),
];
