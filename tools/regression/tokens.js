// Every palette (all of them, not only the four in fingerprint.js): the computed value of each design
// token on the root and on the sidebar, plus a hash of every element's computed style per page.
// Pins token moves and CSS clean-ups that the four-palette fingerprint could miss.
async () => {
  const sleep = ms => new Promise(r => setTimeout(r, ms));
  const PAGES = ['weekly', 'okr', 'overview', 'tracker', 'flow'];
  const PROPS = ['display', 'color', 'background-color', 'background-image', 'font-size', 'font-weight', 'line-height', 'padding',
    'margin', 'border-top', 'border-right', 'border-bottom', 'border-left', 'border-radius', 'box-shadow', 'opacity', 'gap', 'outline', 'transform'];
  const fnv = s => { let h = 0x811c9dc5; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193); } return (h >>> 0).toString(16).padStart(8, '0'); };
  // Every custom property any stylesheet declares
  const names = new Set();
  const walk = rules => [...rules].forEach(r => {
    if (r.style) for (let i = 0; i < r.style.length; i++) if (r.style[i].startsWith('--')) names.add(r.style[i]);
    if (r.cssRules) walk(r.cssRules);
  });
  [...document.styleSheets].forEach(s => { try { walk(s.cssRules); } catch (e) {} });
  const list = [...names].sort();
  const read = el => { const cs = getComputedStyle(el); const o = {}; list.forEach(n => { o[n] = cs.getPropertyValue(n).trim(); }); return o; };
  if (!window.__fpWarm) { for (const p of PAGES) { switchPage(p); await sleep(800); } switchPage('weekly'); await sleep(1500); window.__fpWarm = true; }
  const out = { tokens: list.length, palettes: {} };
  for (const p of PALETTES.map(x => x.id)) {
    applyPalette(p); await sleep(60);
    const entry = { root: read(document.documentElement), sidebar: read(document.querySelector('.sidebar')), pages: {} };
    for (const pg of PAGES) {
      switchPage(pg); await sleep(300); window.scrollTo(0, 0);
      const parts = [];
      document.querySelectorAll('#page-' + pg + ' *').forEach(el => {
        if (!el.getClientRects().length) return;
        const cs = getComputedStyle(el);
        parts.push(el.tagName + '.' + (el.getAttribute('class') || '') + '|' + PROPS.map(k => cs.getPropertyValue(k)).join(';'));
      });
      entry.pages[pg] = fnv(parts.join('\n')) + ':' + parts.length;
    }
    out.palettes[p] = entry;
  }
  applyPalette('dark'); switchPage('weekly');
  return out;
}
