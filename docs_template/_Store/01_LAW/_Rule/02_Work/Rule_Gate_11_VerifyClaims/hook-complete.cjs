// Rule_Gate_11_VerifyClaims Do 11 - data is called complete only after its VALUES were checked. Judged at PreToolUse (the
// guard runs every hook*.cjs its gate.json names): the text the agent wrote since the last tool result, and the call's own
// description, are read before the call runs. A line that says the data is complete / loaded in full / not missing anything,
// in a turn whose tool calls hold no value comparison (a SUM, a total set beside another period or a second source), blocks
// the call. A row count alone is not a comparison: it proves the shape, never the content.
"use strict";
const fs = require("node:fs");
const path = require("node:path");

// a claim that DATA is complete: a data noun close before the Vietnamese word for "enough" / "nothing missing", or the
// phrase "loaded in full". Negatives (not yet / not enough / missing) report a gap and pass. A bare "have enough" / "enough
// figures" is NOT a claim: measured 18/12 on the replies of the 150 newest sessions, the first version caught 553-574 lines,
// mostly "the machine has enough RAM", "sends the full measurements", "has the full error list".
const CLAIM = new RegExp([
  "(?<![\\p{L}])(?:dữ liệu|số liệu|dòng|kỳ t?\\d{1,2}|tháng \\d{1,2}|fact_\\w+|dw|p&l|pnl)(?![\\p{L}])[^.,;:\\n?]{0,15}?(?<!chưa |không |ko |chẳng )(?:vẫn )?(?:đã )?(?:nạp )?(?:đủ|không thiếu|ko thiếu)(?![\\p{L}])",
  "(?<![\\p{L}])(?<!chưa |không |ko )(?:đã )?nạp đủ(?![\\p{L}])",
  "\\bdata (?:is )?(?:complete|fully loaded)\\b",
].join("|"), "iu");
// a value comparison in the turn: a sum or an average of a measure, in a shell command or in the code a file write holds.
// COUNT(*) alone is not one; a description, a ledger line or a `git diff` is the agent's own words, not a comparison.
const VALUES = /\b(?:sum|avg)\s*\(|\.sum\(|\bgroupby\(|values_collapsed/i;
const CODE_FILE = /\.(?:py|sql|js|mjs|cjs|ts|ps1)$/i;
// the part of a tool call that can hold a comparison: the command of a shell, the code a file write puts in a code file
function compared(name, input) {
  const i = input || {};
  if (/^(?:Bash|PowerShell)$/.test(String(name || ""))) return VALUES.test(String(i.command || ""));
  if (/^(?:Write|Edit|MultiEdit)$/.test(String(name || "")) && CODE_FILE.test(String(i.file_path || ""))) {
    const code = [i.content, i.new_string, ...(Array.isArray(i.edits) ? i.edits.map((e) => e && e.new_string) : [])].join("\n");
    return VALUES.test(code);
  }
  return false;
}

const textOf = (c) => (typeof c === "string" ? c : Array.isArray(c) ? c.filter((p) => p && p.type === "text").map((p) => p.text || "").join("\n") : "");
const toolInputs = (c) => (Array.isArray(c) ? c.filter((p) => p && p.type === "tool_use").map((p) => ({ name: p.name, input: p.input })) : []);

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

// prose only: code blocks, inline code, quoted words ("..." and the curly pair) and quoted lines are mentions
const prose = (s) => String(s || "").replace(/```[\s\S]*?```/g, " ").replace(/`[^`\n]*`/g, " ")
  .replace(/"[^"\n]*"/g, " ").replace(/\u201c[^\u201d\n]*\u201d/g, " ").split("\n").filter((l) => !/^\s*>/.test(l));

function check(payload, root) {
  try {
    const file = payload.transcript_path || path.join(root, ".transcript.jsonl");
    if (!file || !fs.existsSync(file)) return null;
    const { shown, inputs } = readTurn(file);
    const desc = String((payload.tool_input || {}).description || "");
    const bad = prose(shown + "\n" + desc).filter((l) => CLAIM.test(l));
    if (!bad.length) return null;
    if (inputs.concat({ name: payload.tool_name, input: payload.tool_input }).some((x) => compared(x.name, x.input))) return null;
    return "BLOCKED (guard layer 1): Rule_Gate_11_VerifyClaims - this text calls the data complete, but no tool call of this " +
      "turn compared its VALUES (a count of rows proves the shape only): \"" + bad[0].trim().slice(0, 160) + "\". Sum every " +
      "measure of the period by machine and set it beside the previous periods or a second source, name what fell to zero or " +
      "far from its level, then write the line again. There is no flag for this block.\n\nThe rule: " +
      path.relative(root, path.join(__dirname, path.basename(__dirname) + ".md")).replace(/\\/g, "/") + " (Do 11).";
  } catch {
    return null; // a failing hook lets the call through
  }
}
module.exports = { check, CLAIM, VALUES, compared, prose };
