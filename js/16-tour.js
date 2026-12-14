/* ═══ 使用說明：每頁的「？」導覽，一次框出一個區塊，按「下一步」往下看 ═══
   sel  = the block to outline (inside #page-<id>); steps whose block is missing or hidden are skipped
   head = heading inside the block that gets its own small「？」, which opens the guide at that step */
var SHEET_TOUR = [
  { sel: '.sheet-top', title: '和試算表同步',
    body: '和 Google 試算表雙向同步、每分鐘更新；在這裡改會直接寫回試算表。' },
  { sel: '.focus-changes', head: '.focus-head h4', title: '有變化',
    body: '一列一張卡，列出改了哪一欄、改成什麼。可切換今天／近 3 天／近 7 天，點卡片跳到那一格。' },
  { sel: '.focus-discuss', head: '.focus-head h4', title: '待討論',
    body: '點任一格可「標記待討論」，討論完按「已處理」。備註裡有「待確認」「？」的格子會自動列入。' },
  { sel: '.focus-missing', head: '.focus-head h4', title: '還缺資料',
    body: '依章節列出還沒填的格子，點一下只顯示有缺的列，空格用橘框標出。' },
  { sel: '.sheet-controls', title: '篩選表格',
    body: '切換工作表、章節、搜尋文字；「欄位」可隱藏欄位，「只看缺資料」只留有空格的列。' },
  { sel: '.sheet-table-wrap', title: '查看與編輯',
    body: '點格子看內容與連結，雙擊或 F2 直接改，⌘／Ctrl＋Enter 儲存。檔案晶片貼雲端硬碟網址即可更換。' }
];
var TOURS = {
  weekly: [
    { sel: '.weekly-topbar', head: '.sec-label', title: '這頁在看什麼',
      body: 'KR 能不能如期達標。右上「完工預測設定」可調整各模組起算日與工時。' },
    { sel: '.board-head', title: '結論',
      body: '大標是照近 4 週速度的推估，三個數字都達標才算穩；右邊是目前完成度。' },
    { sel: '#week-card', head: '.chart-card-title', title: '本週變動',
      body: '部門會議先看這裡（每週四起算，週三 18:30 結算）：卡關的地方、本週完成了什麼、試算表的待討論與新備註。滑過卡關的票卡看細節，點項目直接跳過去。' },
    { sel: '.board-card', head: '.chart-card-title', title: '出發看板',
      body: '模組依預計完工排序。亮起的是有變動的模組，點一下就算看過。' },
    { sel: '.chart-card:has(#kr-burnup-chart)', head: '.chart-card-title', title: 'KR 進度與預測',
      body: '上方是目標、需要的週速度與實際速度；實線在虛線（應達線）下方代表落後。' },
    { sel: '.charts-stack', head: '.chart-card-title', title: '模組完成度趨勢',
      body: '切換整體或單一模組；點長條看那週完成了哪些小節。' }
  ],
  okr: [
    { sel: '.okr-top', head: '.section-title', title: '選季度',
      body: '右上切換季度；Daniel 和管理員可新增或編輯目標。' },
    { sel: '.okr-obj-head', title: '目標與 OKR 分數',
      body: 'OKR 分數是各 KR 達成率的平均；時間條是本季已過多少。' },
    { sel: '.okr-kr', title: '每一個 KR',
      body: '進度條上兩個標記是目標與「今天應達」，沒超過應達就顯示落後。' },
    { sel: '.okr-update', title: '填報進度',
      body: '手動填報的 KR 在這裡填百分比和近況，按「更新進度」。' },
    { sel: '.okr-rule', title: '怎麼計算',
      body: '達成率、OKR 分數與應達線的算法。' }
  ],
  overview: [
    { sel: '#ov-project', title: '整體完成度',
      body: '整個專案的完成度，是各模組完成度的平均。' },
    { sel: '#ov-module-cards', title: '模組',
      body: '點一列展開各 Gate 與小節進度；已完成的模組收在最下面。這頁只能看。' }
  ],
  tracker: [
    { sel: '.reporter-module-bar', title: '選模組與小節',
      body: '上排選模組、下拉選小節；綠點代表即時同步中。' },
    { sel: '.tsum', title: '模組進度',
      body: '模組完成度與各 Gate 還缺幾個節點。滑過小節編號看缺哪幾步，點一下跳到那一節填報。' },
    { sel: '#tracker-assist', title: '我的待處理',
      body: '你手上可以做的任務，點一下直接跳過去。' },
    { sel: '#gates-grid', title: '填報進度',
      body: '按「未開始／進行中／完成」回報；只能填自己的任務，前置沒完成時會提示。' },
    { sel: '#members', head: '.section-title', title: '組員狀態',
      body: '每個人在這個小節的完成情況，預設收合。' }
  ],
  flow: [
    { sel: '#phases', head: '.section-title', title: '製作流程圖',
      body: '從取得原檔到上架分成 4 個 Gate，顏色代表負責人；前一關完成後一關才能開始。' },
    { sel: '#team', head: '.section-title', title: '負責人與交接',
      body: '每個人負責哪些任務、做完交給誰。' },
    { sel: '#outputs', head: '.section-title', title: '最終交付項目',
      body: '每個模組最後要交出的成品。' }
  ],
  video: SHEET_TOUR,
  material: SHEET_TOUR
};
var TOUR_PAGE_NAMES = { weekly: '專案概況', okr: 'OKR', overview: '整體專案進度', tracker: '進度填報', flow: '流程分工', video: '影片清單', material: '教材總表' };
var TOUR_Q = '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9.1 9a3 3 0 0 1 5.8 1c0 2-3 2.5-3 4.5"/><path d="M12 18h.01"/></svg>';

