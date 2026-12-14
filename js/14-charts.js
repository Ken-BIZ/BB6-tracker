/* ═══════════════════════════════════════════════════════════
   WEEKLY TREND CHART — 3 lines (one per module)
═══════════════════════════════════════════════════════════ */

function computeModuleWeeklySnapshots(logData, mod) {
  if (!logData) return [];
  var entries = Object.values(logData)
    .filter(function(e){ return e.mod === mod; })
    .sort(function(a,b){ return new Date(a.ts) - new Date(b.ts); });
  if (!entries.length) return [];

  var state = {};
  getSections(mod).forEach(function(sec) {
    state[sec] = {};
    getActiveTasks(sec, mod).forEach(function(t){ state[sec][t.id] = 0; });
  });

  var snapshots = [];
  var now = new Date();
  var cutoff = getWeekCutoff(new Date(entries[0].ts));
  var maxCutoff = getWeekCutoff(now);
  var entryIdx = 0;

  while (cutoff <= maxCutoff) {
    while (entryIdx < entries.length && new Date(entries[entryIdx].ts) <= cutoff) {
      var e = entries[entryIdx];
      if (state[e.sec] !== undefined) state[e.sec][e.taskId] = parseInt(e.score)||0;
      entryIdx++;
    }
    var total = 0, count = 0;
    getSections(mod).forEach(function(sec) {
      getActiveTasks(sec, mod).forEach(function(t) {
        total += state[sec][t.id]||0; count += 10;
      });
    });
    snapshots.push({ label: getWeekLabel(cutoff), pct: count>0?Math.round(total/count*100):0, cutoff: cutoff });
    cutoff = new Date(cutoff.getTime() + 7*24*60*60*1000);
  }
  return snapshots;
}

/* ═══════════════════════════════════════════════════════════
   REACT / RECHARTS HELPERS (module trend charts, Ting only)
═══════════════════════════════════════════════════════════ */
var h = React.createElement;
var reactRoots = {};
function getReactRoot(containerId) {
  var el = document.getElementById(containerId);
  if (!el) return null;
  if (!reactRoots[containerId]) reactRoots[containerId] = ReactDOM.createRoot(el);
  return reactRoots[containerId];
}
var CHART_TOOLTIP_STYLE = { background:'var(--raised-2)', border:'1px solid rgba(var(--fg-rgb),0.15)', borderRadius:8, fontSize:13, color:'var(--text)' };
var CHART_AXIS_TICK      = { fill:'rgba(var(--fg-rgb),0.7)', fontSize:13 };

function renderModuleTrendSelect() {
  var sel = document.getElementById('module-trend-select');
  if (!sel) return;
  sel.innerHTML = '<option value="__project__"'+(trendModule==='__project__'?' selected':'')+'>整體專案（KR）</option>' +
    modulesByForecast().map(function(m){
      return '<option value="'+m+'"'+(m===trendModule?' selected':'')+'>'+m+'</option>';
    }).join('');
}

function renderModuleProgress() {
  var root = getReactRoot('module-progress-ring');
  if (!root) return;
  var isProject = trendModule === '__project__';
  // The whole-project figure is already the first KR tile; the ring only adds a single module's view
  var ringEl = document.getElementById('module-progress-ring');
  if (ringEl) ringEl.style.display = isProject ? 'none' : '';
  if (isProject) { root.render(null); return; }
  var pct  = modulePct(trendModule);
  var data = [{ name: trendScopeLabel(), value: pct, fill: 'var(--chart-accent)' }];
  root.render(
    h('div', { className: 'module-progress-ring' },
      h(Recharts.ResponsiveContainer, { width: 180, height: 180 },
        h(Recharts.RadialBarChart, {
          cx: '50%', cy: '50%', innerRadius: '72%', outerRadius: '100%',
          barSize: 14, data: data, startAngle: 90, endAngle: -270
        },
          h(Recharts.PolarAngleAxis, { type: 'number', domain: [0, 100], tick: false }),
          h(Recharts.RadialBar, { dataKey: 'value', cornerRadius: 8, background: { fill: 'rgba(var(--fg-rgb),0.5)' }, isAnimationActive: true })
        )
      ),
      h('div', { className: 'module-progress-ring-label' },
        h('div', { className: 'module-progress-ring-pct' }, pct + '%'),
        h('div', { className: 'module-progress-ring-sub' }, trendScopeLabel() + ' 即時總進度')
      )
    )
  );
}

