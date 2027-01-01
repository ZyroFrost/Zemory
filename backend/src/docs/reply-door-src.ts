// REPLY DOOR - the laws judged in what the agent SAYS, judged at every tool call instead of only at the end of the turn
// (06/12: it blocks at the moment the agent writes). The Stop hook judged the whole turn's text once, after every line
// had been read; here the text the agent wrote since the last tool result, and the call's own description, are judged before
// the call runs. Rule_Gate_27 ("kho" alone) · Rule_Gate_100 (work moved to later) · Rule_Gate_95 (work handed back) · Rule_Gate_50 (a commit asked about) ·
// Rule_Gate_04 (the delete of a scratch file asked about) ·
// Rule_Gate_79 (an approval claimed with no words of the person quoted).
// Rule_Gate_96 has its own hook beside the rule; Rule_Gate_11 stays at the end: a line before a call is followed by that call.
//
// One source: the generated reply-door.cjs carries the SAME regexes and check functions the Stop hook runs, put in by their
// own toString() (turn-evidence.ts · reply-claims.ts), so the two can never drift. Built lazily: turn-evidence imports
// finalReply from here, and its constants are not ready while it loads. Fail-open: any error lets the call through.
import { ASKS_LEFT, CLOSING, DEFER_EN, DEFER_NEXT, DEFER_PAST, DEFER_VI, KHO_QUOTED, KHO_STOCK, KHO_WORD, NAMES_TIME, replyDeferral, replyVocab } from "./turn-evidence.js";
import { ASK_OK, ASKING, COMMIT_ASK, HAND, ONLY_THEM, prose, replyCommitAsk, replyHandback, replyTempAsk, TEMP_DEL, TEMP_THEIRS, TEMP_THING, TEMP_WAITS } from "./reply-claims.js";
import { claimedWordSource } from "./claimed-word.js"; import { personWordSource } from "./person-word.js"; import { relayedWordSource } from "./relayed-word.js"; // Rule_Gate_79 Do 5

export const REPLY_DOOR_FILE = "reply-door.cjs";
/** Where the guard puts it: a repo without it (a Basic set) has its Stop hook judge the whole turn, as before. */
export const REPLY_DOOR_AT = "docs/agent/01_LAW/_Rule/Rule_Gate_55_ZemoryHookGuard/" + REPLY_DOOR_FILE;

const WINDOW = String.raw`
const fs = require("node:fs");
const path = require("node:path");
const os = require("node:os");
const cp = require("node:child_process");

const textOf = (c) => (typeof c === "string" ? c : Array.isArray(c) ? c.filter((p) => p && p.type === "text").map((p) => p.text || "").join("\n") : "");
// a line the person typed, or a message of theirs that came in mid-turn (an attachment record); never another session's message
function typedText(o) {
  if (o && o.type === "attachment" && o.attachment && o.attachment.type === "queued_command") {
    const t = String(o.attachment.prompt || "").trim();
    // a background task's notice and another session's message come the same way (06/12: a notice's clock time let a
    // deferral through as if the person had named the time)
    return /^<(task-notification|system-reminder|local-command|command-name)/.test(t) || /<cross-session-message\s+from=/.test(t) ? "" : t;
  }
  if (!o || o.type !== "user" || o.isMeta || o.isCompactSummary) return "";
  const c = o.message && o.message.content;
  if (Array.isArray(c) && c.some((p) => p && p.type === "tool_result")) return "";
  const t = textOf(c).trim();
  return !t || /^<(task-notification|system-reminder|local-command|command-name|cross-session-message)/.test(t) || /^Stop hook feedback/.test(t) ? "" : t;
}

// The text the agent wrote since the last tool result (what the person just read), and the person's own last words.
function readTail(file) {
  const size = fs.statSync(file).size, n = Math.min(size, 2 * 1024 * 1024);
  const fd = fs.openSync(file, "r");
  const buf = Buffer.alloc(n);
  try { fs.readSync(fd, buf, 0, n, size - n); } finally { fs.closeSync(fd); }
  const lines = buf.toString("utf8").split("\n");
  let shown = "", open = true, said = "", closed = false;
  for (let i = lines.length - 1; i >= 0 && !said; i--) {
    let o;
    try { o = JSON.parse(lines[i]); } catch { continue; }
    if (o.type === "assistant") {
      closed = closed || /"skill"\s*:\s*"(?:harness-)?session-close"/.test(lines[i]); // the close asked for by a letter
      const t = open ? textOf(o.message && o.message.content) : "";
      if (t.trim()) shown = t + "\n" + shown;
      continue;
    }
    const c = o.type === "user" && o.message && o.message.content;
    if (Array.isArray(c) && c.some((p) => p && p.type === "tool_result")) { open = false; continue; }
    said = typedText(o);
  }
  return { shown, said: closed ? said + "\nsession-close" : said };
}

// A subagent's hook receives the PARENT transcript, and the payload's agent_id names the subagent. The launcher's last line is
// not the subagent's to write again: five subagents had every call blocked, reads included, for one line of the session that
// started them. A subagent is judged on its own text, in "<session>/subagents/**/agent-<id>.jsonl"; the person's words stay
// the parent's.
function ownTranscript(file, id) {
  const want = "agent-" + id + ".jsonl";
  const walk = (dir, depth) => {
    let names = [];
    try { names = fs.readdirSync(dir, { withFileTypes: true }); } catch { return null; }
    for (const n of names) if (n.isFile() && n.name === want) return path.join(dir, n.name);
    if (depth > 0) for (const n of names) { const hit = n.isDirectory() ? walk(path.join(dir, n.name), depth - 1) : null; if (hit) return hit; }
    return null;
  };
  return walk(path.join(path.dirname(file), path.basename(file).replace(/\.jsonl$/i, ""), "subagents"), 3);
}

// The laws of this repo the door judges, by their folders (a retired law is off).
function lawsOn(root) {
  const on = new Set();
  const base = path.join(root, "docs/agent/01_LAW/_Rule");
  let dirs = [];
  try {
    for (const g of fs.readdirSync(base)) {
      if (/^Rule_/.test(g)) dirs.push(g);
      else try { for (const n of fs.readdirSync(path.join(base, g))) dirs.push(g + "/" + n); } catch { /* a file */ }
    }
  } catch { return on; }
  for (const d of dirs) {
    const m = /(?:^|\/)Rule_Gate_(04|27|50|79|95|100)_[A-Za-z]+$/.exec(d);
    if (!m) continue;
    let head = "";
    try { head = fs.readFileSync(path.join(base, d, path.basename(d) + ".md"), "utf8").slice(0, 400); } catch { continue; }
    if (!/^retired:\s*true/m.test(head)) on.add(m[1]);
  }
  return on;
}

function check(payload, root) {
  try {
    const file = payload && payload.transcript_path;
    if (!file || !fs.existsSync(file)) return null;
    const on = lawsOn(root);
    if (!on.size) return null;
    const sub = payload.agent_id ? ownTranscript(file, String(payload.agent_id)) : null, mine = readTail(file);
    const said = mine.said, shown = payload.agent_id ? (sub ? readTail(sub).shown : "") : mine.shown;
    const text = [shown, String((payload.tool_input || {}).description || "")].filter((s) => s.trim()).join("\n");
    if (!text.trim()) return null;
    const why = [on.has("27") ? replyVocab(text) : null, on.has("100") ? replyDeferral(text, said) : null,
      on.has("95") ? replyHandback(text) : null, on.has("50") ? replyCommitAsk(text) : null, on.has("04") ? replyTempAsk(text) : null,
      on.has("79") ? replyClaimsWord(text, file) : null].filter(Boolean);
    if (!why.length) return null;
    return "BLOCKED (guard layer 1): the text shown before this call, or its description, breaks a law, and the person has read " +
      "it already. Write the line again the right way, then run the call; there is no flag for this block.\n" + why.join("\n\n");
  } catch {
    return null; // a failing door lets the call through
  }
}
module.exports = { check, readTail };
`;

