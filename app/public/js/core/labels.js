// Arabic labels for codes stored in the database.
export const DAYS = ['الأحد', 'الاثنين', 'الثلاثاء', 'الأربعاء', 'الخميس', 'الجمعة', 'السبت'];

export const CAP_NAMES = {
  view_grades: 'عرض العلامات', edit_profile: 'تعديل البيانات', report: 'الإبلاغ',
  grades: 'إدخال العلامات', attendance: 'تسجيل الغياب', assignments: 'الواجبات',
  announcements: 'الإعلانات', exams: 'الامتحانات',
};

export const LEVELS = { normal: 'عادي', limited: 'مقيّد', blocked: 'محظور' };

export const GOV_NAMES = {
  '01': 'بغداد', '02': 'البصرة', '03': 'نينوى', '04': 'الأنبار', '05': 'بابل',
  '06': 'كربلاء', '07': 'واسط', '08': 'صلاح الدين', '09': 'ديالى', '10': 'كركوك',
  '11': 'ميسان', '12': 'ذي قار', '13': 'المثنى', '14': 'القادسية', '15': 'النجف',
  '16': 'أربيل', '17': 'السليمانية', '18': 'دهوك', '19': 'حلبجة',
};

export const TYPE_NAMES = { university: 'جامعة', technical_university: 'جامعة تقنية', college: 'كلية مستقلة', institute: 'معهد مستقل' };
/** Units inside an institution (stored in the faculties table), study shift and degree (Iraqi higher education). */
export const UNIT_KINDS = { college: 'كلية', institute: 'معهد', center: 'مركز' };
export const SHIFTS = { morning: 'صباحي', evening: 'مسائي' };
export const DEGREES = { technical_diploma: 'دبلوم تقني', bachelor: 'بكالوريوس', higher_diploma: 'دبلوم عالي', master: 'ماجستير', phd: 'دكتوراه' };
export const STATUS_NAMES = { active: 'نشطة', restricted: 'مقيّدة', suspended: 'معطّلة' };
export const SUB_STATUS = { trial: 'تجريبي', active: 'فعّال', past_due: 'دفعة متأخرة', cancelled: 'ملغى' };
export const APPEAL_STATUS = { pending: 'قيد المراجعة', accepted: 'مقبول', rejected: 'مرفوض' };

export const AUDIT_ACTIONS = {
  'institution.subscription_changed': 'تعديل اشتراك',
  'institution.updated': 'تعديل بيانات مؤسسة',
  'platform.plan_changed': 'تعديل خطة',
  'platform.notice_posted': 'نشر إشعار',
  'platform.round3_opened': 'فتح الدور الثالث', 'platform.round3_closed': 'إغلاق الدور الثالث',
  'institution.request_approved': 'قبول طلب انضمام',
  'institution.request_rejected': 'رفض طلب انضمام',
  'institution.created': 'إنشاء مؤسسة',
  'institution.status_changed': 'تغيير حالة مؤسسة',
  'institution.admin_created': 'إنشاء مسؤول مؤسسة',
  'import.load': 'استيراد بيانات',
  'institution.payment_recorded': 'تسجيل دفعة',
  'institution.payment_voided': 'إلغاء دفعة',
  'institution.admin_revoked': 'سحب صلاحية مسؤول',
  'institution.admin_password_reset': 'إعادة تعيين كلمة مرور مسؤول',
  'platform.settings_changed': 'تعديل إعدادات المنصة',
  'platform.notice_deleted': 'حذف إشعار',
};

export const STUDENT_STATUS = { active: 'مستمر', suspended: 'موقوف', graduated: 'متخرج', withdrawn: 'منسحب' };
export const TEACHER_PERMS = {
  grades: 'إدخال العلامات', attendance: 'تسجيل الغياب', assignments: 'الواجبات', announcements: 'الإعلانات', exams: 'الامتحانات',
};
export const STUDENT_CAPS = { view_grades: 'عرض العلامات', edit_profile: 'تعديل البيانات', report: 'الإبلاغ' };
export const ATTENDANCE = { present: 'حاضر', absent: 'غائب', excused: 'بعذر' };
export const CALENDAR_KINDS = { holiday: 'عطلة', exams: 'امتحانات', registration: 'تسجيل', event: 'مناسبة' };
export const AUDIENCES = { all: 'الجميع', students: 'الطلاب', teachers: 'المدرّسون' };

