// Static check for js/actions.js (refactor phase 7). Run: node tools/regression/actions-check.js
// 1. No inline event handler is left anywhere (on…= attributes, setAttribute('on…'), el.onclick = …).
// 2. Every action name the markup uses is registered, and every registered name is used.
// 3. Every name registered with Actions.calls is a top-level function of the app.
const fs = require('fs'), path = require('path'), vm = require('vm');
const root = path.join(__dirname, '..', '..');
const files = ['index.html'].concat(
  fs.readdirSync(path.join(root, 'js')).filter(f => f.endsWith('.js')).map(f => 'js/' + f),
  ...['calc', 'data'].map(d => fs.readdirSync(path.join(root, 'js', d)).filter(f => f.endsWith('.js')).map(f => 'js/' + d + '/' + f)));
const src = Object.fromEntries(files.map(f => [f, fs.readFileSync(path.join(root, f), 'utf8')]));
let failed = false;
const fail = msg => { failed = true; console.log('✗ ' + msg); };

// 1. inline handlers
const INLINE = [/\son[a-z]{4,}\s*=\s*["'\\]/g, /setAttribute\(\s*['"]on[a-z]+/g, /\.on(click|change|input|submit|keydown|keyup|mousedown)\s*=/g];
for (const [f, text] of Object.entries(src)) {
  if (f === 'js/actions.js') continue;   // its header shows the markup in a comment
  text.split('\n').forEach((line, i) => INLINE.forEach(re => {
    re.lastIndex = 0;
    if (re.test(line)) fail(`inline handler at ${f}:${i + 1}: ${line.trim().slice(0, 100)}`);
  }));
}

// 2. names used vs registered
const used = { click: new Set(), change: new Set(), input: new Set(), toggle: new Set() };
const USE = [
  [/data-action="(\w+)"/g, 'click'], [/data-change="(\w+)"/g, 'change'], [/data-input="(\w+)"/g, 'input'], [/data-toggle="(\w+)"/g, 'toggle'],
  [/\bact\('(\w+)'/g, 'click'], [/\bonChange\('(\w+)'/g, 'change'], [/\bonInput\('(\w+)'/g, 'input'],
  [/setAttribute\('data-action',\s*'(\w+)'/g, 'click']
];
for (const [f, text] of Object.entries(src)) {
  if (f === 'js/actions.js') continue;
  for (const [re, type] of USE) for (const m of text.matchAll(re)) used[type].add(m[1]);
}
const ctx = { document: { addEventListener() {} }, console, JSON, location: {}, setTimeout };
ctx.window = ctx;
vm.createContext(ctx);
vm.runInContext(src['js/actions.js'] + '\nthis.Actions = Actions;', ctx);
const A = ctx.Actions;
let counts = [];
for (const type of ['click', 'change', 'input', 'toggle']) {
  const reg = new Set(A.names(type));
  for (const n of used[type]) if (!reg.has(n)) fail(`${type} action "${n}" is used but not registered`);
  for (const n of reg) if (!used[type].has(n)) fail(`${type} action "${n}" is registered but never used`);
  counts.push(`${type} ${reg.size}`);
}

// 3. Actions.calls names exist as top-level functions
const callsBlock = src['js/actions.js'].match(/Actions\.calls\('click', \[([\s\S]*?)\]\);/)[1].replace(/\/\/.*$/gm, '');
const callNames = [...callsBlock.matchAll(/'(\w+)'/g)].map(m => m[1]);
const all = Object.entries(src).filter(([f]) => f.endsWith('.js')).map(([, t]) => t).join('\n');
for (const n of callNames) if (!new RegExp('^(async )?function ' + n + '\\b', 'm').test(all)) fail(`"${n}" is not a top-level function`);

if (!failed) console.log(`✓ actions: no inline handlers in ${files.length} files; every action used is registered and every registered action is used (${counts.join(', ')})`);
process.exit(failed ? 1 : 0);
