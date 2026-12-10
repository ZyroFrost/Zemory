// crossfilter_table_check - skill app-cross-filter §2 (v16): a click on another visual DIMS the table rows it leaves out, it never
// cuts them. A table or matrix cut to the matching rows jumps and moves every panel under it; it keeps its rows, their order and
// its height, and the rows out of the pick carry cf-dim. The page bar still filters rows away (that is a filter, not a pick).
// Source: Dashboard 09/12 (IC_01 Risk map: a bar clicked cut the matrix from 40 rows to 1; kept, 40/40 rows, 39 dimmed, 1373 px
// before and after).
//
//   import {TABLE_KEEP, TABLE_SELF_TEST} from '../scripts/crossfilter_table_check.mjs';
//   const v = await evaluate(TABLE_KEEP, {awaitPromise: true}); if (v !== true) fail('cf-table-keep: ' + v);

/** Async (awaitPromise): clicks a point of a visual that is no table, then measures every table of the page. */
export const TABLE_KEEP = `(async () => {
  const wait = ms => new Promise(r => setTimeout(r, ms));
  const live = e => e.getClientRects().length > 0;
  const name = v => ((v.querySelector('[data-rp-title], .card-title') || {}).textContent || v.dataset.rpVisual || 'a table').trim().slice(0, 40);
  const tables = () => [...document.querySelectorAll('[data-rp-visual="table"]')].filter(v => live(v) && v.querySelector('tbody tr'));
  const rows = v => [...v.querySelectorAll('tbody tr')].filter(r => live(r) && !r.hasAttribute('data-rp-total'));
  const point = [...document.querySelectorAll('[data-cf-dim][data-cf-value]')].find(p => live(p) && p.dataset.cfDim !== 'measure'
    && !p.closest('[data-rp-visual="table"], table, [data-rp-legend]'));
  if (!point || !tables().length) return true;
  const dim = point.dataset.cfDim, value = point.dataset.cfValue;
  const again = () => document.querySelector('[data-cf-dim="' + CSS.escape(dim) + '"][data-cf-value="' + CSS.escape(value) + '"]');
  document.dispatchEvent(new KeyboardEvent('keydown', {key: 'Escape', bubbles: true})); await wait(400);
  // (v17) A row is known by its first cell: a time point re-reads the whole period, every row stays with new figures and none is
  // dimmed (OPS_01 Mix, Dashboard 10/12); only rows put in the place of others show a pick that cut instead of dimming.
  const heads = v => rows(v).map(r => (r.cells[0] || r).textContent.trim()).sort().join('|');
  // (v17) A table is known by its name and its rank among tables of that name: two tables named alike were compared with each
  // other (OPS_01 Hourly, Dashboard 10/12).
  const keys = () => { const seen = {}; return tables().map(v => { const n = name(v); seen[n] = (seen[n] || 0) + 1; return [n + (seen[n] > 1 ? ' #' + seen[n] : ''), v]; }); };
  const before = new Map(keys().map(([k, v]) => [k, {n: rows(v).length, h: Math.round(v.getBoundingClientRect().height), t: heads(v)}]));
  point.dispatchEvent(new MouseEvent('click', {bubbles: true})); await wait(900);   // an svg mark has no click()
  const out = []; let dimmed = 0, moved = false;
  for (const [k, v] of keys()) {
    const b = before.get(k); if (!b) continue;
    const n = rows(v).length, h = Math.round(v.getBoundingClientRect().height);
    dimmed += rows(v).filter(r => r.classList.contains('cf-dim')).length; moved = moved || heads(v) !== b.t;
    if (n < b.n) out.push(k + ': ' + b.n + ' -> ' + n + ' rows (a pick cut rows; it dims them)');
    else if (Math.abs(h - b.h) > 2) out.push(k + ': ' + b.h + ' -> ' + h + ' px tall (the table moved the panels under it)');
  }
  // a table that answered the pick shows it by dimming the rows left out (cf-dim), never by rows replaced in place
  if (!out.length && moved && !dimmed) out.push('the tables put other rows in place of theirs under the pick and no row is dimmed (cf-dim)');
  again()?.dispatchEvent(new MouseEvent('click', {bubbles: true})); await wait(400);
  document.dispatchEvent(new KeyboardEvent('keydown', {key: 'Escape', bubbles: true})); await wait(300);
  return out.length ? 'tables that cut their rows on a click of ' + dim + ' = ' + value + ': ' + out.join('; ') : true;
})()`;

/** GOOD dims the rows a pick leaves out; FAULTY cuts them. The repo's test runs TABLE_KEEP on both before the real pages. */
const PAGE = cut => `<!doctype html><html><head><meta charset="utf-8"><style>.cf-dim{opacity:.3}td{height:20px}</style></head><body>
<div class="card" data-rp-visual="chart"><span role="button" tabindex="0" data-rp-mark data-cf-dim="s" data-cf-value="A" aria-pressed="false" title="A">A</span>
<span role="button" tabindex="0" data-rp-mark data-cf-dim="s" data-cf-value="B" aria-pressed="false" title="B">B</span></div>
<div class="card" data-rp-visual="table"><h6 data-rp-title>Rows</h6><table><tbody></tbody></table></div><script>
  const rows = ['A', 'A', 'B', 'B', 'B']; let pick = null;
  const draw = () => { document.querySelector('tbody').innerHTML = rows.filter(s => !${cut} || !pick || s === pick)
    .map((s, i) => '<tr' + (pick && s !== pick ? ' class="cf-dim"' : '') + '><td>' + s + i + '</td></tr>').join('');
    document.querySelectorAll('[data-cf-dim]').forEach(p => p.setAttribute('aria-pressed', String(p.dataset.cfValue === pick))); };
  document.querySelectorAll('[data-cf-dim]').forEach(p => p.onclick = () => { pick = pick === p.dataset.cfValue ? null : p.dataset.cfValue; draw(); });
  addEventListener('keydown', e => { if (e.key === 'Escape') { pick = null; draw(); } }); draw();
</script></body></html>`;
/** (v17) ALIKE is good too: two tables of one name (2 and 5 rows) and a time point that re-reads the period, every row kept with
 *  new figures and none dimmed. The v16 check called it red twice ("5 -> 2 rows", "no row is dimmed"). */
const ALIKE = `<!doctype html><html><head><meta charset="utf-8"></head><body>
<div class="card" data-rp-visual="chart"><span role="button" tabindex="0" data-rp-mark data-cf-dim="hour" data-cf-value="9" aria-pressed="false">9h</span></div>
<div class="card" data-rp-visual="table"><h6 data-rp-title>Hourly</h6><table><tbody></tbody></table></div>
<div class="card" data-rp-visual="table"><h6 data-rp-title>Hourly</h6><table><tbody></tbody></table></div><script>
  let k = 1; const draw = () => document.querySelectorAll('tbody').forEach((t, j) => t.innerHTML = ['A', 'B', 'C', 'D', 'E'].slice(0, j ? 5 : 2)
    .map((s, i) => '<tr><td>' + s + '</td><td>' + (i + 1) * k + '</td></tr>').join(''));
  document.querySelector('[data-cf-dim]').onclick = () => { k = k === 1 ? 3 : 1; draw(); };
  addEventListener('keydown', e => { if (e.key === 'Escape') { k = 1; draw(); } }); draw();
</script></body></html>`;
export const TABLE_SELF_TEST = {good: PAGE(false), faulty: PAGE(true), alike: ALIKE};