/** The source of reply-door.cjs: the Stop hook's own regexes and checks, then the window around them. */
export function replyDoorSource(): string {
  const consts = { KHO_WORD, KHO_STOCK, KHO_QUOTED, DEFER_VI, DEFER_NEXT, DEFER_PAST, DEFER_EN, CLOSING, NAMES_TIME, ASKS_LEFT, HAND, ONLY_THEM, COMMIT_ASK, ASKING, ASK_OK, TEMP_THING, TEMP_DEL, TEMP_WAITS, TEMP_THEIRS };
  return "// Reply door - generated by zemory hook guard from the Stop hook's own checks (reply-door-src.ts).\n\"use strict\";\n" +
    Object.entries(consts).map(([k, v]) => "const " + k + " = " + String(v) + ";").join("\n") + "\n" +
    "const prose = " + String(prose) + ";\n" + [replyVocab, replyDeferral, replyHandback, replyCommitAsk, replyTempAsk].map(String).join("\n") + "\n" +
    personWordSource() + relayedWordSource() + claimedWordSource() + WINDOW;
}

/** A message of the person's that came in mid-turn (an attachment record, queued_command); "" for anything else, and for
 *  another session's message. */
export function queuedText(line: string): string {
  if (!line.includes("queued_command")) return "";
  try {
    const a = (JSON.parse(line) as { type?: string; attachment?: { type?: string; prompt?: unknown } }).attachment;
    const t = a?.type === "queued_command" && typeof a.prompt === "string" ? a.prompt.trim() : "";
    return /^<(task-notification|system-reminder|local-command|command-name)/.test(t) || /<cross-session-message\s+from=/.test(t) ? "" : t;
  } catch {
    return "";
  }
}

/** The reply's last part: the text after the last tool result. What came before it was judged at each call by the door. */
export function finalReply(transcriptText: string): string {
  let parts: string[] = [];
  for (const line of transcriptText.split("\n")) {
    let j: { type?: string; message?: { content?: unknown } };
    try { j = JSON.parse(line); } catch { continue; }
    const c = j.message?.content;
    if (j.type === "user" && Array.isArray(c) && c.some((p: { type?: string }) => p?.type === "tool_result")) parts = [];
    else if (j.type === "assistant" && Array.isArray(c)) for (const p of c as Array<{ type?: string; text?: string }>) if (p?.type === "text" && p.text) parts.push(p.text);
  }
  return parts.join("\n");
}
