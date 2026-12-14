# js/

The app's main `<script>` from `index.html`, moved out verbatim (refactor phase 2). They are still classic
scripts sharing one global scope, loaded in file-number order, so every function and variable is visible to
every file and to the inline `onclick` handlers, exactly as before.

| File | What it holds |
|---|---|
| `01-supabase-auth` | Supabase client, Google sign-in (company domain only) |
| `02-sheets-backup` | silent backup to Google Sheets |
| `03-config` | members, workflows, tasks, gates, modules |
| `04-state` | scores, current page / module / section |
| `05-db-sync` | Supabase reads and writes, sync status |
| `06-scores-login` | score helpers, name picker, updateScore |
| `07-navigation` | page / module / section switching, flow accordion |
| `08-render-tracker` | 進度填報: gates, members, refreshAll |
| `09-render-overview` | 整體專案進度, CSV export |
| `10-okr` | OKR page |
| `11-settings-palette` | 完工預測設定, palettes, sidebar drawer |
| `12-forecast` | forecast maths, holiday calendar |
| `13-kr-view` | 專案概況 (KR view, departure board, boarding passes) |
| `14-charts` | trend and daily charts (React + Recharts) |
| `15-sheets` | 影片清單 / 教材總表 sync and editing |
| `16-tour` | the「？」guides |
| `17-cheer` | page illustrations and greeting |
| `18-snapshot` | data snapshot download (Ken) |
| `19-week-changes` | 本週變動 |
| `20-nav-dots` | sidebar red dots |
| `99-init` | `window.*` exports for inline handlers, then start-up (must stay last) |

Rules while this structure stands:
- Code that runs at load time may only call functions from its own file or an earlier one: a function
  declared in a later file does not exist yet (inside one script it would have been hoisted).
- The `window.*` export block moved from the end of the charts section to `99-init.js` for that reason; it
  references functions from later files. Top-level functions are already globals, so this changes nothing.
- Start-up code stays in `99-init.js`, loaded last.
