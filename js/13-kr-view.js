/* ═══════════════════════════════════════════════════════════
   KR 視角（專案概況）
   以本季 OKR 中「自動：整體專案完成度」的 KR 為準（目標、期間都從 OKR 頁讀取）
═══════════════════════════════════════════════════════════ */
var WEEK_MS = 7 * 24 * 60 * 60 * 1000;
// Weeks from now until the end of `day` (a local midnight). The one count every page shows.
function weeksUntilDayEnd(day) { return Math.max(0, (day.getTime() + 86400000 - Date.now()) / WEEK_MS); }

// The running quarter's KR measured by 整體專案完成度, with its objective
function activeProjectKR() {
  if (!okr.loaded) return null;
  var q = defaultOKRQuarter();
  var objs = okr.objectives.filter(function(o){ return o.quarter === q; });
  for (var i = 0; i < objs.length; i++) {
    var krs = okr.krs.filter(function(k){ return k.objective_id === objs[i].id; });
    for (var j = 0; j < krs.length; j++) {
      if (krs[j].metric === 'project_completion') {
        var dueStr = krDueStr(krs[j]);
        var start = parseDay(objs[i].start_date), endEx = parseDay(dueStr);
        endEx.setDate(endEx.getDate() + 1);
        return { o: objs[i], kr: krs[j], label: 'KR' + (j + 1), target: parseFloat(krs[j].target) || 0, start: start, endEx: endEx, dueStr: dueStr };
      }
    }
  }
  return null;
}

// Module completion from a { sec: { taskId: score } } map — same rounding as modulePct
function modulePctFrom(mod, secScores) {
  var secs = getSections(mod);
  if (!secs.length) return 0;
  var sum = 0;
  secs.forEach(function(sec) {
    var active = getActiveTasks(sec, mod);
    if (!active.length) return;
    var s = secScores[sec] || {};
    sum += Math.round(active.reduce(function(a,t){ return a + (s[t.id] || 0); }, 0) / (active.length * 10) * 100);
  });
  return Math.round(sum / secs.length);
}
function avg1(arr) { return arr.length ? Math.round(arr.reduce(function(a,b){ return a+b; }, 0) / arr.length * 10) / 10 : 0; }

// 整體專案完成度 with one decimal (projectPct() rounds to an integer)
function projectPctExact() { return avg1(MODULES.map(modulePct)); }

var sortedLogCache = { src: null, list: [] };
function sortedLog(logData) {
  if (sortedLogCache.src !== logData) {
    sortedLogCache.src  = logData;
    sortedLogCache.list = (logData || []).map(function(e){ return { mod: e.mod, sec: e.sec, taskId: e.taskId, score: parseInt(e.score) || 0, t: new Date(e.ts) }; })
      .sort(function(a,b){ return a.t - b.t; });
  }
  return sortedLogCache.list;
}

// Replays the log and returns, for each time (ascending), every module's completion and the project average
function replayProject(logData, times) {
  var entries = sortedLog(logData);
  var state = {};
  MODULES.forEach(function(mod){ state[mod] = {}; });
  var idx = 0;
  return times.map(function(time) {
    while (idx < entries.length && entries[idx].t <= time) {
      var e = entries[idx++];
      if (!state[e.mod]) continue;
      if (!state[e.mod][e.sec]) state[e.mod][e.sec] = {};
      state[e.mod][e.sec][e.taskId] = e.score;
    }
    var mods = {};
    MODULES.forEach(function(mod){ mods[mod] = modulePctFrom(mod, state[mod]); });
    return { t: time, mods: mods, project: avg1(MODULES.map(function(m){ return mods[m]; })) };
  });
}

function mdLabel(d) { return (d.getMonth()+1) + '/' + d.getDate(); }
function signed(n) { return (n > 0 ? '+' : '') + fmtNum(n); }

// Pace / forecast numbers for the KR; null when there is no KR or no log yet
function computeKRStats(logData) {
  var k = activeProjectKR();
  if (!k || !logData) return null;
  var now  = new Date();
  var cur  = projectPctExact();
  var lastCut = getWeekCutoff(now);
  var times = [k.start];
  for (var w = 4; w >= 0; w--) times.push(new Date(lastCut.getTime() - w * WEEK_MS));
  var snaps = replayProject(logData, times);
  var startVal  = snaps[0].project;
  var rate      = Math.max(0, (snaps[5].project - snaps[1].project) / 4);
  var weeksLeft = Math.max(0, (k.endEx - now) / WEEK_MS);   // = weeksUntilDayEnd(due date)
  // Weeks inside the 4-week window that are far above the others inflate the rate
  var weeks = [2, 3, 4, 5].map(function(i){ return { end: snaps[i].t, delta: Math.max(0, snaps[i].project - snaps[i - 1].project) }; });
  var spikes = weeks.filter(function(wk) {
    var others = weeks.filter(function(o){ return o !== wk; });
    var otherAvg = others.reduce(function(a, o){ return a + o.delta; }, 0) / others.length;
    return wk.delta >= 1 && wk.delta > otherAvg * 1.5;
  });
  var calm = weeks.filter(function(wk){ return spikes.indexOf(wk) < 0; });
  var calmRate = spikes.length && calm.length ? calm.reduce(function(a, wk){ return a + wk.delta; }, 0) / calm.length : null;
  var elapsed   = Math.max(0, Math.min(1, (now - k.start) / (k.endEx - k.start)));
  var gap       = Math.max(0, k.target - cur);
  // Next milestone still ahead, with the weekly pace needed to reach it
  var next = krMilestones(k.kr).filter(function(m){ return dayEnd(m.date) > now; })[0] || null;
  var nextWeeks = next ? Math.max(0, (dayEnd(next.date) - now) / WEEK_MS) : 0;
  return {
    next: next, nextRequired: next && nextWeeks > 0 ? Math.max(0, next.value - cur) / nextWeeks : null,
    k: k, now: now, cur: cur, startVal: startVal, rate: rate, weeksLeft: weeksLeft, elapsed: elapsed, gap: gap,
    required:  weeksLeft > 0 ? gap / weeksLeft : null,
    projected: Math.min(100, cur + rate * weeksLeft),
    spikes: spikes, calmRate: calmRate,
    calmProjected: calmRate === null ? null : Math.min(100, cur + calmRate * weeksLeft),
    paceNow:   krPaceAt(k.kr, now),
    modulesEq: gap / (100 / MODULES.length)
  };
}
var krStats = null;
var krScheduled = null;   // { pct, noForecast, ontime } from the departure board, for the scenario row
function scenChip(label, val, target, note, key, belowNote) {
  var below = val !== null && val < target;
  var tight = val !== null && !below && val - target < 5;
  return '<span class="scen' + (below ? ' below' : '') + (tight ? ' tight' : '') + '"><span class="scen-label">' + label + '</span>' +
    '<span class="scen-val">' + (val === null ? '—' : flap(fmtNum(val) + '%', key)) + '</span>' +
    (val === null ? '' : '<span class="scen-note">' + (below ? (belowNote || '低於目標') : tight ? '<span class="nw">只高 ' + fmtNum(val - target) + '</span> <span class="nw">個百分點</span>' : note) + '</span>') + '</span>';
}
function renderScenarioRow() {
  var el = document.getElementById('kr-scen');
  var s = krStats;
  if (!el || !s) return;
  var t = s.k.target, hasSpike = s.spikes.length && s.calmRate !== null;
  var sch = krScheduled;
  var wasOpen = el.querySelector('details') && el.querySelector('details').open;
  // With no module scheduled this figure equals today's completion; say so rather than repeat the big number silently
  var schNote = !sch || !sch.noForecast ? '' : (Math.abs(sch.pct - s.cur) < 0.05 ? '＝目前完成度・' : '低於目標・') + sch.noForecast + ' 個模組未設預測';
  el.innerHTML = '<div class="scen-row">' +
      // Each label says what the figure is: where the project lands at the due date, under one assumption
      scenChip('截止時・照近 4 週速度', s.projected, t, '標題依據', 'sc-v') +
      (hasSpike ? scenChip('截止時・扣掉特別高的週', s.calmProjected, t, '仍達標', 'sc-c') : '') +
      scenChip('截止時・只算已排程模組', sch ? sch.pct : null, t, '可達標', 'sc-s', schNote) +
    '</div>' +
    '<details class="kr-why"' + (wasOpen ? ' open' : '') + '><summary>這幾個數字怎麼來的？</summary><div class="kr-why-body">' +
      '<p><b>照近 4 週速度</b>：用近 4 週全團隊的實際產出推估到 ' + formatDay(s.k.dueStr) + '，是本頁的結論。</p>' +
      (hasSpike ? '<p><b>扣掉特別高的週</b>：近 4 週中 ' + s.spikes.map(function(wk){ return mdLabel(wk.end) + ' 那週（' + signed(fmtNum(wk.delta)) + '%）'; }).join('、') +
        ' 增量特別大；不計' + (s.spikes.length > 1 ? '這幾週' : '這一週') + '，週速度約 ' + signed(fmtNum(s.calmRate)) + '%。</p>' : '') +
      (sch ? '<p><b>只算已排程模組</b>：只有設定了完工預測的模組會前進' + (sch.noForecast ? '，其餘 ' + sch.noForecast + ' 個模組只算目前進度' : '') + '。設定更多模組的預測，這個數字就會更接近實際。</p>' : '') +
    '</div></details>';
}

