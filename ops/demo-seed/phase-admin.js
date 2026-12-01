// Demo seed, institution admin phase (staging only): structure, terms, people, roles, courses, timetable, enrolments, fees,
// announcements, calendar, leaders, advisors, cards and access control — all through the platform's own data functions.
module.exports = async function adminPhase(browser, { session, must, save, state, log, data }) {
  const code = data.institution.code;
  const s = await session(browser, state.admin.uid, state.admin.password);
  state.admin.password = s.password; save();

  // ---- structure and terms ----
  const st = await s.run(async (M, d) => {
    const out = { depts: {}, terms: {}, err: [] };
    for (const f of d.faculties) {
      const r = await M.structure.saveFaculty(d.code, f.code, f.name, 'college'); if (r.error) out.err.push(r.error.message);
      for (const name of f.departments) {
        const dep = await M.structure.addDepartment(d.code, f.code, name);
        if (dep.error) out.err.push(dep.error.message); else out.depts[name] = { id: dep.data[0].id, faculty: f.code };
      }
    }
    for (const t of d.terms) {
      const r = await M.structure.addTerm({ institution_code: d.code, code: t.code, name: t.name, kind: t.kind, starts_on: t.starts_on, ends_on: t.ends_on });
      if (r.error) out.err.push(r.error.message); else out.terms[t.code] = r.data[0].id;
      if (t.current && r.data) await M.structure.setCurrentTerm(r.data[0].id);
    }
    return out;
  }, { code, faculties: data.faculties, terms: data.terms });
  Object.assign(state, { depts: st.depts }); save();
  log('structure:', Object.keys(st.depts).length, 'departments', st.err.length ? st.err : '');

  // ---- people: teachers, staff, students ----
  const students = [];
  const deptNames = Object.keys(st.depts);
  let n = 0;
  for (const dept of deptNames) {
    for (let i = 0; i < 10; i++) {
      const [shift, channel] = data.study[n % data.study.length];
      const name = `${data.firstNames[n % data.firstNames.length]} ${data.firstNames[(n * 7 + 3) % data.firstNames.length]} ${data.lastNames[n % data.lastNames.length]} (عرض)`;
      students.push({ kind: 'student', full_name: name, faculty_code: st.depts[dept].faculty, level: (i % 4) + 1, shift, channel,
        degree: 'bachelor', dept });
      n++;
    }
  }
  const people = await s.run(async (M, d) => {
    const out = { teachers: [], staff: [], students: [], err: [] };
    for (const t of d.teachers) {
      const r = await M.members.createMember(d.code, { kind: 'teacher', full_name: t.name, faculty_code: t.faculty, rank: t.rank, job_title: 'تدريسي' });
      if (r.error) out.err.push(r.error.message); else out.teachers.push({ ...t, uid: r.data.uid, password: r.data.temporary_password, person: r.data.person_id, record: r.data.record_id });
    }
    for (const m of d.staff) {
      const r = await M.members.createMember(d.code, { kind: 'staff', full_name: m.name, job_title: m.job });
      if (r.error) { out.err.push(r.error.message); continue; }
      for (const role of m.roles) { const g = await M.members.setStaffRole(d.code, r.data.person_id, role, true); if (g.error) out.err.push(g.error.message); }
      out.staff.push({ ...m, uid: r.data.uid, password: r.data.temporary_password, person: r.data.person_id, record: r.data.record_id });
    }
    const r = await M.members.createMembers(d.code, d.students.map(({ dept, ...x }) => x));
    if (r.error) out.err.push(r.error.message);
    (r.data?.results || []).forEach((x, i) => {
      if (x.error) out.err.push(x.error); else out.students.push({ ...d.students[i], uid: x.uid, password: x.temporary_password, person: x.person_id, record: x.record_id });
    });
    for (const x of out.students) { const u = await M.members.updateStudent(x.person, { department_id: d.depts[x.dept].id }); if (u.error) out.err.push(u.error.message); }
    return out;
  }, { code, teachers: data.teachers, staff: data.staff, students, depts: st.depts });
  Object.assign(state, { teachers: people.teachers, staff: people.staff, students: people.students }); save();
  log('people:', people.teachers.length, 'teachers,', people.staff.length, 'staff,', people.students.length, 'students', people.err.slice(0, 5));

  await require('./phase-admin-academic')(s, { must, save, state, log, data, code });
  await require('./phase-admin-cards')(s, { save, state, log, data, code });
  await s.ctx.close();
};