function activePageId() {
  var p = document.querySelector('.page.active');
  return p ? p.id.replace(/^page-/, '') : '';
}
function tourBlock(page, step) {
  var root = document.getElementById('page-' + page);
  var el = root && root.querySelector(step.sel);
  if (!el) return null;
  var r = el.getBoundingClientRect();
  return r.width && r.height ? el : null;
}

// Small「？」next to each section heading; added again whenever a page re-renders
function tourMarkHeads(page) {
  var steps = TOURS[page];
  if (!steps) return;
  steps.forEach(function(step, i) {
    if (!step.head) return;
    var block = tourBlock(page, step);
    var h = block && block.querySelector(step.head);
    if (!h || h.querySelector('.tour-q')) return;
    var b = document.createElement('button');
    b.type = 'button';
    b.className = 'tour-q';
    b.setAttribute('aria-label', '「' + step.title + '」怎麼用');
    b.title = '「' + step.title + '」怎麼用';
    b.innerHTML = TOUR_Q;
    b.addEventListener('click', function(e) { e.stopPropagation(); e.preventDefault(); startTour(page, step); });
    h.appendChild(b);
  });
}
var tourMarkTimer = null;
function tourMarkSoon() {
  clearTimeout(tourMarkTimer);
  tourMarkTimer = setTimeout(function() {
    var page = activePageId();
    tourMarkHeads(page);
    var fab = document.getElementById('tour-fab');
    if (fab) {
      fab.hidden = !TOURS[page];
      fab.setAttribute('aria-label', (TOUR_PAGE_NAMES[page] || '這一頁') + '使用說明');
      fab.title = (TOUR_PAGE_NAMES[page] || '這一頁') + '使用說明';
    }
  }, 250);
}
if (window.MutationObserver) {
  new MutationObserver(function(list) {
    // Ignore the guide's own buttons
    if (list.every(function(m){ return [].every.call(m.addedNodes, function(n){ return n.classList && n.classList.contains('tour-q'); }) && !m.removedNodes.length; })) return;
    tourMarkSoon();
  }).observe(document.getElementById('panel'), { childList: true, subtree: true });
}

