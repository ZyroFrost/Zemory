// Rule_Gate_76_DeployChecksFrame Do 8 - an app builds its pages with the frame's parts from its first line, never only at the
// check after the deploy (the requester 21/12: "it has to follow the standard from the very start of building the UI"). Judged
// at PreToolUse on Write · Edit · MultiEdit of a page or component of an app (`frontend/src/**.tsx|jsx` in a repo with
// `frontend/config/shell.json`): a NEW line that hand-draws what the frame or the app's one kit already has is blocked -
// a Bootstrap column width (`col-lg-8`; panels stand in `.panel-grid`), a height in `vh` (the frame gives the room), a `<table>`
// not handed to the frame (no `data-resize-id`), a figure card written by hand (`kpi-card` outside the file that defines the
// app's card component). Measured case: Dashboard 21/12, the OPS map page drew all four and went live before any check ran.
"use strict";
const fs = require("node:fs");
const path = require("node:path");

const PAGE = /[\\/]frontend[\\/]src[\\/].*\.(tsx|jsx)$/i;
const RULES = [
  [/\bcol-(?:sm|md|lg|xl|xxl)-\d+\b/, "a Bootstrap column width - panels stand in the frame's `.panel-grid` (two share a line only when their content is about equal; skill app-sneat-glass §5c)"],
  [/\b\d+(?:\.\d+)?vh\b/, "a height in `vh` - the frame gives a panel and a list its room (`--table-room`, list windows; skill app-base F22)"],
];
// a table tag reads to its first child tag, over its lines: a JSX attribute may hold a ">" (`cols.length > 14`) before data-resize-id
const TABLE_WHY = "a `<table>` not handed to the frame - give it `data-resize-id` so its columns resize, sort and pin (skill app-base F1b), or use the app's table component";
function bareTable(line, added) {
  const at = line.search(/<table\b/);
  if (at < 0) return false;
  const from = added.indexOf(line);   // the line is a piece of the added text, word for word
  if (from < 0) return !/data-resize-id/.test(line.slice(at));
  const start = from + at, next = added.indexOf("<", start + 1);
  return !/data-resize-id/.test(added.slice(start, next < 0 ? start + 800 : next));
}
const CARD = /\bkpi-card\b/;
const CARD_HOME = /export\s+(?:default\s+)?function\s+\w*(?:Kpi|Card)\w*/;

function appRoot(file) {
  let d = path.dirname(path.resolve(file));
  for (let i = 0; i < 8; i++) {
    if (fs.existsSync(path.join(d, "frontend", "config", "shell.json"))) return d;
    const up = path.dirname(d);
    if (up === d) break;
    d = up;
  }
  return null;
}
function texts(payload) {
  const ti = payload.tool_input || {};
  let added = "", before = "", whole = "";
  try { before = fs.readFileSync(ti.file_path, "utf8"); } catch { before = ""; }
  if (payload.tool_name === "Write") { added = String(ti.content || ""); whole = added; }
  else if (payload.tool_name === "Edit") { added = String(ti.new_string || ""); whole = before + "\n" + added; before = String(ti.old_string || ""); }
  else if (payload.tool_name === "MultiEdit") { for (const e of ti.edits || []) { added += "\n" + (e.new_string || ""); } whole = before + "\n" + added;
    before = (ti.edits || []).map((e) => String(e.old_string || "")).join("\n"); }
  const had = new Set(before.split(/\r?\n/).map((l) => l.trim()));
  const lines = added.split(/\r?\n/).filter((l) => l.trim() && !had.has(l.trim()) && !/^\s*(\/\/|\*|\/\*|\{\/\*)/.test(l));
  return {lines, whole, added};
}

function check(payload) {
  try {
    if (!["Write", "Edit", "MultiEdit"].includes(payload.tool_name)) return null;
    const file = String((payload.tool_input || {}).file_path || "");
    if (!PAGE.test(file) || /[\\/]frontend[\\/]shell[\\/]/i.test(file) || !appRoot(file)) return null;
    const {lines, whole, added} = texts(payload);
    for (const l of lines) {
      const hit = RULES.find(([re]) => re.test(l));
      const why = hit ? hit[1] : bareTable(l, added) ? TABLE_WHY
        : CARD.test(l) && !CARD_HOME.test(whole) ? "a figure card written by hand - use the app's one card component (the file that exports it is the only place `kpi-card` is written; skill app-report)" : "";
      if (!why) continue;
      return "BLOCKED (guard layer 1): Rule_Gate_76_DeployChecksFrame - " + path.basename(file) + " hand-draws " + why + ": `" + l.trim().slice(0, 110) +
        "` (Do 8). An app builds with the frame's parts from its first line; the check after the deploy only catches what slipped. " +
        "A part the frame lacks is asked of the system manager (skill app-shell-use), never drawn in the app. There is no flag for this block.\n\n" +
        "The rule: Rule_Gate_76_DeployChecksFrame (Do 8).";
    }
    return null;
  } catch {
    return null; // a failing hook lets the call through
  }
}
module.exports = { check };
