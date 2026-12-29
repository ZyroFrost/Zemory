// report_layout_check - the measurable rules of skill app-report, run on a live report page by the repo's browser test.
//
// RULES are browser expressions that return true or a sentence saying what broke (evaluate once the page has settled).
// SELF_TEST holds a good page and a faulty page: the good one passes every rule, the faulty one fails each, which proves
// the check can go red. The rules read only the DOM and the markup contract of the skill (§9), so they hold for any framework.
//
//   import {RULES, SELF_TEST, FX_MEDIA} from '../scripts/report_layout_check.mjs';  // emulate FX_MEDIA first (CDP Emulation.setEmulatedMedia)
//   for (const r of RULES) { const v = await evaluate(r.check); if (v !== true) fail(r.id + ': ' + v); }
//   node scripts/report_layout_check.mjs --list      prints the rules
//
// A page with no report visual and no cross-filter point is not a report page: every rule passes there.

// Shared helpers, pasted at the start of every check (each check is evaluated alone).
const H = `
  const vis = () => [...document.querySelectorAll('[data-rp-visual]')].filter(e => e.getClientRects().length);
  const box = e => e.getBoundingClientRect();
  const txt = e => (e.innerText || e.textContent || '').trim();
  // (v23, Dashboard 16/11: "(5.8)% vs Target" read as +5.8) a % in brackets with no sign of its own - "(5,8)%" or "(5,8%)" - is
  // negative: the person's number format may show a negative in brackets (Settings > Numbers > Negatives); a year in brackets
  // "(2025)" stays what it is
  const num = s => { const t = String(s).replace(/\\s/g, '').replace('−', '-'), m = t.match(/[-+]?\\d+([.,]\\d+)?/); if (!m) return NaN;
    const v = Number(m[0].replace(',', '.')), after = t.slice(m.index + m[0].length, m.index + m[0].length + 2);
    return !/^[-+]/.test(m[0]) && t[m.index - 1] === '(' && (after === ')%' || after === '%)') ? -v : v; };
  const rgb = c => (c.match(/[\\d.]+/g) || []).slice(0, 4).map(Number);
  const clear = c => c === 'transparent' || (rgb(c).length === 4 && rgb(c)[3] === 0);
  const probe = cls => { const p = document.createElement('span'); p.className = cls; document.body.appendChild(p); const c = getComputedStyle(p).color; p.remove(); return c; };
  const sat = c => { const [r, g, b] = rgb(c); const mx = Math.max(r, g, b), mn = Math.min(r, g, b); return mx ? (mx - mn) / mx : 0; };
  const paint = m => { const st = getComputedStyle(m); return st.backgroundImage !== 'none' ? st.backgroundImage : m instanceof SVGElement ? st.fill : st.backgroundColor; };
  const name = v => txt(v.querySelector('[data-rp-title]') || v).slice(0, 30);
  const tabs = () => [...document.querySelectorAll('[role=tab], .board-tabs .nav-link')].filter(e => e.getClientRects().length); const still = () => matchMedia('(prefers-reduced-motion: reduce)').matches ? 'the test browser reports prefers-reduced-motion: reduce (Edge headless does) - emulate FX_MEDIA (Emulation.setEmulatedMedia, prefers-reduced-motion: no-preference) before the rules, or the fx rules judge nothing' : null;
  // (v16) a page of one matrix: its only data visual is a table (a P&L of 71 columns, as the report's own page)
  const lone = () => { const d = vis().filter(v => v.dataset.rpVisual !== 'cards' && !v.parentElement.closest('[data-rp-visual]')); return d.length === 1 && d[0].dataset.rpVisual === 'table' ? d[0] : null; };
  // (v29) a text the app keeps on screen (a label hidden to keep the others apart is not drawn), and its drawn shape - a slanted
  // one as turned: four corners on the screen from its own size and the turn of it or a parent (an SVG text: its box and
  // matrix). Two shapes meet when no side of either keeps them apart.
  const drawn = e => { if (!e.getClientRects().length) return false; const st = getComputedStyle(e); return st.visibility !== 'hidden' && Number(st.opacity) > 0; };
  // (v88, a dept report drawn at 0.88) an offset or client size is not scaled by the page's zoom, a rect is: a size read
  // the first way is brought to the second, by the panel the element stands in (a turned element's own rect tells no scale)
  const zoomed = e => { const p = e.closest('[data-rp-visual]') || e; return p.offsetWidth ? box(p).width / p.offsetWidth || 1 : 1; };
  const shape = e => {
    const r = box(e); let a = 0, w = r.width, h = r.height;
    if (e instanceof SVGGraphicsElement && e.getBBox) { const m = e.getCTM(), b = e.getBBox(), k = m ? Math.hypot(m.a, m.b) : 1; a = m ? Math.atan2(m.b, m.a) : 0; w = b.width * k; h = b.height * k; }
    else { const z = zoomed(e); w = e.offsetWidth * z || w; h = e.offsetHeight * z || h;
      for (let x = e, up = 0; x && up < 3; up++, x = x.parentElement) { const t = getComputedStyle(x).transform || ''; if (t.startsWith('matrix(')) { const m = t.slice(7).split(',').map(Number); a = Math.atan2(m[1], m[0]); break; } } }
    const cx = r.left + r.width / 2, cy = r.top + r.height / 2, c = Math.cos(a), s = Math.sin(a), hw = Math.max(0, w / 2 - .5), hh = Math.max(0, h / 2 - .5);
    return [[-hw, -hh], [hw, -hh], [hw, hh], [-hw, hh]].map(([x, y]) => [cx + x * c - y * s, cy + x * s + y * c]);
  };
  const meet = (p, q) => {
    for (const g of [p, q]) for (let i = 0; i < 4; i++) {
      const [x1, y1] = g[i], [x2, y2] = g[(i + 1) % 4], nx = y2 - y1, ny = x1 - x2, on = z => z.map(([x, y]) => x * nx + y * ny);
      const a = on(p), b = on(q);
      if (Math.max(...a) <= Math.min(...b) || Math.max(...b) <= Math.min(...a)) return false;
    }
    return true;
  };
`;
const rule = (id, text, body) => ({id, rule: text, check: `(() => {${H}${body}})()`}); export const FX_MEDIA = [{name: 'prefers-reduced-motion', value: 'no-preference'}]; // (v56, Dashboard 05/12)

// The words that name a comparison period or a base, in the app's two languages.
const PERIOD = String.raw`(MoM|WoW|QoQ|YoY|DoD|LMTD|LM|LY|LW|pp|vs\.?|of|so với|của|trên|tháng trước|tuần trước|kỳ trước|năm trước|chỉ tiêu|target|mục tiêu)`;

// (v29) the trade's codes always in capitals (rp-abbr-caps); the codes of each page's glossary join them. MoM, YoY and the like
// are written as they are and stay out.
const ABBR = ['EBITDA', 'KPI', 'YTD', 'MTD', 'LTD', 'AOV', 'ROI', 'COGS', 'SKU', 'NQ', 'TC', 'GP', 'HQ', 'NPS', 'OPEX', 'CAPEX'];
// (v29) an enlarged visual: the one whose enlarge button is pressed (aria-pressed) or that carries data-rp-focused; what it
// holds - its plot, svg, table, cards, text - is shown and has a size
const FOCUS_WHOLE = `
    const focused = [...document.querySelectorAll('.rp-focus-btn[aria-pressed=true]')].map(b => b.closest('[data-rp-visual]'))
      .concat([...document.querySelectorAll('[data-rp-visual][data-rp-focused]')]).filter(Boolean);
    for (const v of new Set(focused)) {
      if (!drawn(v) || box(v).height < 40) return 'an enlarged visual is not shown: ' + name(v);
      const parts = [...v.querySelectorAll('[data-rp-body], svg, table, .kpi-card, [data-rp-text]')].filter(p => !p.closest('.rp-focus-btn'));
      if (!parts.length && !txt(v).replace(txt(v.querySelector('[data-rp-title]') || document.createElement('i')), '').trim()) return 'an enlarged visual holds nothing: ' + name(v);
      const gone = parts.find(p => !drawn(p) || box(p).width < 1 || box(p).height < 1);
      if (gone) return 'an enlarged visual is blank - its ' + (gone.matches('table') ? 'table' : gone.matches('svg') ? 'drawing' : gone.matches('.kpi-card') ? 'cards' : 'plot') + ' stepped aside: ' + name(v);
    }
    return true;`;
// (v79, on an enlarged stacked chart of a Dashboard whose every figure gave way: a chart is enlarged so that its figures read
// better, so it never loses them) an enlarged chart shows its figures: at least one,
// and four in five of those it writes
const FOCUS_FIGURES = `
    const focused = [...document.querySelectorAll('.rp-focus-btn[aria-pressed=true]')].map(b => b.closest('[data-rp-visual]'))
      .concat([...document.querySelectorAll('[data-rp-visual][data-rp-focused]')]).filter(Boolean);
    for (const v of new Set(focused)) {
      if (v.dataset.rpVisual !== 'chart' && v.dataset.rpVisual !== 'donut') continue;
      if (![...v.querySelectorAll('[data-rp-mark]')].some(m => m.getClientRects().length && box(m).width > 0 && box(m).height > 0)) continue;
      const labels = [...v.querySelectorAll('[data-rp-label]')].filter(l => (l.textContent || '').trim());
      const seen = labels.filter(l => l.getClientRects().length && getComputedStyle(l).visibility !== 'hidden' && !l.hasAttribute('data-rp-crowd'));
      if (!seen.length) return 'an enlarged chart shows no figure: ' + name(v) + ' - enlarging is for reading the figures';
      if (seen.length < labels.length * 0.8) return 'an enlarged chart hides ' + (labels.length - seen.length) + ' of its ' + labels.length + ' figures: ' + name(v);
    }
    return true;`;