function renderKRPanel() {
  var tiles = document.getElementById('kr-tiles');
  if (!tiles) return;
  var title = document.getElementById('kr-panel-title');
  var legend = document.getElementById('kr-burnup-legend');
  var root  = getReactRoot('kr-burnup-chart');
  var k = activeProjectKR();
  var verdictEl = document.getElementById('kr-verdict');
  var bigEl = document.getElementById('kr-big');
  if (bigEl && (!okr.loaded || !lastLogData || !k)) bigEl.innerHTML = '';
  if (!okr.loaded || !lastLogData) {
    if (verdictEl) { verdictEl.className = ''; verdictEl.innerHTML = ''; }
    tiles.innerHTML = '<div class="chart-empty">載入中…</div>';
    return;
  }
  if (!k) {
    krStats = null;
    // No KR to judge against yet: say so where the verdict goes, show today's overall figure, and point to where it is set
    if (verdictEl) {
      verdictEl.className = 'kr-verdict unset';
      verdictEl.innerHTML =
        '<div class="kr-verdict-main"><span>尚未設定 KR</span></div>' +
        '<div class="kr-verdict-sub">本季還沒有以「自動：整體專案完成度」計算的 KR，所以無法判斷能否達標。' +
          (canEditOKR(currentMember) ? '' : '由 Daniel 在 OKR 頁設定。') + '</div>' +
        (canEditOKR(currentMember) ? '<button type="button" class="weekly-settings-btn kr-unset-go" onclick="switchPage(\'okr\')">到 OKR 頁設定</button>' : '');
    }
    if (bigEl) bigEl.innerHTML = '<div class="kr-big-val">' + flap(fmtNum(projectPctExact()) + '%', 'kr-big') + '</div><div class="kr-big-label">目前整體完成度</div>';
    if (title) title.textContent = 'KR 達成追蹤';
    tiles.innerHTML = '<div class="okr-empty">本季 OKR 尚未設定以「自動：整體專案完成度」計算的 KR（由 Daniel 在 OKR 頁設定）</div>';
    if (legend) legend.innerHTML = '';
    if (root) root.render(null);
    return;
  }
  var s = krStats = computeKRStats(lastLogData);
  if (title) title.textContent = s.k.label + ' ' + s.k.kr.title + '・' + quarterDeadlineText(s.k);
  var reach   = s.cur >= s.k.target;
  var onTrack = reach || s.projected >= s.k.target;
  var status  = reach ? ['done', '已達成'] : onTrack ? ['ok', '預計達標'] : ['behind', '預計未達標'];
  var paceOk  = s.cur >= s.paceNow;
  var dueFull = formatDay(s.k.dueStr);
  var paceGap = fmtNum(Math.abs(s.cur - s.paceNow));
  var big = document.getElementById('kr-big');
  if (big) big.innerHTML = '<div class="kr-big-val">' + flap(fmtNum(s.cur) + '%', 'kr-big') + '</div><div class="kr-big-label">目前完成度</div>';
  var verdict = document.getElementById('kr-verdict');
  if (verdict) {
    verdict.className = 'kr-verdict ' + status[0];
    var margin = fmtNum(Math.abs(s.projected - s.k.target));
    verdict.innerHTML =
      '<div class="kr-verdict-main"><span>' + status[1] + (reach ? '' : '・') + '</span>' +
        (reach ? '' : '<span>' + (onTrack ? '截止時比目標高 ' : '截止時比目標少 ') + margin + ' 個百分點</span>') + '</div>' +
      '<div class="kr-verdict-sub">' + (reach
        ? '目前 ' + fmtNum(s.cur) + '%，已達到 ' + s.k.label + ' 目標 ' + fmtNum(s.k.target) + '%。'
        : '照近 4 週速度（每週 ' + signed(s.rate) + '%）推估到 ' + dueFull + '，目標 ' + fmtNum(s.k.target) + '%。') +
      '</div>' +
      (reach ? '' : '<div id="kr-scen"></div>');
    renderScenarioRow();
  }
  var slow = s.required !== null && s.rate < s.required;
  tiles.innerHTML =
    '<div class="kr-pace">' +
      '<span><small>目標 ' + dueFull + '</small><b>' + flap(fmtNum(s.k.target) + '%', 'kr-target') + '</b><em>' + (s.gap > 0 ? '目前還差 ' + fmtNum(s.gap) + ' 個百分點・約 ' + fmtNum(s.modulesEq) + ' 個模組' : '已達成') + '</em></span>' +
      '<span><small>需要的週速度</small><b>' + (s.required === null ? '—' : flap(signed(s.required) + '%', 'kr-req')) + '</b><em>' + (s.required === null ? '本季已結束' : '剩 ' + fmtNum(s.weeksLeft) + ' 週') + '</em></span>' +
      '<span class="' + (slow ? 'warn' : '') + '"><small>近 4 週實際速度</small><b>' + flap(signed(s.rate) + '%', 'kr-rate') + '</b><em>' + (slow ? '低於所需速度' : '每週平均') + (s.spikes.length ? '・含 ' + s.spikes.length + ' 週特別高' : '') + '</em></span>' +
    '</div>';
  var noteEl = document.getElementById('kr-note');
  if (noteEl) noteEl.innerHTML =
    '<div class="kr-note">' +
      '應達線：今天應達 ' + fmtNum(s.paceNow) + '%（季初 ' + fmtNum(s.startVal) + '%' + (krMilestones(s.k.kr).length ? '，沿里程碑' : '') + '直線推進到 ' + dueFull + ' 的 ' + fmtNum(s.k.target) + '%）。' +
      (s.next ? '<br>下一個里程碑 ' + formatDay(s.next.date) + ' 應達 ' + fmtNum(s.next.value) + '%' + (s.next.note ? '（' + escHtml(s.next.note) + '）' : '') + '，' +
        (s.cur >= s.next.value ? '<span class="kr-good">已提前達成</span>。' : '每週需 ' + signed(s.nextRequired) + '%。') : '') +
    '</div>';
  renderKRBurnup(s);
  if (legend) legend.innerHTML =
    '<span><i class="kr-key actual"></i>實際（每週三 18:30）</span>' +
    '<span><i class="kr-key pace"></i>應達線</span>' +
    '<span><i class="kr-key forecast"></i>速度預測（近 4 週）</span>' +
    (s.calmRate !== null ? '<span><i class="kr-key calm"></i>保守估計（扣掉特別高的週）</span>' : '') +
    '<span><i class="kr-key target"></i>目標 ' + fmtNum(s.k.target) + '%</span>' +
    (krMilestones(s.k.kr).length ? '<span><i class="kr-key ms"></i>里程碑</span>' : '');
}
function quarterDeadlineText(k) { return k.o.quarter + '・' + formatDay(k.dueStr) + ' 前達到 ' + fmtNum(k.target) + '%'; }
// Split-flap characters: each character in its own cell. When the value under the same key changes,
// the cells roll from the old characters to the new ones (digits count up through the drum, like a
// station board), once the number is actually on screen: a change made while 專案概況 was hidden
// still flips when you come back. Reduced motion shows the new value straight away.
// A re-render while a figure is mid-turn (data arriving right after you come back) would swap in a
// finished copy; flapKeep puts the turning cells back in its place so the roll plays to the end.
var flapLast = {}, flapFrom = {}, flapIO = null, flapLive = {}, flapMO = null;
function flap(str, key) {
  str = String(str);
  if (key) {
    var prev = flapLast[key];
    if (prev !== undefined && prev !== str && flapFrom[key] === undefined) flapFrom[key] = prev;
    if (flapFrom[key] === str) delete flapFrom[key];
    flapLast[key] = str;
  }
  var from = key && flapFrom[key] !== undefined ? Array.from(flapFrom[key]) : null;
  if (from) flapSoon();
  return '<span class="flap"' + (key ? ' data-fk="' + escHtml(key) + '"' : '') + (from ? ' data-flap="' + escHtml(key) + '"' : '') + '><span class="sr-only">' + escHtml(str) + '</span>' + Array.from(str).map(function(ch, i) {
    if (ch === ' ') return '<i class="sp" aria-hidden="true"></i>';
    var was = from ? (from[i] === undefined || from[i] === ' ' ? '' : from[i]) : ch;
    return was !== ch ? '<i aria-hidden="true" data-to="' + escHtml(ch) + '">' + escHtml(was) + '</i>' : '<i aria-hidden="true">' + escHtml(ch) + '</i>';
  }).join('') + '</span>';
}
function flapReduced() { return window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches; }
function flapSettle(el) { el.querySelectorAll('i[data-to]').forEach(function(c){ c.textContent = c.dataset.to; c.removeAttribute('data-to'); }); el.removeAttribute('data-flap'); }
var flapTimer = null;
function flapSoon() {
  if (flapTimer) return;
  flapTimer = requestAnimationFrame(function() {
    flapTimer = null;
    if (!flapIO && 'IntersectionObserver' in window) flapIO = new IntersectionObserver(function(entries) {
      entries.forEach(function(e) {
        if (!e.isIntersecting) return;
        flapIO.unobserve(e.target);
        flapRun(e.target);
      });
    }, { threshold: 0.6 });
    document.querySelectorAll('.flap[data-flap]').forEach(function(el) {
      if (!flapIO || flapReduced()) { delete flapFrom[el.dataset.flap]; flapSettle(el); return; }
      flapIO.observe(el);
    });
  });
}
// Timing comes from the --flap-* tokens in :root
function flapTiming() {
  var cs = getComputedStyle(document.documentElement);
  function ms(name, dflt) { var v = parseFloat(cs.getPropertyValue(name)); return isNaN(v) ? dflt : v; }
  return { min: ms('--flap-turn-min', 160), max: ms('--flap-turn-max', 300), roll: ms('--flap-roll', 2200), stagger: ms('--flap-stagger', 160) };
}
function flapRun(el) {
  var key = el.dataset.flap;
  if (!el.isConnected || key === undefined) return;
  delete flapFrom[key];
  el.removeAttribute('data-flap');
  var cells = Array.from(el.querySelectorAll('i[data-to]'));
  var t = flapTiming();
  var live = flapLive[key] = { el: el, str: el.querySelector('.sr-only').textContent, left: cells.length };
  function cellDone() { if (--live.left <= 0 && flapLive[key] === live) delete flapLive[key]; flapKeepIdle(); }
  flapKeepWatch();
  cells.forEach(function(c, n) {
    var to = c.dataset.to, at = c.textContent;
    c.removeAttribute('data-to');
    // Digits turn forward through the drum (8 → 9 → 0 → 1); anything else flips straight to its new face
    var seq = [];
    if (/\d/.test(at) && /\d/.test(to)) { for (var d = (Number(at) + 1) % 10; ; d = (d + 1) % 10) { seq.push(String(d)); if (String(d) === to) break; } }
    else seq.push(to);
    var step = Math.max(t.min, Math.min(t.max, t.roll / seq.length));
    setTimeout(function next() {
      if (!c.isConnected) { cellDone(); return; }
      var b = seq.shift();
      flapTurn(c, c.textContent, b, step).then(function(){ if (seq.length) next(); else cellDone(); });
    }, n * t.stagger);
  });
}
// Re-renders replace markup synchronously; the MutationObserver runs before any flap timer, so the
// turning element is back in the page before its next step checks isConnected
function flapKeep() {
  Object.keys(flapLive).forEach(function(key) {
    var live = flapLive[key];
    if (live.el.isConnected) return;
    var fresh = document.querySelector('.flap[data-fk="' + CSS.escape(key) + '"]:not([data-flap])');
    if (fresh && fresh.querySelector('.sr-only').textContent === live.str) fresh.replaceWith(live.el);
    else delete flapLive[key];
  });
  flapKeepIdle();
}
function flapKeepWatch() {
  if (flapMO || !('MutationObserver' in window)) return;
  flapMO = new MutationObserver(flapKeep);
  flapMO.observe(document.body, { childList: true, subtree: true });
}
function flapKeepIdle() { if (flapMO && !Object.keys(flapLive).length) { flapMO.disconnect(); flapMO = null; } }
// One turn: the top half of the old face falls, revealing the new top; then the new bottom half lands.
// Theme tiles are see-through, so the leaves get a solid fill (tile over the surface behind it) or the
// faces underneath would show through mid-turn.
function flapSurface(el) {
  var layers = [];
  for (var n = el.parentElement; n; n = n.parentElement) {
    var m = getComputedStyle(n).backgroundColor.match(/[\d.]+/g);
    if (!m) continue;
    var a = m.length > 3 ? +m[3] : 1;
    if (a > 0) layers.push([+m[0], +m[1], +m[2], a]);
    if (a >= 0.99) break;
  }
  var rgb = layers.length && layers[layers.length - 1][3] >= 0.99 ? [] : [255, 255, 255];
  for (var i = layers.length - 1; i >= 0; i--) {
    var L = layers[i];
    rgb = rgb.length ? rgb.map(function(v, k){ return L[k] * L[3] + v * (1 - L[3]); }) : L.slice(0, 3);
  }
  return 'rgb(' + rgb.map(Math.round).join(',') + ')';
}
function flapTurn(c, a, b, dur) {
  var cs = getComputedStyle(c), fill = flapSurface(c);
  function leaf(ch, cls) {
    var x = document.createElement('span'); x.className = 'flap-leaf ' + cls; x.textContent = ch;
    x.style.backgroundImage = cs.backgroundImage; x.style.backgroundColor = fill; x.style.color = cs.color;
    c.appendChild(x); return x;
  }
  c.firstChild && c.firstChild.nodeType === 3 ? (c.firstChild.nodeValue = b) : c.insertBefore(document.createTextNode(b), c.firstChild);
  var oldBot = leaf(a, 'bot'), newTop = leaf(b, 'top next'), top = leaf(a, 'top'), newBot = leaf(b, 'bot next');
  newBot.style.transform = 'perspective(260px) rotateX(90deg)';
  function done() { [oldBot, newTop, top, newBot].forEach(function(x){ x.remove(); }); }
  if (!top.animate) { done(); return Promise.resolve(); }
  return top.animate([{ transform: 'perspective(260px) rotateX(0)', filter: 'brightness(1)' }, { transform: 'perspective(260px) rotateX(-90deg)', filter: 'brightness(0.6)' }],
    { duration: dur / 2, easing: 'ease-in', fill: 'forwards' }).finished
    .then(function() {
      top.remove();
      return newBot.animate([{ transform: 'perspective(260px) rotateX(90deg)', filter: 'brightness(1.25)' }, { transform: 'perspective(260px) rotateX(0)', filter: 'brightness(1)' }],
        { duration: dur / 2, easing: 'ease-out', fill: 'forwards' }).finished;
    })
    .then(done, done);
}

