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

// calKey(d) lives in calc/dates.js; the forecast maths in calc/forecast.js
function addWorkingWeeks(startDate, weeks) { return Forecast.addWorkingWeeks(holidayCal, startDate, weeks); }

function formatDate(d) {
  return (d.getMonth()+1) + '/' + d.getDate() + ' (' +
    ['日','一','二','三','四','五','六'][d.getDay()] + ')';
}

// draft (optional): unsaved form values { start, count, taskHours, workflow } used by
// the live preview in 完工預測設定; without it the saved baseline is used
function computeModuleForecast(mod, draft) { return Forecast.moduleForecast(calcState(), mod, draft); }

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

function modulesByForecast() { return Forecast.modulesByForecast(calcState()); }
