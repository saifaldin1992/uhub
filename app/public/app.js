// uhub web app. All data access goes through Supabase with the signed-in user's session,
// so every read and write is checked by the database's row level security policies.
import { createClient } from '/vendor/supabase.js';

const cfg = window.UHUB_CONFIG || {};
const sb = createClient(cfg.supabaseUrl, cfg.supabaseKey, { auth: { persistSession: true } });
const EMAIL_DOMAIN = 'accounts.uhub.example';
const $ = (id) => document.getElementById(id);
const main = $('main');

/* ---------- helpers ---------- */
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
function luhn(p) { let s = 0, d = true; for (let i = p.length - 1; i >= 0; i--) { let x = +p[i]; if (d) { x *= 2; if (x > 9) x -= 9; } s += x; d = !d; } return String((10 - s % 10) % 10); }
const validUid = (u) => /^\d{16}$/.test(u) && luhn(u.slice(0, 15)) === u[15];
const fmtId = (s) => s?.[0] === '9'
  ? s.replace(/^(\d)(\d{4})(\d{2})(\d{3})(\d{2})(\d{3})(\d)$/, '$1 $2 $3 $4 $5 $6 $7')
  : (s || '').replace(/^(\d{4})(\d{2})(\d{3})(\d{2})(\d{4})(\d)$/, '$1 $2 $3 $4 $5 $6');
const DAYS = ['الأحد', 'الاثنين', 'الثلاثاء', 'الأربعاء', 'الخميس', 'الجمعة', 'السبت'];
const CAP_NAMES = { view_grades: 'عرض العلامات', edit_profile: 'تعديل البيانات', report: 'الإبلاغ', grades: 'إدخال العلامات', attendance: 'تسجيل الغياب', assignments: 'الواجبات', announcements: 'الإعلانات', exams: 'الامتحانات' };
const LEVELS = { normal: 'عادي', limited: 'مقيّد', blocked: 'محظور' };
const GOV_NAMES = { '01': 'بغداد', '02': 'البصرة', '03': 'نينوى', '04': 'الأنبار', '05': 'بابل', '06': 'كربلاء', '07': 'واسط', '08': 'صلاح الدين', '09': 'ديالى', '10': 'كركوك', '11': 'ميسان', '12': 'ذي قار', '13': 'المثنى', '14': 'القادسية', '15': 'النجف', '16': 'أربيل', '17': 'السليمانية', '18': 'دهوك', '19': 'حلبجة' };
const TYPE_NAMES = { university: 'جامعة', institute: 'معهد', college: 'كلية', school: 'مدرسة' };
const STATUS_NAMES = { active: 'نشطة', restricted: 'مقيّدة', suspended: 'معطّلة' };
const SUB_STATUS = { trial: 'تجريبي', active: 'فعّال', past_due: 'دفعة متأخرة', cancelled: 'ملغى' };
const STATUS_PILL = (s) => `<span class="pill ${s === 'active' ? 'ok' : 'bad'}">${STATUS_NAMES[s] || s}</span>`;
const errText = (e) => `<p class="bad small">${esc(e?.message || 'حدث خطأ')}</p>`;
const table = (heads, rows) => `<div class="table-wrap"><table><tr>${heads.map((h) => `<th>${h}</th>`).join('')}</tr>${rows.join('') || `<tr><td colspan="${heads.length}" class="muted">لا يوجد</td></tr>`}</table></div>`;

let me = null;      // { uid, person, student, teacher, roles, restriction }
let tab = 'home';

/* ---------- auth ---------- */
function renderLogin(msg = '') {
  setShell(false); document.title = 'uhub';
  main.innerHTML = `<div class="card narrow">
    <h3 style="text-align:center;font-size:20px">تسجيل الدخول</h3>
    <form id="loginForm">
      <label for="uid">الرقم الموحد</label>
      <input id="uid" inputmode="numeric" autocomplete="username" required>
      <label for="pw">كلمة المرور</label>
      <input id="pw" type="password" autocomplete="current-password" required>
      <div style="margin-top:14px"><button style="width:100%" type="submit">دخول</button></div>
    </form>
    <p id="loginMsg" class="bad small">${esc(msg)}</p>
    <hr style="border:0;border-top:1px solid var(--line);margin:14px 0">
    <button class="ghost" style="width:100%" id="toRequest">طلب فتح حساب لمؤسسة تعليمية</button></div>`;
  $('toRequest').onclick = renderRequestForm;
  $('loginForm').onsubmit = async (e) => {
    e.preventDefault();
    const uid = $('uid').value.replace(/\s+/g, ''), pw = $('pw').value;
    if (!validUid(uid)) { $('loginMsg').textContent = 'الرقم الموحد غير صالح (16 خانة مع خانة تحقق صحيحة).'; return; }
    e.submitter.disabled = true;
    const { error } = await sb.auth.signInWithPassword({ email: `${uid}@${EMAIL_DOMAIN}`, password: pw });
    e.submitter.disabled = false;
    if (error) { $('loginMsg').textContent = 'بيانات الدخول غير صحيحة.'; return; }
    await loadMe();
  };
}

async function logout() { await sb.auth.signOut(); me = null; tab = 'home'; renderLogin(); }

/* ---------- public: an institution applies to open an account ---------- */
function renderRequestForm() {
  setShell(false);
  const govOpts = Object.entries(GOV_NAMES).map(([c, n]) => `<option value="${c}">${n}</option>`).join('');
  const typeOpts = Object.entries(TYPE_NAMES).map(([c, n]) => `<option value="${c}">${n}</option>`).join('');
  main.innerHTML = `<div class="card narrow" style="max-width:520px">
    <h3 style="font-size:19px">طلب فتح حساب لمؤسسة تعليمية</h3>
    <p class="muted small">يراجع مالك المنصة الطلب، ويتواصل معكم عند الموافقة لتسليم حساب مسؤول المؤسسة.</p>
    <form id="reqForm">
      <label for="rqName">اسم المؤسسة</label><input id="rqName" required minlength="3" maxlength="200">
      <label for="rqType">النوع</label><select id="rqType">${typeOpts}</select>
      <label for="rqGov">المحافظة</label><select id="rqGov">${govOpts}</select>
      <label for="rqContact">اسم الشخص المسؤول عن الطلب</label><input id="rqContact" required minlength="3" maxlength="120">
      <label for="rqEmail">البريد الإلكتروني</label><input id="rqEmail" type="email" required maxlength="200" dir="ltr">
      <label for="rqPhone">رقم الهاتف</label><input id="rqPhone" inputmode="tel" required pattern="[0-9+ ]{7,20}" dir="ltr">
      <label for="rqMsg">ملاحظات (اختياري)</label><textarea id="rqMsg" rows="3" maxlength="2000"></textarea>
      <input id="rqWebsite" tabindex="-1" autocomplete="off" style="position:absolute;left:-9999px" aria-hidden="true">
      <div class="row" style="margin-top:14px"><button type="submit">إرسال الطلب</button><button type="button" class="ghost" id="rqBack">رجوع</button></div>
    </form><p id="rqResult" class="small"></p></div>`;
  $('rqBack').onclick = () => renderLogin();
  $('reqForm').onsubmit = async (e) => {
    e.preventDefault();
    if ($('rqWebsite').value) { $('rqResult').innerHTML = '<span class="ok">تم استلام طلبكم.</span>'; return; } // bot trap
    e.submitter.disabled = true;
    const { error } = await sb.from('institution_requests').insert({
      institution_name: $('rqName').value.trim(), type: $('rqType').value, gov: $('rqGov').value,
      contact_name: $('rqContact').value.trim(), contact_email: $('rqEmail').value.trim(),
      contact_phone: $('rqPhone').value.trim(), message: $('rqMsg').value.trim() || null,
    });
    e.submitter.disabled = false;
    if (error) { $('rqResult').innerHTML = errText({ message: /too many/.test(error.message) ? 'أُرسلت طلبات كثيرة من هذا البريد اليوم، حاولوا غداً.' : 'تعذّر إرسال الطلب. تأكدوا من صحة البيانات.' }); return; }
    $('reqForm').remove();
    $('rqResult').innerHTML = '<div class="notice card"><b>تم استلام طلبكم.</b><p class="small">سيراجعه مالك المنصة ويتواصل معكم عبر البريد أو الهاتف.</p><button class="ghost" id="rqDone">العودة إلى تسجيل الدخول</button></div>';
    $('rqDone').onclick = () => renderLogin();
  };
}

