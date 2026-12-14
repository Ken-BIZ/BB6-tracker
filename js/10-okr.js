/* ═══════════════════════════════════════════════════════════
   OKR
   Objectives and key results are rows in Supabase (okr_objectives,
   okr_key_results, okr_updates), so a new quarter is set up on the page
   by Daniel, not in code. Code only defines how each metric is measured.
═══════════════════════════════════════════════════════════ */
const OKR_METRICS = {
  project_completion: { name: '自動：整體專案完成度', note: '自動計算・全部模組完成度平均（同整體專案進度）' },
  manual:             { name: '手動填報',             note: '' },
};
function canEditOKR(member) { return member === 'Daniel' || isAdmin(member); }
function canUpdateKR(member, kr) { return (kr.updaters || []).indexOf(member) >= 0 || isAdmin(member); }

var okr = { objectives: [], krs: [], updates: [], quarter: null, loaded: false, error: null };

function escHtml(str) {
  return String(str == null ? '' : str).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');
}

function loadOKR() {
  return Promise.all([
    db.from('okr_objectives').select('*').order('start_date', { ascending: false }).order('id'),
    db.from('okr_key_results').select('*').order('sort').order('id'),
    db.from('okr_updates').select('*').order('created_at', { ascending: false }).limit(500)
  ]).then(function(res) {
    var failed = res.filter(function(r){ return r.error; })[0];
    if (failed) { okr.error = failed.error.message; renderOKR(); return; }
    okr.objectives = res[0].data || [];
    okr.krs        = res[1].data || [];
    okr.updates    = res[2].data || [];
    okr.loaded = true; okr.error = null;
    if (okrQuarters().indexOf(okr.quarter) < 0) okr.quarter = defaultOKRQuarter();
    renderOKR();
    renderKRViews();
    navDotsSoon();
  });
}

// Quarter labels, newest first (objectives are loaded by start_date desc)
function okrQuarters() {
  var seen = [];
  okr.objectives.forEach(function(o){ if (seen.indexOf(o.quarter) < 0) seen.push(o.quarter); });
  return seen;
}
// The quarter running today, else the newest one
function defaultOKRQuarter() {
  var today = calKey(new Date());
  var running = okr.objectives.filter(function(o) {
    return o.start_date.replace(/-/g,'') <= today && today <= o.end_date.replace(/-/g,'');
  })[0];
  return running ? running.quarter : (okrQuarters()[0] || null);
}
function switchOKRQuarter(q) { okr.quarter = q; renderOKR(); }

function parseDay(str) { var p = str.split('-'); return new Date(+p[0], p[1]-1, +p[2]); }
function formatDay(str) { var p = str.split('-'); return p[0] + '/' + (+p[1]) + '/' + (+p[2]); }

// Share of the objective's period already passed, 0–1
function okrElapsed(o) {
  var start = parseDay(o.start_date), end = parseDay(o.end_date);
  end.setDate(end.getDate() + 1);
  return Math.max(0, Math.min(1, (new Date() - start) / (end - start)));
}
function krCurrent(kr) {
  return kr.metric === 'project_completion' ? projectPctExact() : (parseFloat(kr.current_value) || 0);
}

/* ── KR 時程：截止日＋里程碑（Daniel、Ken 設定）
   應達值 = 從季初實際值出發，依序直線連到每個里程碑，截止日達到目標值 ── */
