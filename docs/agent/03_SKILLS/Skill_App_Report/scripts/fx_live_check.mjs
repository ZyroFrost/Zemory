// fx_live_check.mjs - skill app-report: the entry effects of a report page measured while they run, with motion on. The fx-*
// RULES of report_layout_check.mjs read whether an element carries an effect, never whether it plays when the reader sees it;
// three faults of 05/12 passed them (effects played at load out of sight, the enlarged view played none, new figures jumped).
// The repo's browser test calls fxLive on every report page at EVERY required screen of scripts/screens.mjs (REQUIRED_SCREENS,
// Rule_Gate_76 v10): the page is loaded again with a watcher installed before its scripts, measured, and loaded once more at the
// end so the checks after this one find it as before. Every finding names the page and the visual. Source: Dashboard 06/12.
// (v62) rp-steady-panels and fx-every-action click every control of every panel: scripts/panel_action_check.mjs, run last on desktop.
import {PANEL_ACTIONS} from './panel_action_check.mjs';

const MOTION = [{name: 'prefers-reduced-motion', value: 'no-preference'}];

// Records every top-level card of #page that ever runs an animation, itself or inside (the frame's g-stag; its g-fill, which after
// a skeleton fills the inside of a card that stays; the app's rise).
const WATCH = `window.__fxMoved = new WeakSet(); window.__fxCards = new Set();
  const fxCardOf = e => { let c = e && e.closest && e.closest('#page .card, #page .nav-align-top'); while (c && c.parentElement && c.parentElement.closest('.card')) c = c.parentElement.closest('.card'); return c; };
  // An animation that starts anywhere in a card counts, caught by its event: a poll missed a 0.7 s rise on a loaded machine.
  // ... and the report panel it runs in (__fxPlayed, emptied before a step that should play something), and every panel that was
  // ever in view (__fxSeen): one seen while the page was still drawing, then pushed down by the panels above it, played rightly.
  window.__fxPlayed = new WeakSet(); window.__fxSeen = new WeakSet();
  window.__fxOutOfSight = new WeakSet();
  // A panel whose animation starts while it stands outside the window played its entry out of sight - the fault fx-on-view names,
  // read at the moment it happens (06/12: judging by where the panel stood later flagged OPS_05 By AM, drawn in view then pushed down).
  // A held animation (paused, delay 0) fires animationstart too, at its time 0: only one that runs counts as played.
  addEventListener('animationstart', e => { if (e.target.nodeType !== 1 || getComputedStyle(e.target).animationPlayState.split(',').every(s => s.trim() === 'paused')) return;
    const c = fxCardOf(e.target); if (c) window.__fxMoved.add(c); const p = e.target.closest && e.target.closest('.rp-panel');
    if (p) { window.__fxPlayed.add(p); const r = p.getBoundingClientRect(); if (r.top >= innerHeight || r.bottom <= 0) window.__fxOutOfSight.add(p); } }, true);
  const io = new IntersectionObserver(es => es.forEach(x => { if (x.isIntersecting) window.__fxSeen.add(x.target); }), {threshold: 0.05}), watched = new WeakSet();
  // ... and, at each poll, a card whose animation runs past its time 0: one held at 0 and let go later fires no second event.
  setInterval(() => { for (const c of document.querySelectorAll('#page .card, #page .nav-align-top')) if (!(c.parentElement && c.parentElement.closest('.card'))) { window.__fxCards.add(c);
      if (c.getAnimations({subtree: true}).some(a => a.playState === 'running' && a.currentTime > 0)) window.__fxMoved.add(c); }
    for (const p of document.querySelectorAll('.rp-panel')) if (!watched.has(p)) { watched.add(p); io.observe(p); } }, 100);`;

const NAME = `const name = v => ((v.querySelector('[data-rp-title], .card-title, .kpi-title') || {}).textContent || v.dataset.rpVisual || 'a visual').trim().slice(0, 40);
  const animated = v => [...v.querySelectorAll('*')].some(e => !e.closest('.card-header') && getComputedStyle(e).animationName !== 'none');
  const running = v => v.getAnimations({subtree: true}).filter(a => a.playState === 'running').length;
  const wait = ms => new Promise(r => setTimeout(r, ms));
  // Waits until no effect runs (a looping one aside), at least min ms and at most max: the fixed waits it replaced stood the
  // whole of max on every page at every screen (06/12: the gate ran fx at 7 screens, 115 pages - hours of idle waits).
  const idle = async (max, min = 500) => { await wait(min); for (let t = min; t < max; t += 100) { if (!document.getAnimations().some(a => a.playState === 'running' && a.effect?.getTiming?.().iterations !== Infinity)) return; await wait(100); } };
  // Played within a second (a heavy table takes a few hundred ms to draw its new rows): its animation started, or still runs.
  const playedSoon = async v => { for (let t = 0; t < 1000; t += 100) { if (window.__fxPlayed.has(v) || running(v)) return true; await wait(100); } return false; };`;

