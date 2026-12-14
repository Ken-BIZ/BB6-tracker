/* ═══════════════════════════════════════════════════════════
   SUPABASE READ / WRITE
═══════════════════════════════════════════════════════════ */
function applyScoreRows(mod, rows) {
  let changed = false;
  if (!Array.isArray(rows)) return changed;  // a failed read returns null; keep what is on screen
  rows.forEach(function(row) {
    const sec = row.section;
    if (!allScores[mod][sec]) allScores[mod][sec] = {};
    const score = parseInt(row.score) || 0;
    if (allScores[mod][sec][row.task_id] !== score) {
      allScores[mod][sec][row.task_id] = score;
      changed = true;
    }
  });
  if (changed) {
    navDotsSoon();
    if (mod === currentModule) { refreshAll(); }
    const ovPage = document.getElementById('page-overview');
    if (ovPage && ovPage.classList.contains('active')) renderOverview();
    const wkPage = document.getElementById('page-weekly');
    if (wkPage && wkPage.classList.contains('active')) {
      renderKRPanel();
      renderForecastCards();
      renderBottleneck();
      if (mod === trendModule || trendModule === '__project__') renderModuleProgress();
      if (trendTab === 'all') renderAllModulesChart();
    }
    const okrPage = document.getElementById('page-okr');
    if (okrPage && okrPage.classList.contains('active')) renderOKR();
  }
}

function subscribeModule(mod) {
  if (moduleListeners[mod]) return;
  moduleListeners[mod] = true;
  db.from('scores').select('section, task_id, score').eq('module', mod)
    .then(function(res) {
      if (res.error) { setSyncStatus('error', '讀不到這個模組的進度，請重新整理', res.error.message); return; }
      moduleLoaded[mod] = true;
      applyScoreRows(mod, res.data);
      if (boardDataReady()) { renderForecastCards(); renderBottleneck(); }
      setSyncStatus('ok', '即時同步中');
      updateLastSynced('last-saved');
      updateLastSynced('ov-last-synced');
    });
  db.channel('scores-' + mod)
    .on('postgres_changes', { event: '*', schema: 'public', table: 'scores', filter: 'module=eq.' + mod }, function(payload) {
      if (!payload.new) return;
      applyScoreRows(mod, [payload.new]);
      setSyncStatus('ok', '即時同步中');
      updateLastSynced('last-saved');
      updateLastSynced('ov-last-synced');
    })
    .subscribe(function(status, err) {
      // Saving goes through its own request, so a dropped live channel only stops other people's updates arriving
      if (err) setSyncStatus('error', '即時同步中斷・你的填報仍會儲存', err.message);
    });
}

function writeScore(mod, sec, taskId, score, memberName) {
  const d = new Date();
  const pad = function(n){ return String(n).padStart(2,'0'); };
  const ts  = d.getFullYear()+'/'+pad(d.getMonth()+1)+'/'+pad(d.getDate())+' '+pad(d.getHours())+':'+pad(d.getMinutes())+':'+pad(d.getSeconds());
  return db.from('scores')
    .upsert({ module: mod, section: sec, task_id: taskId, score: score, updated_at: new Date().toISOString() }, { onConflict: 'module,section,task_id' })
    .then(function(res) {
      if (res.error) throw res.error;
      return db.from('log').insert({ module: mod, section: sec, task_id: taskId, score: score, member: memberName, ts: ts });
    })
    .then(function(res) {
      if (res.error) throw res.error;
      backupToSheet(mod, sec, taskId, score, memberName);
    });
}

/* ═══════════════════════════════════════════════════════════
   SYNC UI
═══════════════════════════════════════════════════════════ */
// detail is the technical reason, kept out of the label and shown on hover; an error offers a reload to reconnect
function setSyncStatus(state, text, detail) {
  const dot   = document.getElementById('sync-dot');
  const label = document.getElementById('sync-text');
  const box   = document.getElementById('sync-status');
  if (!dot) return;
  dot.className = 'sync-dot ' + state;
  if (label) label.textContent = text;
  if (box) {
    if (detail) box.title = '技術細節：' + detail; else box.removeAttribute('title');
    var retry = document.getElementById('sync-retry');
    if (state === 'error' && !retry) box.insertAdjacentHTML('beforeend', '<button type="button" class="sync-retry" id="sync-retry" onclick="location.reload()">重新整理</button>');
    if (state !== 'error' && retry) retry.remove();
  }
}
function updateLastSynced(elId) {
  const now = new Date();
  const str = now.getHours()+':'+String(now.getMinutes()).padStart(2,'0')+':'+String(now.getSeconds()).padStart(2,'0')+' 同步';
  const el  = document.getElementById(elId || 'last-saved');
  if (el) el.textContent = str;
}
function lockUI() {
  const ov = document.getElementById('sync-lock-overlay');
  const t  = document.getElementById('sync-lock-toast');
  if (ov) ov.style.display = 'block';
  if (t)  t.classList.add('visible');
}
function unlockUI() {
  const ov = document.getElementById('sync-lock-overlay');
  const t  = document.getElementById('sync-lock-toast');
  if (ov) ov.style.display = 'none';
  if (t)  t.classList.remove('visible');
}
function showToast(msg) {
  const t = document.getElementById('toast');
  if (!t) return;
  t.textContent = msg;
  t.classList.add('show');
  setTimeout(function(){ t.classList.remove('show'); }, 2200);
}