function canEditKRSchedule(member) { return ['Daniel','Ken'].indexOf(member) >= 0 || isAdmin(member); }
function krObjective(kr) { return okr.objectives.filter(function(o){ return o.id === kr.objective_id; })[0]; }
function krDueStr(kr) { var o = krObjective(kr); return kr.due_date || (o ? o.end_date : null); }
function dayEnd(str) { var d = parseDay(str); d.setHours(23, 59, 59, 999); return d; }
function krMilestones(kr) {
  return (Array.isArray(kr.milestones) ? kr.milestones : [])
    .filter(function(m){ return m && m.date && !isNaN(parseFloat(m.value)); })
    .map(function(m){ return { date: m.date, value: parseFloat(m.value), note: m.note || '' }; })
    .sort(function(a, b){ return a.date.localeCompare(b.date); });
}
// The KR's value at a past moment: manual → last update at or before it;
// 整體專案完成度 → log replay (null until the log has loaded)
function krValueAt(kr, time) {
  if (kr.metric === 'project_completion') return lastLogData ? replayProject(lastLogData, [time])[0].project : null;
  var u = okr.updates.filter(function(x){ return x.kr_id === kr.id && new Date(x.created_at) <= time; })[0];
  return u ? (parseFloat(u.value) || 0) : 0;
}
// Pace path: [{ t, v }] from the objective start through the milestones to the deadline
function krPacePoints(kr) {
  var o = krObjective(kr), due = krDueStr(kr);
  if (!o || !due) return null;
  var start = parseDay(o.start_date);
  var startVal = krValueAt(kr, start);
  if (startVal === null) return null;
  var pts = [{ t: start, v: startVal }];
  krMilestones(kr).forEach(function(m){ pts.push({ t: dayEnd(m.date), v: m.value }); });
  pts.push({ t: dayEnd(due), v: parseFloat(kr.target) || 0 });
  return pts;
}
function krPaceAt(kr, time) {
  var pts = krPacePoints(kr);
  if (!pts) return null;
  if (time <= pts[0].t) return pts[0].v;
  for (var i = 1; i < pts.length; i++) {
    if (time <= pts[i].t) {
      var a = pts[i - 1], b = pts[i];
      return a.v + (b.v - a.v) * (time - a.t) / (b.t - a.t);
    }
  }
  return pts[pts.length - 1].v;
}
// [class, label] — shared by the OKR page, 整體專案進度 and 專案概況
function krStatus(kr) {
  var cur = krCurrent(kr), target = parseFloat(kr.target) || 0, now = new Date();
  if (cur >= target) return ['done', '已達成'];
  var due = krDueStr(kr);
  if (due && now > dayEnd(due)) return ['behind', '逾期未達成'];
  var pace = krPaceAt(kr, now);
  if (pace === null) return ['none', '計算中'];
  return cur >= pace ? ['ok', '進度正常'] : ['behind', '落後時程'];
}

// Log rows for every page that needs history (專案概況, OKR, 整體專案進度)
function loadLogData() {
  return fetchAllLog().then(function(rows) {
    lastLogData = rows.map(function(r) {
      return { mod: r.module, sec: r.section, taskId: r.task_id, score: r.score, member: r.member, ts: r.ts };
    });
    renderWeekChanges();
    return lastLogData;
  });
}
function krRatio(kr) {
  var target = parseFloat(kr.target) || 0;
  return target > 0 ? Math.min(1, krCurrent(kr) / target) : 0;
}
function fmtNum(n) { return Math.round(n * 10) / 10; }

function renderOKR() {
  var content = document.getElementById('okr-content');
  var sel     = document.getElementById('okr-quarter');
  var addBtn  = document.getElementById('okr-add-objective');
  if (!content) return;
  if (addBtn) addBtn.style.display = canEditOKR(currentMember) && okr.loaded ? '' : 'none';
  if (sel) {
    var qs = okrQuarters();
    sel.style.display = qs.length ? '' : 'none';
    sel.innerHTML = qs.map(function(q){ return '<option value="'+escHtml(q)+'"'+(q === okr.quarter ? ' selected' : '')+'>'+escHtml(q)+'</option>'; }).join('');
  }
  if (!okr.loaded) {
    content.innerHTML = '<div class="okr-empty">' + (okr.error
      ? '無法載入 OKR：' + escHtml(okr.error) + '<br>請確認已在 Supabase 執行 supabase/add-okr.sql'
      : '載入中…') + '</div>';
    return;
  }
  var objectives = okr.objectives.filter(function(o){ return o.quarter === okr.quarter; });
  if (!objectives.length) {
    content.innerHTML = '<div class="okr-empty">尚未設定 OKR' + (canEditOKR(currentMember) ? '，請按「新增目標」' : '（由 Daniel 設定）') + '</div>';
    return;
  }
  content.innerHTML = objectives.map(renderObjective).join('');
}