/* ── 各模組完成度總覽（長條圖＋Gate 明細 tooltip） ── */
function computeAllModulesData() {
  return modulesByForecast().map(function(mod) {
    var gates = getGates(mod).map(function(g) {
      return { num: g.num, name: g.name, pct: moduleGatePct(mod, g.num) };
    });
    return { mod: mod, pct: modulePct(mod), gates: gates };
  });
}

function AllModulesTooltip(props) {
  if (!props.active || !props.payload || !props.payload.length) return null;
  var d = props.payload[0].payload;
  return h('div', { className: 'all-modules-tooltip' },
    h('div', { className: 'all-modules-tooltip-title' }, d.mod + ' · 總完成度 ' + d.pct + '%'),
    d.gates.map(function(g) {
      return h('div', { key: g.num, className: 'all-modules-tooltip-row' },
        h('span', null, 'Gate ' + g.num + ' · ' + g.name),
        h('b', { style: { color: GATE_TEXT[g.num] } }, g.pct + '%')
      );
    })
  );
}

function renderAllModulesChart() {
  var root = getReactRoot('all-modules-chart-container');
  if (!root) return;
  var data = computeAllModulesData();
  var k    = activeProjectKR();
  root.render(
    h(Recharts.ResponsiveContainer, { width: '100%', height: 260 },
      h(Recharts.BarChart, { data: data, margin: { top: 20, right: 10, left: 0, bottom: 0 } },
        h(Recharts.CartesianGrid, { strokeDasharray: '4 4', stroke: 'rgba(var(--fg-rgb),0.06)', vertical: false }),
        h(Recharts.XAxis, { dataKey: 'mod', tick: CHART_AXIS_TICK, axisLine: { stroke: 'rgba(var(--fg-rgb),0.08)' }, tickLine: false }),
        h(Recharts.YAxis, { tick: CHART_AXIS_TICK, axisLine: false, tickLine: false, unit: '%', domain: [0, 100] }),
        h(Recharts.Tooltip, { content: AllModulesTooltip, cursor: { fill: 'rgba(var(--fg-rgb),0.5)' } }),
        h(Recharts.Bar, { dataKey: 'pct', fill: 'var(--chart-accent)', radius: [4, 4, 0, 0] }),
        k ? h(Recharts.ReferenceLine, { y: k.target, stroke: 'rgba(var(--fg-rgb),0.55)', strokeDasharray: '6 4', label: { value: k.label + ' 目標 ' + fmtNum(k.target) + '%（整體平均）', position: 'insideTopRight', fill: 'rgba(var(--fg-rgb),0.75)', fontSize: 13 } }) : null
      )
    )
  );
}

function switchTrendTab(tab) {
  trendTab = tab;
  document.querySelectorAll('#trend-tabs .trend-tab').forEach(function(btn) {
    btn.classList.toggle('active', btn.getAttribute('data-tab') === tab);
  });
  var singleEl = document.getElementById('module-trend-single');
  var allEl    = document.getElementById('module-trend-all');
  var select   = document.getElementById('module-trend-select');
  var sub      = document.getElementById('module-trend-sub');
  if (tab === 'all') {
    if (singleEl) singleEl.style.display = 'none';
    if (allEl) allEl.style.display = '';
    if (select) select.style.display = 'none';
    if (sub) sub.textContent = '各模組目前總完成度，虛線為 KR 目標（整體平均），滑鼠移至長條上可查看各 Gate 的完成百分比';
    renderAllModulesChart();
  } else {
    if (singleEl) singleEl.style.display = '';
    if (allEl) allEl.style.display = 'none';
    if (select) select.style.display = '';
    if (sub) sub.textContent = '選擇整體專案或單一模組，查看即時總進度與週完成度增量，點擊長條可細看組成';
  }
}

