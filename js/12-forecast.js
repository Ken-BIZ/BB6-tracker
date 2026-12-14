/* ═══════════════════════════════════════════════════════════
   FORECAST CALCULATION
   totalHours(mod) = Σ( taskHours[t] × SECTIONS_PER_MODULE )
   weeksNeeded = totalHours / hoursPerWeek
   completionDate = moduleStart + weeksNeeded weeks (skip weekends + Taiwan holidays)
═══════════════════════════════════════════════════════════ */

/* Taiwan government calendar (national holidays, 補假, 補班) from
   github.com/ruyut/TaiwanCalendar via jsDelivr. Years that are not published
   yet (or fail to load) fall back to skipping weekends only. */
var HOLIDAY_CAL_URL = 'https://cdn.jsdelivr.net/gh/ruyut/TaiwanCalendar/data/';
var holidayCal      = {};   // 'YYYYMMDD' → true when it is a day off (weekends included)

function loadHolidayCalendar() {
  var y = new Date().getFullYear();
  // Next year is published around the middle of this one; asking for y+2 only logs a 404
  return Promise.all([y-1, y, y+1].map(function(year) {
    return fetch(HOLIDAY_CAL_URL + year + '.json')
      .then(function(res){ return res.ok ? res.json() : []; })
      .then(function(list) {
        list.forEach(function(e){ holidayCal[e.date] = !!e.isHoliday; });
      })
      .catch(function(){});
  })).then(function() {
    renderForecastCards();
    renderFormForecasts();
    renderOverview();
  });
}

function calKey(d) {
  return d.getFullYear() + String(d.getMonth()+1).padStart(2,'0') + String(d.getDate()).padStart(2,'0');
}

// Add N working weeks (5 working days each), counting from the day after startDate.
// Returns { date, missingCalendar } — missingCalendar is true when some day had
// no calendar data and only weekends were skipped.
function addWorkingWeeks(startDate, weeks) {
  var d = new Date(startDate);
  var daysToAdd = Math.ceil(weeks * 5);
  var added = 0, missing = false;
  while (added < daysToAdd) {
    d.setDate(d.getDate() + 1);
    var off = holidayCal[calKey(d)];
    if (off === undefined) {
      missing = true;
      off = d.getDay() === 0 || d.getDay() === 6;
    }
    if (!off) added++;
  }
  return { date: d, missingCalendar: missing };
}

function formatDate(d) {
  return (d.getMonth()+1) + '/' + d.getDate() + ' (' +
    ['日','一','二','三','四','五','六'][d.getDay()] + ')';
}

// draft (optional): unsaved form values { start, count, taskHours, workflow } used by
// the live preview in 完工預測設定; without it the saved baseline is used
function computeModuleForecast(mod, draft) {
  draft = draft || {};
  var total     = draft.count !== undefined ? draft.count : getModuleSectionCount(mod);
  var taskHours = draft.taskHours || baseline.taskHours;
  var wfTasks   = WORKFLOWS[draft.workflow || getWorkflowKey(mod)].tasks;

  var totalHours = 0;
  FORECAST_TASKS.filter(function(t){ return wfTasks.indexOf(t) >= 0; }).forEach(function(t) {
    var h = parseFloat(taskHours[t.id]) || 0;
    totalHours += h * total;
  });

  var currentPct = modulePct(mod);
  var startStr   = draft.start !== undefined ? draft.start : baseline.moduleStart[mod];

  if (!startStr || totalHours === 0) {
    return { currentPct: currentPct, completionDate: null, weeksTotal: null, totalHours: totalHours, sectionCount: total, reason: '請填寫設定' };
  }

  var startDate  = new Date(startStr);
  var weeksTotal = totalHours / baseline.hoursPerWeek;
  var end        = addWorkingWeeks(startDate, weeksTotal);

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

// 專案概況 lists modules by forecast completion date (earliest first); modules
// without a forecast (no start date / hours) follow in their usual order
// Module code badge + its name (from 完工預測設定), used on 專案概況
function moduleBadge(mod) {
  var name = (baseline.moduleNames[mod] || '').trim();
  if (name === mod) name = '';
  name = name.replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/"/g,'&quot;');
  return '<span class="mod-badge'+(/^TA/.test(mod) ? ' ta' : '')+'">'+mod+'</span>' +
    (name ? '<span class="mod-badge-name" title="'+name+'">'+name+'</span>' : '');
}

function modulesByForecast() {
  var keyed = MODULES.map(function(mod, i) {
    var d = computeModuleForecast(mod).completionDate;
    return { mod: mod, i: i, t: d ? d.getTime() : Infinity };
  });
  keyed.sort(function(a, b){ return (a.t - b.t) || (a.i - b.i); });
  return keyed.map(function(k){ return k.mod; });
}