/* ---------- owner: create the admin account of an institution (server-side function) ---------- */
async function createInstitutionAdmin(code, name, button, msgEl) {
  button.disabled = true;
  const { data, error } = await sb.functions.invoke('owner-create-admin', { body: { institution_code: code, full_name: name } });
  button.disabled = false;
  if (error) {
    let msg = error.message;
    try { msg = (await error.context.json()).error || msg; } catch { /* keep generic message */ }
    msgEl.innerHTML = errText({ message: msg }); return;
  }
  // shown once: the temporary password is not stored anywhere readable
  $('adminResult').innerHTML = `<div class="card notice"><h3>تم إنشاء حساب مسؤول المؤسسة ${esc(data.institution_code)}</h3>
    <p>الاسم: <b>${esc(data.full_name)}</b></p>
    <p>الرقم الموحد: <b class="id">${fmtId(data.uid)}</b></p>
    <p>كلمة المرور المؤقتة: <b class="id" id="tmpPw">${esc(data.temporary_password)}</b></p>
    <p class="small bad">تظهر هذه الكلمة مرة واحدة فقط. سلّمها للمسؤول بطريقة آمنة، وسيُطلب منه تغييرها عند أول دخول.</p></div>`;
  window.scrollTo(0, 0);
}

/* ---------- who am I ---------- */
async function loadMe() {
  main.innerHTML = '<p class="muted">جارٍ التحميل…</p>';
  const { data: restr } = await sb.rpc('my_restriction');
  const restriction = restr?.[0] || null;
  if (restriction?.level === 'blocked') return renderBlocked(restriction);

  const { data: status, error } = await sb.rpc('my_account_status');
  if (error || !status?.length) {
    main.innerHTML = `<div class="card narrow"><h3>الحساب غير مرتبط</h3><p class="muted">هذا الحساب غير مرتبط بسجل في المنصة، أو أن مؤسستك معطّلة حالياً. راجع إدارة مؤسستك.</p><button id="out">خروج</button></div>`;
    $('out').onclick = logout; return;
  }
  const uid = status[0].uid.trim();
  if (status[0].must_change_password) return renderPassword(true, uid);

  const { data: person } = await sb.from('persons').select('*').eq('uid', uid).single();
  const [{ data: student }, { data: teacher }, { data: roles }] = await Promise.all([
    sb.from('students').select('*').eq('person_id', person.id).maybeSingle(),
    sb.from('teachers').select('*').eq('person_id', person.id).maybeSingle(),
    sb.from('role_assignments').select('role,scope_type,scope_code').eq('person_id', person.id).is('revoked_at', null),
  ]);
  me = { uid, person, student, teacher, roles: roles || [], restriction };
  if (isOwner() && !student && !teacher && tab === 'home') tab = 'owner';
  openGroup = null;
  render();
}

const adminOf = () => me.roles.filter((r) => r.role === 'university_admin' && r.scope_type === 'university').map((r) => r.scope_code.trim());
const isOwner = () => me.roles.some((r) => r.role === 'platform_owner');

/* ---------- app shell: navigation bar, side menu (accordion), notifications ---------- */
const ICONS = {
  home: 'M3 11l9-7 9 7v9a1 1 0 0 1-1 1h-5v-6h-6v6H4a1 1 0 0 1-1-1z',
  gauge: 'M3 14a9 9 0 1 1 18 0M12 14l4-4',
  building: 'M4 21V6l8-3 8 3v15M9 21v-4h6v4M8 9h.01M12 9h.01M16 9h.01M8 13h.01M12 13h.01M16 13h.01',
  book: 'M5 4h11a3 3 0 0 1 3 3v13H8a3 3 0 0 1-3-3zM5 17a3 3 0 0 1 3-3h11',
  people: 'M9 11a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM3 20a6 6 0 0 1 12 0M16 5a3 3 0 0 1 0 6M21 20a6 6 0 0 0-4-5.6',
  card: 'M3 6h18v12H3zM3 10h18M7 15h4',
  megaphone: 'M3 10v4l12 5V5zM15 9a3 3 0 0 1 0 6M6 15l1 5h3l-1-4',
  list: 'M9 6h12M9 12h12M9 18h12M4 6h.01M4 12h.01M4 18h.01',
  person: 'M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM4 21a8 8 0 0 1 16 0',
  logout: 'M15 4h4v16h-4M10 8l-4 4 4 4M6 12h10',
};
const icon = (name) => `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${ICONS[name]}"/></svg>`;
const CHEVRON = '<svg class="chev" viewBox="0 0 24 24" aria-hidden="true"><path d="M9 6l6 6-6 6"/></svg>';

function menuFor() {
  const m = [];
  if (isOwner()) {
    m.push({ view: 'owner', label: 'لوحة المالك', icon: 'gauge', color: '#007aff' });
    m.push({ id: 'inst', label: 'المؤسسات', icon: 'building', color: '#34c759',
      children: [['institutions', 'كل المؤسسات'], ['requests', 'طلبات الانضمام'], ['subscriptions', 'الاشتراكات']] });
    m.push({ id: 'billing', label: 'الخطط والأسعار', icon: 'card', color: '#ff9500', children: [['plans', 'خطط الاشتراك']] });
    m.push({ id: 'comm', label: 'التواصل', icon: 'megaphone', color: '#ff2d55', children: [['notices', 'إشعارات المنصة']] });
    m.push({ id: 'logs', label: 'السجلات', icon: 'list', color: '#8e8e93', children: [['platformlog', 'سجل المنصة']] });
  } else {
    m.push({ view: 'home', label: 'الرئيسية', icon: 'home', color: '#007aff' });
  }
  if (me.student) m.push({ id: 'study', label: 'الدراسة', icon: 'book', color: '#34c759', children: [['schedule', 'الجدول'], ['exams', 'الامتحانات'], ['grades', 'العلامات']] });
  if (me.teacher) m.push({ id: 'teach', label: 'التدريس', icon: 'book', color: '#34c759', children: [['schedule', 'الجدول'], ['courses', 'مقرراتي']] });
  if (adminOf().length) m.push({ id: 'admin', label: 'إدارة المؤسسة', icon: 'people', color: '#5856d6', children: [['people', 'الأشخاص'], ['appeals', 'الاعتراضات']] });
  m.push({ id: 'account', label: 'الحساب', icon: 'person', color: '#8e8e93', children: [['profile', 'الملف الشخصي'], ['password', 'كلمة المرور']] });
  return m;
}
const allViews = () => menuFor().flatMap((g) => (g.children ? g.children.map(([v, l]) => ({ view: v, label: l, group: g.id })) : [{ view: g.view, label: g.label }]));

