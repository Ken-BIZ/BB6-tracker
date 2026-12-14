/* ═══════════════════════════════════════════════════════════
   影片清單／教材總表：Google 試算表同步（/api/sheets → Apps Script）
   Reads every visible tab, lists the recent edit log, and writes single cells back.
═══════════════════════════════════════════════════════════ */
var SHEET_META = {
  video:    { title: '影片清單', url: 'https://docs.google.com/spreadsheets/d/12gB32w-C7qW1Nz4v58F3VV2Mtwf7tWmat1uKMS0vw84/edit' },
  material: { title: '教材總表', url: 'https://docs.google.com/spreadsheets/d/1GunbUiAYKVnyQYEjV4sLAQaNjBiiOF0D75YVi7QY92Q/edit' }
};
var SHEET_DAYS = 7, SHEET_POLL_MS = 60000;
// 對焦看板 time windows: today, the last 3 days (covers a weekend), the last 7 days
var SHEET_RANGES = [{ d: 1, label: '今天' }, { d: 3, label: '近 3 天' }, { d: 7, label: '近 7 天' }];
// Columns that hold notes: never counted as missing; scanned for things to discuss
var SHEET_NOTE_COL_RE = /備註|紀錄|記錄|意見|回饋|問題|待補|note|comment|remark/i;
var SHEET_NOT_REQUIRED_RE = /備註|紀錄|記錄|概述|說明|停頓|待補|剪掉|應用|意見|回饋|note|comment|remark/i;
var SHEET_DISCUSS_RE = /討論|待確認|需確認|再確認|要確認|確認一下|待定|待決定|比對|[?？]/;
var sheetState = {};      // src → { data, changes, tab, group, q, changeCol, range, missingOnly, seenAt, loading, error, setup, loadedAt }
var sheetActive = null, sheetTimer = null;
var sheetEditing = null;  // { src, td, r, c, before }

function sheetFetch(src, params, opts) {
  opts = Object.assign({ cache: 'no-store' }, opts || {});
  if (authToken) opts.headers = Object.assign({}, opts.headers || {}, { Authorization: 'Bearer ' + authToken });
  return fetch('/api/sheets?src=' + src + (params || ''), opts)
    .then(function(r){ return r.json(); });
}

function sheetNewState(src) {
  var range = Number(storeGet('bb6-sheet-range'));
  return { tab: 0, group: '', q: '', changeCol: '', range: [1, 3, 7].indexOf(range) >= 0 ? range : 3, missingOnly: false, visited: false, seenAt: 0 };
}
function sheetOpen(src) {
  sheetActive = src;
  var st = sheetState[src];
  if (!st) st = sheetState[src] = sheetNewState(src);
  if (!st.visited) {
    // Edits newer than the last visit from this browser are marked 新
    st.visited = true;
    st.seenAt = Number(storeGet('bb6-sheet-seen-' + src)) || 0;
    storeSet('bb6-sheet-seen-' + src, String(Date.now()));
  }
  renderSheetPage(src);
  sheetLoad(src);
  clearInterval(sheetTimer);
  sheetTimer = setInterval(function() {
    if (sheetActive && !document.hidden && !sheetEditing && !sheetPeekEl) sheetLoad(sheetActive, true);
  }, SHEET_POLL_MS);
}
function sheetClose() { sheetActive = null; clearInterval(sheetTimer); }

function sheetLoad(src, quiet) {
  var st = sheetState[src];
  if (!st || st.loading) return;
  st.loading = true;
  if (!quiet) renderSheetStatus(src);
  Promise.all([sheetFetch(src, '&action=read'), sheetFetch(src, '&action=changes&days=' + SHEET_DAYS)]).then(function(res) {
    var d = res[0], c = res[1];
    st.loading = false;
    if (d.setup) { st.setup = true; st.error = null; renderSheetPage(src); return; }
    if (!d.ok) { st.error = d.error || '讀取失敗'; renderSheetPage(src); return; }
    st.setup = false; st.error = null;
    var sig = JSON.stringify([d.sheets, d.flags, d.version]), same = sig === st.sig;
    var shown = !!document.getElementById('sheet-table-' + src);
    st.sig = sig;
    if (!same || !st.data) st.data = prepareSheetData(d);
    if (st.tab >= st.data.sheets.length) st.tab = 0;
    st.changes = c && c.ok ? c.changes : [];
    st.loadedAt = new Date();
    // Page already on screen: refresh in place so the reader keeps their place (never rebuild the page)
    if (shown) sheetRefreshInPlace(src, same);
    else renderSheetPage(src);
    if (st.jumpTo && sheetActive === src) { var j = st.jumpTo; st.jumpTo = null; sheetJump(src, j.sheet, j.cell); }
    navDotsSoon();
  }).catch(function() {
    st.loading = false;
    st.error = '連不上試算表，請稍後再試';
    renderSheetPage(src);
  });
}
/* Background refresh without losing the reader's place: keeps the page scroll anchored to the table,
   the table's own scroll, an open column menu and a focused search box. The table is only redrawn
   when the sheet itself changed, and never while a cell is being edited or a cell card is open. */
function sheetRefreshInPlace(src, same) {
  var wrap = document.getElementById('sheet-table-' + src);
  var anchorTop = wrap ? wrap.getBoundingClientRect().top : 0;
  var sTop = wrap ? wrap.scrollTop : 0, sLeft = wrap ? wrap.scrollLeft : 0;
  var busy = (sheetEditing && sheetEditing.src === src) || !!sheetPeekEl;
  var ctl = document.getElementById('sheet-controls-' + src);
  var typing = ctl && ctl.contains(document.activeElement);
  renderSheetStatus(src);
  renderSheetFeed(src);
  if (!same && !busy) {
    if (!typing) renderSheetControls(src, true);
    renderSheetTable(src);
    wrap = document.getElementById('sheet-table-' + src);
    if (wrap) { wrap.scrollTop = sTop; wrap.scrollLeft = sLeft; }
  }
  markRecentCells(src);
  // The feed above the table may have grown or shrunk: hold the table where it was on screen
  if (wrap) { var dy = wrap.getBoundingClientRect().top - anchorTop; if (Math.abs(dy) > 1) window.scrollBy(0, dy); }
}
function sheetReloadChanges(src) {
  var st = sheetState[src];
  sheetFetch(src, '&action=changes&days=' + SHEET_DAYS).then(function(c) {
    if (c && c.ok) { st.changes = c.changes; renderSheetFeed(src); markRecentCells(src); }
  }).catch(function(){});
}

/* ── Shape: header row, visible columns, group label carried down column A ── */
var SHEET_SUMMARY_RE = /總數|總時長|合計|總計|小計/;
function prepareSheetData(d) {
  var sheets = d.sheets.map(prepareOneSheet);
  sheets.forEach(function(sh){
    sh.chipWrite = (d.version || 1) >= 4 && !!d.chipsSupported;
    sh.chipClear = sh.chipWrite && (d.version || 1) >= 5;
  });
  return { title: d.title, url: d.url, version: d.version || 1, chipsSupported: !!d.chipsSupported, sheets: sheets, flags: d.flags || [] };
}
/* Turn a raw sheet into something readable:
   - leading sparse columns (模組、章節…) become group headings instead of table columns
   - 總數／總時長 rows fold into their group heading as stats
   - rows with nothing but an item number are 尚未填寫 placeholders, folded per group */
/* 總數／總時長 rows without their labels: at the end of a group, one to three rows that hold a single
   number each, all in the same column (not the group's first column, where unfilled rows such as 8.1 sit).
   Two of them read as count then total; a lone one is the count when it matches the group's rows.
   Returns { bodyRowIndex: { label, value } }, the label carrying the unit from the column name. */
