/* ═══ 本週變動：部門會議要看的東西集中在一處 ═══
   卡關（逾期、落後 KR、瓶頸任務）由 renderBottleneck / renderOtherKRs 填；
   這裡填三格：本週完成的節點、兩份試算表的待討論、本週新增的備註。 */
// The company week runs Thursday → Wednesday; Wednesday 18:30 is when every department closes its numbers
function weekStart() { return getWeekCutoff(new Date()); }
function logTime(ts) { return new Date(String(ts || '').replace(/\//g, '-').replace(' ', 'T')); }

// Both sheets are read once in the background for this page; the sheet pages reuse what is loaded
var weekSheetsLoading = {};
var weekSheetsFailed = {};   // src → true when the last background read failed, so the panels stop waiting
function ensureSheetData(src) {
  var st = sheetState[src];
  if (st && st.data && st.loadedAt && Date.now() - st.loadedAt.getTime() < 5 * 60000) return;
  if (weekSheetsLoading[src] || (st && st.loading)) return;
  weekSheetsLoading[src] = true;
  Promise.all([sheetFetch(src, '&action=read'), sheetFetch(src, '&action=changes&days=' + SHEET_DAYS)]).then(function(res) {
    weekSheetsLoading[src] = false;
    var d = res[0], c = res[1];
    if (!d || !d.ok) { weekSheetsFailed[src] = true; renderWeekChanges(); return; }
    weekSheetsFailed[src] = false;
    st = sheetState[src] || (sheetState[src] = sheetNewState(src));
    st.data = prepareSheetData(d);
    if (st.tab >= st.data.sheets.length) st.tab = 0;
    st.changes = c && c.ok ? c.changes : [];
    st.loadedAt = new Date();
    renderWeekChanges();
    navDotsSoon();
  }).catch(function(){ weekSheetsLoading[src] = false; weekSheetsFailed[src] = true; renderWeekChanges(); });
}
function weekSheetsRetry() {
  ['video', 'material'].forEach(function(src){ if (weekSheetsFailed[src]) { weekSheetsFailed[src] = false; ensureSheetData(src); } });
  renderWeekChanges();
}
window.weekSheetsRetry = weekSheetsRetry;
