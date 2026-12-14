/* ═══════════════════════════════════════════════════════════
   SCORE HELPERS
═══════════════════════════════════════════════════════════ */
function getScore(taskId, mod, sec) {
  mod = mod || currentModule; sec = sec || currentSection;
  const task = TASKS.find(function(t){ return t.id === taskId; });
  if (task && task.moduleLevel) return (allScores[mod] && allScores[mod]['__module__'] && allScores[mod]['__module__'][taskId]) || 0;
  return (allScores[mod] && allScores[mod][sec] && allScores[mod][sec][taskId]) || 0;
}
function isPrereqMet(taskId, mod, sec) {
  mod = mod || currentModule; sec = sec || currentSection;
  var task = TASKS.find(function(t){ return t.id === taskId; });
  // lastSectionOnly tasks require ALL sections' prereqs to be complete
  var checkAllSections = task.lastSectionOnly || false;
  return task.prereqs.every(function(p) {
    var pt = TASKS.find(function(t){ return t.id === p; });
    if (pt && pt.moduleLevel) {
      return ((allScores[mod] && allScores[mod]['__module__'] && allScores[mod]['__module__'][p]) || 0) >= 10;
    }
    if (checkAllSections) {
      // All sections must have this prereq completed
      return getSections(mod).every(function(s) {
        // Skip sections where this prereq task doesn't apply
        var activeTasks = getActiveTasks(s, mod);
        var taskExists  = activeTasks.some(function(t){ return t.id === p; });
        if (!taskExists) return true; // not applicable — skip
        return getScore(p, mod, s) >= 10;
      });
    }
    return getScore(p, mod, sec) >= 10;
  });
}
function prereqPct(taskId, mod, sec) {
  const task = TASKS.find(function(t){ return t.id === taskId; });
  if (!task.prereqs.length) return 100;
  return Math.round(task.prereqs.reduce(function(s,p){ return s+getScore(p,mod,sec); },0) / task.prereqs.length * 10);
}
function gatePct(n, mod, sec) {
  var ts = getActiveTasks(sec, mod).filter(function(t){ return t.gate === n; });
  if (!ts.length) return 0;
  return Math.round(ts.reduce(function(s,t){ return s+getScore(t.id,mod,sec); },0) / (ts.length*10) * 100);
}
function sectionPct(mod, sec) {
  var active = getActiveTasks(sec, mod);
  if (!active.length) return 0;
  return Math.round(active.reduce(function(s,t){ return s+getScore(t.id,mod,sec); },0) / (active.length*10) * 100);
}
function modulePct(mod) {
  const secs = getSections(mod);
  return Math.round(secs.reduce(function(s,sec){ return s+sectionPct(mod,sec); },0) / secs.length);
}
// Whole project: plain average of every module's completion
function projectPct() {
  return Math.round(MODULES.map(modulePct).reduce(function(a,b){ return a+b; },0) / MODULES.length);
}
function moduleGatePct(mod, gateNum) {
  const secs = getSections(mod);
  if (!secs.length) return 0;
  return Math.round(secs.reduce(function(s,sec){ return s+gatePct(gateNum,mod,sec); },0) / secs.length);
}
function isGateDone(n, mod, sec) {
  var ts = getActiveTasks(sec, mod).filter(function(t){ return t.gate === n; });
  return ts.length > 0 && ts.every(function(t){ return getScore(t.id,mod,sec) >= 10; });
}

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

