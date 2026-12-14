# js/

The app's main `<script>` from `index.html`, moved out verbatim (refactor phase 2). They are still classic
scripts sharing one global scope, loaded in the order `index.html` lists them, so every top-level function is
visible to every later file. Markup carries no inline JavaScript: buttons name an action (`data-action`) and
`actions.js` runs it (below).

| File | What it holds |
|---|---|
| `03-config` | members, workflows, tasks, gates, modules |
| `store` | `Store`: every value the app changes while it runs; `Prefs`: every localStorage key (below) |
| `actions` | the one click / change / input / toggle listener and the registry of named actions (below) |
| `permissions` | every front-end permission check (below) |
| `calc/*` | the calculation layer (below) |
| `data/supabase` | Supabase client and `Data`: every table read / write and the live channel (below) |
| `data/sheets` | `/api/sheets` requests, the silent backup to Google Sheets |
| `auth` | who is using BB6: Google sign-in (company domain) or the name picker, 只檢視 |
| `04-state` | `initScores`, `calcState()` / `okrData()` for the calc layer, realtime channel handles |
| `05-score-sync` | scores arriving (first load, live changes) → state → screen; sync status |
| `06-update-score` | score helpers (wrappers over `calc/progress`), `updateScore` |
| `07-navigation` | page / module / section switching, flow accordion |
| `08-render-tracker` | 進度填報: gates, members, refreshAll |
| `09-render-overview` | 整體專案進度, CSV export |
| `10-okr` | OKR page |
| `11-settings-palette` | 完工預測設定, palettes, sidebar drawer |
| `12-forecast` | holiday calendar loading, forecast wrappers |
| `13-kr-view` | 專案概況 (KR view, departure board, boarding passes) |
| `14-charts` | trend and daily charts (React + Recharts) |
| `15-sheets` | 影片清單 / 教材總表 sync and editing |
| `16-tour` | the「？」guides |
| `17-cheer` | page illustrations and greeting |
| `18-snapshot` | data snapshot download (Ken) |
| `19-week-changes` | 本週變動 |
| `20-nav-dots` | sidebar red dots |
| `99-init` | start-up (must stay last) |

Rules while this structure stands:
- Code that runs at load time may only call functions from its own file or an earlier one: a function
  declared in a later file does not exist yet (inside one script it would have been hoisted).
- The `window.*` export block moved from the end of the charts section to `99-init.js` for that reason; it
  references functions from later files. Top-level functions are already globals, so this changes nothing.
- Start-up code stays in `99-init.js`, loaded last.

## Calculation layer (`calc/`, refactor phase 4)

