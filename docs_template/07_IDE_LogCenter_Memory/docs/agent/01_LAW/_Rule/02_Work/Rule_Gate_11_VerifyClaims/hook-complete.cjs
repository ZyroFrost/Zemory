// Rule_Gate_11_VerifyClaims Do 11 - data is called complete only after its VALUES were checked. Judged at PreToolUse (the
// guard runs every hook*.cjs its gate.json names): the text the agent wrote since the last tool result, and the call's own
// description, are read before the call runs. A line that says the data is complete / loaded in full / not missing anything,
// in a turn whose tool calls hold no value comparison (a SUM, a total set beside another period or a second source), blocks
// the call. A row count alone is not a comparison: it proves the shape, never the content.
"use strict";
const fs = require("node:fs");
const path = require("node:path");

// a claim that data is complete. Negatives ("chưa đủ", "không đủ", "thiếu") report a gap and pass.
const CLAIM = new RegExp([
  "(?<![\\p{L}])(?:dữ liệu|số liệu|số|data|kỳ|tháng|bảng|p&l|pnl)[^.\\n?]{0,40}?(?<!chưa |không |ko |chẳng )(?:vẫn )?(?:đã )?(?:đủ|không thiếu(?: gì)?|ko thiếu)(?![\\p{L}])",
  "(?<![\\p{L}])(?<!chưa |không |ko )(?:đã )?(?:nạp|có) đủ(?![\\p{L}])",
  "(?<![\\p{L}])đủ (?:số|dữ liệu|dòng|kỳ)(?![\\p{L}])",
  "\\bdata (?:is )?(?:complete|fully loaded|all there)\\b",
  "\\bnothing (?:is )?missing\\b",
].join("|"), "iu");
// a value comparison in a tool call of the turn: a sum or an average of a measure, a total set beside another period or
// a source, a cell-by-cell match. COUNT(*) alone is not one.
const VALUES = /\b(?:sum|avg)\s*\(|\.sum\(|groupby\([^)]*\)\.sum|\bcompare|\bdiff\b|so (?:sánh|với kỳ|từng ô)|khớp|lệch|values_collapsed|cmp/i;

const textOf = (c) => (typeof c === "string" ? c : Array.isArray(c) ? c.filter((p) => p && p.type === "text").map((p) => p.text || "").join("\n") : "");
const toolInputs = (c) => (Array.isArray(c) ? c.filter((p) => p && p.type === "tool_use").map((p) => JSON.stringify(p.input || {})) : []);

function typed(o) {
  if (o && o.type === "attachment" && o.attachment && o.attachment.type === "queued_command") {
    const q = String(o.attachment.prompt || "").trim();
    return /^<(task-notification|system-reminder|local-command|command-name)/.test(q) || /<cross-session-message\s+from=/.test(q) ? "" : q;
  }
  if (!o || o.type !== "user" || o.isMeta || o.isCompactSummary) return "";
  const c = o.message && o.message.content;
  if (Array.isArray(c) && c.some((p) => p && p.type === "tool_result")) return "";
  const t = textOf(c).trim();
  return !t || /^<(task-notification|system-reminder|local-command|command-name|cross-session-message)/.test(t) || /^Stop hook feedback/.test(t) ? "" : t;
}

// what the agent shows right now (text since the last tool result) and every tool input since the person's last line
function readTurn(file) {
  const size = fs.statSync(file).size, n = Math.min(size, 4 * 1024 * 1024);
  const fd = fs.openSync(file, "r");
  const buf = Buffer.alloc(n);
  try { fs.readSync(fd, buf, 0, n, size - n); } finally { fs.closeSync(fd); }
  const lines = buf.toString("utf8").split("\n");
  let shown = "", open = true;
  const inputs = [];
  for (let i = lines.length - 1; i >= 0; i--) {
    let o;
    try { o = JSON.parse(lines[i]); } catch { continue; }
    const c = o.message && o.message.content;
    if (o.type === "assistant") {
      if (open) { const t = textOf(c); if (t.trim()) shown = t + "\n" + shown; }
      inputs.push(...toolInputs(c));
      continue;
    }
    if (o.type === "user" && Array.isArray(c) && c.some((p) => p && p.type === "tool_result")) { open = false; continue; }
    if (typed(o)) break;
  }
  return { shown, inputs };
}

// prose only: code blocks, inline code and quoted lines are mentions
const prose = (s) => String(s || "").replace(/```[\s\S]*?```/g, " ").replace(/`[^`\n]*`/g, " ").split("\n").filter((l) => !/^\s*>/.test(l));

function check(payload, root) {
  try {
    const file = payload.transcript_path || path.join(root, ".transcript.jsonl");
    if (!file || !fs.existsSync(file)) return null;
    const { shown, inputs } = readTurn(file);
    const desc = String((payload.tool_input || {}).description || "");
    const bad = prose(shown + "\n" + desc).filter((l) => CLAIM.test(l));
    if (!bad.length) return null;
    if (inputs.concat(JSON.stringify(payload.tool_input || {})).some((s) => VALUES.test(s))) return null;
    return "BLOCKED (guard layer 1): Rule_Gate_11_VerifyClaims - this text calls the data complete, but no tool call of this " +
      "turn compared its VALUES (a count of rows proves the shape only): \"" + bad[0].trim().slice(0, 160) + "\". Sum every " +
      "measure of the period by machine and set it beside the previous periods or a second source, name what fell to zero or " +
      "far from its level, then write the line again. There is no flag for this block.\n\nThe rule: " +
      path.relative(root, path.join(__dirname, path.basename(__dirname) + ".md")).replace(/\\/g, "/") + " (Do 11).";
  } catch {
    return null; // a failing hook lets the call through
  }
}
module.exports = { check, CLAIM, VALUES };
