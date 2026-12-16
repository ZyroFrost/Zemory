#!/usr/bin/env node
// ui_check.mjs - the machine check of the measurable surface rules of Skill_App_Base (installed by Skill_App_Base).
//
// Opens every page of the app at every width in a real browser (Edge/Chrome through the DevTools protocol) and measures the
// rendered page - never a screenshot by eye. Config: ui_check.json at the repo root (or --config <file>):
//   { "url": "http://localhost:5173/" | "file:///.../page.html",
//     "pages": [ { "name": "users", "hash": "users" } | { "name": "access", "click": "#nav [data-to=access]" } ],
//     "widths": [1440, 390],                        // optional, a quick look; left out => the required screens of
//                                                   //   skill app-screens (scripts/screens.mjs), each at its page area
//     "settle_ms": 900,                              // optional: wait after each navigation (animations)
//     "ignore": [".carousel *", "#confetti"],         // optional: selectors never judged
//     "codes": { "U4": { "min_fill": 0.6 } }          // optional: per-code options; "off": true turns one off (say why in the repo)
//   }
// Exit: 0 green · 1 errors (each printed with page, width, element) · 3 not fully checked (no browser / a page did not load).
// Codes (Skill_App_Base › THE CHECKER):
//   U1 page scrolls sideways / a phone widens the layout     U2 an element sticks out of the window (clipped)
//   U3 controls on one row differ in height (> 0.6 px)       U4 dead space: a table or block fills too little of its frame
//   U5 text overlaps text or a chart inside one card          U6 a chart frame is empty (nothing drawn)
//   U7 a scroll area without scrollbar-gutter: stable        U8 a control without a readable label
//   U9 Vietnamese broken into '?' (encoding)               U10 a table column without a labelled resize handle
//   U11 a popover or menu is see-through (F18)              U12 supplied artwork recoloured by filter/blend/opacity (F20)
//   U13 the page header falls to more than one row (F17)    U14 a panel divider stops short of its area's height (F1 6)
import { spawn } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

const args = process.argv.slice(2);
const opt = n => { const i = args.indexOf(n); return i >= 0 ? args[i + 1] : undefined; };
// --self-test: a page that breaks every rule once; the check must catch EVERY code (proves the measure can go red).
const SELF = args.includes("--self-test");
const FAULTY = `<!doctype html><html lang="vi"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width">
<style>body{margin:0;font:14px system-ui}.wide{width:calc(100vw + 40px);height:10px}.row button{height:36px}.row select{height:28px}
.frame{width:900px}.frame table{width:200px}.card{position:relative;width:300px}.chart{width:200px;height:80px}
.scroll{height:60px;overflow-y:auto}.card p{margin:0;line-height:20px}.card p.over{margin-top:-14px}</style></head><body>
<div class="wide">U1+U2</div><div class="row"><button>Lưu</button><select><option>a</option></select></div>
<div class="frame"><table><thead><tr><th>U10</th></tr></thead><tbody><tr><td>U4</td></tr></tbody></table></div>
<div class="card"><p>Dòng một chữ dài</p><p class="over">Dòng hai đè lên</p></div>
<div class="chart"></div><div class="scroll">${"x<br>".repeat(20)}</div><button></button><p>Th?ng k?</p>
<div role="menu" style="background:rgba(255,255,255,.6);width:120px">Mục U11</div>
<img alt="U12" style="filter:grayscale(1);width:20px;height:20px" src="data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg'/%3E">
<header style="width:200px"><span style="display:inline-block;width:150px">Tiêu đề U13</span><span style="display:inline-block;width:150px">Nút</span></header>
<div style="height:200px;position:relative;width:300px"><div role="separator" aria-orientation="vertical" aria-label="U14" style="height:80px;width:4px;background:#999"></div></div></body></html>`;
let cfgPath = opt("--config") || "ui_check.json";
if (SELF) { const d = mkdtempSync(path.join(tmpdir(), "_scratch_uicheck-self-")); writeFileSync(path.join(d, "f.html"), FAULTY);
  cfgPath = path.join(d, "c.json"); writeFileSync(cfgPath, JSON.stringify({ url: "file:///" + path.join(d, "f.html").replace(/\\/g, "/"),
    pages: [{ name: "faulty" }], widths: [1100], settle_ms: 100 })); process.on("exit", () => { try { rmSync(d, { recursive: true, force: true }); } catch {} }); }