// the width the words of a table need: the longest word of a header, the whole text of a cell (rp-table-slack, rp-panel-alone)
const TABLE_NEED = `
    const pen = document.createElement('canvas').getContext('2d');
    const tw = (el, s) => { const st = getComputedStyle(el); pen.font = st.fontStyle + ' ' + st.fontWeight + ' ' + st.fontSize + ' ' + st.fontFamily;
      const x = st.textTransform === 'uppercase' ? s.toUpperCase() : s; return pen.measureText(x).width + (parseFloat(st.letterSpacing) || 0) * x.length; };
    const lab = cell => { let b = cell; for (const e of cell.querySelectorAll('*')) if ([...e.childNodes].some(n => n.nodeType === 3 && n.textContent.trim()) && e.getClientRects().length) b = e; return b; };
    const pad = el => { const st = getComputedStyle(el); return (parseFloat(st.paddingLeft) || 0) + (parseFloat(st.paddingRight) || 0); };
    const longest = (el, s) => s.split(/\\s+/).filter(Boolean).reduce((m, w) => tw(el, w) > m[1] ? [w, tw(el, w)] : m, ['', 0]);
    // most: the width past which a text cell wraps (a long text takes the room left and runs over lines, it makes no table wide)
    const need = (t, most = Infinity) => { const by = new Map();
      for (const cell of t.querySelectorAll(':scope > thead > tr > *, :scope > tbody > tr > *, :scope > tfoot > tr > *')) {
        if (cell.colSpan > 1) continue; const el = lab(cell), s = (el.innerText || el.textContent || '').trim(); if (!s) continue;
        const head = cell.tagName === 'TH' && cell.closest('thead');
        const marks = [...cell.children].filter(e => !e.contains(el) && e.offsetWidth && getComputedStyle(e).position !== 'absolute');
        const n = (head ? longest(el, s)[1] : Math.min(most, tw(el, s))) + pad(cell) + marks.reduce((a, e) => a + e.offsetWidth + 4, 0);
        by.set(cell.cellIndex, Math.max(by.get(cell.cellIndex) || 0, n)); }
      return [...by.values()].reduce((a, x) => a + x, 0); };
`;
export const RULES = [
  rule('rp-marked', 'every visual of a report page declares data-rp-visual (chart · table · donut · cards) so the rules can read it', `
    if (!document.querySelector('[data-cf-dim], [data-rp-visual]')) return true;
    const scope = document.querySelector('[data-rp-page]');
    if (!scope) return 'a report page without data-rp-page on its root';
    for (const card of scope.querySelectorAll('.card')) {
      if (card.closest('[data-rp-visual]') || card.querySelector('[data-rp-visual]') || !card.getClientRects().length) continue;
      const drawing = [...card.querySelectorAll('svg')].some(s => box(s).width >= 40 && box(s).height >= 40);
      if (drawing || card.querySelector('table, [data-cf-dim]')) return 'a visual without data-rp-visual: ' + txt(card).slice(0, 40);
    }
    return true;`),

  // (v50, every repo of the family: every board carries the effects of the original Glass kit, and a gate names the board that
  // lacks one) every chart mark shown enters with an effect of the approved template (the frame's effects.css,
  // 1.53.0: bars grow, a line draws itself, dots fade in, a donut sweeps) on itself or on the chart part that holds it, inside its
  // own visual - a page-wide reveal does not count. Named per visual. Read with motion on; a page without the frame's effects
  // (no rp-fx keyframes loaded) is not this rule's to judge. Lifted from Dashboard 93a38b5.
  rule('fx-charts', 'every chart mark enters with the template effect (bars grow, a line draws, a donut sweeps) - named per visual', `
    if (document.documentElement.classList.contains('fx-off')) return true; if (still()) return still();
    const loaded = [...document.styleSheets].some(s => { try { return [...s.cssRules].some(r => r.type === 7 && /^rp-fx-/.test(r.name)); } catch { return false; } });
    // (v52, Dashboard 4/12: a mock built on a frame pinned below 1.53.0 passed for want of the effects) a report page that draws
    // marks without the frame's effects loaded is red - the build carries a frame too old, never a pass
    if (!loaded) return document.querySelector('[data-rp-mark]') ? 'the chart effects of the frame are not loaded (no rp-fx keyframes): the build carries a frame below 1.53.0 - pin the latest' : true;
    const bad = new Map();
    for (const m of document.querySelectorAll('[data-rp-mark]')) {
      if (!m.getClientRects().length) continue;
      const vis = m.closest('[data-rp-visual], .rp-panel, .card');
      let ok = false;
      for (let e = m; e && e !== vis; e = e.parentElement) if (/^rp-fx-/.test(getComputedStyle(e).animationName)) { ok = true; break; }
      if (ok) continue;
      const title = ((vis && vis.querySelector('.card-title, .rp-bare-head')) || {}).textContent || (vis ? vis.className : '?');
      const cls = e => String(e.className.baseVal ?? e.className).trim().split(/\\s+/)[0];
      const key = String(title).trim().slice(0, 50) + ' <' + m.tagName.toLowerCase() + '.' + cls(m) + ' in .' + cls(m.parentElement) + '>';
      bad.set(key, (bad.get(key) || 0) + 1);
    }
    return bad.size ? 'charts whose marks enter with no effect (FX: bars / line / donut): ' + [...bad].map(([t, n]) => t + ' (' + n + ')').join('; ') : true;`),
  // (v53) every report table shown brings its rows in with the template's entry effect (the frame's effects.css, 1.55.0: rows fade
  // in one after the other) - named per table; a page drawing tables without the frame's effects loaded is red (a frame too old).
  // (v61, Dashboard 09/12: the rows faded in, their figures did not) a figure cell of the row has its own rp-fx-* too (the figures come in
  // column after column), and the row's own effect never moves it (no transform: a sticky column stays pinned).
  rule('fx-tables', 'every report table brings its rows in one after the other, then the figures of each row column after column; the row itself never moves - named per table', `
    if (document.documentElement.classList.contains('fx-off')) return true; if (still()) return still();
    const tables = [...document.querySelectorAll('[data-rp-visual] table')].filter(t => drawn(t) && t.tBodies.length && [...t.tBodies[0].rows].some(drawn));
    if (!tables.length) return true;
    const loaded = [...document.styleSheets].some(s => { try { return [...s.cssRules].some(r => r.type === 7 && /^rp-fx-/.test(r.name)); } catch { return false; } });
    if (!loaded) return 'the table effects of the frame are not loaded (no rp-fx keyframes): the build carries a frame below 1.55.0 - pin the latest';
    const bad = [], fx = e => /^rp-fx-/.test(getComputedStyle(e).animationName), kf = n => [...document.styleSheets].flatMap(s => { try { return [...s.cssRules]; } catch { return []; } }).find(r => r.type === 7 && r.name === n);
    for (const t of tables) {
      const row = [...t.tBodies[0].rows].find(drawn), cell = [...row.cells].slice(1).find(c => drawn(c) && (c.textContent || '').trim());
      const why = !fx(row) ? 'rows' : cell && !fx(cell) ? 'figures' : /transform|translate/.test(kf(getComputedStyle(row).animationName.split(',')[0].trim())?.cssText || '') ? 'the row moves' : ''; if (!why) continue;
      bad.push(name(t.closest('[data-rp-visual]')) + ' (' + why + ')');
    }
    return bad.length ? 'tables whose rows or figures enter with no effect, or whose row moves (FX: reveal - rows one after the other, figures column after column): ' + bad.slice(0, 6).join('; ') : true;`),
  // (v50, the same request) a figure card carries the template's card effects - the pointer light and the lean (sheen, tilt: the
  // frame sets them) and a figure that counts up when it shows (data-fx="count" on its number, the report kit's useCountUp); a
  // boxed panel the pointer light. Named per card or panel.
  rule('fx-cards', 'every figure card has sheen, tilt and a count-up figure, every panel its sheen - named per card', `
    if (document.documentElement.classList.contains('fx-off')) return true; if (still()) return still();
    if (!document.querySelector('.card.sheen')) return true;   // the frame's effects are not on this page (a bare page, a test)
    const out = [];
    const shown = e => e.getClientRects().length > 0;
    const label = e => String(((e.querySelector('.kpi-title, .card-title, .rp-bare-head') || {}).textContent) || e.className).trim().slice(0, 40);
    for (const k of [...document.querySelectorAll('[data-rp-page] .kpi-card')].filter(shown)) {
      const miss = ['sheen', 'tilt'].filter(c => !k.classList.contains(c)).concat(k.querySelector('[data-fx=count]') ? [] : ['count-up']);
      if (miss.length) out.push(label(k) + ' (' + miss.join(', ') + ')');
    }
    for (const p of [...document.querySelectorAll('[data-rp-page] .rp-panel.card:not(.rp-focus)')].filter(shown)) if (!p.classList.contains('sheen')) out.push(label(p) + ' (sheen)');
    return out.length ? 'cards without the template effects: ' + out.slice(0, 8).join('; ') + (out.length > 8 ? ' and ' + (out.length - 8) + ' more' : '') : true;`),

  // A. Percentages (§1)
  // (v53, every repo of the family: a sales-vs-target % read 2,500 % - the target set for a few stores of the scope only) a ratio
  // whose denominator covers only part of its scope writes "no <denominator> yet" (words), never a number: a % of 1,000 or more
  // on a report page is that fault, unless the figure declares it may be that wide (data-rp-pct-wide - a growth on a tiny base).
  rule('rp-pct-sane', 'a ratio of 1,000 % or more is a denominator that covers only part of the scope: the page writes "no <denominator> yet" instead (a figure that may truly be that wide declares data-rp-pct-wide)', `
    for (const e of document.querySelectorAll('[data-rp-page] .kpi-percentage, [data-rp-page] .kpi-main, [data-rp-page] [data-rp-pct], [data-rp-page] td, [data-rp-page] [data-rp-label]')) {
      if (!drawn(e) || e.closest('[data-rp-pct-wide]') || e.querySelector('td, .kpi-percentage, [data-rp-label]')) continue;
      const s = txt(e), m = s.match(/[-+(]?\\d[\\d.,]*\\s*%/);
      if (!m || /\\bpp\\b/.test(s)) continue;
      const digits = m[0].replace(/[^\\d.,]/g, '').replace(/[.,](?=\\d{3}(\\D|$))/g, '').replace(',', '.');
      if (Math.abs(Number(digits)) >= 1000) {
        const v = e.closest('[data-rp-visual]');
        return 'a ratio of ' + m[0].trim() + ' (its denominator covers part of the scope only: write "no <denominator> yet", or declare data-rp-pct-wide): ' + (v ? name(v) : s.slice(0, 30));
      }
    }
    return true;`),
  // (v53, every repo of the family: figures nearly black on the dark theme - colours of a source report copied as fixed values,
  // computed by a server that does not know the theme) every figure of a table cell and of a figure card stands out from what is
  // behind it, 3:1 at least (the floor for large or bold text; body figures read well above it); the background composed as the eye
  // sees it, the translucent glass layers laid over the page's own colour. A colour of meaning takes the theme's token of that
  // meaning (--rp-bad, --rp-good), a colour without hue the table's own text colour. Lifted from Dashboard's text-contrast.
  rule('rp-figure-contrast', 'every figure of a table and of a figure card stands out from its background, 3:1 at least, in both themes: a colour of meaning is the theme token of that meaning, never a fixed value that stays dark on a dark panel', `
    const parse = c => { const m = String(c).match(/rgba?\\(([^)]+)\\)/); if (!m) return null; const p = m[1].split(/[\\s,\\/]+/).filter(Boolean).map(Number); return [p[0], p[1], p[2], p.length > 3 ? p[3] : 1]; };
    const lum = ([r, g, b]) => { const f = q => { q /= 255; return q <= 0.03928 ? q / 12.92 : Math.pow((q + 0.055) / 1.055, 2.4); }; return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b); };
    const base = parse(getComputedStyle(document.body).backgroundColor) || [0, 0, 0, 0];
    const dark = document.documentElement.dataset.bsTheme === 'dark' || document.documentElement.classList.contains('dark');
    const page = base[3] > 0.5 ? base : dark ? [24, 25, 33, 1] : [245, 245, 249, 1];
    const behind = el => {
      const layers = [];
      for (let e = el; e && e !== document.documentElement; e = e.parentElement) { const c = parse(getComputedStyle(e).backgroundColor); if (c && c[3] > 0) { layers.push(c); if (c[3] >= 1) break; } }
      let under = layers.length && layers[layers.length - 1][3] >= 1 ? layers.pop().slice(0, 3) : page.slice(0, 3);
      for (const c of layers.reverse()) under = under.map((q, i) => q * (1 - c[3]) + c[i] * c[3]);
      return under;
    };
    const bad = [];
    const cells = [...document.querySelectorAll('[data-rp-visual] td, .kpi-card .kpi-main')].filter(e => drawn(e) && /\\d/.test(e.textContent || ''));
    for (const e of cells.slice(0, 600)) {
      const leaf = [...e.querySelectorAll('*')].reverse().find(x => (x.textContent || '').trim() && x.children.length === 0) || e;
      const fg = parse(getComputedStyle(leaf).color);
      if (!fg || fg[3] === 0) continue;
      const bg = behind(leaf), ink = fg.slice(0, 3).map((q, i) => q * fg[3] + bg[i] * (1 - fg[3]));
      const la = lum(ink), lb = lum(bg), ratio = (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05);
      if (ratio < 3) bad.push((e.textContent || '').trim().slice(0, 18) + ' (' + ratio.toFixed(1) + ':1)');
    }
    return bad.length ? 'figures that do not stand out from their background (3:1 at least): ' + bad.slice(0, 6).join('; ') + (bad.length > 6 ? ' and ' + (bad.length - 6) + ' more' : '') : true;`),
  rule('rp-pct-declared', 'every % on a report page declares data-rp-pct: up (rising is good) · down (rising is bad) · share (no direction)', `
    for (const e of document.querySelectorAll('[data-rp-visual] .kpi-percentage, [data-rp-visual] [data-rp-label], [data-rp-visual] td')) {
      if (!e.getClientRects().length || !/\\d\\s*(%|pp)/.test(txt(e))) continue;
      if (!['up', 'down', 'share'].includes(e.closest('[data-rp-pct]')?.dataset.rpPct)) return 'a % without data-rp-pct: ' + txt(e).slice(0, 30);
    }
    return true;`),
  rule('rp-pct-period', 'a % names its comparison period or its base (MoM · vs chỉ tiêu · của tổng …), never a bare figure', `
    const re = new RegExp(${JSON.stringify(PERIOD)}, 'i');
    for (const e of document.querySelectorAll('[data-rp-pct]')) {
      if (!e.getClientRects().length || e.closest('td, th, [data-rp-label]')) continue;
      const head = e.closest('[data-rp-visual]')?.querySelector('[data-rp-title]');
      if (!re.test(txt(e)) && !(e.dataset.rpPct === 'share' && head && re.test(txt(head)))) return 'a % without its period or base: ' + txt(e).slice(0, 30);
    }
    return true;`),
  rule('rp-pct-color', 'a directional % is green when it is good and red when it is bad (inverted for down); a share % takes neither colour', `
    const good = probe('text-success'), bad = probe('text-danger');
    for (const e of document.querySelectorAll('[data-rp-pct]')) {
      if (!e.getClientRects().length) continue;
      if (e.closest('[data-rp-target]')) continue;   // (v15) graded by its band, rp-target-graded
      // (v24, Dashboard 18/11) a figure in brackets is negative whether or not a minus stands inside: "(132) lỗi", "(-43,2) pp"
      const said = txt(e), boxed = /\\(\\s*[-−]?\\d[\\d.,]*\\s*(%|pp)?\\s*\\)/.test(said);
      let v = num(said); if (boxed && v > 0) v = -v;
      const c = getComputedStyle(e).color, kind = e.dataset.rpPct;
      if (kind === 'share') { if (c === good || c === bad) return 'a share % is coloured as up/down: ' + txt(e).slice(0, 30); continue; }
      if (!['up', 'down'].includes(kind) || !Number.isFinite(v) || v === 0) continue;
      const want = (v > 0) === (kind === 'up') ? good : bad;
      if (c !== want) return 'a ' + kind + ' % of ' + v + ' is not ' + (want === good ? 'green' : 'red') + ': ' + txt(e).slice(0, 30);
    }
    return true;`),
  rule('rp-pct-pp', 'a card whose figure is itself a ratio shows its change in percentage points (pp), never a second %', `
    for (const card of document.querySelectorAll('[data-rp-visual=cards] .kpi-card')) {
      const main = card.querySelector('.kpi-main'), pct = card.querySelector('[data-rp-pct]');
      if (!main || !pct || !/%\\s*$/.test(txt(main))) continue;
      if (pct.dataset.rpPct !== 'share' && /%/.test(txt(pct)) && !/pp/.test(txt(pct))) return 'a ratio card shows its change as %: ' + txt(card).slice(0, 40);
    }
    return true;`),

  // B. Cards (§2)
  rule('rp-cards', 'a card row holds only cards, every one with its % line; at least four on the overview, the first page of a board (v90)', `
    // (v90) the least of four is the overview's: the page named so, the open tab named so (or the first one when none is), a board
    // with no other page. Any other page carries what its topic needs, or no card
    const named = s => /^(tổng quan|overview)$/i.test((s || '').trim());
    const roots = [...document.querySelectorAll('[data-rp-page]')].filter(p => p.getClientRects().length && !p.querySelector('[data-rp-page]'));
    const needsFour = p => {
      if (!p) return true;
      if (named(p.dataset.rpPage)) return true;
      if (roots.length > 1) return !roots.some(r => named(r.dataset.rpPage)) && p === roots[0];
      // the frame's tab cluster (its rows and its "more" menu), else the tabs drawn on the page
      // (v105) a tab with parts is a button of the frame ("<tab> · <part>"), its item naming the address of the first part: a later
      // part is no overview, the first one is judged as its tab
      const kit = [...document.querySelectorAll('#page-tabs a[href], #page-tabs .page-tabs-group > button')].filter(t => !t.matches('.page-tabs-group a'));
      const all = kit.length ? kit : tabs(), trim = s => (s || '').replace(/[?#].*$/, '').replace(/\\/+$/, '');
      const name = t => t.textContent.split(' · ')[0];
      const on = all.find(t => t.matches('.active, [aria-selected=true], [aria-current=page]'));
      if (kit.length && !on) return false;
      if (on && on.matches('.page-tabs-group > button') && !trim(location.pathname).endsWith(trim(on.closest('[data-to]')?.dataset.to))) return false;
      return !on || named(name(on)) || !all.some(t => named(name(t))) && on === all[0];
    };
    for (const row of document.querySelectorAll('[data-rp-visual=cards]')) {
      if (!row.getClientRects().length) continue;
      if ([...row.querySelectorAll('svg, table')].some(e => !e.closest('.kpi-card'))) return 'a chart or a table inside the card row';
      const cards = [...row.querySelectorAll('.kpi-card')].filter(c => c.getClientRects().length && !c.parentElement.closest('.kpi-card'));
      if (cards.length < 4 && needsFour(row.closest('[data-rp-page]'))) return 'the card row of an overview holds ' + cards.length + ' card(s): at least four';
      const bare = cards.find(c => !c.querySelector('[data-rp-pct]'));
      if (bare) return 'a card without its % line: ' + txt(bare).slice(0, 30);
      // (v28, Dashboard Cons_Gate_102 §18) a card that would show only "—" is dropped, never shown
      const dash = cards.find(c => /^[—–-]?$/.test(txt(c.querySelector('.kpi-main') || c)));
      if (dash) return 'a card that shows only "—" (drop it): ' + txt(dash).slice(0, 30);
    }
    // (v28 §18, since v90 the overview only) an overview of charts tops its cards up to four from what it reads; not an export page
    // (one table) or a board whose owner settled its own cards (data-rp-cards-own on the page root)
    const page = document.querySelector('[data-rp-page]');
    if (page && needsFour(roots[0] || page) && !page.hasAttribute('data-rp-cards-own') && !lone() && !vis().some(v => v.dataset.rpVisual === 'cards')
      && vis().filter(v => v.dataset.rpVisual !== 'cards').length > 1) return 'an overview with no card row: top it up to four cards from the figures it reads';
    return true;`),
  // (v87) three facts, three lines: what else a card knows is in its tooltip. The lines are read from the text as drawn (a figure
  // and its small unit are one line); an icon, a button and the card's status face are no line
  rule('rp-card-three', 'a figure card shows three lines at most - its title, its figure, one line beside it, each on one line - and is 9rem tall at most (v87)', `
    for (const c of document.querySelectorAll('[data-rp-visual=cards] .kpi-card')) {
      if (!c.getClientRects().length || c.parentElement.closest('.kpi-card') || c.querySelector('[aria-pressed=true]')) continue;
      const rows = root => { const out = [], walk = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
        for (let n; (n = walk.nextNode());) {
          const e = n.parentElement; if (!n.textContent.trim() || !e.getClientRects().length || e.closest('button, .avatar, [data-rp-card-status], .visually-hidden') || getComputedStyle(e).visibility === 'hidden') continue;
          const g = document.createRange(); g.selectNodeContents(n);
          for (const q of g.getClientRects()) { if (q.width < 1) continue; const at = out.find(o => Math.min(o[1], q.bottom) - Math.max(o[0], q.top) > Math.min(o[1] - o[0], q.height) / 2);
            if (at) { at[0] = Math.min(at[0], q.top); at[1] = Math.max(at[1], q.bottom); } else out.push([q.top, q.bottom]); } }
        return out.length; };
      const title = c.querySelector('.kpi-title');
      if (title && rows(title) > 1) return 'a card title on ' + rows(title) + ' lines: ' + txt(title) + ' - a shorter one, the full meaning in its tooltip';
      const n = rows(c); if (n > 3) return 'a card of ' + n + ' lines, three at most (title, figure, one line beside it): ' + txt(title || c).slice(0, 40) + ' - the rest goes to its tooltip';
      const rem = parseFloat(getComputedStyle(document.documentElement).fontSize) || 16;
      if (innerWidth > 768 && innerHeight > 500 && c.offsetHeight > rem * 9 + 1) return 'a card ' + c.offsetHeight + ' px tall, ' + rem * 9 + ' at most: ' + txt(title || c).slice(0, 40);
    }
    return true;`),
  rule('rp-cards-apart', 'a card row stands alone on its line: no chart, donut or table beside it in the same row of the grid (v10)', `
    for (const row of document.querySelectorAll('[data-rp-visual=cards]')) {
      if (!row.getClientRects().length) continue;
      const r = box(row);
      const beside = vis().find(v => v !== row && v.dataset.rpVisual !== 'cards' && !row.contains(v) && !v.contains(row) && !v.closest('[data-rp-visual=cards]') &&
        Math.min(box(v).bottom, r.bottom) - Math.max(box(v).top, r.top) > Math.min(box(v).height, r.height) / 2);
      if (beside) return 'a ' + beside.dataset.rpVisual + ' stands beside the card row: ' + name(beside);
    }
    return true;`),
  rule('rp-cards-wrap', 'a card row too long for one line splits into even lines, top and bottom, the cards keeping their size: no card squeezed under 140 px, the lines differ by one card at most, no card alone on a line (v11)', `
    if ((innerWidth < 768 || innerHeight <= 500)) return true;   // a phone stacks the cards
    for (const row of document.querySelectorAll('[data-rp-visual=cards]')) {
      if (!row.getClientRects().length) continue;
      const cards = [...row.querySelectorAll('.kpi-card')].filter(c => c.getClientRects().length && !c.parentElement.closest('.kpi-card'));
      const narrow = cards.find(c => box(c).width < 140);
      if (narrow) return 'a card squeezed to ' + Math.round(box(narrow).width) + ' px (split the row into lines): ' + txt(narrow).slice(0, 30);
      const lines = new Map();
      for (const c of cards) { const k = Math.round(box(c).top / 4); lines.set(k, (lines.get(k) || 0) + 1); }
      const n = [...lines.values()];
      if (n.length > 1 && (Math.max(...n) - Math.min(...n) > 1 || Math.min(...n) === 1)) return 'card lines of uneven length: ' + n.join(' + ');
    }
    return true;`),
  // (v76, the person 16/12 on OPS_05 By AM: its four cards stood in the third row, under two lines of tables - the card row belongs at the top) the
  // card row of a page is its first line: no visual stands wholly above it
  rule('rp-cards-first', 'the card row is the first line of its page: no chart, donut or table stands above it (v76)', `
    const top = vis().filter(v => !v.parentElement.closest('[data-rp-visual]'));
    const cards = top.filter(v => v.dataset.rpVisual === 'cards');
    if (!cards.length) return true;
    const first = Math.min(...cards.map(c => box(c).top));
    const over = top.find(v => v.dataset.rpVisual !== 'cards' && box(v).bottom <= first + 1);
    return over ? 'a visual stands above the card row: ' + name(over) + ' - the cards come first' : true;`),
  rule('rp-card-tone', 'a figure card wears the plain fill of the frame\'s cards - no tone fill (data-tone) on it; its tone colours its icon only (v65, the user 12/12, Rule_Gate_98_FigureCardTone)', `
    const plain = [...document.querySelectorAll('.card')].find(c => c.getClientRects().length && !c.classList.contains('kpi-card') && !c.parentElement.closest('.card'));
    for (const c of document.querySelectorAll('[data-rp-visual=cards] .kpi-card')) {
      if (!c.getClientRects().length || c.parentElement.closest('.kpi-card')) continue;
      if (c.dataset.tone) return 'a figure card carries a tone fill (data-tone=' + c.dataset.tone + '); put the tone on its icon: ' + txt(c).slice(0, 30);
      const st = getComputedStyle(c);
      if (/gradient/.test(st.backgroundImage)) return 'a figure card painted with a gradient: ' + txt(c).slice(0, 30);
      if (plain && st.backgroundColor !== getComputedStyle(plain).backgroundColor)
        return 'a figure card filled ' + st.backgroundColor + ', the frame cards ' + getComputedStyle(plain).backgroundColor + ': ' + txt(c).slice(0, 30);
    }
    return true;`),
  rule('rp-card-no-overflow', 'the figure of a card never runs past its edge: words shrink and end in "…" (v13, the user 09/11)', `
    for (const m of document.querySelectorAll('[data-rp-visual=cards] .kpi-card .kpi-main, [data-rp-visual=cards] .kpi-card .kpi-main *')) {
      if (!m.getClientRects().length || !m.textContent.trim()) continue;
      if (m.scrollWidth > m.clientWidth + 1 && getComputedStyle(m).textOverflow !== 'ellipsis') return 'a card figure runs past its edge: ' + txt(m).slice(0, 30);
      const c = m.closest('.kpi-card');
      if (box(m).right > box(c).right + 1) return 'a card figure stands out of its card: ' + txt(m).slice(0, 30);
    }
    return true;`),
  rule('rp-card-fit', 'a figure card is as tall as what it holds: never more than 1.6 times its lines and padding (v10: a card pulled to the height of a chart beside it)', `
    for (const c of document.querySelectorAll('[data-rp-visual=cards] .kpi-card')) {
      if (!c.getClientRects().length || c.parentElement.closest('.kpi-card')) continue;
      // (v11, Dashboard 08/11) what the card DRAWS - its text and pictures at any depth: a Sneat card is .kpi-card > .card-body,
      // and the body stretches with the card, so its direct children always look as tall as the card
      const ink = [...c.querySelectorAll('*')].filter(e => e.getClientRects().length &&
        (e.matches('img, svg, canvas, input') || [...e.childNodes].some(n => n.nodeType === 3 && n.textContent.trim())));
      if (!ink.length) continue;
      const r = box(c), top = Math.min(...ink.map(e => box(e).top)), bottom = Math.max(...ink.map(e => box(e).bottom));
      // the lines from the card's top edge, and the same room again below them (the padding of the card and its body)
      const need = (bottom - r.top) + (top - r.top), h = r.height;
      if (h > need * 1.6 && h - need > 24) return 'a card ' + Math.round(h) + ' px tall for ' + Math.round(need) + ' px of content: ' + txt(c).slice(0, 30);
    }
    return true;`),
  rule('rp-figure-scale', 'a figure is never rounded to 0 with a unit (0 k · 0 tr · 0 tỷ): a value below the unit shows in a smaller unit or in full (v10, user 08/11: Group Size 1,75 read "0 k")', `
    const zero = /^[-+−]?0([.,]0+)?\\s?(k|K|nghìn|ngàn|tr|tr\\.|triệu|tỷ|ty|M|Mn|B|bn)$/;
    for (const v of vis()) for (const e of v.querySelectorAll('*')) {
      if (e.children.length || !e.getClientRects().length) continue;
      // (v24, the user 18/11) a true zero (its cell's data-rp-raw is 0) stays in the unit the person chose: not a figure rounded to 0
      if (e.closest('[data-fx-counting]')) continue;   // (v60) a figure still counting up (FX: reveal) is a passing value, not the figure
      const rawAt = e.closest('[data-rp-raw]'); if (rawAt && rawAt.dataset.rpRaw !== '' && Number(rawAt.dataset.rpRaw) === 0) continue;
      // (v70, Dashboard 14/12: biz01 franchise "0 tr", raw 24377175) a count-up off the screen has not started (it starts in view):
      //   a figure that counts, whose raw is not 0, outside the window is skipped; on screen "0 tr" still fails
      const er = e.getBoundingClientRect(), off = er.bottom < 0 || er.top > innerHeight || er.right < 0 || er.left > innerWidth;
      if (off && e.closest('[data-fx="count"]') && rawAt && Number(rawAt.dataset.rpRaw)) continue;
      const t = txt(e);
      if (zero.test(t)) return 'a figure rounded to 0 with its unit: "' + t + '" in ' + name(v);
    }
    return true;`),
  rule('rp-figure-one-line', 'a figure that fits one line never wraps: a data label, the value of a bar, a card figure and a table number stand on one line, a bar chart giving up bar length for them; only a name wraps, to two lines at most (v25: "88.76 %" broke in two beside a bar with room to spare)', `
    // the lines a text stands on, read from its own boxes (one per line), so padding or a tall row never counts as a line
    // (v33, Dashboard 20/11: a name clamped to two lines read 8 - a range keeps the boxes of the lines line-clamp hides) each text
    // counts only the lines inside the box of every element that cuts it between it and e (line-clamp, or overflow not visible)
    const lines = e => { const tops = [], w = document.createTreeWalker(e, NodeFilter.SHOW_TEXT);
      for (let t = w.nextNode(); t; t = w.nextNode()) {
        let top = -1e9, bottom = 1e9;
        for (let a = t.parentElement; a; a = a === e ? null : a.parentElement) {
          const st = getComputedStyle(a), clamp = st.webkitLineClamp && st.webkitLineClamp !== 'none';
          if (clamp || st.overflowY !== 'visible') { const b = a.getBoundingClientRect(); top = Math.max(top, b.top); bottom = Math.min(bottom, b.bottom); }
        }
        const r = document.createRange(); r.selectNodeContents(t);
        for (const q of r.getClientRects()) if (q.width > .5 && q.height > 0 && q.top < bottom - 2 && q.bottom > top + 2) tops.push(q.top);
      }
      tops.sort((a, b) => a - b);
      let n = 0, last = -1e9; for (const t of tops) { if (t - last > 4) n++; last = t; } return n; };
    const skip = e => { if (!e.getClientRects().length || e.closest('.slant, [data-rp-slant]')) return true;
      const st = getComputedStyle(e); return st.visibility === 'hidden' || Number(st.opacity) === 0 || st.transform !== 'none'; };
    for (const v of vis()) {
      for (const e of v.querySelectorAll('[data-rp-label], .bar-value, td[data-rp-num], .kpi-main')) {
        if (skip(e) || !txt(e)) continue;
        const n = lines(e); if (n > 1) return 'a figure wraps onto ' + n + ' lines: "' + txt(e).replace(/\\s+/g, ' ').slice(0, 20) + '" in ' + name(v);
      }
      for (const e of v.querySelectorAll('[data-rp-name], .bar-name')) {
        if (skip(e) || !txt(e)) continue;
        const n = lines(e); if (n > 2) return 'a name runs to ' + n + ' lines, two at most: "' + txt(e).slice(0, 24) + '" in ' + name(v);
      }
    }
    return true;`),
  rule('rp-card-label', 'a card title fits its card and every title of a card row has one size (abbreviate, never shrink one card)', `
    for (const row of document.querySelectorAll('[data-rp-visual=cards]')) {
      const titles = [...row.querySelectorAll('.kpi-title')].filter(t => t.getClientRects().length);
      const cut = titles.find(t => t.scrollWidth > t.clientWidth + 1);
      if (cut) return 'a card title wider than its card: ' + txt(cut);
      if (new Set(titles.map(t => getComputedStyle(t).fontSize)).size > 1) return 'the card titles of one row differ in size';
    }
    return true;`),

  // C. Chart colours and labels (§3)
  rule('rp-chart-colour', 'every chart marks its series (data-rp-mark); no two charts of one view share the main colour; comparison series are grey', `
    const seen = new Map();
    for (const c of vis().filter(v => ['chart', 'donut'].includes(v.dataset.rpVisual))) {
      const mark = c.querySelector('[data-rp-mark]:not([data-rp-compare])');
      if (!mark && c.querySelector('[data-rp-empty]')) continue;   // an empty state: nothing to colour
      if (!mark) return 'a chart without data-rp-mark: ' + name(c);
      // (v13, Dashboard 09/11: the charts of a page stacked by one field - CCTV / OS - wear that field's fixed colours, as the
      // report does) a chart whose main parts are the values of a field it keys in its own legend shares the field's colours
      // (v20, Dashboard 15/11: a part of a two-field point carries data-cf-dim="group|method") any field it names that the legend keys
      const parts = (mark.closest('[data-cf-dim]')?.dataset.cfDim || '').split('|').filter(Boolean);
      const byField = parts.some(p => c.querySelector('[data-rp-legend] [data-cf-dim="' + CSS.escape(p) + '"]'));
      if (c.dataset.rpVisual === 'chart' && !byField) {
        const col = paint(mark);
        if (seen.has(col)) return 'two charts of one view share the main colour: ' + seen.get(col) + ' · ' + name(c);
        seen.set(col, name(c));
      }
      for (const m of c.querySelectorAll('[data-rp-compare]')) if (sat(paint(m)) > 0.15) return 'a comparison series is not grey: ' + name(c);
    }
    return true;`),
  rule('rp-label', 'chart data labels have no box behind them and every % label is bold', `
    for (const l of document.querySelectorAll('[data-rp-label]')) {
      if (!l.getClientRects().length) continue;
      const st = getComputedStyle(l);
      if (!(l instanceof SVGElement) && !clear(st.backgroundColor)) return 'a data label with a box: ' + txt(l);
      if (/%/.test(txt(l)) && Number(st.fontWeight) < 600) return 'a % label not bold: ' + txt(l);
    }
    return true;`),

  // D. Tables (§4)
  rule('rp-stacked-labels', 'a chart with a legend of a field is stacked by it and every part of 6 % of the length or more carries its number (v13)', `
    // (v16) a legend of measures (Revenue · Ebitda · % Ebitda side by side) is no field: its columns are grouped, not stacked
    for (const v of vis().filter(v => v.dataset.rpVisual === 'chart' && v.querySelector('[data-rp-legend] [data-cf-dim]:not([data-cf-dim=measure])'))) {
      const body = v.querySelector('[data-rp-body]') || v, b = box(body);
      const labels = [...v.querySelectorAll('[data-rp-label]')].filter(l => l.getClientRects().length).map(box);
      const marks = [...v.querySelectorAll('[data-rp-mark]')].filter(m => m.getClientRects().length && !m.closest('[data-rp-legend]'));
      // (v20, Dashboard 15/11: a thin part of a column read as 6 % by its width) parts that share a left and a width stack upward
      const key = m => { const r = box(m); return Math.round(r.left) + ':' + Math.round(r.width); }, keys = marks.map(key);
      const upward = keys.some((k, i) => keys.indexOf(k) !== i);
      for (const m of marks) {
        const r = box(m), long = upward ? r.height / (b.height || 1) : r.width / (b.width || 1);
        if (long < .06) continue;
        const inside = m.querySelector('[data-rp-label]') || labels.some(l => l.left + l.width / 2 >= r.left - 1 && l.left + l.width / 2 <= r.right + 1 && l.top + l.height / 2 >= r.top - 1 && l.top + l.height / 2 <= r.bottom + 1);
        if (!inside) return 'a part of a stacked chart carries no number of its own: ' + name(v);
      }
    }
    return true;`),
  rule('rp-labels-apart', 'no two data labels of a visual cover each other (v13)', `
    for (const v of vis()) {
      // (v20, Dashboard 15/11) a label the app hid to keep the others apart (visibility hidden, opacity 0) is not drawn
      // (v34, Dashboard 20/11) compared by the drawn shape: two slanted figures side by side have upright boxes that cross while
      // their lines run apart (BIZ_01 "45,61 tỷ" · "39,58 tỷ": boxes 35x35 over each other, 32 px apart across lines 10 px high)
      const ls = [...v.querySelectorAll('[data-rp-label]')].filter(l => drawn(l) && txt(l)).map(l => [l, shape(l)]);
      for (let i = 0; i < ls.length; i++) for (let j = i + 1; j < ls.length; j++)
        if (meet(ls[i][1], ls[j][1])) return 'two numbers cover each other (' + txt(ls[i][0]) + ' · ' + txt(ls[j][0]) + '): ' + name(v);
    }
    return true;`),
  rule('rp-labels-led', 'a label moved away from its point carries a leader to it (v19)', `
    for (const m of document.querySelectorAll('[data-rp-visual] [data-rp-mark]')) {
      const l = m.querySelector(':scope > [data-rp-label]');
      if (!l || !l.getClientRects().length || !m.getClientRects().length) continue;
      const a = box(l), d = box(m), gap = Math.max(a.top - d.bottom, d.top - a.bottom);
      if (gap <= 16) continue;
      const lead = m.querySelector(':scope > [data-rp-leader]');
      if (!lead || box(lead).height < gap - 8) return 'a label moved ' + Math.round(gap) + ' px from its point has no leader to it (' + txt(l) + ')';
    }
    return true;`),
  rule('rp-axis-labels', 'the names of an axis (data-rp-tick) never cover each other, on every chart: flat, slanted, wrapped, or the chart scrolls; still too close, only every k-th name is written (v29 gate of v28 §16, Dashboard Cons_Gate_102 §16); and no name runs past an edge of its panel (v107)', `
    // (v107) how far a name is drawn past its panel. What is drawn is the part its words and its own box share (a name cut with
    // "…" ends at its box). A box that scrolls holds what it scrolls through, a box that cuts holds what it shows.
    const past = (t, v) => {
      const g = document.createRange(); g.selectNodeContents(t);
      const w = g.getBoundingClientRect(), o = box(t), p = box(v);
      const b = {left: Math.max(o.left, w.left), right: Math.min(o.right, w.right), top: Math.max(o.top, w.top), bottom: Math.min(o.bottom, w.bottom)};
      let left = p.left, right = p.right, rolls = false, across = false;
      for (let s = t.parentElement; s; s = s.parentElement) {
        const st = getComputedStyle(s), q = box(s), z = q.width / (s.offsetWidth || q.width) || 1, a = q.left + (s.clientLeft || 0) * z;
        if (/auto|scroll/.test(st.overflowY) && s.scrollHeight > s.clientHeight + 1) rolls = true;
        if (!across && /auto|scroll/.test(st.overflowX) && s.scrollWidth > s.clientWidth + 1) {
          const from = a - s.scrollLeft * z; across = true;
          if (s === v) { left = from; right = from + s.scrollWidth * z; } else { left = Math.max(left === p.left ? from : left, from); right = Math.min(right === p.right ? from + s.scrollWidth * z : right, from + s.scrollWidth * z); }
        } else if (!across && s !== v && st.overflowX !== 'visible' && s.clientWidth) {
          if (s.clientWidth <= 1) return null;   // words for a screen reader only
          if (st.textOverflow === 'ellipsis') { b.left = Math.max(b.left, a); b.right = Math.min(b.right, a + s.clientWidth * z); }
          else { left = Math.max(left, a); right = Math.min(right, a + s.clientWidth * z); }
        }
        if (s === v) break;
      }
      return Object.entries({left: left - b.left, right: b.right - right, top: rolls ? 0 : p.top - b.top, bottom: rolls ? 0 : b.bottom - p.bottom}).find(([, px]) => px > .5) || null;
    };
    const out = [];
    for (const v of vis()) {
      if (v.parentElement.closest('[data-rp-visual]')) continue;
      for (const t of v.querySelectorAll('[data-rp-tick]')) {
        const far = drawn(t) && txt(t) && past(t, v);
        if (far) { out.push('the axis name "' + txt(t).slice(0, 20) + '" runs ' + far[1].toFixed(1) + ' px past the ' + far[0] + ' edge: ' + name(v)); break; }
      }
      if (out.length) break;
    }
    for (const v of vis()) {
      const ts = [...v.querySelectorAll('[data-rp-tick]')].filter(t => drawn(t) && txt(t)).map(t => [t, shape(t)]);
      for (let i = 0; i < ts.length; i++) for (let j = i + 1; j < ts.length; j++)
        if (meet(ts[i][1], ts[j][1])) return ['two names of an axis cover each other (' + txt(ts[i][0]).slice(0, 20) + ' · ' + txt(ts[j][0]).slice(0, 20) + '): ' + name(v), ...out].join(' | ');
    }
    return out[0] || true;`),
  rule('rp-bar-gap', 'the columns of a column chart never touch: a tight chart makes its columns thinner, never closer (v29 gate of v28 §17)', `
    for (const v of vis().filter(v => v.dataset.rpAxis === 'column' || v.querySelector('[data-rp-axis=column]'))) {
      const ms = [...v.querySelectorAll('[data-rp-mark]')].filter(m => drawn(m) && box(m).width >= 1 && !m.closest('.bar-row')).map(m => box(m)).sort((a, b) => a.left - b.left);
      for (let i = 1; i < ms.length; i++) {
        const a = ms[i - 1], b = ms[i];
        if (Math.min(a.right, b.right) - Math.max(a.left, b.left) > 1) continue;   // parts of one stacked column
        if (b.left - a.right < 1) return 'two columns touch (' + Math.round(b.left - a.right) + ' px apart): ' + name(v);
      }
    }
    return true;`),
  rule('rp-bar-values-apart', 'the figures over the columns never stack: one that would cover a figure already shown is hidden (its value stays in the tip); compared by their drawn shape, a slanted figure as turned (v29 gate of v28 §17)', `
    for (const v of vis().filter(v => v.dataset.rpAxis === 'column' || v.querySelector('[data-rp-axis=column]'))) {
      const ls = [...v.querySelectorAll('[data-rp-label]')].filter(l => drawn(l) && txt(l)).map(l => [l, shape(l)]);
      for (let i = 0; i < ls.length; i++) for (let j = i + 1; j < ls.length; j++)
        if (meet(ls[i][1], ls[j][1])) return 'two figures over the columns stack (' + txt(ls[i][0]) + ' · ' + txt(ls[j][0]) + '): ' + name(v);
    }
    return true;`),
  rule('rp-no-upright','no text stands upright: a long figure or name slants at 45°, never 90° (v19)', `
    const page = document.querySelector('#page') || document.body;
    for (const e of page.querySelectorAll('*')) {
      if (!e.getClientRects().length || ![...e.childNodes].some(n => n.nodeType === 3 && n.textContent.trim())) continue;
      const s = getComputedStyle(e);
      if (s.writingMode.startsWith('vertical') || s.writingMode.startsWith('sideways')) return 'a text stands upright (writing-mode ' + s.writingMode + '): ' + e.textContent.trim().slice(0, 30);
      let x = e;
      for (let up = 0; x && up < 3; up++, x = x.parentElement) {
        const t = getComputedStyle(x).transform || '', m = t.startsWith('matrix(') ? t.slice(7).split(',').map(Number) : null;
        if (m && Math.abs(m[0]) < .26 && Math.abs(m[1]) > .96) return 'a text turned near a quarter turn: ' + e.textContent.trim().slice(0, 30);
      }
    }
    return true;`),
  rule('rp-tip-field-value', 'a tip of a data mark says one fact a line, "Field: Value", every number in full - never cut to tỷ / tr / k / M (v13, the user 09/11)', `
    for (const m of document.querySelectorAll('[data-rp-visual] [data-rp-mark][data-tip], [data-rp-visual] [data-rp-mark] [data-tip]')) {
      if (!m.getClientRects().length) continue;
      for (const line of (m.getAttribute('data-tip') || '').split('\\n').map(s => s.trim()).filter(Boolean)) {
        if (!line.includes(': ')) return 'a tip line without "Field: Value": ' + line.slice(0, 40);
        // (Dashboard 15/11) judge the value only when the value IS a figure - "Voucher: HN - Giải khát chỉ 9k" is a name from the data
        if (/^[+\\-−]?[\\d.,]*\\d\\s*(tỷ|tr|k|K|M|B|bn)$/.test(line.slice(line.indexOf(': ') + 2).trim())) return 'a tip number cut short: ' + line.slice(0, 40);
      }
    }
    return true;`),
  // (v22, 16/11, from Dashboard's own gate: a combo's column told only "Revenue LY") what a chart's legend names, its tooltip names
  rule('rp-tip-all-legend', 'a chart\'s tooltip names every entry of its legend: the fullest tip of a chart whose legend names two series or more carries each name, as a Power BI combo tooltip (v22, 16/11)', `
    for (const v of document.querySelectorAll('[data-rp-visual="chart"]')) {
      if (!v.getClientRects().length) continue;
      const key = v.querySelector('[data-rp-legend]'); if (!key) continue;
      const names = [...key.children].filter(c => c.getClientRects().length && !c.matches('button, .btn')).map(c => c.textContent.trim()).filter(Boolean);
      if (names.length < 2) continue;
      // one mark per entry: a legend of the categories on the axis, each mark tells its own
      const marks = [...v.querySelectorAll('[data-rp-mark]')].filter(m => !m.closest('[data-rp-legend]') && m.getClientRects().length);
      if (marks.length <= names.length) continue;
      const tips = [...v.querySelectorAll('[data-rp-mark][data-tip], [data-rp-mark] [data-tip]')].filter(e => !e.closest('[data-rp-legend]')).map(e => e.getAttribute('data-tip') || '');
      if (!tips.length) continue;
      const full = tips.reduce((a, b) => b.split('\\n').length > a.split('\\n').length ? b : a).toLowerCase();
      const missing = names.filter(n => !full.includes(n.toLowerCase()));
      if (missing.length) return (v.querySelector('[data-rp-title]')?.textContent.trim() || 'a chart') + ': its tooltip leaves out the legend\\'s ' + missing.join(', ');
    }
    return true;`),
  // (v22, 16/11) a table's numbers follow --num-scale. (v43, even, one size throughout - the setting is
  // the size of the TABLE's text since frame 1.49.9, and a chart's figure grew while the words beside it stayed) a chart's labels
  // never follow it: doubled for a moment, a table number must double and a chart label must keep its size
  rule('rp-num-size', 'one size for words and figures: a number of a table grows and shrinks with the table text size (Settings > Numbers, --num-scale on <html>), a label of a chart keeps the size of its chart, never the table setting (v43, 27/11)', `
    const root = document.documentElement, cur = getComputedStyle(root).getPropertyValue('--num-scale').trim();
    if (!cur) return true;
    const shown = e => e && e.getClientRects().length && getComputedStyle(e).visibility !== 'hidden';
    // a chart label: one drawn on a data mark first; the figure in the middle of a donut is the chart's own KPI, never read here
    const labels = [...document.querySelectorAll('[data-rp-visual] [data-rp-label]')].filter(e => shown(e) && !e.closest('[class*="center"]'));
    const picks = [[...document.querySelectorAll('table td[data-rp-num], table td [data-rp-num]')].find(shown), labels.find(e => e.closest('[data-rp-mark]')) || labels[0]].filter(Boolean);
    if (!picks.length) return true;
    const before = picks.map(e => parseFloat(getComputedStyle(e).fontSize)), was = root.style.getPropertyValue('--num-scale');
    root.style.setProperty('--num-scale', String((parseFloat(cur) || 1) * 2));
    const after = picks.map(e => parseFloat(getComputedStyle(e).fontSize));
    if (was) root.style.setProperty('--num-scale', was); else root.style.removeProperty('--num-scale');
    // the doubled size made the frame of a sized table grow a scrollbar that stays after the size is back: lay the table out again
    for (const t of document.querySelectorAll('table[data-resize-id]')) { const w = t.style.width; t.style.width = ''; void t.offsetWidth; t.style.width = w; }
    for (const [i, e] of picks.entries()) {
      const label = e.matches('[data-rp-label]'), ratio = after[i] / before[i];
      if (label && Math.abs(ratio - 1) > .05)
        return 'a chart label follows the table text size (--num-scale), the words of its chart do not: ' + before[i] + ' px went ' + after[i] + ' px (' + (e.textContent || '').trim().slice(0, 20) + ')';
      if (!label && Math.abs(ratio - 2) > .15)
        return 'a table number does not follow the table text size (--num-scale): ' + before[i] + ' px stays ' + after[i] + ' px (' + (e.textContent || '').trim().slice(0, 20) + ')';
    }
    return true;`),
  rule('rp-value-colour', 'a colour on a value says its level: one colour per level (data-rp-cf) across the even and odd rows - a stripe never paints over it - and no purple or info colour stands for a level (v13, the user 09/11)', `
    const paintOf = e => { const s = getComputedStyle(e); return s.backgroundImage !== 'none' ? s.backgroundImage : !clear(s.backgroundColor) ? s.backgroundColor : s.color; };
    const hue = c => { const [r, g, b] = rgb(c).map(x => x / 255), mx = Math.max(r, g, b), mn = Math.min(r, g, b), d = mx - mn; if (!d) return -1;
      const h = mx === r ? ((g - b) / d) % 6 : mx === g ? (b - r) / d + 2 : (r - g) / d + 4; return (h * 60 + 360) % 360; };
    const seen = new Map();
    for (const cell of document.querySelectorAll('[data-rp-cf]')) {
      if (!cell.getClientRects().length) continue;
      const level = cell.dataset.rpCf, p = paintOf(cell);
      if (seen.has(level) && seen.get(level) !== p) return 'one level painted two ways (' + level + '): ' + seen.get(level) + ' / ' + p;
      seen.set(level, p);
      // (Dashboard 13/11) a color-mix() paint computes to color(srgb r g b / a), 0..1 - "srgb" holds "rgb" but no rgb(): read both
      const m = p.match(/rgba?\\([^)]*\\)/), s = !m && p.match(/color\\(srgb ([\\d.]+) ([\\d.]+) ([\\d.]+)/);
      const c0 = m ? m[0] : s ? 'rgb(' + s.slice(1, 4).map(x => Math.round(x * 255)).join(', ') + ')' : null;
      const h = c0 ? hue(c0) : -1;
      if (h >= 250 && h <= 320 && sat(c0) > .25) return 'a purple stands for a level (' + level + ')';
    }
    return true;`),
  rule('rp-target-graded', 'a % against a target is graded on its real value: < 40 red · 40 to < 70 orange · 70 to < 100 yellow · 100 and more green - four colours, never two (v13, the user 09/11; the bands set by the user)', `
    const band = v => v < 40 ? 0 : v < 70 ? 1 : v < 100 ? 2 : 3;
    const colour = e => { const s = getComputedStyle(e); return !clear(s.backgroundColor) ? s.backgroundColor : s.color; };
    const byBand = new Map();
    for (const cell of document.querySelectorAll('[data-rp-target]')) {
      if (!cell.getClientRects().length) continue;
      const v = Number(cell.dataset.rpTarget || NaN) || num(txt(cell));
      if (!Number.isFinite(v)) continue;
      const k = band(v), c = colour(cell);
      if (byBand.has(k) && byBand.get(k) !== c) return 'one band of % target painted two ways: ' + byBand.get(k) + ' / ' + c;
      byBand.set(k, c);
    }
    const cs = [...byBand.entries()];
    for (let i = 0; i < cs.length; i++) for (let j = i + 1; j < cs.length; j++) if (cs[i][1] === cs[j][1]) return 'two bands of % target share one colour (' + ['< 40', '40-70', '70-100', '>= 100'][cs[i][0]] + ' and ' + ['< 40', '40-70', '70-100', '>= 100'][cs[j][0]] + ')';
    const [r, g] = rgb(byBand.get(3) || 'rgb(0,128,0)'), [r0, g0] = rgb(byBand.get(0) || 'rgb(200,0,0)');
    if (g <= r) return 'a % target of 100 or more is not green';
    if (r0 <= g0) return 'a % target under 40 is not red';
    return true;`),
  rule('rp-table-style', 'every report table has a bold filled header, alternating rows, a bold total row and horizontal lines only', `
    for (const v of vis().filter(v => v.dataset.rpVisual === 'table')) {
      const t = v.querySelector('table'); if (!t) return 'a table visual without a table: ' + name(v);
      const th = t.querySelector('thead th'); if (!th) return 'a table without a header row: ' + name(v);
      const hs = getComputedStyle(th);
      if (Number(hs.fontWeight) < 600) return 'a table header not bold: ' + name(v);
      // (v8) a header pinned on glass is the card glass itself, clear through (app-sneat-glass pin-cover): no fill asked there
      const onGlass = hs.position === 'sticky' && !document.documentElement.classList.contains('solid');
      if (!onGlass && clear(hs.backgroundColor) && hs.backgroundImage === 'none') return 'a table header without its fill: ' + name(v);
      const rows = [...t.querySelectorAll('tbody tr')].filter(r => r.getClientRects().length && !r.hasAttribute('data-rp-total'));
      const look = r => { const a = getComputedStyle(r), b = getComputedStyle(r.cells[0] || r); return a.backgroundColor + b.backgroundColor + b.backgroundImage + b.boxShadow; };
      if (rows.length >= 3 && look(rows[0]) === look(rows[1])) return 'table rows do not alternate: ' + name(v);
      const total = t.querySelector('[data-rp-total]');
      if (total && Number(getComputedStyle(total.cells[0] || total).fontWeight) < 600) return 'a total row not bold: ' + name(v);
      for (const cell of [...t.querySelectorAll('tbody td')].slice(0, 30)) {
        const cs = getComputedStyle(cell);
        if (parseFloat(cs.borderLeftWidth) > 0 || parseFloat(cs.borderRightWidth) > 0) return 'a table with vertical lines: ' + name(v);
      }
    }
    return true;`),
  rule('rp-table-few', 'a table is not used for little information: one row ⇒ a card; one dimension with six values or fewer ⇒ a chart, unless the table is a visual of the report it rebuilds (data-pbi-visual, v35)', `
    for (const v of vis().filter(v => v.dataset.rpVisual === 'table' && !v.hasAttribute('data-rp-detail'))) {
      const rows = [...v.querySelectorAll('tbody tr')].filter(r => r.getClientRects().length && !r.hasAttribute('data-rp-total'));
      const dims = Number(v.dataset.rpDims || 1), cap = Number(v.dataset.rpRows || rows.length);
      if (cap === 1) return 'a one-row table (use a card): ' + name(v);
      // (v35, the user 20/11 through Dashboard Cons_Gate_102 §1) a table the report itself draws stays a table, however few groups
      if (v.closest('[data-pbi-visual]')) continue;
      if (dims === 1 && cap <= 6) return 'a table of ' + cap + ' groups (use a chart): ' + name(v);
    }
    return true;`),
  rule('rp-no-side-scroll', 'no table or chart scrolls sideways inside its frame (show the latest periods, fit the columns, switch to millions); a phone scrolls a data grid inside its frame (app-base M5)', `
    if ((innerWidth < 768 || innerHeight <= 500)) return true;
    // (v16) a page of one matrix scrolls it sideways inside its own frame, as the report does - never spilling out of its panel
    const one = lone();
    if (one) {
      const t = one.querySelector('table');
      let f = t && t.parentElement; while (f && f !== one && !/(auto|scroll)/.test(getComputedStyle(f).overflowX)) f = f.parentElement;
      if (t && box(t).width > box(one).width + 1 && (!f || f === one)) return 'a table wider than its panel and no sideways scroll of its own: ' + name(one);
      if (f && f !== one && box(f).right > box(one).right + 1) return 'the scroll frame of the matrix runs out of its panel: ' + name(one);
      return true;
    }
    for (const v of vis()) {
      // A table may also spill out of its panel without a scroll box: as wrong as scrolling.
      const t = v.querySelector('table'), body = v.querySelector('[data-rp-body]') || v;
      // Column widths are whole pixels (the column resize rounds each), so a sum may pass by half a pixel a column.
      if (t && box(t).width > body.clientWidth * zoomed(v) + Math.max(1, t.querySelectorAll('thead th').length / 2)) return 'a table wider than its panel: ' + name(v);
    }
    for (const v of vis()) for (const f of [v, ...v.querySelectorAll('*')]) {
      if (/(auto|scroll)/.test(getComputedStyle(f).overflowX) && f.scrollWidth > f.clientWidth + 1) return 'scrolls sideways: ' + name(v);
    }
    return true;`),
  // (v76, the person 16/12 on OPS_05 By AM: five panels on one line cut every header - "NH… VIÊN", "FULLTI…", "Tổn g" - a table squeezed until it
  // loses figures and letters is split into another row) no word of a table is cut: no "…" or clip, no
  // word broken in two across lines; a line with no room for all its tables splits into even lines. A name clamped to two lines
  // ([rp-table-rows] names, -webkit-line-clamp) is the one cut allowed.
  rule('rp-no-cut', 'no word of a table is cut: no "…", no clipped text, no word broken across lines - a line too tight splits into even lines (v76)', `
    // (v77, for every kind of screen) every screen, a phone too: a phone's table scrolls sideways
    // inside its own frame (app-base M5), so it has even less reason to cut a word
    const pen = document.createElement('canvas').getContext('2d');
    const tw = (el, s) => { const st = getComputedStyle(el); pen.font = st.fontStyle + ' ' + st.fontWeight + ' ' + st.fontSize + ' ' + st.fontFamily;
      const x = st.textTransform === 'uppercase' ? s.toUpperCase() : s; return pen.measureText(x).width + (parseFloat(st.letterSpacing) || 0) * x.length; };
    const lab = cell => { let b = cell; for (const e of cell.querySelectorAll('*')) if ([...e.childNodes].some(n => n.nodeType === 3 && n.textContent.trim()) && e.getClientRects().length) b = e; return b; };
    const pad = el => { const st = getComputedStyle(el); return (parseFloat(st.paddingLeft) || 0) + (parseFloat(st.paddingRight) || 0); };
    const longest = (el, s) => s.split(/\\s+/).filter(Boolean).reduce((m, w) => tw(el, w) > m[1] ? [w, tw(el, w)] : m, ['', 0]);
    for (const v of vis()) {
      for (const cell of v.querySelectorAll('table th, table td')) {
        if (!cell.getClientRects().length) continue;
        // (v112, frame 1.85.9) a column the person narrowed by hand: its words wrap on purpose (data-tight names its place, from 1)
        if ((cell.closest('table')?.dataset.tight || '').split(' ').includes(String(cell.cellIndex + 1))) continue;
        const el = lab(cell), s = (el.innerText || el.textContent || '').trim();
        if (!s || !el.clientWidth) continue;
        let clamp = false; for (let e = el; e && e !== cell.parentElement; e = e.parentElement) { const c = getComputedStyle(e).webkitLineClamp; if (c && c !== 'none') { clamp = true; break; } }
        if (clamp) continue;
        const st = getComputedStyle(el);
        if ((/(hidden|clip)/.test(st.overflowX) || st.textOverflow === 'ellipsis') && el.scrollWidth > el.clientWidth + 1) return 'a word cut in a table ("' + s.slice(0, 24) + '"): ' + name(v) + ' - give the table its room, or split the line into even lines';
        const [w, lw] = longest(el, s);
        if (lw > el.clientWidth - pad(el) + 1) return 'a word broken across lines in a table ("' + w + '"): ' + name(v) + ' - give the table its room, or split the line into even lines';
      }
    }
    return true;`),
  // (v76, on OPS_05 Detail "Phân Bổ Nhân Sự Theo Thâm Niên" stood alone on its line with more than half of it
  // empty, its first column stretched - the first column need not be that wide: with more than 40-50 % of the line empty, two tables share one line)
  // two tables each alone on a line, each needing 60 % of it or less, whose words fit one line
  // together, share it - each by what its words need
  // (v82, the requester 21/12 through Dashboard on MKT_01 "By marketing team by month": one column ~450 px empty while "%AD TC VS
  // LM" and "%TA VS LM" broke over two lines and a total read "872.231.6…" - a table with room balances its own columns: a column
  // wider than its longest line by more than 60 px gives way to a header that wraps or a cell that is cut, the cut or wrapped
  // first. rp-table-slack weighs two tables on one line; this weighs the columns inside one table.
  rule('rp-col-slack', 'a table with a column far wider than its words (60 px) never leaves the header of another column on two lines or a cell cut - its columns balance, the wrapped headers first (v82)', `
    const pen = document.createElement('canvas').getContext('2d');
    const tw = (el, s) => { const st = getComputedStyle(el); pen.font = st.fontStyle + ' ' + st.fontWeight + ' ' + st.fontSize + ' ' + st.fontFamily;
      const x = st.textTransform === 'uppercase' ? s.toUpperCase() : s; return pen.measureText(x).width + (parseFloat(st.letterSpacing) || 0) * x.length; };
    const lab = cell => { let b = cell; for (const e of cell.querySelectorAll('*')) if ([...e.childNodes].some(n => n.nodeType === 3 && n.textContent.trim()) && e.getClientRects().length) b = e; return b; };
    const pad = el => { const st = getComputedStyle(el); return (parseFloat(st.paddingLeft) || 0) + (parseFloat(st.paddingRight) || 0); };
    for (const v of vis()) for (const t of v.querySelectorAll('table')) {
      const heads = [...t.querySelectorAll(':scope > thead > tr:last-child > th')].filter(h => h.colSpan === 1 && h.getClientRects().length);
      if (heads.length < 2) continue;
      const need = new Map(), wrapped = [];
      for (const row of t.querySelectorAll(':scope > thead > tr:last-child, :scope > tbody > tr, :scope > tfoot > tr'))
        for (const cell of row.children) {
          if (cell.colSpan > 1 || !cell.getClientRects().length) continue;
          const el = lab(cell), s = (el.innerText || el.textContent || '').trim().replace(/\\s+/g, ' ');
          if (!s) continue;
          let clamp = false; for (let e = el; e && e !== cell.parentElement; e = e.parentElement) { const c = getComputedStyle(e).webkitLineClamp; if (c && c !== 'none') { clamp = true; break; } }
          const full = clamp ? 0 : tw(el, s) + pad(cell);
          need.set(cell.cellIndex, Math.max(need.get(cell.cellIndex) || 0, full));
          const st = getComputedStyle(el);
          if (!clamp && (/(hidden|clip)/.test(st.overflowX) || st.textOverflow === 'ellipsis') && el.scrollWidth > el.clientWidth + 1) wrapped.push([cell.cellIndex, '"' + s.slice(0, 20) + '" cut']);
          else if (!clamp && cell.tagName === 'TH' && tw(el, s) > cell.clientWidth - pad(cell) + 1) wrapped.push([cell.cellIndex, '"' + s.slice(0, 20) + '" on two lines']);
        }
      if (!wrapped.length) continue;
      // the room is looked for in the other columns: a column that is itself cut or wrapped has none to give
      const short = new Set(wrapped.map(w => w[0]));
      const slack = heads.filter(h => !short.has(h.cellIndex)).map(h => [h, h.getBoundingClientRect().width - (need.get(h.cellIndex) || 0)]).sort((a, b) => b[1] - a[1])[0];
      if (slack && slack[1] > 60) return 'a table holds ' + Math.round(slack[1]) + ' px of room in column "' + (slack[0].innerText || '').trim().slice(0, 20) +
        '" while ' + wrapped.slice(0, 3).map(w => w[1]).join(', ') + ': ' + name(v) + ' - balance its columns, the wrapped headers first';
    }
    return true;`),
  rule('rp-head-lines', 'a header of a table stands on two lines at most: one that needs three widens its own column (v92)', `
    if (innerWidth <= 768) return true;
    for (const v of vis()) for (const h of v.querySelectorAll('table > thead > tr > th')) {
      if (!h.getClientRects().length || !(h.innerText || '').trim()) continue;
      const tops = [], w = document.createTreeWalker(h, NodeFilter.SHOW_TEXT);
      for (let n; (n = w.nextNode());) {
        if (!n.textContent.trim() || n.parentElement.closest('.visually-hidden, svg')) continue;
        const r = document.createRange(); r.selectNodeContents(n);
        const least = (parseFloat(getComputedStyle(n.parentElement).fontSize) || 12) * .6;
        for (const b of r.getClientRects()) if (b.width > 1 && !tops.some(t => Math.abs(t - b.top) < least)) tops.push(b.top);
      }
      if (tops.length > 2) return 'a header on ' + tops.length + ' lines, "' + h.innerText.trim().replace(/\\s+/g, ' ').slice(0, 30) + '": ' + name(v) + ' - widen its column until it needs two';
    }
    return true;`),
  rule('rp-panel-alone', 'no panel takes a line to itself: two a line at least, unless it is the only panel of its page, a chart of 28 groups or more, or a table whose words need 60 % of the line (v87)', `
    if (innerWidth < 1200 || innerHeight < 700 || innerWidth < innerHeight) return true;
${TABLE_NEED}
    const pages = [...document.querySelectorAll('[data-rp-page]')].filter(p => p.getClientRects().length);
    for (const p of pages) {
      const own = vis().filter(v => v.dataset.rpVisual !== 'cards' && v.closest('[data-rp-page]') === p && !v.parentElement.closest('[data-rp-visual]') && box(v).height > 0);
      if (own.length < 2) continue;
      const w = box(p).width;
      for (const v of own) {
        const b = box(v), t = v.querySelector('table');
        if (own.some(o => o !== v && Math.min(box(o).bottom, b.bottom) - Math.max(box(o).top, b.top) > 8)) continue;
        if (v.dataset.rpVisual === 'chart' && Math.max(Number(v.dataset.rpPoints) || 0, v.querySelectorAll('[data-rp-tick]').length) >= 28) continue;
        if (v.dataset.rpVisual === 'table' && t && need(t, 320) + Math.max(0, b.width - box(t).width) >= w * 0.6) continue;
        return 'a panel alone on its line, ' + Math.round(b.width) + ' px: ' + name(v) + ' - two panels a line at least, each as large as its content needs';
      }
    }
    return true;`),
  rule('rp-table-slack', 'two tables each alone on a line that leave 40 % of it or more empty share one line, each by what its words need (v76)', `
    if (innerWidth < 1100) return true;
${TABLE_NEED}    const top = vis().filter(v => !v.parentElement.closest('[data-rp-visual]'));
    const page = (document.querySelector('[data-rp-page]') || document.body).getBoundingClientRect().width;
    const lines = new Map();
    for (const v of top) { const k = Math.round(box(v).top / 4); lines.set(k, [...(lines.get(k) || []), v]); }
    const solo = [...lines.values()].filter(l => l.length === 1 && l[0].dataset.rpVisual === 'table' && l[0].querySelector('table'))
      .map(([v]) => ({v, w: page, n: need(v.querySelector('table')) + Math.max(0, box(v).width - box(v.querySelector('table')).width)}))
      .filter(x => x.n <= x.w * 0.6);
    for (let i = 0; i < solo.length; i++) for (let j = i + 1; j < solo.length; j++)
      if (solo[i].n + solo[j].n + 16 <= Math.min(solo[i].w, solo[j].w)) return 'two tables alone on their lines, each leaving 40 % or more empty: ' + name(solo[i].v) + ' · ' + name(solo[j].v) + ' - put them on one line, each by what its words need';
    return true;`),
  // (v78, on OPS_01 of a Dashboard: a donut alone across the whole width with its names at the left edge and its figures at the
  // right - a donut never takes a whole line and leaves the rest of it empty; a line holds at least two or three) a donut shares
  // its line and is never wider than half the page
  rule('rp-donut-row', 'a donut shares its line - two or three donuts, or a donut beside other visuals - never alone on a line, never wider than half the page (v78)', `
    if (innerWidth < 768) return true;
    const top = vis().filter(v => !v.parentElement.closest('[data-rp-visual]'));
    const page = (document.querySelector('[data-rp-page]') || document.body).getBoundingClientRect().width;
    for (const d of top.filter(v => v.dataset.rpVisual === 'donut')) {
      const b = box(d);
      if (!top.some(v => v !== d && Math.abs(box(v).top - b.top) < 8)) return 'a donut alone on its line: ' + name(d) + ' - two or three donuts a line, or the donut beside the other visuals';
      if (b.width > page * 0.5 + 1) return 'a donut ' + Math.round(b.width) + ' px wide, more than half the page (' + Math.round(page) + ' px): ' + name(d);
    }
    return true;`),
  // (v78, the same words: the figures of a donut stand on its right, so an empty side is not left emptier) a donut with room has its legend
  // beside the ring, on its right, as wide as its words - not names at one edge of the panel and figures at the other; (v79, the
  // user 17/12) across or down by where the panel has room to spare, never fixed - the same sums as the frame's .donut-fit
  rule('rp-donut-legend', 'a donut legend goes where its panel has room to spare: under the ring when it fits there and more room is left down than across, beside the ring (on its right) otherwise; no wider than its words need (60 % of the panel at most in one column); taller than its ring, it stands in 2 or 3 columns when there is room across (v84)', `
    for (const d of vis().filter(v => v.dataset.rpVisual === 'donut')) {
      const ring = d.querySelector('svg'), leg = d.querySelector('[data-rp-legend], .legend'), s = getComputedStyle(d); if (!ring || !leg || !leg.getClientRects().length) continue;
      // (v99) the width is that of the box the frame lays out - the .donut-fit that holds the ring and the legend - when the
      // panel has one: measured on the panel, the padding of the card body between them counted as room the legend never had
      const f = leg.closest('.donut-fit'), o = f && d.contains(f) && f.contains(ring) ? f : d, so = getComputedStyle(o);
      const z = zoomed(d), r = box(ring), l = box(leg), w = (o.clientWidth - parseFloat(so.paddingLeft) - parseFloat(so.paddingRight)) * z, side = l.left >= r.right - 2;
      const h = box(d).bottom - parseFloat(s.paddingBottom) * z - Math.min(r.top, l.top), across = w - r.width - 16 * z - l.width, down = h - Math.max(r.height, l.height);
      // (v84) one column of names running down past its ring while two would stand beside it
      const cols = new Set([...leg.children].filter(e => e.getClientRects().length).map(e => Math.round(box(e).left))).size;
      if (cols === 1 && leg.children.length > 3 && l.height > r.height + 8 && r.width + 2 * l.width + 40 * z <= w) return 'a donut legend of ' + leg.children.length + ' parts in one column, ' + Math.round(l.height) + ' px beside a ring of ' + Math.round(r.height) + ' px, with room for 2 columns: ' + name(d) + ' - the box of the ring and the legend carries the class donut-fit of the frame';
      const fits = Math.max(r.width, l.width) <= w && r.height + 16 * z + l.height <= h, room = ' (room across ' + Math.round(across) + ' px, down ' + Math.round(down) + ' px): ';
      if (side && fits && (across < 0 || down > across + 24)) return 'a donut legend beside its ring where the room to spare is down' + room + name(d) + ' - put it under the ring';
      if (!side && across >= 0 && (!fits || across > down + 24)) return 'a donut legend under its ring where the room to spare is across' + room + name(d) + ' - put it beside the ring';
      if (side && cols === 1 && l.width > d.clientWidth * z * 0.6) return 'a donut legend ' + Math.round(l.width) + ' px wide in a ' + d.clientWidth + ' px panel, its names far from their figures: ' + name(d); }
    return true;`),
  // (v78, on a chart by month of one month: a bar chart of two columns took a line of its own and a line chart had two points;
  // few points are drawn as columns, and what stands below moves up beside them) a line of two points or fewer
  // is drawn as columns, and a chart of three points or fewer never takes a line of its own
  rule('rp-few-points', 'a line or area chart of two points or fewer is drawn as columns; a chart of three points or fewer never stands alone on its line (v78)', `
    for (const v of vis().filter(v => v.dataset.rpVisual === 'chart' && v.dataset.rpAxis === 'line' && v.dataset.rpPoints)) {
      const n = Number(v.dataset.rpPoints);
      if (n > 0 && n <= 2) return 'a line chart of ' + n + ' point' + (n > 1 ? 's' : '') + ': ' + name(v) + ' - draw it as columns';
    }
    if (innerWidth < 1100) return true;
    const top = vis().filter(v => !v.parentElement.closest('[data-rp-visual]'));
    for (const v of top.filter(v => v.dataset.rpVisual === 'chart' && v.dataset.rpPoints)) {
      const n = Number(v.dataset.rpPoints), b = box(v);
      if (n > 0 && n <= 3 && !top.some(o => o !== v && Math.abs(box(o).top - b.top) < 8)) return 'a chart of ' + n + ' point' + (n > 1 ? 's' : '') + ' alone on its line, ' + Math.round(b.width) + ' px: ' + name(v) + ' - it joins the line above';
    }
    return true;`),
  // (v7, every list of a dashboard has a row limit, the rest scrolls inside that list, never a long pile) - replaces rp-scroll-alone: a long table
  // stays on the page with the others
  rule('rp-table-rows-cap', 'a table of a report page shows ten rows at least and no more than the screen holds, and scrolls the rest inside its own frame - never a page-long list, never rows scrolled above empty screen; it stays on the page beside the other visuals', `
    for (const table of document.querySelectorAll('[data-rp-page] table')) {
      const rows = [...(table.tBodies[0]?.rows || [])].filter(r => r.getClientRects().length);
      if (rows.length <= 10) continue;
      let frame = table.parentElement;
      while (frame && !frame.matches('[data-rp-page]') && !/(auto|scroll)/.test(getComputedStyle(frame).overflowY)) frame = frame.parentElement;
      const what = name(table.closest('[data-rp-visual]') || table);
      if (!frame || frame.matches('[data-rp-page]')) return what + ': ' + rows.length + ' rows and no scroll of its own';
      const row = rows[0].getBoundingClientRect().height || 40, head = table.tHead ? table.tHead.getBoundingClientRect().height : 0;
      // (v17, user 14/11: a dashboard page is never left empty while its matrix needs scrolling) a table that still scrolls takes
      // the screen left below the page - the only table of its page as well (MKT_02 by dish: cards and one table, six rows)
      const page = table.closest('[data-rp-page]');
      if ((innerWidth > 768 && innerHeight > 500) && frame.scrollHeight > frame.clientHeight + 1 && page) {
        const room = innerHeight - box(page).bottom;
        if (room > 64) return what + ': scrolls its rows above ' + Math.round(room) + ' px of empty screen';
      }
      // (v16) the only table of its page takes the page: the cap is for a table among other visuals
      if (lone() && table.closest('[data-rp-visual]') === lone()) {
        // ... in a frame that really scrolls (overflow-x alone makes the other axis auto too, with nothing to scroll)
        if (frame.scrollHeight <= frame.clientHeight + 1 && box(table).bottom > innerHeight + 1) return what + ': ' + rows.length + ' rows run past the screen, no scroll of its own';
        continue;
      }
      // (v17) ten rows at least
      const ten = head + rows.slice(0, 10).reduce((a, r) => a + r.getBoundingClientRect().height, 0);
      // (v44, Dashboard 30/11 at D4: rows of two lines, ten need 662 px and the room under the bar is 499) ten, or as many as the
      // room under the top bar holds (--table-room) when ten do not fit
      const room = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--table-room')) || innerHeight;
      // (v85) one screen comes first: a page that fits its screen, with no room below for the missing rows, keeps fewer
      // (v101) measured with the frame's scale off, the screen is the one rp-one-screen reads: the window's height with the zoom given back
      let off = false; try { off = localStorage.getItem('sasinShell.scale') === 'off'; } catch (e) {}
      const seen = off ? innerHeight / Math.min(1, Math.max(0.7, Math.min(innerWidth / 1920, innerHeight / 1080))) : innerHeight;
      if (page && innerWidth >= 1200 && innerHeight >= 700 && innerWidth > innerHeight && box(page).bottom <= seen + 8 && innerHeight - box(page).bottom < ten - frame.clientHeight) continue;
      if (frame.clientHeight < Math.min(ten, room) - 2) return what + ': shows ' + Math.round((frame.clientHeight - head) / row) + ' rows of ' + rows.length + ', ten at least (or the room under the bar)';
    }
    return true;`),
  // (v110) the floor under every fitting: a table of five rows or more shows five whole rows in its frame, a smaller one all of its
  // rows - the one-screen fitting (v85) never squeezes a matrix to one or two rows. A row counts when most of its height is inside
  // the frame the table scrolls in (the visual itself when nothing scrolls).
  rule('rp-table-rows-floor', 'a table never shows fewer than five whole rows (all of them when it holds fewer); the one-screen fitting takes height from other panels, never under five rows (v110)', `
    for (const table of document.querySelectorAll('[data-rp-page] [data-rp-visual] table')) {
      if (!table.getClientRects().length || table.closest('[data-rp-visual="cards"]')) continue;
      const rows = [...(table.tBodies[0]?.rows || [])].filter(r => r.getClientRects().length);
      if (rows.length < 2) continue;
      let frame = table.parentElement;
      while (frame && !frame.matches('[data-rp-visual]') && !/(auto|scroll|hidden|clip)/.test(getComputedStyle(frame).overflowY)) frame = frame.parentElement;
      if (!frame) continue;
      const f = box(frame), head = table.tHead ? table.tHead.getBoundingClientRect().bottom : f.top;
      const top = Math.max(f.top, head), shown = rows.filter(r => { const b = box(r), inside = Math.min(b.bottom, f.bottom) - Math.max(b.top, top); return b.height && inside >= b.height * 0.6; }).length;
      const want = Math.min(5, rows.length);
      if (shown < want) return name(table.closest('[data-rp-visual]') || table) + ': shows ' + shown + ' row' + (shown === 1 ? '' : 's') + ' of ' + rows.length + ', ' + want + ' at least - give it height from the panels beside it or split the line';
    }
    return true;`),

  // E. Layout (§5)
  rule('rp-same-row', 'visuals of the same kind and fields sit in one row, with the same height and an even split of the width (a phone stacks them)', `
    if ((innerWidth < 768 || innerHeight <= 500)) return true;   // (v8) a phone stacks the visuals of a row
    const groups = new Map();
    for (const v of vis()) { if (!v.dataset.rpFields) continue; const k = v.dataset.rpVisual + '|' + v.dataset.rpFields; groups.set(k, [...(groups.get(k) || []), v]); }
    const page = document.querySelector('[data-rp-page]') || document.body;
    for (const [k, list] of groups) {
      if (list.length < 2) continue;
      // (v16) each one the whole row (a time series of twelve months per P&L line, OPS_03 Metrics): stacked as a phone stacks
      if (list.every(v => box(v).width >= box(page).width * 0.9)) continue;
      const spread = xs => Math.max(...xs) - Math.min(...xs);
      if (spread(list.map(v => box(v).height)) > 1) return 'visuals of one kind with different heights: ' + k;
      // (v25, never crammed into 1 line: split into 2 lines with the same content) a line too tight splits into even lines of
      // the same content - 5 = 3 + 2, 6 = 3 + 3 - none alone on a line, every line split evenly over the same width (no hole)
      const lines = new Map();
      for (const v of list) { const t = Math.round(box(v).top), at = [...lines.keys()].find(x => Math.abs(x - t) <= 1) ?? t; lines.set(at, [...(lines.get(at) || []), v]); }
      const all = [...lines.values()];
      if (all.length > 1) {
        const counts = all.map(l => l.length);
        if (spread(counts) > 1 || counts.some(c => c < 2)) return 'visuals of one kind on uneven lines (' + counts.join(' + ') + '): ' + k;
        const spans = all.map(l => Math.max(...l.map(v => box(v).right)) - Math.min(...l.map(v => box(v).left)));
        if (spread(spans) > 2) return 'the lines of one kind do not fill the same width (a hole): ' + k;
      }
      for (const l of all) if (spread(l.map(v => box(v).width)) > 1) return 'visuals of one kind with an uneven split: ' + k;
    }
    return true;`),
  rule('rp-even-split', 'blocks sharing one row that are meant to be equal are absolutely equal (never 325 + 330)', `
    const rows = new Map();
    for (const v of vis()) { if (v.parentElement.closest('[data-rp-visual]')) continue; const r = box(v), k = Math.round(r.top); rows.set(k, [...(rows.get(k) || []), r.width]); }
    for (const ws of rows.values()) for (let i = 0; i < ws.length; i++) for (let j = i + 1; j < ws.length; j++) {
      const d = Math.abs(ws[i] - ws[j]);
      if (d > 1 && d <= 5) return 'two blocks of one row differ by ' + d.toFixed(1) + ' px: split evenly';
    }
    return true;`),
  rule('rp-topn', 'a Top / Bottom N visual shows exactly N items (or every item when fewer exist)', `
    // (v109) an enlarged Top N shows the whole list (rp-topn-overview-only): N is counted only while it is not enlarged
    for (const v of vis().filter(v => v.dataset.rpTopn && !v.matches('[data-rp-focused]') && !v.querySelector('.rp-focus-btn[aria-pressed="true"]'))) {
      const n = Number(v.dataset.rpTopn), items = v.querySelectorAll('[data-rp-item]').length, total = Number(v.dataset.rpRows || n);
      if (items !== Math.min(n, total)) return 'a Top ' + n + ' shows ' + items + ': ' + name(v);
    }
    return true;`),
  // (v108) a Top / Bottom N is a panel of the overview only: a page or a part of its own (Products, Staff) shows the whole list.
  // The overview is a root marked data-rp-overview, or the page whose current crumb or chosen tab reads `Tổng quan` or `Overview`
  // alone (a part reads `Tổng quan · Staff`, so it is no overview). The words are written as escapes: no Vietnamese in the code.
  rule('rp-topn-overview-only', 'a Top / Bottom N stands on the overview page only, with its enlarge button, and shows the whole list once enlarged; every other page or part shows the whole list, with no Top N title and no see-all toggle (v108, v109)', `
    if (!vis().length) return true;
    const OV = /^(t\\u1ed5ng quan|overview)$/i;
    const current = [...document.querySelectorAll('[aria-current="page"], [role=tab][aria-selected="true"], .page-tabs-list > li.active')].map(txt);
    if (document.querySelector('[data-rp-overview]') || current.some(s => OV.test(s))) {
      // (v109) on the overview a Top N can be enlarged, and enlarged it shows every item the data holds
      for (const v of vis().filter(v => v.dataset.rpTopn && !v.parentElement.closest('[data-rp-visual]'))) {
        const btn = v.querySelector('.rp-focus-btn'), open = v.matches('[data-rp-focused]') || (btn && btn.getAttribute('aria-pressed') === 'true');
        if (!btn && !open) return 'a Top ' + v.dataset.rpTopn + ' on the overview has no enlarge button: ' + name(v);
        const items = v.querySelectorAll('[data-rp-item]').length, total = Number(v.dataset.rpRows || 0);
        if (open && total && items < total) return 'an enlarged Top ' + v.dataset.rpTopn + ' shows ' + items + ' of ' + total + ': ' + name(v) + ' - enlarged, it shows the whole list';
      }
      return true;
    }
    const TOP = /^(top|bottom)\\s*\\d+(\\s|$)/i, ALL = /^(xem t\\u1ea5t c\\u1ea3|see all|ch\\u1ec9 top\\s*\\d*|top\\s*\\d+\\s*only)$/i;
    for (const v of vis()) {
      if (v.parentElement.closest('[data-rp-visual]')) continue;
      const t = txt(v.querySelector('[data-rp-title]') || document.createElement('i'));
      if (v.dataset.rpTopn) return 'a Top ' + v.dataset.rpTopn + ' on a page that is not the overview: ' + name(v) + ' - show the whole list';
      if (TOP.test(t)) return 'a Top / Bottom N title on a page that is not the overview: ' + t.slice(0, 40) + ' - show the whole list';
      const toggle = [...v.querySelectorAll('button, a')].find(b => ALL.test(txt(b)));
      if (toggle) return 'a see-all toggle on a page that is not the overview: ' + name(v) + ' (' + txt(toggle) + ') - show the whole list';
    }
    return true;`),
  // (v95, Dashboard 24/12: ten suppliers' negative savings drawn as ten empty tracks) a negative figure grows from an axis in the
  // middle of its chart, never cut to nothing; the chart marks its axis line data-rp-zero
  rule('rp-negative-axis', 'a chart with a figure below zero stands on an axis in its middle: every negative bar or column is drawn, and its axis line is marked (data-rp-zero) (v95)', `
    for (const m of document.querySelectorAll('[data-rp-mark][data-rp-value]')) {
      if (!(Number(m.dataset.rpValue) < 0) || m.closest('[data-rp-pct]') || !m.getClientRects().length) continue;
      const v = m.closest('[data-rp-visual]') || m, b = box(m);
      if (b.width < 1 || b.height < 1) return 'a bar of ' + m.dataset.rpValue + ' is cut to nothing: ' + name(v) + ' - draw it from an axis in the middle';
      if (!v.querySelector('[data-rp-zero]')) return 'a chart with a bar of ' + m.dataset.rpValue + ' has no axis at zero (data-rp-zero): ' + name(v);
    }
    return true;`),
  rule('rp-baseline', 'the columns of the column charts of one row stand on one line', `
    const rows = new Map();
    for (const v of vis().filter(v => v.dataset.rpVisual === 'chart' && v.dataset.rpAxis === 'column')) {
      const bars = [...v.querySelectorAll('[data-rp-mark]')].filter(b => b.getClientRects().length && box(b).height > 0);
      if (!bars.length) continue;
      const k = Math.round(box(v).top);
      rows.set(k, [...(rows.get(k) || []), Math.max(...bars.map(b => box(b).bottom))]);
    }
    for (const b of rows.values()) if (Math.max(...b) - Math.min(...b) > 3) return 'the column bottoms of one row differ by ' + (Math.max(...b) - Math.min(...b)).toFixed(0) + ' px';
    return true;`),
  rule('rp-row-squeeze', 'panels of one kind and fields on one line each keep their whole title, their legend at one height and their plots on one top and one bottom; a line too tight for that splits into even lines (rp-same-row) (v25, the user 18/11: five line charts at 340 px cut their titles and put the legend beside the title on two, under it on three)', `
    if ((innerWidth < 768 || innerHeight <= 500)) return true;   // a phone stacks the visuals of a row
    const groups = new Map();
    for (const v of vis()) {
      if (!v.dataset.rpFields || v.parentElement.closest('[data-rp-visual]')) continue;
      const k = v.dataset.rpVisual + '|' + v.dataset.rpFields + '|' + Math.round(box(v).top); groups.set(k, [...(groups.get(k) || []), v]);
    }
    const spread = xs => Math.max(...xs) - Math.min(...xs);
    for (const list of groups.values()) {
      if (list.length < 2) continue;
      for (const v of list) { const t = v.querySelector('[data-rp-title]'); if (t && t.getClientRects().length && t.scrollWidth > t.clientWidth + 1) return 'a title cut on a tight line: "' + txt(t).slice(0, 30) + '" - split the line into even lines'; }
      const legends = list.map(v => { const l = v.querySelector('[data-rp-legend]'); return l && l.getClientRects().length ? box(l).top - box(v).top : null; }).filter(x => x !== null);
      if (legends.length > 1 && spread(legends) > 2) return 'the legends of one line stand at heights ' + spread(legends).toFixed(0) + ' px apart: ' + name(list[0]) + ' - split the line into even lines';
      const plots = list.map(v => v.querySelector('[data-rp-body]')).filter(b => b && b.getClientRects().length);
      if (plots.length === list.length) for (const edge of ['top', 'bottom']) {
        const d = spread(plots.map(b => box(b)[edge]));
        if (d > 2) return 'the plots of one line differ at their ' + edge + ' by ' + d.toFixed(0) + ' px: ' + name(list[0]);
      }
    }
    return true;`),
  rule('rp-fill', 'no column chart leaves more than 30 % of its width empty once full of data (its columns span at least 70 % of the plot)', `
    for (const v of vis().filter(v => v.dataset.rpVisual === 'chart' && v.dataset.rpAxis === 'column')) {
      const body = v.querySelector('[data-rp-body]') || v;
      const marks = [...body.querySelectorAll('[data-rp-mark]')].filter(m => m.getClientRects().length);
      if (marks.length < 2) continue;
      const b = box(body), l = Math.min(...marks.map(m => box(m).left)), r = Math.max(...marks.map(m => box(m).right));
      if (b.width > 0 && (r - l) / b.width < 0.7) return 'a chart uses ' + Math.round((r - l) / b.width * 100) + ' % of its width: ' + name(v);
    }
    return true;`),

  // F. Tabs, page names, titles (§6)
  rule('rp-no-hole', 'a board leaves no hole, on every page: every column of a row of visuals reaches the foot of the row (short charts stack beside a tall one), and a table the row stretches fills its panel with its rows - rows are found by where the visuals stand, whatever markup lays them out (v13, the user 09/11; v47, the user 02/12)', `
    if ((innerWidth < 768 || innerHeight <= 500)) return true;
    const page = document.querySelector('[data-rp-page]');
    if (!page) return true;
    const holds = c => c.getClientRects().length && box(c).height > 0 && !c.matches('[data-rp-visual=cards]') && (c.matches('[data-rp-visual]') || c.querySelector('[data-rp-visual]:not([data-rp-visual=cards])'));
    // (v47) every element holding visuals side by side is a row - a grid .row, a flex row of a page laid out from a report, a
    // column of stacked panels inside it - found from the visuals up, never by a class name (MKT_01 Overview 02/12: rows of
    // another markup were never measured, two columns of staggered panels left 47 px under the shorter one)
    const rows = new Set();
    for (const v of vis()) for (let e = v.parentElement; e && e !== page.parentElement; e = e.parentElement) rows.add(e);
    const lineCols = [];
    for (const row of rows) {
      const lines = new Map();
      for (const c of [...row.children].filter(holds)) { const k = Math.round(box(c).top / 8); (lines.get(k) || lines.set(k, []).get(k)).push(c); }
      for (const line of lines.values()) if (line.length > 1 && new Set(line.map(c => Math.round(box(c).left))).size > 1) { line.row = row; lineCols.push(line); }
    }
    const lastOf = c => { const vs = c.matches('[data-rp-visual]') ? [c] : [...c.querySelectorAll('[data-rp-visual]')].filter(v => v.getClientRects().length); return vs.sort((a, b) => box(b).bottom - box(a).bottom)[0] || c; };
    // (v49) a column goes on below its first panel: a sibling of the row under it, across the same width, starting before the line's
    // foot, is the same column (a grid of two panels stacked beside one twice as tall: IC_02 Errors 02/12 read 371 px of hole that
    // was the panel under it)
    const colLast = (line, c, foot) => { const cb = box(c); let last = lastOf(c);
      for (const s of [...line.row.children].filter(holds)) { const sb = box(s);
        if (s !== c && sb.top > cb.top + 4 && sb.top < foot && sb.left < cb.right - 4 && sb.right > cb.left + 4) { const l = lastOf(s); if (box(l).bottom > box(last).bottom) last = l; } }
      return last; };
    for (const line of lineCols) {
      const foot = Math.max(...line.map(c => box(c).bottom));
      for (const c of line) {
        const last = colLast(line, c, foot);
        if (foot - box(last).bottom > 24) return 'a hole of ' + Math.round(foot - box(last).bottom) + ' px under ' + name(last);
      }
    }
    // (v47) a table its row stretches fills its panel: its rows reach the panel's foot (or scroll inside it) - a table kept its rows to
    // the top of a panel twice its height (MKT_01 Overview: ten store rows in a panel stretched to three rows of pies)
    const inLine = new Set(lineCols.flat().map(lastOf));
    for (const v of inLine) {
      if (!v.matches('[data-rp-visual=table]')) continue;   // a chart a row stretches grows its plot: rp-plot-fills
      const vb = box(v);
      // (v48) the room left under the content, the bottom padding and border of every box between it and the panel taken off (a
      // panel body's 24 px read as 45 px empty under a table that filled its frame: OPS_04 Mobile 02/12)
      const edges = e => { let s = 0; for (let a = e.parentElement; a; a = a.parentElement) { const st = getComputedStyle(a); s += (parseFloat(st.paddingBottom) || 0) + (parseFloat(st.borderBottomWidth) || 0); if (a === v) break; } return s; };
      let gap = Infinity;
      for (const e of v.querySelectorAll('*')) {
        // the leaves of the panel: a row cell, a bar, a label, a drawing (svg, canvas, img) - never a box that only holds others
        if (e.closest('svg') !== e && e.closest('svg')) continue;
        if (!e.getClientRects().length) continue;
        const b = box(e);
        const paints = () => { const c = getComputedStyle(e).backgroundColor.match(/[\\d.]+/g) || []; return c.length === 4 ? Number(c[3]) > 0 : c.length === 3; };
        if (e.children.length && !e.matches('svg, canvas, img, [data-rp-mark]') && !(paints() && b.height < .9 * vb.height)) continue;
        // what a scroll box of the panel hides is not content on screen: rows past a table's frame end at the frame's foot
        let foot = vb.bottom, clip = null;
        for (let a = e.parentElement; a && a !== v; a = a.parentElement) if (/(auto|scroll|hidden|clip)/.test(getComputedStyle(a).overflowY) && box(a).bottom < foot) { foot = box(a).bottom; clip = a; }
        if (!(b.height > 0 && b.top < foot)) continue;
        gap = Math.min(gap, b.bottom >= foot && clip ? vb.bottom - foot - edges(clip) : vb.bottom - b.bottom - edges(e));
      }
      if (gap !== Infinity && gap > 32) return 'a panel stretched ' + Math.round(gap) + ' px below its content: ' + name(v);
    }
    return true;`),
  rule('rp-rank-name', 'a ranking bar gives its names 30 to 40 % of its width, on two lines at most (v13, the user 09/11)', `
    for (const n of document.querySelectorAll('[data-rp-visual] .bar-name')) {
      if (!n.getClientRects().length) continue;
      const row = n.parentElement, share = box(n).width / (box(row).width || 1);
      if (share < .29 || share > .41) return 'a ranking name takes ' + Math.round(share * 100) + ' % of its bar (30-40 %): ' + txt(n).slice(0, 30);
      const r = document.createRange(); r.selectNodeContents(n);
      const lines = new Set([...r.getClientRects()].filter(x => x.width > 0).map(x => Math.round(x.top / 3))).size;
      if (lines > 2) return 'a ranking name on ' + lines + ' lines (two at most): ' + txt(n).slice(0, 30);
    }
    return true;`),
  rule('rp-focus', 'every chart and donut has its enlarge button (.rp-focus-btn), as tall as a legend chip and on its line when the chart has a chip legend (v13, the user 09/11, as Power BI focus mode)', `
    for (const v of vis().filter(v => v.dataset.rpVisual === 'chart' || v.dataset.rpVisual === 'donut')) {
      const b = v.querySelector('.rp-focus-btn');
      if (!b || !b.getClientRects().length) return 'a chart with no enlarge button (.rp-focus-btn): ' + name(v);
      const chip = v.dataset.rpVisual === 'donut' ? null : v.querySelector('[data-rp-legend] > *');   // (v15) a donut's legend is a list
      if (chip && chip.getClientRects().length && (Math.abs(box(b).height - box(chip).height) > 1 || Math.abs(box(b).top - box(chip).top) > 2)) return 'the enlarge button is not a legend chip high and on its line: ' + name(v);
    }
    return true;`),
  rule('rp-focus-whole', 'an enlarged visual is never blank: the chart, table, cards or text it holds stay shown in focus (v29 gate of v28 §19; FOCUS_PROBE presses every enlarge button and runs it)', FOCUS_WHOLE),
  rule('rp-focus-figures', 'an enlarged chart shows its figures - at least one, and four in five of those it writes; a figure the chart leaves to its tips on the page is written in focus (v79; FOCUS_PROBE presses every enlarge button and runs it)', FOCUS_FIGURES),
  rule('rp-catalog-rows','a report card of a catalog page is a row as wide as its page, never a card in a narrow column (v13, the user 09/11)', `
    if ((innerWidth < 768 || innerHeight <= 500)) return true;
    for (const card of document.querySelectorAll('[data-rp-card]')) {
      if (!card.getClientRects().length) continue;
      const host = card.closest('.row') || card.parentElement;
      if (box(card).width < box(host).width * .9) return 'a report card ' + Math.round(box(card).width) + ' px wide in a row of ' + Math.round(box(host).width) + ' px (a row the width of the page)';
    }
    return true;`),
  rule('rp-tab-label', 'a page tab label is at most 10 characters and shows in full', `
    for (const t of tabs()) {
      const s = txt(t);
      if (s.length > 10) return 'a tab label of ' + s.length + ' characters: ' + s;
      if (t.scrollWidth > t.clientWidth + 1) return 'a tab label cut: ' + s;
    }
    return true;`),
  rule('rp-page-name', 'page and tab names carry no department code and no word Report / Dashboard / Báo cáo', `
    const code = (document.querySelector('[data-rp-page]')?.dataset.rpDept || '').toUpperCase();
    for (const t of [...tabs(), ...document.querySelectorAll('[data-rp-page-name]')]) {
      const s = txt(t);
      if (/\\b(report|dashboard)\\b|báo cáo/i.test(s)) return 'a page name says Report/Dashboard: ' + s;
      if (code && s.toUpperCase().split(/[^A-Z0-9]+/).includes(code)) return 'a page name carries the department code: ' + s;
    }
    return true;`),
  // (v74) every list of a board's pages, in the order it draws them: the tab strip (its tabs shown), its "more" menu while open,
  // a catalog card's pages, any tablist - hidden items count, the order is the board's
  rule('rp-tab-overview-first', 'a board with an overview page (Tổng quan / Overview) shows it first in every list of its pages', `
    const overview = s => /^(tổng quan|overview)$/i.test(s);
    const lists = [
      ...[...document.querySelectorAll('.page-tabs-list')].map(l => [...l.querySelectorAll(':scope > li[data-to]')]),
      ...[...document.querySelectorAll('#page-tabs-menu, .board-tabs')].map(l => [...l.children]),
      ...[...document.querySelectorAll('[role=tablist], nav')].map(l => [...l.querySelectorAll('[role=tab]')]),
    ];
    for (const items of lists) {
      const names = items.map(e => (e.textContent || '').trim()).filter(Boolean), at = names.findIndex(overview);
      if (at > 0) return 'the overview tab stands ' + (at + 1) + ' in its list, after ' + names.slice(0, at).join(', ');
    }
    return true;`),
  // (v75, Dashboard 16/12: PUR_01 By Quarter / By Month, MKT_01 Follow Month / Follow Week) two pages of one board whose visuals
  // and measures are the same once the period is set aside are one page: the signature of each page (kind, fields and title of
  // every visual, period words dropped) is kept per board for the run (sessionStorage), and pages shown together are compared too
  rule('rp-period-pages', 'two pages of one board with the same visuals and measures, apart only by their period (year, quarter, month, week, day, hour), are one page with a period switch on its bar', `
    const roots = [...document.querySelectorAll('[data-rp-page]')].filter(r => r.getClientRects().length && !r.querySelector('[data-rp-page]'));
    if (!roots.length) return true;
    const P = /\\b(L[MWQYD]|MoM|WoW|QoQ|YoY|DoD|[MWQY]TD|by (month|week|quarter|year|day|hour)|(month|week|quarter|year|day|hour)(ly)?|daily)\\b|theo (tháng|tuần|quý|năm|ngày|giờ)|tháng|tuần|quý|năm|ngày|giờ/gi;
    const norm = s => String(s || '').replace(P, ' ').replace(/[\\s·:-]+/g, ' ').trim().toLowerCase();
    const sigOf = r => [...r.querySelectorAll('[data-rp-visual]')].filter(v => v.closest('[data-rp-page]') === r && v.getClientRects().length)
      .map(v => v.dataset.rpVisual + '|' + norm(v.dataset.rpFields) + '|' + norm(txt(v.querySelector('[data-rp-title]') || document.createElement('i')))).sort().join(' / ');
    const key = 'rp-period-pages:' + location.pathname;
    let seen = {}; try { seen = JSON.parse(sessionStorage.getItem(key) || '{}'); } catch { seen = {}; }
    const here = roots.map((r, i) => [location.hash + '#' + (r.dataset.rpPage || i), sigOf(r)]).filter(([, s]) => s.split(' / ').length >= 2);
    for (const [page, sig] of here) {
      const twin = [...here, ...Object.entries(seen)].find(([p, s]) => p !== page && s === sig);
      if (twin) return 'page ' + page + ' has the same visuals and measures as page ' + twin[0] + ' apart from the period: one page with a period switch on its bar';
    }
    for (const [page, sig] of here) seen[page] = sig;
    try { sessionStorage.setItem(key, JSON.stringify(seen)); } catch { /* storage off: only pages shown together are compared */ }
    return true;`),
  // (v108) one content, one home (app-base F6): a table - its title, column heads and first three rows - shown on two pages or
  // parts of one board. Each table of a page root is kept per board for the run (sessionStorage, the board is the first two steps
  // of the path), and roots shown together are compared too; a table marked data-rp-repeat (or inside such a box) is let be.
  rule('rp-one-home', 'one content, one home: two pages or parts of one board never show the same table (same title, column heads and first rows); a table repeated on purpose is marked data-rp-repeat (v108)', `
    const roots = [...document.querySelectorAll('[data-rp-page]')].filter(r => r.getClientRects().length && !r.querySelector('[data-rp-page]'));
    if (!roots.length) return true;
    const sigOf = v => { const heads = [...v.querySelectorAll('thead th')].map(txt).join('|'), rows = [...v.querySelectorAll('tbody tr')];
      if (!heads || rows.length < 3) return '';
      return txt(v.querySelector('[data-rp-title]') || document.createElement('i')) + ' :: ' + heads + ' :: ' + rows.slice(0, 3).map(r => txt(r).replace(/\\s+/g, ' ')).join(' / '); };
    const key = 'rp-one-home:' + location.pathname.split('/').filter(Boolean).slice(0, 2).join('/');
    let seen = {}; try { seen = JSON.parse(sessionStorage.getItem(key) || '{}'); } catch { seen = {}; }
    const here = [];
    roots.forEach((r, i) => { for (const v of r.querySelectorAll('[data-rp-visual="table"]')) {
      if (v.closest('[data-rp-page]') !== r || !v.getClientRects().length || v.closest('[data-rp-repeat]')) continue;
      const s = sigOf(v); if (s) here.push([location.pathname + location.hash + '#' + (r.dataset.rpPage || i), s, name(v)]); } });
    for (const [page, sig, n] of here) {
      const twin = here.find(([p, s]) => p !== page && s === sig) || Object.entries(seen).map(([p, list]) => [p, list]).find(([p, list]) => p !== page && list.includes(sig));
      if (twin) return 'the table ' + n + ' of ' + page + ' is shown again on ' + twin[0] + ': keep it on the page that owns its topic, or mark it data-rp-repeat';
    }
    for (const [page, sig] of here) seen[page] = [...new Set([...(seen[page] || []), sig])];
    try { sessionStorage.setItem(key, JSON.stringify(seen)); } catch { /* storage off: only roots shown together are compared */ }
    return true;`),
  rule('rp-title', 'every visual has a title, aligned left, all titles of a page the same size', `
    const sizes = new Set();
    for (const v of vis().filter(v => v.dataset.rpVisual !== 'cards')) {
      const t = v.querySelector('[data-rp-title]');
      if (!t || !txt(t)) return 'a visual without a title';
      if (/(center|right|end)/.test(getComputedStyle(t).textAlign)) return 'a title not aligned left: ' + txt(t).slice(0, 30);
      sizes.add(getComputedStyle(t).fontSize);
    }
    return sizes.size > 1 ? 'visual titles of one page differ in size: ' + [...sizes].join(' / ') : true;`),
  rule('rp-title-legend', 'the title and the legend share the head by length: both on one line when they fit, the title whole; the legend on a line of its own only when they do not, the title then on two lines at most; the legend never cut (v29 gate of v28 §7)', `
    for (const v of vis().filter(v => v.dataset.rpVisual === 'chart')) {
      const t = v.querySelector('[data-rp-title]'), g = v.querySelector('[data-rp-legend]');
      if (!t || !g || !drawn(t) || !drawn(g) || box(v).width < 1) continue;
      const tb = box(t), gb = box(g), vb = box(v), lh = parseFloat(getComputedStyle(t).lineHeight) || parseFloat(getComputedStyle(t).fontSize) * 1.2;
      if (gb.top - tb.bottom > lh * 2) continue;                       // a legend under the plot is no part of the head
      const chips = [...g.children].filter(drawn);
      if (g.scrollWidth > g.clientWidth + 1 || chips.some(c => box(c).right > vb.right + 1 || box(c).left < vb.left - 1)) return 'the legend is cut: ' + name(v);
      if (Math.min(tb.bottom, gb.bottom) - Math.max(tb.top, gb.top) > 2) {
        if (t.scrollWidth > t.clientWidth + 1) return 'the title is cut beside its legend: ' + name(v);
        continue;
      }
      const r = document.createRange(); r.selectNodeContents(t);
      const tw = [...r.getClientRects()].reduce((s, x) => s + x.width, 0), gap = parseFloat(getComputedStyle(g).columnGap) || 0;
      const gw = chips.reduce((s, c) => s + box(c).width, 0) + gap * Math.max(0, chips.length - 1);
      // the room is the head's line: from the title's start to the end of the box holding title and legend (its padding off),
      //   short of the enlarge button where it stands on that line - not the panel's width (Dashboard 20/11: a card-header of
      //   16 px a side and a button column of 60 px made 0 px of gap read as room to spare). The button's column counts on
      //   whatever line the button stands at the moment: a legend gone under the title takes the button with it (rp-key-below),
      //   and brought back up it would take that column again (Dashboard 20/11, v31)
      let head = t.parentElement; while (head && head !== v && !head.contains(g)) head = head.parentElement;
      const hb = box(head || v), hs = getComputedStyle(head || v);
      let end = hb.right - parseFloat(hs.paddingRight) - parseFloat(hs.borderRightWidth || 0);
      const fb = v.querySelector('.rp-focus-btn');
      // (v32) and the legend keeps the same 8 px from the button as from the title: brought up flush against the button it
      //   would touch it (Dashboard ops01 daily 20/11: 660 needed of 667 to the button's edge, 659 with the gap)
      if (fb && drawn(fb)) { const b = box(fb); if (b.left - 8 < end && b.left > tb.left) end = b.left - 8; }
      const room = end - tb.left;
      if (tw + gw + 8 <= room) return 'the legend stands under the title though both fit on one line (' + Math.round(tw) + ' + ' + Math.round(gw) + ' of ' + Math.round(room) + ' px): ' + name(v);
      if (Math.round(tb.height / lh) > 2) return 'a title on ' + Math.round(tb.height / lh) + ' lines over its legend (two at most): ' + name(v);
    }
    return true;`),
  // (v53, every repo of the family: a title and its legend overlapped by a pixel once a web font arrived after the first measure,
  // and rp-title-legend judged only a CUT title) the title and its legend never touch: on one line the first chip stands 8 px or
  // more after the title's last letter - measured on the letters (a Range), not on the title's box; a legend sent to a line of
  // its own starts under the title's first letter. Lifted from Dashboard's title-legend-apart.
  rule('rp-title-legend-apart', 'the title of a chart and its legend never touch: on one line the first chip stands 8 px or more after the last letter of the title; a legend on a line of its own starts under the first letter of the title (both left)', `
    for (const v of vis().filter(v => v.dataset.rpVisual === 'chart')) {
      const t = v.querySelector('[data-rp-title]'), g = v.querySelector('[data-rp-legend]');
      if (!t || !g || !drawn(t) || !drawn(g)) continue;
      const chip = [...g.children].find(drawn);
      if (!chip) continue;
      const rg = document.createRange(); rg.selectNodeContents(t);
      const letters = [...rg.getClientRects()].filter(r => r.width > 0);
      if (!letters.length) continue;
      const c = box(chip), z = v.offsetWidth ? box(v).width / v.offsetWidth || 1 : 1;
      const line = letters.filter(r => Math.min(r.bottom, c.bottom) - Math.max(r.top, c.top) > 2);
      if (line.length) {
        const right = Math.max(...line.map(r => r.right)), left = Math.min(...line.map(r => r.left));
        if (c.left < right + 8 * z && c.right > left) return 'the legend touches its title (' + Math.round((c.left - right) / z) + ' px apart, 8 at least): ' + name(v);
        continue;
      }
      const last = letters[letters.length - 1];
      if (c.top >= last.bottom - 1 && c.top - last.bottom < 60 && Math.abs(c.left - letters[0].left) > 4 * z)
        return 'the legend under its title does not start under the title (' + Math.round((c.left - letters[0].left) / z) + ' px off): ' + name(v);
    }
    return true;`),
  rule('rp-abbr-caps', 'an abbreviation is in capitals or written out (NQ, EBITDA), never half way ("Nq", "Ebitda"): the codes of the glossary and of the trade, in every title, legend, header, axis name, card title and tip (v29 gate of v28 §9)', `
    if (!vis().length) return true;
    const codes = new Set(${JSON.stringify(ABBR)});
    // a glossary also explains plain words (phút, Voucher): only a term it writes in capitals is a code (Dashboard 19/11)
    // and a code is short: a longer word in capitals (TARGET) is a word written loud, not a code; a code of two letters from a
    //   glossary (LY, TY) is also a Vietnamese word (Ly nhựa, Công Ty) - only the trade's own two-letter codes count (Dashboard 20/11)
    for (const e of document.querySelectorAll('[data-rp-term]')) { const k = e.dataset.rpTerm.trim(); if (k.length > 2 && k.length <= 5 && /\\p{Lu}/u.test(k) && k === k.toUpperCase()) codes.add(k); }
    const said = [...document.querySelectorAll('[data-rp-title], [data-rp-legend] > *, [data-rp-visual] th, [data-rp-tick], .kpi-title, [data-rp-page-name]')].filter(drawn).map(txt)
      .concat([...document.querySelectorAll('[data-rp-visual] [data-tip]')].map(e => e.dataset.tip), tabs().map(txt));
    // a code written half way starts with its capital (Nq, Ebitda); a word all in small letters is a word of the language
    //   ("Mì ly" is a cup, not LY - Dashboard 20/11)
    for (const s of said) for (const w of String(s).split(/[^\\p{L}\\p{N}&]+/u))
      if (w.length > 1 && /^\\p{Lu}/u.test(w) && codes.has(w.toUpperCase()) && w !== w.toUpperCase()) return 'an abbreviation half in capitals: "' + w + '" in ' + String(s).slice(0, 40) + ' (write ' + w.toUpperCase() + ')';
    return true;`),

  // G. Glossary (§7)
  rule('rp-glossary', 'a report page has its own glossary that spells out every abbreviation shown on the page and names every panel title, card title and column header, one definition per line, each line starting with its term in a capital', `
    if (!vis().length) return true;
    const g = document.querySelector('[data-rp-glossary]');
    if (!g) return 'a report page without its glossary (data-rp-glossary)';
    const terms = [...g.querySelectorAll('[data-rp-term]')];
    if (!terms.length) return 'an empty glossary';
    const multi = terms.find(e => (txt(e).match(/(^|[\\s·;])[^\\s:=·;]{1,40}\\s*[:=]\\s/g) || []).length > 1);
    if (multi) return 'two definitions on one glossary line: ' + txt(multi).slice(0, 40);
    // (v98) the term of a line is the word the reader sees: it stands first on its own line and starts with a capital - a key
    // of the code ("source", "plan") shown as the title of a line is no word of the page
    const fold = s => String(s || '').normalize('NFC').toLowerCase().replace(/\\s+/g, ' ').trim();
    const odd = terms.find(e => !fold(e.textContent).startsWith(fold(e.dataset.rpTerm)));
    if (odd) return 'a glossary line that does not start with its own term (the term is the word on the page, never a key of the code): "' + odd.dataset.rpTerm + '" in ' + (odd.textContent || '').trim().slice(0, 40);
    const low = terms.find(e => /^\\p{Ll}/u.test((e.textContent || '').trim()));
    if (low) return 'a glossary line that starts with a small letter: ' + (low.textContent || '').trim().slice(0, 40);
    const known = new Set(terms.map(e => e.dataset.rpTerm)), common = new Set((g.dataset.rpCommon || '').split(',').map(s => s.trim()).filter(Boolean));
    // textContent, not innerText: a header shown in capitals by CSS is still the word written (TỔNG is not T + NG).
    const shown = [...document.querySelectorAll('[data-rp-title], [data-rp-visual] th, .kpi-title, [role=tab]')].map(e => (e.textContent || '').trim()).join(' ');
    for (const w of new Set(shown.match(/\\b[A-Z][A-Z0-9]+\\b/g) || [])) if (!known.has(w) && !common.has(w)) return 'an abbreviation the glossary does not spell out: ' + w;
    // (v98) every name the reader sees has its line: a panel title, a card title, a column header. A header that is a value of
    // the data (a month, a store) says so with data-rp-value; a name with a figure in it (a date, "Top 5") is no fixed word
    const told = fold(terms.map(e => e.textContent).join(' | '));
    const names = [...document.querySelectorAll('[data-rp-title], [data-rp-visual] thead th:not([data-rp-value]), .kpi-title')].filter(e => e.getClientRects().length).map(e => (e.textContent || '').trim());
    for (const n of new Set(names)) { if (!/\\p{L}{2}/u.test(n) || /\\d/.test(n) || common.has(n)) continue; if (!told.includes(fold(n))) return 'a name on the page the glossary does not explain: ' + n.slice(0, 40); }
    return true;`),

  // H. One view (§8, dashboards hardly use the grid / list switch, so it is gone)
  rule('rp-no-view-switch', 'a report page shows no list / grid switch: a report has one view, and a switch only takes room on the bar', `
    if (!document.querySelector('[data-rp-page]') || !vis().length) return true;
    const sw = [...document.querySelectorAll('#view-list, #view-grid, .view-switch > .btn')].filter(e => e.getClientRects().length && !e.disabled);
    return sw.length ? 'a report page with a list / grid switch: ' + sw.map(e => e.id || e.className).join(', ') : true;`),

  // I. Tooltips (§3, everything pointed at shows a small tip, as Power BI does)
  rule('rp-tooltip', 'every data mark a person can point at outside a table (a bar, a stacked part, a dot, a slice) names what it stands for with its value, through the frame\'s tooltip (data-tip), never the browser\'s plain title', `
    // (v8) the data marks, and a point that shows no words of its own; an axis tick or a key entry names itself on screen
    const marks = [...document.querySelectorAll('[data-rp-page] [data-rp-mark], [data-rp-page] [data-cf-value]')].filter(m => m.getClientRects().length && !m.closest('table')
      && (m.matches('[data-rp-mark]') || !(m.innerText || '').trim()));
    const bad = marks.find(m => !/\\d/.test(m.getAttribute('data-tip') || ''));
    return bad ? 'a data mark without its tooltip: ' + (bad.getAttribute('title') || bad.getAttribute('data-cf-value') || bad.className || bad.tagName).toString().slice(0, 50) : true;`),

  // J. The report cards of a catalog page (§9, user 06/11). (v37, the user 25/11 through Dashboard: use the room the screen
  // leaves and add columns, as long as the longest page name is never cut nor pressed against its neighbour - two columns left
  // a wide card half empty and stretched the list down) as many even columns as fit at the longest page name with room
  // (v39, Dashboard's live run 25/11: "5 columns where 6 fit" on a card whose own names were short) every card of a page shares
  // one column width, so their columns line up: the longest page name is the page's, not the card's
  rule('rp-card-pages-even', 'a report card on a catalog page lists its pages in as many even columns as its width holds at the page\'s longest page name with room (every card of the page shares that column width, so their columns line up): every column one width, no page name cut, and no room left for one more column while pages remain', `
    const lists = [...document.querySelectorAll('[data-rp-card] [data-rp-card-pages], .board-card .board-tabs')].filter(l => l.getClientRects().length && l.children.length >= 2);
    // each page at its own width (max-content), measured and put back in the same moment; a column needs the longest + 40 px
    const natural = item => { const w0 = item.style.width; item.style.width = 'max-content'; const w = item.getBoundingClientRect().width; item.style.width = w0; return w; };
    const widest = Math.max(0, ...lists.flatMap(l => [...l.children].filter(c => c.getClientRects().length).map(natural)));
    for (const list of lists) {
      const cols = getComputedStyle(list).gridTemplateColumns.split(' ').map(parseFloat).filter(w => w > 0);
      if (!cols.length) return 'the pages of a report card are not laid out in columns';
      if (Math.max(...cols) - Math.min(...cols) > 1) return 'the page columns of a report card differ in width: ' + cols.map(Math.round).join(' / ') + ' px';
      const items = [...list.children].filter(c => c.getClientRects().length);
      for (const item of items) {
        const name = [...item.querySelectorAll('span, a, button')].find(e => e.clientWidth > 0 && (e.textContent || '').trim()) || item;
        if (name.scrollWidth > name.clientWidth + 1) return 'a page name is cut in a report card: ' + (item.textContent || '').trim().slice(0, 40);
      }
      if (items.length > cols.length) {
        const cs = getComputedStyle(list), gap = parseFloat(cs.columnGap) || 0, n = cols.length;
        const room = list.clientWidth - (parseFloat(cs.paddingLeft) || 0) - (parseFloat(cs.paddingRight) || 0);
        if ((n + 1) * (widest + 40) + n * gap <= room) return 'a report card lists its pages in ' + n + ' column(s) where ' + (n + 1) + ' fit (' + Math.round(room) + ' px wide, the page\\'s longest page ' + Math.round(widest) + ' px)';
      }
    }
    return true;`),
  rule('rp-card-status', 'a built report card turns, by a button at its top right, to the state of its numbers: normal, a period with no numbers yet, a read that failed (with the last good read), not read yet; the time of the update, the period, how long it read, how often it refreshes', `
    for (const card of document.querySelectorAll('[data-rp-card][data-built], .board-card[data-built]')) {
      const button = card.querySelector('[data-rp-card-flip], [data-board-flip]'), back = card.querySelector('[data-rp-card-status], [data-board-status]');
      if (!button || !back) return 'a built report card with no state of its numbers behind it';
      const c = card.getBoundingClientRect(), b = button.getBoundingClientRect();
      if (b.top - c.top > 40 || c.right - b.right > 40) return 'the button that turns a report card is not at its top right';
    }
    return true;`),

  // K. The person's number format (v9, set once, it shows in every dashboard report, and only the table sets it)
  rule('rp-num-format', 'every number of a report table shows in the person\'s number format (Settings > Numbers, on <html data-num-format>): its cell says what it is (data-rp-num = money | count | pct) and its value (data-rp-raw), and shows exactly the format of that value - a negative in red carries text-danger; a number with no data-rp-num is outside the person\'s format', `
    let f = {money_unit: 'vnd', money_dp: 1, count_dp: 0, sep: 'dot', pct_dp: 1, neg: 'minus'};
    try { f = {...f, ...JSON.parse(document.documentElement.dataset.numFormat || '{}')}; } catch {}
    const words = document.documentElement.lang === 'en' ? {k: ' k', m: ' m', bn: ' bn'} : {k: ' k', m: ' tr', bn: ' tỷ'};
    // the same steps as the frame's fmtNum (shell 1.33.6, the user 18/11): an amount under the chosen unit steps down to the unit
    // it fills (a zero stays in it); the bracket form keeps its minus, (-132); a count whole by rule (people, data-rp-whole) has no
    // decimals whatever count_dp says (the user 13/11)
    const fmt = (raw, kind, whole = false, col = '') => {
      const negative = raw < 0, abs = Math.abs(raw); let fixed, suffix = '';
      // (frame 1.85.8) money in a unit shows exactly money_dp decimals; the full figure in dong is never rounded
      if (kind === 'pct') { fixed = (abs * 100).toFixed(f.pct_dp); suffix = '%'; }
      // (v89) no count is rounded to a whole number: count_dp is the least decimals, two at most kept
      else if (kind === 'count') { const [d, fr = ''] = abs.toFixed(whole ? 0 : 2).split('.'), kept = whole ? '' : fr.replace(/0+$/, '').padEnd(f.count_dp, '0'); fixed = d + (kept ? '.' + kept : ''); }
      else { const below = {bn: 'm', m: 'k', k: 'vnd'}, size = {bn: 1e9, m: 1e6, k: 1e3};
        // (v33, Dashboard 20/11, its Cons_Gate_102 §10: one unit for a whole money column) a cell naming its column's unit
        // (data-rp-unit = bn | m | k) stands in it under 'auto', never stepping down; a unit the person chose wins
        let unit = f.money_unit === 'auto' ? (size[col] ? col : abs >= 1e9 ? 'bn' : abs >= 1e6 ? 'm' : 'vnd') : f.money_unit;
        if (!(f.money_unit === 'auto' && size[col])) while (abs > 0 && unit !== 'vnd' && abs < size[unit]) unit = below[unit];
        fixed = unit === 'vnd' ? Math.round(abs).toFixed(0) : (abs / size[unit]).toFixed(f.money_dp); if (unit !== 'vnd') suffix = words[unit]; }
      const [int, frac] = fixed.split('.');
      const sep = f.sep === 'dot' && document.documentElement.lang === 'en' ? 'comma' : f.sep; const group = sep === 'comma' ? ',' : sep === 'space' ? ' ' : '.', point = sep === 'comma' ? '.' : ',';
      const body = int.replace(/\\B(?=(\\d{3})+(?!\\d))/g, group) + (frac ? point + frac : '') + suffix;
      const neg = negative && Number(fixed) !== 0;
      return {text: neg ? (f.neg === 'paren' ? '(-' + body + ')' : '-' + body) : body, neg};
    };
    const looks = /^\\(?-?\\d[\\d.,\\s]*(%|K|M|B| N| tr| tỷ)?\\)?$/;
    // (v69) a cell of short lines ([data-rp-lines]) is judged line by line: each child is a cell of its own (its data-rp-num, its
    // data-rp-raw, its text), never the lines run together ('2.222.1702.222.170')
    const units = [...document.querySelectorAll('[data-rp-page] [data-rp-visual="table"] td')].flatMap(td => td.querySelector('[data-rp-lines]') ? [...td.querySelectorAll('[data-rp-lines] > *')] : [td]);
    for (const cell of units) {
      if (!cell.getClientRects().length || cell.closest('[data-rp-id]')) continue;   // (v15) a code (employee 03163) is no number
      const shown = (cell.textContent || '').replace(/\\s+/g, ' ').trim();
      if (!cell.dataset.rpNum) { if (looks.test(shown)) return 'a number outside the format of the person (no data-rp-num): ' + shown; continue; }
      const raw = Number(cell.dataset.rpRaw);
      if (!Number.isFinite(raw)) return 'a number cell without its value (data-rp-raw): ' + shown;
      const want = fmt(raw, cell.dataset.rpNum, 'rpWhole' in cell.dataset, cell.dataset.rpUnit || '');
      if (shown !== want.text) return 'a number not in the format of the person: ' + shown + ' (want ' + want.text + ')';
      if (want.neg && f.neg === 'red' && !cell.closest('.text-danger') && !cell.querySelector('.text-danger')) return 'a negative not in red: ' + shown;
    }
    return true;`),
  // F. v15: lessons of a rebuilt board that passed every rule above and still looked wrong
  rule('rp-cards-aligned', 'a card row standing over a row of as many panels has its edges in line with them (2 px), whatever width a panel needs (v15)', `
    if (innerWidth < 1100) return true;
    for (const cards of document.querySelectorAll('[data-rp-visual=cards]')) {
      const items = [...cards.querySelectorAll('.kpi-card')].filter(c => c.getClientRects().length);
      if (items.length < 2 || new Set(items.map(c => Math.round(box(c).top))).size > 1) continue;
      const b = box(cards);
      const below = vis().filter(v => !v.parentElement.closest('[data-rp-visual]') && v.dataset.rpVisual !== 'cards' && box(v).top >= b.bottom - 1);
      if (!below.length) continue;
      const top = Math.min(...below.map(v => box(v).top));
      if (top - b.bottom > 48) continue;
      const row = below.filter(v => Math.abs(box(v).top - top) < 4).sort((x, y) => box(x).left - box(y).left);
      if (row.length !== items.length) continue;
      items.sort((x, y) => box(x).left - box(y).left);
      for (let i = 0; i < row.length; i++) {
        const c = box(items[i]), v = box(row[i]);
        if (Math.abs(c.left - v.left) > 2 || Math.abs(c.right - v.right) > 2) return 'card ' + (i + 1) + ' is not in line with the panel under it (' + Math.round(c.left) + '-' + Math.round(c.right) + ' over ' + Math.round(v.left) + '-' + Math.round(v.right) + '): ' + name(row[i]);
      }
    }
    return true;`),
  // (v85) the first rule of a report page: what is compared is seen together. Measured page by page (a view that lists every page
  // one after the other is the person's choice, each page of it still fits)
  rule('rp-one-screen', 'a report page fits one screen of a landscape desktop and does not scroll: less on it, visuals side by side, panels sized to share the height, a long table in its own frame, and only then another page of the board (v86)', `
    if (innerWidth < 1200 || innerHeight < 700 || innerWidth < innerHeight) return true;
    // a checker turns the frame's scale off and measures design px: the person's window then shows more of them (the 1920 x 1080
    // canvas zoomed to the window, 0.7 at least - screens.mjs zoomOf), so the height gained by the zoom is given back
    let off = false; try { off = localStorage.getItem('sasinShell.scale') === 'off'; } catch (e) {}
    const more = off ? innerHeight / Math.min(1, Math.max(0.7, Math.min(innerWidth / 1920, innerHeight / 1080))) - innerHeight : 0;
    const pages = [...document.querySelectorAll('[data-rp-page]')].filter(p => p.getClientRects().length && !p.querySelector('[data-rp-page]'));
    for (const p of pages) {
      if ((p.closest('[data-rp-scroll]')?.dataset.rpScroll || '').trim()) continue;
      const what = p.dataset.rpPage || txt(p.querySelector('[data-rp-title]') || p).slice(0, 40);
      const hold = [...p.querySelectorAll('*')].find(e => e.scrollHeight > e.clientHeight + 8 && /(auto|scroll)/.test(getComputedStyle(e).overflowY) && e.querySelectorAll('[data-rp-visual]').length > 1);
      if (hold) return 'a scroll box holding ' + hold.querySelectorAll('[data-rp-visual]').length + ' visuals of a page: ' + what + ' - the page scrolls all the same';
      let f = p; while (f && f !== document.body && !/(auto|scroll)/.test(getComputedStyle(f).overflowY)) f = f.parentElement;
      const own = f && f !== document.body && f !== document.documentElement, root = document.scrollingElement;
      view = own ? box(f).height : innerHeight, k = own ? view / (f.offsetHeight || view) : 1;
      const tall = Math.max(box(p).height, pages.length === 1 ? view + (own ? f.scrollHeight - f.clientHeight : root.scrollHeight - innerHeight) * k : 0), seen = view + more;
      if (tall > seen + 8) return 'a page of ' + (tall / seen).toFixed(1) + ' screens (' + Math.round(tall) + ' px, the screen shows ' + Math.round(seen) + '): ' + what + ' - drop what is not essential, put visuals side by side, size the panels to share the height; none of it fits: show the person the page, never add tabs to it';
    }
    return true;`),
  // (v97, Dashboard 25/12, a panel is worked out once, when it is drawn or fixed, for every screen size) a panel line of
  // a page whose heights are fixed in code stands at the height it was given for the screen (data-rp-fixed): nothing measured or
  // dealt again while the page runs. The click that must not move it is HEIGHTS_PROBE.
  rule('rp-heights-fixed', 'a panel line of a page whose heights are fixed in code stands at the height it was given for the screen (data-rp-fixed, px) within 2 px - nothing is measured or dealt again while the page runs (v97)', `
    for (const l of document.querySelectorAll('[data-rp-fixed]')) {
      if (!l.getClientRects().length) continue;
      const want = Number(l.dataset.rpFixed), got = l.offsetHeight;
      if (Number.isFinite(want) && Math.abs(got - want) > 2) { const t = l.querySelector('[data-rp-title]'); return 'a line fixed at ' + want + ' px stands at ' + got + ' px' + (t ? ': ' + txt(t).slice(0, 40) : ''); }
    }
    return true;`),
  // (v95, Dashboard 24/12: a page with an empty part is not accepted - two Top 10 lists ended at 304 px of a 908 px screen) the lowest visual of
  // a page reaches the foot of the page area: a page shorter than its screen at the screen's foot, a taller one at its own foot.
  // A visual enlarged over the page (fixed) is not counted; a page the person lets scroll is not judged.
  // (v96, CRM 24/12: two donuts over a paged list that filled the screen read as 331 px of empty page) content standing under the
  // page in the same scroll frame is no empty screen: two gaps are read, the lowest visual to that content and its end to the foot.
  rule('rp-page-fill', 'a report page leaves no empty screen: its lowest visual reaches the foot of the page area within 40 px, or the content under the page does (v96) - the panels grow to fill it, or another panel of the page is added (v95)', `
    if (innerWidth < 1200 || innerHeight < 700 || innerWidth < innerHeight) return true;
    const pages = [...document.querySelectorAll('[data-rp-page]')].filter(p => p.getClientRects().length && !p.querySelector('[data-rp-page]'));
    for (const p of pages) {
      if (p.closest('[data-rp-scroll]')) continue;
      const shown = [...p.querySelectorAll('[data-rp-visual]')].filter(v => v.getClientRects().length && !v.parentElement.closest('[data-rp-visual]') && getComputedStyle(v).position !== 'fixed');
      if (!shown.length) continue;
      let f = p.parentElement; while (f && f !== document.body && f !== document.documentElement && !/(auto|scroll)/.test(getComputedStyle(f).overflowY)) f = f.parentElement;
      const own = f && f !== document.body && f !== document.documentElement;
      const foot = own ? box(f).bottom : innerHeight, end = box(p).bottom, low = Math.max(...shown.map(v => box(v).bottom));
      const under = [];
      for (let e = p; e && e !== f && e !== document.body; e = e.parentElement) for (let s = e.nextElementSibling; s; s = s.nextElementSibling) {
        if (!s.getClientRects().length || /^(fixed|absolute)$/.test(getComputedStyle(s).position)) continue;
        const r = box(s); if (r.height > 8 && r.width > 8 && r.top >= end - 8 && (txt(s) || s.matches('svg, canvas, img') || s.querySelector('svg, canvas, img'))) under.push(r);
      }
      const next = under.length ? Math.min(...under.map(r => r.top)) : 0, last = under.length ? Math.max(...under.map(r => r.bottom)) : 0;
      if (under.length && next - low <= 40 && foot - last > 40) return 'an empty band of ' + Math.round(foot - last) + ' px under the content below a page: ' + (p.dataset.rpPage || txt(p.querySelector('[data-rp-title]') || p).slice(0, 40)) + ' - grow that content to the foot of the page area';
      const gap = (under.length ? next : end > foot + 8 ? end : foot) - low;
      if (gap > 40) return 'an empty band of ' + Math.round(gap) + ' px under the last visual of a page: ' + (p.dataset.rpPage || txt(p.querySelector('[data-rp-title]') || p).slice(0, 40)) + ' - grow the panels to the foot of the page, or add a panel of the page';
    }
    return true;`),
  // (v93) the tabs of a board are the person's: a page past its screen has its panels sized again, it never gets a second line of
  // tabs under the board's own. Red: a page dealt into screens (data-rp-screen); a numbered strip of buttons; a tab strip in the
  // page, outside every visual, while visuals of that page are hidden. A switch of a measure or a view (unnumbered) passes.
  rule('rp-one-tab-bar', 'a page has no tabs of its own under the tabs of its board: how a board is split is settled by the person, one screen is reached inside the page (v93)', `
    for (const p of document.querySelectorAll('[data-rp-page]')) {
      if (!p.getClientRects().length) continue;
      const what = p.dataset.rpPage || 'a report page';
      if (p.matches('[data-rp-screen]') || p.querySelector('[data-rp-screen]') || p.closest('[data-rp-screen]')) return 'a page dealt into screens of its own (data-rp-screen): ' + what;
      for (const g of p.querySelectorAll('[role=tablist], [role=group], nav, .nav, .btn-group')) {
        if (!g.getClientRects().length || g.closest('[data-rp-visual], [role=dialog], .modal, #page-tabs, .page-tabs-list, .board-tabs')) continue;
        const b = [...g.querySelectorAll('button, a, [role=tab]')].filter(e => e.getClientRects().length);
        if (b.length < 2) continue;
        const on = b.filter(e => e.matches('.active, [aria-pressed=true], [aria-selected=true], [aria-current=page]')).length;
        if (on !== 1) continue;
        const numbered = b.every((e, i) => new RegExp('^' + (i + 1) + '\\\\s*([.)/:]|$)').test(txt(e)));
        const strip = g.matches('[role=tablist], .nav-tabs, .nav-pills') && [...p.querySelectorAll('[data-rp-visual]')].some(v => !v.getClientRects().length);
        if (numbered || strip) return 'a second line of tabs under the tabs of the board: ' + b.map(txt).join(' | ').slice(0, 80) + ' - in ' + what;
      }
    }
    return true;`),
  rule('rp-no-page-scale', 'a report page is never scaled down to fit the screen: it keeps its size (v15), and what does not fit goes to another page (v85)', `
    const page = document.querySelector('[data-rp-page]');
    if (!page) return true;
    for (const v of vis()) {
      for (let e = v; e && e !== document.body; e = e.parentElement) {
        if (e.classList.contains('rp-focus')) break;
        const m = getComputedStyle(e).transform.match(/^matrix\\(([-\\d.e]+)/);
        if (m && Number(m[1]) < 0.99) return 'a report page scaled to ' + Number(m[1]).toFixed(2) + ': ' + name(v);
        if (e === page) break;
      }
    }
    return true;`),
  rule('rp-blank-cols', 'a matrix shows no column whose figures are all blank, as Power BI shows no member without data (v15)', `
    const blank = c => !c || /^[\\s—–\\-]*$/.test(c.textContent || '');
    for (const v of vis().filter(v => v.dataset.rpVisual === 'table')) {
      const t = v.querySelector('table'); if (!t || !t.tBodies[0]) continue;
      const rows = [...t.tBodies[0].rows].filter(r => r.getClientRects().length && !r.hasAttribute('data-rp-total'));
      if (rows.length < 2) continue;
      const heads = [...(t.tHead?.rows[0]?.cells || [])];
      for (let i = 1; i < heads.length; i++) if (rows.every(r => blank(r.cells[i]))) return 'a column with no figure: ' + (heads[i].textContent || '').trim() + ' in ' + name(v);
    }
    return true;`),
  rule('rp-header-words', 'a column header is the reader\'s word, never a field\'s name (StoreName2, ShortName, Vị Trí1): the page\'s name of the field (v15)', `
    for (const th of document.querySelectorAll('[data-rp-page] [data-rp-visual] th')) {
      if (!th.getClientRects().length) continue;
      const h = (th.textContent || '').trim();
      if (/^[a-z]*[A-Z][a-z]+[A-Z][a-z]+\\d*$/.test(h) || /\\p{Ll}{2,}\\d$/u.test(h)) return 'a header that is a field name: ' + h;
    }
    return true;`),
  rule('rp-sentences', 'a sentence is never a table cell: a text measure with no field is written as wrapped text in its panel (v15); a cell of short lines ([data-rp-lines], one name a line) is judged line by line (v68)', `
    for (const td of document.querySelectorAll('[data-rp-page] [data-rp-visual=table] td')) {
      if (!td.getClientRects().length) continue;
      const lines = td.querySelector('[data-rp-lines]') ? [...td.querySelectorAll('[data-rp-lines] > *')].map(l => (l.textContent || '').trim()) : [(td.textContent || '').trim()];
      const long = lines.find(l => l.length > 80);
      if (long) return 'a sentence in a table cell: ' + long.slice(0, 40);
    }
    return true;`),
  // G. v16 (user 11/11): a combo's columns stood 250 px above the foot of a panel stretched by a table beside it; a sort click
  // did not sort ("2,8 tỷ" is no number to the frame) and pushed the panel wider on every click.
  rule('rp-plot-fills', 'a chart fills its panel to the bottom: a panel stretched by a taller neighbour grows its plot, it leaves no empty band under the axis (v16)', `
    for (const v of vis().filter(v => v.dataset.rpVisual === 'chart' && !v.closest('.rp-focus'))) {
      // a plot that grows upward: columns on one baseline, or a line; a ranking of horizontal bars is not one
      const marks = [...v.querySelectorAll('[data-rp-mark]')].filter(m => m.getClientRects().length && box(m).height > 0).map(m => box(m).bottom);
      if (!v.querySelector('svg polyline') && !(marks.length > 1 && Math.max(...marks) - Math.min(...marks) <= 2)) continue;
      let low = 0;
      for (const e of v.querySelectorAll('*')) {
        const tag = e.tagName.toLowerCase();
        // the leaves and the marks (a column holding its value label is no leaf)
        if ((e.children.length && tag !== 'svg' && !e.hasAttribute('data-rp-mark')) || (tag !== 'svg' && e.closest('svg')) || !e.getClientRects().length) continue;
        const r = box(e); if (r.height > 0 && r.bottom > low) low = r.bottom;
      }
      if (low && box(v).bottom - low > 48) return 'an empty band of ' + Math.round(box(v).bottom - low) + ' px under the plot of ' + name(v);
    }
    return true;`),
  rule('rp-sort-value', 'a figure cell sorts by its value: one written with a unit (2,8 tỷ · 15 tr · 3k) carries data-sort-value; a total row stands outside the sorted body (tfoot) (v16)', `
    for (const v of vis().filter(v => v.dataset.rpVisual === 'table')) {
      for (const t of v.querySelectorAll('table')) {
        const body = t.tBodies[0]; if (!body) continue;
        if (body.querySelector('[data-rp-total]')) return 'a total row inside the sorted body (it moves on a sort): ' + name(v);
        for (const td of body.querySelectorAll('td[data-rp-num]')) {
          const s = (td.textContent || '').replace(/[\\s%₫$€đ]/gi, '').replace(/^\\((.*)\\)$/, '-$1');
          if (s && !/^[-+]?[\\d.,]+$/.test(s) && !td.hasAttribute('data-sort-value')) return 'a figure the frame cannot sort (no data-sort-value): ' + td.textContent.trim() + ' in ' + name(v);
        }
      }
    }
    return true;`),
];

