// panel_action_check.mjs - skill app-report (v62): what a click inside a report panel may do to the page. Two rules, measured in
// one pass over the same clicks:
//   rp-steady-panels  a control inside a panel (a row folded or opened, a period or grain switch, show all, a sort) changes the
//                     size or place of no panel of the page: a table frame keeps its height and scrolls inside itself.
//   fx-every-action   every such click plays an effect inside its panel within 500 ms: a row opens growing, folds shrinking
//                     (about 0.3 s, no transform on the row), a visual redrawn by a switch plays its entry again.
// Source: a department repo 10/12 (its overview board: opening a row of the matrix pushed four panels 108 px down and played nothing; fixed,
// 0 px moved and 6 to 301 animations on every click). fxLive of scripts/fx_live_check.mjs runs both on the desktop screen.
//
//   import {PANEL_ACTIONS, PANEL_ACTION_SELF_TEST} from './panel_action_check.mjs';
//   const v = await evaluate(PANEL_ACTIONS('steady'), {awaitPromise: true}); if (v !== true) fail('rp-steady-panels: ' + v);

/** Async (awaitPromise). mode 'steady' or 'fx' returns true or a finding; 'both' returns {steady, fx}, each true or a finding. */
export const PANEL_ACTIONS = mode => `(async () => {
  const wait = ms => new Promise(r => setTimeout(r, ms));
  const live = e => e.getClientRects().length > 0 && !e.closest('[hidden], [aria-hidden="true"]');
  const panels = () => [...document.querySelectorAll('.rp-panel')].filter(live);
  const title = p => ((p.querySelector('[data-rp-title], h5, h6, .card-title') || {}).textContent || 'a panel').trim().slice(0, 32);
  const label = b => (b.getAttribute('aria-label') || b.textContent || b.title || '').replace(/\\s+/g, ' ').trim().slice(0, 24);
  const on = b => b.classList.contains('active') || b.getAttribute('aria-pressed') === 'true' || b.getAttribute('aria-selected') === 'true';
  // The controls of a panel: buttons, role=button, in-page links. Left out: a cross-filter point (skill app-cross-filter has its
  // own rules), the enlarged view (fx-focus-replay), a dialog or a download, a link that leaves the page, a disabled control.
  const SKIP = '[data-cf-dim], .rp-focus-btn, [data-bs-toggle=modal], [data-bs-toggle=offcanvas], [aria-haspopup=dialog], [download], :disabled, [aria-disabled=true]';
  const CTRL = 'button, [role=button], a[href^="#"], a:not([href])';
  const controls = p => [...p.querySelectorAll(CTRL)].filter(b => live(b) && !b.matches(SKIP) && !on(b));
  const frame = document.querySelector('#page') || document.body;
  const rects = () => { const o = frame.getBoundingClientRect().top; return panels().map(p => { const r = p.getBoundingClientRect(); return [p, Math.round(r.top - o), Math.round(r.height)]; }); };
  const still = document.documentElement.classList.contains('fx-off') || matchMedia('(prefers-reduced-motion: reduce)').matches;
  const idle = async max => { await wait(300); for (let t = 300; t < max; t += 100) { if (!document.getAnimations().some(a => a.playState === 'running' && a.effect?.getTiming?.().iterations !== Infinity)) return; await wait(100); } };
  const moved = [], silent = [], url = location.href;
  // What to click is listed once, by panel and label; each is found again before its click (a switch redraws its panel).
  const todo = panels().flatMap((p, i) => [...new Set(controls(p).map(label))].filter(Boolean).map(l => [i, l]));
  for (const [i, l] of todo) {
    // Found again by its label before each click: a row's button is drawn anew when its row opens.
    const find = lab => { const q = panels()[i]; return q && [...q.querySelectorAll(CTRL)].find(c => live(c) && !c.matches(SKIP) && label(c) === lab); };
    const b = find(l); if (!b) continue;
    // A row opened is folded again (measured too); a switch gives the choice back to the one that was on.
    const fold = b.hasAttribute('aria-expanded'), was = fold ? null : [...(b.parentElement?.children || [])].find(c => c !== b && on(c));
    const back = was && label(was);
    for (const step of fold ? ['', ' (back)'] : ['']) {
      const el = find(l), p = panels()[i]; if (!el || !p) break;
      el.scrollIntoView({block: 'center'}); await idle(1500);
      const before = rects(); let seen = 0;
      el.dispatchEvent(new MouseEvent('click', {bubbles: true, cancelable: true, view: window}));
      for (let t = 0; t < 500; t += 50) { await wait(50); seen = Math.max(seen, document.getAnimations().filter(a => { const x = a.effect?.target; return x && p.contains(x); }).length); }
      await idle(1200);
      if (location.href !== url) { history.back(); await wait(1500); return 'a control left the page: ' + title(p) + ' [' + l + ']'; }
      const after = new Map(rects().map(([q, t, h]) => [q, [t, h]]));
      const shift = before.filter(([q, t, h]) => after.has(q) && (Math.abs(after.get(q)[0] - t) > 1 || Math.abs(after.get(q)[1] - h) > 1))
        .map(([q, t, h]) => title(q) + ' ' + (after.get(q)[1] !== h ? h + '->' + after.get(q)[1] + ' px tall' : (after.get(q)[0] - t > 0 ? '+' : '') + (after.get(q)[0] - t) + ' px'));
      if (shift.length) moved.push(title(p) + ' [' + l + step + ']: ' + shift.slice(0, 4).join(', '));
      if (!still && !seen) silent.push(title(p) + ' [' + l + step + ']');
    }
    if (back && find(back)) { find(back).dispatchEvent(new MouseEvent('click', {bubbles: true, cancelable: true, view: window})); await idle(1200); }
  }
  window.scrollTo(0, 0); document.querySelector('.layout-page')?.scrollTo?.(0, 0);
  const steady = moved.length ? 'a control inside a panel moved or resized the panels of the page (' + todo.length + ' controls clicked): ' + moved.slice(0, 5).join('; ') : true;
  const fx = silent.length ? 'controls whose click played no effect in their panel within 500 ms (' + todo.length + ' clicked): ' + silent.slice(0, 6).join('; ') : true;
  return ${JSON.stringify(mode)} === 'steady' ? steady : ${JSON.stringify(mode)} === 'fx' ? fx : {steady, fx};
})()`;