function renderObjective(o) {
  var elapsed = okrElapsed(o);
  var krs     = okr.krs.filter(function(k){ return k.objective_id === o.id; });
  var score   = krs.length ? krs.reduce(function(s,k){ return s + krRatio(k); }, 0) / krs.length : 0;
  var end     = parseDay(o.end_date);
  var daysLeft = Math.ceil((end - new Date()) / 86400000) + 1;
  // Weeks are counted to the end of the last day, the same way 專案概況 counts them
  var timeText = elapsed <= 0 ? '尚未開始' : elapsed >= 1 ? '已結束' : '剩 ' + daysLeft + ' 天（約 ' + fmtNum(weeksUntilDayEnd(end)) + ' 週）';
  var canEdit  = canEditOKR(currentMember);
  return '<div class="okr-obj">' +
    '<div class="okr-obj-head">' +
      '<div class="okr-obj-main">' +
        '<div class="okr-obj-meta"><span class="okr-o-badge">O</span>' + formatDay(o.start_date) + ' – ' + formatDay(o.end_date) + '・' + timeText + '</div>' +
        '<div class="okr-obj-title">' + escHtml(o.title) + '</div>' +
      '</div>' +
      '<div class="okr-score"><div class="okr-score-val">' + flap(score.toFixed(2)) + '</div><div class="okr-score-label">OKR 分數</div></div>' +
    '</div>' +
    '<div class="okr-time"><span>本季時間已過 ' + Math.round(elapsed * 100) + '%</span>' +
      '<div class="okr-time-track"><div class="okr-time-fill" style="width:' + (elapsed * 100) + '%"></div></div></div>' +
    (canEdit ? '<div class="okr-actions">' +
      '<button class="btn btn-ghost" onclick="openObjectiveForm(' + o.id + ')">編輯目標</button>' +
      '<button class="btn btn-ghost" onclick="openKRForm(null,' + o.id + ')">＋ 新增 KR</button></div>' : '') +
    (krs.length
      ? '<div class="okr-krs">' + krs.map(function(kr, i){ return renderKR(kr, i, elapsed); }).join('') + '</div>'
      : '<div class="okr-empty" style="margin-top:20px">尚未設定 KR</div>') +
  '</div>';
}

function renderKR(kr, i, elapsed) {
  var cur    = krCurrent(kr);
  var target = parseFloat(kr.target) || 0;
  var ratio  = krRatio(kr);
  var pace   = krPaceAt(kr, new Date());
  var status = krStatus(kr);
  var meta;
  if (kr.metric === 'manual') {
    var last = okr.updates.filter(function(u){ return u.kr_id === kr.id; })[0];
    var when = last ? new Date(last.created_at) : null;
    meta = '<span>' + (last
      ? '手動填報・' + escHtml(last.member) + ' ' + (when.getMonth()+1) + '/' + when.getDate() + ' 更新' + (last.note ? '：' + escHtml(last.note) : '')
      : '手動填報・尚未更新') + '</span>' +
      '<span>可填報：' + ((kr.updaters || []).join('、') || '未指定') + '</span>';
  } else {
    meta = '<span>' + escHtml((OKR_METRICS[kr.metric] || {}).note || '') + '</span>';
  }
  var updateForm = kr.metric === 'manual' && canUpdateKR(currentMember, kr)
    ? '<div class="okr-update">' +
        '<input class="baseline-input" type="number" min="0" max="100" step="1" id="okr-val-' + kr.id + '" value="' + fmtNum(cur) + '">' +
        '<span class="baseline-unit">%</span>' +
        '<input class="baseline-input baseline-input-text" type="text" maxlength="80" id="okr-note-' + kr.id + '" placeholder="近況說明（選填）">' +
        '<button class="btn btn-yellow" onclick="submitKRUpdate(' + kr.id + ')">更新進度</button>' +
      '</div>'
    : '';
  return '<div class="okr-kr">' +
    '<div class="okr-kr-head">' +
      '<span class="okr-kr-num">KR' + (i + 1) + '</span>' +
      '<span class="okr-kr-title">' + escHtml(kr.title) + '</span>' +
      '<span class="okr-status ' + status[0] + '">' + status[1] + '</span>' +
      (canEditKRSchedule(currentMember) ? '<button class="okr-edit" onclick="openKRSchedule(' + kr.id + ')">時程</button>' : '') +
      (canEditOKR(currentMember) ? '<button class="okr-edit" onclick="openKRForm(' + kr.id + ')">編輯</button>' : '') +
    '</div>' +
    '<div class="okr-kr-nums">' +
      '<span class="okr-kr-cur">' + flap(fmtNum(cur) + '%') + '</span>' +
      '<span class="okr-kr-target">目標 ' + fmtNum(target) + '%</span>' +
      '<span class="okr-kr-ratio">達成率 ' + ratio.toFixed(2) + '</span>' +
    '</div>' +
    '<div class="okr-track">' +
      '<div class="okr-fill ' + status[0] + '" style="width:' + Math.min(cur, 100) + '%"></div>' +
      '<div class="okr-mark target" style="left:' + Math.min(target, 100) + '%"></div>' +
      (pace === null ? '' : '<div class="okr-mark pace" style="left:' + Math.min(pace, 100) + '%"></div>') +
    '</div>' +
    '<div class="okr-legend-row"><span><i class="okr-dot"></i>目標 ' + fmtNum(target) + '%</span><span><i class="okr-dot pace"></i>依時程今天應達 ' + (pace === null ? '計算中' : fmtNum(pace) + '%') + '</span></div>' +
    renderKRTimeline(kr) +
    '<div class="okr-kr-meta">' + meta + '</div>' +
    updateForm +
  '</div>';
}

