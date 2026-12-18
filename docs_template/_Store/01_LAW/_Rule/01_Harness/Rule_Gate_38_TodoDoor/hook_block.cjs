// Rule_Gate_38_TodoDoor Do 6 - the block between `<!-- zemory:standard-todo:start` and `<!-- zemory:standard-todo:end -->` of
// 04_TODO is written by `zemory sync`; the agent fixes the repo and runs sync, it never edits that block. Judged at PreToolUse
// on Edit · MultiEdit · Write of a `04_TODO.md`: an edit whose old text lies inside the block or crosses one of its markers, or a
// Write that leaves the block different from the file on disk, is blocked.
"use strict";
const fs = require("node:fs");

const START = "<!-- zemory:standard-todo:start", END = "<!-- zemory:standard-todo:end -->";

function block(text) {
  const a = text.indexOf(START), b = text.indexOf(END);
  return a >= 0 && b > a ? text.slice(a, b + END.length) : null;
}

function check(payload) {
  try {
    const ti = payload.tool_input || {};
    const file = String(ti.file_path || "");
    if (!/(^|[\\/])04_TODO\.md$/i.test(file)) return null;
    let disk = "";
    try { disk = fs.readFileSync(file, "utf8"); } catch { return null; }
    const cur = block(disk);
    if (!cur) return null;
    let touched = false;
    if (payload.tool_name === "Write") touched = block(String(ti.content || "")) !== cur;
    else {
      const olds = payload.tool_name === "Edit" ? [ti.old_string] : (ti.edits || []).map((e) => e.old_string);
      const a = disk.indexOf(START), b = disk.indexOf(END) + END.length;
      // the edit replaces where its old text stands: a span that overlaps the block rewrites it
      touched = olds.some((o) => {
        const i = o ? disk.indexOf(String(o)) : -1;
        return i >= 0 && i < b && i + String(o).length > a;
      });
    }
    if (!touched) return null;
    return "BLOCKED (guard layer 1): Rule_Gate_38_TodoDoor - this edits the block `zemory sync` writes in 04_TODO " +
      "(`zemory:standard-todo`). Fix what keeps the repo off its standard, then run `zemory sync`: the machine rewrites the block " +
      "and removes it once the repo is clean (Do 6). There is no flag for this block.\n\nThe rule: Rule_Gate_38_TodoDoor (Do 6).";
  } catch {
    return null; // a failing hook lets the call through
  }
}
module.exports = { check };