function renderKRBurnup(s) {
  var root = getReactRoot('kr-burnup-chart');
  if (!root) return;
  var k = s.k, now = s.now;
  var endLast = new Date(k.endEx.getTime() - 1);
  // Checkpoints: quarter start, every Wednesday cutoff, today, quarter end
  var pts = [{ t: k.start, label: mdLabel(k.start) }];
  var c = getWeekCutoff(k.start);
  if (c <= k.start) c = new Date(c.getTime() + WEEK_MS);
  for (; c < endLast; c = new Date(c.getTime() + WEEK_MS)) pts.push({ t: c, label: mdLabel(c) });
  pts.push({ t: endLast, label: mdLabel(endLast) });
  var weekTicks = pts.map(function(p){ return p.t.getTime(); });   // quarter start, Wednesday cutoffs, quarter end
  if (now > k.start && now < endLast) pts.push({ t: now, label: '今天', isNow: true });
  krMilestones(k.kr).forEach(function(m) {
    var same = pts.filter(function(p){ return !p.isNow && calKey(p.t) === m.date.replace(/-/g,''); })[0];
    if (same) same.ms = m.value;
    else pts.push({ t: dayEnd(m.date), label: mdLabel(parseDay(m.date)), ms: m.value });
  });
  pts.sort(function(a,b){ return a.t - b.t; });
  var past = pts.filter(function(p){ return p.t <= now && !p.isNow; });
  var replay = replayProject(lastLogData, past.map(function(p){ return p.t; }));
  past.forEach(function(p, i){ p.actual = replay[i].project; });
  var data = pts.map(function(p) {
    var row = { t: p.t.getTime(), label: p.label, pace: Math.round(krPaceAt(k.kr, p.t) * 10) / 10 };
    if (p.ms !== undefined) row.ms = p.ms;
    if (p.isNow) { row.actual = s.cur; row.forecast = s.cur; }
    else if (p.t <= now) row.actual = p.actual;
    else row.forecast = Math.round(Math.min(100, s.cur + s.rate * (p.t - now) / WEEK_MS) * 10) / 10;
    if (s.calmRate !== null && (p.isNow || p.t > now)) row.calm = p.isNow ? s.cur : Math.round(Math.min(100, s.cur + s.calmRate * (p.t - now) / WEEK_MS) * 10) / 10;
    if (now >= endLast && p.t === endLast) row.actual = s.cur;
    return row;
  });
  var names = { actual: '實際', pace: '應達', forecast: '速度預測', calm: '保守估計', ms: '里程碑' };
  var lastIdx = data.length - 1;
  function endLabel(color) {
    return function(props) {
      if (props.index !== lastIdx || props.value === undefined || props.value === null) return null;
      return h('text', { x: props.x - 6, y: props.y - 8, textAnchor: 'end', fill: color, fontSize: 13, fontWeight: 700 }, props.value + '%');
    };
  }
  // A time axis, so 今天 and milestones sit at their real distance from the Wednesday cutoffs
  function fullDate(v) { var d = new Date(v); return d.getFullYear() + '/' + (d.getMonth() + 1) + '/' + d.getDate(); }
  root.render(
    h(Recharts.ResponsiveContainer, { width: '100%', height: 280 },
      h(Recharts.LineChart, { data: data, margin: { top: 20, right: 24, left: 0, bottom: 0 } },
        h(Recharts.CartesianGrid, { strokeDasharray: '4 4', stroke: 'rgba(var(--fg-rgb),0.06)', vertical: false }),
        h(Recharts.XAxis, { dataKey: 't', type: 'number', scale: 'time', domain: [k.start.getTime(), endLast.getTime()], ticks: weekTicks, tickFormatter: function(v){ return mdLabel(new Date(v)); }, tick: CHART_AXIS_TICK, axisLine: { stroke: 'rgba(var(--fg-rgb),0.08)' }, tickLine: false, interval: 'preserveStartEnd', minTickGap: 12 }),
        h(Recharts.YAxis, { tick: CHART_AXIS_TICK, axisLine: false, tickLine: false, unit: '%', domain: [0, 100], ticks: [0, 20, 40, 60, 80, 100] }),
        h(Recharts.Tooltip, { contentStyle: CHART_TOOLTIP_STYLE, labelFormatter: fullDate, formatter: function(v, n){ return [v + '%', names[n] || n]; } }),
        h(Recharts.ReferenceLine, { y: k.target, stroke: 'rgba(var(--fg-rgb),0.55)', strokeWidth: 1, label: { value: '目標 ' + fmtNum(k.target) + '%', position: 'insideTopLeft', fill: 'rgba(var(--fg-rgb),0.75)', fontSize: 13 } }),
        now < endLast ? h(Recharts.ReferenceLine, { x: now.getTime(), stroke: 'rgba(var(--fg-rgb),0.35)', strokeDasharray: '2 3', label: { value: '今天', position: 'top', fill: 'rgba(var(--fg-rgb),0.8)', fontSize: 13 } }) : null,
        h(Recharts.Line, { dataKey: 'pace', stroke: 'rgba(var(--fg-rgb),0.45)', strokeWidth: 2, strokeDasharray: '6 4', dot: false, isAnimationActive: false }),
        s.calmRate !== null ? h(Recharts.Line, { dataKey: 'calm', stroke: 'var(--grey-dark)', strokeWidth: 2, strokeDasharray: '2 4', dot: false, connectNulls: true, isAnimationActive: false }, h(Recharts.LabelList, { dataKey: 'calm', content: endLabel('var(--grey-dark)') })) : null,
        h(Recharts.Line, { dataKey: 'forecast', stroke: 'var(--chart-accent)', strokeOpacity: 0.8, strokeWidth: 2, strokeDasharray: '2 4', dot: false, connectNulls: true, isAnimationActive: false }, h(Recharts.LabelList, { dataKey: 'forecast', content: endLabel('var(--chart-accent)') })),
        h(Recharts.Line, { dataKey: 'actual', stroke: 'var(--chart-accent)', strokeWidth: 2.5, dot: { r: 4, fill: 'var(--chart-accent)', stroke: 'var(--raised)', strokeWidth: 2 }, activeDot: { r: 5 }, connectNulls: true, isAnimationActive: false }),
        h(Recharts.Line, { dataKey: 'ms', stroke: 'none', dot: { r: 6, fill: 'var(--raised)', stroke: 'var(--text)', strokeWidth: 2 }, activeDot: { r: 7 }, isAnimationActive: false, legendType: 'none' })
      )
    )
  );
}