// Milestones + deadline under each KR
function renderKRTimeline(kr) {
  var now = new Date(), cur = krCurrent(kr), target = parseFloat(kr.target) || 0;
  var due = krDueStr(kr);
  if (!due) return '';
  var o = krObjective(kr);
  var rows = krMilestones(kr).map(function(m) {
    var end = dayEnd(m.date), st;
    if (end < now) {
      var then = krValueAt(kr, end);
      st = then === null ? ['none', '計算中'] : then >= m.value ? ['ok', '已達成'] : ['behind', '未達成・當時 ' + fmtNum(then) + '%'];
    } else {
      st = cur >= m.value ? ['ok', '已提前達成'] : ['none', '剩 ' + Math.ceil((end - now) / 86400000) + ' 天・還差 ' + fmtNum(m.value - cur) + '%'];
    }
    return { date: m.date, label: '應達 ' + fmtNum(m.value) + '%', note: m.note, st: st };
  });
  var dueEnd = dayEnd(due);
  rows.push({ date: due, label: '截止・目標 ' + fmtNum(target) + '%', due: true,
    note: kr.due_date && o && kr.due_date !== o.end_date ? '' : '同目標結束日',
    st: cur >= target ? ['done', '已達成'] : dueEnd < now ? ['behind', '逾期未達成'] : ['none', '剩 ' + Math.ceil((dueEnd - now) / 86400000) + ' 天'] });
  return '<div class="okr-ms">' + rows.map(function(r) {
    return '<div class="okr-ms-row' + (r.due ? ' due' : '') + '">' +
      '<i class="okr-ms-dot"></i>' +
      '<span class="okr-ms-date">' + formatDay(r.date).slice(5) + '</span>' +
      '<span class="okr-ms-label">' + r.label + (r.note ? '<small>' + escHtml(r.note) + '</small>' : '') + '</span>' +
      '<span class="okr-status ' + r.st[0] + '">' + r.st[1] + '</span>' +
    '</div>';
  }).join('') + '</div>';
}

