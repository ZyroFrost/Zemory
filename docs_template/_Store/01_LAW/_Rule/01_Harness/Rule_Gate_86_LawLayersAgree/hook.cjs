// Rule_Gate_86_LawLayersAgree - a link a law, frame or skill on HS gains names a living part, judged before it is written (v5,
// the person 06/12: a law blocks at the act; conform found a dead link only after it was on disk). The reading of the link
// sections is zemory's own (law-links.ts linksOf · implementsOf, from its build: HS lives only in zemory). Both directions of
// a link need two files changed, so they stay with conform; only a name HS does not have is blocked here.
"use strict";
const fs = require("node:fs");
const path = require("node:path");

function build(root) {
  for (const start of [__dirname, root]) {
    let d = start;
    for (let i = 0; i < 12 && d; i++) {
      const f = path.join(d, "dist", "docs", "law-links.js");
      if (fs.existsSync(f)) { try { return require(f); } catch { return null; } }
      const up = path.dirname(d);
      if (up === d) break;
      d = up;
    }
  }
  return null;
}

// every part folder name on HS (shelf / layer / chapter / part, four levels at most)
function partsOn(store) {
  const out = new Set();
  const walk = (d, depth) => {
    let es = [];
    try { es = fs.readdirSync(d, { withFileTypes: true }); } catch { return; }
    for (const e of es) {
      if (!e.isDirectory()) continue;
      out.add(e.name);
      if (depth < 4) walk(path.join(d, e.name), depth + 1);
    }
  };
  walk(store, 1);
  return out;
}

// the text the file will hold after this call ("" when the call is not a file tool on a part's header file)
function after(payload, file) {
  const ti = payload.tool_input || {};
  let now = "";
  try { now = fs.readFileSync(file, "utf8"); } catch { now = ""; }
  if (payload.tool_name === "Write") return { now, next: String(ti.content || "") };
  if (payload.tool_name === "Edit") return { now, next: now.split(String(ti.old_string || "")).join(String(ti.new_string || "")) };
  if (payload.tool_name === "MultiEdit") {
    let next = now;
    for (const e of ti.edits || []) next = next.split(String((e && e.old_string) || "")).join(String((e && e.new_string) || ""));
    return { now, next };
  }
  return null;
}

function check(payload, root) {
  try {
    const ti = payload.tool_input || {};
    const file = path.resolve(root, String(ti.file_path || "")).replace(/\\/g, "/");
    const store = path.resolve(root, "docs_template", "_Store").replace(/\\/g, "/");
    if (!ti.file_path || !file.startsWith(store + "/")) return null;
    const leaf = path.basename(path.dirname(file));
    if (path.basename(file) !== leaf + ".md") return null; // the header file of a part (a translation follows its header)
    const L = build(root);
    if (!L || !L.linksOf) return null;
    const t = after(payload, file);
    if (!t) return null;
    const names = (s) => new Set([...L.linksOf(s).map((l) => l.name), ...L.implementsOf(s)]);
    const before = names(t.now);
    const fresh = [...names(t.next)].filter((n) => !before.has(n));
    if (!fresh.length) return null;
    const known = partsOn(store);
    const dead = fresh.filter((n) => !known.has(n));
    if (!dead.length) return null;
    return "BLOCKED (guard layer 1): Rule_Gate_86_LawLayersAgree - this write links " + leaf + " to " + dead.join(", ") +
      ", which HS does not have. Name a living part (its folder name on HS), or make the part first; the other side of a link " +
      "(Implements both ways) is checked by conform. There is no flag for this block.";
  } catch {
    return null; // a failing hook lets the call through
  }
}
module.exports = { check };
