// The content of the demo institution «جامعة العرض» (staging only): a public university in Baghdad with two colleges, four
// departments, a study plan of 8 courses per department over 4 stages, teachers, staff and students in morning, evening and
// parallel study. All names are invented.
module.exports = {
  institution: { code: '700', name: 'جامعة العرض', gov: '01', slug: 'demo-uni', adminName: 'مدير جامعة العرض (عرض)' },
  terms: [
    { code: '2025-2', name: 'الفصل الثاني 2025/2026', kind: 'semester', starts_on: '2026-02-15', ends_on: '2026-06-30' },
    { code: '2026-1', name: 'الفصل الأول 2026/2027', kind: 'semester', starts_on: '2026-09-15', ends_on: '2027-01-31', current: true },
  ],
  faculties: [
    { code: '01', name: 'كلية الهندسة', departments: ['قسم الهندسة المدنية', 'قسم هندسة الحاسوب'] },
    { code: '02', name: 'كلية الإدارة والاقتصاد', departments: ['قسم المحاسبة', 'قسم إدارة الأعمال'] },
  ],
  // 8 courses per department: [code, name, credits, stage]
  courses: {
    'قسم الهندسة المدنية': [['CE101', 'الرياضيات الهندسية 1', 3, 1], ['CE102', 'الرسم الهندسي', 2, 1], ['CE201', 'مقاومة المواد', 3, 2],
      ['CE202', 'المساحة', 3, 2], ['CE301', 'تصميم الخرسانة', 3, 3], ['CE302', 'ميكانيك التربة', 3, 3], ['CE401', 'إدارة المشاريع', 2, 4],
      ['CE402', 'مشروع التخرج', 4, 4]],
    'قسم هندسة الحاسوب': [['CP101', 'أساسيات البرمجة', 3, 1], ['CP102', 'الدوائر الكهربائية', 3, 1], ['CP201', 'هياكل البيانات', 3, 2],
      ['CP202', 'التصميم المنطقي', 3, 2], ['CP301', 'قواعد البيانات', 3, 3], ['CP302', 'شبكات الحاسوب', 3, 3], ['CP401', 'أمن المعلومات', 3, 4],
      ['CP402', 'مشروع التخرج', 4, 4]],
    'قسم المحاسبة': [['AC101', 'مبادئ المحاسبة', 3, 1], ['AC102', 'مبادئ الاقتصاد', 2, 1], ['AC201', 'المحاسبة المتوسطة', 3, 2],
      ['AC202', 'الإحصاء', 3, 2], ['AC301', 'محاسبة التكاليف', 3, 3], ['AC302', 'المحاسبة الحكومية', 3, 3], ['AC401', 'التدقيق', 3, 4],
      ['AC402', 'بحث التخرج', 2, 4]],
    'قسم إدارة الأعمال': [['BA101', 'مبادئ الإدارة', 3, 1], ['BA102', 'مهارات الحاسوب', 2, 1], ['BA201', 'السلوك التنظيمي', 3, 2],
      ['BA202', 'التسويق', 3, 2], ['BA301', 'إدارة الموارد البشرية', 3, 3], ['BA302', 'الإدارة المالية', 3, 3], ['BA401', 'الإدارة الاستراتيجية', 3, 4],
      ['BA402', 'بحث التخرج', 2, 4]],
  },
  teachers: [
    { name: 'د. علي حسين الجبوري (عرض)', faculty: '01', rank: 'assistant_professor', dean: true },
    { name: 'د. زينب كاظم العبيدي (عرض)', faculty: '01', rank: 'lecturer', head: 'قسم هندسة الحاسوب' },
    { name: 'م. حيدر عباس الموسوي (عرض)', faculty: '01', rank: 'assistant_lecturer' },
    { name: 'د. سارة محمود الدليمي (عرض)', faculty: '02', rank: 'professor', dean: true },
    { name: 'د. مصطفى جاسم التميمي (عرض)', faculty: '02', rank: 'lecturer', head: 'قسم المحاسبة' },
    { name: 'م. نور عادل الربيعي (عرض)', faculty: '02', rank: 'assistant_lecturer' },
  ],
  staff: [
    { name: 'أحمد سعد الكعبي (عرض)', job: 'مسؤول شعبة التسجيل', roles: [] },
    { name: 'هدى فاضل الشمري (عرض)', job: 'مسؤولة الموارد البشرية', roles: ['hr'] },
    { name: 'كرار ماجد العزاوي (عرض)', job: 'مسؤول الهويات والبطاقات', roles: ['card_officer'] },
    { name: 'رنا يوسف الخفاجي (عرض)', job: 'مسؤولة أمن الحسابات', roles: ['security_officer'] },
  ],
  firstNames: ['محمد', 'فاطمة', 'حسن', 'مريم', 'عمر', 'آية', 'يوسف', 'زهراء', 'عبدالله', 'سجى', 'أمير', 'رقية', 'مرتضى', 'دعاء',
    'سيف', 'بنين', 'علي', 'نبأ', 'حمزة', 'تبارك'],
  lastNames: ['الساعدي', 'الحسيني', 'العامري', 'البياتي', 'الزبيدي', 'الطائي', 'الجنابي', 'الخزرجي', 'الكناني', 'السعدي'],
  // 40 students: 10 per department, stages 1–4; morning/central most, some evening and parallel (they pay instalments)
  study: [['morning', 'central'], ['morning', 'central'], ['morning', 'central'], ['morning', 'parallel'], ['evening', 'evening']],
  fees: { parallel: 1500000, evening: 1000000 },
};
