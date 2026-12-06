// Rule_Gate_96_ReplyLanguage - the person writes Vietnamese, so every line the agent shows them is Vietnamese. Checked at
// PreToolUse (v4, the requester 06/12: "nó phải chặn liền ngay lúc agent ghi"): the text the agent wrote right before this tool
// call, and the call's own description, are judged before the call runs; the Stop hook judged only the end of the turn, after
// fifteen English progress lines had already been read.
"use strict";
const fs = require("node:fs");
const path = require("node:path");

// The rule's own text, whole: the header file beside this hook, English half, up to its Links.
function ownRule(root) {
  try {
    const file = path.join(__dirname, path.basename(__dirname) + ".md");
    let lines = fs.readFileSync(file, "utf8").split(/\r?\n/);
    if (lines[0] === "---") lines = lines.slice(lines.indexOf("---", 1) + 1);
    const end = lines.findIndex((l) => /^##\s+(Links|Luật là gì)/.test(l));
    if (end > 0) lines = lines.slice(0, end);
    return { rel: path.relative(root, file).replace(/\\/g, "/"), text: lines.filter((l, i) => i > 0 || l.trim()).join("\n").trim() };
  } catch {
    return null;
  }
}

const VI = /[ăâđêôơưàáạảãèéẹẻẽìíịỉĩòóọỏõùúụủũỳýỵỷỹấầẩẫậắằẳẵặếềểễệốồổỗộớờởỡợứừửữự]/i;
// prose words only: code, quoted names, links, paths, flags and numbers are mentions, not the reply's language
function words(text) {
  return String(text || "")
    .replace(/```[\s\S]*?```/g, " ")
    .replace(/`[^`\n]*`/g, " ")
    .replace(/https?:\/\/\S+/g, " ")
    .replace(/\S*[\\/]\S*/g, " ")
    .split(/[^\p{L}]+/u)
    .filter((w) => w.length > 1);
}
// English glue words: real English prose always holds some; a Vietnamese line of plain words and tech nouns ("Xem script
// test trong package.json") holds none (v6, 06/12: such a description was blocked as English)
const EN_GLUE = new Set("the a an to of and or is are was were be been in on at for with from by as this that these those it its not no so but if then than into now will would can could should does do did has have had which what when where who all each there here".split(" "));
/** Is this English shown to a person who writes Vietnamese? 6 prose words or more, under 15 % of them Vietnamese, 2 English
 *  glue words or more. */
function english(text) {
  const w = words(text);
  return w.length >= 6 && w.filter((x) => VI.test(x)).length / w.length < 0.15 && w.filter((x) => EN_GLUE.has(x.toLowerCase())).length >= 2;
}

const textOf = (c) => (typeof c === "string" ? c : Array.isArray(c) ? c.filter((p) => p && p.type === "text").map((p) => p.text || "").join("\n") : "");
// a line the person typed: not a tool result, not a host note, not another session's message
function typedText(o) {
  // a message typed mid-turn is an attachment record (queued_command), not a user line (v5, 06/12)
  if (o && o.type === "attachment" && o.attachment && o.attachment.type === "queued_command") {
    const q = String(o.attachment.prompt || "").trim();
    // a background task's notice comes the same way and is not the person's words (v7)
    return /^<(task-notification|system-reminder|local-command|command-name)/.test(q) || /<cross-session-message\s+from=/.test(q) ? "" : q;
  }
  if (!o || o.type !== "user" || o.isMeta || o.isCompactSummary) return "";
  const c = o.message && o.message.content;
  if (Array.isArray(c) && c.some((p) => p && p.type === "tool_result")) return "";
  const t = textOf(c).trim();
  if (!t || /^<(task-notification|system-reminder|local-command|command-name|cross-session-message)/.test(t) || /^Stop hook feedback/.test(t)) return "";
  return t.replace(/<cross-session-message[\s\S]*?<\/cross-session-message>/g, "").trim();
}

// The text the agent wrote since the last tool result (what the person just read), and the person's own last words.
function readTail(file) {
  const size = fs.statSync(file).size, n = Math.min(size, 2 * 1024 * 1024);
  const fd = fs.openSync(file, "r");
  const buf = Buffer.alloc(n);
  try { fs.readSync(fd, buf, 0, n, size - n); } finally { fs.closeSync(fd); }
  const lines = buf.toString("utf8").split("\n");
  let shown = "", open = true, said = "";
  for (let i = lines.length - 1; i >= 0; i--) {
    let o;
    try { o = JSON.parse(lines[i]); } catch { continue; }
    if (o.type === "assistant") {
      const t = open ? textOf(o.message && o.message.content) : "";
      if (t.trim()) shown = t + "\n" + shown;
      continue;
    }
    const c = o.type === "user" && o.message && o.message.content;
    if (Array.isArray(c) && c.some((p) => p && p.type === "tool_result")) { open = false; continue; } // the window ends at the last result
    said = typedText(o);
    if (said) break;
  }
  return { shown, said };
}

function check(payload, root) {
  try {
    const file = payload.transcript_path || path.join(root, ".transcript.jsonl");
    if (!file || !fs.existsSync(file)) return null;
    const { shown, said } = readTail(file);
    if (words(said).filter((x) => VI.test(x)).length < 2) return null; // the person does not write Vietnamese
    const desc = String((payload.tool_input || {}).description || "");
    const bad = english(shown) ? shown : english(desc) ? desc : "";
    if (!bad) return null;
    const own = ownRule(root);
    return "BLOCKED (guard layer 1): Rule_Gate_96_ReplyLanguage - the person writes Vietnamese and this " +
      (bad === desc ? "command's description" : "line shown before the command") + " is English: \"" + bad.trim().slice(0, 160) +
      "\". Write it again in Vietnamese, then run the command; code, names, commit messages and CLI output stay English. " +
      "There is no flag for this block." + (own && own.text ? "\n\nThe rule (" + own.rel + "):\n" + own.text : "");
  } catch {
    return null; // a failing hook lets the call through
  }
}
module.exports = { check, english };
