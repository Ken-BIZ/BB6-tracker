/* ═══════════════════════════════════════════════════════════
   WEEKLY OVERVIEW
   週期：週四 00:00 → 週三 18:30
   快照：每週三 18:30 的整體完成百分比
═══════════════════════════════════════════════════════════ */
// getWeekCutoff(date) lives in calc/dates.js

var WEEKDAY_ZH = ['日','一','二','三','四','五','六'];
function formatDateLabel(date) {
  return (date.getMonth()+1)+'/'+date.getDate()+' ('+WEEKDAY_ZH[date.getDay()]+')';
}

function getWeekLabel(cutoff) {
  return formatDateLabel(cutoff);
}

/* ═══════════════════════════════════════════════════════════
   BASELINE SETTINGS
   Stored in Supabase: settings_baseline (singleton row, id=1)
   {
     taskHours: { '1-1': 3, '1-2': 2, ... },
     moduleStart: { C1: '2026-06-01', C2: '...', C3: '...' },
     moduleNames: { C1: '模組名稱', C2: '...' },
     moduleWorkflow: { C1: 'legacy', C6: 'ai', ... },
     yearEndTargets: ['C1', 'C2', ...],
     hoursPerWeek: 30
   }
═══════════════════════════════════════════════════════════ */

// baseline (完工預測設定) lives in js/store.js

// Tasks eligible for time estimation (exclude 1-4 firstSectionOnly)
var FORECAST_TASKS = TASKS.filter(function(t){ return !t.firstSectionOnly; });

function applyBaselineRow(data) {
  baselineReady = true;
  navDotsSoon();
  if (!data) return;
  baseline.taskHours      = data.task_hours    || {};
  baseline.moduleStart    = data.module_start  || {};
  baseline.videoSections  = data.video_sections || {};
  baseline.moduleNames    = data.module_names   || {};
  baseline.moduleWorkflow = data.module_workflow || {};
  baseline.yearEndTargets = data.year_end_targets || [];
  baseline.hoursPerWeek   = data.hours_per_week || 30;
}

function loadBaseline() {
  Data.loadBaseline().then(function(res) {
    applyBaselineRow(res.data);
    renderBaselineForm();
    renderKRPanel();
    renderForecastCards();
    renderBottleneck();
  });
}

// Only Ken / Daniel may change the settings; everyone else sees them read-only
function applyBaselineAccess() {
  var body = document.getElementById('baseline-body');
  if (!body) return;
  var canEdit = canEditBaseline(currentMember);
  body.querySelectorAll('input, select').forEach(function(el){ el.disabled = !canEdit; });
  var actions = document.getElementById('baseline-actions');
  var note    = document.getElementById('baseline-readonly-note');
  if (actions) actions.style.display = canEdit ? 'flex' : 'none';
  if (note)    note.style.display    = canEdit ? 'none' : 'block';
}

// Lowering a module's 小節數 makes the database permanently delete the scores
// and log of the sections beyond it (trigger in supabase/auto-trim-sections.sql)
function confirmSectionShrink() {
  var lines = [];
  MODULES.forEach(function(mod) {
    var vEl = document.getElementById('bv-'+mod);
    if (!vEl) return;
    var oldCount = getModuleSectionCount(mod);
    var newCount = parseInt(vEl.value) || 0;
    if (newCount <= 0) newCount = SECTIONS_PER_MODULE;
    if (newCount < oldCount) {
      var prefix = mod.replace('C','');
      lines.push(mod + '：' + oldCount + ' → ' + newCount + ' 小節（刪除 ' + prefix + '.' + (newCount+1) + '–' + prefix + '.' + oldCount + '）');
    }
  });
  if (!lines.length) return true;
  return confirm('以下模組的小節數變少，超出小節的填報資料與歷史紀錄會永久刪除，無法復原：\n\n' + lines.join('\n') + '\n\n確定儲存？');
}

// Drop in-memory scores of sections the database just trimmed
function dropTrimmedSections() {
  MODULES.forEach(function(mod) {
    var count = getModuleSectionCount(mod);
    Object.keys(allScores[mod] || {}).forEach(function(sec) {
      if (sec !== '__module__' && parseInt(sec.split('.')[1]) > count) delete allScores[mod][sec];
    });
  });
  // Keep the 進度填報 section picker in step with the new section counts
  var sections = getSections(currentModule);
  if (sections.indexOf(currentSection) < 0) currentSection = sections[0];
  populateSectionSelect();
  document.getElementById('section-select').value = currentSection;
  updateReporterHeader();
  renderGates();
  renderMembers();
}

