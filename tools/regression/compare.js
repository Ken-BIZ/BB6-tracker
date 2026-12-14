// node tools/regression/compare.js  → compares every file in run/ with the same file in baseline/
// Prints each differing path; exits 1 when anything differs.
const fs = require('fs'), path = require('path');
const dir = __dirname, base = path.join(dir, 'baseline'), run = path.join(dir, 'run');
// evaluate_script saves its result wrapped in a markdown fence; read the JSON inside
const load = f => { const t = fs.readFileSync(f, 'utf8'); const m = t.match(/```json\n([\s\S]*?)\n```/); return JSON.parse(m ? m[1] : t); };
function diff(a, b, p, out) {
  if (JSON.stringify(a) === JSON.stringify(b)) return;
  if (a && b && typeof a === 'object' && typeof b === 'object') {
    new Set([...Object.keys(a), ...Object.keys(b)]).forEach(k => diff(a[k], b[k], p + '/' + k, out));
  } else out.push(p + ': ' + JSON.stringify(a) + ' → ' + JSON.stringify(b));
}
let bad = 0;
fs.readdirSync(run).filter(f => f.endsWith('.json')).forEach(f => {
  if (!fs.existsSync(path.join(base, f))) { console.log('?? ' + f + ' has no baseline'); bad++; return; }
  const out = []; diff(load(path.join(base, f)), load(path.join(run, f)), '', out);
  console.log((out.length ? '✗ ' : '✓ ') + f + (out.length ? ' — ' + out.length + ' difference(s)' : ''));
  out.slice(0, 40).forEach(l => console.log('    ' + l)); bad += out.length;
});
process.exit(bad ? 1 : 0);