/** Institution-level events shown in the institution log. */
export const INSTITUTION_ACTIONS = {
  'academic.rules_saved': 'حفظ القواعد الدراسية', 'promotion.applied': 'تطبيق قرارات الترحيل',
  'person.created': 'إنشاء حساب', 'person.password_reset': 'إعادة تعيين كلمة مرور', 'person.updated': 'تعديل بيانات شخص',
  'person.restriction_changed': 'تغيير تقييد', 'person.capability_changed': 'تغيير صلاحية خدمة',
  'teacher.permissions_changed': 'تغيير صلاحيات مدرّس', 'student.profile_viewed': 'اطلاع على ملف طالب',
  'announcement.posted': 'نشر إعلان', 'announcement.deleted': 'حذف إعلان', 'person.appeal_decided': 'قرار اعتراض',
  'staff.position_changed': 'تغيير الموقع الوظيفي', 'staff.role_changed': 'تغيير دور إداري',
  'staff.leader_set': 'تعيين عميد أو رئيس قسم', 'course.teacher_assigned': 'تعيين مدرّس مقرر',
  'institution.study_system_changed': 'تغيير النظام الدراسي', 'institution.current_term_set': 'تحديد الفترة الحالية',
  'attendance.correction_requested': 'طلب تصحيح حضور', 'attendance.correction_decided': 'قرار تصحيح حضور',
  'request.submitted': 'تقديم طلب طالب', 'request.decided': 'قرار على طلب طالب', 'student.advisor': 'تعيين مرشد أكاديمي',
  'institution.ownership': 'تغيير نوع المؤسسة', 'account.password_reset': 'إعادة تعيين كلمة مرور حساب',
  'institution.activated': 'تفعيل رقم المؤسسة', 'person.name_en': 'تعديل الاسم بالإنجليزية',
  'person.mfa_reset': 'إعادة ضبط التحقق بخطوتين', 'fields.saved': 'حفظ حقل', 'fields.removed': 'إزالة حقل',
  'fields.value': 'تعديل بيانات إضافية', 'safety.access_approved': 'موافقة على اطلاع', 'lists.exported': 'عرض أو تصدير قائمة',
  'grades.template_saved': 'حفظ قالب مكوّنات الدرجة', 'sections.saved': 'حفظ شعب المؤسسة', 'grades.parts_saved': 'حفظ درجات المكوّنات',
};

/** Arabic name of any audit event (falls back to the stored code). */
export const actionName = (code) => INSTITUTION_ACTIONS[code] || AUDIT_ACTIONS[code] || code;

export const PAYMENT_METHODS = { transfer: 'تحويل بنكي', cash: 'نقداً', card: 'بطاقة', other: 'أخرى' };

/* student services (Iraqi terms) */
export const REQUEST_KINDS = {
  continuation: 'تأييد استمرارية بالدوام', graduation_letter: 'تأييد تخرج', transcript: 'كشف درجات مصدّق',
  no_objection: 'كتاب عدم ممانعة', postponement: 'تأجيل السنة الدراسية', hosting: 'طلب استضافة', transfer: 'طلب انتقال',
  recheck: 'إعادة تدقيق درجة امتحانية', other: 'طلب آخر',
};
export const REQUEST_STATUS = { pending: 'قيد الانتظار', in_progress: 'قيد الإنجاز', ready: 'جاهز للاستلام', done: 'منجز', rejected: 'مرفوض' };
export const REQUEST_TONE = { pending: '', in_progress: 'warn', ready: 'ok', done: 'ok', rejected: 'bad' };
export const RECORD_CATEGORIES = { discipline: 'الانضباط', custody: 'العهد', action: 'الحركات الأكاديمية', advisor_note: 'ملاحظات المرشد' };
export const FEE_KINDS = { fee: 'قسط مستحق', discount: 'تخفيض', payment: 'دفعة مسددة', refund: 'مبلغ مسترد' };
export const OWNERSHIP = { public: 'حكومية', private: 'أهلية' };

