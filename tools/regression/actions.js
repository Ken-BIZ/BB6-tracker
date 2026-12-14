// Browser probe for js/actions.js (refactor phase 7): after ready.js, visits every page and the modals that
// render on demand, then reports any element still carrying an inline on…= handler and any data-action /
// data-change / data-input / data-toggle name that is not registered. Expect { inline: [], unknown: [] }.
async () => {
  const sleep = ms => new Promise(r => setTimeout(r, ms));
  const seen = { inline: new Set(), unknown: new Set(), actions: new Set() };
  const TYPES = Object.entries(Actions.ATTR);   // [type, attribute]
  function scan(where) {
    for (const el of document.querySelectorAll('*')) {
      for (const a of el.attributes) if (/^on[a-z]+$/.test(a.name)) seen.inline.add(where + ': <' + el.tagName.toLowerCase() + ' ' + a.name + '>');
      for (const [type, attr] of TYPES) {
        const n = el.getAttribute(attr);
        if (n == null) continue;
        seen.actions.add(type + ':' + n);
        if (!Actions.has(type, n)) seen.unknown.add(where + ': ' + attr + '="' + n + '"');
      }
      const args = el.getAttribute('data-args');
      if (args != null) { try { JSON.parse(args); } catch (e) { seen.unknown.add(where + ': bad data-args ' + args); } }
    }
  }
  for (const p of ['weekly', 'okr', 'overview', 'tracker', 'flow', 'video', 'material']) {
    switchPage(p); await sleep(900); scan(p);
  }
  if (typeof showLogin === 'function') { showLogin(); scan('login'); const o = document.getElementById('login-overlay'); if (o) o.style.display = 'none'; }
  if (typeof openBaseline === 'function') { openBaseline(); await sleep(200); scan('baseline'); closeBaseline(); }
  if (typeof openObjectiveForm === 'function') { openObjectiveForm(null); scan('objective form'); closeOKRModal(); }
  const kr = (okr.krs || [])[0];
  if (kr) {
    openKRForm(kr.id); scan('KR form'); closeOKRModal();
    openKRSchedule(kr.id); scan('KR schedule'); closeOKRModal();
  }
  switchPage('weekly'); await sleep(300);
  return { inline: [...seen.inline], unknown: [...seen.unknown], actionsSeen: seen.actions.size };
}
