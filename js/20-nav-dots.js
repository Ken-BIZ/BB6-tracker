/* ═══ 側邊欄紅點：有更新或待查看的內容 ═══
   Per browser. Each item stays until you go to it: a sheet edit or 待討論 when you jump to its row,
   a task that became ready when you open its 小節 on 進度填報, KR updates when you open OKR.
   「全部標為已讀」 in the list clears a page at once. Reloading never clears anything, and the last
   list shows right away while the data loads again. Hover or focus the item to see the list. */
var NAV_DOT_PAGES = ['video', 'material', 'okr', 'tracker'];
var NAV_DOT_NAMES = { video: '影片清單', material: '教材總表', okr: 'OKR', tracker: '進度填報' };
var navDotLists = {}, navDotTimer = null, navHintFor = null, navHintHide = null;
function navActivePage() { var p = document.querySelector('.page.active'); return p ? p.id.replace(/^page-/, '') : ''; }
function navTaskKey(o) { return o.mod + '|' + o.sec + '|' + o.t.id; }
function navReadyTasks() { return memberOpenTasks(currentMember).filter(function(o){ return !o.doing; }); }
function navJSON(k, dflt) { try { var v = JSON.parse(storeGet(k)); return v == null ? dflt : v; } catch (e) { return dflt; } }
// Start counting from the first time this browser sees the page, so old history does not light up
function navSeenAt(p) {
  var t = Number(storeGet('bb6-dot-seen-' + p)) || 0;
  if (!t) storeSet('bb6-dot-seen-' + p, String(Date.now()));
  return t;
}
// Read sheet items: key -> when read; anything older than the 14-day log window is dropped
function navReadSet(p) { return navJSON('bb6-dot-read-' + p, {}); }
function navSaveRead(p, set) {
  var cut = Date.now() - 15 * 86400000;
  Object.keys(set).forEach(function(k){ if (set[k] < cut) delete set[k]; });
  storeSet('bb6-dot-read-' + p, JSON.stringify(set));
}
// A sheet edit by the signed-in member, whether made here (name) or in the spreadsheet (email)
function navIsMe(by) {
  if (!currentMember) return false;
  var me = currentMember.toLowerCase(), who = sheetWho(by).toLowerCase();
  return who === me || who.split(/[._-]/)[0] === me;
}
function navSheetRow(x) { var pos = sheetParseA1(String(x.cell).split(':')[0]); return x.sheet + '!' + (pos ? pos.r : x.cell); }
// Items for one page, or null while its data is not loaded yet
function navDotItems(p) {
  if (p === 'video' || p === 'material') {
    var st = sheetState[p];
    if (!st || !st.data) return null;
    var since = navSeenAt(p);
    if (!since) return [];
    var read = navReadSet(p);
    function fresh(k, at, by) { return !read[k] && new Date(at).getTime() > since && !navIsMe(by); }
    var flags = (st.data.flags || []).filter(function(f){ return f.status === '待討論' && f.kind !== '自動' && fresh('f|' + f.id, f.at, f.by); })
      .map(function(f){ return { k: 'f|' + f.id, row: navSheetRow(f), go: { sheet: f.sheet, cell: f.cell },
        html: '<b>待討論</b>・' + escHtml((f.row || f.cell) + ' ' + (f.column || '')) + (f.note ? '：' + escHtml(f.note) : '') + '（' + escHtml(sheetWho(f.by)) + '）' }; });
    var edits = sheetKeptChanges(st, st.changes).filter(function(c){ return fresh('c|' + c.sheet + '!' + c.cell + '|' + c.at, c.at, c.by); })
      .map(function(c){ return { k: 'c|' + c.sheet + '!' + c.cell + '|' + c.at, row: navSheetRow(c), go: { sheet: c.sheet, cell: c.cell },
        html: '<b>' + escHtml(sheetWho(c.by)) + '</b> 改了 ' + escHtml((c.row || c.cell) + ' ' + (c.column || '')) + (c.to ? '：' + escHtml(c.to) : '') }; });
    return flags.concat(edits);
  }
  if (p === 'okr') {
    if (!okr.loaded) return null;
    var since2 = navSeenAt('okr');
    if (!since2) return [];
    return okr.updates.filter(function(u){ return new Date(u.created_at).getTime() > since2 && u.member !== currentMember; })
      .map(function(u) {
        var kr = okr.krs.filter(function(k){ return k.id === u.kr_id; })[0];
        return { k: 'u|' + u.id, html: '<b>' + escHtml(u.member || '有人') + '</b> 更新 ' + escHtml(kr ? kr.title : 'KR') + '：' + fmtNum(Number(u.value)) + (u.note ? '・' + escHtml(u.note) : '') };
      });
  }
  if (p === 'tracker') {
    if (!currentMember || !boardDataReady()) return null;
    var key = 'bb6-dot-tasks-' + currentMember, ready = navReadyTasks();
    if (storeGet(key) === null) { storeSet(key, JSON.stringify(ready.map(navTaskKey))); return []; }
    var known = {};
    navJSON(key, []).forEach(function(k){ known[k] = true; });
    return ready.filter(function(o){ return !known[navTaskKey(o)]; })
      .map(function(o){ return { k: navTaskKey(o), go: { mod: o.mod, sec: o.sec }, html: '<b>' + o.mod + ' ' + escHtml(o.sec) + '</b>・' + escHtml(o.t.name) + ' 可以開始了' }; });
  }
  return [];
}
// Going to a row on a sheet page reads every item on that row
function navReadSheetRow(src, sheetName, cell) {
  if (NAV_DOT_PAGES.indexOf(src) < 0) return;
  var row = navSheetRow({ sheet: sheetName, cell: cell }), read = navReadSet(src), now = Date.now(), hit = false;
  (navDotLists[src] || []).forEach(function(it){ if (it.row === row) { read[it.k] = now; hit = true; } });
  if (hit) { navSaveRead(src, read); navDotsSoon(); }
}
// Opening a 小節 on 進度填報 reads the tasks there that became ready
function navReadSection(mod, sec) {
  if (!currentMember || !boardDataReady()) return;
  var key = 'bb6-dot-tasks-' + currentMember, known = navJSON(key, []), add = false;
  navReadyTasks().forEach(function(o){ var k = navTaskKey(o); if (o.mod === mod && o.sec === sec && known.indexOf(k) < 0) { known.push(k); add = true; } });
  if (add) { storeSet(key, JSON.stringify(known)); navDotsSoon(); }
}
function navReadAll(p) {
  if (p === 'tracker') { if (currentMember && boardDataReady()) storeSet('bb6-dot-tasks-' + currentMember, JSON.stringify(navReadyTasks().map(navTaskKey))); }
  else { storeSet('bb6-dot-seen-' + p, String(Date.now())); storeSet('bb6-dot-read-' + p, '{}'); }
  storeSet('bb6-dot-cache-' + p, '[]');
  navHintClose();
  renderNavDots();
}
function navGo(p, i) {
  var it = (navDotLists[p] || [])[i];
  navHintClose();
  if (!it) return;
  if (p === 'video' || p === 'material') openSheetAt(p, it.go.sheet, it.go.cell);
  else if (p === 'tracker') { switchPage('tracker'); goToTaskAndShow(it.go.mod, it.go.sec); }
  else switchPage(p);
}
function renderNavDots() {
  var active = navActivePage();
  // On 進度填報 the 小節 on screen counts as seen; OKR counts as seen while it is open
  if (active === 'tracker') navReadSection(currentModule, currentSection);
  if (active === 'okr' && okr.loaded) { storeSet('bb6-dot-seen-okr', String(Date.now())); storeSet('bb6-dot-cache-okr', '[]'); }
  NAV_DOT_PAGES.forEach(function(p) {
    var tab = document.getElementById('tab-' + p);
    if (!tab) return;
    var items = navDotItems(p);
    // Data still loading after a reload: keep showing the last list instead of dropping the dot
    if (items === null) items = navJSON('bb6-dot-cache-' + p, []);
    else storeSet('bb6-dot-cache-' + p, JSON.stringify(items));
    navDotLists[p] = items;
    if (p === active) items = [];
    var box = tab.querySelector('.sb-ico-box');
    if (!box) {
      var ico = tab.querySelector('.sb-ico');
      box = document.createElement('span');
      box.className = 'sb-ico-box';
      ico.parentNode.insertBefore(box, ico);
      box.appendChild(ico);
      box.insertAdjacentHTML('beforeend', '<span class="sb-dot" hidden></span><span class="sr-only nav-dot-sr"></span>');
      tab.setAttribute('data-title', tab.title);
      tab.addEventListener('mouseenter', function(){ navHintShow(p); });
      tab.addEventListener('focus', function(){ navHintShow(p); });
      tab.addEventListener('mouseleave', navHintLater);
      tab.addEventListener('blur', navHintLater);
    }
    var on = items.length > 0;
    box.querySelector('.sb-dot').hidden = !on;
    box.querySelector('.nav-dot-sr').textContent = on ? '，' + items.length + ' 項待查看' : '';
    // The list replaces the browser's own title tooltip while there is something to see
    if (on) tab.removeAttribute('title'); else tab.title = tab.getAttribute('data-title');
    if (navHintFor === p) { if (on) navHintFill(p); else navHintClose(); }
  });
}
function navDotsSoon() { clearTimeout(navDotTimer); navDotTimer = setTimeout(renderNavDots, 300); }