/* ── 關卡瓶頸：製作中模組各任務的小節狀態 ── */
// The first 小節 still waiting on one task: in progress first, then the first that can start
function firstPendingSection(taskId) {
  var ready = null;
  var mods = bottleneckModules();
  for (var i = 0; i < mods.length; i++) {
    var secs = getSections(mods[i]);
    for (var j = 0; j < secs.length; j++) {
      if (!getActiveTasks(secs[j], mods[i]).some(function(t){ return t.id === taskId; })) continue;
      var sc = getScore(taskId, mods[i], secs[j]);
      if (sc >= 10) continue;
      if (sc > 0) return { mod: mods[i], sec: secs[j] };
      if (!ready && isPrereqMet(taskId, mods[i], secs[j])) ready = { mod: mods[i], sec: secs[j] };
    }
  }
  return ready;
}
// From 專案概況 to the place the work is: 進度填報 on that module (and 小節, when known)
function openInTracker(mod, sec) {
  switchPage('tracker');
  if (sec) goToTaskAndShow(mod, sec);
  else if (mod !== currentModule) switchRModule(mod);
}
window.openInTracker = openInTracker;

function bottleneckModules() {
  var today = calKey(new Date());
  return MODULES.filter(function(mod) {
    var pct = modulePct(mod);
    if (pct >= 100) return false;
    var start = baseline.moduleStart[mod];
    return pct > 0 || (start && start.replace(/-/g,'') <= today);
  });
}
// 專案概況 banner: time-of-day greeting plus the signed-in member's own pending sections
function memberPending(member) {
  var total = 0, byTask = {};
  bottleneckModules().forEach(function(mod) {
    getSections(mod).forEach(function(sec) {
      getActiveTasks(sec, mod).forEach(function(t) {
        if (t.owners.indexOf(member) < 0) return;
        var sc = getScore(t.id, mod, sec);
        if (sc >= 10 || (sc === 0 && !isPrereqMet(t.id, mod, sec))) return;
        total++;
        byTask[t.name] = (byTask[t.name] || 0) + 1;
      });
    });
  });
  var top = Object.keys(byTask).sort(function(a, b){ return byTask[b] - byTask[a]; })[0] || null;
  return { total: total, top: top, topCount: top ? byTask[top] : 0 };
}
// Warnings the green headline must not hide: modules past their forecast, and the objective's other KRs
var krOverdue = [];   // module codes past their forecast completion, set by renderForecastCards
function renderOtherKRs() {
  var el = document.getElementById('kr-others');
  if (!el) return;
  var a = activeProjectKR();
  var others = a ? okr.krs.filter(function(k){ return k.objective_id === a.o.id; }) : [];
  var rows = others.map(function(k, i) {
    if (k.id === a.kr.id) return '';
    var st = krStatus(k);
    return '<span class="kr-other"><span class="kr-other-num">KR' + (i + 1) + '</span>' + escHtml(k.title) +
      ' <b class="kr-other-cur">' + fmtNum(krCurrent(k)) + '%</b><span class="kr-other-st ' + st[0] + '">' + st[1] + '</span>' +
      '<button type="button" class="kr-stuck-link" onclick="switchPage(\'okr\')">看 OKR</button></span>';
  }).join('');
  var late = krOverdue.length
    ? '<span class="kr-other kr-late"><b class="kr-late-n">' + krOverdue.length + '</b> 個模組已逾預計完工（' + krOverdue.join('、') + '）' +
      '<button type="button" class="kr-stuck-link" onclick="goToBoard()">看看板</button></span>'
    : '';
  el.innerHTML = late + rows;
}
function goToBoard() {
  var b = document.getElementById('forecast-cards');
  if (!b) return;
  b.scrollIntoView({ behavior: 'smooth', block: 'center' });
  b.focus({ preventScroll: true });
}

