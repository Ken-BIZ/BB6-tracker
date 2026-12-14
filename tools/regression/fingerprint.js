// Visual fingerprint: for every page × palette, a hash per region of each visible element's
// computed style, box and own text. Same hashes = same pixels for practical purposes.
async () => {
  const PAGES = ['weekly', 'okr', 'overview', 'tracker', 'flow', 'video', 'material'];
  // One DevTools call can time out on all four palettes: set window.__fpPalettes first to run a subset
  // (the baseline is recorded as fingerprint-<width>-a.json = dark+light, -b.json = sakura+cocoa).
  const PALETTES = window.__fpPalettes || ['dark', 'light', 'sakura', 'cocoa'];
  const PROPS = ['display', 'position', 'color', 'background-color', 'background-image', 'font-family', 'font-size', 'font-weight', 'font-stretch',
    'line-height', 'letter-spacing', 'text-align', 'text-decoration-line', 'padding', 'margin', 'border-top', 'border-right', 'border-bottom', 'border-left',
    'border-radius', 'box-shadow', 'opacity', 'grid-template-columns', 'gap', 'flex-direction', 'align-items', 'justify-content', 'outline', 'visibility', 'transform'];
  const fnv = s => { let h = 0x811c9dc5; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193); } return (h >>> 0).toString(16).padStart(8, '0'); };
  const sleep = ms => new Promise(r => setTimeout(r, ms));
  function elKey(el) {
    const cs = getComputedStyle(el), r = el.getBoundingClientRect();
    const own = [...el.childNodes].filter(n => n.nodeType === 3).map(n => n.textContent.trim()).join(' ');
    return el.tagName + '.' + (el.getAttribute('class') || '') + '|' + PROPS.map(p => cs.getPropertyValue(p)).join(';') +
      '|' + [r.left, r.top + scrollY, r.width, r.height].map(Math.round).join(',') + '|' + own +
      '|' + ['::before', '::after'].map(p => { const c = getComputedStyle(el, p); return c.content === 'none' ? '' : c.content + c.backgroundColor + c.color; }).join('');
  }
  function regionHash(root) {
    const parts = [];
    [root, ...root.querySelectorAll('*')].forEach(el => { if (el.getClientRects().length) parts.push(elKey(el)); });
    return fnv(parts.join('\n')) + ':' + parts.length;
  }
  function regions(page) {
    // Direct blocks of the page (and of a single wrapping <section>) so a diff points at the block that moved
    const top = [...page.children];
    const list = top.length === 2 && top[0].tagName === 'SECTION' ? [...top[0].children, top[1]] : top;
    return list.filter(el => el.getClientRects().length).map((el, i) => [i + ':' + (el.id || el.className || el.tagName).toString().slice(0, 40), el]);
  }
  // Warm-up: visit every page once so charts, sheet data and lazy renders have settled before measuring
  if (!window.__fpWarm) {
    for (const p of PAGES) { switchPage(p); await sleep(p === 'video' || p === 'material' ? 1500 : 800); }
    switchPage('weekly'); await sleep(1500); window.__fpWarm = true;
  }
  const out = { viewport: innerWidth + 'x' + innerHeight, pages: {} };
  for (const pal of PALETTES) {
    applyPalette(pal);
    out.pages['shell@' + pal] = regionHash(document.querySelector('.sidebar') || document.body);
    for (const p of PAGES) {
      switchPage(p);
      await sleep(p === 'video' || p === 'material' ? 1200 : 500);
      window.scrollTo(0, 0);
      // Horizontal rows (module tabs on a phone) stop wherever the last centring left them: reset, let scroll handlers run
      document.body.querySelectorAll('*').forEach(el => { if (el.scrollWidth > el.clientWidth + 1 && el.scrollLeft) el.scrollLeft = 0; });
      await sleep(250);
      const page = document.getElementById('page-' + p), entry = {};
      regions(page).forEach(([name, el]) => { entry[name] = regionHash(el); });
      out.pages[p + '@' + pal] = entry;
    }
  }
  switchPage('weekly'); applyPalette('dark');
  return out;
}
