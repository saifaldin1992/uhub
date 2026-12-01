// Demo seed, admin: card numbering and fees, a photo and an English name for part of the people, their cards (issued and
// activated), and access control — campus, college buildings, the library, an elevator with four floors, a controller,
// readers, the default policies and one elevator permission for a student.
const EN = ['Ali', 'Zainab', 'Haider', 'Sara', 'Mustafa', 'Noor', 'Ahmed', 'Huda', 'Karrar', 'Rana', 'Mohammed', 'Fatima', 'Hassan',
  'Maryam', 'Omar', 'Aya', 'Yousif', 'Zahraa', 'Abdullah', 'Saja'];
const FAMILY = ['Al-Saadi', 'Al-Husseini', 'Al-Amiri', 'Al-Bayati', 'Al-Zubaidi', 'Al-Taie', 'Al-Janabi', 'Al-Khazraji'];

module.exports = async function cards(s, { save, state, log, code }) {
  const holders = [...state.teachers, ...state.staff, ...state.students.filter((_, i) => i % 3 !== 2)]
    .map((p, i) => ({ person: p.person, record: p.record, en: `${EN[i % EN.length]} ${EN[(i * 7 + 3) % EN.length]} ${FAMILY[i % FAMILY.length]}`, hue: (i * 47) % 360 }));
  const res = await s.run(async (M, d) => {
    const out = { cards: 0, err: [] };
    const e = (r) => { if (r && r.error) out.err.push(r.error.message); return r; };
    e(await M.cards.saveSettings(d.code, { prefix: 'DU-', start: 1, digits: 6, allowTwo: false }));
    e(await M.cards.saveFees(d.code, 5000, 2500));
    const photo = (hue, label) => new Promise((ok) => {
      const cv = Object.assign(document.createElement('canvas'), { width: 300, height: 400 });
      const g = cv.getContext('2d');
      g.fillStyle = `hsl(${hue} 45% 82%)`; g.fillRect(0, 0, 300, 400);
      g.fillStyle = `hsl(${hue} 35% 45%)`; g.beginPath(); g.arc(150, 150, 70, 0, 7); g.fill(); g.fillRect(55, 240, 190, 160);
      g.fillStyle = 'white'; g.font = 'bold 28px sans-serif'; g.textAlign = 'center'; g.fillText(label, 150, 385);
      cv.toBlob(ok, 'image/jpeg', 0.85);
    });
    for (const h of d.holders) {
      e(await M.photos.uploadPhoto(h.person, await photo(h.hue, 'DEMO')));
      e(await M.photos.setNameEn(h.person, h.en));
      const c = e(await M.cards.issueCard(h.record, ['printed', 'digital']));
      const id = c.data?.id || c.data?.[0]?.id;
      if (id) { e(await M.cards.setStatus(id, 'active')); out.cards++; }
    }
    // access control (once)
    if (((await M.access.zones(d.code)).data || []).length) return out;
    const z = async (parent, kind, zc, name) => (e(await M.access.saveZone(d.code, { parent, kind, code: zc, name })).data);
    const campus = await z(null, 'campus', 'MAIN', 'الحرم الرئيسي');
    const eng = await z(campus, 'building', 'ENG', 'بناية كلية الهندسة');
    const adm = await z(campus, 'building', 'ADM', 'بناية كلية الإدارة والاقتصاد');
    const lib = await z(campus, 'library', 'LIB', 'المكتبة المركزية');
    const lift = await z(eng, 'elevator', 'LIFT1', 'مصعد بناية الهندسة');
    const floors = [];
    for (const f of [1, 2, 3, 4]) floors.push(await z(lift, 'floor', `F${f}`, `الطابق ${f}`));
    const dev = e(await M.access.registerDevice(d.code, { name: 'وحدة تحكم البوابات', kind: 'door_controller', vendor: '' })).data;
    const liftDev = e(await M.access.registerDevice(d.code, { name: 'وحدة تحكم المصاعد', kind: 'elevator_controller', vendor: '' })).data;
    const devId = dev?.id || dev?.device_id; const liftId = liftDev?.id || liftDev?.device_id;
    e(await M.access.savePoint(d.code, { zone: campus, name: 'البوابة الرئيسية', kind: 'gate', direction: true, device: devId }));
    e(await M.access.savePoint(d.code, { zone: eng, name: 'مدخل بناية الهندسة', kind: 'door', direction: false, device: devId }));
    e(await M.access.savePoint(d.code, { zone: adm, name: 'مدخل بناية الإدارة', kind: 'door', direction: false, device: devId }));
    e(await M.access.savePoint(d.code, { zone: lib, name: 'باب المكتبة', kind: 'turnstile', direction: true, device: devId }));
    e(await M.access.savePoint(d.code, { zone: lift, name: 'قارئ مصعد الهندسة', kind: 'elevator_reader', direction: false, device: liftId }));
    e(await M.access.seedDefaults(d.code));
    const st = d.students[1];
    e(await M.access.addGrant(d.code, { person: st.person, zone: floors[2], to: new Date(Date.now() + 120 * 864e5).toISOString().slice(0, 10),
      days: [0, 1, 2, 3, 4, 5, 6], reason: 'MOBILITY', approvedBy: 'معاون العميد للشؤون الإدارية', ref: 'م/2026/117' }));
    return out;
  }, { code, holders, students: state.students });
  log('cards and access:', res.cards, 'cards', res.err.slice(0, 6));
  save();
};
