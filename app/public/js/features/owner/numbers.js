// Platform owner: institution numbers (7 digits) and links. The number follows fixed rules:
//   type (1 public university, 2 technical university, 3 private university, 4 independent college, 5 independent institute)
//   + governorate (2) + sequence inside that type and governorate (4). The link name can change.
import { institutionNumbers, suggestNumber, activateInstitution } from '../../data/platform.js';
import { numberingOverview } from '../../data/records.js';
import { platformCard } from './platform-stats.js';
import { $, esc, field, onData } from '../../core/dom.js';
import { TYPE_NAMES, GOV_NAMES, OWNERSHIP, RECORD_CATEGORY } from '../../core/labels.js';
import { institutionLink } from '../../core/tenant.js';
import { table, errText, fmtDate } from '../../core/ui.js';
import { render, navigate } from '../../app/router.js';

const RULE = `<p class="small muted">رقم المؤسسة 7 أرقام: <b>النوع</b> (1 جامعة حكومية، 2 جامعة تقنية، 3 جامعة أهلية، 4 كلية مستقلة،
  5 معهد مستقل) + <b>المحافظة</b> (رقمان) + <b>التسلسل</b> داخل النوع والمحافظة (4 أرقام).
  ويُبنى عليه الرقم الشخصي لكل شخص في المؤسسة. يُقترح الرقم تلقائياً عند إنشاء المؤسسة، ويمكن تعديله حتى إصدار أول حساب، ثم يثبت.
  اسم الرابط بالإنجليزية ويمكن تعديله في أي وقت.</p>`;

const linkCell = (i) => (i.number
  ? `<span class="id small">${esc(institutionLink(i))}</span><br><button class="ghost mt-1" data-copylink="${esc(institutionLink(i))}">نسخ الرابط</button>
     <button class="ghost mt-1" data-instcard="${esc(i.code)}">البطاقة</button>` : '—');

function row(i, suggested) {
  const num = `<input data-num="${esc(i.code)}" class="w-m id" dir="ltr" maxlength="7" value="${esc(String(i.number || suggested || '').trim())}">`;
  return `<tr><td><b>${esc(i.name)}</b><br><span class="small muted">${esc(TYPE_NAMES[i.type] || i.type)} · ${OWNERSHIP[i.ownership] || ''}
      · ${esc(GOV_NAMES[i.gov] || i.gov)}</span></td>
    <td>${num}${i.activated_at ? `<br><span class="small muted">${esc(fmtDate(i.activated_at))}</span>` : ''}</td>
    <td><input data-slug="${esc(i.code)}" class="w-m" dir="ltr" maxlength="30" placeholder="uobaghdad" value="${esc(i.slug || '')}"></td>
    <td><button data-activate="${esc(i.code)}">${i.slug ? 'حفظ' : 'تفعيل الرابط'}</button></td>
    <td>${linkCell(i)}</td></tr>`;
}

/** Numbers issued per institution, year and category — counts only; the owner sees no personal data (docs/sis/08). */
async function usageCard() {
  const { data } = await numberingOverview();
  if (!data?.length) return '';
  const rows = data.slice(0, 50).map((r) => `<tr><td>${esc(r.name)}<br><span class="id small muted">${esc(String(r.number || '').trim())}</span></td>
    <td class="id">${esc(r.issue_year)}</td><td>${RECORD_CATEGORY[r.category] || esc(r.category)}</td>
    <td class="id">${Number(r.last_seq).toLocaleString('en-US')}</td>
    <td><span class="pill ${r.used >= 0.9 ? 'bad' : r.used >= 0.7 ? 'warn' : 'ok'}">${(r.used * 100).toFixed(1)}%</span></td></tr>`);
  return `<div class="card"><h3>أرقام السجلات الصادرة (أعداد فقط)</h3>
    <p class="small muted">سعة كل تسلسل 99,999 لكل سنة وفئة. لا يطّلع المالك على أسماء أو بيانات الأشخاص.</p>
    ${table(['المؤسسة', 'السنة', 'الفئة', 'الصادر', 'المستخدم'], rows)}</div>`;
}

export async function view() {
  const { data, error } = await institutionNumbers();
  if (error) return errText(error);
  const list = data || [];
  const waiting = list.filter((i) => !i.number);
  const suggestions = Object.fromEntries(await Promise.all(waiting.map(async (i) => [i.code, (await suggestNumber(i.code)).data])));
  const rows = [...waiting, ...list.filter((i) => i.number)].map((i) => row(i, suggestions[i.code]));
  return `<div class="card"><h3>أرقام المؤسسات وروابطها</h3>${RULE}
      <p class="small">بلا اسم رابط: <b>${list.filter((i) => !i.slug).length}</b> من <b>${list.length}</b></p>
      <p id="numMsg" class="small"></p>
      ${table(['المؤسسة', 'الرقم', 'اسم الرابط', '', 'رابط الدخول'], rows)}</div>${await platformCard()}${await usageCard()}`;
}

export function bind() {
  onData('activate', async (code) => {
    const number = field('num', code).value.trim();
    const { error } = await activateInstitution(code, number, field('slug', code).value.trim());
    if (error) { $('numMsg').innerHTML = errText(error); window.scrollTo(0, 0); } else render();
  });
  onData('copylink', async (link, btn) => {
    try { await navigator.clipboard.writeText(link); btn.textContent = 'تم النسخ'; } catch { btn.textContent = link; }
  });
  onData('instcard', (code) => navigate('instcard', code));
}
