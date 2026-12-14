/* ═══════════════════════════════════════════════════════════
   CALC · FORECAST
   totalHours(mod) = Σ( taskHours[t] × sections in the module )
   weeksNeeded     = totalHours / hoursPerWeek
   completionDate  = moduleStart + weeksNeeded working weeks (skip weekends + Taiwan holidays)
   Pure: settings, scores and the holiday calendar come in as `st` (see progress.js).
═══════════════════════════════════════════════════════════ */
var Forecast = (function() {
  // Tasks eligible for time estimation (exclude 1-4 firstSectionOnly)
  var ESTIMATED = TASKS.filter(function(t){ return !t.firstSectionOnly; });

  // Add N working weeks (5 working days each), counting from the day after startDate.
  // Returns { date, missingCalendar } — missingCalendar is true when some day had
  // no calendar data and only weekends were skipped.
  function addWorkingWeeks(holidays, startDate, weeks) {
    var d = new Date(startDate);
    var daysToAdd = Math.ceil(weeks * 5);
    var added = 0, missing = false;
    while (added < daysToAdd) {
      d.setDate(d.getDate() + 1);
      var off = holidays[calKey(d)];
      if (off === undefined) {
        missing = true;
        off = d.getDay() === 0 || d.getDay() === 6;
      }
      if (!off) added++;
    }
    return { date: d, missingCalendar: missing };
  }

  // draft (optional): unsaved form values { start, count, taskHours, workflow } used by
  // the live preview in 完工預測設定; without it the saved baseline is used
  function moduleForecast(st, mod, draft) {
    draft = draft || {};
    var baseline  = st.baseline;
    var total     = draft.count !== undefined ? draft.count : Progress.sectionCount(st, mod);
    var taskHours = draft.taskHours || baseline.taskHours;
    var wfTasks   = WORKFLOWS[draft.workflow || Progress.workflowKey(st, mod)].tasks;

    var totalHours = 0;
    ESTIMATED.filter(function(t){ return wfTasks.indexOf(t) >= 0; }).forEach(function(t) {
      var h = parseFloat(taskHours[t.id]) || 0;
      totalHours += h * total;
    });

    var currentPct = Progress.modulePct(st, mod);
    var startStr   = draft.start !== undefined ? draft.start : baseline.moduleStart[mod];

    if (!startStr || totalHours === 0) {
      return { currentPct: currentPct, completionDate: null, weeksTotal: null, totalHours: totalHours, sectionCount: total, reason: '請填寫設定' };
    }

    var startDate  = new Date(startStr);
    var weeksTotal = totalHours / baseline.hoursPerWeek;
    var end        = addWorkingWeeks(st.holidays, startDate, weeksTotal);

    return {
      currentPct: currentPct,
      completionDate: end.date,
      missingCalendar: end.missingCalendar,
      weeksTotal: Math.round(weeksTotal * 10) / 10,
      totalHours: Math.round(totalHours),
      sectionCount: total,
      reason: null
    };
  }

  // Modules by forecast completion date (earliest first); modules without a forecast
  // (no start date / hours) follow in their usual order
  function modulesByForecast(st) {
    var keyed = MODULES.map(function(mod, i) {
      var d = moduleForecast(st, mod).completionDate;
      return { mod: mod, i: i, t: d ? d.getTime() : Infinity };
    });
    keyed.sort(function(a, b){ return (a.t - b.t) || (a.i - b.i); });
    return keyed.map(function(k){ return k.mod; });
  }

  return { addWorkingWeeks: addWorkingWeeks, moduleForecast: moduleForecast, modulesByForecast: modulesByForecast };
})();