/** v16 probe (async; the repo's browser check runs it on each report page): a click on the header of a figure column sorts it
 *  (its values in order) and moves no panel's width; three clicks bring the page back (asc · desc · none). */
export const SORT_PROBE = `(async () => {
  const sleep = ms => new Promise(r => setTimeout(r, ms));
  const panels = () => [...document.querySelectorAll('[data-rp-page] [data-rp-visual]')].filter(e => e.getClientRects().length && e.dataset.rpVisual !== 'cards');
  const widths = () => panels().map(p => Math.round(p.getBoundingClientRect().width));
  const val = td => { const s = td.dataset.sortValue ?? td.dataset.rpRaw; return s == null || s === '' ? null : Number(s); };
  for (const v of panels().filter(p => p.dataset.rpVisual === 'table')) {
    const t = v.querySelector('table'); if (!t || !t.tBodies[0] || t.tBodies[0].rows.length < 3) continue;
    const heads = [...(t.tHead?.rows[0]?.cells || [])];
    const col = heads.findIndex((th, i) => th.dataset.sortable && [...t.tBodies[0].rows].some(r => r.cells[i]?.hasAttribute('data-rp-num')));
    if (col < 0) continue;
    const before = widths(), name = (v.querySelector('[data-rp-title]')?.textContent || '').trim().slice(0, 30);
    const click = () => heads[col].dispatchEvent(new MouseEvent('click', {bubbles: true}));
    click(); await sleep(700);
    const xs = [...t.tBodies[0].rows].map(r => r.cells[col] && val(r.cells[col])).filter(x => x != null);
    const up = xs.every((x, i) => !i || x >= xs[i - 1]), down = xs.every((x, i) => !i || x <= xs[i - 1]);
    click(); await sleep(400); click(); await sleep(700);
    const after = widths(), grew = after.findIndex((w, i) => w - before[i] > 2);
    if (xs.length > 2 && !up && !down) return 'a click on ' + (heads[col].textContent || '').trim() + ' did not sort ' + name;
    if (grew >= 0) return 'a sort click widened a panel by ' + (after[grew] - before[grew]) + ' px (' + name + ')';
  }
  return true;
})()`;