function saveBaseline() {
  if (!canEditBaseline(currentMember)) { showToast('僅 Ken、Daniel 和管理員可以修改設定'); return; }
  if (!confirmSectionShrink()) return;
  // Read values from form
  FORECAST_TASKS.forEach(function(t) {
    var el = document.getElementById('bh-'+t.id.replace('-','_'));
    if (el) baseline.taskHours[t.id] = parseFloat(el.value) || 0;
  });
  MODULES.forEach(function(mod) {
    var dateEl = document.getElementById('bs-'+mod);
    var vEl    = document.getElementById('bv-'+mod);
    var nEl    = document.getElementById('bn-'+mod);
    var wEl    = document.getElementById('bw-'+mod);
    if (nEl)    baseline.moduleNames[mod]   = nEl.value.trim();
    if (wEl)    baseline.moduleWorkflow[mod] = wEl.value;
    if (dateEl) baseline.moduleStart[mod]   = dateEl.value;
    if (vEl)    baseline.videoSections[mod] = parseInt(vEl.value) || 0;
  });
  Data.saveBaseline({
    id:                 1,
    task_hours:         baseline.taskHours,
    module_start:       baseline.moduleStart,
    video_sections:     baseline.videoSections,
    module_names:       baseline.moduleNames,
    module_workflow:    baseline.moduleWorkflow,
    year_end_targets:   baseline.yearEndTargets,
    hours_per_week:     baseline.hoursPerWeek
  }).then(function(res) {
    if (res.error) { showToast('儲存失敗'); }
    else {
      showToast('設定已儲存 ✓'); dropTrimmedSections(); renderKRPanel(); renderForecastCards(); renderBottleneck(); renderOverview();
      renderModuleProgress(); if (trendTab === 'all') renderAllModulesChart();
    }
  });
}

function resetBaseline() {
  if (!canEditBaseline(currentMember)) { showToast('僅 Ken、Daniel 和管理員可以修改設定'); return; }
  var over = MODULES.filter(function(mod){ return getModuleSectionCount(mod) > SECTIONS_PER_MODULE; });
  if (over.length && !confirm('重設後小節數會回到預設 ' + SECTIONS_PER_MODULE + ' 節，' + over.join('、') + ' 超出的小節資料會永久刪除，無法復原。確定重設？')) return;
  FORECAST_TASKS.forEach(function(t) {
    var el = document.getElementById('bh-'+t.id.replace('-','_'));
    if (el) el.value = '';
    baseline.taskHours[t.id] = 0;
  });
  MODULES.forEach(function(mod) {
    var el = document.getElementById('bs-'+mod);
    if (el) el.value = '';
    baseline.moduleStart[mod] = '';
  });
  Data.deleteBaseline();
  showToast('設定已重設');
  renderForecastCards();
}

