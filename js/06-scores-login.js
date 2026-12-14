/* ═══════════════════════════════════════════════════════════
   SCORE HELPERS
═══════════════════════════════════════════════════════════ */
function getScore(taskId, mod, sec) {
  mod = mod || currentModule; sec = sec || currentSection;
  return Progress.score(calcState(), taskId, mod, sec);
}
function isPrereqMet(taskId, mod, sec) {
  mod = mod || currentModule; sec = sec || currentSection;
  return Progress.isPrereqMet(calcState(), taskId, mod, sec);
}
function prereqPct(taskId, mod, sec) { return Progress.prereqPct(calcState(), taskId, mod, sec); }
function gatePct(n, mod, sec) { return Progress.gatePct(calcState(), n, mod, sec); }
function sectionPct(mod, sec) { return Progress.sectionPct(calcState(), mod, sec); }
function modulePct(mod) { return Progress.modulePct(calcState(), mod); }
// Whole project: plain average of every module's completion
function projectPct() { return Progress.projectPct(calcState()); }
function moduleGatePct(mod, gateNum) { return Progress.moduleGatePct(calcState(), mod, gateNum); }
function isGateDone(n, mod, sec) { return Progress.isGateDone(calcState(), n, mod, sec); }

/* ═══════════════════════════════════════════════════════════
   LOGIN
═══════════════════════════════════════════════════════════ */
var VIEW_ONLY_KEY = '__viewer__';   // stored in bb6-member when this browser only views (e.g. the projector)
function showLogin() {
  if (AUTH_DOMAIN) {
    if (authEmail) showToast('你的帳號（' + authEmail + '）目前只能檢視；需要填報權限請找 Ken 設定');
    else showSignIn();
    return;
  }
  var box = document.querySelector('#login-overlay .login-box');
  if (!box.querySelector('.member-select-grid')) box.innerHTML = document.getElementById('member-picker-tpl').innerHTML;
  document.getElementById('login-overlay').style.display = 'flex';
}
function loginIsOpen() { return document.getElementById('login-overlay').style.display !== 'none'; }
// Close the picker without choosing a name: everything stays readable, nothing is editable
function enterViewOnly() {
  currentMember = null;
  _lastRenderKey = '';
  if (!AUTH_DOMAIN) { try { localStorage.setItem('bb6-member', VIEW_ONLY_KEY); } catch (e) {} }
  var av = document.getElementById('login-avatar');
  av.textContent = '–';
  av.style.background = 'rgba(var(--fg-rgb),0.12)';
  av.style.color = 'var(--text)';   // the sidebar's own text colour, so a dark sidebar on a light palette (抹茶) stays readable
  document.getElementById('login-name').textContent   = '只檢視';
  if (authEmail) document.getElementById('login-chip').title = authEmail + '（只能檢視）';
  document.getElementById('login-chip').style.display  = 'flex';
  document.getElementById('login-overlay').style.display = 'none';
  applyBaselineAccess();
  renderGates();
  renderMembers();
  renderWeeklyGreeting();
  renderCheers();
  updateSnapshotButton();
  if (okr.loaded) renderOKR();
  navDotsSoon();
}
document.addEventListener('keydown', function(e) {
  if (e.key !== 'Escape' || !loginIsOpen() || AUTH_DOMAIN) return;
  if (currentMember) document.getElementById('login-overlay').style.display = 'none';
  else enterViewOnly();
});
function selectMember(name, color) {
  currentMember = name;
  _lastRenderKey = '';
  if (!AUTH_DOMAIN) localStorage.setItem('bb6-member', name);
  if (authEmail) document.getElementById('login-chip').title = authEmail;
  document.getElementById('login-avatar').textContent      = name[0];
  document.getElementById('login-avatar').style.background = color;
  document.getElementById('login-avatar').style.color      = (name === 'Ken' || isAdmin(name)) ? '#fff' : 'var(--black)';
  document.getElementById('login-name').textContent        = name;
  document.getElementById('login-chip').style.display      = 'flex';
  document.getElementById('login-overlay').style.display   = 'none';
  applyBaselineAccess();
  renderGates();
  renderMembers();
  renderWeeklyGreeting();
  renderCheers();
  updateSnapshotButton();
  if (okr.loaded) renderOKR();
  navDotsSoon();
}

/* ═══════════════════════════════════════════════════════════
   UPDATE SCORE
═══════════════════════════════════════════════════════════ */
// Who a report counts for: the person filling it in when the task is theirs; when Ken or an admin
// fills in someone else's task to help, the task's owner (AI tasks belong to Ken, who reports them)
function scoreCreditTo(task) {
  var owners = task.owners.map(function(o){ return o === 'AI' ? 'Ken' : o; });
  return owners.indexOf(currentMember) >= 0 || !owners.length ? currentMember : owners[0];
}
function updateScore(taskId, val) {
  if (!currentMember) { showLogin(); return; }
  const task    = getTasks(currentModule).find(function(t){ return t.id === taskId; }) || TASKS.find(function(t){ return t.id === taskId; });
  const isOwner = task.owners.indexOf(currentMember) >= 0;
  if (!isOwner && !hasFullEditAccess(currentMember)) { showToast('這個任務不屬於你'); return; }

  const score = parseInt(val);
  const sec   = task.moduleLevel ? '__module__' : currentSection;
  const mod   = currentModule;
  if (!allScores[mod][sec]) allScores[mod][sec] = {};
  const prev  = allScores[mod][sec][taskId] || 0;
  allScores[mod][sec][taskId] = score;

  const safeId = taskId.replace('-','_');
  const el = document.getElementById('sval-' + safeId);
  if (el) el.textContent = score;
  // Don't re-render gates (would destroy active sliders) — just refresh state
  refreshAll();

  setSyncStatus('syncing', '儲存中...');
  writeScore(currentModule, sec, taskId, score, scoreCreditTo(task))
    .then(function() {
      // Force full prereq re-evaluation after write
      refreshAll();
      setSyncStatus('ok', '已儲存・即時同步中');
      updateLastSynced('last-saved');
    })
    .catch(function(e) {
      // Put the previous state back so the screen never shows an unsaved status as saved
      allScores[mod][sec][taskId] = prev;
      if (mod === currentModule) refreshAll();
      setSyncStatus('error', '沒有存到，請再點一次');
      showToast('沒有存到「' + task.name + '」，請再點一次');
    });
}

