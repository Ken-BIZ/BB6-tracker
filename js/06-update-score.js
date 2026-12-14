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
   UPDATE SCORE
═══════════════════════════════════════════════════════════ */
function updateScore(taskId, val) {
  if (!currentMember) { showLogin(); return; }
  const task    = getTasks(currentModule).find(function(t){ return t.id === taskId; }) || TASKS.find(function(t){ return t.id === taskId; });
  if (!canEditTask(currentMember, task)) { showToast('這個任務不屬於你'); return; }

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
  writeScore(currentModule, sec, taskId, score, scoreCreditTo(task, currentMember))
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