// fx-on-view: a panel below the window holds its effects until it is seen, and plays them when scrolled to.
const ON_VIEW = `(async () => { ${NAME}
  const below = [...document.querySelectorAll('.rp-panel')].filter(p => p.getBoundingClientRect().top > innerHeight + 40 && animated(p));
  const early = [...document.querySelectorAll('.rp-panel')].filter(p => window.__fxOutOfSight.has(p)).map(name);
  if (early.length) return 'panels below the window play their entry at load, out of sight: ' + early.slice(0, 5).join('; ');
  const last = below.filter(p => p.dataset.rpFx === 'wait').pop(); if (!last) return true;
  window.__fxPlayed = new WeakSet(); last.scrollIntoView({block: 'center'});
  const ok = await playedSoon(last); window.scrollTo(0, 0); document.querySelector('.layout-page')?.scrollTo?.(0, 0);
  return ok ? true : 'a panel scrolled into view plays no entry: ' + name(last); })()`;

// fx-chart-marks: a chart drawn without data-rp-mark is out of the sight of fx-charts.
const CHART_MARKS = `(() => { ${NAME}
  // Every element that draws a figure (a column, a bar, a stacked part, a point, a donut part) carries data-rp-mark: one without
  // it is out of the sight of fx-charts, its entry effect never checked.
  const FIGS = '.rp-col > i, i.rp-part, .bar > i, .bar-track > .bar-fill, .rp-dot, svg.donut circle';
  const bad = [...document.querySelectorAll('[data-rp-visual=chart], [data-rp-visual=donut]')].filter(v => v.getClientRects().length
    && [...v.querySelectorAll(FIGS)].some(e => e.getClientRects().length && !e.hasAttribute('data-rp-mark'))).map(name);
  return bad.length ? 'charts with figures drawn without data-rp-mark (fx-charts cannot see their effect): ' + bad.slice(0, 5).join('; ') : true; })()`;

// fx-card-rise: after a scroll through the page, every card has risen (FX: reveal of the template).
const CARD_RISE = `(async () => { ${NAME}
  const sc = document.querySelector('.layout-page'); for (let y = 0; y < 40000; y += 400) { window.scrollTo(0, y); sc?.scrollTo?.(0, y); await wait(110);
    if (y > document.documentElement.scrollHeight + 400 && (!sc || y > sc.scrollHeight + 400)) break; }
  await idle(900); window.scrollTo(0, 0); sc?.scrollTo?.(0, 0);
  const still = [...window.__fxCards].filter(c => c.isConnected && c.getClientRects().length && !window.__fxMoved.has(c)).map(name);
  const dbg = [...window.__fxCards].filter(c => c.isConnected && c.getClientRects().length && !window.__fxMoved.has(c)).map(c => name(c) + '{' + c.className + '|fx=' + (c.dataset.rpFx || '-') + '|top=' + Math.round(c.getBoundingClientRect().top) + '|anims=' + c.getAnimations({subtree: true}).map(a => a.animationName + ':' + a.playState).join(',') + '}').join(' '); return still.length ? 'cards that never rose into view (FX: reveal): ' + dbg + ' [' + window.__fxCards.size + ' cards seen, reduce=' + matchMedia('(prefers-reduced-motion: reduce)').matches + ', html=' + document.documentElement.className + ']' : true; })()`;

