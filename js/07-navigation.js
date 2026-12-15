/* ═══════════════════════════════════════════════════════════
   PAGE / MODULE / SECTION SWITCHING
═══════════════════════════════════════════════════════════ */
function switchPage(page) {
  document.querySelectorAll('.page').forEach(function(p){ p.classList.remove('active'); });
  document.querySelectorAll('.page-tab').forEach(function(t){ t.classList.remove('active'); });
  document.getElementById('page-' + page).classList.add('active');
  document.getElementById('tab-'  + page).classList.add('active');
  var activeTab = document.getElementById('tab-' + page);
  var tabRow = activeTab.parentNode;
  if (tabRow.scrollWidth > tabRow.clientWidth) tabRow.scrollLeft = activeTab.offsetLeft - (tabRow.clientWidth - activeTab.offsetWidth) / 2;
  document.getElementById('flow-nav').style.display     = page==='flow'     ? 'flex' : 'none';
  document.getElementById('panel-top').style.display    = page==='flow' ? 'flex' : 'none';
  document.querySelectorAll('.sidebar .sb-item[id^="tab-"]').forEach(function(t){ t.removeAttribute('aria-current'); });
  document.getElementById('tab-' + page).setAttribute('aria-current', 'page');
  closeSidebarMenu();
  endTour(true);
  tourMarkSoon();
  if (page === 'tracker') openTrackerOnMyWork();
  if (page === 'video' || page === 'material') sheetOpen(page); else sheetClose();
  // Opening a page hides its dot; items only clear once you go to them (see 側邊欄紅點)
  navHintClose(); renderNavDots();
  window.scrollTo({ top:0, behavior:'smooth' });
  if (page === 'overview') {
    MODULES.forEach(function(m){ subscribeModule(m); });
    renderOverview();
    loadOKR();
    loadLogData().then(renderOverview);
  }
  if (page === 'weekly') {
    MODULES.forEach(function(m){ subscribeModule(m); });
    loadBaseline();
    renderWeekly();
    loadOKR();
  }
  if (page === 'okr') {
    MODULES.forEach(function(m){ subscribeModule(m); });
    renderOKR();
    loadOKR();
    loadLogData().then(renderOKR);
  }
}
function renderReporterTabs() {
  var container = document.getElementById('reporter-tabs');
  if (!container) return;
  container.innerHTML = MODULES.map(function(mod, i) {
    var isActive = (mod === currentModule);
    var done = modulePct(mod) >= 100;
    var name = (baseline.moduleNames[mod] || '').trim();
    var tip = mod + (name ? ' ' + name : '') + (done ? '・已完成' : '');   // the chip shows only the code; the name is on hover and for screen readers
    return '<button type="button" class="reporter-tab'+(isActive?' active':'')+(done?' done':'')+'" id="rtab-'+mod+'" title="'+escHtml(tip)+'" aria-label="'+escHtml(tip)+'" aria-pressed="'+isActive+'"'+act('switchRModule', mod)+'>'+
      '<span class="module-dot"></span>'+mod+
    '</button>';
  }).join('');
}

function switchRModule(mod) {
  currentModule = mod;
  MODULES.forEach(function(m){
    var el = document.getElementById('rtab-'+m);
    if (el) el.classList.toggle('active', m===mod);
  });
  var tab = document.getElementById('rtab-'+mod), row = tab && tab.parentNode;
  if (row && row.scrollWidth > row.clientWidth) row.scrollLeft = tab.offsetLeft - (row.clientWidth - tab.offsetWidth) / 2;
  populateSectionSelect();
  currentSection = getSections(mod)[0];
  document.getElementById('section-select').value = currentSection;
  updateReporterHeader();
  subscribeModule(mod);
  renderGates();  // renderKey change triggers full rebuild automatically
  renderMembers();
  navDotsSoon();
}
function switchSection(sec) {
  currentSection = sec;
  navDotsSoon();
  updateReporterHeader();
  renderGates();  // renderKey change triggers full rebuild automatically
  renderMembers();
}
function toggleOvModule(mod) {
  if (currentOvTab !== 'all') return;  // single-module view is always expanded
  ovOpen[mod] = !ovOpen[mod];
  var card = document.getElementById('ov-card-'+mod);
  if (card) card.classList.toggle('open', ovOpen[mod]);
  var head = card && card.querySelector('.ov-module-head');
  if (head) head.setAttribute('aria-expanded', String(!!ovOpen[mod]));
}
function toggleOvDone() {
  ovShowDone = !ovShowDone;
  renderOverview();
}

function renderOverviewTabs() {
  var container = document.getElementById('overview-filter');
  if (!container) return;
  var existing = '<button class="ov-tab active" id="ovtab-all"' + act('switchOvTab', 'all') + '>全部模組</button>';
  var modTabs  = MODULES.map(function(mod) {
    return '<button class="ov-tab" id="ovtab-'+mod+'"'+act('switchOvTab', mod)+'>'+mod+'</button>';
  }).join('');
  container.innerHTML = existing + modTabs;
}

function switchOvTab(tab) {
  currentOvTab = tab;
  document.querySelectorAll('.ov-tab').forEach(function(t){ t.classList.remove('active'); });
  var el = document.getElementById('ovtab-'+tab);
  if (el) el.classList.add('active');
  renderOverview();
}
function populateSectionSelect() {
  var sel      = document.getElementById('section-select');
  var sections = getSections(currentModule);
  if (!sections.length) {
    sel.innerHTML = '<option value="">尚未設定小節數</option>';
    return;
  }
  sel.innerHTML = sections.map(function(s){
    return '<option value="'+s+'">'+s+(sectionPct(currentModule, s) >= 100 ? '・完成' : '')+'</option>';
  }).join('');
}
function updateReporterHeader() {
  var tag   = document.getElementById('reporter-section-tag');
  var title = document.getElementById('reporter-section-title');
  if (tag)   tag.textContent   = currentModule + ' · ' + currentSection;
  if (title) title.textContent = '小節 ' + currentSection + ' 任務進度填報';
  var badge = document.getElementById('reporter-my-badge');
  if (badge) badge.hidden = !currentMember;
}

/* ═══════════════════════════════════════════════════════════
   FLOW PAGE ACCORDION
═══════════════════════════════════════════════════════════ */
function toggleAcc(btn) {
  const item    = btn.closest('.acc-item');
  const body    = item.querySelector('.acc-body');
  const chevron = btn.querySelector('.acc-chevron');
  const isOpen  = item.classList.contains('open');
  item.classList.toggle('open', !isOpen);
  body.style.maxHeight    = isOpen ? '0' : body.scrollHeight + 'px';
  chevron.style.transform = isOpen ? 'rotate(0deg)' : 'rotate(180deg)';
}

