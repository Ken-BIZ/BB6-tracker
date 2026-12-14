# tools/

Local-only helpers for checking that a change keeps BB6 behaving the same. Nothing here is loaded by the site.

- `mock-server.js` serves the repo with **fake** config and deterministic sample data (never `.env`).
  `node tools/mock-server.js` (name-picker mode) · `--auth` (Google sign-in mode, fake domain `example.test`) · `--sheets=ok|empty|fail`.
- `regression/` holds browser probes, run through Chrome DevTools with `freeze.js` (+ `session.js` in sign-in mode) as the init script:
  - `ready.js` waits for data; `calc-golden.js` dumps every computed figure; `fingerprint.js` hashes each page × palette by region;
    `permissions.js` records what one identity can see and do.
  - `baseline/` is the reference recorded from the commit named in `baseline/README.md`. A refactor step passes when its output is identical.
