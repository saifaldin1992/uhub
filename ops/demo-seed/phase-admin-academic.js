// Demo seed, admin: courses with stage and teacher, the weekly timetable, exams, enrolments (the previous term for the
// stage below, the current term for the stage now), instalments for evening and parallel students, announcements, the
// academic calendar, deans, heads of department and academic advisors.
const ROOMS = ['A-101', 'A-102', 'B-201', 'B-202', 'C-301', 'مختبر 1', 'مختبر 2'];
const SLOTS = [['08:30', '10:00'], ['10:15', '11:45'], ['12:00', '13:30']];

module.exports = async function academic(s, { save, state, log, data, code }) {
  const teachersOf = (fac) => state.teachers.filter((t) => t.faculty === fac);
  const plan = [];
  Object.entries(data.courses).forEach(([dept, list]) => {
    const fac = state.depts[dept].faculty;
    list.forEach(([c, name, credits, stage], i) => {
      const t = teachersOf(fac)[i % teachersOf(fac).length];
      plan.push({ dept, faculty_code: fac, code: c, name, credits, stage, teacher_id: t.person, department_id: state.depts[dept].id,
        days: [(i * 2) % 5, (i * 2 + 2) % 5], slot: SLOTS[i % 3], room: ROOMS[i % ROOMS.length] });
    });
  });
  const res = await s.run(async (M, d) => {
    const out = { courses: {}, err: [] };
    const e = (r) => { if (r && r.error) out.err.push(r.error.message); return r; };
    for (const c of d.plan) {
      const r = e(await M.structure.createCourse({ institution_code: d.code, faculty_code: c.faculty_code, code: c.code, name: c.name,
        credits: c.credits, stage: c.stage, teacher_id: c.teacher_id, department_id: c.department_id }));
      if (!r.data) continue;
      out.courses[c.code] = r.data.id;
      for (const day of c.days) e(await M.structure.addMeeting({ course_id: r.data.id, day_of_week: day, start_time: c.slot[0], end_time: c.slot[1], room: c.room }));
      const ex = new Date(Date.UTC(2027, 0, 10 + (c.stage * 3) + (c.code.charCodeAt(4) % 3))).toISOString().slice(0, 10);
      e(await M.structure.addExam({ course_id: r.data.id, exam_date: ex, start_time: '09:00', room: 'القاعة الكبرى' }));
    }
    // enrolments: current term (2026-1) in the student's stage; previous term (2025-2) in the stage below
    const rows = [];
    for (const st of d.students) {
      for (const c of d.plan.filter((p) => p.dept === st.dept)) {
        if (c.stage === st.level) rows.push({ student_id: st.person, course_id: out.courses[c.code], semester: '2026-1', record_id: st.record });
        if (c.stage === st.level - 1) rows.push({ student_id: st.person, course_id: out.courses[c.code], semester: '2025-2', record_id: st.record });
      }
    }
    for (let i = 0; i < rows.length; i += 200) e(await M.structure.enrollMany(rows.slice(i, i + 200)));
    out.enrolled = rows.length;
    // instalments: evening and parallel students (public institutions too)
    const today = new Date().toISOString().slice(0, 10);
    for (const st of d.students.filter((x) => x.channel !== 'central')) {
      const total = d.fees[st.channel];
      e(await M.services.addFee({ institution_code: d.code, student_id: st.person, kind: 'fee', amount_iqd: total / 2, term: '2026-1',
        description: 'القسط الأول', due_on: '2026-10-15', on_date: '2026-09-20' }));
      e(await M.services.addFee({ institution_code: d.code, student_id: st.person, kind: 'fee', amount_iqd: total / 2, term: '2026-1',
        description: 'القسط الثاني', due_on: '2027-02-15', on_date: '2026-09-20' }));
      e(await M.services.addFee({ institution_code: d.code, student_id: st.person, kind: 'payment', amount_iqd: total / 2, term: '2026-1',
        description: 'دفعة القسط الأول', reference: `وصل ${st.person.slice(0, 6)}`, on_date: today }));
    }
    e(await M.structure.postAnnouncement(d.code, 'بدء الامتحانات النهائية للفصل الأول', 'تبدأ الامتحانات النهائية في 10 كانون الثاني 2027. راجعوا جدول الامتحانات في حساباتكم.', 'all'));
    e(await M.structure.postAnnouncement(d.code, 'تحديث بيانات الطلبة', 'على جميع الطلبة تحديث رقم الهاتف والبريد في الملف الشخصي قبل نهاية الشهر.', 'students'));
    e(await M.structure.postAnnouncement(d.code, 'اجتماع مجلس الكلية', 'اجتماع الهيئة التدريسية يوم الأحد القادم الساعة 11 صباحاً.', 'teachers'));
    for (const ev of d.calendar) e(await M.structure.addCalendarEvent({ institution_code: d.code, ...ev }));
    for (const t of d.teachers) {
      if (t.dean) e(await M.leader.setLeader(d.code, 'dean', t.faculty, t.person));
      if (t.head) e(await M.leader.setLeader(d.code, 'head_of_department', d.depts[t.head].id, t.person));
    }
    for (const st of d.students.filter((_, i) => i % 3 === 0)) {
      const adv = d.teachers.find((t) => t.faculty === d.depts[st.dept].faculty);
      e(await M.services.setAdvisor(st.person, adv.person));
    }
    return out;
  }, { code, plan, students: state.students, teachers: state.teachers, depts: state.depts, fees: data.fees,
    calendar: [{ title: 'عطلة رأس السنة الميلادية', kind: 'holiday', starts_on: '2027-01-01' },
      { title: 'الامتحانات النهائية للفصل الأول', kind: 'exams', starts_on: '2027-01-10', ends_on: '2027-01-24' },
      { title: 'العطلة الربيعية', kind: 'holiday', starts_on: '2027-01-25', ends_on: '2027-02-07' },
      { title: 'التسجيل للفصل الثاني', kind: 'registration', starts_on: '2027-02-01', ends_on: '2027-02-10' }] });
  state.courses = res.courses; state.plan = plan.map(({ code: c, dept, stage, teacher_id, days }) => ({ code: c, dept, stage, teacher_id, days }));
  save();
  log('academic:', Object.keys(res.courses).length, 'courses,', res.enrolled, 'enrolments', res.err.slice(0, 5));
};