// (v38, the user 25/11 through Dashboard, after a first try that covered the whole window: the enlarged visual stays inside the
// page frame - it takes the place of the board's other visuals, never the menu or the top bar - and stands above the AI chat,
// solid) where an enlarged visual stands: the board's width, from under the page bar to the foot of the window, nothing over it
const FOCUS_COVER = `
    const r = box(v), board = document.querySelector('[data-rp-page]');
    const bar = [...document.querySelectorAll('#page-bar, .page-toolbar')].find(e => e.getClientRects().length);
    const top0 = Math.max(bar ? box(bar).bottom : 0, 0), b = board ? box(board) : {left: 0, right: innerWidth};
    const over = e => e && e.getClientRects().length && r.left < box(e).right - 1 && r.right > box(e).left + 1 && r.top < box(e).bottom - 1 && r.bottom > box(e).top + 1;
    if (over(document.querySelector('#layout-menu'))) return 'an enlarged visual covers the menu: ' + name(v);
    if (over(document.querySelector('#layout-navbar'))) return 'an enlarged visual covers the top bar: ' + name(v);
    if (Math.abs(r.left - Math.max(b.left, 0)) > 2 || Math.abs(r.right - Math.min(b.right, innerWidth)) > 2)
      return 'an enlarged visual does not take the board width (' + Math.round(r.left) + '-' + Math.round(r.right) + ' px, the board ' + Math.round(b.left) + '-' + Math.round(b.right) + '): ' + name(v);
    if (r.top < top0 - 1 || r.bottom > innerHeight + 1 || r.height < (innerHeight - top0) * 0.8)
      return 'an enlarged visual does not take the board from under the page bar to the foot of the window (' + Math.round(r.top) + '-' + Math.round(r.bottom) + ' px of ' + Math.round(top0) + '-' + innerHeight + '): ' + name(v);
    for (const [x, y] of [[.5, .5], [.1, .15], [.9, .15], [.1, .9], [.9, .9]]) {
      const el = document.elementFromPoint(r.left + r.width * x, r.top + r.height * y);
      if (el && !v.contains(el)) return 'something stands over an enlarged visual (' + (el.id ? '#' + el.id : String(el.className || el.tagName).split(' ')[0]) + '): ' + name(v);
    }
    let alpha = 0;
    for (let e = v; e && e !== document.documentElement && !alpha; e = e.parentElement) {
      const m = /rgba?\\(([^)]+)\\)/.exec(getComputedStyle(e).backgroundColor), p = m ? m[1].split(',').map(Number) : [];
      if (p.length) alpha = p.length > 3 ? p[3] : 1;
    }
    if (alpha < 1) return 'an enlarged visual lets the page show through (its fill alpha ' + alpha + '): ' + name(v);
    return true;`;