// The 專案概況 header no longer repeats the personal pending line (進度填報 shows 我的待處理);
// this still refreshes the warnings in 卡關
function renderWeeklyGreeting() { renderOtherKRs(); }

var krTopOwner = null;   // who carries the most pending sections, set by renderBottleneck
function renderBottleneck() {
  var el = document.getElementById('bottleneck');
  if (!el) return;
  if (!boardDataReady()) { el.innerHTML = ''; renderWeeklyGreeting(); return; }
  var mods = bottleneckModules();
  if (!mods.length) { el.innerHTML = '<div class="okr-empty">目前沒有製作中的模組</div>'; return; }
  var html = '';
  var pending = [];   // every task with sections waiting on someone, across workflows
  Object.keys(WORKFLOWS).forEach(function(key) {
    var wfMods = mods.filter(function(m){ return getWorkflowKey(m) === key; });
    if (!wfMods.length) return;
    var wf = WORKFLOWS[key];
    var byOwner = {};
    var rows = wf.tasks.map(function(t) {
      var c = { done: 0, doing: 0, ready: 0, waiting: 0, total: 0 };
      var perMod = {};
      wfMods.forEach(function(mod) {
        getSections(mod).forEach(function(sec) {
          if (getActiveTasks(sec, mod).indexOf(t) < 0) return;
          var sc = getScore(t.id, mod, sec);
          c.total++;
          if (sc >= 10) c.done++;
          else if (sc > 0) { c.doing++; perMod[mod] = (perMod[mod] || 0) + 1; }
          else if (isPrereqMet(t.id, mod, sec)) { c.ready++; perMod[mod] = (perMod[mod] || 0) + 1; }
          else c.waiting++;
        });
      });
      if (c.ready + c.doing > 0) {
        var gate = wf.gates.filter(function(g){ return g.num === t.gate; })[0];
        pending.push({ t: t, c: c, wf: wf, gate: gate, perMod: perMod });
      }
      t.owners.forEach(function(o) {
        byOwner[o] = byOwner[o] || { ready: 0, doing: 0 };
        byOwner[o].ready += c.ready; byOwner[o].doing += c.doing;
      });
      return { t: t, c: c };
    });
    var owners = TASK_OWNERS.filter(function(o){ return byOwner[o]; });
    var top = owners.slice().sort(function(a,b){ return (byOwner[b].ready + byOwner[b].doing) - (byOwner[a].ready + byOwner[a].doing); })[0];
    html += '<div class="bn-wf">' +
      '<div class="bn-wf-head"><span class="bn-wf-name">' + wf.name + '</span><span class="bn-wf-mods">' + wfMods.join('、') + '</span></div>' +
      '<div class="bn-owners">' + owners.map(function(o) {
        var b = byOwner[o], load = b.ready + b.doing;
        return '<div class="bn-owner' + (o === top && load > 0 ? ' top' : '') + '"><span class="owner-chip ' + CHIP_CLASS[o] + '">' + o + '</span>' +
          '<span>待處理 <b>' + load + '</b></span><span class="bn-owner-sub">可開始 ' + b.ready + '・進行中 ' + b.doing + '</span>' +
          (o === top && load > 0 ? '<span class="bn-top-tag">最多</span>' : '') + '</div>';
      }).join('') + '</div>' +
      '<div class="bn-gates gates-' + wf.gates.length + '">' + wf.gates.map(function(g) {
        var gRows = rows.filter(function(r){ return r.t.gate === g.num; });
        return '<div class="bn-gate" style="border-color:color-mix(in srgb,' + GATE_COLORS[g.num] + ' 45%,transparent)">' +
          '<div class="bn-gate-name" style="color:' + GATE_TEXT[g.num] + '">Gate ' + g.num + '・' + g.name + '</div>' +
          gRows.map(function(r) {
            var c = r.c, tot = c.total || 1;
            function seg(cls, n){ return n ? '<i class="bn-seg ' + cls + '" style="flex-grow:' + n + '"></i>' : ''; }
            return '<div class="bn-task">' +
              '<div class="bn-task-head"><span class="bn-task-name" title="' + escHtml(r.t.name) + '">' + escHtml(r.t.name) + '</span>' +
                r.t.owners.map(function(o){ return '<span class="owner-chip ' + CHIP_CLASS[o] + '">' + o + '</span>'; }).join('') + '</div>' +
              '<div class="bn-bar">' + seg('done', c.done) + seg('doing', c.doing) + seg('ready', c.ready) + seg('waiting', c.waiting) + (c.total ? '' : '<i class="bn-seg waiting" style="flex-grow:1"></i>') + '</div>' +
              '<div class="bn-task-nums"><span><b>' + c.ready + '</b> 可開始</span><span>' + c.doing + ' 進行中</span><span>' + c.waiting + ' 等待前置</span><span>' + c.done + '/' + c.total + ' 完成</span></div>' +
            '</div>';
          }).join('') +
        '</div>';
      }).join('') + '</div>' +
    '</div>';
  });
  // The gate holding the most pending sections (ready + in progress), and who it waits on, for the verdict card
  var gateLoad = {};
  pending.forEach(function(p) {
    var key = p.wf.name + '|' + p.t.gate;
    var g = gateLoad[key] = gateLoad[key] || { wf: p.wf, num: p.t.gate, name: p.gate ? p.gate.name : '', ready: 0, doing: 0, owners: {} };
    g.ready += p.c.ready; g.doing += p.c.doing;
    p.t.owners.forEach(function(o){ g.owners[o] = (g.owners[o] || 0) + p.c.ready + p.c.doing; });
  });
  var stuckEl = document.getElementById('kr-stuck');
  var topGate = Object.keys(gateLoad).map(function(k){ return gateLoad[k]; }).sort(function(a, b){ return (b.ready + b.doing) - (a.ready + a.doing); })[0];
  var topOwner = topGate ? Object.keys(topGate.owners).sort(function(a, b){ return topGate.owners[b] - topGate.owners[a]; })[0] : null;
  krTopOwner = topOwner || null;
  if (stuckEl) {
    var isMe = topOwner && topOwner === currentMember;
    stuckEl.innerHTML = topGate
      ? '卡最多的關卡：<b class="kr-stuck-gate">Gate ' + topGate.num + '・' + escHtml(topGate.name) + '</b><span class="kr-stuck-wf">（' + topGate.wf.name + '）</span> ' +
        '<b class="kr-stuck-n">' + (topGate.ready + topGate.doing) + '</b> 個小節待處理（可開始 ' + topGate.ready + '・進行中 ' + topGate.doing + '），<span class="nw">主要等 ' +
        '<span class="owner-chip ' + CHIP_CLASS[topOwner] + '">' + (isMe ? '你（' + topOwner + '）' : topOwner) + '</span>' +
        '</span>'
      : '';
  }
  renderWeeklyGreeting();
  renderWeekChanges();
  // Most pending sections first; ties go to the task with more not yet started
  pending.sort(function(a, b){ return (b.c.ready + b.c.doing) - (a.c.ready + a.c.doing) || b.c.ready - a.c.ready; });
  var top = pending.slice(0, 3);
  var topHtml = top.length
    ? '<ol class="bn-top">' + top.map(function(p) {
        var load = p.c.ready + p.c.doing;
        var where = Object.keys(p.perMod).map(function(m){ return m + ' ' + p.perMod[m]; }).join('、');
        var tipId = 'bn-tip-' + p.t.id;
        var go = firstPendingSection(p.t.id);
        // The whole pass is one target: the button's ::after covers it, so the list stays a list
        return '<li class="bn-top-item">' +
          '<div class="bn-top-num"><b>' + load + '</b><span>小節待處理</span></div>' +
          '<div class="bn-top-main">' +
            '<div class="bn-top-task">' + escHtml(p.t.name) + '</div>' +
            '<div class="bn-top-owners">' + p.t.owners.map(function(o){ return '<span class="owner-chip ' + CHIP_CLASS[o] + '">' + o + '</span>'; }).join('') + '</div>' +
            (go ? '<button type="button" class="bn-top-go" aria-describedby="' + tipId + '" onclick="openInTracker(\'' + go.mod + '\',\'' + go.sec + '\')">從 ' + go.mod + '・' + go.sec + ' 開始 <span aria-hidden="true">→</span></button>' : '') +
          '</div>' +
          '<div class="bn-tip" role="tooltip" id="' + tipId + '">' +
            '<b>' + escHtml(p.t.name) + '</b>' +
            '<span>' + p.wf.name + '・Gate ' + p.t.gate + (p.gate ? '・' + escHtml(p.gate.name) : '') + '</span>' +
            '<span>可開始 ' + p.c.ready + '・進行中 ' + p.c.doing + '</span>' +
            '<span class="bn-tip-mods">' + where + '</span>' +
          '</div>' +
        '</li>';
      }).join('') + '</ol>'
    : '<div class="okr-empty">目前沒有等著被處理的小節</div>';
  var wasOpen = el.querySelector('.bn-all') && el.querySelector('.bn-all').open;
  el.innerHTML = topHtml +
    '<details class="bn-all"' + (wasOpen ? ' open' : '') + '><summary>查看全部 Gate 明細與各人待處理數</summary>' +
      html +
      '<div class="kr-legend"><span><i class="bn-key done"></i>已完成</span><span><i class="bn-key doing"></i>進行中</span><span><i class="bn-key ready"></i>可開始</span><span><i class="bn-key waiting"></i>等待前置</span></div>' +
    '</details>';
}