// fx-focus-replay: the enlarged view plays the entry when it opens and again when it closes.
const FOCUS_REPLAY = `(async () => { ${NAME}
  const panel = [...document.querySelectorAll('.rp-panel')].find(p => p.querySelector('.rp-focus-btn') && animated(p));
  if (!panel) return true;
  panel.scrollIntoView({block: 'center'}); await idle(1500);
  // Played within a second of each (the replay waits for the next frame, late on a heavy page: OPS_02 Ops 06/12).
  window.__fxPlayed = new WeakSet(); panel.querySelector('.rp-focus-btn').click(); const open = await playedSoon(panel);
  await idle(1500); window.__fxPlayed = new WeakSet(); window.dispatchEvent(new KeyboardEvent('keydown', {key: 'Escape'})); document.dispatchEvent(new KeyboardEvent('keydown', {key: 'Escape', bubbles: true}));
  const shut = await playedSoon(panel); await idle(800);
  if (panel.classList.contains('rp-focus')) panel.querySelector('.rp-focus-btn').click();
  return open && shut ? true : 'the enlarged view ' + (open ? '' : 'opened ') + (open || shut ? '' : 'and ') + (shut ? '' : 'closed ') + 'with no entry effect: ' + name(panel); })()`;

// fx-update-replay: a cross-filter pick changes the figures of other visuals; each one changed plays its entry again.
const UPDATE_REPLAY = `(async () => { ${NAME}
  // (v61) a mark's length (style) and its value label count as figures: ranked and stacked bars redrawn in place change only those
  const sig = v => [...v.querySelectorAll('[data-rp-value], polyline, polygon, td, .rp-lbl, [data-rp-label], [data-rp-mark]')].map(e => e.matches('[data-rp-mark]') ? (e.getAttribute('data-rp-value') ?? '') + e.style.width + e.style.height : e.getAttribute('data-rp-value') ?? e.getAttribute('points') ?? e.textContent).join('|');
  window.scrollTo(0, 0); document.querySelector('.layout-page')?.scrollTo?.(0, 0); await idle(1500);
  // In view = seen by the page too: a panel that only touches the edge of the window still holds its effects (data-rp-fx=wait,
  // under 5 % in view) and plays them when the reader scrolls to it - its new figures rightly play nothing yet.
  const inView = () => [...document.querySelectorAll('.rp-panel')].filter(v => { const r = v.getBoundingClientRect(); return r.bottom > 0 && r.top < innerHeight && v.dataset.rpFx !== 'wait'; });
  const pt = [...document.querySelectorAll('[data-cf-dim][role=button]')].find(e => { const r = e.getBoundingClientRect(); return r.width > 4 && r.top > 0 && r.bottom < innerHeight; });
  if (!pt) return true;
  const before = new Map(inView().map(v => [v, sig(v)])); window.__fxPlayed = new WeakSet();
  pt.dispatchEvent(new MouseEvent('click', {bubbles: true, cancelable: true, view: window}));
  // A heavy page computes the pick for over a second before it draws (OPS_01 Daily 05/12: the main thread stood 1.35 s): judged
  // once every changed visual has played, or after 4 s.
  // Held is read again after the pick: a panel seen once and then left under 5 % in view is held only when its new figures come.
  const late = () => [...before].filter(([v, s]) => v.isConnected && sig(v) !== s && v.dataset.rpFx !== 'wait' && !window.__fxPlayed.has(v));
  for (let t = 0; t < 4000; t += 100) { await wait(100); if (t >= 600 && !late().length) break; }
  const jumped = late().map(([v]) => name(v));
  await wait(400); window.dispatchEvent(new KeyboardEvent('keydown', {key: 'Escape'})); await idle(800);
  return jumped.length ? 'visuals whose figures changed with no entry effect (a pick on ' + name(pt.closest('[data-rp-visual]')) + '): ' + jumped.slice(0, 5).join('; ') : true; })()`;

// fx-bar-redraw (v61, Dashboard 09/12: ranked bars that never grew again): a horizontal bar redrawn in place - a new length,
// a new value label - grows again, as on its first draw; IC_02 Stores and Violations asked again for the last month, the bars
// changed width in place and never grew (bars replaying 0/3 before the fix, 3/3 after). The check shortens one bar in view by
// half, expects its rp-fx-grow-x to run again within 1.5 s, and puts the length back.
const BAR_REDRAW = `(async () => { ${NAME}
  const grows = m => /rp-fx-grow-x/.test(getComputedStyle(m).animationName);
  const bar = [...document.querySelectorAll('[data-rp-visual] [data-rp-mark]')].find(m => { const r = m.getBoundingClientRect();
    return r.width > 8 && r.top > 0 && r.bottom < innerHeight && grows(m) && /%|px/.test(m.style.width); });
  if (!bar) return true;
  await idle(1500);
  const w = bar.style.width, unit = w.endsWith('%') ? '%' : 'px';
  let played = false; const on = e => { if (e.target === bar && /rp-fx-grow-x/.test(e.animationName)) played = true; };
  addEventListener('animationstart', on, true);
  bar.style.width = (parseFloat(w) / 2) + unit;
  for (let t = 0; t < 1500 && !played; t += 100) { await wait(100); if (bar.getAnimations().some(a => a.playState === 'running' && a.currentTime > 0 && /rp-fx-grow-x/.test(a.animationName))) played = true; }
  removeEventListener('animationstart', on, true); bar.style.width = w; await idle(1200);
  return played ? true : 'a horizontal bar redrawn in place (a new length) does not grow again: ' + name(bar.closest('[data-rp-visual]')); })()`;

