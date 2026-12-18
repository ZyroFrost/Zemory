// Rule_Gate_04_ScratchFiles Do 6 - code that creates a temporary folder names it `_scratch_<name>-`, so a folder left behind
// by a crash is found and swept. Judged at PreToolUse on Write · Edit · MultiEdit of a code file: a NEW line that creates a temp
// folder (`mkdtemp(` · `mkdtempSync(` · `fs.promises.mkdtemp(` · Python `tempfile.mkdtemp(` / `TemporaryDirectory(`) whose
// prefix does not hold `_scratch_` is blocked. A prefix held in a variable is judged by the variable's text on the same line.
"use strict";
const fs = require("node:fs");

const CODE = /\.(?:[cm]?[jt]sx?|py)$/i;
const MAKE = /\b(?:mkdtempSync|mkdtemp|TemporaryDirectory)\s*\(([^\n]*)/;

function addedLines(payload) {
  const ti = payload.tool_input || {};
  let added = "", before = "";
  if (payload.tool_name === "Write") {
    added = String(ti.content || "");
    try { before = fs.readFileSync(ti.file_path, "utf8"); } catch { before = ""; }
  } else if (payload.tool_name === "Edit") {
    added = String(ti.new_string || ""); before = String(ti.old_string || "");
  } else if (payload.tool_name === "MultiEdit") {
    for (const e of ti.edits || []) { added += "\n" + (e.new_string || ""); before += "\n" + (e.old_string || ""); }
  } else return [];
  const had = new Set(before.split(/\r?\n/).map((l) => l.trim()));
  return added.split(/\r?\n/).filter((l) => l.trim() && !had.has(l.trim()));
}

function check(payload) {
  try {
    if (!["Write", "Edit", "MultiEdit"].includes(payload.tool_name)) return null;
    if (!CODE.test(String((payload.tool_input || {}).file_path || ""))) return null;
    const bad = addedLines(payload).find((l) => {
      const m = MAKE.exec(l);
      if (!m || /^\s*(?:\/\/|#|\*)/.test(l)) return false; // a comment is not code
      return !/_scratch_/.test(m[1]);
    });
    if (!bad) return null;
    return "BLOCKED (guard layer 1): Rule_Gate_04_ScratchFiles - this creates a temporary folder without the `_scratch_` name: `" +
      bad.trim().slice(0, 110) + "` (Do 6). Right: `mkdtempSync(join(tmpdir(), \"_scratch_<name>-\"))` (Python: " +
      "`tempfile.mkdtemp(prefix=\"_scratch_<name>-\")`), deleted in `finally`. There is no flag for this block.\n\nThe rule: " +
      "Rule_Gate_04_ScratchFiles (Do 6).";
  } catch {
    return null; // a failing hook lets the call through
  }
}
module.exports = { check };
