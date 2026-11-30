// What each role is notified about. Each item: { title, body, at, action?, sticky? }.
// Sticky items are tasks waiting for the person (they stay until done); the others are news since the last visit.
import { notices, pendingRequestCount } from '../data/platform.js';
import { announcements, pendingCorrectionsCount } from '../data/structure.js';
import { appeals } from '../data/people.js';
import { recentGrades, assignmentsFor, myCourseIds, coursesById } from '../data/study.js';
import { state, isOwner, adminOf, officeInst } from '../core/state.js';

const now = () => new Date().toISOString();
const task = (title, body, action) => ({ title, body, action, at: now(), sticky: true });

async function ownerItems() {
  const count = await pendingRequestCount();
  return count ? [task(`${count} طلب انضمام بانتظار قرارك`, 'افتح المؤسسات ← طلبات الانضمام.', 'requests')] : [];
}

async function officeItems() {
  const code = officeInst();
  const out = [];
  const corrections = await pendingCorrectionsCount(code);
  if (corrections) out.push(task(`${corrections} طلب تصحيح حضور`, 'من المدرّسين، بانتظار قرارك.', 'corrections'));
  if (adminOf().length) {
    const { data } = await appeals();
    const pending = (data || []).filter((a) => a.status === 'pending').length;
    if (pending) out.push(task(`${pending} اعتراض بانتظار قرارك`, 'من أشخاص مقيّدين في مؤسستك.', 'appeals'));
  }
  return out;
}

async function studentItems() {
  const me = state.me;
  const ids = await myCourseIds(me);
  const [courses, { data: grades }, { data: work }] = await Promise.all([coursesById(ids), recentGrades(me.person.id), assignmentsFor(ids)]);
  const out = (grades || []).map((g) => ({ title: `نُشرت علامتك في ${courses.get(g.course_id)?.name || 'مقرر'}`,
    body: `العلامة: ${g.score}`, at: g.published_at, action: 'grades' }));
  const soon = (work || []).filter((a) => a.due_at && new Date(a.due_at) >= new Date() && new Date(a.due_at) - new Date() < 3 * 86400000);
  for (const a of soon) out.push(task(`واجب قريب: ${a.title}`, `${courses.get(a.course_id)?.name || ''} · آخر موعد قريب`, 'mydash'));
  return out;
}

async function memberAnnouncements() {
  const code = state.me.student?.institution_code || state.me.teacher?.institution_code;
  if (!code) return [];
  const { data } = await announcements(code, 10);
  return (data || []).map((a) => ({ title: a.title, body: a.body || '', at: a.created_at }));
}

export async function notificationItems() {
  const parts = await Promise.all([
    isOwner() ? ownerItems() : [],
    officeInst() ? officeItems() : [],
    state.me.student ? studentItems() : [],
    memberAnnouncements(),
    notices(10, 'id,title,body,created_at').then(({ data }) => (data || []).map((n) => ({ title: n.title, body: n.body, at: n.created_at }))),
  ]);
  return parts.flat().sort((a, b) => (b.sticky ? 1 : 0) - (a.sticky ? 1 : 0) || String(b.at).localeCompare(String(a.at)));
}
