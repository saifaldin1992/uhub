// Arabic wording for server error messages the user may meet (the server speaks English; unknown messages pass through).
const KNOWN = [
  [/activate the institution number first/, 'فعّل رقم المؤسسة أولاً من صفحة «أرقام المؤسسات وروابطها».'],
  [/institution number is already fixed/, 'رقم المؤسسة ثابت بعد التفعيل ولا يمكن تغييره.'],
  [/number must be: type/, 'رقم المؤسسة 7 أرقام: النوع (1–5) ثم المحافظة (01–19) ثم التسلسل (0001–9999).'],
  [/governorate digits must match/, 'رقما المحافظة في رقم المؤسسة يجب أن يطابقا محافظتها.'],
  [/type digit does not match/, 'الرقم الأول يجب أن يطابق نوع المؤسسة.'],
  [/link name: 3-30/, 'اسم الرابط: من 3 إلى 30 حرفاً إنجليزياً صغيراً أو رقماً أو شَرطة، ويبدأ بحرف.'],
  [/this number is taken/, 'هذا الرقم مستخدم لمؤسسة أخرى.'],
  [/this link name is taken/, 'اسم الرابط مستخدم لمؤسسة أخرى.'],
  [/no numbers left/, 'نفدت الأرقام المتاحة لهذه الوحدة في هذه السنة.'],
  [/plan limit/, 'بلغت المؤسسة حد خطتها. تواصل مع إدارة المنصة لترقية الخطة.'],
];

export const arabicError = (message) => (KNOWN.find(([re]) => re.test(message || '')) || [null, message])[1];