let openGroup = null;
const isDesktop = () => window.matchMedia('(min-width: 1024px)').matches;
function setShell(on) {
  document.body.classList.toggle('no-shell', !on);
  if (!on) { closeDrawer(); closeBell(); $('pageTitle').textContent = ''; }
}
function openDrawer() { document.body.classList.add('drawer-open'); $('menuBtn').setAttribute('aria-expanded', 'true'); }
function closeDrawer() { document.body.classList.remove('drawer-open'); $('menuBtn').setAttribute('aria-expanded', 'false'); }
function toggleMenu() {
  if (isDesktop()) {
    const collapsed = document.body.classList.toggle('sidebar-collapsed');
    $('menuBtn').setAttribute('aria-expanded', String(!collapsed));
  } else if (document.body.classList.contains('drawer-open')) closeDrawer(); else openDrawer();
}
function setView(v) { tab = v; if (!isDesktop()) closeDrawer(); render(); window.scrollTo(0, 0); }

function renderSidebar() {
  const groups = menuFor();
  const initials = me.person.full_name.replace(/\(.*?\)/g, '').trim().split(/\s+/).slice(0, 2).map((w) => w[0]).join(' ');
  const role = isOwner() ? 'مالك المنصة' : adminOf().length ? 'مسؤول المؤسسة' : me.teacher ? 'مدرّس' : me.student ? 'طالب' : 'مستخدم';
  $('sidebar').innerHTML = `
    <button class="account" data-view="profile" aria-label="الملف الشخصي">
      <span class="avatar" aria-hidden="true">${esc(initials)}</span>
      <span class="who"><div class="name">${esc(me.person.full_name)}</div><div class="meta">${role} · <span class="id">${esc(me.uid.slice(-6))}</span></div></span>
    </button>
    <ul class="nav-group">${groups.map((g) => g.children ? `
      <li><button class="nav-item ${g.children.some(([v]) => v === tab) ? 'on' : ''}" data-group="${g.id}" aria-expanded="${openGroup === g.id}" aria-controls="sub-${g.id}">
          <span class="ico" style="background:${g.color}">${icon(g.icon)}</span><span class="lbl">${g.label}</span>${CHEVRON}</button>
        <div class="submenu ${openGroup === g.id ? 'open' : ''}" id="sub-${g.id}"><div>
          ${g.children.map(([v, l]) => `<button class="nav-sub ${v === tab ? 'on' : ''}" data-view="${v}" data-parent="${g.id}" ${openGroup === g.id ? '' : 'tabindex="-1"'}>${l}</button>`).join('')}
        </div></div></li>` : `
      <li><button class="nav-item ${g.view === tab ? 'on' : ''}" data-view="${g.view}">
          <span class="ico" style="background:${g.color}">${icon(g.icon)}</span><span class="lbl">${g.label}</span></button></li>`).join('')}
    </ul>
    <div class="nav-sep"></div>
    <button class="nav-item nav-logout" id="navLogout"><span class="ico" style="background:#ff3b30">${icon('logout')}</span><span class="lbl">تسجيل الخروج</span></button>`;
  $('sidebar').querySelectorAll('[data-group]').forEach((b) => (b.onclick = () => {
    openGroup = openGroup === b.dataset.group ? null : b.dataset.group;   // one submenu open at a time
    renderSidebar();
    $('sidebar').querySelector(`[data-group="${b.dataset.group}"]`)?.focus();
  }));
  $('sidebar').querySelectorAll('[data-view]').forEach((b) => (b.onclick = () => setView(b.dataset.view)));
  $('navLogout').onclick = logout;
}

/* notifications: platform notices (+ pending join requests for the owner) */
const seenKey = () => `uh_seen_${me.uid}`;
const getSeen = () => { try { return localStorage.getItem(seenKey()) || ''; } catch { return ''; } };
const setSeen = (v) => { try { localStorage.setItem(seenKey(), v); } catch { /* storage unavailable */ } };
let notifCache = [];
async function loadNotifications() {
  const items = [];
  if (isOwner()) {
    const { count } = await sb.from('institution_requests').select('id', { count: 'exact', head: true }).eq('status', 'pending');
    if (count) items.push({ title: `${count} طلب انضمام بانتظار قرارك`, body: 'افتح المؤسسات ← طلبات الانضمام.', at: new Date().toISOString(), action: 'requests', sticky: true });
  }
  const { data } = await sb.from('platform_notices').select('id,title,body,created_at').order('created_at', { ascending: false }).limit(10);
  for (const n of data || []) items.push({ title: n.title, body: n.body, at: n.created_at });
  notifCache = items;
  const seen = getSeen();
  const unread = items.filter((i) => i.sticky || i.at > seen).length;
  $('bellBadge').textContent = unread > 9 ? '9+' : String(unread);
  $('bellBadge').classList.toggle('hidden', unread === 0);
}
function closeBell() { $('bellPanel').hidden = true; $('bellBtn').setAttribute('aria-expanded', 'false'); }
function toggleBell() {
  if (!$('bellPanel').hidden) return closeBell();
  const seen = getSeen();
  $('bellPanel').innerHTML = `<h4>الإشعارات</h4>${notifCache.length ? notifCache.map((n, i) => `
    <div class="pop-item ${n.sticky || n.at > seen ? 'unread' : ''}" ${n.action ? `data-go="${n.action}" style="cursor:pointer"` : ''} data-i="${i}">
      <b>${esc(n.title)}</b><p>${esc(n.body)}</p><span class="when">${esc(new Date(n.at).toLocaleDateString('ar-IQ'))}</span></div>`).join('')
    : '<div class="pop-empty">لا توجد إشعارات</div>'}`;
  $('bellPanel').hidden = false; $('bellBtn').setAttribute('aria-expanded', 'true');
  $('bellPanel').querySelectorAll('[data-go]').forEach((el) => (el.onclick = () => { closeBell(); setView(el.dataset.go); }));
  const newest = notifCache.filter((n) => !n.sticky).map((n) => n.at).sort().pop();
  if (newest && newest > seen) setSeen(newest);
  $('bellBadge').classList.toggle('hidden', !notifCache.some((n) => n.sticky));
  $('bellBadge').textContent = String(notifCache.filter((n) => n.sticky).length);
}

async function render() {
  const views = allViews();
  if (!views.some((v) => v.view === tab)) tab = views[0].view;
  const current = views.find((v) => v.view === tab);
  if (current.group) openGroup = openGroup ?? current.group;
  setShell(true);
  renderSidebar();
  $('pageTitle').textContent = current.label;
  document.title = `${current.label} · uhub`;
  loadNotifications();
  main.innerHTML = '<p class="muted">جارٍ التحميل…</p>';
  try { main.innerHTML = await VIEWS[tab](); BIND[tab]?.(); }
  catch (e) { main.innerHTML = errText(e); }
}

/* ---------- shared data ---------- */
async function myCourseIds() {
  if (me.teacher) {
    const { data } = await sb.from('courses').select('id').eq('teacher_id', me.person.id);
    return (data || []).map((c) => c.id);
  }
  const { data } = await sb.from('enrollments').select('course_id').eq('student_id', me.person.id);
  return [...new Set((data || []).map((e) => e.course_id))];
}
async function coursesById(ids) {
  if (!ids.length) return new Map();
  const { data } = await sb.from('courses').select('id,code,name,credits').in('id', ids);
  return new Map((data || []).map((c) => [c.id, c]));
}