// Re-render everything on 專案概況 / 整體專案進度 that depends on the KR
function renderKRViews() {
  var wk = document.getElementById('page-weekly');
  if (wk && wk.classList.contains('active')) {
    renderKRPanel(); renderForecastCards(); renderOtherKRs();
    if (trendModule === '__project__' && lastLogData) renderWeeklyChart(lastLogData);
    if (trendTab === 'all') renderAllModulesChart();
  }
  var ov = document.getElementById('page-overview');
  if (ov && ov.classList.contains('active')) renderOverview();
}

// 模組對 KR 的貢獻：each module's remaining share of 整體專案完成度 and whether
// its forecast completion falls before the KR deadline
function renderForecastCards() {
  var container = document.getElementById('forecast-cards');
  if (!container) return;
  var summary = document.getElementById('contrib-summary');
  // Until every module's scores and the settings are in, a row would show 0% / 未命名 as if it were true
  if (!boardDataReady()) {
    if (summary) summary.innerHTML = '';
    container.innerHTML = '<div class="board-loading" role="status">' +
      [0, 1, 2, 3].map(function(){ return '<i class="board-skel"></i>'; }).join('') +
      '<span class="sr-only">看板資料載入中</span></div>';
    return;
  }
  var k = activeProjectKR();
  var N = MODULES.length;
  var share = 100 / N;
  var today = new Date(); today.setHours(0, 0, 0, 0);
  var rows = modulesByForecast().map(function(mod) {
    var f = computeModuleForecast(mod);
    var state = f.currentPct >= 100 ? 'done' : !f.completionDate ? 'unknown' : (k && f.completionDate >= k.endEx) ? 'late' : f.completionDate < today ? 'overdue' : 'ontime';
    return { mod: mod, f: f, state: state, remain: (100 - f.currentPct) / N };
  });
  // Not started and no forecast yet: folded into one line instead of a row each
  var idle = rows.filter(function(r){ return r.state === 'unknown' && r.f.currentPct === 0; });
  var open = rows.filter(function(r){ return r.state !== 'done' && idle.indexOf(r) < 0; });
  var done = rows.filter(function(r){ return r.state === 'done'; });

  if (summary) {
    if (k) {
      // Past-due modules have already missed their own forecast, so only their current progress counts
      var reachable = rows.reduce(function(s, r){ return s + (r.state === 'done' || r.state === 'ontime' ? 100 : r.f.currentPct); }, 0) / N;
      var ontime  = rows.filter(function(r){ return r.state === 'ontime'; });
      var overdue = rows.filter(function(r){ return r.state === 'overdue'; });
      krOverdue = overdue.map(function(r){ return r.mod; });
      renderOtherKRs();
      var short  = k.target - reachable;
      var noForecast = rows.filter(function(r){ return r.state === 'unknown'; });
      krScheduled = { pct: reachable, noForecast: noForecast.length, ontime: ontime.length };
      renderScenarioRow();
      summary.innerHTML = overdue.length
        ? '<div class="kr-note contrib-note board-advice">' + overdue.map(function(r){ return r.mod; }).join('、') + ' 已超過預計完工日仍未完成（看板上只算目前進度）。' +
            '<button type="button" class="board-advice-btn" onclick="openBaseline()">更新完工預測設定</button></div>'
        : '';
    } else {
      summary.innerHTML = '';
    }
  }

  container.innerHTML = renderDepartureBoard(open, idle, done, share, k);
}

