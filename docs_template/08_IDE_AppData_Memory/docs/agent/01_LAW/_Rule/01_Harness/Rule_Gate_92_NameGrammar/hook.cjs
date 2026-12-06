// Rule_Gate_92_NameGrammar - a new part, chapter or part file on HS is named by the table before it is written (v4, the person
// 06/12: a law blocks at the act; conform found a wrong name only after it was on disk). The table is harness-names.ts, read
// from zemory's own build (HS lives only in zemory): the names are never copied here. An existing name is left to conform.
"use strict";
const fs = require("node:fs");
const path = require("node:path");

// zemory's build, found by walking up from this hook (in HS) or from the repo root; none ⇒ no HS here, nothing to judge
function table(root) {
  for (const start of [__dirname, root]) {
    let d = start;
    for (let i = 0; i < 12 && d; i++) {
      const f = path.join(d, "dist", "docs", "harness-names.js");
      if (fs.existsSync(f)) { try { return require(f); } catch { return null; } }
      const up = path.dirname(d);
      if (up === d) break;
      d = up;
    }
  }
  return null;
}

// the paths a call creates: a file tool's path, or a shell command's mkdir / redirect / copy or move target under _Store
function targets(payload, root) {
  const ti = payload.tool_input || {};
  const out = [];
  const file = ti.file_path || ti.notebook_path;
  if (/^(Write|Edit|MultiEdit|NotebookEdit)$/.test(String(payload.tool_name || "")) && file) out.push(String(file));
  const cmd = String(ti.command || "");
  const re = /(?:\bmkdir(?:\s+-p)?|\bNew-Item\b[^\n|;&]*?-Path|>>?|\b(?:cp|mv|Copy-Item|Move-Item)\s+(?:-\S+\s+)*["']?[^\s"']+["']?)\s+["']?([^\s"';|&]*_Store[\\/][^\s"';|&]+)/g;
  for (const m of cmd.matchAll(re)) out.push(m[1]);
  return out.map((p) => path.resolve(root, p).replace(/\\/g, "/"));
}

function wrongName(file, root, n) {
  const store = path.resolve(root, "docs_template", "_Store").replace(/\\/g, "/") + "/";
  if (!file.startsWith(store) || fs.existsSync(file)) return null;
  const seg = file.slice(store.length).split("/").filter(Boolean);
  let at = -1;
  if (seg[0] === "01_LAW" && (seg[1] === "_Rule" || seg[1] === "_Cons")) {
    const chapters = seg[1] === "_Rule" ? n.RULE_CODES : n.CONS_CHAPTERS;
    if (seg.length > 2 && !chapters.includes(seg[2]) && !fs.existsSync(path.join(store, ...seg.slice(0, 3))))
      return seg[2] + "/ is not a chapter of " + seg[1] + " (" + chapters.join(" · ") + ")";
    at = 3;
  } else if (seg[0] === "02_STRUCTURE") at = seg[1] === "_Slot" || seg[1] === "_Host" ? 2 : 1;
  else if (seg[0] === "03_SKILLS") at = 1;
  if (at < 0 || seg.length <= at) return null;
  const part = seg[at];
  if (!fs.existsSync(path.join(store, ...seg.slice(0, at + 1))) && !n.parsePartName(part))
    return part + "/ is not a part name of the table (Rule_<Gate|Keys|Core>_<n>_<Name> · Skill_<Group>_<Name> · <Area>_<nnn>_<Name> …)";
  if (seg.length === at + 2) {
    const f = seg[at + 1];
    const own = [part + ".md", ...n.PART_FIXED_FILES];
    if (!own.includes(f) && !/^[^.]+\.[a-z]{2}\.md$/.test(f) && !n.PART_FILE.test(f)) return f + ": a file of a part is lower case, words joined by _";
  }
  return null;
}

function check(payload, root) {
  try {
    const n = table(root);
    if (!n || !n.parsePartName) return null;
    for (const file of targets(payload, root)) {
      const why = wrongName(file, root, n);
      if (why) return "BLOCKED (guard layer 1): Rule_Gate_92_NameGrammar - " + why + ". Name it by the table in this law " +
        "(backend/src/docs/harness-names.ts is the same table); a name no pattern covers is not invented: the person fixes the " +
        "pattern first. There is no flag for this block.";
    }
    return null;
  } catch {
    return null; // a failing hook lets the call through
  }
}
module.exports = { check };
