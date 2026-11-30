# دليل المطوّر — كيف تعمل على uhub

هذا الدليل يكفي لأي مبرمج ينضم إلى المشروع ليبدأ العمل في اليوم الأول.
اقرأ معه: [`docs/architecture.md`](docs/architecture.md) و[`docs/standards.md`](docs/standards.md)
و[`docs/portability.md`](docs/portability.md) و[`docs/decisions.md`](docs/decisions.md).

## 1. المتطلبات
- Node.js 22 (الإصدار مثبّت في `.nvmrc`)، وGit.
- لا حاجة لأي أداة بناء معقدة: الواجهة HTML وCSS ووحدات JavaScript أصلية (ES Modules).
- لاختبارات قاعدة البيانات محلياً: PostgreSQL 15 أو أحدث (اختياري).

## 2. التشغيل محلياً
```bash
cd app
npm ci
npm run dev          # يشغّل الواجهة على http://127.0.0.1:8787 متصلة بقاعدة البيانات التجريبية
```
التطبيق المحلي يتصل بقاعدة البيانات **التجريبية** فقط. حسابات الاختبار يعطيها مالك المشروع
في ملف خاص لا يُرفع إلى المستودع أبداً.

## 3. أين أضع الكود؟
| ما تريد فعله | المكان |
|---|---|
| شاشة جديدة | `app/public/js/features/<المجال>/<الشاشة>.js` + سطر في `js/app/registry.js` + عنصر في `js/shell/menu.js` |
| قراءة أو كتابة بيانات | دالة في `app/public/js/data/` — الشاشات لا تتصل بالخدمة مباشرة |
| أداة مشتركة (تنسيق، تحقق) | `app/public/js/core/` |
| تنسيق | `app/public/css/` باستخدام متغيرات `tokens.css` فقط |
| تغيير الاسم أو الشعار أو ألوان العلامة | `app/public/brand/` فقط |
| تغيير في قاعدة البيانات | ملف جديد مرقّم في `migrations/` (انظر `migrations/README.md`) |
| منطق يحتاج صلاحيات الخادم | `supabase/functions/<اسم>/index.ts` |

### مثال: إضافة شاشة
1. أنشئ `js/features/study/attendance.js` يصدّر `view()` (تعيد HTML) و`bind()` (تربط الأحداث، اختيارية).
2. أضف دوال البيانات التي تحتاجها في `js/data/study.js`.
3. سجّل الشاشة في `js/app/registry.js`.
4. أضفها إلى القائمة في `js/shell/menu.js` تحت المجموعة المناسبة.
5. أضف اختباراً في `app/tests/`.

## 4. قبل أن ترفع أي تغيير
```bash
cd app
npm run check                                   # معايير الكود (حجم الملفات، الطبقات، الهوية)
npm run test:e2e -- <accounts.json> <screens-dir>   # اختبارات الأدوار
npm run test:owner -- <accounts.json> <screens-dir> # اختبارات لوحة المالك
npm run test:admin -- <accounts.json> <screens-dir>     # لوحة المؤسسة
npm run test:student -- <accounts.json> <screens-dir>   # لوحة الطالب (حاسوب وموبايل)
npm run test:staff -- <accounts.json> <screens-dir>     # لوحة المدرّس والكادر الإداري
npm run test:leader -- <accounts.json> <screens-dir>    # العميد ورئيس القسم
npm run test:systems -- <accounts.json> <screens-dir>   # الأنظمة الدراسية والفترات والنقل الوظيفي
npm run test:tools -- <accounts.json> <screens-dir>     # الاستيراد، التسجيل الجماعي، تصحيح الحضور
npm run test:experience -- <accounts.json> <screens-dir> # التقويم، الواجبات، إعلانات المقرر، الإشعارات، الطباعة والموبايل
npm run test:platform -- <accounts.json> <screens-dir>   # فاتورة المالك، الرسوم البيانية، التحقق بخطوتين، تثبيت التطبيق
npm run test:services -- <accounts.json> <screens-dir>   # خدمات الطالب: الطلبات والوثائق، الانضباط، براءة الذمة، الإرشاد، الأقساط
npm run test:tenant -- <accounts.json> <screens-dir>     # أرقام المؤسسات وروابطها، الرقم الجامعي، بطاقة المؤسسة
npm run test:owner-ops -- <accounts.json> <screens-dir> # عمليات المالك: المؤسسة، المسؤولون، المدفوعات، الإعدادات
```
الفحص نفسه يعمل تلقائياً على كل Pull Request وفي كل نشر، ويمنع النشر عند المخالفة.

## 5. سير العمل
1. أنشئ فرعاً من `main`: `git checkout -b feature/<وصف-قصير>`.
2. نفّذ التغيير مع اختباراته، والتزم بـ`docs/standards.md`.
3. افتح Pull Request إلى `main` واملأ قائمة المراجعة في القالب.
4. بعد الدمج: يُنشر تلقائياً على **التجريبي** https://uhub-staging.uhubwaw.workers.dev
5. **الرئيسي لا يُنشر إلا بموافقة مالك المشروع**، عبر `git push origin <sha-مجرّب>:production`.

## 6. قواعد لا استثناء فيها
- لا أسرار في المستودع أو في الرسائل (مفاتيح، كلمات مرور، توكنات).
- الصلاحيات تُفرض في قاعدة البيانات (RLS)، والواجهة ليست حماية.
- لا يُعدَّل ملف ترحيل طُبِّق سابقاً؛ التغيير دائماً ملف جديد متوافق مع النسخة السابقة.
- مالك المنصة لا يرى بيانات الأشخاص داخل المؤسسات، ولا يُبلَّغ الطالب عند اطلاع مؤسسته على ملفه.
- النصوص الظاهرة بالعربية، والتعليقات في الكود بالإنجليزية.
