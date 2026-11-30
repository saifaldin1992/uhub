# 3. مخطط قاعدة البيانات والعلاقات (ERD)

```mermaid
erDiagram
  GOVERNORATES ||--o{ INSTITUTIONS : "رمز المحافظة"
  INSTITUTION_TYPES ||--o{ INSTITUTIONS : "النوع"
  INSTITUTIONS ||--o{ ORG_UNITS : "تضم"
  ORG_UNITS ||--o{ ORG_UNITS : "وحدة أم"
  INSTITUTIONS ||--o{ PROGRAMS : "تقدم"
  ORG_UNITS ||--o{ PROGRAMS : "يتبع"
  PERSONS ||--o{ PERSON_RECORDS : "له سجلات"
  INSTITUTIONS ||--o{ PERSON_RECORDS : "تُصدر"
  RECORD_CATEGORIES ||--o{ PERSON_RECORDS : "فئة"
  RECORD_COUNTERS ||--o{ PERSON_RECORDS : "تسلسل"
  PERSON_RECORDS ||--o| PERSON_RECORDS : "السجل السابق"
  ADMISSIONS ||--o| PERSON_RECORDS : "يُنشئ"
  PERSON_RECORDS ||--o{ ACADEMIC_ENROLLMENTS : "انتساب أكاديمي"
  PROGRAMS ||--o{ ACADEMIC_ENROLLMENTS : ""
  ORG_UNITS ||--o{ ACADEMIC_ENROLLMENTS : ""
  PERSON_RECORDS ||--o{ RECORD_STATUS_EVENTS : "حالات"
  PERSON_RECORDS ||--o{ COURSE_REGISTRATIONS : "تسجيل مقررات"
  COURSE_REGISTRATIONS ||--o| RESULTS : "نتيجة"
  PERSON_RECORDS ||--o{ EMPLOYMENT_ASSIGNMENTS : "انتساب وظيفي"
  ORG_UNITS ||--o{ EMPLOYMENT_ASSIGNMENTS : ""
  DECISIONS ||--o{ RECORD_STATUS_EVENTS : "سند"
  DECISIONS ||--o{ ACADEMIC_ENROLLMENTS : "سند"
  DECISIONS ||--o{ EMPLOYMENT_ASSIGNMENTS : "سند"
  PERSONS ||--o{ USER_ACCOUNTS : "حساب دخول"
  USER_ACCOUNTS ||--o{ ROLE_ASSIGNMENTS : "أدوار"
  INSTITUTIONS ||--o{ AUDIT_EVENTS : ""
```

## 3.1 الكيانات (14 المطلوبة)
| # | الكيان | الجدول | ملاحظة |
|---|---|---|---|
| 1 | المؤسسات | `institutions` | موجود؛ يُضاف `type_code`، والرقم يُثبت. المفتاح الداخلي `id`. |
| 2 | المحافظات | `governorates` | جديد؛ مرجعي بيد المالك (⚠ Q1). |
| 3 | الكليات والمعاهد والمراكز | `org_units` (نوع college/institute/center) | جديد، يحل تدريجياً محل `faculties`. |
| 4 | الأقسام والوحدات التنظيمية | `org_units` (نوع department/admin_unit) | الهيكل الشجري بتواريخ سريان. |
| 5 | الأشخاص | `persons` | موجود؛ معرّف داخلي ثابت + رمز عرض `P-000123`. |
| 6 | أرقام السجلات الصادرة | `person_records` | جديد؛ لب المعيار. |
| 7 | الانتسابات الأكاديمية | `academic_enrollments` | جديد؛ الوحدة، القسم، البرنامج، نوع الدراسة، المرحلة، بتاريخ سريان. |
| 8 | التسجيلات الدراسية | `course_registrations` | امتداد لـ `enrollments` الحالي مرتبطاً بالسجل. |
| 9 | السجلات الأكاديمية والنتائج | `results` | امتداد لـ `grades` الحالي. |
| 10 | الانتسابات الوظيفية | `employment_assignments` | جديد. |
| 11 | الانتقالات والتغييرات | `record_status_events` + `decisions` | جديد. |
| 12 | المستخدمون والأدوار | `user_accounts` (Auth) + `role_assignments` | موجود؛ النطاق يشمل الوحدة. |
| 13 | سجل التدقيق | `audit_events` | جديد إلحاقي، يحل محل `audit_log` تدريجياً. |
| 14 | إعدادات الإصدار والتسلسل | `record_categories` + `record_counters` + `numbering_settings` | جديد. |

## 3.2 القيود الأساسية
- `institutions.number` فريد وغير قابل للتعديل بعد الإصدار (مشغّل يمنع التعديل).
- `person_records`: فريد على `full_number`، وفريد على `(institution_id, issue_year, category, seq)`.
- لا يُحذف أي صف من `person_records` (لا صلاحية حذف + مشغّل يرفض الحذف). الإلغاء = حالة `cancelled`.
- سجل طالب **نشط واحد** على الأكثر لكل (شخص، مؤسسة، برنامج) — فهرس فريد جزئي على السجلات النشطة.
- انتساب أكاديمي **حالي واحد** لكل سجل طالب (فهرس فريد جزئي على `valid_to is null`).
- كل الجداول المؤسسية تحمل `institution_id` وتحميها RLS.

## 3.3 الترحيل من المخطط الحالي (تجميعي، متوافق مع النسخة السابقة)
1. إضافة الجداول الجديدة دون حذف القديمة.
2. نسخ `faculties`/`departments` إلى `org_units`، و`students`/`teachers` إلى `academic_enrollments`/`employment_assignments`.
3. إصدار أرقام سجلات بالمعيار الجديد لبيانات التجربة (⚠ Q3)؛ الرئيسي فارغ.
4. نقل الشاشات إلى الجداول الجديدة، ثم إيقاف الكتابة في القديمة، ثم حذفها في تحديث لاحق.
