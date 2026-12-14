/* ═══════════════════════════════════════════════════════════
   CALC · KR
   OKR maths: due dates, the pace line through milestones, KR status and the 專案概況 KR statistics.
   Pure: `st` is the progress state (progress.js); `od` is the OKR data
     { objectives, krs, updates, log }   (log = the score log, null until it has loaded)
   and every "now" is passed in.
═══════════════════════════════════════════════════════════ */
var KRCalc = (function() {
  function quarters(od) {
    var seen = [];
    od.objectives.forEach(function(o){ if (seen.indexOf(o.quarter) < 0) seen.push(o.quarter); });
    return seen;
  }
  // The quarter running today, else the newest one
  function defaultQuarter(od, now) {
    var today = calKey(now);
    var running = od.objectives.filter(function(o) {
      return o.start_date.replace(/-/g,'') <= today && today <= o.end_date.replace(/-/g,'');
    })[0];
    return running ? running.quarter : (quarters(od)[0] || null);
  }
  function objective(od, kr) { return od.objectives.filter(function(o){ return o.id === kr.objective_id; })[0]; }
  function dueStr(od, kr) { var o = objective(od, kr); return kr.due_date || (o ? o.end_date : null); }
  function milestones(kr) {
    return (Array.isArray(kr.milestones) ? kr.milestones : [])
      .filter(function(m){ return m && m.date && !isNaN(parseFloat(m.value)); })
      .map(function(m){ return { date: m.date, value: parseFloat(m.value), note: m.note || '' }; })
      .sort(function(a, b){ return a.date.localeCompare(b.date); });
  }
  function current(st, kr) {
    return kr.metric === 'project_completion' ? Progress.projectPctExact(st) : (parseFloat(kr.current_value) || 0);
  }
  // The KR's value at a past moment: manual → last update at or before it;
  // 整體專案完成度 → log replay (null until the log has loaded)
  function valueAt(st, od, kr, time) {
    if (kr.metric === 'project_completion') return od.log ? Progress.replayProject(st, od.log, [time])[0].project : null;
    var u = od.updates.filter(function(x){ return x.kr_id === kr.id && new Date(x.created_at) <= time; })[0];
    return u ? (parseFloat(u.value) || 0) : 0;
  }
  // Pace path: [{ t, v }] from the objective start through the milestones to the deadline
  function pacePoints(st, od, kr) {
    var o = objective(od, kr), due = dueStr(od, kr);
    if (!o || !due) return null;
    var start = parseDay(o.start_date);
    var startVal = valueAt(st, od, kr, start);
    if (startVal === null) return null;
    var pts = [{ t: start, v: startVal }];
    milestones(kr).forEach(function(m){ pts.push({ t: dayEnd(m.date), v: m.value }); });
    pts.push({ t: dayEnd(due), v: parseFloat(kr.target) || 0 });
    return pts;
  }
  function paceAt(st, od, kr, time) {
    var pts = pacePoints(st, od, kr);
    if (!pts) return null;
    if (time <= pts[0].t) return pts[0].v;
    for (var i = 1; i < pts.length; i++) {
      if (time <= pts[i].t) {
        var a = pts[i - 1], b = pts[i];
        return a.v + (b.v - a.v) * (time - a.t) / (b.t - a.t);
      }
    }
    return pts[pts.length - 1].v;
  }
  // [class, label] — shared by the OKR page, 整體專案進度 and 專案概況
  function status(st, od, kr, now) {
    var cur = current(st, kr), target = parseFloat(kr.target) || 0;
    if (cur >= target) return ['done', '已達成'];
    var due = dueStr(od, kr);
    if (due && now > dayEnd(due)) return ['behind', '逾期未達成'];
    var pace = paceAt(st, od, kr, now);
    if (pace === null) return ['none', '計算中'];
    return cur >= pace ? ['ok', '進度正常'] : ['behind', '落後時程'];
  }
  function ratio(st, kr) {
    var target = parseFloat(kr.target) || 0;
    return target > 0 ? Math.min(1, current(st, kr) / target) : 0;
  }

  // The quarter's KR measured by 整體專案完成度, with its objective; null when there is none
  function activeProjectKR(od, quarter) {
    var objs = od.objectives.filter(function(o){ return o.quarter === quarter; });
    for (var i = 0; i < objs.length; i++) {
      var krs = od.krs.filter(function(k){ return k.objective_id === objs[i].id; });
      for (var j = 0; j < krs.length; j++) {
        if (krs[j].metric === 'project_completion') {
          var due = dueStr(od, krs[j]);
          var start = parseDay(objs[i].start_date), endEx = parseDay(due);
          endEx.setDate(endEx.getDate() + 1);
          return { o: objs[i], kr: krs[j], label: 'KR' + (j + 1), target: parseFloat(krs[j].target) || 0, start: start, endEx: endEx, dueStr: due };
        }
      }
    }
    return null;
  }

  // Pace / forecast numbers for the project KR `k` (from activeProjectKR), replaying `logData`
  function stats(st, od, k, logData, now) {
    var cur  = Progress.projectPctExact(st);
    var lastCut = getWeekCutoff(now);
    var times = [k.start];
    for (var w = 4; w >= 0; w--) times.push(new Date(lastCut.getTime() - w * WEEK_MS));
    var snaps = Progress.replayProject(st, logData, times);
    var startVal  = snaps[0].project;
    var rate      = Math.max(0, (snaps[5].project - snaps[1].project) / 4);
    var weeksLeft = Math.max(0, (k.endEx - now) / WEEK_MS);   // = weeksUntilDayEnd(due date)
    // Weeks inside the 4-week window that are far above the others inflate the rate
    var weeks = [2, 3, 4, 5].map(function(i){ return { end: snaps[i].t, delta: Math.max(0, snaps[i].project - snaps[i - 1].project) }; });
    var spikes = weeks.filter(function(wk) {
      var others = weeks.filter(function(o){ return o !== wk; });
      var otherAvg = others.reduce(function(a, o){ return a + o.delta; }, 0) / others.length;
      return wk.delta >= 1 && wk.delta > otherAvg * 1.5;
    });
    var calm = weeks.filter(function(wk){ return spikes.indexOf(wk) < 0; });
    var calmRate = spikes.length && calm.length ? calm.reduce(function(a, wk){ return a + wk.delta; }, 0) / calm.length : null;
    var elapsed   = Math.max(0, Math.min(1, (now - k.start) / (k.endEx - k.start)));
    var gap       = Math.max(0, k.target - cur);
    // Next milestone still ahead, with the weekly pace needed to reach it
    var next = milestones(k.kr).filter(function(m){ return dayEnd(m.date) > now; })[0] || null;
    var nextWeeks = next ? Math.max(0, (dayEnd(next.date) - now) / WEEK_MS) : 0;
    return {
      next: next, nextRequired: next && nextWeeks > 0 ? Math.max(0, next.value - cur) / nextWeeks : null,
      k: k, now: now, cur: cur, startVal: startVal, rate: rate, weeksLeft: weeksLeft, elapsed: elapsed, gap: gap,
      required:  weeksLeft > 0 ? gap / weeksLeft : null,
      projected: Math.min(100, cur + rate * weeksLeft),
      spikes: spikes, calmRate: calmRate,
      calmProjected: calmRate === null ? null : Math.min(100, cur + calmRate * weeksLeft),
      paceNow:   paceAt(st, od, k.kr, now),
      modulesEq: gap / (100 / MODULES.length)
    };
  }
  // The headline on 專案概況, from stats(): reached, on track by the 4-week pace, or not
  function verdict(s) {
    var reach   = s.cur >= s.k.target;
    var onTrack = reach || s.projected >= s.k.target;
    return {
      reach: reach, onTrack: onTrack,
      status: reach ? ['done', '已達成'] : onTrack ? ['ok', '預計達標'] : ['behind', '預計未達標'],
      margin: Math.abs(s.projected - s.k.target),
      slow: s.required !== null && s.rate < s.required
    };
  }

  return {
    quarters: quarters, defaultQuarter: defaultQuarter, objective: objective, dueStr: dueStr, milestones: milestones,
    current: current, valueAt: valueAt, pacePoints: pacePoints, paceAt: paceAt, status: status, ratio: ratio,
    activeProjectKR: activeProjectKR, stats: stats, verdict: verdict
  };
})();
