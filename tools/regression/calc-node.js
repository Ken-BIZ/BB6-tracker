// Runs js/calc/ in plain Node (no window, no document) on the mock data and checks every figure
// against baseline/calc.json, which the browser recorded. Proves the calc layer is pure.
//   node tools/regression/calc-node.js
// Forecast dates are left out: in the browser they also depend on the Taiwan holiday calendar from a CDN.
process.env.TZ = 'Asia/Taipei';   // dates are local days, as on the team's machines
const fs = require('fs'), path = require('path'), vm = require('vm');
const ROOT = path.resolve(__dirname, '../..');
const { tables } = require('../mock-data');

// Load config and the calc layer into a bare context: classic scripts sharing one global scope, like the page
const ctx = vm.createContext({ console });
['js/03-config.js', 'js/calc/dates.js', 'js/calc/progress.js', 'js/calc/forecast.js', 'js/calc/kr.js', 'js/calc/views.js']
  .forEach(f => vm.runInContext(fs.readFileSync(path.join(ROOT, f), 'utf8'), ctx, { filename: f }));
const g = expr => vm.runInContext(expr, ctx);
const MODULES = g('MODULES'), TASKS = g('TASKS'), SECTIONS_PER_MODULE = g('SECTIONS_PER_MODULE');
const Progress = g('Progress'), KRCalc = g('KRCalc');

// The same state the page builds from these rows (initScores + applyScoreRows, applyBaselineRow, loadLogData)
const scores = {};
MODULES.forEach(mod => {
  scores[mod] = { '__module__': {} };
  TASKS.filter(t => t.moduleLevel).forEach(t => scores[mod]['__module__'][t.id] = 0);
  const prefix = mod.replace('C', '');
  for (let i = 1; i <= SECTIONS_PER_MODULE; i++) {
    scores[mod][prefix + '.' + i] = {};
    TASKS.filter(t => !t.moduleLevel).forEach(t => scores[mod][prefix + '.' + i][t.id] = 0);
  }
});
tables.scores.forEach(r => { if (!scores[r.module]) return; (scores[r.module][r.section] = scores[r.module][r.section] || {})[r.task_id] = parseInt(r.score) || 0; });
const b = tables.settings_baseline[0];
const baseline = { taskHours: b.task_hours || {}, moduleStart: b.module_start || {}, videoSections: b.video_sections || {},
  moduleNames: b.module_names || {}, moduleWorkflow: b.module_workflow || {}, yearEndTargets: b.year_end_targets || [], hoursPerWeek: b.hours_per_week || 30 };
const st = { scores, baseline, holidays: {} };
const log = tables.log.map(r => ({ mod: r.module, sec: r.section, taskId: r.task_id, score: r.score, member: r.member, ts: r.ts }));
const od = { objectives: tables.okr_objectives, krs: tables.okr_key_results, updates: tables.okr_updates, log };
const now = new Date('2026-12-13T16:00:00+08:00');   // the frozen "now" of every regression run

// Same shape and rounding as calc-golden.js
const r2 = v => typeof v === 'number' ? Math.round(v * 1e6) / 1e6 : v;
const clean = o => JSON.parse(JSON.stringify(o, (k, v) => typeof v === 'number' ? r2(v) : v));
const out = { modules: {}, project: {}, kr: {}, members: {}, tasks: {} };
MODULES.forEach(mod => {
  const secs = Progress.sections(st, mod);
  out.modules[mod] = { workflow: Progress.workflowKey(st, mod), pct: Progress.modulePct(st, mod),
    gates: Progress.gates(st, mod).map(gt => secs.map(sec => Progress.gatePct(st, gt.num, mod, sec))),
    sections: secs.map(sec => [sec, Progress.sectionPct(st, mod, sec)]), currentGate: Progress.moduleCurrentGate(st, mod) };
});
const bn = Progress.bottleneckModules(st, g('calKey')(now));
out.project = { pct: Progress.projectPct(st), exact: Progress.projectPctExact(st), bottleneckModules: bn };
const k = KRCalc.activeProjectKR(od, KRCalc.defaultQuarter(od, now));
const s = KRCalc.stats(st, od, k, log, now);
out.kr = { label: k.label, target: k.target, due: k.dueStr, status: KRCalc.status(st, od, k.kr, now), paceNow: KRCalc.paceAt(st, od, k.kr, now),
  stats: (({ cur, rate, weeksLeft, gap, required, projected, calmRate, calmProjected, spikes, paceNow, modulesEq }) =>
    ({ cur, rate, weeksLeft, gap, required, projected, calmRate, calmProjected, spikes, paceNow, modulesEq }))(s),
  ratios: od.krs.map(x => [x.id, KRCalc.ratio(st, x)]) };
['Daniel', 'Ken', 'Ellen'].forEach(m => {
  const open = Progress.memberOpenTasks(st, bn, m);
  out.members[m] = { open: open.length, doing: open.filter(o => o.doing).length, first: open.slice(0, 8).map(o => o.mod + '/' + o.sec + '/' + o.t.id) };
});
TASKS.forEach(t => { out.tasks[t.id] = Progress.firstPendingSection(st, bn, t.id); });
const got = clean(out);

// Compare with the browser's figures (forecast-only fields dropped)
const base = JSON.parse(fs.readFileSync(path.join(__dirname, 'baseline/calc.json'), 'utf8'));
const want = { modules: {}, project: { pct: base.project.pct, exact: base.project.exact, bottleneckModules: base.project.bottleneckModules },
  kr: { label: base.kr.label, target: base.kr.target, due: base.kr.due, status: base.kr.status, paceNow: base.kr.paceNow, stats: base.kr.stats, ratios: base.kr.ratios },
  members: base.members, tasks: base.tasks };
Object.keys(base.modules).forEach(m => { const x = base.modules[m]; want.modules[m] = { workflow: x.workflow, pct: x.pct, gates: x.gates, sections: x.sections, currentGate: x.currentGate }; });
const diffs = [];
(function walk(a, b, p) {
  if (a && b && typeof a === 'object' && typeof b === 'object') {
    new Set([...Object.keys(a), ...Object.keys(b)]).forEach(key => walk(a[key], b[key], p + '/' + key));
  } else if (JSON.stringify(a) !== JSON.stringify(b)) diffs.push(p + ': ' + JSON.stringify(b) + ' → ' + JSON.stringify(a));
})(got, want, '');
if (diffs.length) { console.log('✗ calc in Node — ' + diffs.length + ' difference(s)'); diffs.slice(0, 20).forEach(d => console.log('    ' + d)); process.exit(1); }
console.log('✓ calc in Node (no DOM) matches baseline/calc.json — ' + MODULES.length + ' modules, KR, members, ' + TASKS.length + ' tasks');
