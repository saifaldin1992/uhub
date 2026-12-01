// The actions on an exception row (grant-parts.js), shared by the exceptions and the elevators screens.
import { renewGrant, revokeGrant, attachGrantDoc, grantDocLink } from '../../data/access.js';
import { $, onData } from '../../core/dom.js';
import { errText } from '../../core/ui.js';
import { render } from '../../app/router.js';

export function bindGrantActions() {
  const done = (id) => ({ error }) => (error ? ($(`gm-${id}`).innerHTML = errText(error)) : render());
  onData('grantrenew', async (id) => done(id)(await renewGrant(id, $(`rn-${id}`).value, $(`rb-${id}`).value.trim(), null)));
  onData('grantoff', async (id) => done(id)(await revokeGrant(id)));
  onData('grantattach', async (id) => {
    const file = $(`gd-${id}`).files[0];
    if (!file) { $(`gm-${id}`).innerHTML = errText({ message: 'اختر ملف PDF أو صورة.' }); return; }
    done(id)(await attachGrantDoc(id, file));
  });
  // the tab is opened during the click itself (browsers block tabs opened after waiting), then pointed at the private link
  onData('grantdoc', async (path) => {
    const tab = window.open('about:blank', '_blank');
    const { data } = await grantDocLink(path);
    if (tab && data) { tab.opener = null; tab.location.href = data; } else if (tab) tab.close();
  });
}