/* ── 週完成度增量（單一模組） ── */
function computeModuleWeeklyDeltas(logData, mod) {
  var snaps = computeModuleWeeklySnapshots(logData, mod);
  return snaps.map(function(s, i) {
    var prevPct = i === 0 ? 0 : snaps[i - 1].pct;
    return { label: s.label, delta: Math.max(0, s.pct - prevPct), cutoff: s.cutoff, prevCutoff: i === 0 ? null : snaps[i - 1].cutoff };
  });
}

function handleWeeklyBarClick(barData) {
  var d = barData && barData.payload;
  if (!d) return;
  var items = trendModule === '__project__'
    ? computeProjectComposition(lastLogData, d.prevCutoff, d.cutoff)
    : computeCompositionForRange(lastLogData, trendModule, d.prevCutoff, d.cutoff);
  openTrendDrilldown(trendScopeLabel() + ' · ' + d.label + ' 週完成度組成', '該週新增 ' + d.delta + '%' + (trendModule === '__project__' ? '（依模組拆解）' : ''), items);
}

function renderWeeklyChart(logData) {
  var root = getReactRoot('weekly-chart-container');
  if (!root) return;
  var isProject = trendModule === '__project__';
  var data = isProject ? computeProjectWeeklyDeltas(logData) : computeModuleWeeklyDeltas(logData, trendModule);
  if (data.length < 1) {
    root.render(h('div', { className: 'chart-empty' }, '資料累積中，尚無完整一週紀錄'));
    return;
  }
  // 整體專案: dashed line at the weekly pace the KR still needs
  var need = isProject && krStats && krStats.required !== null && krStats.gap > 0 ? Math.round(krStats.required * 10) / 10 : null;
  var maxDelta = data.reduce(function(m, d){ return Math.max(m, d.delta); }, 0);
  root.render(
    h(Recharts.ResponsiveContainer, { width: '100%', height: 220 },
      h(Recharts.BarChart, { data: data, margin: { top: 20, right: 10, left: 0, bottom: 0 } },
        h(Recharts.CartesianGrid, { strokeDasharray: '4 4', stroke: 'rgba(var(--fg-rgb),0.06)', vertical: false }),
        h(Recharts.XAxis, { dataKey: 'label', tick: CHART_AXIS_TICK, axisLine: { stroke: 'rgba(var(--fg-rgb),0.08)' }, tickLine: false }),
        h(Recharts.YAxis, { tick: CHART_AXIS_TICK, axisLine: false, tickLine: false, unit: '%', domain: [0, need ? Math.ceil(Math.max(maxDelta, need * 1.15)) : 'auto'] }),
        h(Recharts.Tooltip, { contentStyle: CHART_TOOLTIP_STYLE, formatter: function(v){ return [v + '%', '週增量']; } }),
        h(Recharts.Bar, { dataKey: 'delta', fill: 'var(--chart-accent)', radius: [4, 4, 0, 0], onClick: handleWeeklyBarClick }),
        need ? h(Recharts.ReferenceLine, { y: need, stroke: 'rgba(var(--fg-rgb),0.6)', strokeDasharray: '6 4', label: { value: '需要 +' + need + '%／週', position: 'insideTopLeft', fill: 'rgba(var(--fg-rgb),0.8)', fontSize: 13 } }) : null
      )
    )
  );
}

/* ═══════════════════════════════════════════════════════════
   DAILY INCREMENT BAR CHART（單一模組）
═══════════════════════════════════════════════════════════ */
function computeModuleDailyDeltas(logData, mod) {
  if (!logData) return [];
  var entries = Object.values(logData)
    .filter(function(e){ return e.mod === mod; })
    .sort(function(a,b){ return new Date(a.ts) - new Date(b.ts); });
  if (!entries.length) return [];
  var state = {};
  getSections(mod).forEach(function(sec) {
    state[sec] = {};
    getActiveTasks(sec, mod).forEach(function(t){ state[sec][t.id] = 0; });
  });
  function overall() {
    var total = 0, count = 0;
    getSections(mod).forEach(function(sec) {
      getActiveTasks(sec, mod).forEach(function(t){ total += state[sec][t.id] || 0; count += 10; });
    });
    return count > 0 ? Math.round(total / count * 100) : 0;
  }
  var dailyPct = [], lastDay = '';
  entries.forEach(function(e) {
    if (state[e.sec] !== undefined) state[e.sec][e.taskId] = parseInt(e.score) || 0;
    var d = new Date(e.ts), key = (d.getMonth()+1)+'/'+d.getDate();
    if (key !== lastDay) { dailyPct.push({ label: formatDateLabel(d), pct: overall(), date: d }); lastDay = key; }
    else { dailyPct[dailyPct.length-1].pct = overall(); dailyPct[dailyPct.length-1].date = d; }
  });
  return dailyPct.map(function(d, i) {
    return { label: d.label, delta: i === 0 ? d.pct : Math.max(0, d.pct - dailyPct[i-1].pct), date: d.date };
  });
}

