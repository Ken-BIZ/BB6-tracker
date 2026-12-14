/* ═══════════════════════════════════════════════════════════
   CALC · DATES
   Pure date helpers shared by every calculation. No DOM, no app state.
═══════════════════════════════════════════════════════════ */
var WEEK_MS = 7 * 24 * 60 * 60 * 1000;

function calKey(d) {
  return d.getFullYear() + String(d.getMonth()+1).padStart(2,'0') + String(d.getDate()).padStart(2,'0');
}

function getWeekCutoff(date) {
  // Returns the most recent Wednesday 18:30 cutoff before or equal to date
  var d = new Date(date);
  // day: 0=Sun,1=Mon,2=Tue,3=Wed,4=Thu,5=Fri,6=Sat
  var day = d.getDay();
  // Days since last Wednesday
  var daysBack = day >= 3 ? day - 3 : day + 4;
  d.setDate(d.getDate() - daysBack);
  d.setHours(18, 30, 0, 0);
  if (d > date) d.setDate(d.getDate() - 7);
  return d;
}

function parseDay(str) { var p = str.split('-'); return new Date(+p[0], p[1]-1, +p[2]); }
function dayEnd(str) { var d = parseDay(str); d.setHours(23, 59, 59, 999); return d; }

// Average rounded to one decimal; 0 for an empty list
function avg1(arr) { return arr.length ? Math.round(arr.reduce(function(a,b){ return a+b; }, 0) / arr.length * 10) / 10 : 0; }