/** v29 probe (async; the repo's browser check runs it on each report page): every enlarge button pressed in turn - the visual
 *  in focus is never blank (rp-focus-whole) and (v38) stands inside the page frame over the board, solid, under nothing
 *  (rp-focus-cover) - then Escape, and the page comes back as it was. Last, one visual is
 *  enlarged on a scrolled page and the page is scrolled back to its top: the bars above change height, the visual follows. */
/** v97 probe (async; the repo's browser check runs it on each report page whose heights are fixed in code, at a desktop width): a
 *  cross-filter click on the first mark of a chart, then Escape, changes the height of no line marked data-rp-fixed [rp-heights-fixed]. */
export const HEIGHTS_PROBE = `(async () => {
  const sleep = ms => new Promise(r => setTimeout(r, ms));
  const lines = () => [...document.querySelectorAll('[data-rp-fixed]')].filter(e => e.getClientRects().length);
  if (!lines().length) return true;
  const heights = () => lines().map(e => Math.round(e.getBoundingClientRect().height));
  const mark = [...document.querySelectorAll('[data-rp-visual="chart"] [data-rp-mark], [data-rp-visual="donut"] [data-rp-mark]')].find(m => m.getClientRects().length);
  if (!mark) return true;
  const before = heights();
  mark.dispatchEvent(new MouseEvent('click', {bubbles: true, cancelable: true, view: window}));
  await sleep(2000);
  const picked = heights();
  document.dispatchEvent(new KeyboardEvent('keydown', {key: 'Escape', bubbles: true}));
  await sleep(1500);
  const back = heights();
  const moved = (a, b) => a.length !== b.length || a.some((h, i) => Math.abs(h - b[i]) > 2);
  if (moved(before, picked)) return 'a cross-filter click moved the heights of the fixed lines: ' + before.join('/') + ' px -> ' + picked.join('/') + ' px';
  if (moved(before, back)) return 'Escape after a cross-filter click left the fixed lines at ' + back.join('/') + ' px, they stood at ' + before.join('/') + ' px';
  return true;
})()`;
export const FOCUS_PROBE = `(async () => {${H}
  const sleep = ms => new Promise(r => setTimeout(r, ms));
  const whole = () => {${FOCUS_WHOLE}};
  const figures = () => {${FOCUS_FIGURES}};
  const cover = v => {${FOCUS_COVER}};
  const buttons = () => [...document.querySelectorAll('[data-rp-page] [data-rp-visual] .rp-focus-btn')].filter(b => b.getClientRects().length);
  const same = (a, c) => Math.abs(a.left - c.left) <= 2 && Math.abs(a.top - c.top) <= 2 && Math.abs(a.width - c.width) <= 2 && Math.abs(a.height - c.height) <= 2;
  for (let i = 0, n = buttons().length; i < n; i++) {
    const b = buttons()[i]; if (!b) break;
    const v = b.closest('[data-rp-visual]');
    const before = v ? box(v) : null;
    b.click(); await sleep(600);
    v?.setAttribute('data-rp-focused', '');            // a button that says nothing of its state still marks its visual
    const said = whole(), placed = v ? cover(v) : true;
    // (v79) the figures are judged once the bars stand and the crowding pass has run (a second after the draw)
    await sleep(1200); const shown = figures();
    v?.removeAttribute('data-rp-focused');
    // (v38) Escape gives the page back; a visual Escape leaves enlarged is closed by its button and named. (v54) Stuck = its button still pressed (or, a button that says nothing of its state, its box not back): a visual that came back closed but of another size is named apart and never pressed again - pressing it enlarged it once more and left the page so for the next check
    document.dispatchEvent(new KeyboardEvent('keydown', {key: 'Escape', bubbles: true}));
    await sleep(400);
    const on = document.querySelector('.rp-focus-btn[aria-pressed=true]'), after = v ? box(v) : null, moved = Boolean(v && before && !same(after, before)), stuck = Boolean(on) || (moved && !b.hasAttribute('aria-pressed'));
    if (stuck) { (on || b).click(); await sleep(400); }
    if (said !== true) return said;
    if (placed !== true) return placed;
    if (shown !== true) return shown;
    if (stuck) return 'Escape left an enlarged visual enlarged: ' + name(v); if (moved) return 'a visual closed from focus does not come back as it was (' + [before, after].map(r => Math.round(r.width) + 'x' + Math.round(r.height) + ' at ' + Math.round(r.left) + ',' + Math.round(r.top)).join(' -> ') + '): ' + name(v);
  }
  const low = buttons().at(-1), lv = low?.closest('[data-rp-visual]');
  if (!lv) return true;
  let sc = lv.parentElement;
  while (sc && !(/(auto|scroll)/.test(getComputedStyle(sc).overflowY) && sc.scrollHeight > sc.clientHeight + 40)) sc = sc.parentElement;
  sc = sc || document.scrollingElement;
  const start = sc.scrollTop;
  sc.scrollTop = sc.scrollHeight; await sleep(500);
  if (sc.scrollTop < 40) { sc.scrollTop = start; return true; }
  low.click(); await sleep(700);
  lv.setAttribute('data-rp-focused', '');
  let far = cover(lv), when = 'enlarged on a scrolled page: ';
  if (far === true) { sc.scrollTop = 0; await sleep(700); far = cover(lv); when = 'enlarged on a scrolled page, then the page back at its top: '; }
  lv.removeAttribute('data-rp-focused');
  document.dispatchEvent(new KeyboardEvent('keydown', {key: 'Escape', bubbles: true}));
  await sleep(400);
  const left = document.querySelector('.rp-focus-btn[aria-pressed=true]');
  if (left) { left.click(); await sleep(400); }
  sc.scrollTop = start;
  return far === true ? true : when + far;
})()`;