/* ── 出發看板：模組依預計完工排序；Gate 或狀態變動的列持續亮起，直到在這台瀏覽器點過 ── */
var BOARD_SEEN_KEY = 'bb6-board-seen';
var BOARD_STATUS = { ontime: ['ok', 'KR 期限前完成'], overdue: ['late', '已逾預計完工'], late: ['late', '超過 KR 期限'], unknown: ['none', '未設定預測'], idle: ['none', '尚未開始'] };
function boardSeen() { try { return JSON.parse(localStorage.getItem(BOARD_SEEN_KEY) || 'null'); } catch (e) { return null; } }
function boardSeenSave(map) { try { localStorage.setItem(BOARD_SEEN_KEY, JSON.stringify(map)); } catch (e) {} }
// Index of the gate the module is working in (first gate under 100%), or the gate count when all are done
function moduleCurrentGate(mod) {
  var gates = getGates(mod);
  for (var i = 0; i < gates.length; i++) if (moduleGatePct(mod, gates[i].num) < 100) return i;
  return gates.length;
}
// Owner with the most sections ready or in progress inside one module
function moduleTopOwner(mod) {
  var load = {};
  getSections(mod).forEach(function(sec) {
    getActiveTasks(sec, mod).forEach(function(t) {
      var sc = getScore(t.id, mod, sec);
      if (sc >= 10 || (sc === 0 && !isPrereqMet(t.id, mod, sec))) return;
      t.owners.forEach(function(o){ load[o] = (load[o] || 0) + 1; });
    });
  });
  var top = Object.keys(load).sort(function(a, b){ return load[b] - load[a]; })[0];
  return top ? { who: top, n: load[top] } : null;
}
// 'idle' is only how a not-started row is shown; it is stored under its underlying state
function boardSig(r) { return moduleCurrentGate(r.mod) + '|' + (r.state === 'idle' ? 'unknown' : r.state); }
function goToBottleneck() {
  var card = document.getElementById('bottleneck-card');
  if (!card) return;
  card.scrollIntoView({ behavior: 'smooth', block: 'start' });
  card.focus({ preventScroll: true });
}
function markBoardSeen(mod) {
  var seen = boardSeen() || {};
  var rows = boardRowsCache.filter(function(r){ return !mod || r.mod === mod; });
  rows.forEach(function(r){ seen[r.mod] = boardSig(r); });
  boardSeenSave(seen);
  renderForecastCards();
  // Keep keyboard focus on the board: next 有變動 button, else the board itself
  var next = document.querySelector('#forecast-cards .board-new');
  var host = document.getElementById('forecast-cards');
  (next || host).focus({ preventScroll: true });
}
var boardRowsCache = [];
// Change tracking compares like with like only once every module's scores and the settings have arrived
function boardDataReady() { return baselineReady && MODULES.every(function(m){ return moduleLoaded[m]; }); }
function renderDepartureBoard(open, idle, done, share, k) {
  var shownIdle = idle.slice(0, 2);
  var rows = open.concat(shownIdle.map(function(r){ return { mod: r.mod, f: r.f, state: 'idle', remain: r.remain }; }));
  boardRowsCache = open.concat(idle).concat(done);
  var ready = boardDataReady();
  var seen = ready ? boardSeen() : {};
  if (ready && !seen) { seen = {}; boardRowsCache.forEach(function(r){ seen[r.mod] = boardSig(r); }); boardSeenSave(seen); }
  if (ready) {   // modules seen for the first time (e.g. newly added) start as seen
    var added = false;
    boardRowsCache.forEach(function(r){ if (seen[r.mod] === undefined) { seen[r.mod] = boardSig(r); added = true; } });
    if (added) boardSeenSave(seen);
  }
  var changedCount = 0;
  var whos = rows.map(function(r){ var o = r.state === 'idle' ? null : moduleTopOwner(r.mod); return o ? o.who : null; }).filter(Boolean);
  var oneWho = whos.length > 1 && whos.every(function(w){ return w === whos[0]; }) ? whos[0] : null;
  var html = (oneWho ? '<div class="board-owner-note">各製作中模組待處理最多的都是 <span class="owner-chip neutral ' + CHIP_CLASS[oneWho] + '">' + oneWho + '</span>，所以看板不另列負責人。</div>' : '') +
    '<div class="board' + (oneWho ? ' no-who' : '') + '" role="table" aria-label="出發看板">' +
    '<div class="board-row board-hd" role="row"><span role="columnheader">模組</span><span role="columnheader">名稱・完成度</span><span role="columnheader">預計完工</span><span role="columnheader">目前 Gate</span><span role="columnheader">待處理最多</span><span role="columnheader">狀態' + (k ? '（' + formatDay(k.dueStr) + ' 前）' : '') + '</span></div>' +
    rows.map(function(r) {
      var f = r.f, gates = getGates(r.mod), cur = moduleCurrentGate(r.mod);
      var changed = seen[r.mod] !== undefined && seen[r.mod] !== boardSig(r);
      if (changed) changedCount++;
      var name = (baseline.moduleNames[r.mod] || '').trim();
      var date = f.completionDate ? (f.completionDate.getMonth() + 1 + '/' + String(f.completionDate.getDate()).padStart(2, '0')) : '—';
      var st = BOARD_STATUS[r.state] || BOARD_STATUS.unknown;
      var owner = r.state === 'idle' ? null : moduleTopOwner(r.mod);
      var started = f.currentPct > 0;
      return '<div class="board-row' + (changed ? ' changed' : '') + (st[0] === 'late' ? ' late' : '') + (r.state === 'idle' ? ' idle' : '') + '" role="row">' +
        '<span class="board-code" role="cell">' + flap(r.mod, 'bc-' + r.mod) + '</span>' +
        '<span class="board-name" role="cell"><b><button type="button" class="board-go" onclick="' + (changed ? 'markBoardSeen(\'' + r.mod + '\');' : '') + 'openInTracker(\'' + r.mod + '\')" aria-label="' + r.mod + (name ? ' ' + escHtml(name) : '') + '：到進度填報">' + (name ? escHtml(name) : '（未命名）') + '</button></b><small>' + f.currentPct + '%・剩餘可貢獻 +' + fmtNum(r.remain) + '%</small></span>' +
        '<span class="board-date" role="cell" title="' + (f.completionDate ? f.completionDate.getFullYear() + '/' + formatDate(f.completionDate) : (f.reason || '')) + '">' + (f.completionDate ? flap(date, 'bd-' + r.mod) : '<span class="board-dim">—</span>') + '</span>' +
        '<span class="board-gate" role="cell"><span class="gate-segs">' + gates.map(function(g, i) {
            return '<i class="' + (i < cur ? 'd' : i === cur && started ? 'c' : '') + '" title="Gate ' + g.num + '・' + g.name + '"></i>'; }).join('') + '</span>' +
          '<small>' + (cur >= gates.length ? '全部完成' : started ? 'Gate ' + gates[cur].num + '・' + gates[cur].name : '尚未開始') + '</small></span>' +
        '<span class="board-who" role="cell">' + (owner ? '<span class="owner-chip ' + CHIP_CLASS[owner.who] + '">' + owner.who + '</span> ' + flap(String(owner.n), 'bw-' + r.mod) : '<span class="board-dim">—</span>') + '</span>' +
        '<span class="board-status ' + st[0] + '" role="cell">' + st[1] + (changed ? '<button type="button" class="board-new" onclick="event.stopPropagation();markBoardSeen(\'' + r.mod + '\')" aria-label="' + r.mod + ' 有變動，標為已看過">有變動</button>' : '') + '</span>' +
      '</div>';
    }).join('') + '</div>';
  var more = idle.length - shownIdle.length;
  if (more > 0) html += '<div class="board-idle-strip"><span class="board-idle-label">另有 ' + more + ' 個模組尚未開始・各可貢獻 ' + fmtNum(share) + '%</span><span class="board-idle-codes">' +
    idle.slice(2).map(function(r){ return flap(r.mod); }).join('') + '</span></div>';
  if (done.length) html += '<div class="contrib-done">已完成 ' + done.length + ' 個模組：' + done.map(function(r){ return r.mod; }).join('、') + '（已貢獻 ' + fmtNum(done.length * share) + '%）</div>';
  var btn = document.getElementById('board-seen-btn');
  if (btn) btn.hidden = changedCount === 0;
  return html;
}

