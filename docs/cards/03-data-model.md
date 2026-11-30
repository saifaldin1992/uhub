# 3. نموذج البيانات والعلاقات

كل جدول يحمل `institution_code` (العزل بين المؤسسات، وقابلية النقل لقاعدة مستقلة — D1). لا جدول أشخاص جديد: البطاقة تشير إلى
`persons.id` (المعرّف الداخلي الثابت) و`person_records.id` (السجل الذي يُطبع رقمه). لا حذف: الإلغاء حالة.

```mermaid
erDiagram
  persons ||--o{ person_records : "موجود"
  persons ||--o| person_photos : "جديد في ملف الشخص"
  persons ||--o{ cards : "يحمل"
  person_records ||--o{ cards : "رقمه على البطاقة"
  cards ||--o{ card_credentials : "NFC / رقمي"
  cards ||--o{ card_events : "تاريخ الحالة"
  cards |o--o| cards : "replaces"
  card_templates ||--o{ cards : "صُمّمت بـ"
  access_zones ||--o{ access_points : "يحوي"
  access_zones ||--o{ access_zones : "حرم > مبنى > طابق"
  access_points }o--|| devices : "يقرؤها"
  access_policies ||--o{ policy_rules : "قواعد"
  access_grants }o--|| persons : "استثناء فردي"
  access_grants }o--|| access_zones : "على"
  devices ||--o{ device_sync : "مزامنة"
  devices ||--o{ access_events : "يرسل"
  card_credentials ||--o{ access_events : "مُرّرت"
```

## 3.1 الكيانات (مقابل أسماء البرومت)
| البرومت | الجدول | أهم الحقول | قيود |
|---|---|---|---|
| Person | `persons` (موجود) + `person_photos` (جديد) | الصورة: مسار التخزين الخاص، تاريخ الاعتماد، من اعتمدها | صورة معتمدة واحدة حالية لكل شخص؛ التاريخ محفوظ |
| UniversityCard | `cards` | `card_number` (تسلسل المؤسسة: بادئة + رقم بعدد خانات تحدده المؤسسة — C2)، `issue_no` (1،2،3…)، `person_id`، `record_id`، `kinds[]` (printed/nfc/digital)، `status`، `issued_on`، `expires_on`، `replaces_card_id`، `template_id`، `snapshot jsonb` (ما طُبع)، `issued_by` | فريد: (المؤسسة، رقم البطاقة)؛ بطاقة فعالة واحدة لكل (شخص، سجل) ما لم تسمح الإعدادات (C4) |
| CardCredential | `card_credentials` | `card_id`، `kind` nfc/digital، `nfc_uid_hash` + آخر 4 أرقام للعرض، `token_version`، `status`، `bound_at`، `revoked_at` | فريد: معرّف NFC فعال واحد في المؤسسة؛ المعرّف الخام لا يُعرض |
| DigitalCard | ضمن `card_credentials` (kind = digital) | `token_version` يتغير عند الإبطال فتبطل كل الرموز السابقة | الرمز نفسه لا يُخزَّن؛ يُوقَّع عند الطلب |
| CardIssuanceHistory | `card_events` | `card_id`، `from_status`، `to_status`، `event`، `reason_code`، `note`، `by`، `at` | إضافة فقط — لا تعديل ولا حذف |
| AccessPoint | `access_zones` + `access_points` | المنطقة: حرم/مبنى/طابق/مختبر/مكتبة/إدارية/مصعد؛ النقطة: باب/بوابة/قارئ مصعد، `direction_capable`، `device_id` | |
| AccessPolicy | `access_policies` + `policy_rules` | السياسة حسب الفئة (طالب/تدريسي/موظف/خارجي/زائر)؛ القاعدة: المنطقة، الأيام، الساعات، التواريخ | تُدار من الإعدادات لا من الكود |
| AccessPermission | (محسوبة) | الصلاحية الفعلية = سياسة الفئة + المنح الفردية − الإيقاف | دالة على الخادم تُرجع قرار السماح وسببه |
| PermissionException | `access_grants` | الشخص، المنطقة/المصعد/الطوابق، `from`، `to`، `reason_code`، `approved_by`، `approval_ref`، `status` | انتهاء تلقائي يومي؛ لا تشخيص طبي — رمز سبب فقط |
| AccessEvent | `access_events` | `device_id`، `point_id`، `card_id`، `person_id`، `at`، `direction` (in/out/unknown)، `result`، `deny_reason`، `device_event_id` | فريد (`device_id`, `device_event_id`) لمنع التكرار؛ احتفاظ C5 |
| Device | `devices` | النوع (قارئ، وحدة أبواب، وحدة مصاعد)، المزوّد، `adapter`، `token_hash`، `last_seen` | |
| DeviceSyncLog | `device_sync` | لكل جهاز وتغيير: الحالة (queued/sent/acked/failed)، المحاولات، الخطأ | |
| (إعدادات) | `card_settings` | `institution_code`، `prefix`، `start_no`، `digits`، `last_no`، `allow_two_active` (C4) | صف واحد لكل مؤسسة؛ `last_no` لا ينقص |
| AuditLog | `audit_events` (موجود) | يُعاد استعماله: المشغلات نفسها تسجل كل جدول جديد | لا يُعدَّل |

## 3.2 قواعد تمنع الأخطاء في القاعدة نفسها
- رقم الشخص لا يتغير (موجود) — وإصدار/استبدال البطاقة لا يمس `persons` ولا `person_records`.
- الحالات النهائية للبطاقة لا تعود فعالة (مشغل حارس، كما `guard_person_records`).
- بطاقة فعالة واحدة لكل (شخص، سجل) — فهرس فريد جزئي.
- معرّف NFC فعال واحد في المؤسسة — فهرس فريد جزئي على `nfc_uid_hash`.
- البطاقة لا تُصدر لسجل غير نشط؛ وانتهاء السجل يوقف بطاقاته تلقائياً (C3) — مشغل على `person_records`.
- أحداث الأجهزة لا تُدرج مرتين — فريد (`device_id`, `device_event_id`).
- RLS على كل جدول: موظف البطاقات والمسؤول للمؤسسة، المدقق قراءة، المالك لا شيء (أعداد عبر دالة).