Every formula lives here as a pure function: no DOM, no globals that change at run time. Data comes in as
arguments, so the same code runs in Node (`node tools/regression/calc-node.js` checks it against the
browser's golden figures).

| File | Holds |
|---|---|
| `calc/dates.js` | `calKey`, `getWeekCutoff` (Wed 18:30), `parseDay`, `dayEnd`, `avg1`, `WEEK_MS` |
| `calc/progress.js` | `Progress`: score → gate → section → module → project %, prerequisites, log replay, open nodes, bottleneck modules |
| `calc/forecast.js` | `Forecast`: working-week maths over the holiday calendar, module completion forecast, forecast order |
| `calc/kr.js` | `KRCalc`: due dates, milestones, the pace line, KR status, the 專案概況 KR statistics and verdict |
| `calc/views.js` | `Views`: the data behind 卡關, 出發看板 and 整體專案進度, so their render functions only build HTML |

Inputs:
- `st` = `calcState()` (in `04-state.js`): `{ scores, baseline, holidays }`
- `od` = `okrData()`: `{ objectives, krs, updates, log }`
- "now" is always passed in.

The old global names (`getScore`, `modulePct`, `computeKRStats`, `krStatus`, …) remain as one-line wrappers
that pass the live state, so callers did not change.

## Data, sign-in and permissions (refactor phase 6)

- **`data/supabase.js`** is the only file that touches the Supabase client (`db`).
  - Pages call `Data.*`, e.g. `Data.moduleScores(mod)`, `Data.saveKR(id, row)`, `Data.loadBaseline()`.
  - They also call `writeScore`, `fetchAllLog` and `fetchAllRows`.
  - These return Supabase's own `{ data, error }` promises, so callers handle results exactly as before.
- **`auth.js`** turns a Google session or a picked name into `currentMember` (null = view only).
- **`permissions.js`** answers every "may this member …" question:
  - `hasFullEditAccess`, `canEditTask`, `scoreCreditTo`, `canEditBaseline`, `canEditOKR`, `canUpdateKR`, `canEditKRSchedule`.
  - Each takes the member as an argument.
  - It only shapes the UI. Supabase's row rules are what actually allow a write: company accounts read, and members in `bb6_members` write.

## State: `store.js` (refactor phase 5)

The app's mutable state is one object, `Store`, in five groups:

| Group | Keys |
|---|---|
| `session` | `currentMember`, `authToken`, `authEmail` |
| `nav` | `currentModule`, `currentSection`, `currentOvTab`, `trendModule`, `trendTab` |
| `data` | `allScores`, `moduleLoaded`, `baselineReady`, `baseline`, `okr`, `holidayCal`, `lastLogData`, `sheetState`, `weekSheetsLoading`, `weekSheetsFailed` |
| `derived` | `krStats`, `krScheduled`, `krOverdue`, `krTopOwner`, `boardRowsCache` (figures one render leaves for another) |
| `view` | `ovOpen`, `ovShowDone`, `myOpenAll`, `trackerOpened`, `cheerState`, `tour` |

- `Store.get(k)`, `Store.set(k, v)`, `Store.subscribe(k, fn)` (returns an unsubscribe), `Store.snapshot()` for the console.
- The old global names are window properties that read and write the store, so existing code
  (`currentModule = 'C2'`, `allScores[mod][sec]`) is unchanged. Assigning notifies subscribers; changing an object in
  place does not. An unknown key throws, so a typo cannot create a stray value.
- Renders are still called explicitly. Their order matters (a render reads what another left in `derived`), so the
  store does not trigger them.
- Not in the store: constants, timers, DOM references, realtime channel handles and render caches. Each stays in
  the one file that uses it.
- `Prefs` lists every localStorage key (`Prefs.KEYS`) and reads / writes them without ever throwing
  (`get`, `set`, `remove`, `getJSON`, `setJSON`; `storeGet` / `storeSet` are short names for the first two).
  Only the theme boot script in `index.html` reads storage on its own, before any script loads.

## Actions: `actions.js` (refactor phase 7)

Markup names what a control does; it carries no JavaScript.

| Markup | Event | Template helper |
|---|---|---|
| `data-action="name"` | click | `act('name', arg, …)` |
| `data-change="name"` | change | `onChange('name', arg, …)` |
| `data-input="name"` | input | `onInput('name', arg, …)` |
| `data-toggle="name"` | toggle (`<details>`) | written in `index.html` |
| `data-stop` | a click goes no further than this element | |

- Arguments ride in `data-args` as JSON (`data-args='["okr"]'`); the helpers escape them. A handler that needs
  the control itself (a `<select>`'s value, a checkbox, `data-sheet` / `data-cell`) reads it from the element.
- One listener per event type on `document`, in the capture phase, so an action runs before any other click
  handler, as an inline `onclick` did. It walks from the clicked element up, running every action it meets
  (inner first, the way inline handlers bubbled) until an element with `data-stop`. There the real event is
  stopped too, at that element, so `document` listeners (closing pop-ups, the sheet editor) see exactly what
  they saw before. Disabled controls run nothing.
- Register a new action in `actions.js`: `Actions.calls('click', ['fnName'])` when the markup's arguments go straight
  to a top-level function, or `Actions.define('click', { name: function (args, el, event) { … } })` otherwise.
- `node tools/regression/actions-check.js` fails on any inline handler, any action used but not registered, and any
  registered action that is never used. The browser probe `tools/regression/actions.js` checks the rendered pages.
- Shared markup pieces: `okrModalActions(save, del)` (the OKR forms' footer) and `sheetJumpOpen(…)` (a row that
  jumps to one cell of a sheet).

