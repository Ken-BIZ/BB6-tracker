/* ═══════════════════════════════════════════════════════════
   STORE: the app's mutable state in one place (refactor phase 5)

   Every value the app changes while it runs lives in Store, grouped by what it is:
     session  who is using the app        nav     where they are
     data     what was loaded             derived figures a render worked out for another render
     view     how a page is opened up (expanded cards, toggles)
   The old global names still work: each is a window property that reads and writes Store,
   so `currentModule = 'C2'` and `allScores[mod]` behave exactly as before.

   Store.get(name) / Store.set(name, value) / Store.subscribe(name, fn) → unsubscribe.
   A plain assignment to the global name goes through Store.set too, so subscribers hear it.
   Changing an object in place (allScores[mod][k] = 3) is not an assignment and notifies nobody.
   Renders stay explicit calls (renderGates() after a score arrives, and so on), as before: the
   order they run in matters (a render reads figures another render left in `derived`), so the
   store does not trigger renders on its own.

   What is not here, on purpose: constants (03-config.js and each file's ALL_CAPS values),
   timers, DOM references, realtime channel handles and per-render caches. Those belong to the
   one file that uses them.
═══════════════════════════════════════════════════════════ */
var Store = (function () {
  var groups = {
    session: {
      currentMember: null,       // display name of whoever is using the app; null until known
      authToken: null,           // sign-in mode: the Supabase access token
      authEmail: null            // sign-in mode: the signed-in Google address
    },
    nav: {
      currentModule: 'C1',       // 進度填報: the module being reported
      currentSection: '1.1',     // 進度填報: the 小節 being reported
      currentOvTab: 'all',       // 整體專案進度: 'all' or one module
      trendModule: '__project__',// 專案概況 trend chart: '__project__' = 整體專案 (KR), or a module
      trendTab: 'single'
    },
    data: {
      allScores: {},             // mod → section → taskId → 0..1 (filled by initScores, then Supabase)
      moduleLoaded: {},          // mod → true once its scores have arrived
      baselineReady: false,      // settings_baseline row applied
      baseline: {                // 完工預測設定 (settings_baseline, id 1)
        taskHours:     {},       // taskId → hours per section
        moduleStart:   {},       // mod → 'YYYY-MM-DD'
        videoSections: {},       // mod → number of sections (default 20)
        moduleNames:   {},       // mod → display name shown on 進度填報
        moduleWorkflow: {},      // mod → key of WORKFLOWS (unset → see getWorkflowKey)
        yearEndTargets: [],      // legacy 年底目標 list; no longer shown (KR on the OKR page replaced it), kept as saved
        hoursPerWeek: 30
      },
      okr: { objectives: [], krs: [], updates: [], quarter: null, loaded: false, error: null },
      holidayCal: {},            // 'YYYYMMDD' → true when it is a day off (weekends included)
      lastLogData: null,         // the full score log once fetched (charts, change tracking)
      sheetState: {},            // src → { data, changes, tab, group, q, changeCol, range, missingOnly, seenAt, loading, error, setup, loadedAt }
      weekSheetsLoading: {},     // src → true while the background read for 專案概況 runs
      weekSheetsFailed: {}       // src → true when the last background read failed, so the panels stop waiting
    },
    derived: {
      krStats: null,             // the active KR's figures, set by renderKRPanel
      krScheduled: null,         // { pct, noForecast, ontime } from the departure board, for the scenario row
      krOverdue: [],             // module codes past their forecast completion, set by renderForecastCards
      krTopOwner: null,          // who carries the most pending sections, set by renderBottleneck
      boardRowsCache: []         // the departure board's rows as last drawn
    },
    view: {
      ovOpen: {},                // mod → true when its card is expanded in 全部模組
      ovShowDone: false,         // show 100% modules in 全部模組
      myOpenAll: false,          // 進度填報: show every open task, not just the first few
      trackerOpened: false,      // 進度填報 has opened once on the person's own work
      cheerState: {},            // page → { shift, open }
      tour: null                 // the running guided tour: { page, steps, i, ring, pop, lastFocus }
    }
  };
  var values = {}, groupOf = {}, subs = {};
  Object.keys(groups).forEach(function (g) {
    Object.keys(groups[g]).forEach(function (k) { values[k] = groups[g][k]; groupOf[k] = g; });
  });
  function known(k) { if (!(k in groupOf)) throw new Error('Store: unknown key ' + k); }
  var api = {
    get: function (k) { known(k); return values[k]; },
    set: function (k, v) {
      known(k);
      var old = values[k]; values[k] = v;
      (subs[k] || []).slice().forEach(function (fn) { fn(v, old, k); });
      return v;
    },
    subscribe: function (k, fn) {
      known(k);
      (subs[k] = subs[k] || []).push(fn);
      return function () { subs[k] = (subs[k] || []).filter(function (f) { return f !== fn; }); };
    },
    keys: function (group) { return Object.keys(groupOf).filter(function (k) { return !group || groupOf[k] === group; }); },
    snapshot: function () {   // a plain copy for the console; objects are shared, not cloned
      var out = {};
      Object.keys(groups).forEach(function (g) { out[g] = {}; api.keys(g).forEach(function (k) { out[g][k] = values[k]; }); });
      return out;
    }
  };
  // The old global names, kept working: each reads and writes the store
  Object.keys(groupOf).forEach(function (k) {
    Object.defineProperty(window, k, {
      get: function () { return values[k]; },
      set: function (v) { api.set(k, v); },
      enumerable: true, configurable: false
    });
  });
  return api;
})();

