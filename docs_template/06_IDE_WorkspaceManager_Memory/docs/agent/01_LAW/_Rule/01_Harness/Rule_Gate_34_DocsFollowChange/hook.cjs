// Rule_Gate_34_DocsFollowChange Do 2 - a file the machine builds from the sources (an index, a table of contents) is never edited by
// hand: the next sync writes it again from its sources and the hand edit is lost, or the two disagree until then. Judged at
// PreToolUse on Write · Edit · MultiEdit: a target whose first lines carry the mark `zemory:generated` is blocked. Edit the source
// the file is built from, then run `zemory sync`.
"use strict";
const fs = require("node:fs");

function check(payload) {
  try {
    if (!["Write", "Edit", "MultiEdit"].includes(payload.tool_name)) return null;
    const file = String((payload.tool_input || {}).file_path || "");
    let head = "";
    try { head = fs.readFileSync(file, "utf8").slice(0, 600); } catch { return null; }
    // the mark opens a comment line (`<!-- zemory:generated`, `// zemory:generated`); a text that only names it is not marked
    if (!/^\s*(?:<!--|\/\/|#)\s*zemory:generated/m.test(head)) return null;
    return "BLOCKED (guard layer 1): Rule_Gate_34_DocsFollowChange - `" + file.replace(/\\/g, "/").split("/").slice(-3).join("/") +
      "` is built by the machine (`zemory:generated`) - a hand edit is lost at the next sync (Do 2). Change the source it is built " +
      "from (the slot, the skill, the part), then run `zemory sync`. There is no flag for this block.\n\nThe rule: " +
      "Rule_Gate_34_DocsFollowChange (Do 2).";
  } catch {
    return null; // a failing hook lets the call through
  }
}
module.exports = { check };