/* record numbers (docs/sis/06-07) */
export const RECORD_CATEGORY = { 1: 'طالب', 2: 'هيئة تدريسية', 3: 'موظف إداري', 4: 'محاضر خارجي / متعاقد' };
export const RECORD_STATUS = { active: 'نشط', suspended: 'موقوف مؤقتاً', ended: 'منتهٍ', cancelled: 'ملغى' };
export const RECORD_TONE = { active: 'ok', suspended: 'warn', ended: '', cancelled: 'bad' };
export const CHANNELS = { central: 'قبول مركزي', parallel: 'تعليم موازي', evening: 'دراسة مسائية', postgraduate: 'دراسات عليا',
  transfer_in: 'انتقال وارد', other: 'أخرى' };
export const RANKS = { '': '—', assistant_lecturer: 'مدرس مساعد', lecturer: 'مدرس', assistant_professor: 'أستاذ مساعد', professor: 'أستاذ' };
export const CONTRACTS = { permanent: 'ملاك دائم', contract: 'عقد', external: 'محاضر خارجي', secondment: 'تنسيب' };

/* university cards (docs/cards) */
export const CARD_STATUS = { pending: 'قيد الإصدار', active: 'فعالة', suspended: 'موقوفة مؤقتاً', lost: 'مفقودة', cancelled: 'ملغاة',
  expired: 'منتهية', replaced: 'مستبدلة' };
export const CARD_TONE = { pending: 'warn', active: 'ok', suspended: 'warn', lost: 'bad', cancelled: 'bad', expired: '', replaced: '' };
export const CARD_KINDS = { printed: 'مطبوعة', nfc: 'NFC', digital: 'رقمية' };
export const CARD_EVENTS = { ISSUED: 'إصدار', ACTIVATED: 'تفعيل', SUSPENDED: 'إيقاف مؤقت', RESUMED: 'إعادة تفعيل', LOST: 'إبلاغ فقدان',
  CANCELLED: 'إلغاء', EXPIRED: 'انتهاء', REPLACED: 'استبدال', RENEWED: 'تجديد', AUTO_SUSPENDED: 'إيقاف تلقائي (انتهاء السجل)' };

/* access control (docs/cards 04–05) */
export const ZONE_KINDS = { campus: 'حرم', building: 'مبنى', floor: 'طابق', area: 'منطقة', lab: 'مختبر', library: 'مكتبة', admin: 'منطقة إدارية',
  staff: 'منطقة الكادر', elevator: 'مصعد' };
export const POINT_KINDS = { gate: 'بوابة', door: 'باب', turnstile: 'حاجز دوّار', elevator_reader: 'قارئ مصعد' };
export const DEVICE_KINDS = { reader: 'قارئ', door_controller: 'وحدة تحكم أبواب', elevator_controller: 'وحدة تحكم مصاعد' };
export const GRANT_REASONS = { MOBILITY: 'ظرف حركي', HEALTH_TEMP: 'ظرف صحي مؤقت', DUTY: 'مهمة عمل', EVENT: 'فعالية', OTHER: 'أخرى' };
export const DENY_REASONS = { UNKNOWN_CARD: 'بطاقة غير معروفة', CARD_NOT_ACTIVE: 'بطاقة غير فعالة', RECORD_NOT_ACTIVE: 'سجل غير نشط',
  NO_PERMISSION: 'لا صلاحية للمنطقة', OUTSIDE_HOURS: 'خارج الوقت المسموح', UNKNOWN_POINT: 'نقطة غير معروفة' };

/** The year of study (المرحلة) a course belongs to in the study plan. */
export const STAGES = { '': 'غير محددة', 1: 'الأولى', 2: 'الثانية', 3: 'الثالثة', 4: 'الرابعة', 5: 'الخامسة', 6: 'السادسة', 7: 'السابعة', 8: 'الثامنة' };
