// What the signed-in identity can see and do. Run once per persona in sign-in mode.
async () => {
  const sleep = ms => new Promise(r => setTimeout(r, ms));
  const overlay = document.getElementById('login-overlay');
  const out = { member: currentMember, authEmail: window.authEmail || null,
    overlayShown: overlay && getComputedStyle(overlay).display !== 'none',
    overlayText: overlay && getComputedStyle(overlay).display !== 'none' ? overlay.innerText.replace(/\s+/g, ' ').trim() : '' };
  if (out.overlayShown) return out;
  out.fullEdit = hasFullEditAccess(currentMember); out.editOKR = canEditOKR(currentMember);
  out.updateKR = okr.krs.map(k => [k.id, canUpdateKR(currentMember, k)]);
  switchPage('tracker'); await sleep(300);
  const sample = {};
  for (const [mod, sec] of [['C3', '3.2'], ['C4', '4.1'], ['C6', '6.1']]) {
    goToTask(mod, sec); await sleep(400);
    sample[mod + '/' + sec] = [...document.querySelectorAll('#gates-grid .task-row')].map(r =>
      r.id.replace('task-row-', '') + ':' + r.querySelectorAll('.score-btn:not([disabled])').length + (r.classList.contains('blocked') ? 'B' : ''));
  }
  out.tracker = sample;
  out.trackerAssist = (document.getElementById('tracker-assist') || {}).innerText || '';
  switchPage('okr'); await sleep(400);
  out.okrControls = [...document.querySelectorAll('#page-okr button')].map(b => b.innerText.trim()).filter(Boolean);
  switchPage('weekly'); await sleep(300);
  // Tour「？」buttons are skipped: they are re-added on a debounce after each re-render, so whether one is
  // present at probe time depends on network timing, and they say nothing about permissions.
  out.weeklyControls = [...document.querySelectorAll('#page-weekly button')].filter(b => b.getClientRects().length && !b.classList.contains('tour-q')).map(b => b.innerText.trim() || b.getAttribute('aria-label')).filter(Boolean);
  return out;
}