if (!existsSync(cfgPath)) { console.error(`[ui-check] no ${cfgPath} - see Skill_App_Base › THE CHECKER`); process.exit(3); }
const cfg = JSON.parse(readFileSync(cfgPath, "utf8"));
// the sizes: a hand list (--widths or the config) is a quick look; else the required screens of skill app-screens (Rule_Gate_78)
const handList = (opt("--widths") || "").split(",").filter(Boolean).map(Number);
const byWidth = (w) => ({ id: String(w), w, h: w <= 768 ? 844 : 900, phone: w <= 768 });
let SIZES = handList.length ? handList.map(byWidth) : cfg.widths ? cfg.widths.map(byWidth) : null;
if (!SIZES) {
  try {
    const s = await import(new URL("./screens.mjs", import.meta.url));
    SIZES = s.REQUIRED_SCREENS.map((x) => ({ id: x.id, w: x.view[0], h: x.view[1], phone: x.kind === "phone" }));
  } catch { SIZES = [1920, 1440, 1100, 900, 390].map(byWidth); }
}
const SETTLE = cfg.settle_ms ?? 900;
const ONLY = opt("--page");
const codeOpt = c => (cfg.codes || {})[c] || {};

function findBrowser() {
  const c = [process.env.UI_CHECK_BROWSER, "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe",
    "C:/Program Files/Microsoft/Edge/Application/msedge.exe", "C:/Program Files/Google/Chrome/Application/chrome.exe",
    "/usr/bin/microsoft-edge", "/usr/bin/google-chrome", "/usr/bin/chromium", "/usr/bin/chromium-browser"];
  return c.find(p => p && existsSync(p));
}
const BROWSER = findBrowser();
if (!BROWSER) { console.error("[ui-check] no Edge/Chrome found (set UI_CHECK_BROWSER) - NOT checked"); process.exit(3); }

const PORT = 9300 + Math.floor(Math.random() * 400);
const profile = mkdtempSync(path.join(tmpdir(), "_scratch_uicheck-"));
// No --hide-scrollbars: a real window has a vertical scrollbar, and `100vw` overflowing by its width is a bug to catch.
const proc = spawn(BROWSER, ["--headless=new", "--disable-gpu", `--remote-debugging-port=${PORT}`,
  `--user-data-dir=${profile}`, "about:blank"], { stdio: "ignore" });
const sleep = ms => new Promise(r => setTimeout(r, ms));
let ws, seq = 0; const waiting = new Map();
const cmd = (method, params = {}) => new Promise((res, rej) => { const i = ++seq; waiting.set(i, { res, rej }); ws.send(JSON.stringify({ id: i, method, params })); });
const ev = async expr => { const r = await cmd("Runtime.evaluate", { expression: expr, returnByValue: true, awaitPromise: true });
  if (r.exceptionDetails) throw Error(r.exceptionDetails.exception?.description || "evaluate failed"); return r.result.value; };