function handleDailyBarClick(barData) {
  var d = barData && barData.payload;
  if (!d || !d.date) return;
  var dayStart = new Date(d.date.getFullYear(), d.date.getMonth(), d.date.getDate(), 0, 0, 0, 0);
  var dayEnd   = new Date(dayStart.getTime() + 24*60*60*1000 - 1);
  var rangeStart = new Date(dayStart.getTime() - 1);
  var items = trendModule === '__project__'
    ? computeProjectComposition(lastLogData, rangeStart, dayEnd)
    : computeCompositionForRange(lastLogData, trendModule, rangeStart, dayEnd);
  openTrendDrilldown(trendScopeLabel() + ' · ' + d.label + ' 完成度組成', '當日新增 ' + d.delta + '%' + (trendModule === '__project__' ? '（依模組拆解）' : ''), items);
}

function renderDailyChart(logData) {
  var card = document.getElementById('daily-chart-card');
  if (card && !card.open) return;   // collapsed by default; drawn when opened
  var root = getReactRoot('daily-chart-container');
  if (!root) return;
  var data = trendModule === '__project__' ? computeProjectDailyDeltas(logData) : computeModuleDailyDeltas(logData, trendModule);
  if (data.length < 2) {
    root.render(h('div', { className: 'chart-empty' }, '資料累積中，至少需要兩天紀錄'));
    return;
  }
  root.render(
    h(Recharts.ResponsiveContainer, { width: '100%', height: 200 },
      h(Recharts.BarChart, { data: data, margin: { top: 20, right: 10, left: 0, bottom: 0 } },
        h(Recharts.CartesianGrid, { strokeDasharray: '4 4', stroke: 'rgba(var(--fg-rgb),0.06)', vertical: false }),
        h(Recharts.XAxis, { dataKey: 'label', tick: CHART_AXIS_TICK, axisLine: { stroke: 'rgba(var(--fg-rgb),0.08)' }, tickLine: false }),
        h(Recharts.YAxis, { tick: CHART_AXIS_TICK, axisLine: false, tickLine: false, unit: '%' }),
        h(Recharts.Tooltip, { contentStyle: CHART_TOOLTIP_STYLE, formatter: function(v){ return [v + '%', '當日增量']; } }),
        h(Recharts.Bar, { dataKey: 'delta', fill: 'var(--chart-accent-2)', radius: [4, 4, 0, 0], onClick: handleDailyBarClick })
      )
    )
  );
}

var lastLogData = null;

function computeModuleMaxTotal(mod) {
  var total = 0;
  getSections(mod).forEach(function(sec) {
    total += getActiveTasks(sec, mod).length * 10;
  });
  return total;
}

/* ── 特定期間內各工作項目的分數變化（用於長條圖點擊細看） ── */
function computeCompositionForRange(logData, mod, rangeStart, rangeEnd) {
  if (!logData) return [];
  var entries = Object.values(logData)
    .filter(function(e){ return e.mod === mod; })
    .sort(function(a,b){ return new Date(a.ts) - new Date(b.ts); });

  var baseline = {}, current = {};
  getSections(mod).forEach(function(sec) {
    baseline[sec] = {}; current[sec] = {};
    getActiveTasks(sec, mod).forEach(function(t){ baseline[sec][t.id] = 0; current[sec][t.id] = 0; });
  });

  entries.forEach(function(e) {
    if (baseline[e.sec] === undefined) return;
    var t = new Date(e.ts);
    var score = parseInt(e.score) || 0;
    if (rangeStart && t <= rangeStart) baseline[e.sec][e.taskId] = score;
    if (t <= rangeEnd) current[e.sec][e.taskId] = score;
  });

  var maxTotal = computeModuleMaxTotal(mod);
  var items = [];
  getSections(mod).forEach(function(sec) {
    getActiveTasks(sec, mod).forEach(function(t) {
      var b = baseline[sec][t.id] || 0, c = current[sec][t.id] || 0;
      if (c !== b) {
        items.push({
          sec: sec, name: t.name, owners: t.owners, from: b, to: c,
          delta: c - b,
          contribution: maxTotal > 0 ? Math.round((c - b) * 1000 / maxTotal) / 10 : 0
        });
      }
    });
  });
  items.sort(function(a, b){ return b.delta - a.delta; });
  return items;
}