export const FX_LIVE_RULES = ['fx-on-view', 'fx-chart-marks', 'fx-card-rise', 'fx-focus-replay', 'fx-update-replay', 'fx-bar-redraw', 'rp-steady-panels', 'fx-every-action'];
/** The page expressions by id, for proving each one red on a page broken on purpose. */
export const FX_LIVE_WATCH = WATCH;
export const FX_LIVE_CHECKS = {'fx-on-view': ON_VIEW, 'fx-chart-marks': CHART_MARKS, 'fx-card-rise': CARD_RISE, 'fx-focus-replay': FOCUS_REPLAY, 'fx-update-replay': UPDATE_REPLAY, 'fx-bar-redraw': BAR_REDRAW,
  'rp-steady-panels': PANEL_ACTIONS('steady'), 'fx-every-action': PANEL_ACTIONS('fx')};

/** Measures the page at `url` (a report page) and pushes one finding per failed check, named `<id> @ <where>: <what>`. `restore`:
 *  false skips loading the page again at the end, for a caller that measures nothing more on it (a reload a page a screen). */
export async function fxLive({cmd, ev, sleep, url, where, findings, desktop, restore = true}) {
  await cmd('Emulation.setEmulatedMedia', {features: MOTION});
  const added = await cmd('Page.addScriptToEvaluateOnNewDocument', {source: WATCH});
  const settle = async () => {
    for (let t = 0; t < 30000; t += 300) { if (await ev(`Boolean(document.querySelector('[data-rp-visual]') && !document.querySelector('.board-state[role=status], [data-loading], .placeholder-glow'))`)) break; await sleep(300); }
    await ev(`new Promise(r => { const t0 = Date.now(); (function w() { if (Date.now() - t0 >= 1200 || (Date.now() - t0 >= 500 && !document.getAnimations().some(a => a.playState === 'running' && a.effect?.getTiming?.().iterations !== Infinity))) r(true); else setTimeout(w, 100); })(); })`, true);
  };
  try {
    await cmd('Page.navigate', {url}); await settle();
    const checks = [['fx-on-view', ON_VIEW], ['fx-chart-marks', CHART_MARKS], ['fx-card-rise', CARD_RISE],
      ...(desktop ? [['fx-focus-replay', FOCUS_REPLAY], ['fx-update-replay', UPDATE_REPLAY], ['fx-bar-redraw', BAR_REDRAW]] : [])];
    for (const [id, expr] of checks) { const t0 = Date.now(); const v = await ev(expr, true); if (process.env.FX_TRACE) console.error(`[fx_live] ${where} ${id} ${Date.now() - t0} ms`); if (v !== true) findings.push(`${id} @ ${where}: ${v}`); }
    // one pass of clicks answers both rules
    if (desktop) { const v = await ev(PANEL_ACTIONS('both'), true); for (const [id, r] of [['rp-steady-panels', v?.steady], ['fx-every-action', v?.fx]]) if (r !== true) findings.push(`${id} @ ${where}: ${r ?? JSON.stringify(v)}`); }
  } finally {
    // (v63) cmd may answer with the whole DevTools reply or with its result alone: a watcher left installed declared
    // fxCardOf again on every later load of the page (an audit repo: 52 errors a run, 0 once removed).
    const id = added?.identifier ?? added?.result?.identifier; if (id) await cmd('Page.removeScriptToEvaluateOnNewDocument', {identifier: id});
    await cmd('Emulation.setEmulatedMedia', {features: []});
    if (restore) { await cmd('Page.navigate', {url}); await settle(); }
  }
}
