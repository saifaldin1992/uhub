// Demo seed, teachers (staging only): each teacher signs in and, for their own courses, publishes the grades of the previous
// term (2025-2) and records attendance for the last six weeks of the current term (2026-1). Assignments: phase-assign.js.
module.exports = async function teachPhase(browser, { session, save, state, log }) {
  for (const t of state.teachers) {
    const s = await session(browser, t.uid, t.password);
    t.password = s.password; save();
    const mine = state.plan.filter((c) => c.teacher_id === t.person).map((c) => ({ ...c, id: state.courses[c.code] }));
    const res = await s.run(async (M, d) => {
      const out = { grades: 0, attendance: 0, err: [] };
      const e = (r) => { if (r && r.error) out.err.push(r.error.message); return r; };
      const seed = (txt) => [...txt].reduce((a, ch) => (a * 31 + ch.charCodeAt(0)) % 1000003, 7);
      for (const c of d.mine) {
        const { data: rows } = await M.structure.enrollments(c.id);
        const prev = (rows || []).filter((r) => r.semester === '2025-2');
        const now = (rows || []).filter((r) => r.semester === '2026-1');
        if (prev.length) {
          const g = prev.map((r) => ({ student_id: r.student_id, course_id: c.id, semester: '2025-2', 
            score: 45 + (seed(r.student_id + c.code) % 52), published: true, published_at: new Date().toISOString() }));
          if (!e(await M.study.saveGrades(g)).error) out.grades += g.length;
        }
        const att = [];
        for (let w = 1; w <= 6; w++) {
          for (const day of c.days) {
            const dt = new Date(Date.UTC(2026, 9, 4) + ((w - 1) * 7 + day) * 864e5).toISOString().slice(0, 10);
            for (const r of now) {
              const v = seed(r.student_id + dt) % 20;
              att.push({ student_id: r.student_id, course_id: c.id, on_date: dt, status: v === 0 ? 'absent' : v === 1 ? 'excused' : 'present' });
            }
          }
        }
        for (let i = 0; i < att.length; i += 300) { if (!e(await M.study.recordAttendanceMany(att.slice(i, i + 300))).error) out.attendance += Math.min(300, att.length - i); }
      }
      return out;
    }, { mine });
    log('teacher', t.name, '→', res.grades, 'grades,', res.attendance, 'attendance', res.err.slice(0, 3));
    await s.ctx.close();
  }
};