const SHELL = (body, attrs = '') =>`<!doctype html><html><head><meta charset="utf-8"><style>
  .kpi-card[data-tone]{background:rgba(61,126,191,.14)}
  body{font:14px sans-serif;margin:0;width:1200px}.row{display:flex;gap:10px;margin:10px}.card{background:#fff;border-radius:8px;padding:8px;box-sizing:border-box}
  .text-success{color:rgb(0,122,54)}.text-danger{color:rgb(197,30,36)}.kpi-title{font-size:14px;white-space:nowrap;overflow:hidden}.kpi-main{font-size:22px}
  .bars{display:flex;align-items:flex-end;height:120px;gap:4px}.bars i{display:block;flex:1}h6{font-size:14px;margin:0 0 4px;text-align:left}
  table{border-collapse:collapse;width:100%}th{font-weight:700;background:#44546a;color:#fff}td{border-bottom:1px solid #e3e3e3}
  tbody tr:nth-child(even){background:#f4f6f8}.wrap{overflow:auto}
</style></head><body><div data-rp-page data-rp-dept="IC"${attrs}>${body}</div></body></html>`;
const card = (title, main, pct, kind, cls) => `<div class="card kpi-card" style="flex:1"><p class="kpi-title">${title}</p><div class="kpi-main">${main}</div>` +
  `<small class="kpi-percentage ${cls}"${kind ? ` data-rp-pct="${kind}"` : ''}>${pct}</small></div>`;
