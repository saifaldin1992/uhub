// Platform owner: platform-wide settings and the subscription expiry policy.
import { settings, updateSettings } from '../../data/platform.js';
import { applySubscriptionPolicy } from '../../data/billing.js';
import { $, esc } from '../../core/dom.js';
import { errText } from '../../core/ui.js';
import { render } from '../../app/router.js';
import { roundThreeCard, bindRoundThree } from './round-three.js';

export async function view() {
  const [s, round3] = await Promise.all([settings(), roundThreeCard()]);
  return `${round3}<div class="card"><h3>طلبات الانضمام</h3>
      <label class="row"><span>استقبال طلبات فتح الحساب من المؤسسات</span>
        <input type="checkbox" id="stJoin" ${s.join_requests_open ? 'checked' : ''}></label>
      <p class="small muted">عند الإيقاف يظهر للزوار أن التسجيل مغلق مؤقتاً، وترفض قاعدة البيانات أي طلب جديد.</p></div>
    <div class="card"><h3>الدعم الفني</h3>
      <p class="small muted">تظهر في صفحة تسجيل الدخول لكل المستخدمين.</p>
      <label for="stEmail">بريد الدعم</label><input id="stEmail" type="email" dir="ltr" value="${esc(s.support_email || '')}">
      <label for="stPhone">هاتف الدعم</label><input id="stPhone" inputmode="tel" dir="ltr" value="${esc(s.support_phone || '')}"></div>
    <div class="card"><h3>رسالة الصيانة</h3>
      <p class="small muted">تظهر أعلى صفحة الدخول والصفحة الرئيسية لكل المستخدمين. اتركها فارغة لإخفائها.</p>
      <textarea id="stMaint" rows="2" maxlength="500">${esc(s.maintenance_message || '')}</textarea></div>
    <div class="card"><h3>انتهاء الاشتراكات</h3>
      <label for="stGrace">تقييد المؤسسة تلقائياً بعد انتهاء اشتراكها بـ (أيام)</label>
      <input id="stGrace" type="number" min="0" max="90" class="w-m" value="${esc(s.expiry_grace_days ?? '')}" placeholder="متوقف">
      <p class="small muted">فارغ = متوقف. عند التفعيل تُفحص الاشتراكات يومياً، وتُقيَّد المؤسسة التي تجاوزت المهلة،
        ويُسجَّل ذلك في سجل المنصة. يمكنك إعادة تفعيلها يدوياً من صفحة المؤسسة.</p>
      <button class="ghost" id="stRun">تطبيق السياسة الآن</button><p id="stRunMsg" class="small"></p></div>
    <button id="stSave">حفظ الإعدادات</button><p id="stMsg" class="small"></p>`;
}

export function bind() {
  bindRoundThree();
  $('stSave').onclick = async () => {
    const grace = $('stGrace').value.trim();
    const { error } = await updateSettings({
      joinOpen: $('stJoin').checked, email: $('stEmail').value, phone: $('stPhone').value,
      maintenance: $('stMaint').value, graceDays: grace === '' ? null : Number(grace),
    });
    if (error) $('stMsg').innerHTML = errText(error); else render();
  };
  $('stRun').onclick = async () => {
    const { data, error } = await applySubscriptionPolicy();
    $('stRunMsg').innerHTML = error ? errText(error)
      : `<span class="ok">تم الفحص: قُيّدت ${Number(data) || 0} مؤسسة.</span>`;
  };
}
