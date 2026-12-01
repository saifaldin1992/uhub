// Demo seed, students (staging only): a few students sign in and submit requests (a continuation letter, a transcript,
// a recheck of an exam grade), so the requests screens of the office show real work.
const REQUESTS = [['continuation', 'لدائرة التقاعد'], ['transcript', 'للتقديم على الدراسات العليا'], ['recheck', 'مادة هياكل البيانات'],
  ['no_objection', 'للعمل بدوام جزئي']];

module.exports = async function studentsPhase(browser, { session, save, state, log }) {
  for (const [i, st] of state.students.slice(0, 4).entries()) {
    const s = await session(browser, st.uid, st.password);
    st.password = s.password; save();
    const r = await s.run(async (M, d) => M.services.submitRequest(d.kind, d.details), { kind: REQUESTS[i][0], details: REQUESTS[i][1] });
    log('student request', REQUESTS[i][0], r.error ? r.error.message : 'ok');
    await s.ctx.close();
  }
};