/* ---------- views ---------- */
const VIEWS = {
  async home() {
    const r = me.restriction;
    const banner = r?.level === 'limited'
      ? `<div class="card notice"><b>${esc(r.message)}</b><p class="small">الخدمات المقيّدة: ${(r.denied || []).map((c) => CAP_NAMES[c] || c).join('، ')}</p></div>` : '';
    const role = me.student ? 'طالب' : me.teacher ? 'مدرّس' : adminOf().length ? 'مسؤول جامعة' : isOwner() ? 'مالك المنصة' : 'مستخدم';
    // platform notices (owner -> admins / everyone), and the admin's own subscription
    const { data: notices } = await sb.from('platform_notices').select('title,body,created_at').order('created_at', { ascending: false }).limit(5);
    let subCard = '';
    if (adminOf().length) {
      const code = adminOf()[0];
      const { data: sub } = await sb.from('subscriptions').select('plan_code,status,starts_on,ends_on').eq('institution_code', code).maybeSingle();
      if (sub) {
        const { data: plan } = await sb.from('plans').select('name,max_students,max_teachers').eq('code', sub.plan_code).maybeSingle();
        const left = sub.ends_on ? Math.ceil((new Date(sub.ends_on) - new Date()) / 86400000) : null;
        subCard = `<div class="card"><h3>اشتراك مؤسستك</h3>
          <p>الخطة: <b>${esc(plan?.name || sub.plan_code)}</b> — ${SUB_STATUS[sub.status] || sub.status}</p>
          <p class="small">من <span class="id">${sub.starts_on}</span>${sub.ends_on ? ` إلى <span class="id">${sub.ends_on}</span>` : ''}
          ${left !== null && left <= 14 ? `<b class="bad"> — ${left < 0 ? 'منتهي' : `ينتهي خلال ${left} يوم`}</b>` : ''}</p>
          <p class="small muted">الحد الأقصى: ${plan?.max_students ?? 'غير محدود'} طالب، ${plan?.max_teachers ?? 'غير محدود'} مدرّس.</p></div>`;
      }
    }
    const noticeCards = (notices || []).map((n) => `<div class="card notice"><b>${esc(n.title)}</b>
      <p class="small" style="white-space:pre-line">${esc(n.body)}</p><span class="small muted id">${esc(new Date(n.created_at).toLocaleDateString('ar-IQ'))}</span></div>`).join('');
    return `${banner}<div class="card"><div class="row"><div><h3>${esc(me.person.full_name)}</h3><span class="muted small">${role}</span></div>
      <span class="pill id">${fmtId(me.uid)}</span></div></div>${subCard}${noticeCards}
      ${noticeCards || subCard ? '' : '<div class="card"><p class="muted">اختر من القائمة السفلية.</p></div>'}`;
  },

  async schedule() {
    const ids = await myCourseIds();
    const courses = await coursesById(ids);
    const { data } = ids.length ? await sb.from('class_meetings').select('*').in('course_id', ids).order('day_of_week').order('start_time') : { data: [] };
    return `<div class="card"><h3>الجدول الأسبوعي</h3>${table(['اليوم', 'الوقت', 'المقرر', 'القاعة'],
      (data || []).map((m) => `<tr><td>${DAYS[m.day_of_week]}</td><td class="id">${m.start_time.slice(0, 5)}–${m.end_time.slice(0, 5)}</td><td>${esc(courses.get(m.course_id)?.name)}</td><td>${esc(m.room)}</td></tr>`))}</div>`;
  },

  async exams() {
    const ids = await myCourseIds();
    const courses = await coursesById(ids);
    const { data } = ids.length ? await sb.from('exams').select('*').in('course_id', ids).order('exam_date') : { data: [] };
    return `<div class="card"><h3>جدول الامتحانات</h3>${table(['المقرر', 'التاريخ', 'الوقت', 'القاعة'],
      (data || []).map((x) => `<tr><td>${esc(courses.get(x.course_id)?.name)}</td><td class="id">${x.exam_date}</td><td class="id">${x.start_time.slice(0, 5)}</td><td>${esc(x.room)}</td></tr>`))}</div>`;
  },

  async grades() {
    const { data, error } = await sb.from('grades').select('*').eq('student_id', me.person.id);
    if (error) return errText(error);
    const courses = await coursesById([...new Set((data || []).map((g) => g.course_id))]);
    return `<div class="card"><h3>العلامات المنشورة</h3>${table(['المقرر', 'الفصل', 'العلامة'],
      (data || []).map((g) => `<tr><td>${esc(courses.get(g.course_id)?.name)}</td><td class="id">${esc(g.semester)}</td><td>${g.score ?? '—'}</td></tr>`))}</div>`;
  },

  async courses() {
    const { data: courses } = await sb.from('courses').select('*').eq('teacher_id', me.person.id);
    if (!courses?.length) return '<div class="card muted">لا توجد مقررات مسندة إليك.</div>';
    const ids = courses.map((c) => c.id);
    const [{ data: enr }, { data: grades }] = await Promise.all([
      sb.from('enrollments').select('*').in('course_id', ids),
      sb.from('grades').select('*').in('course_id', ids),
    ]);
    const sids = [...new Set((enr || []).map((e) => e.student_id))];
    const { data: people } = sids.length ? await sb.from('persons').select('id,uid,full_name').in('id', sids) : { data: [] };
    const pmap = new Map((people || []).map((p) => [p.id, p]));
    const gkey = (g) => `${g.student_id}|${g.course_id}|${g.semester}`;
    const gmap = new Map((grades || []).map((g) => [gkey(g), g]));
    return courses.map((c) => `<div class="card"><h3>${esc(c.name)} <span class="muted small id">${esc(c.code)}</span></h3>
      ${table(['الطالب', 'الفصل', 'العلامة', 'منشورة', '', 'الحضور اليوم'], (enr || []).filter((e) => e.course_id === c.id).map((e) => {
        const g = gmap.get(gkey(e)); const p = pmap.get(e.student_id);
        const k = `${e.student_id}|${e.course_id}|${e.semester}`;
        return `<tr><td>${esc(p?.full_name)}<br><span class="small muted id">${fmtId(p?.uid)}</span></td><td class="id">${esc(e.semester)}</td>
          <td><input type="number" min="0" max="100" style="width:90px" data-score="${k}" value="${g?.score ?? ''}"></td>
          <td><input type="checkbox" style="width:auto" data-pub="${k}" ${g?.published ? 'checked' : ''}></td>
          <td><button data-save="${k}">حفظ</button></td>
          <td><button class="ghost" data-att="${k}|present">حاضر</button> <button class="ghost" data-att="${k}|absent">غائب</button></td></tr>`;
      }))}<p class="small" data-msg="${c.id}"></p></div>`).join('');
  },

  async people() {
    const inst = adminOf()[0];
    const [{ data: st }, { data: te }] = await Promise.all([
      sb.from('students').select('person_id,faculty_code,status').eq('institution_code', inst),
      sb.from('teachers').select('person_id,faculty_code,permissions').eq('institution_code', inst),
    ]);
    const ids = [...(st || []), ...(te || [])].map((x) => x.person_id);
    const { data: people } = ids.length ? await sb.from('persons').select('id,uid,full_name,restriction,must_change_password').in('id', ids) : { data: [] };
    const pm = new Map((people || []).map((p) => [p.id, p]));
    const row = (x, kind) => {
      const p = pm.get(x.person_id); if (!p) return '';
      return `<tr><td>${esc(p.full_name)}<br><span class="small muted id">${fmtId(p.uid)}</span></td><td>${kind}</td>
        <td>${LEVELS[p.restriction] || p.restriction}${p.must_change_password ? '<br><span class="small muted">بانتظار تغيير كلمة المرور</span>' : ''}</td>
        <td><select data-level="${p.id}">${Object.entries(LEVELS).map(([k, l]) => `<option value="${k}" ${k === p.restriction ? 'selected' : ''}>${l}</option>`).join('')}</select>
          <input data-reason="${p.id}" placeholder="السبب (إلزامي)" style="margin-top:6px">
          <button style="margin-top:6px" data-restrict="${p.id}">تطبيق</button></td>
        <td><button class="ghost" data-reset="${p.id}">إلزام بتغيير كلمة المرور</button></td></tr>`;
    };
    return `<div class="card"><h3>أشخاص المؤسسة <span class="id muted">${esc(inst)}</span></h3>
      ${table(['الاسم', 'النوع', 'الحالة', 'التقييد', 'كلمة المرور'], [...(st || []).map((x) => row(x, 'طالب')), ...(te || []).map((x) => row(x, 'مدرّس'))])}
      <p id="peopleMsg" class="small"></p></div>`;
  },

  async appeals() {
    const { data, error } = await sb.from('restriction_appeals').select('*').order('created_at', { ascending: false });
    if (error) return errText(error);
    const ids = [...new Set((data || []).map((a) => a.person_id))];
    const { data: people } = ids.length ? await sb.from('persons').select('id,uid,full_name').in('id', ids) : { data: [] };
    const pm = new Map((people || []).map((p) => [p.id, p]));
    return `<div class="card"><h3>الاعتراضات</h3>${table(['الشخص', 'النص', 'الحالة', ''], (data || []).map((a) => `<tr>
      <td>${esc(pm.get(a.person_id)?.full_name)}<br><span class="small muted id">${fmtId(pm.get(a.person_id)?.uid)}</span></td>
      <td>${esc(a.message)}</td><td>${{ pending: 'قيد المراجعة', accepted: 'مقبول', rejected: 'مرفوض' }[a.status]}</td>
      <td>${a.status === 'pending' ? `<button data-decide="${a.id}|1">قبول</button> <button class="ghost" data-decide="${a.id}|0">رفض</button>` : ''}</td></tr>`))}
      <p id="appealMsg" class="small"></p></div>`;
  },

  // platform owner: aggregate numbers only, never any person's data
  async owner() {
    const [{ data, error }, { count: pending }] = await Promise.all([
      sb.rpc('owner_overview'),
      sb.from('institution_requests').select('id', { count: 'exact', head: true }).eq('status', 'pending'),
    ]);
    if (error) return errText(error);
    const rows = data || [];
    const sum = (k) => rows.reduce((a, r) => a + Number(r[k] || 0), 0);
    const by = (s) => rows.filter((r) => r.status === s).length;
    const stat = (n, l) => `<div class="card stat"><div class="n">${n}</div><div class="l">${l}</div></div>`;
    // alerts the owner should act on
    const today = new Date(); today.setHours(0, 0, 0, 0);
    const daysLeft = (d) => (d ? Math.ceil((new Date(d) - today) / 86400000) : null);
    const alerts = [];
    for (const r of rows) {
      const left = daysLeft(r.ends_on);
      if (!r.plan_code) alerts.push(`<b>${esc(r.name)}</b>: بلا اشتراك.`);
      else if (left !== null && left < 0) alerts.push(`<b>${esc(r.name)}</b>: انتهى الاشتراك منذ ${-left} يوم.`);
      else if (left !== null && left <= 14) alerts.push(`<b>${esc(r.name)}</b>: ينتهي الاشتراك خلال ${left} يوم.`);
      if (r.sub_status === 'past_due') alerts.push(`<b>${esc(r.name)}</b>: دفعة متأخرة.`);
      if (r.max_students && Number(r.students) >= r.max_students * 0.9) alerts.push(`<b>${esc(r.name)}</b>: الطلاب ${r.students} من ${r.max_students} (قارب الحد).`);
      if (Number(r.admins) === 0) alerts.push(`<b>${esc(r.name)}</b>: بلا مسؤول.`);
    }
    const usage = (n, max) => `${n}${max ? ` / ${max}` : ''}`;
    return `${pending ? `<div class="card notice"><b>لديك ${pending} طلب انضمام بانتظار قرارك.</b> افتح تبويب "طلبات الانضمام".</div>` : ''}
      ${alerts.length ? `<div class="card notice"><h3>تنبيهات تحتاج متابعتك</h3><ul style="margin:0;padding-inline-start:18px">${alerts.map((a) => `<li class="small">${a}</li>`).join('')}</ul></div>` : ''}
      <div class="grid">${stat(rows.length, 'المؤسسات')}${stat(by('active'), 'نشطة')}${stat(by('restricted'), 'مقيّدة')}${stat(by('suspended'), 'معطّلة')}${stat(pending || 0, 'طلبات معلّقة')}</div>
      <div class="grid">${stat(sum('students'), 'إجمالي الطلاب')}${stat(sum('teachers'), 'إجمالي المدرّسين')}${stat(sum('admins'), 'مسؤولو المؤسسات')}${stat(rows.filter((r) => r.sub_status === 'active').length, 'اشتراكات فعّالة')}</div>
      <div class="card"><h3>المؤسسات</h3>${table(['الرمز', 'الاسم', 'المحافظة', 'الحالة', 'الخطة', 'ينتهي', 'طلاب', 'مدرّسون', 'مسؤولون'], rows.map((r) => `<tr>
        <td class="id">${esc(r.code)}</td><td>${esc(r.name)}<br><span class="small muted">${esc(TYPE_NAMES[r.type] || r.type)}</span></td><td>${esc(GOV_NAMES[r.gov] || r.gov)}</td>
        <td>${STATUS_PILL(r.status)}</td><td>${r.plan_name ? `${esc(r.plan_name)}<br><span class="small muted">${SUB_STATUS[r.sub_status] || ''}</span>` : '<span class="bad small">بلا اشتراك</span>'}</td>
        <td class="id small">${esc(r.ends_on || '—')}</td>
        <td>${usage(r.students, r.max_students)}</td><td>${usage(r.teachers, r.max_teachers)}</td><td>${r.admins}</td></tr>`))}
      <p class="small muted">تعرض اللوحة أعداداً إجمالية فقط. بيانات الأشخاص تبقى لدى كل مؤسسة.</p></div>`;
  },

  async subscriptions() {
    const [{ data, error }, { data: plans }] = await Promise.all([sb.rpc('owner_overview'), sb.from('plans').select('code,name,active').order('code')]);
    if (error) return errText(error);
    const planOpts = (sel) => (plans || []).filter((p) => p.active || p.code === sel).map((p) => `<option value="${p.code}" ${p.code === sel ? 'selected' : ''}>${esc(p.name)}</option>`).join('');
    const statusOpts = (sel) => Object.entries(SUB_STATUS).map(([s, l]) => `<option value="${s}" ${s === sel ? 'selected' : ''}>${l}</option>`).join('');
    return `<div class="card"><h3>اشتراكات المؤسسات</h3>${table(['المؤسسة', 'الخطة', 'الحالة', 'من', 'إلى', 'ملاحظات', ''], (data || []).map((r) => `<tr>
      <td><span class="id">${esc(r.code)}</span><br>${esc(r.name)}</td>
      <td><select data-sbplan="${r.code}">${planOpts(r.plan_code || 'trial')}</select></td>
      <td><select data-sbstatus="${r.code}">${statusOpts(r.sub_status || 'trial')}</select></td>
      <td><input type="date" data-sbstart="${r.code}" value="${r.starts_on || new Date().toISOString().slice(0, 10)}"></td>
      <td><input type="date" data-sbend="${r.code}" value="${r.ends_on || ''}"></td>
      <td><input data-sbnotes="${r.code}" value="${esc(r.sub_notes || '')}" placeholder="مثلاً: رقم العقد أو الفاتورة"></td>
      <td><button data-sbsave="${r.code}">حفظ</button></td></tr>`))}
      <p id="subMsg" class="small"></p></div>`;
  },

  async plans() {
    const { data, error } = await sb.from('plans').select('*').order('code');
    if (error) return errText(error);
    const row = (p) => `<tr>
      <td>${p ? `<span class="id">${esc(p.code)}</span>` : '<input data-plcode="new" placeholder="رمز بالإنجليزية" dir="ltr" style="width:110px">'}</td>
      <td><input data-plname="${p?.code || 'new'}" value="${esc(p?.name || '')}"></td>
      <td><input type="number" min="0" data-plstu="${p?.code || 'new'}" value="${p?.max_students ?? ''}" placeholder="غير محدود" style="width:110px"></td>
      <td><input type="number" min="0" data-pltea="${p?.code || 'new'}" value="${p?.max_teachers ?? ''}" placeholder="غير محدود" style="width:110px"></td>
      <td><input type="number" min="0" data-plprice="${p?.code || 'new'}" value="${p?.price_iqd ?? ''}" placeholder="باتفاق" style="width:130px"></td>
      <td><input type="checkbox" style="width:auto" data-plactive="${p?.code || 'new'}" ${!p || p.active ? 'checked' : ''}></td>
      <td><button data-plsave="${p?.code || 'new'}">${p ? 'حفظ' : 'إضافة'}</button></td></tr>`;
    return `<div class="card"><h3>خطط الاشتراك</h3>
      ${table(['الرمز', 'الاسم', 'حد الطلاب', 'حد المدرّسين', 'السعر السنوي (د.ع)', 'متاحة', ''], [...(data || []).map(row), row(null)])}
      <p class="small muted">اترك الحد فارغاً ليكون غير محدود، والسعر فارغاً ليكون باتفاق. الحدود تُطبَّق فعلياً عند إضافة طلاب أو مدرّسين.</p>
      <p id="planMsg" class="small"></p></div>`;
  },

  async notices() {
    const { data, error } = await sb.from('platform_notices').select('*').order('created_at', { ascending: false }).limit(50);
    if (error) return errText(error);
    return `<div class="card"><h3>إشعار جديد</h3>
        <label for="ntTitle">العنوان</label><input id="ntTitle" maxlength="200">
        <label for="ntBody">النص</label><textarea id="ntBody" rows="4" maxlength="5000"></textarea>
        <label for="ntAud">يصل إلى</label><select id="ntAud"><option value="admins">مسؤولي المؤسسات فقط</option><option value="all">جميع المستخدمين</option></select>
        <div style="margin-top:10px"><button id="ntSend">نشر</button></div><p id="ntMsg" class="small"></p></div>
      <div class="card"><h3>الإشعارات المنشورة</h3>${table(['التاريخ', 'العنوان', 'يصل إلى'], (data || []).map((n) => `<tr>
        <td class="id small">${esc(new Date(n.created_at).toLocaleDateString('ar-IQ'))}</td><td><b>${esc(n.title)}</b><br><span class="small" style="white-space:pre-line">${esc(n.body)}</span></td>
        <td class="small">${n.audience === 'all' ? 'الجميع' : 'مسؤولو المؤسسات'}</td></tr>`))}</div>`;
  },

  async institutions() {
    const { data, error } = await sb.rpc('owner_overview');
    if (error) return errText(error);
    const govOpts = Object.entries(GOV_NAMES).map(([c, n]) => `<option value="${c}">${c} — ${n}</option>`).join('');
    const typeOpts = Object.entries(TYPE_NAMES).map(([c, n]) => `<option value="${c}">${n}</option>`).join('');
    return `<div class="card"><h3>إنشاء مؤسسة</h3>
        <div class="grid" style="grid-template-columns:repeat(auto-fit,minmax(180px,1fr))">
          <div><label for="niCode">الرمز (3 أرقام)</label><input id="niCode" inputmode="numeric" maxlength="3"></div>
          <div><label for="niName">الاسم</label><input id="niName"></div>
          <div><label for="niGov">المحافظة</label><select id="niGov">${govOpts}</select></div>
          <div><label for="niType">النوع</label><select id="niType">${typeOpts}</select></div>
        </div>
        <div style="margin-top:10px"><button id="niSave">إنشاء</button></div><p id="niMsg" class="small"></p></div>
      <div id="adminResult"></div>
      <div class="card"><h3>إدارة المؤسسات</h3>${table(['المؤسسة وبياناتها', 'الحالة', 'تغيير الحالة', 'مسؤول المؤسسة'], (data || []).map((i) => `<tr>
        <td><span class="id">${esc(i.code)}</span>
          <input data-edname="${i.code}" value="${esc(i.name)}" style="margin-top:4px">
          <input data-edcname="${i.code}" value="${esc(i.contact_name || '')}" placeholder="اسم جهة التواصل" style="margin-top:4px">
          <input data-edemail="${i.code}" value="${esc(i.contact_email || '')}" placeholder="البريد" dir="ltr" style="margin-top:4px">
          <input data-edphone="${i.code}" value="${esc(i.contact_phone || '')}" placeholder="الهاتف" dir="ltr" style="margin-top:4px">
          <button class="ghost" style="margin-top:6px" data-edsave="${i.code}">حفظ البيانات</button></td><td>${STATUS_PILL(i.status)}</td>
        <td><select data-st="${i.code}">${Object.entries(STATUS_NAMES).map(([s, l]) => `<option value="${s}" ${s === i.status ? 'selected' : ''}>${l}</option>`).join('')}</select>
          <input data-streason="${i.code}" placeholder="السبب (إلزامي)" style="margin-top:6px">
          <button style="margin-top:6px" data-stsave="${i.code}">تطبيق</button></td>
        <td><span class="small muted">${i.admins} مسؤول</span>
          <input data-adname="${i.code}" placeholder="اسم المسؤول الجديد" style="margin-top:6px">
          <button class="ghost" style="margin-top:6px" data-adcreate="${i.code}">إنشاء حساب مسؤول</button></td></tr>`))}
        <p id="instMsg" class="small"></p></div>`;
  },

  async requests() {
    const [{ data, error }, { data: inst }] = await Promise.all([
      sb.from('institution_requests').select('*').order('created_at', { ascending: false }).limit(200),
      sb.rpc('owner_overview'),
    ]);
    if (error) return errText(error);
    const used = new Set((inst || []).map((i) => i.code));
    let next = 100; while (used.has(String(next)) && next < 999) next++;
    const admins = new Map((inst || []).map((i) => [i.code, Number(i.admins)]));
    const STATE = { pending: '<span class="pill">بانتظار القرار</span>', approved: '<span class="pill ok">مقبول</span>', rejected: '<span class="pill bad">مرفوض</span>' };
    const rows = (data || []).map((r) => {
      let action = '';
      if (r.status === 'pending') {
        const code = String(next++); while (used.has(String(next))) next++;
        action = `<label class="small">رمز المؤسسة</label><input data-rqcode="${r.id}" value="${code}" maxlength="3" inputmode="numeric" style="width:90px">
          <button style="margin-top:6px" data-approve="${r.id}">موافقة وإنشاء المؤسسة</button>
          <input data-rqreason="${r.id}" placeholder="سبب الرفض" style="margin-top:10px">
          <button class="ghost" style="margin-top:6px" data-reject="${r.id}">رفض</button>`;
      } else if (r.status === 'approved') {
        const hasAdmin = (admins.get(r.institution_code) || 0) > 0;
        action = `<span class="small">رمز المؤسسة: <b class="id">${esc(r.institution_code)}</b></span><br>` + (hasAdmin
          ? '<span class="small ok">تم إنشاء حساب المسؤول</span>'
          : `<input data-rqadname="${r.id}" value="${esc(r.contact_name)}" style="margin-top:6px">
             <button style="margin-top:6px" data-rqadmin="${r.institution_code}|${r.id}">إنشاء حساب المسؤول</button>`);
      } else {
        action = `<span class="small muted">${esc(r.decision_note)}</span>`;
      }
      return `<tr><td><b>${esc(r.institution_name)}</b><br><span class="small muted">${esc(TYPE_NAMES[r.type])} — ${esc(GOV_NAMES[r.gov])}</span>
          ${r.message ? `<br><span class="small">${esc(r.message)}</span>` : ''}</td>
        <td>${esc(r.contact_name)}<br><span class="small id">${esc(r.contact_email)}</span><br><span class="small id">${esc(r.contact_phone)}</span></td>
        <td>${STATE[r.status]}<br><span class="small muted id">${esc(new Date(r.created_at).toLocaleDateString('ar-IQ'))}</span></td><td>${action}</td></tr>`;
    });
    return `<div id="adminResult"></div><div class="card"><h3>طلبات فتح الحساب</h3>
      ${table(['المؤسسة', 'مقدّم الطلب', 'الحالة', 'القرار'], rows)}<p id="reqMsg" class="small"></p></div>`;
  },

  async platformlog() {
    const { data, error } = await sb.from('audit_log').select('at,action,target,details').order('at', { ascending: false }).limit(100);
    if (error) return errText(error);
    const ACTIONS = { 'institution.subscription_changed': 'تعديل اشتراك', 'institution.updated': 'تعديل بيانات مؤسسة', 'platform.plan_changed': 'تعديل خطة', 'platform.notice_posted': 'نشر إشعار', 'institution.request_approved': 'قبول طلب انضمام', 'institution.request_rejected': 'رفض طلب انضمام', 'institution.created': 'إنشاء مؤسسة', 'institution.status_changed': 'تغيير حالة مؤسسة', 'institution.admin_created': 'إنشاء مسؤول مؤسسة', 'import.load': 'استيراد بيانات' };
    return `<div class="card"><h3>سجل المنصة (آخر 100 حدث)</h3>${table(['الوقت', 'الحدث', 'المؤسسة', 'التفاصيل'], (data || []).map((a) => `<tr>
      <td class="id small">${esc(new Date(a.at).toLocaleString('ar-IQ'))}</td><td>${esc(ACTIONS[a.action] || a.action)}</td><td class="id">${esc(a.target)}</td>
      <td class="small">${esc(a.details?.status ? (STATUS_NAMES[a.details.status] || a.details.status) + (a.details.reason ? ' — ' + a.details.reason : '') : a.details?.name || '')}</td></tr>`))}</div>`;
  },

  async profile() {
    const p = me.person, s = me.student, t = me.teacher;
    const rows = [['الرقم الموحد', `<span class="id">${fmtId(p.uid)}</span>`], ['الاسم', esc(p.full_name)],
      s && ['المؤسسة', esc(s.institution_code)], s && ['الكلية / المرحلة', esc(s.faculty_code)], s && ['سنة التسجيل', s.enrollment_year],
      s?.grade && ['الصف', s.grade], t && ['المؤسسة', esc(t.institution_code)], t && ['الصلاحيات', (t.permissions || []).map((c) => CAP_NAMES[c] || c).join('، ')]].filter(Boolean);
    return `<div class="card"><h3>الملف الشخصي</h3>${table(['', ''], rows.map(([k, v]) => `<tr><th>${k}</th><td>${v}</td></tr>`))}</div>
      <div class="card"><h3>بيانات التواصل</h3>
        <label for="em">البريد الإلكتروني</label><input id="em" value="${esc(p.email)}">
        <label for="ph">رقم الهاتف</label><input id="ph" value="${esc(p.phone)}">
        <div style="margin-top:10px"><button id="saveContact">حفظ</button></div><p id="contactMsg" class="small"></p></div>`;
  },

  async password() { return passwordForm(false); },
};

