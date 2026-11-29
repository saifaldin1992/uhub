# uhub

منصة جامعية متعددة المؤسسات (جامعات ومعاهد ومدارس).

## المحتوى
- `index.html`: نموذج تجريبي للواجهة (بيانات محلية في المتصفح، لا يُستخدم مع بيانات حقيقية).
- `db/schema.sql`: المخطط الأساسي.
- `db/security.sql`: الأساس الأمني (RLS وأدوار وسجل تدقيق وبلاغات).
- `db/profile-access.sql`: قراءة ملف الطالب مع التسجيل.
- `db/platform-owner.sql`: صلاحيات مالك المنصة وحالة المؤسسة.
- `db/accounts.sql`: قواعد الرقم الثابت وكلمات المرور.
- `db/restrictions.sql`: التقييد على مستوى الفرد والاعتراضات.
- `tools/import.js`: التحقق من ملفات CSV وإنتاج `out/data.json`.
- `tools/load.js`: تحميل البيانات إلى PostgreSQL في معاملة واحدة.
- `tools/provision-accounts.js`: إنشاء حسابات Supabase Auth.
- `templates/`: قوالب CSV، والمواصفة في `docs/import-standard.md`.

## الاختبار المحلي
`db/test-restrictions.sh` و`db/restriction-checks.sh` و`db/security-test.sh` تحتاج PostgreSQL محلياً وتعمل على قاعدة اختبار مؤقتة.

## الأسرار
لا تُكتب أي أسرار أو كلمات مرور في المستودع. متغيرات البيئة فقط: `DATABASE_URL` و`SUPABASE_SERVICE_KEY` و`IMPORT_DEFAULT_PASSWORD`.