// One function runs inside the page and returns every finding for the current page + width.
const MEASURE = (ignore, o) => `(() => {
  const IGN = ${JSON.stringify(ignore)}, O = ${JSON.stringify(o)};
  const W = window.innerWidth, H = window.innerHeight, set = ${"${W_SET}"};
  const out = [], seen = new Set();
  const ign = e => IGN.some(s => { try { return e.closest(s); } catch { return false; } });
  const vis = e => { const s = getComputedStyle(e); if (s.display === 'none' || s.visibility === 'hidden' || +s.opacity === 0) return false;
    const b = e.getBoundingClientRect(); return b.width > 0 && b.height > 0; };
  const name = e => (e.id ? '#' + e.id : e.tagName.toLowerCase()) + (e.classList.length ? '.' + [...e.classList].slice(0, 2).join('.') : '');
  const add = (code, e, msg) => { const k = code + name(e) + msg; if (seen.has(k)) return; seen.add(k); out.push({ code, el: e ? name(e) : '', msg }); };
  const doc = document.documentElement;
  // U1 - sideways scroll, and a phone that widened its layout to fit something too wide.
  if (doc.scrollWidth - doc.clientWidth > 0) add('U1', doc, 'page scrolls sideways by ' + (doc.scrollWidth - doc.clientWidth) + 'px');
  if (W > set + 0.5) add('U1', doc, 'layout widened to ' + W + 'px on a ' + set + 'px screen');
  const all = [...document.querySelectorAll('body *')].filter(e => !ign(e) && vis(e));
  const scrollParent = e => { for (let p = e.parentElement; p && p !== document.body; p = p.parentElement) {
    const s = getComputedStyle(p); if (/(auto|scroll|hidden|clip)/.test(s.overflowX)) return p; } return null; };
  const fixedOverlay = e => { const s = getComputedStyle(e); return (s.position === 'fixed' || s.position === 'absolute') && s.pointerEvents === 'none'; };
  // U2 - clipped at the window edge (not inside a frame that scrolls or clips it on purpose).
  for (const e of all) { if (fixedOverlay(e)) continue; const b = e.getBoundingClientRect();
    if ((b.right > set + 1 || b.left < -1) && !scrollParent(e)) {
      const p = e.parentElement && e.parentElement.getBoundingClientRect();
      if (!(p && (p.right > set + 1 || p.left < -1) && e.parentElement !== document.body && !scrollParent(e.parentElement)))
        add('U2', e, 'sticks out of the window: left ' + Math.round(b.left) + ' right ' + Math.round(b.right) + ' (window ' + set + ')'); } }
  // U3 - controls on one row: same height.
  const ctl = all.filter(e => e.matches('button,select,input:not([type=checkbox]):not([type=radio]):not([type=range]),[role=button],.btn'))
    .filter(e => !e.closest('[role=dialog]:not([open]), dialog:not([open])'));
  const rows = new Map();
  for (const e of ctl) { const b = e.getBoundingClientRect(); const row = e.parentElement;
    const k = row; if (!rows.has(k)) rows.set(k, []); rows.get(k).push({ e, h: b.height, mid: b.top + b.height / 2 }); }
  for (const [row, list] of rows) { if (list.length < 2) continue;
    const line = list.filter(x => Math.abs(x.mid - list[0].mid) < 12); if (line.length < 2) continue;
    const hs = line.map(x => x.h), d = Math.max(...hs) - Math.min(...hs);
    if (d > 0.6) add('U3', row, 'controls on one row: heights ' + hs.map(h => Math.round(h * 10) / 10).join(' / ')); }
  // U4 - dead space: a table, or the only block of a frame, filling too little of its frame's width.
  // U10 - every visible table column has a labelled resize handle (app QA also tests a real drag and restore).
  // (v41, Audit 11/11) on a phone (768 px and less) the frame hides the handles on purpose - a drag on a narrow touch screen
  // fights the table's own scroll - so the rule holds from a tablet up
  for (const table of innerWidth <= 768 ? [] : all.filter(e => e.tagName === 'TABLE')) {
    const head = table.tHead;
    if (!head || !head.rows.length || getComputedStyle(head).display === 'none') continue;
    for (const th of head.rows[0].cells) {
      const handle = th.querySelector('[role="separator"][aria-orientation="vertical"]');
      if (!handle || !vis(handle) || !(handle.getAttribute('aria-label') || handle.getAttribute('title')))
        add('U10', th, 'table column has no visible, labelled resize handle');
    }
  }
  const minFill = O.U4?.min_fill ?? 0.6;
  for (const t of all.filter(e => e.tagName === 'TABLE')) { const f = t.parentElement; if (!f) continue;
    const fw = f.clientWidth - parseFloat(getComputedStyle(f).paddingLeft) - parseFloat(getComputedStyle(f).paddingRight);
    const tw = t.getBoundingClientRect().width; if (fw > 200 && tw / fw < minFill)
      add('U4', t, 'table fills ' + Math.round(100 * tw / fw) + '% of its frame (' + Math.round(tw) + ' of ' + Math.round(fw) + 'px)'); }
  // U5 - text over text, or text over a drawing (chart >= 60x30), inside the page flow. Not judged: icons (small svg), a label
  // placed on a chart on purpose (position absolute/fixed - the centre of a ring), the two parts of one control.
  const textLeaf = e => e.childElementCount === 0 && e.textContent.trim().length > 1 && !e.closest('svg');
  const drawing = e => e.matches('svg,canvas') && (r => r.width >= 60 && r.height >= 30)(e.getBoundingClientRect());
  // placed on purpose: the element, or a wrapper of it below the box both share, is absolute/fixed (a label in a ring's centre)
  const placed = (e, other) => { for (let p = e; p && p !== document.body && !p.contains(other); p = p.parentElement)
    if (/^(absolute|fixed)$/.test(getComputedStyle(p).position)) return true; return false; };
  // onScreen: the part of an element left on screen once every frame that cuts its content has clipped it (rows still below the
  // edge of a scrolling card are not on screen, so they cannot cover the pager under that card); null = nothing left
  const onScreen = e => { const r = e.getBoundingClientRect(); let l = r.left, t = r.top, rt = r.right, b = r.bottom;
    for (let p = e.parentElement; p && p !== document.body; p = p.parentElement) {
      const s = getComputedStyle(p); if (s.overflowX === 'visible' && s.overflowY === 'visible') continue; const q = p.getBoundingClientRect();
      l = Math.max(l, q.left); t = Math.max(t, q.top); rt = Math.min(rt, q.right); b = Math.min(b, q.bottom); }
    return rt - l > 1 && b - t > 1 ? {left: l, top: t, right: rt, bottom: b, width: rt - l, height: b - t} : null; };
  const leaves = all.filter(e => (textLeaf(e) || drawing(e)) && onScreen(e));  for (let i = 0; i < leaves.length; i++) for (let j = i + 1; j < leaves.length; j++) {
    const a = leaves[i], b = leaves[j]; if (a.contains(b) || b.contains(a)) continue;
    if (drawing(a) && drawing(b)) continue;
    if (placed(a, b) || placed(b, a)) continue;
    if (a.closest('button,label,select,a') && a.closest('button,label,select,a') === b.closest('button,label,select,a')) continue;
    const ra = onScreen(a), rb = onScreen(b);
    const x = Math.min(ra.right, rb.right) - Math.max(ra.left, rb.left), y = Math.min(ra.bottom, rb.bottom) - Math.max(ra.top, rb.top);
    if (x > 4 && y > 4 && x * y > 0.15 * Math.min(ra.width * ra.height, rb.width * rb.height)) add('U5', a, 'overlaps ' + name(b)); }
  // U6 - an empty chart: a chart frame with nothing drawn in it.
  for (const c of all.filter(e => /chart|bars|spark|donut|ring|graph/.test(e.className && e.className.baseVal !== undefined ? e.className.baseVal : e.className))) {
    const b = c.getBoundingClientRect(); if (b.height < 40 || b.width < 80) continue;
    const drawn = [...c.querySelectorAll('rect,path,circle,polyline,line,i,span,div,canvas')].filter(x => { const r = x.getBoundingClientRect();
      return r.height > 2 && r.width > 1 && !/^\\s*\\d*\\s*[a-zA-Z]*\\s*$/.test(x.textContent || '') || x.tagName !== 'SPAN'; })
      .filter(x => { const r = x.getBoundingClientRect(); return r.height > 2 && r.width > 1; });
    if (drawn.length === 0) add('U6', c, 'chart frame ' + Math.round(b.width) + 'x' + Math.round(b.height) + ' has nothing drawn'); }
  // U7 - scroll areas keep a stable scrollbar gutter.
  for (const e of all) { const s = getComputedStyle(e); if (!/(auto|scroll)/.test(s.overflowY) || e.scrollHeight <= e.clientHeight + 1) continue;
    if (s.scrollbarGutter !== 'stable' && s.scrollbarGutter !== 'stable both-edges') add('U7', e, 'scroll area without scrollbar-gutter: stable'); }
  // U8 - every control has a readable label.
  for (const e of ctl.concat(all.filter(e => e.matches('a[href]')))) {
    const label = (e.getAttribute('aria-label') || e.getAttribute('title') || e.getAttribute('placeholder') || e.textContent || '').trim()
      || (e.labels && e.labels[0] && e.labels[0].textContent.trim()) || (e.querySelector('img[alt]') || {}).alt;
    if (!label) add('U8', e, 'control without a readable label'); }
  // U9 - Vietnamese broken into '?': a '?' inside a word, or a '?' shown alone as a value.
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  for (let n; (n = walker.nextNode());) { const t = n.nodeValue; const p = n.parentElement; if (!p || !vis(p) || ign(p)) continue;
    if (/[A-Za-zÀ-ỹ]\\?[A-Za-zÀ-ỹ]/.test(t) || /^\\s*\\?\\s*$/.test(t)) add('U9', p, 'broken text: "' + t.trim().slice(0, 30) + '"'); }
  // U11 (F18) - a popover or a menu is opaque: its own background has no transparency.
  const alpha = c => { const m = /rgba?\\(([^)]+)\\)/.exec(c || ''); if (!m) return c === 'transparent' ? 0 : 1; const p = m[1].split(/[ ,/]+/).filter(Boolean); return p.length > 3 ? parseFloat(p[3]) : 1; };
  for (const e of all.filter(e => e.matches('[role=menu],[role=listbox],[popover],.popover,.dropdown-menu'))) {
    const s = getComputedStyle(e); if (alpha(s.backgroundColor) < 0.99 && s.backgroundImage === 'none') add('U11', e, 'popover or menu is see-through: background ' + s.backgroundColor); }
  // U12 (F20) - supplied artwork keeps its colours: no filter, blend mode or opacity on the picture itself.
  for (const e of all.filter(e => e.tagName === 'IMG')) { const s = getComputedStyle(e);
    if (s.filter !== 'none' || s.mixBlendMode !== 'normal' || parseFloat(s.opacity) < 1) add('U12', e, 'artwork recoloured: filter ' + s.filter + ', blend ' + s.mixBlendMode + ', opacity ' + s.opacity); }
  // U13 (F17) - the page header stays on ONE row: its visible children share one line.
  for (const hd of all.filter(e => e.matches('header,[role=banner],.navbar,.topbar'))) {
    const kids = [...hd.children].filter(vis).map(k => k.getBoundingClientRect()); if (kids.length < 2) continue;
    const mids = kids.map(b => b.top + b.height / 2), h = Math.min(...kids.map(b => b.height));
    if (Math.max(...mids) - Math.min(...mids) > h * 0.75) add('U13', hd, 'header falls to more than one row'); }
  // U14 (F1 6) - a seam between panels runs the whole area: a standing seam its area's height, a lying one its width.
  // Seams: .seam, [data-seam], [role=separator] (not a table column handle); a repo adds its own with codes.U14.selector.
  const seamSel = '.seam,[data-seam],[role=separator]' + (O.U14 && O.U14.selector ? ',' + O.U14.selector : '');
  for (const sp of all.filter(e => e.matches(seamSel) && !e.closest('th'))) { const par = sp.parentElement; if (!par) continue;
    const ps = getComputedStyle(par), a = par.getBoundingClientRect(), b = sp.getBoundingClientRect();
    const standing = b.height >= b.width;
    const room = standing ? a.height - parseFloat(ps.paddingTop) - parseFloat(ps.paddingBottom) - parseFloat(ps.borderTopWidth) - parseFloat(ps.borderBottomWidth)
                          : a.width - parseFloat(ps.paddingLeft) - parseFloat(ps.paddingRight) - parseFloat(ps.borderLeftWidth) - parseFloat(ps.borderRightWidth);
    const len = standing ? b.height : b.width;
    if (room - len > 4) add('U14', sp, 'seam stops short: ' + Math.round(len) + ' of ' + Math.round(room) + 'px of its area'); }
  return out;
})()`;