var tour = null;  // { page, steps, i, ring, pop, lastFocus }
function startTour(page, fromStep) {
  page = page || activePageId();
  var steps = (TOURS[page] || []).filter(function(s){ return tourBlock(page, s); });
  if (!steps.length) { showToast('這一頁還在載入，稍後再看說明'); return; }
  endTour(true);
  closeSidebarMenu();
  var ring = document.createElement('div');
  ring.className = 'tour-ring';
  ring.setAttribute('aria-hidden', 'true');
  var pop = document.createElement('div');
  pop.className = 'tour-pop';
  pop.setAttribute('role', 'dialog');
  pop.setAttribute('aria-modal', 'false');
  pop.setAttribute('aria-labelledby', 'tour-title');
  document.body.appendChild(ring);
  document.body.appendChild(pop);
  tour = { page: page, steps: steps, i: Math.max(0, steps.indexOf(fromStep)), ring: ring, pop: pop, lastFocus: document.activeElement };
  document.body.classList.add('tour-on');
  pop.addEventListener('click', function(e) {
    var b = e.target.closest('[data-tour]');
    if (!b) return;
    if (b.dataset.tour === 'next') tourGo(1);
    else if (b.dataset.tour === 'prev') tourGo(-1);
    else endTour();
  });
  tourShow();
}
function tourGo(d) {
  if (!tour) return;
  var n = tour.i + d;
  if (n >= tour.steps.length) { endTour(); return; }
  if (n < 0) return;
  tour.i = n;
  tourShow();
}
function tourShow() {
  var t = tour, step = t.steps[t.i];
  var el = tourBlock(t.page, step);
  if (!el) {  // the block went away (page re-rendered differently): skip it
    t.steps.splice(t.i, 1);
    if (!t.steps.length) { endTour(); return; }
    if (t.i >= t.steps.length) t.i = t.steps.length - 1;
    tourShow(); return;
  }
  t.el = el;
  var last = t.i === t.steps.length - 1;
  t.pop.innerHTML =
    '<div class="tour-top"><span class="tour-count">' + (TOUR_PAGE_NAMES[t.page] || '') + '・' + (t.i + 1) + ' / ' + t.steps.length + '</span>' +
      '<button type="button" class="tour-x" data-tour="close" aria-label="關閉說明"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18"/></svg></button></div>' +
    '<h3 class="tour-title" id="tour-title">' + escHtml(step.title) + '</h3>' +
    '<p class="tour-body">' + escHtml(step.body) + '</p>' +
    '<div class="tour-dots" aria-hidden="true">' + t.steps.map(function(s, k){ return '<i' + (k === t.i ? ' class="on"' : '') + '></i>'; }).join('') + '</div>' +
    '<div class="tour-actions">' +
      (t.i > 0 ? '<button type="button" class="sc-btn ghost" data-tour="prev">上一步</button>' : '') +
      '<button type="button" class="sc-btn" data-tour="next">' + (last ? '看完了' : '下一步') + '</button>' +
    '</div>';
  var reduce = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;
  var r = el.getBoundingClientRect();
  el.style.scrollMarginTop = innerWidth <= 900 ? '96px' : '24px';
  el.style.scrollMarginBottom = innerWidth <= 640 ? '280px' : '24px';
  el.scrollIntoView({ block: r.height > innerHeight * 0.55 ? 'start' : 'center', behavior: reduce ? 'auto' : 'smooth' });
  tourPlace();
  // Smooth scrolling moves the block for a moment; follow it, then settle
  clearTimeout(t.settle);
  t.settle = setTimeout(tourPlace, reduce ? 0 : 450);
  var next = t.pop.querySelector('[data-tour="next"]');
  if (next) next.focus({ preventScroll: true });
}
function tourPlace() {
  if (!tour || !tour.el) return;
  var r = tour.el.getBoundingClientRect(), pad = 6;
  var topBar = innerWidth <= 900 ? 76 : 8;
  var top = Math.max(topBar, r.top - pad), bottom = Math.min(innerHeight - 8, r.bottom + pad);
  var ring = tour.ring;
  ring.style.left = (r.left - pad) + 'px';
  ring.style.top = top + 'px';
  ring.style.width = (r.width + pad * 2) + 'px';
  ring.style.height = Math.max(0, bottom - top) + 'px';
  var pop = tour.pop, w = pop.offsetWidth, h = pop.offsetHeight;
  if (innerWidth <= 640) { pop.style.left = '12px'; pop.style.top = (innerHeight - h - 12) + 'px'; return; }
  var left = Math.max(16, Math.min(r.left, innerWidth - w - 16));
  var y;
  if (r.bottom + 14 + h <= innerHeight - 16) y = r.bottom + 14;
  else if (r.top - 14 - h >= 16) y = r.top - 14 - h;
  else { y = innerHeight - h - 20; left = Math.max(16, Math.min(r.right - w - 20, innerWidth - w - 16)); }
  pop.style.left = left + 'px';
  pop.style.top = y + 'px';
}
function endTour(silent) {
  if (!tour) return;
  clearTimeout(tour.settle);
  tour.ring.remove(); tour.pop.remove();
  document.body.classList.remove('tour-on');
  var back = tour.lastFocus;
  tour = null;
  if (!silent && back && document.contains(back)) back.focus({ preventScroll: true });
}
window.addEventListener('scroll', function(){ if (tour) tourPlace(); }, true);
window.addEventListener('resize', function(){ if (tour) tourPlace(); });
document.addEventListener('keydown', function(e) {
  if (!tour) return;
  if (e.key === 'Escape') { e.preventDefault(); endTour(); }
  else if (e.key === 'ArrowRight' && !e.target.closest('input, textarea, select')) { e.preventDefault(); tourGo(1); }
  else if (e.key === 'ArrowLeft' && !e.target.closest('input, textarea, select')) { e.preventDefault(); tourGo(-1); }
});