// 時程 form: KR deadline + milestones (Daniel, Ken)
function msRowHtml(m) {
  m = m || { date: '', value: '', note: '' };
  return '<div class="okr-ms-edit">' +
    '<input class="baseline-input baseline-input-date okr-ms-f-date" type="date" value="' + m.date + '">' +
    '<input class="baseline-input okr-ms-f-value" type="number" min="0" max="100" step="1" value="' + m.value + '" placeholder="應達"><span class="baseline-unit">%</span>' +
    '<input class="baseline-input baseline-input-text okr-ms-f-note" type="text" maxlength="40" value="' + escHtml(m.note) + '" placeholder="說明（選填）">' +
    '<button type="button" class="okr-edit" onclick="this.parentNode.remove()">移除</button>' +
  '</div>';
}
function addMilestoneRow() {
  var box = document.getElementById('okr-ms-rows');
  if (box) box.insertAdjacentHTML('beforeend', msRowHtml());
}
function openKRSchedule(id) {
  if (!canEditKRSchedule(currentMember)) return;
  var kr = okr.krs.filter(function(k){ return k.id === id; })[0];
  var o  = kr && krObjective(kr);
  if (!o) return;
  openOKRModal(
    '<div class="okr-modal-title">KR 時程・' + escHtml(kr.title) + '</div>' +
    '<label class="okr-field">截止日<input class="baseline-input" type="date" id="okr-f-due" min="' + o.start_date + '" max="' + o.end_date + '" value="' + (kr.due_date || '') + '">' +
      '<span class="okr-hint">空白＝沿用目標結束日 ' + formatDay(o.end_date) + '；需在 ' + formatDay(o.start_date) + '–' + formatDay(o.end_date) + ' 之間</span></label>' +
    '<div class="okr-field">里程碑<div id="okr-ms-rows">' + krMilestones(kr).map(msRowHtml).join('') + '</div>' +
      '<button type="button" class="btn btn-ghost" style="align-self:flex-start" onclick="addMilestoneRow()">＋ 新增里程碑</button>' +
      '<span class="okr-hint">日期在開始日之後、截止日之前；應達值依日期遞增且不超過目標 ' + fmtNum(parseFloat(kr.target) || 0) + '%。「依時程應達」會沿著里程碑分段計算。</span></div>' +
    '<div class="okr-modal-actions">' +
      '<button class="btn btn-ghost" onclick="closeOKRModal()">取消</button>' +
      '<button class="btn btn-yellow" onclick="saveKRSchedule(' + id + ')">儲存</button>' +
    '</div>');
}
function saveKRSchedule(id) {
  if (!canEditKRSchedule(currentMember)) return;
  var kr = okr.krs.filter(function(k){ return k.id === id; })[0];
  var o  = kr && krObjective(kr);
  if (!o) return;
  var due = document.getElementById('okr-f-due').value || null;
  var dueStr = due || o.end_date;
  if (due && (due < o.start_date || due > o.end_date)) { showToast('截止日需在目標期間內'); return; }
  var ms = [], err = null;
  document.querySelectorAll('#okr-ms-rows .okr-ms-edit').forEach(function(row) {
    var date  = row.querySelector('.okr-ms-f-date').value;
    var raw   = row.querySelector('.okr-ms-f-value').value;
    var note  = row.querySelector('.okr-ms-f-note').value.trim();
    if (!date && raw === '' && !note) return;  // blank row
    var value = parseFloat(raw);
    if (!date || isNaN(value)) err = err || '里程碑請填日期和應達值';
    ms.push({ date: date, value: value, note: note });
  });
  ms.sort(function(a, b){ return a.date.localeCompare(b.date); });
  var target = parseFloat(kr.target) || 0;
  ms.forEach(function(m, i) {
    if (m.date <= o.start_date || m.date >= dueStr) err = err || '里程碑日期需在開始日之後、截止日之前';
    if (m.value < 0 || m.value > target) err = err || '里程碑應達值需在 0–' + fmtNum(target) + '% 之間';
    if (i && m.date === ms[i - 1].date) err = err || '里程碑日期不能重複';
    if (i && m.value < ms[i - 1].value) err = err || '里程碑應達值需依日期遞增';
  });
  if (err) { showToast(err); return; }
  ms = ms.map(function(m){ return m.note ? m : { date: m.date, value: m.value }; });
  db.from('okr_key_results').update({ due_date: due, milestones: ms }).eq('id', id).then(function(res) {
    if (res.error) { showToast('⚠ 儲存失敗'); return; }
    closeOKRModal(); showToast('KR 時程已儲存 ✓'); loadOKR();
  });
}

