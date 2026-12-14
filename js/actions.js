/* ═══════════════════════════════════════════════════════════
   ACTIONS: every click / change / input the markup asks for (refactor phase 7)

   Markup names what should happen instead of carrying inline JavaScript:
     <button data-action="switchPage" data-args='["okr"]'>   click
     <select data-change="switchSection">                    change (the handler reads the element)
     <input  data-input="sheetSetQuery" data-args='["video"]'> input
     <details data-toggle="dailyChartToggle">                 toggle (it does not bubble; capture still sees it)
     <div data-stop>                                         a click stops here (inner actions still run)
   Templates write these with act('switchPage', 'okr'), onChange(…), onInput(…), which escape the arguments.

   One listener per event type on document, in the capture phase, so an action still runs before any
   other click handler on the page, as an inline onclick did. It then walks from the clicked element up,
   running each action it meets (inner first, like bubbling) until an element marked data-stop; there the
   real event is stopped too, at that element, so document-level listeners behave exactly as before.
   Every name used in markup must be registered here; tools/regression/actions-check.js checks both ways.
═══════════════════════════════════════════════════════════ */
var Actions = (function () {
  var ATTR = { click: 'data-action', change: 'data-change', input: 'data-input', toggle: 'data-toggle' };
  var registry = { click: {}, change: {}, input: {}, toggle: {} };

  function argsOf(el) { var a = el.getAttribute('data-args'); return a ? JSON.parse(a) : []; }
  // Stop the real event at el, once, after el's own listeners: what event.stopPropagation() did inline
  function stopAt(el, type, e) {
    function stopper(ev) { if (ev === e) ev.stopPropagation(); el.removeEventListener(type, stopper); }
    el.addEventListener(type, stopper);
    setTimeout(function () { el.removeEventListener(type, stopper); }, 0);
  }
  function listener(type) {
    var attr = ATTR[type];
    return function (e) {
      for (var el = e.target; el && el.nodeType === 1; el = el.parentNode) {
        if (el.hasAttribute(attr)) {
          if (el.disabled) return;
          var name = el.getAttribute(attr), fn = registry[type][name];
          if (!fn) { console.error('[actions] no ' + type + ' action named "' + name + '"'); }
          else fn(argsOf(el), el, e);
        }
        if (type === 'click' && el.hasAttribute('data-stop')) { stopAt(el, type, e); return; }
      }
    };
  }
  Object.keys(ATTR).forEach(function (type) { document.addEventListener(type, listener(type), true); });

  // A global function called with the markup's arguments, looked up when the action runs
  function call(name) { return function (args) { return window[name].apply(null, args); }; }

  var api = {
    // define('click', { name: function (args, el, event) {…} })
    define: function (type, map) { Object.keys(map).forEach(function (k) { registry[type][k] = map[k]; }); },
    // calls('click', ['switchPage', …]): each name runs the global function of that name with the arguments
    calls: function (type, names) { names.forEach(function (n) { registry[type][n] = call(n); }); },
    has: function (type, name) { return !!registry[type][name]; },
    names: function (type) { return Object.keys(registry[type]); },
    ATTR: ATTR
  };
  return api;
})();

// Attribute builders for templates. Each returns a leading space, so it drops straight into a tag.
function actionAttr(attr, name, args) {
  var s = ' ' + attr + '="' + name + '"';
  if (args.length) s += ' data-args="' + JSON.stringify(args).replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;') + '"';
  return s;
}
function act(name)      { return actionAttr('data-action', name, Array.prototype.slice.call(arguments, 1)); }
function onChange(name) { return actionAttr('data-change', name, Array.prototype.slice.call(arguments, 1)); }
function onInput(name)  { return actionAttr('data-input',  name, Array.prototype.slice.call(arguments, 1)); }

/* ── The registry ── */
Actions.calls('click', [
  // sign-in, name picker, account
  'selectMember', 'enterViewOnly', 'showLogin', 'authSignIn', 'authSignOut',
  // navigation
  'switchPage', 'switchRModule', 'switchOvTab', 'toggleOvModule', 'toggleOvDone', 'toggleSidebarMenu',
  'goToTaskAndShow', 'openInTracker', 'goToBoard', 'markBoardSeen', 'navGo', 'navReadAll',
  // 進度填報
  'updateScore', 'exportCSV',
  // 完工預測設定
  'openBaseline', 'closeBaseline', 'resetBaseline', 'saveBaseline',
  // OKR
  'openObjectiveForm', 'openKRForm', 'submitKRUpdate', 'openKRSchedule', 'addMilestoneRow', 'closeOKRModal',
  'saveKRSchedule', 'deleteObjective', 'saveObjective', 'deleteKR', 'saveKR',
  // 專案概況
  'switchTrendTab', 'closeTrendDrilldown', 'cheerShow', 'cheerNext', 'cheerHide', 'weekSheetsRetry',
  // 影片清單 / 教材總表
  'sheetLoad', 'sheetSetRange', 'sheetFilterCol', 'sheetResolveFlag', 'sheetSkipAuto', 'sheetShowMissing',
  'sheetSetTab', 'sheetResetCols', 'sheetFoldAll', 'sheetToggleMissing', 'sheetToggleEmpty', 'sheetToggleFold',
  'sheetCancel', 'sheetSave',
  // tools
  'downloadSnapshot', 'togglePalettePicker', 'startTour'
]);
Actions.define('click', {
  reload: function () { location.reload(); },
  // the backdrop closes the sheet only when the click lands on the backdrop itself
  closeBaselineBackdrop: function (a, el, e) { if (e.target === el) closeBaseline(); },
  // a departure-board row: mark its change seen (if it had one), then open it in 進度填報
  boardGo: function (a) { if (a[1]) markBoardSeen(a[0]); openInTracker(a[0]); },
  toggleMyOpenAll: function () { myOpenAll = !myOpenAll; renderTrackerAssist(); },
  openModuleInTracker: function (a) { switchPage('tracker'); switchRModule(a[0]); },
  removeParent: function (a, el) { el.parentNode.remove(); },
  // jump to a cell: the sheet and cell ride on the element's data-sheet / data-cell
  sheetJump: function (a, el) { sheetJump(a[0], el.dataset.sheet, el.dataset.cell); },
  openSheetAt: function (a, el) { openSheetAt(el.dataset.src, el.dataset.sheet, el.dataset.cell); }
});
Actions.define('change', {
  switchOKRQuarter: function (a, el) { switchOKRQuarter(el.value); },
  switchSection: function (a, el) { switchSection(el.value); },
  onModuleTrendChange: function (a, el) { onModuleTrendChange(el.value); },
  sheetSetGroup: function (a, el) { sheetSetGroup(a[0], el.value); },
  sheetSetCol: function (a, el) { sheetSetCol(a[0], a[1], el.checked); }
});
Actions.define('input', {
  sheetSetQuery: function (a, el) { sheetSetQuery(a[0], el.value); }
});
Actions.define('toggle', {
  // 每日進度 draws its chart when opened, once the log has arrived
  dailyChartToggle: function (a, el) { if (el.open && lastLogData) renderDailyChart(lastLogData); }
});
