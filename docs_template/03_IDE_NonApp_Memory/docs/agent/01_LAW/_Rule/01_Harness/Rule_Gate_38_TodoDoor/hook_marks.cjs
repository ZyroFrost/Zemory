// Rule_Gate_38_TodoDoor Do 4 - "done" is written in a form `zemory archive` moves (`- [x]` · `- ✅` · `N. [x]` · `## [x]`); a struck
// item (`~~…~~`) or a word DONE in a line is invisible to the machine and the finished item stays in the ledger every session reads.
// Judged at PreToolUse on Write · Edit · MultiEdit of a `04_TODO.md`: a NEW item line that is struck through, or that marks itself
// done in words (`DONE` · `(xong)` · `[done]`) while keeping an open box, is blocked.
"use strict";
const fs = require("node:fs");

const STRUCK = /^\s*(?:[-*]|\d+\.)\s+(?:\[[ ~]\]\s+)?~~[^~]+~~/;
const WORD_DONE = /^\s*(?:[-*]|\d+\.)\s+(?:\[[ ~]\]\s+)?(?:\*\*)?(?:DONE|XONG|\[done\]|\(done\)|\(xong\)|ĐÃ XONG)\b/i;
const OPEN_BOX_DONE = /^\s*(?:[-*]|\d+\.)\s+\[[ ~]\]\s+.*(?:—|-|:)\s*(?:DONE|XONG|đã xong)\s*\.?\s*$/i;

function addedLines(payload) {
  const ti = payload.tool_input || {};
  let added = "", before = "";
  if (payload.tool_name === "Write") {
    added = String(ti.content || "");
    try { before = fs.readFileSync(ti.file_path, "utf8"); } catch { before = ""; }
  } else if (payload.tool_name === "Edit") { added = String(ti.new_string || ""); before = String(ti.old_string || ""); }
  else if (payload.tool_name === "MultiEdit") for (const e of ti.edits || []) { added += "\n" + (e.new_string || ""); before += "\n" + (e.old_string || ""); }
  const had = new Set(before.split(/\r?\n/).map((l) => l.trim()));
  return added.split(/\r?\n/).filter((l) => l.trim() && !had.has(l.trim()));
}

function check(payload) {
  try {
    if (!["Write", "Edit", "MultiEdit"].includes(payload.tool_name)) return null;
    if (!/(^|[\\/])04_TODO\.md$/i.test(String((payload.tool_input || {}).file_path || ""))) return null;
    const bad = addedLines(payload).find((l) => STRUCK.test(l) || WORD_DONE.test(l) || OPEN_BOX_DONE.test(l));
    if (!bad) return null;
    return "BLOCKED (guard layer 1): Rule_Gate_38_TodoDoor - this marks an item done in a form `zemory archive` does not see: `" +
      bad.trim().slice(0, 100) + "` (Do 4). Write `- [x]` (or `- ✅`, `N. [x]`, `## [x]` for a block) so the item leaves the ledger; " +
      "a struck line or a DONE word stays in the file every session reads. There is no flag for this block.\n\nThe rule: " +
      "Rule_Gate_38_TodoDoor (Do 4).";
  } catch {
    return null; // a failing hook lets the call through
  }
}
module.exports = { check };