/* ---------- event binding per view ---------- */
const BIND = {
  profile() {
    $('saveContact').onclick = async () => {
      const { data, error } = await sb.from('persons').update({ email: $('em').value.trim() || null, phone: $('ph').value.trim() || null }).eq('id', me.person.id).select();
      $('contactMsg').innerHTML = error ? errText(error) : data?.length ? '<span class="ok">تم الحفظ</span>' : '<span class="bad">لا تملك صلاحية تعديل بياناتك حالياً.</span>';
    };
  },
  password() { bindPassword(false, me.uid); },
  courses() {
    const msg = (cid, html) => { const el = main.querySelector(`[data-msg="${cid}"]`); if (el) el.innerHTML = html; };
    main.querySelectorAll('[data-save]').forEach((b) => (b.onclick = async () => {
      const k = b.dataset.save; const [student_id, course_id, semester] = k.split('|');
      const v = main.querySelector(`[data-score="${k}"]`).value;
      const published = main.querySelector(`[data-pub="${k}"]`).checked;
      const { error } = await sb.from('grades').upsert({ student_id, course_id, semester, score: v === '' ? null : Number(v), published });
      msg(course_id, error ? errText({ message: 'لم يُحفظ: لا تملك صلاحية إدخال العلامات أو القيمة غير صحيحة.' }) : '<span class="ok">تم حفظ العلامة</span>');
    }));
    main.querySelectorAll('[data-att]').forEach((b) => (b.onclick = async () => {
      const [student_id, course_id, , status] = b.dataset.att.split('|');
      const { error } = await sb.from('attendance').insert({ student_id, course_id, on_date: new Date().toISOString().slice(0, 10), status, recorded_by: me.person.id });
      msg(course_id, error ? errText({ message: 'لم يُسجَّل: لا تملك صلاحية تسجيل الغياب.' }) : `<span class="ok">تم تسجيل: ${status === 'present' ? 'حاضر' : 'غائب'}</span>`);
    }));
  },
  people() {
    main.querySelectorAll('[data-restrict]').forEach((b) => (b.onclick = async () => {
      const id = b.dataset.restrict;
      const level = main.querySelector(`[data-level="${id}"]`).value, reason = main.querySelector(`[data-reason="${id}"]`).value;
      const { error } = await sb.rpc('set_person_restriction', { p_person: id, p_level: level, p_reason: reason });
      if (error) $('peopleMsg').innerHTML = errText(error); else render();
    }));
    main.querySelectorAll('[data-reset]').forEach((b) => (b.onclick = async () => {
      const { error } = await sb.rpc('flag_password_reset', { p_target: b.dataset.reset });
      $('peopleMsg').innerHTML = error ? errText(error) : '<span class="ok">سيُطلب منه تغيير كلمة المرور عند الدخول التالي.</span>';
    }));
  },
  appeals() {
    main.querySelectorAll('[data-decide]').forEach((b) => (b.onclick = async () => {
      const [id, acc] = b.dataset.decide.split('|');
      const { error } = await sb.rpc('decide_appeal', { p_appeal: id, p_accept: acc === '1' });
      if (error) $('appealMsg').innerHTML = errText(error); else render();
    }));
  },
  institutions() {
    $('niSave').onclick = async () => {
      const { error } = await sb.rpc('create_institution', { p_code: $('niCode').value.trim(), p_name: $('niName').value, p_gov: $('niGov').value, p_type: $('niType').value });
      if (error) $('niMsg').innerHTML = errText(error); else render();
    };
    main.querySelectorAll('[data-edsave]').forEach((b) => (b.onclick = async () => {
      const c = b.dataset.edsave, v = (k) => main.querySelector(`[data-${k}="${c}"]`).value;
      const { error } = await sb.rpc('owner_update_institution', { p_code: c, p_name: v('edname'), p_contact_name: v('edcname'), p_contact_email: v('edemail'), p_contact_phone: v('edphone') });
      if (error) $('instMsg').innerHTML = errText(error); else render();
    }));
    main.querySelectorAll('[data-stsave]').forEach((b) => (b.onclick = async () => {
      const code = b.dataset.stsave;
      const { error } = await sb.rpc('set_institution_status', { p_code: code, p_status: main.querySelector(`[data-st="${code}"]`).value, p_reason: main.querySelector(`[data-streason="${code}"]`).value });
      if (error) $('instMsg').innerHTML = errText(error); else render();
    }));
    main.querySelectorAll('[data-adcreate]').forEach((b) => (b.onclick = () => {
      const code = b.dataset.adcreate;
      return createInstitutionAdmin(code, main.querySelector(`[data-adname="${code}"]`).value.trim(), b, $('instMsg'));
    }));
  },
  subscriptions() {
    main.querySelectorAll('[data-sbsave]').forEach((b) => (b.onclick = async () => {
      const c = b.dataset.sbsave, v = (k) => main.querySelector(`[data-${k}="${c}"]`).value;
      const { error } = await sb.rpc('owner_set_subscription', { p_code: c, p_plan: v('sbplan'), p_status: v('sbstatus'),
        p_starts: v('sbstart') || null, p_ends: v('sbend') || null, p_notes: v('sbnotes') });
      $('subMsg').innerHTML = error ? errText(error) : `<span class="ok">تم حفظ اشتراك ${esc(c)}</span>`;
    }));
  },
  plans() {
    main.querySelectorAll('[data-plsave]').forEach((b) => (b.onclick = async () => {
      const k = b.dataset.plsave, v = (f) => main.querySelector(`[data-${f}="${k}"]`);
      const num = (f) => (v(f).value === '' ? null : Number(v(f).value));
      const code = k === 'new' ? main.querySelector('[data-plcode="new"]').value.trim().toLowerCase() : k;
      const { error } = await sb.rpc('owner_upsert_plan', { p_code: code, p_name: v('plname').value, p_max_students: num('plstu'),
        p_max_teachers: num('pltea'), p_price: num('plprice'), p_active: v('plactive').checked });
      if (error) $('planMsg').innerHTML = errText(error); else render();
    }));
  },
  notices() {
    $('ntSend').onclick = async () => {
      const { error } = await sb.rpc('owner_post_notice', { p_title: $('ntTitle').value, p_body: $('ntBody').value, p_audience: $('ntAud').value });
      if (error) $('ntMsg').innerHTML = errText(error); else render();
    };
  },
  requests() {
    main.querySelectorAll('[data-approve]').forEach((b) => (b.onclick = async () => {
      const id = b.dataset.approve;
      const { error } = await sb.rpc('approve_institution_request', { p_request: id, p_code: main.querySelector(`[data-rqcode="${id}"]`).value.trim() });
      if (error) $('reqMsg').innerHTML = errText(error); else render();
    }));
    main.querySelectorAll('[data-reject]').forEach((b) => (b.onclick = async () => {
      const id = b.dataset.reject;
      const { error } = await sb.rpc('reject_institution_request', { p_request: id, p_reason: main.querySelector(`[data-rqreason="${id}"]`).value });
      if (error) $('reqMsg').innerHTML = errText(error); else render();
    }));
    main.querySelectorAll('[data-rqadmin]').forEach((b) => (b.onclick = () => {
      const [code, id] = b.dataset.rqadmin.split('|');
      return createInstitutionAdmin(code, main.querySelector(`[data-rqadname="${id}"]`).value.trim(), b, $('reqMsg'));
    }));
  },
};

