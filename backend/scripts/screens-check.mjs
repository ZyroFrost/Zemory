// screens-check.mjs - zemory's own screen check: every page and every sub tab of the cockpit, on the required screens of the
// shared list (scripts/screens.mjs, skill app-screens) PLUS the optional screens of that list zemory is used on: 4:3 monitors
// and an open foldable phone. Sizes come from the list by id; this file only picks which ids. zemory does not wear the Sneat
// frame, so its layout rule is its own (fluid columns, container queries), not the canvas of skill app-sneat §7.
//
//   node backend/scripts/screens-check.mjs [--url http://127.0.0.1:4444/] [--only F1,D10] [--pages chat,home]
//
// What it measures, on each stop (a screen x a page x a sub tab), in a real headless Edge/Chrome over CDP:
//   OVERLAP  text drawn over other text - every element's own text boxes, cut by every frame that clips them (itself included);
//            text hidden in a closed <details> or by visibility/opacity is not judged
//   SIDEWAYS the page itself scrolls sideways
//   CUT      on the Chat page, with the seams dragged as far as a large window lets them: a talk that leaves its card, or has too little room
// Exit: 0 green · 1 findings (each printed with screen, page, tab and both elements) · 3 not checked (no browser / no app).
import { spawn } from "node:child_process";
import { existsSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { REQUIRED_SCREENS, SCREENS } from "../../scripts/screens.mjs";

// the optional screens of the shared list zemory is used on
const OWN_IDS = ["D10", "D11", "F1", "F2"];
const PAGES = ["home", "system", "recall", "chat", "projects", "gmem", "harness", "sync", "accounts"];
// what a page is switched with, when it is not a row of tabs: the Chat page has the company and the talk
const TABS = { chat: "#rmSeg [data-view]" };

const args = process.argv.slice(2);
const opt = (n) => { const i = args.indexOf(n); return i >= 0 ? args[i + 1] : undefined; };
const URL0 = opt("--url") || "http://127.0.0.1:4444/";
const ONLY = opt("--only") ? opt("--only").split(",") : null;
const WANT = opt("--pages") ? opt("--pages").split(",") : PAGES;
const odd = WANT.filter((p) => !PAGES.includes(p));
if (odd.length) { console.error(`[screens-check] no such page: ${odd.join(", ")} - NOT checked`); process.exit(3); }
const lost = (ONLY || []).filter((id) => !SCREENS.some((s) => s.id === id));
if (lost.length) { console.error(`[screens-check] no such screen: ${lost.join(", ")} - NOT checked`); process.exit(3); }
const picked = ONLY ? SCREENS.filter((s) => ONLY.includes(s.id)) : [...REQUIRED_SCREENS, ...SCREENS.filter((s) => OWN_IDS.includes(s.id) && !REQUIRED_SCREENS.includes(s))];
if (OWN_IDS.some((id) => !SCREENS.some((s) => s.id === id))) { console.error("[screens-check] an id of OWN_IDS is not in scripts/screens.mjs - NOT checked"); process.exit(3); }
const SIZES = picked.map((s) => [s.id, s.name, s.view[0], s.view[1], s.kind === "phone"]);

const BROWSER = [process.env.UI_CHECK_BROWSER, "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe",
  "C:/Program Files/Microsoft/Edge/Application/msedge.exe", "C:/Program Files/Google/Chrome/Application/chrome.exe",
  "/usr/bin/microsoft-edge", "/usr/bin/google-chrome", "/usr/bin/chromium"].find((p) => p && existsSync(p));
if (!BROWSER) { console.error("[screens-check] no Edge/Chrome found (set UI_CHECK_BROWSER) - NOT checked"); process.exit(3); }
try { await fetch(URL0, { signal: AbortSignal.timeout(5000) }); } catch { console.error(`[screens-check] the app does not answer at ${URL0} - NOT checked`); process.exit(3); }

const PORT = 9500 + Math.floor(Math.random() * 300);
const profile = mkdtempSync(path.join(tmpdir(), "_scratch_screens-check-"));
const edge = spawn(BROWSER, ["--headless=new", "--disable-gpu", `--remote-debugging-port=${PORT}`, `--user-data-dir=${profile}`, "about:blank"], { stdio: "ignore" });
const cleanup = () => { try { edge.kill(); } catch { /* gone */ } try { rmSync(profile, { recursive: true, force: true }); } catch { /* held */ } };
process.on("exit", cleanup);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

let target;
for (let i = 0; i < 120 && !target; i++) {
  try { target = (await (await fetch(`http://127.0.0.1:${PORT}/json`)).json()).find((x) => x.type === "page"); } catch { /* not up yet */ }
  if (!target) await sleep(250);
}
if (!target) { console.error("[screens-check] the browser did not open its DevTools port - NOT checked"); process.exit(3); }
const ws = new WebSocket(target.webSocketDebuggerUrl);
await new Promise((r, j) => { ws.addEventListener("open", r); ws.addEventListener("error", j); });
let seq = 0; const waiting = new Map();
ws.addEventListener("message", (e) => { const m = JSON.parse(e.data); if (m.id && waiting.has(m.id)) { waiting.get(m.id)(m); waiting.delete(m.id); } });
const cmd = (method, params = {}) => new Promise((res, rej) => { const i = ++seq;
  const t = setTimeout(() => { waiting.delete(i); rej(new Error(`${method} did not answer in 30 s`)); }, 30000);
  waiting.set(i, (m) => { clearTimeout(t); res(m); }); ws.send(JSON.stringify({ id: i, method, params })); });
const ev = async (x) => (await cmd("Runtime.evaluate", { expression: x, returnByValue: true, awaitPromise: true })).result?.result?.value;

const MEASURE = `(() => {
  const vis = e => e.checkVisibility({ contentVisibilityAuto: true, visibilityProperty: true, opacityProperty: true }) && e.getClientRects().length;
  const own = e => [...e.childNodes].some(n => n.nodeType === 3 && n.nodeValue.trim());
  const root = document.querySelector('.screen.on') || document.body;
  const els = [...root.querySelectorAll('*'), ...document.querySelectorAll('.side *, .top *')].filter(e => own(e) && vis(e));
  const clip = e => { let r = { l: -1e9, t: -1e9, r: 1e9, b: 1e9 };
    for (let p = e; p && p !== document.body; p = p.parentElement) { const s = getComputedStyle(p);
      if (s.overflowX !== 'visible' || s.overflowY !== 'visible') { const q = p.getBoundingClientRect();
        r = { l: Math.max(r.l, q.left), t: Math.max(r.t, q.top), r: Math.min(r.r, q.right), b: Math.min(r.b, q.bottom) }; } }
    return r; };
  const boxes = [];
  for (const e of els) { const c = clip(e);
    for (const n of e.childNodes) { if (n.nodeType !== 3 || !n.nodeValue.trim()) continue; const g = document.createRange(); g.selectNodeContents(n);
      for (const q of g.getClientRects()) { const x = { e, l: Math.max(q.left, c.l), t: Math.max(q.top, c.t), r: Math.min(q.right, c.r), b: Math.min(q.bottom, c.b) };
        if (x.r - x.l > 2 && x.b - x.t > 2) boxes.push(x); } } }
  const one = e => e.id ? '#' + e.id : (typeof e.className === 'string' && e.className.trim() ? '.' + e.className.trim().split(/\\s+/)[0] : e.tagName.toLowerCase());
  const name = e => { const c = []; for (let p = e, i = 0; p && i < 4; p = p.parentElement, i++) c.push(one(p)); return c.reverse().join('>') + ' "' + e.textContent.trim().slice(0, 24) + '"'; };
  const out = new Set();
  for (let i = 0; i < boxes.length; i++) for (let j = i + 1; j < boxes.length; j++) { const a = boxes[i], b = boxes[j]; if (a.e === b.e) continue;
    const w = Math.min(a.r, b.r) - Math.max(a.l, b.l), h = Math.min(a.b, b.b) - Math.max(a.t, b.t);
    if (w > 3 && h > 3) out.add('OVERLAP ' + name(a.e) + ' x ' + name(b.e)); }
  const se = document.scrollingElement; if (se.scrollWidth > innerWidth + 1) out.add('SIDEWAYS the page is ' + se.scrollWidth + ' px wide in a ' + innerWidth + ' px window');
  return [...out].slice(0, 8);
})()`;

// the widths a large window left behind, and a talk open: what a smaller window makes of them
const DRAGGED = `(async () => { const q = s => document.querySelector(s), set = v => { q('.rm-grid').style.setProperty('--rooms', v); q('.rm-stage').style.setProperty('--rmchat', v); };
  set('2000px'); q('.rm-side .rm-row')?.click(); await new Promise(r => setTimeout(r, 600));
  const m = q('.rm-mid').getBoundingClientRect(), l = [...document.querySelectorAll('.rp')].map(e => e.getBoundingClientRect()).filter(r => r.width), out = [];
  if (!l.length) out.push('LOST no talk is open');
  for (const r of l) { if (r.left < m.left - 1 || r.right > m.right + 1 || r.bottom > m.bottom + 1) out.push('CUT a talk from ' + Math.round(r.left) + ' to ' + Math.round(r.right) + ' px in a card from ' + Math.round(m.left) + ' to ' + Math.round(m.right));
    if (r.width < 280) out.push('CUT a talk is ' + Math.round(r.width) + ' px wide'); }
  set(''); return out; })()`;

let found = 0;
const started = Date.now();
for (const [id, nm, w, h, phone] of SIZES) {
  await cmd("Emulation.setDeviceMetricsOverride", { width: w, height: h, deviceScaleFactor: 1, mobile: phone });
  await cmd("Page.navigate", { url: URL0 }); await sleep(3500);
  for (const p of WANT) {
    const sel = TABS[p] || ".screen.on .tabs button";
    await ev(`document.querySelector('.nav a[data-s=${p}]')?.click()`); await sleep(1500);
    const tabs = (await ev(`document.querySelectorAll('${sel}').length`)) || 0;
    for (let i = 0; i < Math.max(1, tabs); i++) {
      let tab = "";
      if (tabs) { tab = await ev(`(() => { const b = document.querySelectorAll('${sel}')[${i}]; b?.click(); return (b?.textContent || '').trim().slice(0, 20); })()`); await sleep(1200); }
      const f = (await ev(MEASURE)) || ["LOST the measure gave no answer"];
      if (p === "chat") f.push(...((await ev(DRAGGED)) || ["LOST the dragged seams gave no answer"]));
      const on = await ev("document.querySelector('.screen.on')?.dataset.s");
      if (on !== p) f.push(`LOST the page on screen is ${on}`); // a page that jumped away is never counted as measured
      if (f.length) { found += f.length; console.log(`${id} ${w}x${h} (${nm}) · ${p}${tab ? " › " + tab : ""}`); for (const x of f) console.log("    " + x); }
    }
  }
  console.log(`-- ${id} done`);
}
ws.close();
console.log(`[screens-check] ${found ? "RED" : "GREEN"}: ${found} finding(s) on ${SIZES.length} screen(s) in ${Math.round((Date.now() - started) / 1000)} s`);
process.exit(found ? 1 : 0);
