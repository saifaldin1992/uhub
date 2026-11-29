# uhub

منصة جامعية متعددة المؤسسات (جامعات ومعاهد ومدارس).

**للمطوّرين:** ابدأ من [`CONTRIBUTING.md`](CONTRIBUTING.md).

## المحتوى
- `docs/`: المعمارية (`architecture.md`)، معايير الكود (`standards.md`)، خارطة الطريق (`roadmap.md`)،
  نقل المنصة وتغيير الخدمات (`portability.md`)، سجل القرارات (`decisions.md`).
- `app/`: تطبيق الويب (Cloudflare Worker). الهوية البصرية في `app/public/brand/` فقط.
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

## تطبيق الويب (`app/`)
- يعمل على Cloudflare Workers: ملفات ثابتة في `app/public/` وعامل صغير في `app/src/worker.js` يقدّم الإعدادات ورؤوس الأمان.
- يتصل بـ Supabase مباشرة بجلسة المستخدم، وكل قراءة وكتابة تمر عبر سياسات RLS في قاعدة البيانات.
- مفتاح Supabase الموجود في `wrangler.toml` مفتاح عام (publishable) مصمَّم ليكون في الواجهة. مفتاح الخدمة لا يوضع في المستودع أبداً.
- التشغيل المحلي: `cd app && npm ci && npm run dev`.
- الاختبار الشامل: `node tests/e2e.js <accounts.json> <dir>` مع خادم محلي يعمل.

## قاعدة البيانات
- الترحيلات المعتمدة في `migrations/` مرقّمة، وتُطبَّق بالترتيب نفسه على التجربة ثم الإنتاج. التفاصيل في `migrations/README.md`.

## النشر
- كل تحديث على `main` يمس `app/` يُنشر تلقائياً إلى **التجربة** (`uhub-staging`).
- **الإنتاج** يُنشر بنقل الفرع `production` إلى commit سبق نشره وتجربته على التجربة (`git push origin <sha>:production`)، أو يدوياً من Actions.
- يحتاج سراً واحداً في المستودع: `CLOUDFLARE_API_TOKEN` (معرّف الحساب موجود في `app/wrangler.toml`).