/* ── 外觀：淺色／深色、側邊欄收合（每台瀏覽器各自記住） ── */
// storeGet / storeSet (localStorage, never throwing) live in js/store.js with the list of keys
// 配色: name, base (light or dark), the picker swatch (frame, card, accent fill, accent text) and the palette's illustration, shown on the swatch's card
var PALETTES = [
  { id: 'dark',     name: '深色',   base: 'dark',  sw: ['#0B0D10', '#191C22', '#FFEA41', '#FFEA41'] },
  { id: 'light',    name: '淺色',   base: 'light', sw: ['#E6E8EB', '#FFFFFF', '#FFEA41', '#6E5A00'] },
  { id: 'milktea',  name: '奶茶',   base: 'light', sw: ['#4A2E1F', '#F8F0E5', '#B9773F', '#8A5226'], art: 'milktea-glass.svg' },
  { id: 'lavender', name: '薰衣草', base: 'light', sw: ['#3A2F5C', '#F5F2FC', '#8E7AD6', '#5A43A8'], art: 'lavender-sprigs.svg' },
  { id: 'matcha',   name: '抹茶',   base: 'light', sw: ['#22341B', '#EEF4E2', '#7FA845', '#3F6B1D'], art: 'matcha-cup.svg' },
  { id: 'mist',     name: '霧藍',   base: 'light', sw: ['#C2CFDD', '#F2F5F9', '#4A5D72', '#2F5F8F'], art: 'mist-mountain.svg' },
  { id: 'sakura',   name: '櫻花',   base: 'light', sw: ['#F1C0CF', '#FDF5F8', '#F49DB7', '#A8335A'], art: 'sakura-branch.svg' },
  { id: 'dusk',     name: '夜紫',   base: 'dark',  sw: ['#0E0B1F', '#1C1933', '#F0CF86', '#C9BBFF'], art: 'dusk-moon.svg' },
  { id: 'cocoa',    name: '可可',   base: 'dark',  sw: ['#140C08', '#281B13', '#F3E2C4', '#9CC9B4'], art: 'cocoa-chocolate.svg' },
  { id: 'ocean',    name: '深海',   base: 'dark',  sw: ['#030B15', '#10223A', '#F4D35E', '#7FDCD4'], art: 'ocean-whale.svg' },
  { id: 'forest',   name: '森林',   base: 'dark',  sw: ['#2A1F14', '#16291C', '#E9D98A', '#B9DA8F'], art: 'forest-trees.svg' },
  { id: 'wine',     name: '酒紅',   base: 'dark',  sw: ['#12050B', '#28101A', '#E8CF96', '#D9A0B4'], art: 'wine-damask-banner.svg' }
];
function currentPalette() {
  var id = document.documentElement.getAttribute('data-palette');
  return PALETTES.find(function(x){ return x.id === id; }) || PALETTES[0];
}
function applyPalette(id) {
  var p = PALETTES.find(function(x){ return x.id === id; }) || PALETTES[0];
  document.documentElement.setAttribute('data-theme', p.base);
  document.documentElement.setAttribute('data-palette', p.id);
  // The phone's status bar (installed app, Android Chrome) takes the palette's page ground
  var tc = document.getElementById('theme-color');
  var ground = getComputedStyle(document.documentElement).getPropertyValue('--bg').trim();
  if (tc && ground) tc.setAttribute('content', ground);
  var label = document.getElementById('theme-toggle-label');
  if (label) label.textContent = '配色・' + p.name;
  var b = document.getElementById('theme-toggle');
  if (b) b.title = '配色：' + p.name;
  document.querySelectorAll('.palette-opt').forEach(function(o) {
    o.setAttribute('aria-checked', String(o.dataset.id === p.id));
  });
}
function setPalette(id) {
  storeSet('bb6-palette', id);
  applyPalette(id);
}
// Kept for anything still calling the old light / dark switch
function applyTheme(theme) { applyPalette(theme === 'light' ? 'light' : 'dark'); }
function toggleTheme() { setPalette(currentPalette().base === 'light' ? 'dark' : 'light'); }

