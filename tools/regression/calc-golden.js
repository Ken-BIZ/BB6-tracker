// Every figure the app computes, as plain JSON. A refactor must reproduce this byte for byte.
async () => {
  const r2 = v => typeof v === 'number' ? Math.round(v * 1e6) / 1e6 : v;
  const clean = o => JSON.parse(JSON.stringify(o, (k, v) => typeof v === 'number' ? r2(v) : v));
  const out = { modules: {}, project: {}, kr: {}, members: {}, tasks: {}, weekly: {} };
  MODULES.forEach(mod => {
    const secs = getSections(mod);
    out.modules[mod] = {
      workflow: getWorkflowKey(mod), pct: modulePct(mod),
      gates: getGates(mod).map(g => secs.map(sec => gatePct(g.num, mod, sec))),
      sections: secs.map(sec => [sec, sectionPct(mod, sec)]),
      forecast: computeModuleForecast(mod),
      currentGate: typeof moduleCurrentGate === 'function' ? moduleCurrentGate(mod) : null
    };
  });
  out.project = { pct: projectPct(), exact: projectPctExact(), byForecast: modulesByForecast().map(x => x.mod || x),
    bottleneckModules: bottleneckModules(), weeklyDeltas: computeProjectWeeklyDeltas(lastLogData) };
  const k = activeProjectKR();
  out.kr = k ? { label: k.label, target: k.target, due: k.dueStr, status: krStatus(k.kr), paceNow: krPaceAt(k.kr, new Date()),
    stats: (({ cur, rate, weeksLeft, gap, required, projected, calmRate, calmProjected, spikes, paceNow, modulesEq }) =>
      ({ cur, rate, weeksLeft, gap, required, projected, calmRate, calmProjected, spikes, paceNow, modulesEq }))(computeKRStats(lastLogData)),
    scheduled: krScheduled, ratios: okr.krs.map(x => [x.id, krRatio(x)]) } : null;
  ['Daniel', 'Ken', 'Ellen'].forEach(m => {
    const open = memberOpenTasks(m);
    out.members[m] = { open: open.length, doing: open.filter(o => o.doing).length, first: open.slice(0, 8).map(o => o.mod + '/' + o.sec + '/' + o.t.id) };
  });
  TASKS.forEach(t => { out.tasks[t.id] = firstPendingSection(t.id); });
  out.weekly = { weekStart: weekStart(), cutoff: getWeekCutoff(new Date()), weeksToDue: k ? weeksUntilDayEnd(parseDay(k.dueStr)) : null,
    working8: addWorkingWeeks(new Date('2026-12-14T00:00:00+08:00'), 8) };
  return clean(out);
}