/* ---------- password and restriction screens ---------- */
function passwordForm(forced) {
  return `<div class="card ${forced ? 'narrow' : ''}"><h3>${forced ? 'يجب تغيير كلمة المرور قبل المتابعة' : 'تغيير كلمة المرور'}</h3>
    <form id="pwForm"><label for="pw1">كلمة المرور الجديدة (10 أحرف على الأقل)</label><input id="pw1" type="password" autocomplete="new-password" required minlength="10">
    <label for="pw2">تأكيد كلمة المرور</label><input id="pw2" type="password" autocomplete="new-password" required minlength="10">
    <div style="margin-top:12px"><button type="submit">حفظ</button></div></form><p id="pwMsg" class="small"></p></div>`;
}
function bindPassword(forced, uid) {
  $('pwForm').onsubmit = async (e) => {
    e.preventDefault();
    const a = $('pw1').value, b = $('pw2').value;
    if (a.length < 10) return ($('pwMsg').innerHTML = '<span class="bad">كلمة المرور قصيرة.</span>');
    if (a !== b) return ($('pwMsg').innerHTML = '<span class="bad">كلمتا المرور غير متطابقتين.</span>');
    if (a.includes(uid)) return ($('pwMsg').innerHTML = '<span class="bad">لا تستخدم رقمك الموحد في كلمة المرور.</span>');
    const { error } = await sb.auth.updateUser({ password: a });
    if (error) return ($('pwMsg').innerHTML = errText(error));
    await sb.rpc('complete_password_change');
    $('pwMsg').innerHTML = '<span class="ok">تم تغيير كلمة المرور.</span>';
    if (forced) await loadMe();
  };
}
const logoutLink = '<div style="text-align:center"><button class="ghost" id="plainLogout">تسجيل الخروج</button></div>';
function renderPassword(forced, uid) {
  setShell(false);
  main.innerHTML = passwordForm(forced) + logoutLink; bindPassword(forced, uid);
  $('plainLogout').onclick = logout;
}
function renderBlocked(r) {
  setShell(false);
  main.innerHTML = `<div class="card narrow notice"><h3>${esc(r.message)}</h3>
    <label for="ap">نص الاعتراض</label><textarea id="ap" rows="4" maxlength="2000"></textarea>
    <div style="margin-top:10px"><button id="apSend">إرسال الاعتراض</button></div><p id="apMsg" class="small"></p></div>${logoutLink}`;
  $('plainLogout').onclick = logout;
  $('apSend').onclick = async () => {
    const { error } = await sb.rpc('submit_appeal', { p_message: $('ap').value.trim() });
    $('apMsg').innerHTML = error ? errText({ message: 'لم يُرسل الاعتراض. يجب أن يكون بين 10 و2000 حرف.' }) : '<span class="ok">تم إرسال الاعتراض إلى إدارة مؤسستك.</span>';
  };
}

/* ---------- boot ---------- */
$('menuBtn').onclick = toggleMenu;
$('backdrop').onclick = closeDrawer;
$('bellBtn').onclick = (e) => { e.stopPropagation(); toggleBell(); };
document.addEventListener('click', (e) => { if (!$('bellPanel').hidden && !$('bellPanel').contains(e.target)) closeBell(); });
document.addEventListener('keydown', (e) => { if (e.key === 'Escape') { closeDrawer(); closeBell(); } });
$('envTag').textContent = cfg.env === 'production' ? '' : (cfg.env || 'local');
if (cfg.env === 'production') $('envTag').classList.add('hidden');
if (!cfg.supabaseUrl) { main.innerHTML = '<p class="bad">إعدادات الاتصال غير موجودة.</p>'; }
else {
  const { data } = await sb.auth.getSession();
  if (data.session) await loadMe(); else renderLogin();
}