function openTrendDrilldown(title, sub, items) {
  var overlay = document.getElementById('trend-drilldown-overlay');
  if (!overlay) return;
  var rowsHtml = items.length
    ? items.map(function(it) {
        var deltaClass  = it.delta < 0 ? ' neg' : '';
        var contribText = (it.contribution > 0 ? '+' : '') + it.contribution + '%';
        return '<div class="trend-drilldown-row">' +
          '<div class="trend-drilldown-sec">'+it.sec+'</div>' +
          '<div class="trend-drilldown-main">' +
            '<div class="trend-drilldown-name">'+it.name+'</div>' +
            (it.owners.length ? '<div class="trend-drilldown-owner">'+it.owners.join('、')+'</div>' : '') +
          '</div>' +
          '<div class="trend-drilldown-score">'+(it.scoreText || (it.from+' → '+it.to+' 分'))+'</div>' +
          '<div class="trend-drilldown-delta'+deltaClass+'">'+contribText+'</div>' +
        '</div>';
      }).join('')
    : '<div class="trend-drilldown-empty">此區間沒有工作項目異動紀錄</div>';

  overlay.innerHTML =
    '<div class="trend-drilldown-box" onclick="event.stopPropagation()">' +
      '<div class="trend-drilldown-head">' +
        '<div>' +
          '<div class="trend-drilldown-title">'+title+'</div>' +
          (sub ? '<div class="trend-drilldown-sub">'+sub+'</div>' : '') +
        '</div>' +
        '<button class="trend-drilldown-close" onclick="closeTrendDrilldown()">✕</button>' +
      '</div>' +
      '<div class="trend-drilldown-list">'+rowsHtml+'</div>' +
    '</div>';
  overlay.style.display = 'flex';
}

function closeTrendDrilldown() {
  var overlay = document.getElementById('trend-drilldown-overlay');
  if (overlay) overlay.style.display = 'none';
}

// Supabase returns at most 1000 rows per request, so page through the whole log
var LOG_PAGE_SIZE = 1000;
function fetchAllLog(from, acc) {
  from = from || 0; acc = acc || [];
  return db.from('log').select('module, section, task_id, score, member, ts')
    .order('created_at').order('id').range(from, from + LOG_PAGE_SIZE - 1)
    .then(function(res) {
      var rows = res.data || [];
      acc = acc.concat(rows);
      if (rows.length === LOG_PAGE_SIZE) return fetchAllLog(from + LOG_PAGE_SIZE, acc);
      return acc;
    });
}

function refreshTrendCharts() {
  loadLogData().then(function(logData) {
    renderKRPanel();
    renderForecastCards();   // its scenario note quotes the velocity forecast from krStats
    renderWeeklyChart(logData);
    renderDailyChart(logData);
    var el = document.getElementById('weekly-last-synced');
    var now = new Date();
    if (el) el.textContent = '資料截至 '+now.getHours()+':'+String(now.getMinutes()).padStart(2,'0');
  });
}

function onModuleTrendChange(mod) {
  trendModule = mod;
  closeTrendDrilldown();
  renderModuleProgress();
  refreshTrendCharts();
}

function renderWeekly() {
  ensureSheetData('video'); ensureSheetData('material');
  renderWeekChanges();
  renderBaselineForm();
  renderKRPanel();
  renderForecastCards();
  renderBottleneck();
  renderModuleTrendSelect();
  renderModuleProgress();
  refreshTrendCharts();
}

