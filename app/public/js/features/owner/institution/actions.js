// Event handlers of the institution details screen.
import { updateInstitution, setInstitutionStatus, resetAdminPassword, revokeAdmin } from '../../../data/platform.js';
import { setSubscription } from '../../../data/billing.js';
import { $, esc, field, onData, putWhenReady } from '../../../core/dom.js';
import { fmtId } from '../../../core/ids.js';
import { errText } from '../../../core/ui.js';
import { render, navigate } from '../../../app/router.js';
import { createInstitutionAdmin } from '../create-admin.js';
import { bindPaymentForm, bindVoid } from '../payment-parts.js';

const report = ({ error }) => { if (error) $('instMsg').innerHTML = errText(error); else render(); };

function showPassword(data) {   // shown once: put on the page even if it is being drawn again
  putWhenReady('adminResult', `<div class="card notice"><h3>كلمة مرور مؤقتة جديدة</h3>
    <p>${esc(data.full_name)} — <b class="id">${fmtId(data.uid)}</b></p>
    <p>كلمة المرور المؤقتة: <b class="id" id="tmpPw">${esc(data.temporary_password)}</b></p>
    <p class="small bad">تظهر مرة واحدة فقط. سلّمها للمسؤول بطريقة آمنة، وسيُطلب منه تغييرها عند الدخول.</p></div>`, () => window.scrollTo(0, 0));
}

export function bindActions(code) {
  $('backToList').onclick = () => navigate('institutions');
  if (!code) return;
  onData('edsave', async (c) => {
    const v = (k) => field(k, c).value;
    report(await updateInstitution(c, { name: v('edname'), contactName: v('edcname'), contactEmail: v('edemail'), contactPhone: v('edphone') }));
  });
  onData('stsave', async (c) => report(await setInstitutionStatus(c, field('st', c).value, field('streason', c).value)));
  $('isSave').onclick = async () => report(await setSubscription(code, {
    plan: $('isPlan').value, status: $('isStatus').value, starts: $('isStart').value || null,
    ends: $('isEnd').value || null, notes: $('isNotes').value,
  }));
  onData('adcreate', async (c, btn) => {
    const created = await createInstitutionAdmin(c, field('adname', c).value.trim(), btn, $('instMsg'));
    if (!created) return;
    await render();
    putWhenReady('adminResult', created.card);   // keep the one-time password card after the page refreshes
  });
  onData('adreset', async (personId, btn) => {
    btn.disabled = true;
    const { data, error } = await resetAdminPassword(code, personId);
    btn.disabled = false;
    if (error) $('instMsg').innerHTML = errText(error); else showPassword(data);
  });
  onData('adrevoke', async (personId) => report(await revokeAdmin(code, personId, field('adrevreason', personId).value)));
  bindPaymentForm();
  bindVoid('paysMsg');
}
