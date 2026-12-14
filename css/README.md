# css/

The styles that used to live in one `<style>` block in `index.html`, moved out verbatim (refactor phase 1).
`index.html` links them in file-number order, which is the original cascade order: a later file
still overrides an earlier one exactly as the later part of the old block did.

- `01`–`08`: the original page styles, oldest first.
- `10`–`25`: the layers added on top (shell and themes, the departure-board world, each critique round,
  palettes, motion, the newest fixes). Later layers deliberately override earlier ones.

Rules while this structure stands:
- Never reorder the `<link>` tags or rename a file to a different number.
- New rules go at the end of the file for their layer, or in a new file with the next number.
- Asset URLs are root-absolute (`/assets/...`) so they resolve the same from any file.

Phase 3 of the refactor regroups these by component and moves every `:root` token into one file.
