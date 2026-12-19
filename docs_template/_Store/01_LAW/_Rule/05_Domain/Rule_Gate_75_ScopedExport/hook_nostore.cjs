// Rule_Gate_75_ScopedExport Do 4 - an exported file is built in memory, kept nowhere, and sent with `Cache-Control: no-store`, so
// no proxy or browser keeps a copy of personal data. Judged at PreToolUse on Write · Edit · MultiEdit of a server source file
// (pages, tests, other people's code and the harness excepted, as the file-answer hook does): a new file answer in a file where
// `no-store` stands nowhere is blocked.
"use strict";
const fs = require("node:fs");

const SOURCE = /\.(py|ts|js|mjs|cjs|cs|go|java|kt|rb|php)$/i;
const SKIP = /(^|[\\/])(frontend|client|web|public|static|node_modules|dist|build|vendor|external|attic|test|tests|__tests__|docs_template|agent|scratchpad)[\\/]|\.(test|spec)\.[a-z]+$/i;
const ANSWER = /content-disposition[\s\S]{0,120}?attachment|attachment;\s*filename|\b(?:res|response|ctx|reply)\.(?:attachment|download)\s*\(|as_attachment\s*=\s*True|\breturn\s+File\s*\([^()]*,[^()]*,/i;

function check(payload) {
  try {
    if (!["Write", "Edit", "MultiEdit"].includes(payload.tool_name)) return null;
    const ti = payload.tool_input || {};
    const file = String(ti.file_path || "");
    if (!SOURCE.test(file) || SKIP.test(file.replace(/\\/g, "/"))) return null;
    let before = "";
    try { before = fs.readFileSync(file, "utf8"); } catch { before = ""; }
    const added = payload.tool_name === "Write" ? String(ti.content || "")
      : (payload.tool_name === "Edit" ? [ti.new_string] : (ti.edits || []).map((e) => e.new_string)).map((x) => String(x || "")).join("\n");
    const after = payload.tool_name === "Write" ? added : before + "\n" + added;
    if (!ANSWER.test(added) || before.split(ANSWER).length >= after.split(ANSWER).length) return null; // no new file answer
    if (/no-store/i.test(after)) return null;
    return "BLOCKED (guard layer 1): Rule_Gate_75_ScopedExport - this sends a file without `Cache-Control: no-store` (Do 4). Set " +
      "the header on the same answer (`res.setHeader(\"Cache-Control\", \"no-store\")` · `headers={\"Cache-Control\": \"no-store\"}`), " +
      "build the file in memory and keep nothing on the server. There is no flag for this block.\n\nThe rule: " +
      "Rule_Gate_75_ScopedExport (Do 4).";
  } catch {
    return null; // a failing hook lets the call through
  }
}
module.exports = { check };
