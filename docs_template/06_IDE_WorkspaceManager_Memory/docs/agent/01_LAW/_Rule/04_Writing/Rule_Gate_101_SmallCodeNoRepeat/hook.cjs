// Rule_Gate_101_SmallCodeNoRepeat - a source file grown past the line cap, or a block of code written twice, is blocked
// (built 4/12 for the user's "ko có dồn cả cục code vào 1 file nha ... cái nào xài lặp lại thì phải đóng nó thành 1 hàm").
"use strict";
const fs = require("node:fs");
const path = require("node:path");

const CAP = 300;            // lines of one source file
const REPEAT = 8;           // meaningful lines in a row that may not appear twice in one file

const SOURCE = /\.(ts|tsx|js|jsx|mjs|cjs|vue|svelte|py|java|kt|kts|swift|cs|go|rs|rb|php|dart|ps1|psm1|sh)$/i;
// other people's code, built output, generated files and the harness itself are not this repo's source to cut
const EXEMPT = [/(^|\/)(node_modules|dist|dist-[^/]+|build|out|vendor|external|attic|third_party|generated|\.claude|docs\/agent|docs_template|migrations)\//i,
  /\.(min|d|generated|g)\.[a-z]+$/i, /(^|\/)(package-lock|yarn\.lock|pnpm-lock)/i];

const relOf = (root, abs) => path.relative(root, path.resolve(root, abs)).replace(/\\/g, "/");
const inside = (rel) => rel && !rel.startsWith("..") && !path.isAbsolute(rel);
const read = (abs) => { try { return fs.existsSync(abs) ? fs.readFileSync(abs, "utf8") : ""; } catch { return ""; } };
const norm = (l) => l.trim().replace(/\s+/g, " ");

// The file as it will be after the call, the file before it, and the lines the call adds (normalised, not already present).
function after(payload, root) {
  const tool = payload.tool_name || "";
  const ti = payload.tool_input || {};
  const abs = ti.file_path || "";
  if (!abs || !["Write", "Edit", "MultiEdit"].includes(tool)) return null;
  const rel = relOf(root, abs);
  if (!inside(rel)) return null;
  const before = read(path.resolve(root, abs));
  // one line ending for the arithmetic (07/12): the Edit tool sends old_string with LF whatever the file holds, so a CRLF file
  // never contained a text of two lines, the new text was judged as added at the end, and a shorter file looked longer
  const lf = (s) => String(s || "").replace(/\r\n/g, "\n");
  let text = lf(before), added = "", removed = "";
  if (tool === "Write") { text = lf(ti.content); added = text; removed = lf(before); }
  else {
    for (const e of tool === "Edit" ? [ti] : ti.edits || []) {
      const o = lf(e.old_string), n = lf(e.new_string);
      added += "\n" + n; removed += "\n" + o;
      // a function as the replacement (08/12): a string one reads `$\`` `$'` `$&` in the new text as patterns, so a comment holding
      // "$`" made a file of 254 lines count as 368
      text = e.replace_all ? text.split(o).join(n) : (o && text.includes(o) ? text.replace(o, () => n) : text + "\n" + n);
    }
  }
  const seen = new Map();
  for (const l of removed.split(/\r?\n/)) { const k = norm(l); if (k) seen.set(k, (seen.get(k) || 0) + 1); }
  const fresh = new Set();
  for (const l of added.split(/\r?\n/)) {
    const k = norm(l);
    if (!k) continue;
    const c = seen.get(k) || 0;
    if (c > 0) seen.set(k, c - 1); else fresh.add(k);
  }
  return { rel, before, text, fresh };
}