/* ═══════════════════════════════════════════════════════════
   PREFS: everything this browser remembers (localStorage)

   Every key the app reads or writes, in one list. Reads and writes never throw: with storage
   blocked (private mode, full quota) a read gives null and a write is skipped.
   The theme boot script in index.html reads bb6-palette and bb6-theme on its own, before any of
   this loads, so the first paint already has the right colours.
═══════════════════════════════════════════════════════════ */
var Prefs = {
  KEYS: {
    member:         'bb6-member',               // name-picker mode: the picked name, or '__viewer__' for view-only
    palette:        'bb6-palette',              // 配色 id (also read by the theme boot script)
    theme:          'bb6-theme',                // legacy 'light' | 'dark', read only by the theme boot script
    boardSeen:      'bb6-board-seen',           // departure board: module → status last acknowledged (JSON)
    cheerCollapsed: 'bb6-cheer-collapsed',      // '1' when the greeting banner is folded
    sheetRange:     'bb6-sheet-range',          // 影片清單/教材總表 change window in days
    sheetSeen:      'bb6-sheet-seen-<src>',     // when a sheet page was last opened (ms)
    sheetCols:      'bb6-sheet-cols-<src>-<sheet>',  // hidden columns (JSON)
    sheetFold:      'bb6-sheet-fold-<src>-<sheet>',  // folded groups (JSON)
    dotSeen:        'bb6-dot-seen-<page>',      // sidebar dot: when the page was last opened (ms)
    dotRead:        'bb6-dot-read-<page>',      // sidebar dot: items already looked at (JSON)
    dotCache:       'bb6-dot-cache-<page>',     // sidebar dot: what the hint lists (JSON)
    dotTasks:       'bb6-dot-tasks-<member>'    // sidebar dot: the member's ready tasks last seen (JSON)
  },
  get: function (k) { try { return localStorage.getItem(k); } catch (e) { return null; } },
  set: function (k, v) { try { localStorage.setItem(k, v); } catch (e) {} },
  remove: function (k) { try { localStorage.removeItem(k); } catch (e) {} },
  getJSON: function (k, dflt) { try { var v = JSON.parse(Prefs.get(k)); return v == null ? dflt : v; } catch (e) { return dflt; } },
  setJSON: function (k, v) { Prefs.set(k, JSON.stringify(v)); }
};
// Short names used across the app
function storeGet(k) { return Prefs.get(k); }
function storeSet(k, v) { Prefs.set(k, v); }