function navHintEl() {
  var el = document.getElementById('nav-hint');
  if (el) return el;
  el = document.createElement('div');
  el.id = 'nav-hint';
  el.className = 'nav-hint';
  el.setAttribute('role', 'group');
  if ('showPopover' in el) el.setAttribute('popover', 'manual');   // top layer: never clipped by the sidebar
  el.addEventListener('mouseenter', function(){ clearTimeout(navHintHide); });
  el.addEventListener('mouseleave', navHintLater);
  el.addEventListener('focusin', function(){ clearTimeout(navHintHide); });
  el.addEventListener('focusout', function(e){ if (!el.contains(e.relatedTarget)) navHintLater(); });
  document.body.appendChild(el);
  return el;
}
function navHintFill(p) {
  var items = navDotLists[p] || [], MAX = 6, el = navHintEl();
  el.setAttribute('aria-label', NAV_DOT_NAMES[p] + '待查看');
  el.innerHTML = '<div class="nav-hint-head">' + NAV_DOT_NAMES[p] + '・' + items.length + ' 項待查看</div>' +
    '<ul>' + items.slice(0, MAX).map(function(t, i){ return '<li><button type="button" class="nav-hint-go" onclick="navGo(\'' + p + '\',' + i + ')">' + t.html + '</button></li>'; }).join('') + '</ul>' +
    '<div class="nav-hint-foot">' + (items.length > MAX ? '<span>另外還有 ' + (items.length - MAX) + ' 項</span>' : '<span>點一項就會帶你過去</span>') +
      '<button type="button" class="nav-hint-all" onclick="navReadAll(\'' + p + '\')">全部標為已讀</button></div>';
}
function navHintShow(p) {
  clearTimeout(navHintHide);
  if (!(navDotLists[p] || []).length) { navHintClose(); return; }
  var el = navHintEl(), tab = document.getElementById('tab-' + p);
  if (el.previousElementSibling !== tab) { navHintClose(); tab.after(el); }
  navHintFill(p);
  navHintFor = p;
  tab.setAttribute('aria-describedby', 'nav-hint');
  if (el.showPopover) { if (!el.matches(':popover-open')) el.showPopover(); } else el.classList.add('open');
  // Beside the item; below it when the sidebar is the phone menu and there is no room on the right
  var r = tab.getBoundingClientRect(), w = el.offsetWidth, h = el.offsetHeight;
  // On desktop the drawer may still be opening: line up with where the item ends once it is open
  var right = window.matchMedia('(min-width: 901px)').matches ? Math.max(r.right, document.getElementById('sidebar').getBoundingClientRect().left + parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--drawer-w-open')) - parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--drawer-pad'))) : r.right;
  var left = right + 10, top = r.top;
  if (left + w > window.innerWidth - 12) { left = Math.max(12, r.left); top = r.bottom + 6; }
  top = Math.max(12, Math.min(top, window.innerHeight - h - 12));
  el.style.left = left + 'px';
  el.style.top = top + 'px';
}
function navHintClose() {
  clearTimeout(navHintHide);
  var el = document.getElementById('nav-hint');
  if (el) { if (el.hidePopover && el.matches(':popover-open')) el.hidePopover(); el.classList.remove('open'); }
  if (navHintFor) { var tab = document.getElementById('tab-' + navHintFor); if (tab) tab.removeAttribute('aria-describedby'); }
  navHintFor = null;
}
// A short grace period so the pointer can move onto the list (WCAG 1.4.13)
function navHintLater() { clearTimeout(navHintHide); navHintHide = setTimeout(navHintClose, 250); }
document.addEventListener('keydown', function(e) {
  if (e.key !== 'Escape' || !navHintFor) return;
  var tab = document.getElementById('tab-' + navHintFor), inside = document.getElementById('nav-hint').contains(document.activeElement);
  navHintClose();
  if (inside && tab) tab.focus();
});
// Keep the sheet data fresh for the dots while working on other pages (ensureSheetData skips it when recent)
setInterval(function() {
  if (document.hidden || !db) return;
  ['video', 'material'].forEach(function(src){ if (sheetActive !== src) ensureSheetData(src); });
  // Only the newest KR updates, merged in without redrawing the OKR views
  if (okr.loaded && db) db.from('okr_updates').select('*').order('created_at', { ascending: false }).limit(30).then(function(res) {
    if (res.error || !res.data) return;
    var have = {};
    okr.updates.forEach(function(u){ have[u.id] = true; });
    var added = res.data.filter(function(u){ return !have[u.id]; });
    if (!added.length) return;
    okr.updates = added.concat(okr.updates);
    navDotsSoon();
  });
}, 5 * 60000);