function submitKRUpdate(id) {
  var kr = okr.krs.filter(function(k){ return k.id === id; })[0];
  if (!kr || !canUpdateKR(currentMember, kr)) { showToast('你沒有填報這個 KR 的權限'); return; }
  var value = parseFloat(document.getElementById('okr-val-' + id).value);
  var note  = document.getElementById('okr-note-' + id).value.trim();
  if (isNaN(value) || value < 0 || value > 100) { showToast('請輸入 0–100 的數字'); return; }
  db.from('okr_key_results').update({ current_value: value, updated_by: currentMember, updated_at: new Date().toISOString() }).eq('id', id)
    .then(function(res) {
      if (res.error) throw res.error;
      return db.from('okr_updates').insert({ kr_id: id, value: value, note: note || null, member: currentMember });
    })
    .then(function(res) {
      if (res.error) throw res.error;
      showToast('進度已更新 ✓');
      loadOKR();
    })
    .catch(function(){ showToast('⚠ 更新失敗，請重試'); });
}

/* ── Daniel's edit forms ── */
function openOKRModal(html) {
  var overlay = document.getElementById('okr-modal');
  overlay.innerHTML = '<div class="okr-modal" onclick="event.stopPropagation()">' + html + '</div>';
  overlay.style.display = 'flex';
}
function closeOKRModal() {
  var overlay = document.getElementById('okr-modal');
  if (overlay) overlay.style.display = 'none';
}

function openObjectiveForm(id) {
  if (!canEditOKR(currentMember)) return;
  var o = okr.objectives.filter(function(x){ return x.id === id; })[0] || { quarter: '', title: '', start_date: '', end_date: '' };
  openOKRModal(
    '<div class="okr-modal-title">' + (id ? '編輯目標' : '新增目標') + '</div>' +
    '<label class="okr-field">季度名稱<input class="baseline-input" id="okr-f-quarter" maxlength="20" value="' + escHtml(o.quarter) + '" placeholder="例：2027 Q1"><span class="okr-hint">同一季度名稱的目標會顯示在一起</span></label>' +
    '<div class="okr-field-row">' +
      '<label class="okr-field">開始日<input class="baseline-input" type="date" id="okr-f-start" value="' + o.start_date + '"></label>' +
      '<label class="okr-field">結束日<input class="baseline-input" type="date" id="okr-f-end" value="' + o.end_date + '"></label>' +
    '</div>' +
    '<label class="okr-field">Objective<textarea class="baseline-input" id="okr-f-title" maxlength="200">' + escHtml(o.title) + '</textarea></label>' +
    '<div class="okr-modal-actions">' +
      (id ? '<button class="btn btn-ghost okr-delete" onclick="deleteObjective(' + id + ')">刪除目標</button>' : '') +
      '<button class="btn btn-ghost" onclick="closeOKRModal()">取消</button>' +
      '<button class="btn btn-yellow" onclick="saveObjective(' + (id || 'null') + ')">儲存</button>' +
    '</div>');
}

function saveObjective(id) {
  if (!canEditOKR(currentMember)) return;
  var row = {
    quarter:    document.getElementById('okr-f-quarter').value.trim(),
    start_date: document.getElementById('okr-f-start').value,
    end_date:   document.getElementById('okr-f-end').value,
    title:      document.getElementById('okr-f-title').value.trim()
  };
  if (!row.quarter || !row.start_date || !row.end_date || !row.title) { showToast('請填寫所有欄位'); return; }
  if (row.start_date > row.end_date) { showToast('結束日不能早於開始日'); return; }
  var q = id ? db.from('okr_objectives').update(row).eq('id', id) : db.from('okr_objectives').insert(row);
  q.then(function(res) {
    if (res.error) { showToast('⚠ 儲存失敗'); return; }
    okr.quarter = row.quarter;
    closeOKRModal(); showToast('目標已儲存 ✓'); loadOKR();
  });
}

function deleteObjective(id) {
  if (!canEditOKR(currentMember)) return;
  if (!confirm('刪除這個目標，以及底下所有 KR 和填報紀錄？刪除後無法復原。')) return;
  db.from('okr_objectives').delete().eq('id', id).then(function(res) {
    if (res.error) { showToast('⚠ 刪除失敗'); return; }
    closeOKRModal(); showToast('目標已刪除'); loadOKR();
  });
}