var palettePop = null;
function closePalettePicker(focusBack) {
  if (!palettePop) return;
  palettePop.remove(); palettePop = null;
  if (window.sidebarSettle) setTimeout(window.sidebarSettle, 0);
  var b = document.getElementById('theme-toggle');
  if (b) { b.setAttribute('aria-expanded', 'false'); if (focusBack) b.focus(); }
}
function togglePalettePicker() {
  if (palettePop) { closePalettePicker(true); return; }
  var btn = document.getElementById('theme-toggle');
  var cur = currentPalette();
  var group = function(base, title) {
    return '<div class="palette-group"><div class="palette-group-title">' + title + '</div><div class="palette-grid">' +
      PALETTES.filter(function(p){ return p.base === base; }).map(function(p) {
        return '<button type="button" class="palette-opt" role="radio" data-id="' + p.id + '" aria-checked="' + (p.id === cur.id) + '">' +
          '<span class="palette-sw" aria-hidden="true" style="background:' + p.sw[0] + '"><i style="background:' + (p.art ? 'url(assets/palettes/' + p.art + ') right 3px center / auto 90% no-repeat, ' : '') + p.sw[1] + '"><em style="background:' + p.sw[3] + '"></em></i><b style="background:' + p.sw[2] + '"></b></span>' +
          '<span class="palette-name">' + p.name + '</span></button>';
      }).join('') + '</div></div>';
  };
  var pop = document.createElement('div');
  pop.className = 'palette-pop';
  pop.setAttribute('role', 'dialog');
  pop.setAttribute('aria-label', '選擇配色');
  pop.innerHTML = '<div class="palette-head">配色<span>只影響這台瀏覽器</span></div>' +
    '<div role="radiogroup" aria-label="配色">' + group('light', '淺色系') + group('dark', '深色系') + '</div>';
  document.body.appendChild(pop);
  palettePop = pop;
  btn.setAttribute('aria-expanded', 'true');
  // Open beside the sidebar button, kept on screen
  var rc = btn.getBoundingClientRect();
  var left = rc.right + 10, top = rc.bottom - pop.offsetHeight;
  if (left + pop.offsetWidth > innerWidth - 16) { left = Math.max(16, Math.min(rc.left, innerWidth - pop.offsetWidth - 16)); top = rc.top - pop.offsetHeight - 8; }
  pop.style.left = left + 'px';
  pop.style.top = Math.max(16, Math.min(top, innerHeight - pop.offsetHeight - 16)) + 'px';
  pop.addEventListener('click', function(e) {
    var o = e.target.closest('.palette-opt');
    if (o) setPalette(o.dataset.id);
  });
  pop.addEventListener('keydown', function(e) {
    if (e.key === 'Escape') { e.preventDefault(); closePalettePicker(true); return; }
    var opts = [].slice.call(pop.querySelectorAll('.palette-opt'));
    var i = opts.indexOf(document.activeElement);
    if (i < 0) return;
    var step = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key];
    if (step) { e.preventDefault(); opts[(i + step + opts.length) % opts.length].focus(); }
  });
  (pop.querySelector('[aria-checked="true"]') || pop.querySelector('.palette-opt')).focus();
}
document.addEventListener('mousedown', function(e) {
  if (palettePop && !palettePop.contains(e.target) && !e.target.closest('#theme-toggle')) closePalettePicker(false);
});
window.addEventListener('resize', function(){ closePalettePicker(false); });
// Phone width: the sidebar becomes a menu sheet under the top bar.
// While it is open the page behind is locked: no scrolling (CSS), no taps or focus (inert), Escape or a tap outside closes it.
function setSidebarMenu(open, refocus) {
  // The open sheet floats (position: fixed); the closed bar's height is kept as a spacer so the page behind doesn't move
  var sb = document.getElementById('sidebar');
  if (open && sb) sb.parentNode.style.setProperty('--sb-bar-h', sb.offsetHeight + 'px');
  document.body.classList.toggle('sb-menu-open', open);
  document.documentElement.classList.toggle('sb-menu-lock', open);
  ['panel', 'tour-fab'].forEach(function(id){ var el = document.getElementById(id); if (el) el.inert = open; });
  var b = document.getElementById('sb-menu-btn');
  if (b) b.setAttribute('aria-expanded', String(open));
  if (open) { var first = document.querySelector('#sidebar .sb-nav .sb-item'); if (first) first.focus({ preventScroll: true }); }
  else if (refocus && b) b.focus({ preventScroll: true });
}
function toggleSidebarMenu() { setSidebarMenu(!document.body.classList.contains('sb-menu-open'), true); }
function closeSidebarMenu() { if (document.body.classList.contains('sb-menu-open')) setSidebarMenu(false, false); }
document.addEventListener('keydown', function(e){
  if (e.key === 'Escape' && document.body.classList.contains('sb-menu-open') && !palettePop) { e.preventDefault(); setSidebarMenu(false, true); }
});
document.addEventListener('click', function(e){
  if (!document.body.classList.contains('sb-menu-open')) return;
  if (e.target.closest('#sidebar') || (palettePop && palettePop.contains(e.target))) return;
  setSidebarMenu(false, false);
});
window.matchMedia('(min-width: 901px)').addEventListener('change', function(m){ if (m.matches) closeSidebarMenu(); });
applyPalette(document.documentElement.getAttribute('data-palette') || 'dark');
// Desktop drawer: opens while the pointer rests on the rail or keyboard focus is in it, closes on the way out
(function(){
  var sb = document.getElementById('sidebar'), desk = window.matchMedia('(min-width: 901px)'), openT = null, closeT = null;
  // Delays come from the design tokens (--drawer-open-delay / --drawer-close-delay)
  function ms(name, dflt) { var v = getComputedStyle(document.documentElement).getPropertyValue(name).trim(); var n = parseFloat(v); return isNaN(n) ? dflt : /ms$/.test(v) ? n : n * 1000; }
  var OPEN_DELAY = ms('--drawer-open-delay', 60), CLOSE_DELAY = ms('--drawer-close-delay', 220);
  function set(open) { sb.classList.toggle('open', open && desk.matches); }
  function keep() { return palettePop || sb.matches(':hover') || !!sb.querySelector(':focus-visible'); }
  sb.addEventListener('mouseenter', function(){ clearTimeout(closeT); openT = setTimeout(function(){ set(true); }, OPEN_DELAY); });
  sb.addEventListener('mouseleave', function(){ clearTimeout(openT); closeT = setTimeout(function(){ if (!keep()) set(false); }, CLOSE_DELAY); });
  sb.addEventListener('focusin', function(e){ if (e.target.matches(':focus-visible')) { clearTimeout(closeT); set(true); } });
  sb.addEventListener('focusout', function(e){ if (!sb.contains(e.relatedTarget)) closeT = setTimeout(function(){ if (!keep()) set(false); }, CLOSE_DELAY); });
  // Escape closes it from the keyboard (after the red-dot list or the palette, which close first)
  document.addEventListener('keydown', function(e){ if (e.key === 'Escape' && sb.classList.contains('open') && !palettePop && !navHintFor) set(false); });
  window.sidebarSettle = function(){ if (!keep()) set(false); };
  if (desk.addEventListener) desk.addEventListener('change', function(){ set(false); });
})();