/** GOOD: rows open inside a frame of fixed height and grow in, the period switch redraws its bars with their entry. FAULTY: the
 *  matrix grows with its rows and pushes the panel under it (rp-steady-panels), the switch redraws with no effect (fx-every-action). */
const PAGE = bad => `<!doctype html><html><head><meta charset="utf-8"><style>
body{margin:0}.rp-panel{border:1px solid #ccc;margin:8px;padding:8px}.frame{${bad ? '' : 'height:120px;overflow:auto'}}td{height:20px}
@keyframes rp-fx-open{from{opacity:0}to{opacity:1}} @keyframes rp-fx-grow-x{from{transform:scaleX(0)}to{transform:none}}
tr.kid{animation:rp-fx-open .3s backwards} tr.kid.gone{animation:rp-fx-shut .3s forwards} @keyframes rp-fx-shut{to{opacity:0}} .bar{display:block;height:10px;background:#36c;transform-origin:left}
.bar.in{animation:rp-fx-grow-x .4s backwards}</style></head><body><div id="page">
<div class="rp-panel" data-rp-visual="table"><h6 data-rp-title>Matrix</h6><div class="frame"><table><tbody></tbody></table></div></div>
<div class="rp-panel" data-rp-visual="chart"><h6 data-rp-title>Trend</h6><div class="btn-group"><button class="active">Month</button><button>Week</button></div><div class="bars"></div></div>
<div class="rp-panel"><h6 data-rp-title>Below</h6><p>under the matrix</p></div></div><script>
  let open = false; const tb = document.querySelector('tbody');
  const rows = () => { tb.innerHTML = '<tr><td><button aria-expanded="' + open + '">North</button></td><td>12</td></tr>'
    + (open ? [1, 2, 3, 4, 5, 6].map(i => '<tr class="kid"><td>Store ' + i + '</td><td>' + i + '</td></tr>').join('') : '')
    + '<tr><td>South</td><td>9</td></tr>'; tb.querySelector('button').onclick = () => { if (!open) { open = true; return rows(); }
      tb.querySelectorAll('.kid').forEach(k => k.classList.add('gone')); open = false; setTimeout(rows, 300); }; };
  const bars = n => { document.querySelector('.bars').innerHTML = [1, 2, 3].map(i => '<i class="bar${bad ? '' : ' in'}" style="width:' + (i * n) + '%"></i>').join(''); };
  document.querySelectorAll('.btn-group button').forEach((b, i) => b.onclick = () => { document.querySelectorAll('.btn-group button').forEach(x => x.classList.toggle('active', x === b)); bars(i ? 10 : 20); });
  rows(); bars(20);
</script></body></html>`;
export const PANEL_ACTION_SELF_TEST = {good: PAGE(false), faulty: PAGE(true)};
