# سجل النشر على الإنتاج

## 2026-11-30 — نظام المعلومات الجامعي (المراحل 1–8) — بموافقة المالك الصريحة في المحادثة
### قبل النشر (النسخة الاحتياطية)
قاعدة الإنتاج `uhub-production` (`pgjfjxscjfzmpqwtshkj`) كانت **فارغة من البيانات**: 0 مؤسسة، 0 شخص، 0 طالب، 0 مدرّس، 0 دور،
0 حساب دخول. لا بيانات تُنسخ؛ حُفظت صورة المخطط للرجوع إليها:
- الترحيلات المطبقة: 0001–0005.
- 23 جدولاً، 32 دالة، 42 سياسة RLS، 4 مشغلات. الجداول: announcements, attendance, audit_log, class_meetings, courses,
  departments, enrollments, exams, faculties, grades, id_counters, institutions, person_capability_denials, person_restriction_log,
  persons, restriction_appeals, role_assignments, roles, safety_access_log, safety_access_requests, safety_reports, students, teachers.
- لا دوال طرفية.

**الرجوع عند الفشل:** بما أن القاعدة فارغة، يكون الرجوع بإعادة إنشاء المشروع وتطبيق 0001–0005، أو بنسخة Supabase اليومية.

### قاعدة البيانات (تم)
- طُبّقت الترحيلات 0006–0037 على الإنتاج بالترتيب. 0014 نفّذه المالك بنفسه في محرر SQL (انتهت مهلة طلب الموافقة).
  0025–0028 و0032–0034 و0035–0037 طُبّقت مجمّعة. خطوة D13 في 0024 (ترقيم الموجودين) لم تُشغَّل لأن القاعدة بلا أشخاص.
- **مطابقة الإنتاج مع التجريبي:** 135 دالة، 52 جدولاً، 125 سياسة، 37 مشغلاً — متطابقة بالأسماء؛ نصوص الدوال متطابقة بعد
  تجاهل التعليقات والمسافات؛ صلاحيات الجداول والدوال متطابقة.

### الدوال الطرفية (تم)
record-sign-in (بلا JWT)، sis-accounts، owner-create-admin، owner-reset-admin، institution-accounts — بصمتها مطابقة للتجريبي.
owner-reset-admin وinstitution-accounts كانت على التجريبي بنسخة أقدم بقليل من المستودع؛ نُشرت نسخة المستودع على التجريبي أيضاً
واختُبرت (المالك 37/37، المسؤول 26/26 ومنها إعادة تعيين كلمة المرور).

### التطبيق
`git push origin 229eb10:production` — وافق المالك على GitHub، ونجح سير «Release to production» بكل خطواته (فحص المعايير، Damm، النشر،
اختبار الدخان) في 2026-11-30 18:42 UTC. التطبيق يتصل بقاعدة الإنتاج `pgjfjxscjfzmpqwtshkj`.

### حساب المالك
الرقم 9000000000000019. أنشأ المالك حساب الدخول بنفسه في لوحة Supabase بكلمة مرور لم تُرسل في المحادثة، ثم رُبط بدور
`platform_owner`. تحقق SQL بجلسته: is_platform_owner = true، my_account_status يعمل، owner_platform_stats يعمل.

**رابط الإنتاج:** https://uhub-production.uhubwaw.workers.dev
