// Local preview of BB6 with FAKE config and generated sample data. Never uses .env or real credentials.
//   node tools/mock-server.js [--auth] [--sheets=ok|empty|fail] [--port=5178]
// --auth   : sign-in mode with the fake company domain example.test (seed a session with tools/regression/session.js)
// --sheets : what /api/sheets answers (ok = one sample sheet with one note this week; empty = no edits; fail = error)
// Data is deterministic: the same log, scores, OKR and settings on every start.
const http = require('http'), fs = require('fs'), path = require('path');
const arg = (k, d) => { const a = process.argv.find(x => x.startsWith('--' + k)); return a ? (a.split('=')[1] || true) : d; };
const ROOT = path.resolve(__dirname, '..'), PORT = Number(arg('port', 5178)), AUTH = !!arg('auth', false), SHEETS = arg('sheets', 'ok');
const { DOMAIN } = require('./mock-data');

const { tables } = require('./mock-data');

// ── Sheets (/api/sheets) ──
const sheetRows = [['模組','章節','影片標題','時長','備註'], ['C1','1.1','開場','12:30',''], ['','1.2','領導的定義','15:02','已確認'], ['C2','2.1','策略是什麼','10:11','']];
function sheets(q) {
  if (SHEETS === 'fail') return { ok: false, error: 'mock failure' };
  if (q.get('action') === 'changes') return { ok: true, changes: SHEETS === 'empty' ? [] :
    [{ at: '2026-12-11T02:00:00.000Z', by: 'Ken', source: 'BB6', sheet: '影片', cell: 'E3', row: '1.2', column: '備註', from: '', to: '已確認' }] };
  return { ok: true, version: 5, chipsSupported: false, title: 'Mock', url: '', timeZone: 'Asia/Taipei', flags: [],
    sheets: [{ id: 1, name: '影片', rows: sheetRows, formulas: [], links: [], chips: [] }] };
}

const MIME = { '.html': 'text/html; charset=utf-8', '.png': 'image/png', '.svg': 'image/svg+xml', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.webmanifest': 'application/manifest+json' };
http.createServer((req, res) => {
  const u = new URL(req.url, 'http://x');
  const json = (o, code) => { res.writeHead(code || 200, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(o)); };
  if (req.method === 'OPTIONS') { res.writeHead(204, { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': '*', 'Access-Control-Allow-Methods': '*' }); return res.end(); }
  if (u.pathname === '/api/config') return json({ url: 'http://localhost:' + PORT + '/fake-supabase', anonKey: 'fake-anon-key', authDomain: AUTH ? DOMAIN : '' });
  if (u.pathname === '/api/sheets') { req.resume(); return json(sheets(u.searchParams)); }
  const m = u.pathname.match(/^\/fake-supabase\/rest\/v1\/(\w+)/);
  if (m) {
    if (req.method !== 'GET') { req.resume(); return json([], 201); }
    let rows = tables[m[1]] || [];
    for (const [k, v] of u.searchParams) {            // PostgREST eq. filters only
      if (['select', 'order', 'limit', 'offset'].includes(k) || !v.startsWith('eq.')) continue;
      rows = rows.filter(r => String(r[k]) === v.slice(3));
    }
    const lim = Number(u.searchParams.get('limit')); if (lim) rows = rows.slice(0, lim);
    return json(/vnd\.pgrst\.object/.test(req.headers.accept || '') ? (rows[0] || null) : rows);
  }
  if (u.pathname.startsWith('/fake-supabase')) { res.writeHead(404); return res.end(); }
  const p = path.normalize(path.join(ROOT, decodeURIComponent(u.pathname === '/' ? '/index.html' : u.pathname)));
  if (!p.startsWith(ROOT + path.sep) || p.includes(path.sep + '.')) { res.writeHead(403); return res.end(); }
  fs.readFile(p, (e, b) => { if (e) { res.writeHead(404); return res.end(); } res.writeHead(200, { 'Content-Type': MIME[path.extname(p)] || 'application/octet-stream', 'Cache-Control': 'no-store' }); res.end(b); });
}).listen(PORT, '127.0.0.1', () => console.log('BB6 mock on http://localhost:' + PORT + (AUTH ? ' (sign-in mode, @' + DOMAIN + ')' : '') + ' sheets=' + SHEETS));
