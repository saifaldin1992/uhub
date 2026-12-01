// Demo seed (staging only): the admin gives the demo teachers the assignments and announcements permissions, then each
// teacher posts one assignment per course.
module.exports = async function assignPhase(browser, { session, save, state, log }) {
  const a = await session(browser, state.admin.uid, state.admin.password);
  const r = await a.run(async (M, d) => {
    const err = [];
    for (const t of d.teachers) {
      const x = await M.members.setTeacherPermissions(t.person, ['grades', 'attendance', 'assignments', 'announcements']);
      if (x.error) err.push(x.error.message);
    }
    return err;
  }, { teachers: state.teachers });
  log('teacher permissions', r.length ? r : 'ok');
  await a.ctx.close();
  for (const t of state.teachers) {
    const s = await session(browser, t.uid, t.password);
    t.password = s.password; save();
    const mine = state.plan.filter((c) => c.teacher_id === t.person).map((c) => ({ code: c.code, id: state.courses[c.code] }));
    const err = await s.run(async (M, d) => {
      const out = [];
      for (const c of d.mine) {
        const x = await M.study.addAssignment({ course_id: c.id, title: `واجب ${c.code}: تمارين الفصل الثالث`,
          description: 'حل تمارين نهاية الفصل وتسليمها ورقياً.', due_at: new Date(Date.now() + 9 * 864e5).toISOString() });
        if (x.error) out.push(x.error.message);
      }
      return out;
    }, { mine });
    log('assignments', t.name, err.length ? err[0] : `ok (${mine.length})`);
    await s.ctx.close();
  }
};