// a card of the Sneat kit: its lines in a .card-body that stretches with the card
const cardB = (...a) => card(...a).replace('<p class="kpi-title">', '<div class="card-body" style="height:100%;box-sizing:border-box"><p class="kpi-title">').replace(/<\/div>$/, '</div></div>');
const bars = (n, colour, extra = '') => Array.from({length: n}, (_, i) => `<i data-rp-mark data-rp-item data-tip="${i}h: ${20 + i * 8}" style="height:${20 + i * 8}px;background:${colour}"></i>`).join('') + extra;
const chart = (title, colour, n, fields) => `<div class="card" data-rp-visual="chart" data-rp-axis="column" data-rp-fields="${fields}" style="flex:1">` +
  `<h6 data-rp-title>${title}</h6><div class="bars" data-rp-body>${bars(n, colour)}</div></div>`;
const rowsOf = n => Array.from({length: n}, (_, i) => `<tr><td>N${i}</td><td data-rp-num="count" data-rp-raw="${i}">${i}</td></tr>`).join('');

export const SELF_TEST = {
  // (v22) the numbers follow the table text size; (v43) the chart labels keep their chart's size
  // (v52) the good page carries the frame's chart effect on its marks, as a build on the latest frame does
  good: SHELL(`<style>@keyframes rp-fx-grow-y{from{transform:scaleY(0)}}@keyframes rp-fx-row{from{opacity:0}}[data-rp-mark]{animation:rp-fx-grow-y .01s backwards}[data-rp-visual] table>tbody>tr,[data-rp-visual] table>tbody>tr>td{animation:rp-fx-row .01s backwards}:root{--num-scale:1}[data-rp-visual] [data-rp-label]{font-size:10px!important}td[data-rp-num]{font-size:calc(14px * var(--num-scale))}</style>` +
    `<div class="row" data-rp-visual="cards">${card('Doanh thu', '1.200', '+5,2% MoM', 'up', 'text-success')}` +
    `${card('Huỷ món', '35', '+3,0% MoM', 'down', 'text-danger')}${card('Bill', '420', '(1,0)% MoM', 'up', 'text-danger')}` +
    `${card('Tỷ trọng', '40%', '+2,0 pp MoM', 'up', 'text-success')}</div>` +
    `<div class="row">${chart('Theo giờ', 'rgb(61, 126, 191)', 12, 'hour').replace('<h6 data-rp-title>', '<button class="rp-focus-btn" style="float:right">+</button><h6 data-rp-title>')}${chart('Theo ngày', 'rgb(46, 156, 122)', 12, 'day').replace('<h6 data-rp-title>', '<button class="rp-focus-btn" style="float:right">+</button><h6 data-rp-title>')}</div>` +
    `<div class="row"><div class="card" data-rp-visual="table" data-rp-detail style="flex:1"><h6 data-rp-title>Chi tiết</h6><table><thead><tr><th>Nhà</th><th>Số</th></tr></thead>` +
    // (v33, Dashboard 20/11) a long name clamped to two lines is two lines, whatever lines the clamp hides
    `<tbody>${rowsOf(7)}<tr><td data-rp-name><div class="rp-clamp" style="display:-webkit-box;-webkit-box-orient:vertical;-webkit-line-clamp:2;overflow:hidden;width:90px">CÔNG TY CỔ PHẦN TRANG TRÍ NỘI THẤT MIỀN NAM</div></td><td data-rp-num="count" data-rp-raw="7">7</td></tr>` +
    // (v33) a money column of one unit: an amount under it stays in it
    `<tr><td>N8</td><td data-rp-num="money" data-rp-raw="-770000" data-rp-unit="m" data-sort-value="-770000">-770.000</td></tr></tbody><tfoot><tr data-rp-total style="font-weight:700"><td>Tổng</td><td data-rp-num="money" data-rp-raw="1234567890" data-sort-value="1234567890">1.234.567.890</td></tr></tfoot></table></div>` +
    // (v76) two small tables share their line [rp-table-slack]
    `<div class="card" data-rp-visual="table" data-pbi-visual="v-target" style="flex:1"><h6 data-rp-title>Đạt chỉ tiêu</h6><table><thead><tr><th>Nhà</th><th>% Target</th></tr></thead><tbody>` +
    [[30, 'rgb(197, 30, 36)'], [55, 'rgb(240, 140, 0)'], [85, 'rgb(230, 190, 0)'], [104, 'rgb(0, 122, 54)']].map(([v, c], i) => `<tr><td>N${i}</td><td data-rp-target="${v}" data-rp-raw="${v / 100}" data-rp-pct="share" data-rp-cf="${['bad', 'warn', 'ok', 'good'][i]}" data-rp-num="pct" style="background:${c}">${v},0%</td></tr>`).join('') +
    `${rowsOf(6)}</tbody></table></div></div>` +
    `<div class="row"><div class="card" data-rp-visual="chart" data-rp-fields="year" style="flex:1;position:relative;display:flex;flex-direction:column"><div style="display:flex;gap:8px;align-items:flex-start"><h6 data-rp-title>Theo năm</h6>` +
    `<div data-rp-legend style="display:flex;gap:6px;white-space:nowrap"><span data-cf-dim="year" data-cf-value="2025" style="height:20px">2025</span><span data-cf-dim="year" data-cf-value="2026" style="height:20px">2026</span><button class="rp-focus-btn" style="height:20px;padding:0">+</button></div></div>` +
    `<div class="bars" data-rp-body style="flex:1 0 120px"><i data-rp-mark data-tip="Năm: 2025\\nDoanh thu: 1.200" data-cf-dim="store|year" data-cf-value="A|2025" style="height:60px;background:rgb(61, 126, 191);position:relative"><span data-rp-label style="position:absolute;top:2px;left:0;font-size:10px">60</span><span data-rp-label style="position:absolute;top:2px;left:0;font-size:10px;visibility:hidden">61</span></i>` +
    `<i data-rp-mark data-tip="Năm: 2026\\nDoanh thu: 1.500" style="height:90px;background:rgb(230, 160, 40);position:relative"><span data-rp-label style="position:absolute;top:2px;left:0;font-size:10px">90</span></i></div></div>` +
    `<div class="card" data-rp-visual="chart" data-rp-fields="store" style="flex:1;position:relative"><h6 data-rp-title>Xếp hạng</h6><button class="rp-focus-btn" style="position:absolute;top:2px;right:2px">+</button>` +
    `<div class="bar-row" style="display:flex;width:400px"><span class="bar-name" style="width:35%">Nhà hàng A</span><div style="flex:1"><i data-rp-mark data-tip="Voucher: Quán A chỉ 9k\\nDoanh thu: 100" style="display:block;height:8px;width:80%;background:rgb(0, 150, 170)"></i></div></div></div></div>` +
    // (v78) two donuts share a line, each legend beside its ring [rp-donut-row] [rp-donut-legend]; a chart of 12 points [rp-few-points]
    `<div class="row">${['Theo kênh', 'Theo buổi'].map(t => `<div class="card" data-rp-visual="donut" style="flex:1"><h6 data-rp-title>${t}</h6>` +
      `<button class="rp-focus-btn" style="float:right">+</button><div style="display:flex;align-items:center;justify-content:center;gap:24px"><svg width="120" height="120"><circle data-rp-mark data-tip="Kênh: Tại quán\\nDoanh thu: 1.200" cx="60" cy="60" r="50" fill="none" stroke="rgb(61, 126, 191)" stroke-width="16"></circle></svg><div class="legend" style="width:max-content"><div>Tại quán · 1.200 · 60%</div><div>Giao hàng · 800 · 40%</div></div></div></div>`).join('')}` +
    // (v29) a column chart in focus: columns apart, slanted axis names and figures that keep apart, all of it shown, on the line of the donuts [rp-panel-alone]
    `<div class="card" data-rp-visual="chart" data-rp-axis="column" data-rp-points="4" data-rp-fields="week" style="flex:1"><h6 data-rp-title>Theo tuần</h6>` +
    `<button class="rp-focus-btn" aria-pressed="true" style="float:right">-</button><div class="bars" data-rp-body style="gap:12px">` +
    [1, 2, 3, 4].map(n => `<i data-rp-mark data-rp-item data-tip="Tuần: W${n}\\nBill: ${n}0" style="height:${n * 20}px;background:rgb(200, 90, 60);position:relative">` +
      `<span data-rp-label style="position:absolute;top:-16px;left:0;font-size:10px;transform:rotate(-45deg)">${n}0</span></i>`).join('') + `</div>` +
    `<div style="position:relative;height:44px">${[0, 30].map((x, k) => `<span data-rp-label style="position:absolute;top:14px;left:${x}px;font-size:10px;line-height:10px;white-space:nowrap;transform:rotate(-45deg)">${k ? '39,58' : '45,61'} tỷ</span>`).join('')}</div>` +
    `<div style="display:flex;gap:12px;height:30px">${[1, 2, 3, 4].map(n => `<span style="flex:1"><span data-rp-tick style="display:inline-block;font-size:10px;transform:rotate(-45deg)">Tuần ${n}</span></span>`).join('')}</div></div></div>` +
    `<nav><a role="tab">Tổng quan</a><a role="tab">Huỷ món</a></nav>` +
    // (v98) every title, card title and column header of the page has its line, the term first and in a capital
    `<div data-rp-glossary hidden><p data-rp-term="TC">TC (Transaction Count): số hoá đơn</p>` +
    [['Doanh thu', 'tiền bán hàng của kỳ'], ['Huỷ món', 'món đã gọi rồi huỷ'], ['Bill', 'hoá đơn đã thanh toán'], ['Tỷ trọng', 'phần của tổng'],
      ['Theo giờ', 'doanh thu chia theo giờ bán'], ['Theo ngày', 'doanh thu chia theo ngày bán'], ['Chi tiết', 'từng nhà hàng một dòng'], ['Nhà', 'nhà hàng'],
      ['Số', 'số đếm của dòng'], ['Đạt chỉ tiêu', 'doanh thu so với chỉ tiêu của nhà hàng'], ['% Target', 'doanh thu chia cho chỉ tiêu'],
      ['Theo năm', 'doanh thu chia theo năm'], ['Xếp hạng', 'nhà hàng xếp theo doanh thu'], ['Theo kênh', 'doanh thu chia theo kênh bán'],
      ['Theo buổi', 'doanh thu chia theo buổi bán'], ['Theo tuần', 'doanh thu chia theo tuần']].map(([k, d]) => `<p data-rp-term="${k}">${k}: ${d}</p>`).join('') + `</div>` +
    `<div data-rp-card data-built style="position:relative;width:auto;margin:10px"><button data-rp-card-flip style="position:absolute;top:4px;right:4px">i</button>` +
    // (v37) the pages in as many even columns as fit at the longest page name with room
    `<ul data-rp-card-pages style="display:grid;grid-template-columns:repeat(auto-fill,minmax(min(100%,160px),1fr));margin-top:30px"><li>Tổng quan</li><li>Theo giờ</li><li>Theo cửa hàng</li></ul><div data-rp-card-status hidden>ok</div></div>` +
    // (v97) a line fixed in code at the height it was given [rp-heights-fixed]
    `<div data-rp-fixed="40" style="height:40px"></div>`, ' data-rp-scroll="the self-test holds every kind of visual on one page"'),
  // (v50) the template's effects are loaded (an rp-fx keyframes, a sheen card) but a chart mark enters with none and a figure
  // card has neither lean nor count-up
  faulty: SHELL(`<style>@keyframes rp-fx-grow-y{from{transform:scaleY(0)}}[data-rp-visual] table.fx-rows>tbody>tr{animation:rp-fx-grow-y .01s backwards}</style>` +
    // (v76) a header cut with "…" and one squeezed under its word [rp-no-cut] · two tables alone on their lines, each mostly empty
    // [rp-table-slack]; the card rows of this page stand below other visuals [rp-cards-first]
    `<div class="row"><div class="card" data-rp-visual="table" style="width:220px"><h6 data-rp-title>Cắt chữ</h6><table><thead><tr>` +
    `<th><span style="display:block;max-width:30px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">NHÂN VIÊN</span></th><th style="width:12px;padding:0">Tổng</th></tr></thead>` +
    `<tbody><tr><td>A</td><td>1</td></tr></tbody></table></div></div>` +
    // (v92) a header on four lines over a short figure [rp-head-lines]
    `<div class="row"><div class="card" data-rp-visual="table" style="width:360px"><h6 data-rp-title>Theo ca</h6><table style="table-layout:fixed;width:340px"><thead><tr>` +
    `<th style="width:290px">Ca</th><th style="width:50px">Tỷ lệ huỷ bill sau giờ</th></tr></thead><tbody><tr><td>Sáng</td><td>1</td></tr></tbody></table></div></div>` +
    // (v82) one column ~450 px wider than its words while another header breaks over two lines [rp-col-slack]
    `<div class="row"><div class="card" data-rp-visual="table" style="width:720px"><h6 data-rp-title>Theo đội</h6><table style="table-layout:fixed;width:700px"><thead><tr>` +
    `<th style="width:560px">Đội</th><th style="width:70px">%AD TC VS LM</th><th style="width:70px">Số</th></tr></thead>` +
    `<tbody><tr><td>A</td><td>1,0%</td><td>12</td></tr><tr><td>B</td><td>2,0%</td><td>34</td></tr></tbody></table></div></div>` +
    ['Lẻ một', 'Lẻ hai'].map(n => `<div class="row"><div class="card" data-rp-visual="table" style="flex:1"><h6 data-rp-title>${n}</h6><table><thead><tr><th>Nhà</th><th>Số</th></tr></thead>` +
      `<tbody><tr><td>A</td><td>1</td></tr></tbody></table></div></div>`).join('') + `<div class="card kpi-card sheen" style="margin:10px"><p class="kpi-title">FX</p><div class="kpi-main">7</div></div>` +
    // (v65) figure cards with a tone fill (rp-card-tone)
    `<div data-rp-visual="cards" style="display:grid;grid-template-columns:repeat(2,1fr);gap:10px;margin:10px">` +
    [1, 2, 3, 4].map(n => `<div class="card kpi-card" data-tone="a"><p class="kpi-title">Thẻ ${n}</p><div class="kpi-main">${n}</div></div>`).join('') + `</div>` +
    // (v53) a figure in a fixed dark colour on a dark panel (rp-figure-contrast)
    `<div class="card" data-rp-visual="table" style="background:rgb(28,29,35);margin:10px"><table class="fx-rows"><tbody><tr><td>Bán</td><td style="color:#262626">12.345</td></tr></tbody></table></div>` +
    // (v53) a target % over a target set for part of the scope only (rp-pct-sane)
    `<div class="row" data-rp-visual="cards"><div class="card kpi-card" style="flex:1"><p class="kpi-title">Doanh thu so chỉ tiêu</p><div class="kpi-main">2.500%</div>` +
    `<small class="kpi-percentage text-success" data-rp-pct="up">+2.400% vs chỉ tiêu</small></div></div>` +
    // (v53) a legend laid over the end of its title (rp-title-legend-apart)
    `<div class="card" data-rp-visual="chart" data-rp-fields="channel" style="position:relative;margin:10px;width:400px"><h6 data-rp-title style="display:inline-block;margin:0">Doanh thu theo kênh</h6>` +
    `<div data-rp-legend style="position:absolute;top:8px;left:60px;display:flex;gap:6px"><span style="display:inline-block">Grab</span></div><div class="bars" data-rp-body>${bars(4, 'rgb(61, 126, 191)')}</div></div>` +
    `<div class="row" style="align-items:stretch"><div class="row" data-rp-visual="cards" style="flex:2;margin:0">${cardB('Group Size', '0 k', '+1,0% MoM', 'up', 'text-success')}${cardB('B', '2', '+1,0% MoM', 'up', 'text-success')}` +
    `${cardB('C', '3', '+1,0% MoM', 'up', 'text-success')}${cardB('D', '4', '+1,0% MoM', 'up', 'text-success')}</div>` +
    `<div class="row" data-rp-visual="cards" style="flex-wrap:nowrap">${Array.from({length: 9}, (_, i) => card('K' + i, String(i + 1), '+1,0% MoM', 'up', 'text-success')).join('')}</div>` +
    `<div class="card" data-rp-visual="donut" style="flex:1;height:320px"><h6 data-rp-title>Tỷ trọng</h6><svg width="60" height="60"></svg></div></div>` +
    `<div class="row" data-rp-visual="cards">${card('Doanh thu cả tháng gồm tất cả các kênh bán hàng của nhà hàng', '1.200', '+5,2%', 'up', '').replace('flex:1', 'flex:0 0 150px;min-width:0')}` +
    `${card('Tỷ lệ', '40%', '+3,0% MoM', 'up', 'text-danger')}<svg width="5" height="5"></svg></div>` +
    `<div class="row"><div class="card" data-rp-visual="chart" data-rp-axis="column" data-rp-fields="hour" style="width:500px"><h6 data-rp-title>Theo giờ</h6>` +
    `<div class="bars" data-rp-body>${bars(2, 'rgb(61, 126, 191)', '<i data-rp-mark data-rp-value="-5" style="height:5px;flex:0 0 10px"></i>')}<span style="flex:1"></span></div></div>` +
    `<div class="card" data-rp-visual="chart" data-rp-axis="column" data-rp-fields="hour" data-rp-topn="5" style="width:200px">` +
    `<h6 data-rp-title style="font-size:18px;text-align:center">TC theo giờ</h6><div class="bars" data-rp-body style="overflow-x:auto;justify-content:flex-start">` +
    `<div style="min-width:900px;display:flex;align-items:flex-end;height:100px;padding-bottom:20px"><i data-rp-mark data-rp-item style="height:40px;width:20px;background:rgb(61, 126, 191)"></i>` +
    `<i data-rp-mark data-rp-compare style="height:30px;width:20px;background:rgb(255, 0, 0)"></i><span data-rp-label style="background:#fff">12%</span></div></div></div></div>` +
    `<div class="row"><div class="card" data-rp-visual="table" data-rp-dims="1" data-pbi-visual="v-one" style="width:400px"><h6 data-rp-title>Một dòng</h6><table><thead><tr><th style="font-weight:400;background:none">a</th></tr></thead>` +
    `<tbody><tr><td style="border-left:1px solid #000">1</td></tr></tbody></table></div><div class="card" style="width:200px"><svg width="60" height="60"></svg></div></div>` +
    `<div class="row"><div class="card" data-rp-visual="table" data-rp-detail style="width:403px"><h6 data-rp-title>Dài</h6><div class="wrap" style="max-height:60px">` +
    `<table><thead><tr><th>a</th></tr></thead><tbody>${Array.from({length: 20}, (_, i) => `<tr><td>${i}</td></tr>`).join('')}</tbody></table></div></div>` +
    `<div class="card" data-rp-visual="table" data-rp-detail style="width:400px"><h6>x</h6><table><thead><tr><th>b</th></tr></thead><tbody>${rowsOf(4).replace(/<tr>/g, '<tr style="background:#fff">')}` +
    `<tr data-rp-total><td>Tổng</td><td>1</td></tr></tbody></table></div></div>` +
    // (v108) one table shown on two pages of one board [rp-one-home]
    ['Staff A', 'Staff B'].map(p => `<div data-rp-page="${p}"><div class="row"><div class="card" data-rp-visual="table" style="flex:1"><h6 data-rp-title>Sales by rep</h6>` +
      `<table><thead><tr><th>Rep</th><th>Sales</th></tr></thead><tbody><tr><td>Ann</td><td>30</td></tr><tr><td>Bob</td><td>20</td></tr><tr><td>Cy</td><td>10</td></tr></tbody></table></div></div></div>`).join('') +
    // (v75) two pages of one board apart only by their period (rp-period-pages)
    ['Theo tháng', 'Theo tuần'].map(p => `<div data-rp-page="${p}"${p === 'Theo tuần' ? ' style="min-height:2200px"' : ''}><div class="row">${chart('Doanh thu ' + p.toLowerCase(), 'rgb(61, 126, 191)', 4, p === 'Theo tháng' ? 'month' : 'week')}` +
      `${chart('Bill ' + p.toLowerCase(), 'rgb(61, 126, 191)', 4, 'store')}</div></div>`).join('') +
    // (v78) a donut alone across its line, its legend under the ring [rp-donut-row] [rp-donut-legend] · a line of two points alone
    // on its line [rp-few-points]
    `<div class="row"><div class="card" data-rp-visual="donut" style="flex:1"><h6 data-rp-title>Một mình</h6><svg width="120" height="120"></svg><div class="legend" style="width:max-content"><div>Tại quán · 1.200</div></div></div></div>` +   // (v80) a legend as wide as its words: a block legend spanning the panel left no room across to judge
    `<div class="row"><div class="card" data-rp-visual="chart" data-rp-axis="line" data-rp-points="2" style="flex:1"><h6 data-rp-title>Hai chấm</h6><svg width="60" height="60"></svg></div></div>` +
    // (v79) an enlarged chart whose every figure gave way [rp-focus-figures]
    `<div class="row"><div class="card" data-rp-visual="chart" style="flex:1"><h6 data-rp-title>Mất số</h6><button class="rp-focus-btn" aria-pressed="true">-</button>` +
    `<div class="bars" data-rp-body style="display:flex;align-items:flex-end;height:120px">${[60, 90].map(h => `<i data-rp-mark data-tip="Kênh: A\\nDoanh thu: ${h}" style="display:block;width:30px;height:${h}px;background:rgb(61, 126, 191)"><b data-rp-label data-rp-crowd style="visibility:hidden">${h}.000.000</b></i>`).join('')}</div></div></div>` +
    `<nav><a role="tab">Báo cáo huỷ món IC</a></nav><nav><a role="tab">Nhân viên</a><a role="tab">Tổng quan</a></nav><div data-rp-glossary hidden><p data-rp-term="X">X: một · Y: hai</p></div>` +
    `<div class="view-switch"><button class="btn" id="view-list">L</button><button class="btn" id="view-grid">G</button></div>` +
    `<div class="row"><div data-rp-visual="table" style="flex:1"><table><thead><tr><th>Long</th></tr></thead><tbody>${Array.from({length: 12}, (_, i) => `<tr><td>${i}</td></tr>`).join('')}</tbody></table></div></div>` +
    `<div data-rp-card data-built style="width:300px"><ul data-rp-card-pages style="display:grid;grid-template-columns:1fr"><li>A</li><li>B</li></ul></div>` +
    `<div class="row" data-rp-visual="cards"><div class="card kpi-card" style="width:120px"><p class="kpi-title">Nhà</p><div class="kpi-main" style="white-space:nowrap">Nhà hàng Lê Văn Sỹ Quận Ba</div></div></div>` +
    `<div class="row" style="align-items:flex-start"><div style="flex:1"><div class="card" data-rp-visual="chart" style="height:300px"><h6 data-rp-title>Cao</h6><svg width="60" height="60"></svg></div></div><div style="flex:1"><div class="card" data-rp-visual="chart" style="height:80px"><h6 data-rp-title>Ngắn</h6><svg width="60" height="60"></svg></div></div></div>` +
    `<div class="row"><div class="card" data-rp-visual="chart" style="width:400px"><h6 data-rp-title>Chồng</h6><div data-rp-legend style="width:40px"><span data-cf-dim="y" data-cf-value="1">Năm 2025 dài</span></div><div class="bars" data-rp-body><i data-rp-mark data-tip="Doanh thu: 1,2 tỷ" style="height:80px;width:60px;background:red"></i><span data-rp-label style="position:absolute;left:10px;top:10px">12</span><span data-rp-label style="position:absolute;left:12px;top:12px">13</span></div>` +
    `<div class="bar-row" style="display:flex;width:400px"><span class="bar-name" style="width:10%">Nhà hàng có tên rất dài ở quận một</span><div style="flex:1"></div></div></div></div>` +
    `<table><tbody><tr><td data-rp-target="96" style="background:rgb(0, 122, 54)">96%</td></tr><tr><td data-rp-target="104" style="background:rgb(0, 122, 54)">104%</td></tr>` +
    `<tr><td data-rp-cf="good" style="background:rgb(0, 122, 54)">A</td></tr><tr><td data-rp-cf="good" style="background:rgb(240, 240, 240)">A</td></tr></tbody></table>` +
    // (v93) a second line of tabs inside the page
    `<div role="group"><button aria-pressed="true">1. Doanh thu</button><button aria-pressed="false">2. Chi phí</button></div>` +
    // (v15) cards out of line with the panels under them · a page scaled down · a blank column · a field name as header · a sentence in a cell
    `<div class="row" data-rp-visual="cards" style="margin-top:60px">${card('Một', '1', '+1,0% MoM', 'up', 'text-success')}${card('Hai', '2', '+1,0% MoM', 'up', 'text-success')}</div>` +
    `<div class="row"><div class="card" data-rp-visual="chart" style="width:300px"><h6 data-rp-title>Hẹp</h6><svg width="60" height="60"></svg></div><div class="card" data-rp-visual="chart" style="flex:1"><h6 data-rp-title>Rộng</h6><svg width="60" height="60"></svg></div></div>` +
    `<div style="transform:scale(.6);transform-origin:0 0"><div class="card" data-rp-visual="table" data-rp-detail><h6 data-rp-title>Thu nhỏ</h6><table><thead><tr><th>StoreName2</th><th>Rỗng</th></tr></thead>` +
    `<tbody><tr><td>Một câu kết luận rất dài viết ra thành chữ, vượt tám mươi ký tự, lẽ ra phải là một khối chữ chứ không phải một ô</td><td>—</td></tr><tr><td>B</td><td>—</td></tr></tbody></table></div></div>` +
    // (v16) columns standing high in a panel stretched to 320 px · a figure with a unit and no sort value
    `<div class="row"><div class="card" data-rp-visual="chart" style="flex:1;height:320px"><h6 data-rp-title>Cột lơ lửng</h6><div class="bars" data-rp-body>${bars(4, 'rgb(61, 126, 191)')}</div></div>` +
    `<div class="card" data-rp-visual="table" style="flex:1"><table><thead><tr><th>Nhà</th><th>Ebitda</th></tr></thead><tbody><tr><td>A</td><td data-rp-num="money" data-rp-raw="2800000000">2,8 tỷ</td></tr></tbody></table></div></div>` +
    // (v20, Dashboard 16/11: the faulty page held no fault of these two v19 rules, so they passed it) a label moved 60 px off its
    // bar with no leader · a text standing upright
    `<div class="row"><div class="card" data-rp-visual="chart" style="width:300px"><h6 data-rp-title>Nhãn xa</h6><div class="bars" data-rp-body style="height:120px;display:flex;align-items:flex-end">` +
    `<i data-rp-mark data-tip="Năm: 2025\\nDoanh thu: 10" style="display:block;width:30px;height:20px;position:relative;background:rgb(61, 126, 191)"><span data-rp-label style="position:absolute;bottom:60px;left:0;font-size:10px">10</span></i>` +
    `<span style="writing-mode:vertical-rl">Doanh thu</span></div></div></div>` +
    // (v22) a chart of two series whose tooltip names only one · numbers and labels of a fixed size while the page has a number size
    `<style>:root{--num-scale:1}</style><div class="row"><div class="card" data-rp-visual="chart" style="width:300px"><h6 data-rp-title>Hai chuỗi</h6>` +
    `<div data-rp-legend style="display:flex;gap:6px"><span>Doanh thu</span><span>Cùng kỳ</span></div><div class="bars" data-rp-body>` +
    [1, 2, 3, 4].map(n => `<i data-rp-mark data-tip="Tháng: T${n}\\nDoanh thu: ${n}0" style="height:${n * 20}px;background:rgb(61, 126, 191)"></i>`).join('') + `</div></div></div>` +
    // (v25, the user 18/11) two line charts of one kind squeezed on a line: one title cut, the legend beside the title on one and
    // under it on the other, so the plots stand at different heights · a bar's figure broken onto two lines beside a bar with room
    `<div class="row">` + ['Điểm theo tháng của AM Nguyễn Văn An', 'B'].map((t, i) => `<div class="card" data-rp-visual="chart" data-rp-fields="am-month" style="width:160px">` +
      `<h6 data-rp-title style="white-space:nowrap;overflow:hidden;text-overflow:ellipsis;margin:0">${t}</h6>` +
      `<div data-rp-legend style="margin-top:${i ? 24 : 0}px"><span>Điểm</span></div><div data-rp-body style="height:60px"></div></div>`).join('') + `</div>` +
    `<div class="row"><div class="card" data-rp-visual="chart" style="width:300px"><h6 data-rp-title>Điểm theo AM</h6>` +
    `<div class="bar-row" style="display:flex;align-items:center"><span class="bar-name" style="width:60px">An</span>` +
    `<i data-rp-mark data-tip="AM: An\\nĐiểm: 88,76 %" style="display:block;flex:1;height:12px;background:rgb(61, 126, 191)"></i>` +
    `<span class="bar-value" style="width:28px">88.76 %</span></div></div></div>` +
    // (v29, v28 §16 §17 §19) columns touching · two axis names over each other · two slanted figures stacked · an enlarged chart
    // whose plot stepped aside
    `<div class="row"><div class="card" data-rp-visual="chart" data-rp-axis="column" style="width:300px"><h6 data-rp-title>Cột sát</h6><div class="bars" data-rp-body style="gap:0">` +
    [1, 2, 3].map(n => `<i data-rp-mark data-tip="Tuần: W${n}\\nBill: ${n}" style="height:${n * 20}px;background:rgb(61, 126, 191)"></i>`).join('') + `</div>` +
    `<div style="position:relative;height:24px">${[10, 16].map(x => `<span data-rp-label style="position:absolute;top:4px;left:${x}px;font-size:10px;transform:rotate(-45deg)">1.2${x}</span>`).join('')}</div>` +
    `<div style="position:relative;height:30px"><span data-rp-tick style="position:absolute;left:10px;font-size:10px">Tuần một dài</span><span data-rp-tick style="position:absolute;left:40px;font-size:10px">Tuần hai dài</span>` +
    // (v107) an axis name drawn past the right edge of its panel
    `<span data-rp-tick style="position:absolute;left:280px;font-size:10px;white-space:nowrap">Outside every group</span></div></div>` +
    `<div class="card" data-rp-visual="chart" style="width:300px;height:200px"><h6 data-rp-title>Phóng to</h6><button class="rp-focus-btn" aria-pressed="true">-</button>` +
    `<div data-rp-body style="display:none">${bars(3, 'rgb(46, 156, 122)')}</div></div></div>` +
    // (v97) a line fixed at 40 px stands at 90 [rp-heights-fixed]
    `<div data-rp-fixed="40" style="height:90px"></div>` +
    // (v95) a band of empty page under the last visual [rp-page-fill]
    `<div style="height:300px"></div>`),
};

if (process.argv.includes('--list')) for (const r of RULES) console.log(r.id.padEnd(22) + r.rule);
