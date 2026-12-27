// Rule_Gate_106_ResumeUnclosed Do 3-4 - a new session opened beside an unclosed one starts no work until the agent has named the
// old session and the person has answered. The SessionStart hook leaves its warning in the transcript; this hook reads it back
// and blocks file edits until both have happened. Reading and looking stay free. A run with no person (sdk-cli) is not held.
"use strict";
const fs = require("node:fs");
const path = require("node:path");

const NOTICE = /Rule_Gate_106_ResumeUnclosed: this is a NEW session, and the repo's last session is not closed: ([^\n]{1,200}?) \(([0-9a-f]{8}-[0-9a-f-]{27})/;
const textOf = (c) => (typeof c === "string" ? c : Array.isArray(c) ? c.filter((p) => p && p.type === "text").map((p) => p.text || "").join("\n") : "");

// a line the person typed: not a tool result, not a host note, not another session's message
function typed(o) {
  if (o.type === "attachment" && o.attachment && o.attachment.type === "queued_command") {
    const q = String(o.attachment.prompt || "").trim();
    return Boolean(q) && !/^<(task-notification|system-reminder|local-command|command-name)/.test(q) && !/<cross-session-message\s+from=/.test(q);
  }
  if (o.type !== "user" || o.isMeta || o.isCompactSummary) return false;
  const c = o.message && o.message.content;
  if (Array.isArray(c) && c.some((p) => p && p.type === "tool_result")) return false;
  const t = textOf(c).trim();
  return Boolean(t) && !/^<(task-notification|system-reminder|local-command|command-name|command-message|cross-session-message)/.test(t) && !/^Stop hook feedback/.test(t);
}

/** null = no warning, or named and answered · {title, id, named} = still held. `letters` = what the person wrote to this session on the Chat page of
 *  the app or on their phone, each with the time they wrote it: an answer like a typed one, once the old session was named before it. */
function held(text, letters = []) {
  let old = null, named = false, since = "";
  for (const line of text.split("\n")) {
    if (!line) continue;
    let o;
    try { o = JSON.parse(line); } catch { continue; }
    if (o.isSidechain) continue;
    if (o.type === "attachment" && o.attachment && o.attachment.hookEvent === "SessionStart") {
      if (o.entrypoint === "sdk-cli") return null;
      let said = String(o.attachment.stdout || o.attachment.content || "");
      try { said = JSON.parse(said).hookSpecificOutput.additionalContext || said; } catch { /* plain text */ }
      const m = NOTICE.exec(said);
      if (m) { old = { title: m[1], id: m[2] }; named = false; }
      continue;
    }
    if (!old) continue;
    if (o.type === "assistant") {
      const t = textOf(o.message && o.message.content);
      if (!named && (t.includes(old.title) || t.includes(old.id))) { named = true; since = String(o.timestamp || "~"); }
    } else if (named && typed(o)) return null;
  }
  if (named && letters.some((l) => String(l.at) > since)) return null;
  return old && { title: old.title, id: old.id, named };
}

function check(payload, root, _policy, own) {
  try {
    if (!["Write", "Edit", "MultiEdit", "NotebookEdit"].includes(payload.tool_name)) return null;
    const file = payload.transcript_path || path.join(root, ".transcript.jsonl");
    if (!file || !fs.existsSync(file)) return null;
    // the warning stands at the start of a transcript and is answered soon after: the first 4 MB hold both
    const fd = fs.openSync(file, "r"), n = Math.min(fs.fstatSync(fd).size, 4 * 1024 * 1024), buf = Buffer.alloc(n);
    try { fs.readSync(fd, buf, 0, n, 0); } finally { fs.closeSync(fd); }
    const text = buf.toString("utf8");
    if (!text.includes("this is a NEW session, and the repo's last session is not closed")) return null;
    const h = held(text, own && own.lettersOf ? own.lettersOf(text, file) : []); // the guard finds the letters by their receipts, never by what a text says
    if (!h) return null;
    return "BLOCKED (guard layer 1): Rule_Gate_106_ResumeUnclosed - the repo's last session is not closed: " + h.title + " (" + h.id + "). " +
      (h.named ? "It was named; the person has not answered yet: end the turn and wait for their word."
        : "Say so to the person first, with its name and the way back (`claude --resume " + h.id + "`), then end the turn and wait for their word.") +
      " No file is changed in this new session before that (Do 3, 4). There is no flag for this block.\n\nThe rule: Rule_Gate_106_ResumeUnclosed (Do 3, 4).";
  } catch {
    return null; // a failing hook lets the call through
  }
}
module.exports = { check, held };