const count = (s) => (s ? s.replace(/\r?\n$/, "").split(/\r?\n/).length : 0);
// a line that carries code: not blank, not a lone bracket, not a comment, not an import
const meaningful = (k) => k.length > 3 && !/^[\])}>;,]*$/.test(k) && !/^(\/\/|#|\*|\/\*|<!--|import |from |using |package )/.test(k);

// The first block of REPEAT meaningful lines that appears twice in the file and touches a line this call adds.
function repeated(text, fresh) {
  const lines = text.split(/\r?\n/).map((l, i) => ({ k: norm(l), no: i + 1 })).filter((x) => meaningful(x.k));
  const where = new Map();
  const touches = (j) => lines.slice(j, j + REPEAT).some((x) => fresh.has(x.k));
  for (let i = 0; i + REPEAT <= lines.length; i++) {
    const win = lines.slice(i, i + REPEAT).map((x) => x.k);
    if (new Set(win).size < 3) continue;                               // a run of near-equal lines (padding, a table), not logic
    const key = win.join("\n");
    const first = where.get(key);
    if (first === undefined) { where.set(key, i); continue; }
    if (first + REPEAT > i) continue;                                  // overlapping itself (a run of equal lines)
    if (touches(i) || touches(first)) return { a: lines[first].no, b: lines[i].no, head: lines[i].k };
  }
  return null;
}

// 04/12: the same block copied into a SECOND file passed - repeats were looked for inside one file only. The new windows (they
// touch a line this call adds) are looked up in the source files beside it: at most 50 files, none over 200 KB, under 250 ms.
function crossRepeated(f, root) {
  const lines = f.text.split(/\r?\n/).map((l) => norm(l)).filter(meaningful);
  const keys = new Set();
  for (let i = 0; i + REPEAT <= lines.length; i++) {
    const win = lines.slice(i, i + REPEAT);
    if (new Set(win).size < 3 || !win.some((k) => f.fresh.has(k))) continue;
    keys.add(win.join("\n"));
  }
  if (!keys.size) return null;
  const self = path.resolve(root, f.rel), dir = path.dirname(self), t0 = Date.now();
  let list = [];
  try { list = fs.readdirSync(dir); } catch { return null; }
  let n = 0;
  for (const name of list) {
    if (n >= 50 || Date.now() - t0 > 250) break;
    const p = path.join(dir, name);
    if (path.resolve(p) === self || !SOURCE.test(name)) continue;
    let st;
    try { st = fs.statSync(p); } catch { continue; }
    if (!st.isFile() || st.size > 200000) continue;
    n++;
    let t = "";
    try { t = fs.readFileSync(p, "utf8"); } catch { continue; }
    const o = t.split(/\r?\n/).map((l, i) => ({ k: norm(l), no: i + 1 })).filter((x) => meaningful(x.k));
    for (let i = 0; i + REPEAT <= o.length; i++) {
      if (keys.has(o.slice(i, i + REPEAT).map((x) => x.k).join("\n"))) return { file: name, no: o[i].no, head: o[i].k };
    }
  }
  return null;
}

function ownRule(root) {
  try {
    const file = path.join(__dirname, path.basename(__dirname) + ".md");
    let lines = fs.readFileSync(file, "utf8").split(/\r?\n/);
    if (lines[0] === "---") lines = lines.slice(lines.indexOf("---", 1) + 1);
    const body = lines.filter((l, i) => i > 0 || l.trim()).slice(0, 30).map((l) => (l.length > 400 ? l.slice(0, 400) + "…" : l));
    return { rel: path.relative(root, file).replace(/\\/g, "/"), text: body.join("\n").trim() };
  } catch {
    return null;
  }
}

function check(payload, root) {
  try {
    const f = after(payload, root);
    if (!f || !SOURCE.test(f.rel) || EXEMPT.some((re) => re.test(f.rel))) return null;
    if (/@generated|<auto-generated|DO NOT EDIT/i.test(f.text.slice(0, 600))) return null;
    const was = count(f.before), now = count(f.text);
    const why = [];
    // a file over the cap may still shrink or keep its size (a fix in place); it may not grow
    if (now > CAP && now > was) {
      why.push(f.rel + " would hold " + now + " lines (cap " + CAP + (was ? ", it had " + was : ", a new file") + "). Split it by what each part does:" +
        " one screen or page per file, the parts it reuses in components, state and effects in hooks, data and device calls in service" +
        " classes, pure helpers in util - then import them.");
    }
    const rep = repeated(f.text, f.fresh);
    if (rep) {
      why.push("the same " + REPEAT + "+ lines of code stand twice in " + f.rel + " (lines " + rep.a + " and " + rep.b + ", starting \"" +
        rep.head.slice(0, 80) + "\"). Make them one function (or component, hook, method) and call it from both places.");
    } else {
      const cross = crossRepeated(f, root);
      if (cross) why.push("the same " + REPEAT + "+ lines of code this call writes into " + f.rel + " already stand in " + cross.file +
        " (line " + cross.no + ", starting \"" + cross.head.slice(0, 80) + "\"). Move them into one shared function (or module) and " +
        "import it in both files.");
    }
    if (!why.length) return null;
    const own = ownRule(root);
    return "BLOCKED (guard layer 1): " + path.basename(__dirname) + " - " + why.join("\n") +
      "\nA file another tool generates carries @generated in its first lines and passes." + (own && own.text ? "\n\nThe rule (" + own.rel + "):\n" + own.text : "");
  } catch {
    return null;
  }
}
module.exports = { check };
