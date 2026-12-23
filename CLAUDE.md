# BB6 課程製作 tracker

Internal course-production tracker for the BB6 team: progress reporting, OKR/KR, completion forecasts, video and
material sheets. Plain HTML / CSS / classic-script JS (no build step), hosted on Vercel (`api/` = serverless
functions), data in Supabase. Pushing `main` deploys.

Reply to Ken in Traditional Chinese. UI copy is Traditional Chinese; code, comments and docs are English.

## Where things are (read the README before changing a layer)

| Path | What | Details |
|---|---|---|
| `index.html` | the one page: markup, `<link>`s and `<script>`s in load order | |
| `css/` | `tokens.css`, `palettes.css`, layers `01`–`27`; **later files override earlier ones** | [css/README.md](css/README.md) |
| `js/` | classic scripts sharing one global scope, loaded in `index.html` order | [js/README.md](js/README.md) |
| `js/calc/` | every formula as a pure function (runs in Node too) | js/README.md § Calculation layer |
| `js/store.js` | `Store` (all mutable app state) and `Prefs` (every localStorage key) | js/README.md § State |
| `js/actions.js` | one delegated listener; markup uses `data-action` / `data-change` / `data-input` / `data-toggle` + `data-args` | js/README.md § Actions |
| `js/data/supabase.js` | the only file that touches Supabase (`Data.*`) | js/README.md § Data |
| `api/` | Vercel functions: `config` (public Supabase config), `sheets` (Apps Script proxy), `_auth` helper | |
| `supabase/` | SQL run by hand in the Supabase dashboard | see Rules |
| `google-apps-script/` | the Apps Script pasted into the two Google Sheets | |
| `tools/` | mock server and regression checks (local only) | [tools/README.md](tools/README.md) |
| `PRODUCT.md`, `DESIGN.md`, `.impeccable/` | product context and design system (used by the impeccable skill) | |

Pages: 專案概況 (`13-kr-view`), OKR (`10-okr`), 整體專案進度 (`09-render-overview`), 進度填報 (`08-render-tracker`),
流程分工 (static markup), 影片清單 / 教材總表 (`15-sheets`). Phone layout and PWA fixes live in `css/27-installed-app.css`.

## Conventions that bite

- **CSS cascade by file order.** Never reorder the `<link>` tags or renumber files. New rules go at the end of the
  newest layer (or a new file with the next number, linked last). New tokens go in `tokens.css`. Check
  specificity against earlier layers (e.g. `#panel .page section` beats a plain class).
- **No inline JS.** Add a handler by registering it in `js/actions.js`; build markup with `act()` / `onChange()` /
  `onInput()`.
- **Load order.** Code that runs at load time may only call functions from its own or an earlier file. Start-up
  code stays in `99-init.js`.
- **State.** Read and write app state through the existing globals or `Store`; an unknown key throws. Renders are
  called explicitly, in order; the store does not trigger them.
- **Formulas** belong in `js/calc/`, take their inputs as arguments (`calcState()`, `okrData()`, "now"), and touch
  no DOM.

## Run and check

- `node tools/mock-server.js` serves the app at http://localhost:5178 with fake config and deterministic sample data
  (`--auth` for Google sign-in mode). VS Code: Run Task → `BB6: 啟動本機伺服器`. `EADDRINUSE` means it is already running.
- After every change, both must pass:
  - `node tools/regression/calc-node.js` (calc layer vs `tools/regression/baseline/calc.json`)
  - `node tools/regression/actions-check.js` (no inline handlers; actions used = actions registered)
- Visual checks use the chrome-devtools MCP (configured for this project only): load the page with
  `tools/regression/freeze.js` as the init script so dates are fixed; re-navigate with it rather than plain reload.
  Phone: viewport `390x844x3,mobile,touch` with an iPhone user agent. Check desktop (1440) did not change.
- Screenshots and probe output go in `tools/regression/run/` (gitignored). Delete other scratch files when done.

## Rules

- **Commit and push straight to `main`** when a change needs no database change. If it needs Supabase SQL, give Ken
  the SQL to run first and push after.
- **Never run or regenerate `supabase/auth-2-lock.sql` or `supabase/auth-rollback.sql`.** The live row policies
  include extra read policies for `odoo_reader` that those scripts would drop.
- **Never use real credentials.** Mocks use fake config only; never read `.env` values into code, tests or output.
- **Never let tests reach the real backup.** Stub `window.backupToSheet = function(){}` before any probe that saves
  a score.
- Brand yellow `#FFEA41` is not a hard constraint; palettes set their own accent and flap ink.
- Keep `DESIGN.md` and the folder READMEs in step when a change alters what they describe.
