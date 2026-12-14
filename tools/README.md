# tools/

Local-only helpers for checking that a change keeps BB6 behaving the same. Nothing here is loaded by the site.

- `mock-data.js` is the mock's deterministic sample data (fake identities only), shared by the server and the Node test.
- `mock-server.js` serves the repo with **fake** config and deterministic sample data (never `.env`).
  `node tools/mock-server.js` (name-picker mode) · `--auth` (Google sign-in mode, fake domain `example.test`) · `--sheets=ok|empty|fail`.
- `regression/` holds browser probes, run through Chrome DevTools with `freeze.js` (+ `session.js` in sign-in mode) as the init script:
  - `ready.js` waits for data; `calc-golden.js` dumps every computed figure; `fingerprint.js` hashes each page × palette by region;
    `permissions.js` records what one identity can see and do; `tokens.js` records every design token per palette
    and a computed-style hash per page (for CSS-only changes).
  - `baseline/` is the reference recorded from the commit named in `baseline/README.md`. A refactor step passes when its output is identical.
- `regression/actions-check.js` (Node, no browser) checks that no inline event handler is left and that the action
  names used in the markup and the ones registered in `js/actions.js` match exactly; `regression/actions.js` is the
  browser probe for the rendered pages (expects `{ inline: [], unknown: [] }`).
- `regression/calc-node.js` runs `js/calc/` in plain Node on the mock data and checks it against `baseline/calc.json`
  (`node tools/regression/calc-node.js`; no browser needed).
- A chart's axis ticks depend on the web fonts having loaded. If the very first page load after starting the mock
  shows a 專案概況 difference made only of chart ticks, reload and run again.