/* ── 整體專案（KR）的週／日增量與組成 ── */
function computeProjectWeeklyDeltas(logData) {
  var entries = sortedLog(logData);
  if (!entries.length) return [];
  var cuts = [];
  for (var c = getWeekCutoff(entries[0].t), max = getWeekCutoff(new Date()); c <= max; c = new Date(c.getTime() + WEEK_MS)) cuts.push(c);
  var snaps = replayProject(logData, cuts);
  return snaps.map(function(s, i) {
    var prev = i === 0 ? 0 : snaps[i - 1].project;
    return { label: getWeekLabel(s.t), delta: Math.max(0, Math.round((s.project - prev) * 10) / 10), cutoff: s.t, prevCutoff: i === 0 ? null : snaps[i - 1].t };
  });
}
function computeProjectDailyDeltas(logData) {
  var entries = sortedLog(logData);
  var days = [], lastKey = '';
  entries.forEach(function(e) {
    var key = calKey(e.t);
    if (key !== lastKey) { days.push(new Date(e.t.getFullYear(), e.t.getMonth(), e.t.getDate(), 23, 59, 59, 999)); lastKey = key; }
  });
  var snaps = replayProject(logData, days);
  return snaps.map(function(s, i) {
    var prev = i === 0 ? 0 : snaps[i - 1].project;
    return { label: formatDateLabel(s.t), delta: Math.max(0, Math.round((s.project - prev) * 10) / 10), date: s.t };
  });
}
// Per-module contribution to the project between two times (for the drilldown)
function computeProjectComposition(logData, rangeStart, rangeEnd) {
  var times = [rangeStart || new Date(0), rangeEnd];
  var snaps = replayProject(logData, times);
  var N = MODULES.length;
  return MODULES.map(function(mod) {
    var from = rangeStart ? snaps[0].mods[mod] : 0, to = snaps[1].mods[mod];
    var name = (baseline.moduleNames[mod] || '').trim();
    return { sec: mod, name: name && name !== mod ? escHtml(name) : '模組完成度', owners: [], scoreText: from + '% → ' + to + '%', delta: to - from, contribution: Math.round((to - from) / N * 10) / 10 };
  }).filter(function(it){ return it.delta !== 0; }).sort(function(a, b){ return b.delta - a.delta; });
}
function trendScopeLabel() { return trendModule === '__project__' ? '整體專案' : trendModule; }