let code = 0;
const findings = [];
try {
  let tabs; for (let i = 0; i < 60; i++) { try { tabs = await (await fetch(`http://localhost:${PORT}/json`)).json(); break; } catch { await sleep(250); } }
  if (!tabs) throw Object.assign(Error("browser did not open its DevTools port"), { notChecked: true });
  ws = new WebSocket(tabs.find(t => t.type === "page").webSocketDebuggerUrl);
  await new Promise((r, j) => { ws.onopen = r; ws.onerror = j; });
  ws.onmessage = e => { const m = JSON.parse(e.data); if (m.id && waiting.has(m.id)) { const p = waiting.get(m.id); waiting.delete(m.id);
    m.error ? p.rej(Error(JSON.stringify(m.error))) : p.res(m.result); } };
  await cmd("Page.enable"); await cmd("Runtime.enable");
  const pages = (cfg.pages || [{ name: "start" }]).filter(p => !ONLY || p.name === ONLY);
  for (const S of SIZES) {
    const w = S.w, phone = S.phone;
    await cmd("Emulation.setDeviceMetricsOverride", { width: w, height: S.h, deviceScaleFactor: 1, mobile: phone });
    await cmd("Page.navigate", { url: cfg.url }); await sleep(SETTLE + 600);
    for (const p of pages) {
      if (p.hash !== undefined) await ev(`location.hash = ${JSON.stringify(p.hash)}`);
      if (p.click) await ev(`(document.querySelector(${JSON.stringify(p.click)}) || {click(){ throw Error('no ' + ${JSON.stringify(p.click)}) }}).click()`);
      await sleep(SETTLE);
      const list = await ev(MEASURE(cfg.ignore || [], cfg.codes || {}).replace("${W_SET}", String(w)));
      for (const f of list) { if (codeOpt(f.code).off) continue; findings.push({ page: p.name, width: S.id === String(w) ? w : S.id + " " + w + "x" + S.h, ...f }); }
    }
  }
} catch (e) { console.error("[ui-check] NOT fully checked:", e.message); code = 3; }
finally { try { ws && ws.close(); } catch {} proc.kill(); await sleep(300); try { rmSync(profile, { recursive: true, force: true }); } catch {} }

const byCode = {};
for (const f of findings) { (byCode[f.code] = byCode[f.code] || []).push(f); console.log(`  [${f.code}] ${f.page} @${f.width}  ${f.el}  ${f.msg}`); }
const summary = Object.entries(byCode).map(([c, l]) => `${c}:${l.length}`).join(" ");
if (SELF && code !== 3) {
  const want = ["U1", "U2", "U3", "U4", "U5", "U6", "U7", "U8", "U9", "U10", "U11", "U12", "U13", "U14"], missed = want.filter(c => !byCode[c]);
  console.log(`\n[ui-check] self-test: ${missed.length ? "BROKEN - not caught: " + missed.join(" ") : "OK - every code caught on the faulty page"}`);
  process.exit(missed.length ? 1 : 0);
}
if (code !== 3) code = findings.length ? 1 : 0;
console.log(`\n[ui-check] ${code === 0 ? "GREEN" : code === 3 ? "NOT CHECKED (3)" : "RED"}: ${findings.length} finding(s)${summary ? " - " + summary : ""}`);
process.exit(code);
