# css/

The styles that used to live in one `<style>` block in `index.html`, moved out verbatim (refactor phase 1).
`index.html` links them in this order, which is the original cascade order: a later file
still overrides an earlier one exactly as the later part of the old block did.

- `tokens.css`: every custom property set on the root element (sizes, timing, motion, brand hues, people,
  and the dark and light theme values), in three blocks: `:root`, dark, light. Change a token here.
- `palettes.css`: the ten illustrated 配色, each a block of token overrides on the root element and on `.sidebar`.
  The palettes' banner art, `body` ground and picker styles stay in `20-palettes.css`.
- `01`–`08`: the original page styles, oldest first.
- `10`–`25`: the layers added on top (shell and themes, the departure-board world, each critique round,
  palettes, motion, the newest fixes). Later layers deliberately override earlier ones.

Rules while this structure stands:
- Never reorder the `<link>` tags or rename a file to a different number.
- A new token goes in `tokens.css` (or a palette's block), not in a numbered file.
- New rules go at the end of the file for their layer, or in a new file with the next number.
- Asset URLs are root-absolute (`/assets/...`) so they resolve the same from any file.

Refactor phase 3 did two things and nothing else:
1. Moved the root tokens (from `01`–`16`) and the palette blocks (from `20`) into `tokens.css` and `palettes.css`.
   The two `color-scheme` declarations stay in `11-shell-themes.css`. Merging the token blocks was checked to
   leave every value unchanged in both themes.
2. Deleted 470 dead declarations: ones that the same selector, in the same media context, declares again later
   (the later one always won), plus the 103 rules and 3 media blocks that left empty. Earlier values kept on
   purpose as fallbacks for a later `color-mix()` were not touched.
Verified by `tools/regression/tokens.js` (every token, root and sidebar, for all 12 palettes at both widths, plus
a computed-style hash of every visible element per page) and the page fingerprints.
The layers were not regrouped by component: later layers override earlier ones by order, so moving a rule
between files changes what wins. Turning the remaining hard-coded colours into tokens is a design decision
per instance and is left for a design pass.
