# Regression baseline

Recorded 2026-12-14 from commit `c7aafca` (single-file index.html, before the modular refactor).
Every refactor step must reproduce these files exactly (`node tools/regression/compare.js` prints ✓ for each).

| File | Mock mode | Viewport | What it pins |
|---|---|---|---|
| `calc.json` | name picker (Ken) | 1440 | every module / section / gate %, forecasts, KR stats, to-do lists, first pending 小節 per task, week maths |
| `fingerprint-1440-a.json`, `-b.json` | name picker (Ken) | 1440×900 | per-region hash of computed style + box + text, 7 pages × dark, light (a) / sakura, cocoa (b), plus the sidebar |
| `fingerprint-390-a.json`, `-b.json` | name picker (Ken) | 390×844 mobile | the same at phone width |
| `tokens-1440.json`, `tokens-390.json` | name picker (Ken) | 1440×900 / 390×844 mobile | every custom property on the root element and on `.sidebar` for all 12 palettes, and a per-page hash of 19 computed properties of every visible element (recorded from `afb0d08`, before phase 3) |
| `permissions-<who>.json` | `--auth` | 1440 | what each identity sees and can press: outsider (gmail), viewer (company, not a member), ellen, daniel, ken, admin (Yumin) |

Each file was recorded twice from a fresh load and both runs were identical.

## How to record a run

1. `node tools/mock-server.js` (or `--auth` for the permission files).
2. In Chrome DevTools (MCP): emulate the viewport with `prefersReducedMotion: reduce`, then navigate to
   `http://localhost:5178/` with `regression/freeze.js` as the init script (append `regression/session.js`
   with `EMAIL` replaced for sign-in mode).
3. Evaluate `regression/ready.js`, then save each probe's output into `tools/regression/run/<same file name>`:
   `calc-golden.js`; `tokens.js`; `fingerprint.js` twice, after setting `window.__fpPalettes = ['dark','light']` then
   `['sakura','cocoa']`; `permissions.js` once per persona.
4. `node tools/regression/compare.js`.

Known behaviour pinned as-is (not bugs introduced by the refactor): the 「＋ 新增目標」 button is visible to every
identity on the OKR page; the departure board shows 「（未命名）」 for modules without a name.

Phase 1 note: the permission files no longer list the tour「？」buttons (`.tour-q`). They are re-added on a debounce
after each re-render, so whether one was on the page at probe time depended on network timing; the baseline files
were normalised the same way (only those entries removed).