// From 本週變動 to a cell on a sheet page
function openSheetAt(src, sheetName, cell) {
  var st = sheetState[src];
  if (st) st.jumpTo = { sheet: sheetName, cell: cell };
  switchPage(src);
  if (st && st.data) setTimeout(function(){ if (st.jumpTo) { var j = st.jumpTo; st.jumpTo = null; sheetJump(src, j.sheet, j.cell); } }, 60);
}

function wkPanel(title, n, unit, body, emptyText) {
  return '<div class="wk-panel-head"><h4 class="wk-h">' + title + '</h4>' + (n === null ? '' : '<span class="focus-n">' + flap(String(n)) + '<small>' + unit + '</small></span>') + '</div>' +
    (body ? '<div class="wk-list">' + body + '</div>' : emptyText ? '<p class="focus-empty">' + emptyText + '</p>' : '');
}
function renderWeekChanges() {
  var range = document.getElementById('wk-range');
  if (!range) return;
  var start = weekStart();
  var thu = new Date(start.getTime() + 86400000), wed = new Date(start.getTime() + 7 * 86400000);
  range.textContent = (thu.getMonth() + 1) + '/' + thu.getDate() + '（四）～ ' + (wed.getMonth() + 1) + '/' + wed.getDate() + '（三）18:30';

  // 本週進度：本週有回報完成、現在也仍是完成的節點
  var prog = document.getElementById('wk-progress');
  if (prog) {
    if (!lastLogData || !boardDataReady()) {
      prog.innerHTML = wkPanel('本週完成', null, '', '', '讀取中…');
    } else {
      var seen = {}, byMod = {}, byWho = {}, n = 0;
      lastLogData.forEach(function(r) {
        if (r.score < 10 || logTime(r.ts) < start) return;
        var key = r.mod + '|' + r.sec + '|' + r.taskId;
        if (seen[key] || getScore(r.taskId, r.mod, r.sec) < 10) return;
        seen[key] = true; n++;
        byMod[r.mod] = (byMod[r.mod] || 0) + 1;
        if (r.member) byWho[r.member] = (byWho[r.member] || 0) + 1;
      });
      var mods = Object.keys(byMod).sort(function(a, b){ return byMod[b] - byMod[a]; });
      var who = Object.keys(byWho).sort(function(a, b){ return byWho[b] - byWho[a]; });
      prog.innerHTML = wkPanel('本週完成', n, '個節點', n ? (
        '<div class="wk-sub">依模組</div><div class="wk-chips">' + mods.map(function(m) {
          return '<button type="button" class="wk-chip" onclick="switchPage(\'tracker\');switchRModule(\'' + m + '\')">' + m + '<b>' + byMod[m] + '</b></button>';
        }).join('') + '</div>' +
        '<div class="wk-sub">依回報人</div><div class="wk-who">' + who.map(function(w) {
          return '<span>' + escHtml(w) + ' <b>' + byWho[w] + '</b></span>';
        }).join('') + '</div>') : '', '本週還沒有完成的節點。');
    }
  }

  // 待討論 and 本週備註 from both sheets
  var dis = document.getElementById('wk-discuss'), notes = document.getElementById('wk-notes');
  var items = [], noteRows = [], loaded = 0, failed = [];
  ['video', 'material'].forEach(function(src) {
    var st = sheetState[src];
    if (!st || !st.data) { if (weekSheetsFailed[src]) failed.push(SHEET_META[src].title); return; }
    loaded++;
    var title = SHEET_META[src].title, d = sheetDiscussItems(st);
    d.open.forEach(function(f) {
      items.push({ src: src, title: title, sheet: f.sheet, cell: f.cell, where: f.row || f.cell, col: f.column, text: f.note || '（沒寫要討論什麼）', meta: sheetWho(f.by) + ' 標記・' + sheetWhen(f.at) });
    });
    d.auto.forEach(function(a) {
      items.push({ src: src, title: title, sheet: a.sheet, cell: a.cell, where: a.label, col: a.column, text: a.text, meta: '備註裡有「' + a.hit + '」' });
    });
    (st.changes || []).forEach(function(x) {
      if (new Date(x.at) < start || !String(x.to).trim() || String(x.cell).indexOf(':') >= 0) return;
      if (!SHEET_NOTE_COL_RE.test(x.column || '')) return;
      noteRows.push({ src: src, title: title, x: x });
    });
  });
  noteRows.sort(function(a, b){ return String(b.x.at).localeCompare(String(a.x.at)); });
  function item(src, title, sheet, cell, where, col, text, meta) {
    return '<button type="button" class="wk-item" data-src="' + src + '" data-sheet="' + escHtml(sheet) + '" data-cell="' + escHtml(cell) + '" onclick="openSheetAt(this.dataset.src, this.dataset.sheet, this.dataset.cell)">' +
      '<span class="wk-item-where"><span class="focus-tab">' + title + '</span>' + escHtml(where) + (col ? '<span class="chg-col">' + escHtml(col) + '</span>' : '') + '</span>' +
      '<span class="wk-item-text">' + escHtml(text) + '</span>' +
      '<span class="wk-item-meta">' + escHtml(meta) + '</span></button>';
  }
  // A failed sheet counts as settled: show what did load, and name the one that didn't with a retry
  var waiting = loaded + failed.length < 2;
  var failLine = failed.length ? '<p class="wk-fail" role="status">讀不到「' + failed.join('」「') + '」・' +
    '<button type="button" class="wk-retry" onclick="weekSheetsRetry()">再試一次</button></p>' : '';
  function emptyText(none) { return waiting ? '讀取試算表中…' : failed.length === 2 ? '' : none; }   // both failed: the retry line says it all
  if (dis) dis.innerHTML = wkPanel('待討論', (waiting && !items.length) || failed.length === 2 ? null : items.length, '項',
    items.map(function(i){ return item(i.src, i.title, i.sheet, i.cell, i.where, i.col, i.text, i.meta); }).join(''),
    emptyText(failed.length ? '讀到的試算表目前沒有待討論的項目。' : '兩份試算表目前沒有待討論的項目。')) + failLine;
  if (notes) notes.innerHTML = wkPanel('本週新備註', (waiting && !noteRows.length) || failed.length === 2 ? null : noteRows.length, '筆',
    noteRows.slice(0, 40).map(function(r) {
      return item(r.src, r.title, r.x.sheet, r.x.cell, r.x.row || r.x.cell, r.x.column, r.x.to, sheetWho(r.x.by) + '・' + sheetWhen(r.x.at));
    }).join(''),
    emptyText(failed.length ? '讀到的試算表本週備註欄沒有新內容。' : '本週試算表的備註欄沒有新內容。')) + failLine;
}