// The gear next to the KR title: open the settings at the bottom of the page and go there
// 完工預測設定 opens as a modal over the page
var baselineReturn = null;
function openBaseline() {
  var bar = document.getElementById('baseline-bar');
  if (!bar) return;
  baselineReturn = document.activeElement;
  bar.hidden = false;
  document.body.classList.add('modal-open');
  var first = bar.querySelector('input:not([disabled]), select:not([disabled])') || bar.querySelector('.baseline-close');
  if (first) first.focus();
}
function closeBaseline() {
  var bar = document.getElementById('baseline-bar');
  if (!bar || bar.hidden) return;
  bar.hidden = true;
  document.body.classList.remove('modal-open');
  if (baselineReturn && document.contains(baselineReturn)) baselineReturn.focus();
}
document.addEventListener('keydown', function(e) {
  if (e.key === 'Escape') { var bar = document.getElementById('baseline-bar'); if (bar && !bar.hidden) { e.preventDefault(); closeBaseline(); } }
});

function renderBaselineForm() {
  // Module start dates + section counts
  var modRows = document.getElementById('baseline-module-rows');
  if (modRows) {
    modRows.innerHTML = modulesByForecast().map(function(mod) {
      var dateVal  = baseline.moduleStart[mod]   || '';
      var vVal     = baseline.videoSections[mod] !== undefined ? baseline.videoSections[mod] : '';
      var nVal     = (baseline.moduleNames[mod] || '').replace(/&/g,'&amp;').replace(/"/g,'&quot;').replace(/</g,'&lt;');
      var wKey     = getWorkflowKey(mod);
      var wOpts    = Object.keys(WORKFLOWS).map(function(key) {
        return '<option value="'+key+'"'+(key === wKey ? ' selected' : '')+'>'+WORKFLOWS[key].name+'</option>';
      }).join('');
      return '<div style="margin-bottom:16px;padding-bottom:16px;border-bottom:1px solid rgba(var(--fg-rgb),0.06)">' +
        '<div class="forecast-mod" style="margin-bottom:12px">'+moduleBadge(mod)+'</div>' +
        '<div class="baseline-row">' +
          '<span class="baseline-row-label">模組名稱</span>' +
          '<input class="baseline-input baseline-input-text" type="text" maxlength="40" id="bn-'+mod+'" value="'+nVal+'" placeholder="顯示在進度填報標題">' +
        '</div>' +
        '<div class="baseline-row">' +
          '<span class="baseline-row-label">製作流程</span>' +
          '<select class="baseline-input baseline-input-select" id="bw-'+mod+'">'+wOpts+'</select>' +
        '</div>' +
        '<div class="baseline-row">' +
          '<span class="baseline-row-label">起算日期</span>' +
          '<input class="baseline-input baseline-input-date" type="date" id="bs-'+mod+'" value="'+dateVal+'">' +
        '</div>' +
        '<div class="baseline-row">' +
          '<span class="baseline-row-label">小節數</span>' +
          '<input class="baseline-input" type="number" min="0" step="1" id="bv-'+mod+'" value="'+vVal+'" placeholder="0">' +
          '<span class="baseline-unit">小節</span>' +
        '</div>' +
        '<div class="baseline-row">' +
          '<span class="baseline-row-label">預計完工</span>' +
          '<span class="baseline-forecast" id="bf-'+mod+'"></span>' +
        '</div>' +
      '</div>';
    }).join('');
  }

  // Task hours — grouped by workflow, then gate
  var taskRows = document.getElementById('baseline-task-rows');
  if (taskRows) {
    var html = '';
    Object.keys(WORKFLOWS).forEach(function(key, i) {
      var wf = WORKFLOWS[key];
      html += '<div style="font-size:14px;font-weight:700;color: var(--text);margin:'+(i ? '24px' : '0')+' 0 4px">'+wf.name+'</div>';
      wf.gates.forEach(function(gate) {
        var gateTasks = FORECAST_TASKS.filter(function(t){ return t.gate === gate.num && wf.tasks.indexOf(t) >= 0; });
        if (!gateTasks.length) return;
        html += '<div style="font-size:12px;font-weight:700;color:'+GATE_TEXT[gate.num]+';margin:10px 0 6px;letter-spacing:0.06em;text-transform:uppercase">Gate '+gate.num+' · '+gate.name+'</div>';
        gateTasks.forEach(function(t) {
          var val = baseline.taskHours[t.id] || '';
          html += '<div class="baseline-row">' +
            '<span class="baseline-row-label">'+t.id+' '+t.name+'</span>' +
            '<input class="baseline-input" type="number" min="0" step="0.5" id="bh-'+t.id.replace('-','_')+'" value="'+val+'" placeholder="0">' +
            '<span class="baseline-unit">小時 / 小節</span>' +
          '</div>';
        });
      });
    });
    taskRows.innerHTML = html;
  }
  applyBaselineAccess();
  renderFormForecasts();
  var body = document.getElementById('baseline-body');
  if (body && !body.dataset.previewBound) {
    body.dataset.previewBound = '1';
    body.addEventListener('input', renderFormForecasts);
  }
}

// Live 預計完工 preview in the settings form, computed from the unsaved inputs
function renderFormForecasts() {
  var taskHours = {};
  FORECAST_TASKS.forEach(function(t) {
    var el = document.getElementById('bh-'+t.id.replace('-','_'));
    taskHours[t.id] = el ? (parseFloat(el.value) || 0) : (parseFloat(baseline.taskHours[t.id]) || 0);
  });
  MODULES.forEach(function(mod) {
    var out = document.getElementById('bf-'+mod);
    if (!out) return;
    var dateEl = document.getElementById('bs-'+mod);
    var vEl    = document.getElementById('bv-'+mod);
    var wEl    = document.getElementById('bw-'+mod);
    var count  = vEl ? (parseInt(vEl.value) || 0) : getModuleSectionCount(mod);
    if (count <= 0) count = SECTIONS_PER_MODULE;
    var f = computeModuleForecast(mod, { start: dateEl ? dateEl.value : undefined, count: count, taskHours: taskHours, workflow: wEl ? wEl.value : undefined });
    if (!f.completionDate) {
      out.textContent = !f.totalHours ? '請先填寫每小節任務時數' : '請填寫起算日期';
      out.classList.add('empty');
    } else {
      var d = f.completionDate;
      out.textContent = d.getFullYear() + '/' + formatDate(d) + '・共 ' + f.weeksTotal + ' 週・' + f.totalHours + ' 小時' +
        (f.missingCalendar ? '（部分日期無國定假日資料，只扣週末）' : '');
      out.classList.remove('empty');
    }
  });
}

