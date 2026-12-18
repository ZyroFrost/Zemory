// Rule_Gate_31_NoBrokenVietnamese Do 2 - no mojibake: UTF-8 text read as a one-byte code page turns "á" into "Ã¡", "đ" into
// "Ä‘", "ư" into "Æ°", a curly quote into "â€œ", a BOM into "ï»¿". Judged at PreToolUse on Write · Edit · MultiEdit: a NEW line
// (not already in the file) holding such a sequence is blocked; the file is to be read again as UTF-8. Lines already in the
// file are left to the whole-repo scan.
"use strict";
const fs = require("node:fs");

const MOJIBAKE = /Ã[\u00a0-\u00bf]|Ä[\u2018\u2019\u0090\u0091]|Æ[°¯]|á[»º][\u0080-\u00bf\u2018-\u203a\u0152\u0153\u0160\u0161\u0178\u017d\u017e\u0192\u02c6\u02dc]|â€[\u0080-\u00bf\u2018-\u203a\u02dc\u0153\u0161\u2122]|ï»¿/;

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
    // this law's own folder holds the sequences as examples
    if (/Rule_Gate_31_NoBrokenVietnamese[\\/]/.test(String((payload.tool_input || {}).file_path || ""))) return null;
    const bad = addedLines(payload).find((l) => MOJIBAKE.test(l));
    if (!bad) return null;
    const at = bad.search(MOJIBAKE);
    return "BLOCKED (guard layer 1): Rule_Gate_31_NoBrokenVietnamese - a new line carries mojibake (UTF-8 read as another code " +
      "page): `" + bad.slice(Math.max(0, at - 20), at + 30).trim() + "` (Do 2). Read the source again as UTF-8 and write the real " +
      "characters. There is no flag for this block.\n\nThe rule: Rule_Gate_31_NoBrokenVietnamese (Do 2).";
  } catch {
    return null; // a failing hook lets the call through
  }
}
module.exports = { check, MOJIBAKE };
