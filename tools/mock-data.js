// The mock's data: generated sample progress, settings, OKR and members. Deterministic (same on every run).
// Used by tools/mock-server.js and by tools/regression/calc-node.js. Fake identities only (@example.test).
const DOMAIN = 'example.test';

// ── Progress: a fixed pseudo-random history from 2026-09-01 to 2026-12-12 ──
const LEG = ['1-1','1-2','1-3','1-4','2-1','2-2','3-1','3-2','3-3','3-4','4-1','4-2','4-3','4-4','5-1','5-2'];
const AI = ['A1-1','A2-1','A3-1','A4-1','A4-2','A4-3','A4-4'];
const plan = { C1:[LEG,1.0], C2:[LEG,0.9], C3:[LEG,0.7], C4:[LEG,0.45], C5:[LEG,0.2], TA1:[LEG,0.35], TA4:[LEG,0.1], C6:[AI,0.5], C7:[AI,0.2] };
const pad = n => String(n).padStart(2, '0'), items = [], scores = [], log = [];
for (const [mod, [tasks, frac]] of Object.entries(plan)) {
  const num = mod.startsWith('C') ? mod.slice(1) : mod;
  for (let s = 1; s <= 8; s++) for (const tk of tasks) items.push({ mod, sec: num + '.' + s, tk, frac, s, order: tasks.indexOf(tk) });
}
let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
const chosen = items.filter(i => rnd() < i.frac * 1.05).sort((a, b) => a.order - b.order || a.s - b.s);
const t0 = Date.parse('2026-09-01T10:00:00+08:00'), t1 = Date.parse('2026-12-12T17:00:00+08:00'), step = (t1 - t0) / chosen.length;
chosen.forEach((i, n) => {
  const sc = rnd() < 0.12 ? 5 : 10, d = new Date(t0 + step * n + 8 * 3600e3);
  const ts = d.getUTCFullYear() + '/' + pad(d.getUTCMonth() + 1) + '/' + pad(d.getUTCDate()) + ' ' + pad(d.getUTCHours()) + ':' + pad(d.getUTCMinutes()) + ':00';
  const who = /^(1|A2)/.test(i.tk) ? 'Ken' : /^(2-2|5-2)/.test(i.tk) ? 'Daniel' : 'Ellen';
  scores.push({ module: i.mod, section: i.sec, task_id: i.tk, score: sc });
  log.push({ id: n + 1, module: i.mod, section: i.sec, task_id: i.tk, score: sc, member: who, ts });
});
const vs = {}; ['C1','C2','C3','C4','C5','C6','C7','C8','C9','C10','C11','C12','C13','C14','C15','C16','C17','C18','C19','TA1','TA4','TA5'].forEach(m => vs[m] = 8);
const tables = {
  scores, log,
  settings_baseline: [{ id: 1,
    task_hours: { '1-1': 3, '1-2': 2, '1-3': 1, '2-1': 2, '2-2': 1, '3-1': 2, '3-2': 2, '3-3': 1, '3-4': 1, '4-1': 1, '4-3': 1, '4-4': 0.5, '5-1': 1,
      'A2-1': 3, 'A3-1': 0.5, 'A4-1': 1, 'A4-2': 1, 'A4-3': 0.5, 'A4-4': 0.5 },
    module_start: { C1: '2026-09-01', C2: '2026-09-15', C3: '2026-10-01', C4: '2026-10-20', C6: '2026-11-01' }, video_sections: vs, non_video_sections: {},
    module_names: { C1: '組織與領導', C2: '策略規劃', C3: '財務基礎', C4: '行銷思維' }, module_workflow: { C6: 'ai', C7: 'ai' }, year_end_targets: [], hours_per_week: 30 }],
  okr_objectives: [{ id: 1, quarter: '2026 Q4', title: '完成 BOP 6.0 Workshop 上線準備', start_date: '2026-10-01', end_date: '2026-12-31', created_at: '2026-10-01T00:00:00Z' }],
  okr_key_results: [
    { id: 1, objective_id: 1, title: '課程製作整體完成度達 60%', metric: 'project_completion', target: 60, current_value: 0, updaters: [], sort: 1, due_date: '2026-12-31', milestones: [{ date: '2026-11-15', value: 30 }], updated_by: null, updated_at: '2026-10-01T00:00:00Z' },
    { id: 2, objective_id: 1, title: '完成 3 場試教', metric: 'manual', target: 3, current_value: 1, updaters: ['Ellen'], sort: 2, due_date: null, milestones: [], updated_by: 'Ellen', updated_at: '2026-11-20T03:00:00Z' }],
  okr_updates: [{ id: 1, kr_id: 2, value: 1, note: '第一場完成', member: 'Ellen', created_at: '2026-11-20T03:00:00Z' }],
  bb6_members: [{ name: 'Daniel', email: 'daniel@' + DOMAIN }, { name: 'Ken', email: 'ken@' + DOMAIN }, { name: 'Ellen', email: 'ellen@' + DOMAIN }, { name: 'Yumin', email: 'yumin@' + DOMAIN }]
};

module.exports = { tables, DOMAIN };