function openKRForm(id, objectiveId) {
  if (!canEditOKR(currentMember)) return;
  var kr = okr.krs.filter(function(k){ return k.id === id; })[0] ||
    { objective_id: objectiveId, title: '', metric: 'manual', target: '', updaters: [], sort: okr.krs.filter(function(k){ return k.objective_id === objectiveId; }).length + 1 };
  var metricOpts = Object.keys(OKR_METRICS).map(function(key) {
    return '<option value="' + key + '"' + (key === kr.metric ? ' selected' : '') + '>' + OKR_METRICS[key].name + '</option>';
  }).join('');
  var checks = MEMBERS.map(function(m) {
    return '<label><input type="checkbox" class="baseline-check okr-f-updater" value="' + m + '"' + ((kr.updaters || []).indexOf(m) >= 0 ? ' checked' : '') + '>' + m + '</label>';
  }).join('');
  openOKRModal(
    '<div class="okr-modal-title">' + (id ? '編輯 KR' : '新增 KR') + '</div>' +
    '<label class="okr-field">KR 名稱<input class="baseline-input" id="okr-f-krtitle" maxlength="80" value="' + escHtml(kr.title) + '" placeholder="例：WS 課綱與技術指示"></label>' +
    '<div class="okr-field-row">' +
      '<label class="okr-field">目標值（%）<input class="baseline-input" type="number" min="1" max="100" step="1" id="okr-f-target" value="' + kr.target + '"></label>' +
      '<label class="okr-field">排序<input class="baseline-input" type="number" min="0" step="1" id="okr-f-sort" value="' + kr.sort + '"></label>' +
    '</div>' +
    '<label class="okr-field">計算方式<select class="baseline-input baseline-input-select" id="okr-f-metric">' + metricOpts + '</select></label>' +
    '<div class="okr-field">可手動填報的人<div class="okr-checks">' + checks + '</div><span class="okr-hint">只在計算方式為「手動填報」時使用</span></div>' +
    '<div class="okr-modal-actions">' +
      (id ? '<button class="btn btn-ghost okr-delete" onclick="deleteKR(' + id + ')">刪除 KR</button>' : '') +
      '<button class="btn btn-ghost" onclick="closeOKRModal()">取消</button>' +
      '<button class="btn btn-yellow" onclick="saveKR(' + (id || 'null') + ',' + kr.objective_id + ')">儲存</button>' +
    '</div>');
}

function saveKR(id, objectiveId) {
  if (!canEditOKR(currentMember)) return;
  var row = {
    objective_id: objectiveId,
    title:    document.getElementById('okr-f-krtitle').value.trim(),
    target:   parseFloat(document.getElementById('okr-f-target').value),
    sort:     parseInt(document.getElementById('okr-f-sort').value) || 0,
    metric:   document.getElementById('okr-f-metric').value,
    updaters: Array.prototype.filter.call(document.querySelectorAll('.okr-f-updater'), function(el){ return el.checked; }).map(function(el){ return el.value; })
  };
  if (!row.title) { showToast('請填寫 KR 名稱'); return; }
  if (isNaN(row.target) || row.target <= 0 || row.target > 100) { showToast('目標值請填 1–100'); return; }
  var q = id ? db.from('okr_key_results').update(row).eq('id', id) : db.from('okr_key_results').insert(row);
  q.then(function(res) {
    if (res.error) { showToast('⚠ 儲存失敗'); return; }
    closeOKRModal(); showToast('KR 已儲存 ✓'); loadOKR();
  });
}

function deleteKR(id) {
  if (!canEditOKR(currentMember)) return;
  if (!confirm('刪除這個 KR 和它的填報紀錄？刪除後無法復原。')) return;
  db.from('okr_key_results').delete().eq('id', id).then(function(res) {
    if (res.error) { showToast('⚠ 刪除失敗'); return; }
    closeOKRModal(); showToast('KR 已刪除'); loadOKR();
  });
}