function unlabeledTotals(grid, body, hier, cols, has) {
  var out = {};
  if (!hier.length || !cols.length) return out;
  var NUM = /^-?\d+(\.\d+)?$/, keyC = cols[0].c - 1, segs = [], seg = null;
  body.forEach(function(i) {
    if (has(i, hier[0])) { seg = []; segs.push(seg); return; }
    if (seg) seg.push(i);
  });
  segs.forEach(function(rows) {
    var run = [], runC = -1;
    for (var k = rows.length - 1; k >= 0 && run.length < 3; k--) {
      var i = rows[k], filled = [];
      (grid[i] || []).forEach(function(v, c){ if (String(v).trim() !== '') filled.push(c); });
      var c = filled[0];
      if (filled.length !== 1 || hier.indexOf(c) >= 0 || c === keyC || !NUM.test(String(grid[i][c]).trim())) break;
      if (runC >= 0 && c !== runC) break;
      runC = c; run.unshift(i);
    }
    if (!run.length) return;
    var col = cols.filter(function(x){ return x.c - 1 === runC; })[0];
    var name = col ? col.name : '', m = /^(.*?)（([^）]+)）\s*$/.exec(name);
    var base = m ? m[1] : name, unit = m ? m[2] : '';
    var countLabel = (/影片/.test(name) ? '影片總數（支）' : '總數（項）');
    var totalLabel = unit ? base + '合計（' + unit + '）' : name + '合計';
    var dataRows = rows.length - run.length;
    run.forEach(function(i, n) {
      var v = String(grid[i][runC]).trim();
      var isCount = run.length > 1 ? n === 0 : (/^\d+$/.test(v) && Number(v) === dataRows);
      out[i] = { label: isCount ? countLabel : totalLabel, value: v };
    });
  });
  return out;
}
function prepareOneSheet(sh) {
  var grid = sh.rows || [];
  var width = grid.reduce(function(m, r){ return Math.max(m, r.length); }, 0);
  var hr = 0, best = -1;
  grid.slice(0, 5).forEach(function(row, i) {
    var n = row.filter(function(v){ return String(v).trim() !== ''; }).length;
    if (n > best) { best = n; hr = i; }
  });
  var header = grid[hr] || [];
  var body = [];
  for (var i = hr + 1; i < grid.length; i++) {
    if (grid[i].some(function(v){ return String(v).trim() !== ''; })) body.push(i);
  }
  function has(i, c) { return String((grid[i] || [])[c] || '').trim() !== ''; }
  var fill = [];
  for (var c = 0; c < width; c++) fill[c] = body.filter(function(i){ return has(i, c); }).length / Math.max(1, body.length);
  // Leading columns that hold group headings (模組、章節…). Mostly empty ones always count. Small modules
  // (TA: a few videos, plus empty modules that are only a heading and their 總數／總時長 rows) push a heading
  // column past that, so a column up to 60% full also counts when it reads as headings: it holds only
  // 總數／總時長 labels, or its other values never sit on two rows in a row (data columns run row after row).
  function isSummaryRow(i) { for (var k = 0; k < 3; k++) if (SHEET_SUMMARY_RE.test(String((grid[i] || [])[k] || ''))) return true; return false; }
  // A row holding nothing but its heading (a module not filled in yet) may sit right under another heading
  function onlyCell(i, c) { return (grid[i] || []).every(function(v, k){ return k === c || String(v).trim() === ''; }); }
  function headingLike(c) {
    var pos = [], sums = 0;
    body.forEach(function(i, k){ if (!has(i, c)) return; if (isSummaryRow(i)) sums++; else pos.push(k); });
    if (!pos.length) return sums > 0;
    if (pos.length < 2) return false;
    for (var p = 1; p < pos.length; p++) {
      if (pos[p] === pos[p - 1] + 1 && !onlyCell(body[pos[p]], c) && !onlyCell(body[pos[p - 1]], c)) return false;
    }
    return true;
  }
  var hier = [];
  if (body.length >= 6) for (var h = 0; h < Math.min(3, width - 1); h++) {
    if (fill[h] > 0 && (fill[h] < 0.25 || (fill[h] < 0.6 && headingLike(h)))) hier.push(h); else break;
  }
  var cols = [];
  for (var c2 = 0; c2 < width; c2++) {
    if (hier.indexOf(c2) >= 0) continue;
    var name = String(header[c2] || '').trim();
    var filled = 0, len = 0;
    body.forEach(function(i){ var v = String(grid[i][c2] || ''); if (v.trim()) { filled++; len += v.length; } });
    if (name || filled) cols.push({ c: c2 + 1, name: name || '第 ' + sheetColLetter(c2 + 1) + ' 欄', wide: filled && len / filled > 18, filled: filled });
  }
  var formulas = {};
  (sh.formulas || []).forEach(function(rc){ formulas[rc[0] + ',' + rc[1]] = true; });
  var links = {};
  (sh.links || []).forEach(function(x) {
    var urls = (x[2] || []).filter(function(u){ return /^https?:\/\//i.test(u); });
    if (urls.length) links[x[0] + ',' + x[1]] = urls;
  });
  var chips = {};
  (sh.chips || []).forEach(function(rc){ chips[rc[0] + ',' + rc[1]] = true; });
  var unlabeled = unlabeledTotals(grid, body, hier, cols, has);
  var items = [], groups = [], gid = 0, lastTop = null;
  body.forEach(function(i) {
    var r = i + 1, row = grid[i];
    var parts = hier.filter(function(c){ return has(i, c); }).map(function(c){ return { c: c + 1, v: String(row[c]) }; });
    var dataCount = cols.filter(function(col){ return has(i, col.c - 1); }).length;
    if (unlabeled[i] && lastTop) { lastTop.stats.push(unlabeled[i]); return; }
    if (parts.length && lastTop && SHEET_SUMMARY_RE.test(parts.map(function(p){ return p.v; }).join(' '))) {
      // A module not filled in yet has 總數／總時長 rows with no numbers: leave them out of the heading
      if (!dataCount) return;
      lastTop.stats.push({ label: parts.map(function(p){ return p.v; }).join(' ').replace(/\s+/g, ' ').trim(),
        value: cols.filter(function(col){ return has(i, col.c - 1); }).map(function(col){ return String(row[col.c - 1]).trim(); }).join('、') });
      return;
    }
    if (parts.length) {
      var level = hier.indexOf(parts[0].c - 1);
      var head = { type: 'head', r: r, level: level, parts: parts, stats: [] };
      if (level === 0) {
        gid = r; lastTop = head;
        groups.push({ gid: r, label: parts.map(function(p){ return p.v.split('\n')[0].trim(); }).join(' · ') });
      }
      head.gid = gid;
      items.push(head);
      if (!dataCount) return;
    }
    // A heading row that also carries data (e.g. a chapter's 上架內容) keeps its heading as the row's label
    items.push({ type: 'row', r: r, gid: gid, placeholder: dataCount <= 1 && !parts.length,
      headLabel: parts.length ? parts.map(function(p){ return p.v.split('\n')[0].trim(); }).join(' ') : '' });
  });
  // 還缺資料: a column most real rows have filled is one every real row should have.
  // Real rows leave out 尚未填寫 placeholders and chapter rows that carry a few chapter-level files.
  var eligible = {};
  items.forEach(function(it){ if (it.type === 'row' && !it.placeholder && !it.headLabel) eligible[it.r] = true; });
  var elig = Object.keys(eligible).map(Number);
  cols.forEach(function(col) {
    col.note = SHEET_NOTE_COL_RE.test(col.name);
    var n = elig.filter(function(r){ return has(r - 1, col.c - 1); }).length;
    var f = elig.filter(function(r){ return formulas[r + ',' + col.c]; }).length;
    col.required = elig.length >= 3 && n / elig.length >= 0.5 && f < elig.length / 2 && !SHEET_NOT_REQUIRED_RE.test(col.name);
  });
  return { id: sh.id, name: sh.name, grid: grid, headerRow: hr + 1, hier: hier, cols: cols, items: items, groups: groups, formulas: formulas, links: links, chips: chips,
    rows: items.filter(function(x){ return x.type === 'row'; }), eligible: eligible };
}
function sheetColLetter(n) {
  var s = '';
  while (n > 0) { var m = (n - 1) % 26; s = String.fromCharCode(65 + m) + s; n = Math.floor((n - 1) / 26); }
  return s;
}
function sheetParseA1(a1) {
  var m = /^([A-Z]+)(\d+)/.exec(String(a1 || '').toUpperCase());
  if (!m) return null;
  var col = 0;
  for (var i = 0; i < m[1].length; i++) col = col * 26 + (m[1].charCodeAt(i) - 64);
  return { r: Number(m[2]), c: col };
}
function sheetCellValue(sheet, r, c) { return String((sheet.grid[r - 1] || [])[c - 1] || ''); }

/* ── Page ── */
function renderSheetPage(src) {
  var page = document.getElementById('page-' + src);
  if (!page) return;
  var meta = SHEET_META[src], st = sheetState[src];
  var body;
  if (st.setup) {
    body = '<div class="sheet-note">' +
      '<h3>還沒連上試算表</h3>' +
      '<p>' + meta.title + '要先在 Google 試算表裝好同步腳本，並在 Vercel 設定網址與密鑰，這裡才能顯示最近更新、直接填寫。設定步驟在專案的 <code>google-apps-script/bb6-sheet-sync.gs</code> 開頭。</p>' +
      '<p>在那之前，可以先<a href="' + meta.url + '" target="_blank" rel="noopener">在 Google 試算表開啟</a>。</p></div>';
  } else if (st.error && !st.data) {
    body = '<div class="sheet-note error" role="alert"><h3>讀不到' + meta.title + '</h3><p>' + escHtml(st.error) + '</p>' +
      '<button type="button" class="weekly-settings-btn" onclick="sheetLoad(\'' + src + '\')">再試一次</button></div>';
  } else if (!st.data) {
    body = '<div class="board-loading" role="status"><i class="board-skel"></i><i class="board-skel"></i><i class="board-skel"></i><span class="sr-only">讀取試算表中</span></div>';
  } else {
    body = '<div class="sheet-feed" id="sheet-feed-' + src + '"></div>' +
      '<h3 class="sheet-h">全部資料</h3>' +
      '<div class="sheet-controls" id="sheet-controls-' + src + '"></div>' +
      '<div class="sheet-table-wrap" id="sheet-table-' + src + '"></div>';
  }
  page.innerHTML =
    '<section class="sheet-section">' +
      '<div class="sheet-top">' +
        '<div><h2 class="section-title sheet-title">' + meta.title + '</h2>' +
          '<div class="sheet-sub" id="sheet-status-' + src + '" role="status" aria-live="polite"></div></div>' +
        '<div class="sheet-actions">' +
          '<button type="button" class="weekly-settings-btn" onclick="sheetLoad(\'' + src + '\')">重新整理</button>' +
          '<a class="weekly-settings-btn" href="' + meta.url + '" target="_blank" rel="noopener">在試算表開啟' +
            '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M7 17 17 7"/><path d="M8 7h9v9"/></svg></a>' +
        '</div>' +
      '</div>' + '<div class="cheer-slot" data-cheer="' + src + '">' + cheerHTML(src) + '</div>' + body +
    '</section>' +
    '<footer><div class="footer-brand">商明國際 BizCivilization</div><div class="footer-note">BB6 ' + meta.title + '</div></footer>';
  renderSheetStatus(src);
  if (st.data && !st.setup) { renderSheetFeed(src); renderSheetControls(src); renderSheetTable(src); }
}

function renderSheetStatus(src) {
  var el = document.getElementById('sheet-status-' + src);
  if (!el) return;
  var st = sheetState[src];
  if (st.setup) { el.textContent = '尚未連接 Google 試算表'; return; }
  if (st.loading && !st.data) { el.textContent = '讀取試算表中…'; return; }
  var t = st.loadedAt ? String(st.loadedAt.getHours()).padStart(2, '0') + ':' + String(st.loadedAt.getMinutes()).padStart(2, '0') : '';
  el.textContent = (st.error ? st.error + '・' : '') + '與 Google 試算表同步' + (t ? '・資料截至 ' + t + '（每分鐘自動更新）' : '');
  if (st.data && st.data.version < 6) el.textContent += '・試算表的同步腳本有新版（可以標記待討論）';
  else if (st.data && !st.data.chipsSupported) el.textContent += '・Apps Script 要加入「Google Sheets API」服務，才讀得到檔案晶片的連結';
}

/* ── 對焦看板: what changed (one card per row), what to discuss, what is still missing ── */
function sheetWho(by) { by = String(by || ''); return by.indexOf('@') > 0 ? by.split('@')[0] : by || '試算表'; }
function sheetWhen(iso) {
  var d = new Date(iso);
  return (d.getMonth() + 1) + '/' + String(d.getDate()).padStart(2, '0') + ' ' + String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0');
}
function sheetRangeStart(days) {
  var d = new Date(); d.setHours(0, 0, 0, 0); d.setDate(d.getDate() - (days - 1));
  return d.getTime();
}
var SHEET_ARROW = '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12h14"/><path d="m13 6 6 6-6 6"/></svg>';

// The board shows what was added or changed, not what was removed: a cell whose newest edit cleared it drops out
// with all its earlier edits, and so does a multi-cell edit whose range is blank now (rows or columns cleared)
function sheetRangeBlank(st, x) {
  var sheet = (st.data && st.data.sheets || []).find(function(s){ return s.name === x.sheet; });
  var parts = String(x.cell).split(':'), a = sheetParseA1(parts[0]), b = sheetParseA1(parts[1]);
  if (!sheet || !a || !b) return false;
  for (var r = Math.min(a.r, b.r), r2 = Math.min(Math.max(a.r, b.r), sheet.grid.length); r <= r2; r++) {
    for (var c = Math.min(a.c, b.c), c2 = Math.max(a.c, b.c); c <= c2; c++) if (sheetCellValue(sheet, r, c).trim()) return false;
  }
  return true;
}
function sheetKeptChanges(st, list) {
  var gone = {}, seen = {};
  (list || []).forEach(function(x) {
    var k = x.sheet + '!' + x.cell;
    if (seen[k]) return;
    seen[k] = true;
    var multi = String(x.cell).indexOf(':') >= 0;
    if (multi ? sheetRangeBlank(st, x) : !String(x.to).trim()) gone[k] = true;
  });
  return (list || []).filter(function(x){ return !gone[x.sheet + '!' + x.cell]; });
}

// Edits in the window, newest first, folded into one entry per row; each column keeps its first "before" and latest "after"
function sheetChangeGroups(st, list) {
  var groups = [], byKey = {};
  list.forEach(function(x) {
    var multi = String(x.cell).indexOf(':') >= 0, pos = sheetParseA1(x.cell);
    var key = x.sheet + '!' + (multi || !pos ? x.cell : pos.r);
    var g = byKey[key];
    if (!g) {
      g = byKey[key] = { sheet: x.sheet, cell: x.cell, label: x.row || (pos ? '第 ' + pos.r + ' 列' : x.cell), at: x.at, who: [], cols: [], colMap: {}, bb6: false, fresh: false };
      groups.push(g);
    }
    var who = sheetWho(x.by);
    if (g.who.indexOf(who) < 0) g.who.push(who);
    if (x.source === 'BB6') g.bb6 = true;
    if (st.seenAt && new Date(x.at).getTime() > st.seenAt) g.fresh = true;
    var ck = x.column || x.cell, c = g.colMap[ck];
    if (!c) { c = g.colMap[ck] = { column: x.column || x.cell, cell: x.cell, to: String(x.to), from: String(x.from), n: 0 }; g.cols.push(c); }
    else c.from = String(x.from);
    c.n++;
  });
  return groups;
}

// Empty cells in required columns of real rows, and placeholder rows, per sheet and group
function sheetIsMissing(sheet, r, c) {
  var col = sheet.cols.find(function(x){ return x.c === c; });
  return !!(col && col.required && sheet.eligible[r] && !sheet.formulas[r + ',' + c] && !sheetCellValue(sheet, r, c).trim());
}
function sheetRowHasMissing(sheet, r) {
  return sheet.eligible[r] && sheet.cols.some(function(col){ return sheetIsMissing(sheet, r, col.c); });
}
function sheetGroupLabel(sheet, gid) {
  var g = sheet.groups.find(function(x){ return x.gid === gid; });
  if (!g) return sheet.groups.length ? '（分組之前的列）' : sheet.name;
  // A group numbered 6 reads as 「第 6 組」 (or 「模組 6」 when the column has a title)
  if (/^\d+(\.\d+)*$/.test(g.label)) {
    var hn = sheet.hier.length ? String((sheet.grid[sheet.headerRow - 1] || [])[sheet.hier[0]] || '').trim() : '';
    return hn ? hn + ' ' + g.label : '第 ' + g.label + ' 組';
  }
  return g.label;
}
function sheetMissingSummary(st) {
  var out = [];
  st.data.sheets.forEach(function(sheet, ti) {
    var req = sheet.cols.filter(function(c){ return c.required; });
    var byG = {}, order = [];
    function grp(gid) { if (!byG[gid]) { byG[gid] = { gid: gid, n: 0, empty: 0, cols: {} }; order.push(gid); } return byG[gid]; }
    sheet.rows.forEach(function(it) {
      if (it.placeholder) { grp(it.gid).empty++; return; }
      if (!sheet.eligible[it.r]) return;
      req.forEach(function(col) {
        if (!sheetIsMissing(sheet, it.r, col.c)) return;
        var g = grp(it.gid);
        g.n++; g.cols[col.name] = (g.cols[col.name] || 0) + 1;
      });
    });
    var groups = order.map(function(k){ return byG[k]; }).filter(function(g){ return g.n; });
    var total = groups.reduce(function(a, g){ return a + g.n; }, 0);
    if (total) out.push({ ti: ti, sheet: sheet, groups: groups, total: total });
  });
  return out;
}

// What to talk about: flags people set, plus note cells that ask a question (unless skipped while their text is unchanged)
function sheetRowLabel(sheet, r) {
  var it = sheet.rows.find(function(x){ return x.r === r; });
  var key = sheet.cols[0];
  var kv = key ? String(sheetCellValue(sheet, r, key.c)).split('\n')[0].trim() : '';
  return [it ? sheetGroupLabel(sheet, it.gid) : '', kv || (it && it.headLabel) || ''].filter(Boolean).join(' ') || '第 ' + r + ' 列';
}
function sheetDiscussItems(st) {
  var flags = st.data.flags || [];
  var open = flags.filter(function(f){ return f.kind !== '自動' && f.status !== '已處理'; });
  var done = flags.filter(function(f){ return f.kind !== '自動' && f.status === '已處理'; })
    .sort(function(a, b){ return String(b.doneAt).localeCompare(String(a.doneAt)); });
  var skipped = {};
  flags.forEach(function(f){ if (f.kind === '自動') skipped[f.sheet + '!' + f.cell + '\n' + f.text] = true; });
  var auto = [];
  st.data.sheets.forEach(function(sheet) {
    sheet.cols.forEach(function(col) {
      if (!col.note) return;
      sheet.rows.forEach(function(it) {
        var v = sheetCellValue(sheet, it.r, col.c), m = SHEET_DISCUSS_RE.exec(v);
        if (!m) return;
        var a1 = sheetColLetter(col.c) + it.r;
        if (skipped[sheet.name + '!' + a1 + '\n' + v]) return;
        if (open.some(function(f){ return f.sheet === sheet.name && f.cell === a1; })) return;
        auto.push({ sheet: sheet.name, sheetId: sheet.id, cell: a1, r: it.r, c: col.c, column: col.name, label: sheetRowLabel(sheet, it.r), text: v, hit: m[0] });
      });
    });
  });
  return { open: open, auto: auto, done: done };
}
function sheetOpenFlag(st, sheetName, a1) {
  return (st.data.flags || []).find(function(f){ return f.kind !== '自動' && f.status !== '已處理' && f.sheet === sheetName && f.cell === a1; });
}

function renderSheetFeed(src) {
  var el = document.getElementById('sheet-feed-' + src);
  if (!el) return;
  var st = sheetState[src];
  // A refresh keeps where each list was scrolled to
  var scrolls = {};
  el.querySelectorAll('[data-scroll]').forEach(function(x){ scrolls[x.dataset.scroll] = x.scrollTop; });
  var multiSheet = st.data.sheets.length > 1;
  var tabTag = function(name){ return multiSheet ? '<span class="focus-tab">' + escHtml(name) + '</span>' : ''; };

  // 有變化
  var start = sheetRangeStart(st.range);
  var inRange = sheetKeptChanges(st, st.changes).filter(function(x){ return new Date(x.at).getTime() >= start; });
  var byCol = {};
  inRange.forEach(function(x){ var k = x.column || '（未命名欄位）'; byCol[k] = (byCol[k] || 0) + 1; });
  var colList = Object.keys(byCol).sort(function(a, b){ return byCol[b] - byCol[a]; });
  if (st.changeCol && !byCol[st.changeCol]) st.changeCol = '';
  var groups = sheetChangeGroups(st, st.changeCol ? inRange.filter(function(x){ return (x.column || '（未命名欄位）') === st.changeCol; }) : inRange);
  var fresh = groups.filter(function(g){ return g.fresh; }).length;
  var rangeLabel = SHEET_RANGES.find(function(x){ return x.d === st.range; }).label;

  var changes =
    '<section class="focus-panel focus-changes" aria-labelledby="focus-chg-' + src + '">' +
      '<div class="focus-head">' +
        '<h4 id="focus-chg-' + src + '">有變化</h4>' +
        '<span class="focus-n">' + flap(String(groups.length)) + '<small>列</small></span>' +
        '<div class="focus-range" role="group" aria-label="時間範圍">' + SHEET_RANGES.map(function(x) {
          var on = x.d === st.range;
          return '<button type="button" class="' + (on ? 'on' : '') + '" aria-pressed="' + on + '" onclick="sheetSetRange(\'' + src + '\',' + x.d + ')">' + x.label + '</button>';
        }).join('') + '</div>' +
      '</div>' +
      (fresh && st.seenAt ? '<p class="focus-sub"><b>' + fresh + ' 列</b>是你上次來之後改的</p>' : '') +
      (colList.length > 1 ? '<div class="sheet-colchips" role="group" aria-label="依欄位篩選">' +
        '<button type="button" class="sheet-chip' + (!st.changeCol ? ' on' : '') + '" aria-pressed="' + !st.changeCol + '" onclick="sheetFilterCol(\'' + src + '\', \'\')">全部欄位</button>' +
        colList.map(function(k) {
          var on = st.changeCol === k;
          return '<button type="button" class="sheet-chip' + (on ? ' on' : '') + '" aria-pressed="' + on + '" data-col="' + escHtml(k) + '" onclick="sheetFilterCol(\'' + src + '\', this.dataset.col)">' + escHtml(k) + ' <b>' + byCol[k] + '</b></button>';
        }).join('') + '</div>' : '') +
      (!groups.length ? '<p class="focus-empty">' + rangeLabel + '沒有修改。' + (st.range < 7 ? '可以切到「近 7 天」看看。' : '') + '</p>' :
      '<ol class="focus-list chg-list" data-scroll="chg">' + groups.map(function(g) {
        return '<li class="chg-card' + (g.fresh ? ' fresh' : '') + '">' +
          '<button type="button" class="chg-head" data-sheet="' + escHtml(g.sheet) + '" data-cell="' + escHtml(g.cell) + '" onclick="sheetJump(\'' + src + '\', this.dataset.sheet, this.dataset.cell)">' +
            '<span class="chg-title">' + escHtml(g.label) + '</span>' +
            '<span class="chg-meta">' + tabTag(g.sheet) + '<time datetime="' + escHtml(g.at) + '">' + sheetWhen(g.at) + '</time>' +
              '<span class="chg-who">' + escHtml(g.who.join('、')) + '</span>' +
              (g.bb6 ? '<span class="chg-src">BB6</span>' : '') + (g.fresh && st.seenAt ? '<span class="chg-new">新</span>' : '') + '</span>' +
          '</button>' +
          '<ul class="chg-cols">' + g.cols.map(function(c) {
            var wasEmpty = !c.from.trim(), nowEmpty = !c.to.trim();
            return '<li><button type="button" class="chg-col-row" data-sheet="' + escHtml(g.sheet) + '" data-cell="' + escHtml(c.cell) + '" onclick="sheetJump(\'' + src + '\', this.dataset.sheet, this.dataset.cell)">' +
              '<span class="chg-col">' + escHtml(c.column) + '</span>' +
              '<span class="chg-text"><span class="chg-verb">' + (wasEmpty && nowEmpty ? '填了又清空' : wasEmpty ? '新增' : nowEmpty ? '清空' : '改為') + (c.n > 1 ? '・改了 ' + c.n + ' 次' : '') + '</span>' +
                (!nowEmpty ? '<span class="chg-to">' + escHtml(c.to) + '</span>' : '') +
                (!wasEmpty ? '<span class="chg-from">原本：' + escHtml(c.from) + '</span>' : '') + '</span>' +
            '</button></li>';
          }).join('') + '</ul></li>';
      }).join('') + '</ol>') +
    '</section>';

  // 待討論
  var canFlag = st.data.version >= 6;
  var dis = sheetDiscussItems(st);
  st.autoFlags = dis.auto;
  var nDiscuss = dis.open.length + dis.auto.length;
  var discuss =
    '<section class="focus-panel focus-discuss" aria-labelledby="focus-dis-' + src + '">' +
      '<div class="focus-head"><h4 id="focus-dis-' + src + '">待討論</h4><span class="focus-n">' + flap(String(nDiscuss)) + '<small>項</small></span></div>' +
      (!nDiscuss ? '<p class="focus-empty">' + (canFlag ? '沒有待討論的項目。點表格裡任一格，可以「標記待討論」。' : '沒有待討論的項目。') + '</p>' :
      '<ul class="focus-list" data-scroll="dis">' +
        dis.open.map(function(f) {
          return '<li class="flag-item">' +
            '<button type="button" class="flag-main" data-sheet="' + escHtml(f.sheet) + '" data-cell="' + escHtml(f.cell) + '" onclick="sheetJump(\'' + src + '\', this.dataset.sheet, this.dataset.cell)">' +
              '<span class="flag-where">' + tabTag(f.sheet) + escHtml(f.row || f.cell) + (f.column ? '<span class="chg-col">' + escHtml(f.column) + '</span>' : '') + '</span>' +
              '<span class="flag-note' + (f.note ? '' : ' muted') + '">' + escHtml(f.note || '（沒寫要討論什麼）') + '</span>' +
              '<span class="flag-meta">' + escHtml(sheetWho(f.by)) + ' 標記・' + sheetWhen(f.at) + '</span>' +
            '</button>' +
            '<button type="button" class="sc-btn ghost flag-act" data-id="' + escHtml(f.id) + '" onclick="sheetResolveFlag(\'' + src + '\', this.dataset.id)">已處理</button>' +
          '</li>';
        }).join('') +
        dis.auto.map(function(a, i) {
          return '<li class="flag-item auto">' +
            '<button type="button" class="flag-main" data-sheet="' + escHtml(a.sheet) + '" data-cell="' + escHtml(a.cell) + '" onclick="sheetJump(\'' + src + '\', this.dataset.sheet, this.dataset.cell)">' +
              '<span class="flag-where">' + tabTag(a.sheet) + escHtml(a.label) + '<span class="chg-col">' + escHtml(a.column) + '</span></span>' +
              '<span class="flag-note">' + escHtml(a.text) + '</span>' +
              '<span class="flag-meta">備註裡有「' + escHtml(a.hit) + '」，自動列入</span>' +
            '</button>' +
            (canFlag ? '<button type="button" class="sc-btn ghost flag-act" onclick="sheetSkipAuto(\'' + src + '\',' + i + ')">略過</button>' : '') +
          '</li>';
        }).join('') + '</ul>') +
      (dis.done.length ? '<details class="flag-done"><summary>近 2 週處理完 ' + dis.done.length + ' 項</summary><ul>' + dis.done.map(function(f) {
        return '<li><span class="flag-where">' + escHtml(f.row || f.cell) + (f.column ? '<span class="chg-col">' + escHtml(f.column) + '</span>' : '') + '</span>' +
          (f.note ? '<span class="flag-note">' + escHtml(f.note) + '</span>' : '') +
          '<span class="flag-meta">' + escHtml(sheetWho(f.doneBy)) + ' 處理・' + sheetWhen(f.doneAt) + '</span></li>';
      }).join('') + '</ul></details>' : '') +
    '</section>';

  // 還缺資料
  var miss = sheetMissingSummary(st);
  var nMiss = miss.reduce(function(a, m){ return a + m.total; }, 0);
  var missing =
    '<section class="focus-panel focus-missing" aria-labelledby="focus-mis-' + src + '">' +
      '<div class="focus-head"><h4 id="focus-mis-' + src + '">還缺資料</h4><span class="focus-n">' + flap(String(nMiss)) + '<small>格</small></span></div>' +
      '<p class="focus-sub">大部分列都有填的欄位，空著就算缺；備註類欄位不算。</p>' +
      (!nMiss ? '<p class="focus-empty">該填的欄位都填好了。</p>' :
      '<ul class="focus-list" data-scroll="mis">' + miss.map(function(m) {
        return (multiSheet ? '<li class="miss-sheet">' + escHtml(m.sheet.name) + '<span>' + m.total + ' 格</span></li>' : '') +
          m.groups.map(function(g) {
            var cols = Object.keys(g.cols).sort(function(a, b){ return g.cols[b] - g.cols[a]; });
            return '<li><button type="button" class="miss-row" onclick="sheetShowMissing(\'' + src + '\',' + m.ti + ',' + g.gid + ')">' +
              '<span class="miss-name">' + escHtml(sheetGroupLabel(m.sheet, g.gid)) + '</span>' +
              '<span class="miss-n">' + g.n + ' 格' + SHEET_ARROW + '</span>' +
              '<span class="miss-cols">' + cols.map(function(k){ return escHtml(k) + ' ' + g.cols[k]; }).join('・') +
                (g.empty ? '・另有 ' + g.empty + ' 列整列未填' : '') + '</span>' +
            '</button></li>';
          }).join('');
      }).join('') + '</ul>') +
    '</section>';

  el.innerHTML = '<h3 class="sheet-h">對焦看板</h3><div class="focus-board">' + changes + '<div class="focus-side">' + discuss + missing + '</div></div>';
  el.querySelectorAll('[data-scroll]').forEach(function(x){ if (scrolls[x.dataset.scroll]) x.scrollTop = scrolls[x.dataset.scroll]; });
}
function sheetFilterCol(src, col) { sheetState[src].changeCol = col; renderSheetFeed(src); }
function sheetSetRange(src, d) {
  var st = sheetState[src];
  st.range = d; st.changeCol = '';
  storeSet('bb6-sheet-range', String(d));
  renderSheetFeed(src);
}
// From a 還缺資料 line: open that sheet and group, showing only rows with gaps, gaps outlined
function sheetShowMissing(src, ti, gid) {
  var st = sheetState[src];
  st.tab = ti; st.q = ''; st.forceRow = st.forceCol = null;
  st.group = st.data.sheets[ti].groups.length > 1 && gid ? String(gid) : '';
  st.missingOnly = true;
  renderSheetControls(src); renderSheetTable(src);
  var c = document.getElementById('sheet-controls-' + src);
  if (c) c.scrollIntoView({ behavior: 'smooth', block: 'start' });
}
function sheetToggleMissing(src) {
  var st = sheetState[src];
  st.missingOnly = !st.missingOnly;
  renderSheetControls(src); renderSheetTable(src);
}

/* ── 待討論: mark a cell, mark a flag handled, skip a keyword match ── */
function sheetPostFlag(src, body) {
  return sheetFetch(src, '', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
}
function sheetAddFlag(src, sheet, r, c, note) {
  var st = sheetState[src];
  return sheetPostFlag(src, { action: 'flag', sheetId: sheet.id, row: r, col: c, note: note, by: currentMember }).then(function(d) {
    if (!d.ok) { showToast('沒有標記成功：' + (d.error || '請再試一次')); return; }
    st.data.flags.push(d.flag);
    renderSheetFeed(src); markRecentCells(src);
    showToast('已標記待討論');
  }).catch(function(){ showToast('沒有標記成功，請檢查網路後再試'); });
}
function sheetResolveFlag(src, id) {
  if (!currentMember) { showToast('先選擇你的名字，才能標記已處理'); showLogin(); return; }
  var st = sheetState[src];
  var f = (st.data.flags || []).find(function(x){ return x.id === id; });
  if (!f) return;
  var before = { status: f.status, doneBy: f.doneBy, doneAt: f.doneAt };
  f.status = '已處理'; f.doneBy = currentMember; f.doneAt = new Date().toISOString();
  renderSheetFeed(src); markRecentCells(src);
  sheetPostFlag(src, { action: 'resolve', id: id, by: currentMember }).then(function(d) {
    if (d.ok && d.flag) { Object.assign(f, d.flag); return; }
    Object.assign(f, before); renderSheetFeed(src); markRecentCells(src);
    showToast('沒有標記成功：' + (d.error || '請再試一次'));
  }).catch(function() {
    Object.assign(f, before); renderSheetFeed(src); markRecentCells(src);
    showToast('沒有標記成功，請檢查網路後再試');
  });
}
function sheetSkipAuto(src, i) {
  if (!currentMember) { showToast('先選擇你的名字，才能略過'); showLogin(); return; }
  var st = sheetState[src], a = st.autoFlags && st.autoFlags[i];
  if (!a) return;
  var temp = { id: 'tmp-' + Date.now(), kind: '自動', status: '已處理', sheet: a.sheet, cell: a.cell, text: a.text };
  st.data.flags.push(temp);
  renderSheetFeed(src);
  sheetPostFlag(src, { action: 'flag', auto: true, sheetId: a.sheetId, row: a.r, col: a.c, text: a.text, by: currentMember }).then(function(d) {
    if (d.ok && d.flag) { Object.assign(temp, d.flag); return; }
    st.data.flags.splice(st.data.flags.indexOf(temp), 1); renderSheetFeed(src);
    showToast('沒有略過成功：' + (d.error || '請再試一次'));
  }).catch(function() {
    st.data.flags.splice(st.data.flags.indexOf(temp), 1); renderSheetFeed(src);
    showToast('沒有略過成功，請檢查網路後再試');
  });
}

/* ── Table controls: tabs, group, search, columns, fold ── */
function sheetPrefKey(kind, src, sheet) { return 'bb6-sheet-' + kind + '-' + src + '-' + sheet.name; }
function sheetHiddenCols(src, sheet) {
  var saved = null;
  try { saved = JSON.parse(storeGet(sheetPrefKey('cols', src, sheet))); } catch (e) {}
  // Columns nobody has filled yet start hidden; the 欄位 menu brings them back
  return Array.isArray(saved) ? saved : sheet.cols.filter(function(c){ return !c.filled; }).map(function(c){ return c.c; });
}
function sheetVisibleCols(src, sheet) {
  var hidden = sheetHiddenCols(src, sheet), force = sheetState[src].forceCol;
  return sheet.cols.filter(function(c){ return hidden.indexOf(c.c) < 0 || c.c === force; });
}
function sheetSetCol(src, c, show) {
  var st = sheetState[src], sheet = st.data.sheets[st.tab];
  var hidden = sheetHiddenCols(src, sheet).filter(function(x){ return x !== c; });
  if (!show) hidden.push(c);
  if (st.forceCol === c) st.forceCol = null;
  storeSet(sheetPrefKey('cols', src, sheet), JSON.stringify(hidden));
  renderSheetControls(src, true); renderSheetTable(src);
}
function sheetResetCols(src) {
  var st = sheetState[src], sheet = st.data.sheets[st.tab];
  try { localStorage.removeItem(sheetPrefKey('cols', src, sheet)); } catch (e) {}
  st.forceCol = null;
  renderSheetControls(src, true); renderSheetTable(src);
}
function sheetFolded(src, sheet) {
  var saved = null;
  try { saved = JSON.parse(storeGet(sheetPrefKey('fold', src, sheet))); } catch (e) {}
  return Array.isArray(saved) ? saved : [];
}
function sheetToggleFold(src, gid) {
  var st = sheetState[src], sheet = st.data.sheets[st.tab];
  var f = sheetFolded(src, sheet), i = f.indexOf(gid);
  if (i >= 0) f.splice(i, 1); else f.push(gid);
  st.forceRow = null;
  storeSet(sheetPrefKey('fold', src, sheet), JSON.stringify(f));
  renderSheetControls(src, true); renderSheetTable(src);
}
function sheetFoldAll(src, fold) {
  var st = sheetState[src], sheet = st.data.sheets[st.tab];
  storeSet(sheetPrefKey('fold', src, sheet), JSON.stringify(fold ? sheet.groups.map(function(g){ return g.gid; }) : []));
  st.forceRow = null;
  renderSheetControls(src); renderSheetTable(src);
}
function sheetToggleEmpty(src, gid) {
  var st = sheetState[src];
  st.showEmpty = st.showEmpty || {};
  st.showEmpty[gid] = !st.showEmpty[gid];
  renderSheetTable(src);
}

function renderSheetControls(src, keepMenu) {
  var el = document.getElementById('sheet-controls-' + src);
  if (!el) return;
  var st = sheetState[src], sheets = st.data.sheets, sheet = sheets[st.tab];
  var menuOpen = keepMenu && el.querySelector('.sheet-colmenu[open]');
  var hidden = sheetHiddenCols(src, sheet);
  var shownCount = sheet.cols.filter(function(c){ return hidden.indexOf(c.c) < 0; }).length;
  var hierName = sheet.hier.length ? String((sheet.grid[sheet.headerRow - 1] || [])[sheet.hier[0]] || '').trim() : '';
  el.innerHTML =
    (sheets.length > 1 ? '<div class="sheet-tabs" role="group" aria-label="工作表">' + sheets.map(function(sh, i) {
      return '<button type="button" class="reporter-tab' + (i === st.tab ? ' active' : '') + '" aria-pressed="' + (i === st.tab) + '" onclick="sheetSetTab(\'' + src + '\',' + i + ')">' + escHtml(sh.name) + '</button>';
    }).join('') + '</div>' : '') +
    '<div class="sheet-filters">' +
      (sheet.groups.length > 1 ? '<label class="sheet-field"><span>' + escHtml(hierName || '分組') + '</span>' +
        '<select class="section-select" onchange="sheetSetGroup(\'' + src + '\', this.value)"><option value="">全部</option>' +
        sheet.groups.map(function(g){ return '<option value="' + g.gid + '"' + (String(g.gid) === String(st.group) ? ' selected' : '') + '>' + escHtml(g.label) + '</option>'; }).join('') + '</select></label>' : '') +
      '<label class="sheet-field sheet-search"><span>搜尋</span><input type="search" class="sheet-input" value="' + escHtml(st.q) + '" placeholder="任何欄位的文字" oninput="sheetSetQuery(\'' + src + '\', this.value)"></label>' +
      '<details class="sheet-colmenu"' + (menuOpen ? ' open' : '') + '><summary class="weekly-settings-btn">欄位 ' + shownCount + '/' + sheet.cols.length + '</summary>' +
        '<div class="sheet-colmenu-pop">' + sheet.cols.map(function(c) {
          var on = hidden.indexOf(c.c) < 0;
          return '<label class="sheet-colopt"><input type="checkbox"' + (on ? ' checked' : '') + ' onchange="sheetSetCol(\'' + src + '\',' + c.c + ',this.checked)"><span>' + escHtml(c.name) + '</span>' +
            (c.filled ? '' : '<small>空白</small>') + '</label>';
        }).join('') +
        '<button type="button" class="sheet-more" onclick="sheetResetCols(\'' + src + '\')">恢復預設（藏起空白欄位）</button></div></details>' +
      (sheet.groups.length > 1 ? (function() {
        // One button: fold everything while anything is open, otherwise open everything
        var allFolded = sheetFolded(src, sheet).length >= sheet.groups.length;
        return '<button type="button" class="weekly-settings-btn" onclick="sheetFoldAll(\'' + src + '\', ' + !allFolded + ')">' + (allFolded ? '全部展開' : '全部收合') + '</button>';
      })() : '') +
      (sheet.cols.some(function(c){ return c.required; }) ? '<button type="button" class="weekly-settings-btn sheet-misstoggle' + (st.missingOnly ? ' on' : '') + '" aria-pressed="' + !!st.missingOnly + '" onclick="sheetToggleMissing(\'' + src + '\')">只看缺資料</button>' : '') +
      '<span class="sheet-count" id="sheet-count-' + src + '"></span>' +
    '</div>';
}
function sheetSetTab(src, i) { var st = sheetState[src]; st.tab = i; st.group = ''; st.forceRow = st.forceCol = null; st.missingOnly = false; renderSheetControls(src); renderSheetTable(src); }
function sheetSetGroup(src, g) { sheetState[src].group = g; renderSheetTable(src); }
var sheetQueryTimer = null;
function sheetSetQuery(src, q) {
  clearTimeout(sheetQueryTimer);
  sheetQueryTimer = setTimeout(function(){ sheetState[src].q = q; renderSheetTable(src); }, 200);
}

/* ── Table: group headings, folded empty rows, every cell editable unless it is a formula ── */
function renderSheetTable(src) {
  var el = document.getElementById('sheet-table-' + src);
  if (!el) return;
  if (sheetEditing && sheetEditing.src === src) sheetEditing = null;
  sheetPeekClose(true);
  var st = sheetState[src], sheet = st.data.sheets[st.tab];
  var cols = sheetVisibleCols(src, sheet);
  var span = cols.length + 1;
  var q = st.q.trim().toLowerCase();
  var filtering = !!q || !!st.group || !!st.missingOnly;
  var folded = filtering ? [] : sheetFolded(src, sheet);
  var showEmpty = st.showEmpty || {};
  function rowMatches(it) {
    if (st.group && String(it.gid) !== String(st.group)) return false;
    if (st.missingOnly && !sheetRowHasMissing(sheet, it.r)) return false;
    if (!q) return true;
    return (sheet.grid[it.r - 1] || []).some(function(v){ return String(v).toLowerCase().indexOf(q) >= 0; });
  }
  var items = sheet.items;
  var visible = items.map(function(it){ return it.type === 'row' && rowMatches(it); });
  // A heading shows when something under it is visible (or, unfiltered, always)
  items.forEach(function(it, k) {
    if (it.type !== 'head') return;
    if (!filtering) { visible[k] = !(st.group && String(it.gid) !== String(st.group)); return; }
    for (var j = k + 1; j < items.length; j++) {
      if (items[j].type === 'head' && items[j].level <= it.level) break;
      if (visible[j]) { visible[k] = true; return; }
    }
    visible[k] = false;
  });
  function rowCountIn(gid) { return items.filter(function(x){ return x.type === 'row' && x.gid === gid && !x.placeholder; }).length; }

  var html = [], shownRows = 0, pending = [];
  function flushEmpty(gid) {
    if (!pending.length) return;
    var open = showEmpty[gid] || filtering;
    if (open) pending.forEach(function(it){ html.push(sheetRowHTML(src, sheet, it, cols, true)); });
    if (!filtering) {
      var key = cols[0];
      var names = pending.map(function(it){ return String(sheetCellValue(sheet, it.r, key ? key.c : 1) || it.r).trim(); }).slice(0, 8);
      html.push('<tr class="grp-empty"><td colspan="' + span + '"><div class="grp-in">' +
        '<button type="button" class="sheet-more" aria-expanded="' + !!open + '" onclick="sheetToggleEmpty(\'' + src + '\',' + gid + ')">' +
          (open ? '收起 ' + pending.length + ' 個尚未填寫的列' : '另有 ' + pending.length + ' 個尚未填寫的列') + '</button>' +
        (open ? '' : '<span class="grp-empty-names">' + escHtml(names.join('、')) + (pending.length > names.length ? '…' : '') + '</span>') +
      '</div></td></tr>');
    }
    pending = [];
  }
  var curGid = null;
  items.forEach(function(it, k) {
    if (!visible[k]) return;
    if (it.gid !== curGid) { flushEmpty(curGid); curGid = it.gid; }
    var isFolded = folded.indexOf(it.gid) >= 0;
    if (it.type === 'head') {
      if (it.level > 0 && isFolded) return;
      flushEmpty(it.gid);
      html.push(sheetHeadHTML(src, sheet, it, span, isFolded, rowCountIn(it.gid)));
      return;
    }
    if (isFolded) return;
    shownRows++;
    if (it.placeholder && !(filtering) && !(st.forceRow === it.r)) { pending.push(it); return; }
    html.push(sheetRowHTML(src, sheet, it, cols, it.placeholder));
  });
  flushEmpty(curGid);

  var count = document.getElementById('sheet-count-' + src);
  var total = sheet.rows.length;
  if (count) count.textContent = (filtering ? visible.filter(function(v, k){ return v && items[k].type === 'row'; }).length + ' / ' : '') + total + ' 列';
  if (!html.length) { el.innerHTML = '<p class="sheet-empty">' + (st.missingOnly ? '這裡該填的都填好了。' : '沒有符合的列。') + '</p>'; return; }
  el.innerHTML = '<table class="sheet-table"><thead><tr><th scope="col" class="sc-rn">列</th>' +
    cols.map(function(col, i) {
      // Column titles in these sheets often link to the Drive folder for that column
      var hl = sheet.links[sheet.headerRow + ',' + col.c] || [];
      return '<th scope="col" class="' + (col.wide ? 'wide' : '') + (i === 0 ? ' key' : '') + '">' + escHtml(col.name) +
        hl.map(function(u) {
          return '<a class="th-link" href="' + escHtml(u) + '" target="_blank" rel="noopener" title="開啟「' + escHtml(col.name) + '」的連結" aria-label="開啟「' + escHtml(col.name) + '」的連結"><svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M7 17 17 7"/><path d="M8 7h9v9"/></svg></a>';
        }).join('') + '</th>';
    }).join('') +
    '</tr></thead><tbody>' + html.join('') + '</tbody></table>';
  markRecentCells(src);
}
function sheetHeadHTML(src, sheet, it, span, isFolded, n) {
  var top = it.level === 0;
  return '<tr class="grp lvl-' + it.level + '"><td colspan="' + span + '"><div class="grp-in">' +
    (top ? '<button type="button" class="grp-fold" aria-expanded="' + !isFolded + '" aria-label="' + (isFolded ? '展開' : '收合') + '" onclick="sheetToggleFold(\'' + src + '\',' + it.gid + ')">' +
      '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m6 9 6 6 6-6"/></svg></button>' : '') +
    '<div class="grp-parts">' + it.parts.map(function(p, i) {
      return sheetCellHTML(src, sheet, it.r, { c: p.c, name: '' }, false, 'div', 'grp-part' + (i ? ' sub' : ''));
    }).join('') + '</div>' +
    (top ? '<span class="grp-stats">' + (it.stats.length ? it.stats.map(function(s) {
      // 影片總數（支） 5 → 5 支; the full label stays in the tooltip
      var unit = /（([^）]+)）\s*$/.exec(s.label);
      return '<span title="' + escHtml(s.label) + '"><b>' + escHtml(s.value) + '</b>' + (unit ? ' ' + escHtml(unit[1]) : ' ' + escHtml(s.label)) + '</span>';
    }).join('・') : n + ' 列') + '</span>' : '') +
  '</div></td></tr>';
}
function sheetRowHTML(src, sheet, it, cols, empty) {
  return '<tr class="' + (empty ? 'is-empty' : '') + '"><th scope="row" class="sc-rn">' + it.r + '</th>' + cols.map(function(col, i) {
    return sheetCellHTML(src, sheet, it.r, col, i === 0, null, null, i === 0 && it.headLabel ? '本章資料' : '');
  }).join('') + '</tr>';
}
function sheetCellHTML(src, sheet, r, col, isKey, tag, extra, hint) {
  tag = tag || 'td';
  var v = sheetCellValue(sheet, r, col.c);
  var urls = sheet.links[r + ',' + col.c] || [];
  var formula = sheet.formulas[r + ',' + col.c];
  var chip = sheet.chips && sheet.chips[r + ',' + col.c];
  var locked = formula ? '公式欄位，請在試算表修改' : chip && !sheet.chipWrite ? '這格是檔案連結（智慧型方塊），請在試算表修改' : !chip && urls.length > 1 ? '這格有多個連結，請在試算表修改' : '';
  var missing = sheetState[src].missingOnly && tag === 'td' && sheetIsMissing(sheet, r, col.c);
  return '<' + tag + ' class="sc' + (extra ? ' ' + extra : '') + (col.wide ? ' wide' : '') + (isKey ? ' key' : '') + (locked ? ' locked' : '') + (missing ? ' missing' : '') + '" tabindex="0"' +
    ' data-src="' + src + '" data-r="' + r + '" data-c="' + col.c + '" data-a1="' + sheetColLetter(col.c) + r + '"' +
    (locked ? ' data-lock="' + escHtml(locked) + '" title="' + escHtml(locked) + '"' : '') + '>' +
    (chip ? sheetChipsHTML(v, urls) :
    (!v && hint ? '<div class="sc-v hint">' + escHtml(hint) + '</div>' : '<div class="sc-v">' + sheetLinkify(v) + '</div>')) +
    (urls.length && !chip ? '<div class="sc-links">' + urls.map(function(u, i) {
      return '<a class="sc-link" href="' + escHtml(u) + '" target="_blank" rel="noopener" onclick="event.stopPropagation()">' +
        '<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M7 17 17 7"/><path d="M8 7h9v9"/></svg>' +
        (urls.length > 1 ? '開啟 ' + (i + 1) : '開啟') + '</a>';
    }).join('') + '</div>' : '') +
  '</' + tag + '>';
}
// Web addresses typed as plain text become links too
var SHEET_URL_RE = /https?:\/\/[^\s<>"'）)】」]+/g;
function sheetTextUrls(v) { return (String(v || '').match(SHEET_URL_RE) || []).filter(function(u, i, a){ return a.indexOf(u) === i; }); }
function sheetLinkify(v) {
  var text = String(v || ''), out = '', last = 0;
  text.replace(SHEET_URL_RE, function(u, at) {
    out += escHtml(text.slice(last, at)) + '<a class="sc-url" href="' + escHtml(u) + '" target="_blank" rel="noopener">' + escHtml(u) + '</a>';
    last = at + u.length;
    return u;
  });
  return out + escHtml(text.slice(last));
}
// File chips read like they do in Sheets: each file name is the link to that file
function sheetChipLabels(v, urls) {
  var lines = String(v || '').split('\n').map(function(x){ return x.trim(); }).filter(Boolean);
  return urls.map(function(u, i) {
    return lines.length === urls.length ? lines[i] : urls.length === 1 && lines.length ? lines.join(' ') : '檔案 ' + (i + 1);
  });
}
function sheetChipsHTML(v, urls) {
  var labels = sheetChipLabels(v, urls);
  return '<div class="sc-chips">' + urls.map(function(u, i) {
    return '<a class="sc-chip" href="' + escHtml(u) + '" target="_blank" rel="noopener" title="開啟「' + escHtml(labels[i]) + '」">' +
      '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8Z"/><path d="M14 3v5h5"/></svg>' +
      '<span>' + escHtml(labels[i]) + '</span></a>';
  }).join('') + '</div>';
}
function markRecentCells(src) {
  var st = sheetState[src];
  if (!st.data) return;
  var sheet = st.data.sheets[st.tab];
  var recent = {};
  (st.changes || []).forEach(function(x){ if (x.sheet === sheet.name) recent[String(x.cell).split(':')[0]] = x; });
  document.querySelectorAll('#sheet-table-' + src + ' .sc').forEach(function(el) {
    var x = recent[el.dataset.a1];
    var f = sheetOpenFlag(st, sheet.name, el.dataset.a1);
    el.classList.toggle('recent', !!x);
    el.classList.toggle('flagged', !!f);
    if (el.dataset.lock) return;
    el.title = f ? '待討論' + (f.note ? '：' + f.note : '') : x ? sheetWho(x.by) + '・' + sheetWhen(x.at) + ' 修改' : '';
  });
}

/* ── Jump from an edit in the feed to its cell: unfold its group, show its row and column ── */
function sheetJump(src, sheetName, a1) {
  navReadSheetRow(src, sheetName, a1);
  var st = sheetState[src];
  var i = st.data.sheets.findIndex(function(sh){ return sh.name === sheetName; });
  var pos = sheetParseA1(a1);
  if (i < 0 || !pos) { showToast('這筆修改的工作表已不在了'); return; }
  st.tab = i; st.group = ''; st.q = ''; st.missingOnly = false;
  st.forceRow = pos.r; st.forceCol = pos.c;
  // Unfold the target's group the same way the fold button does, so it can be folded again afterwards
  var target = st.data.sheets[i].items.find(function(x){ return x.r === pos.r; });
  var folds = sheetFolded(src, st.data.sheets[i]);
  if (target && folds.indexOf(target.gid) >= 0) {
    folds.splice(folds.indexOf(target.gid), 1);
    storeSet(sheetPrefKey('fold', src, st.data.sheets[i]), JSON.stringify(folds));
  }
  renderSheetControls(src); renderSheetTable(src);
  var el = sheetFindCell(src, pos.r, pos.c);
  if (!el) { showToast('這一列目前是空白的'); return; }
  el.scrollIntoView({ behavior: 'smooth', block: 'center', inline: 'nearest' });
  el.classList.remove('flash'); void el.offsetWidth; el.classList.add('flash');
  el.focus({ preventScroll: true });
}
function sheetFindCell(src, r, c) { return document.querySelector('#sheet-table-' + src + ' .sc[data-r="' + r + '"][data-c="' + c + '"]'); }

/* ── Edit one cell (table cells and heading parts alike) ── */
// A click shows the cell first (full text, links, 編輯); a double-click or F2 goes straight to editing
document.addEventListener('click', function(e) {
  if (e.target.closest && e.target.closest('a')) return;
  var el = e.target.closest && e.target.closest('.sheet-table .sc');
  if (el && !el.classList.contains('editing')) sheetPeek(el);
});
document.addEventListener('dblclick', function(e) {
  if (e.target.closest && e.target.closest('a')) return;
  var el = e.target.closest && e.target.closest('.sheet-table .sc');
  if (el && !el.classList.contains('editing')) { sheetPeekClose(true); sheetEdit(el); }
});
document.addEventListener('keydown', function(e) {
  var el = e.target.closest && e.target.closest('.sheet-table .sc');
  if (!el || e.target !== el) return;
  if (e.key === 'Enter') { e.preventDefault(); sheetPeek(el); }
  else if (e.key === 'F2') { e.preventDefault(); sheetPeekClose(true); sheetEdit(el); }
});

var sheetPeekEl = null, sheetPeekCell = null;
function sheetPeekClose(silent) {
  if (!sheetPeekEl) return;
  sheetPeekEl.remove();
  sheetPeekEl = null;
  if (sheetPeekCell) {
    sheetPeekCell.classList.remove('peeking');
    if (!silent && document.contains(sheetPeekCell)) sheetPeekCell.focus({ preventScroll: true });
  }
  sheetPeekCell = null;
}
function sheetPeek(el) {
  if (sheetPeekCell === el) { sheetPeekClose(); return; }
  sheetPeekClose(true);
  var src = el.dataset.src, r = Number(el.dataset.r), c = Number(el.dataset.c);
  var st = sheetState[src], sheet = st.data.sheets[st.tab];
  var v = sheetCellValue(sheet, r, c);
  var col = sheet.cols.find(function(x){ return x.c === c; });
  var colName = col ? col.name : '';
  var key = sheetVisibleCols(src, sheet)[0];
  var item = sheet.items.find(function(x){ return x.type === 'row' && x.r === r; });
  var keyV = key && key.c !== c ? (String(sheetCellValue(sheet, r, key.c)).split('\n')[0].trim() || (item && item.headLabel) || '') : '';
  var where = [keyV, colName].filter(Boolean).join(' · ');
  var urls = (sheet.links[r + ',' + c] || []).slice();
  sheetTextUrls(v).forEach(function(u){ if (urls.indexOf(u) < 0) urls.push(u); });
  var lock = el.dataset.lock;
  var isChipCell = sheet.chips && sheet.chips[r + ',' + c];
  var canFlag = st.data.version >= 6;
  var flag = canFlag && sheetOpenFlag(st, sheet.name, sheetColLetter(c) + r);
  var pop = document.createElement('div');
  pop.className = 'sheet-peek';
  pop.setAttribute('role', 'dialog');
  pop.setAttribute('aria-label', (where || '儲存格') + '，第 ' + r + ' 列');
  pop.innerHTML =
    '<div class="peek-where">' + escHtml(where || sheetColLetter(c) + ' 欄') + '<span>第 ' + r + ' 列</span></div>' +
    '<div class="peek-val' + (v ? '' : ' empty') + '">' + escHtml(v || '（空白）') + '</div>' +
    (lock ? '<div class="peek-note">' + escHtml(lock) + '</div>' : '') +
    (flag ? '<div class="peek-flag"><b>待討論</b>' + escHtml(flag.note || '（沒寫要討論什麼）') + '<span>' + escHtml(sheetWho(flag.by)) + ' 標記・' + sheetWhen(flag.at) + '</span></div>' : '') +
    '<div class="peek-actions">' +
      (lock ? '' : '<button type="button" class="sc-btn" data-act="edit">' + (!currentMember ? '選擇身分後編輯' : isChipCell ? '更換檔案' : '編輯這一格') + '</button>') +
      urls.map(function(u, i) {
        var label = isChipCell ? '開啟「' + sheetChipLabels(v, urls)[i] + '」' : '開啟連結' + (urls.length > 1 ? ' ' + (i + 1) : '');
        return '<a class="sc-btn ghost" href="' + escHtml(u) + '" target="_blank" rel="noopener">' + escHtml(label) + '<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M7 17 17 7"/><path d="M8 7h9v9"/></svg></a>';
      }).join('') +
      (canFlag ? '<button type="button" class="sc-btn ghost" data-act="' + (flag ? 'resolve' : 'flag') + '">' + (flag ? '討論完了' : '標記待討論') + '</button>' : '') +
      '<button type="button" class="sc-btn ghost" data-act="close">關閉</button>' +
    '</div>' +
    (canFlag && !flag ? '<form class="peek-flagform" hidden>' +
      '<label for="peek-flag-note">要討論什麼？（可以不寫）</label>' +
      '<textarea id="peek-flag-note" class="sc-input" rows="2" maxlength="500" placeholder="例如：這段剪輯要不要保留"></textarea>' +
      '<div class="peek-actions"><button type="submit" class="sc-btn">標記</button><button type="button" class="sc-btn ghost" data-act="flag-cancel">取消</button></div>' +
    '</form>' : '') +
    (lock ? '' : '<div class="peek-tip">雙擊格子或按 F2 可直接編輯</div>');
  document.body.appendChild(pop);
  sheetPeekEl = pop; sheetPeekCell = el;
  el.classList.add('peeking');
  sheetPeekPlace();
  pop.addEventListener('click', function(e) {
    var b = e.target.closest('[data-act]');
    if (!b) return;
    var act = b.dataset.act;
    if (act === 'close') sheetPeekClose();
    else if (act === 'edit') { sheetPeekClose(true); sheetEdit(el); }
    else if (act === 'flag') {
      if (!currentMember) { sheetPeekClose(true); showToast('先選擇你的名字，才能標記待討論'); showLogin(); return; }
      pop.querySelector('.peek-actions').hidden = true;
      var tip = pop.querySelector('.peek-tip'); if (tip) tip.hidden = true;
      pop.querySelector('.peek-flagform').hidden = false;
      pop.querySelector('#peek-flag-note').focus();
      sheetPeekPlace();
    }
    else if (act === 'flag-cancel') { sheetPeekClose(); }
    else if (act === 'resolve') { sheetPeekClose(); sheetResolveFlag(src, flag.id); }
  });
  var form = pop.querySelector('.peek-flagform');
  if (form) form.addEventListener('submit', function(e) {
    e.preventDefault();
    var note = form.querySelector('textarea').value.trim();
    form.querySelector('[type="submit"]').disabled = true;
    sheetAddFlag(src, sheet, r, c, note).then(function(){ sheetPeekClose(); });
  });
  pop.addEventListener('keydown', function(e) {
    if (e.key === 'Escape') { e.preventDefault(); sheetPeekClose(); }
    else if (e.key === 'Enter' && (e.metaKey || e.ctrlKey) && e.target.closest('.peek-flagform')) { e.preventDefault(); e.target.closest('form').requestSubmit(); }
  });
  (pop.querySelector('[data-act="edit"]') || pop.querySelector('a, button')).focus({ preventScroll: true });
}
// Pin the popup under its cell (or above it near the bottom); it follows the cell when anything scrolls
function sheetPeekPlace() {
  if (!sheetPeekEl || !sheetPeekCell) return;
  var rc = sheetPeekCell.getBoundingClientRect(), pop = sheetPeekEl;
  if (rc.bottom < 0 || rc.top > innerHeight || !document.contains(sheetPeekCell)) { sheetPeekClose(true); return; }
  var left = Math.max(16, Math.min(rc.left, innerWidth - pop.offsetWidth - 16));
  var top = rc.bottom + 6;
  if (top + pop.offsetHeight > innerHeight - 16) top = Math.max(16, rc.top - pop.offsetHeight - 6);
  pop.style.left = left + 'px'; pop.style.top = top + 'px';
}
document.addEventListener('mousedown', function(e) {
  if (sheetPeekEl && !sheetPeekEl.contains(e.target) && !(sheetPeekCell && sheetPeekCell.contains(e.target))) sheetPeekClose(true);
});
window.addEventListener('scroll', function(e) {
  if (sheetPeekEl && !(e.target && e.target.nodeType === 1 && sheetPeekEl.contains(e.target))) sheetPeekPlace();
}, true);
window.addEventListener('resize', sheetPeekPlace);
function sheetEdit(el, draft, notice) {
  if (el.dataset.lock) { showToast(el.dataset.lock); return; }
  if (!currentMember) { showToast('先選擇你的名字，才能修改試算表'); showLogin(); return; }
  // Moving to another cell keeps what was typed in the last one
  if (sheetEditing) {
    var prev = sheetEditing.el.querySelector('textarea');
    var target = { r: el.dataset.r, c: el.dataset.c };
    if (prev && prev.value !== sheetEditing.start) sheetSave(); else sheetCancel();
    el = sheetFindCell(el.dataset.src || sheetActive, target.r, target.c) || el;
  }
  var src = el.dataset.src, r = Number(el.dataset.r), c = Number(el.dataset.c);
  var st = sheetState[src], sheet = st.data.sheets[st.tab];
  var before = sheetCellValue(sheet, r, c);
  var isChipCell = sheet.chips && sheet.chips[r + ',' + c];
  // A chip cell is edited as its file addresses, one per line; the sheet still checks against what it shows
  var start = isChipCell ? (sheet.links[r + ',' + c] || []).join('\n') : before;
  var col = sheet.cols.find(function(x){ return x.c === c; });
  var label = col ? col.name : String((sheet.grid[sheet.headerRow - 1] || [])[c - 1] || '').trim();
  sheetEditing = { src: src, el: el, r: r, c: c, before: before, start: start, sheetId: sheet.id };
  el.classList.add('editing');
  el.innerHTML =
    (notice !== undefined ? '<div class="sc-conflict" role="alert">試算表上剛被改成：「' + escHtml(notice || '（空白）') + '」。要用你的內容覆蓋，再按一次儲存。</div>' : '') +
    '<textarea class="sc-input" aria-label="' + escHtml((label || sheetColLetter(c) + ' 欄') + '，第 ' + r + ' 列') + '">' + escHtml(draft !== undefined ? draft : start) + '</textarea>' +
    (sheet.chipWrite ? '<div class="sc-chiphint">' + (isChipCell ? (sheet.chipClear ? '一行一個網址：貼上新網址可更換檔案，刪掉一行就移除那個晶片，全部清空就移除整格。' : '貼上雲端硬碟網址可更換檔案，一行一個。') : '只貼雲端硬碟網址（一行一個）會變成檔案晶片。') + '</div>' : '') +
    '<div class="sc-bar"><span class="sc-hint">⌘ / Ctrl + Enter 儲存・Esc 取消</span>' +
      '<button type="button" class="sc-btn ghost" onclick="event.stopPropagation();sheetCancel()">取消</button>' +
      '<button type="button" class="sc-btn" onclick="event.stopPropagation();sheetSave()">儲存</button></div>';
  var ta = el.querySelector('textarea');
  function fit() { ta.style.height = 'auto'; ta.style.height = Math.min(360, ta.scrollHeight + 2) + 'px'; }
  ta.addEventListener('input', fit);
  ta.addEventListener('keydown', function(e) {
    if (e.key === 'Escape') { e.preventDefault(); sheetCancel(); }
    else if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) { e.preventDefault(); sheetSave(); }
  });
  fit();
  ta.focus();
  ta.setSelectionRange(ta.value.length, ta.value.length);
}
// Redraw one cell in place; heading parts sit inside a heading row, so those redraw the table
function sheetPaint(el) {
  var src = el.dataset.src, r = Number(el.dataset.r), c = Number(el.dataset.c);
  var st = sheetState[src], sheet = st.data.sheets[st.tab];
  if (el.tagName !== 'TD') { renderSheetTable(src); return sheetFindCell(src, r, c); }
  var col = sheet.cols.find(function(x){ return x.c === c; }) || { c: c, name: '' };
  var tmp = document.createElement('tbody');
  var item = sheet.items.find(function(x){ return x.type === 'row' && x.r === r; });
  tmp.innerHTML = '<tr>' + sheetCellHTML(src, sheet, r, col, el.classList.contains('key'), null, null, el.classList.contains('key') && item && item.headLabel ? '本章資料' : '') + '</tr>';
  var fresh = tmp.querySelector('td');
  el.replaceWith(fresh);
  return fresh;
}
function sheetCancel() {
  var e = sheetEditing;
  if (!e) return;
  sheetEditing = null;
  var el = sheetPaint(e.el);
  markRecentCells(e.src);
  if (el) el.focus({ preventScroll: true });
}
function sheetSave() {
  var e = sheetEditing;
  if (!e) return;
  var value = e.el.querySelector('textarea').value;
  sheetEditing = null;
  var st = sheetState[e.src], sheet = st.data.sheets[st.tab];
  if (value === e.start) { sheetPaint(e.el); return; }
  // Show the new text right away; put the old one back if the sheet refuses it
  sheet.grid[e.r - 1] = sheet.grid[e.r - 1] || [];
  sheet.grid[e.r - 1][e.c - 1] = value;
  var el = sheetPaint(e.el);
  if (el) el.classList.add('saving');
  function settle(v, cls) {
    sheet.grid[e.r - 1][e.c - 1] = v;
    var cur = sheetFindCell(e.src, e.r, e.c);
    if (cur && !cur.classList.contains('editing')) { cur = sheetPaint(cur); if (cur && cls) cur.classList.add(cls); }
    return cur;
  }
  sheetFetch(e.src, '', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ sheetId: e.sheetId, row: e.r, col: e.c, value: value, expected: e.before, by: currentMember })
  }).then(function(d) {
    if (d.ok) {
      var key = e.r + ',' + e.c;
      if (d.chip) { sheet.chips[key] = true; sheet.links[key] = d.urls; }
      else if (d.urls) { delete sheet.chips[key]; sheet.links[key] = d.urls; }
      else if (d.cleared) { delete sheet.chips[key]; delete sheet.links[key]; }
      settle(d.value, 'saved');
      if (d.chipError) showToast('已存成一般連結，沒能變成檔案晶片：' + d.chipError);
      sheetReloadChanges(e.src);
      return;
    }
    if (d.conflict) {
      var cur = settle(d.current);
      if (cur) sheetEdit(cur, value, d.current);
      return;
    }
    settle(e.before);
    showToast('沒有存到試算表：' + (d.error || '請再試一次'));
  }).catch(function() {
    settle(e.before);
    showToast('沒有存到試算表，請檢查網路後再試');
  });
}
document.addEventListener('visibilitychange', function() {
  if (!document.hidden && sheetActive && !sheetEditing) sheetLoad(sheetActive, true);
});

