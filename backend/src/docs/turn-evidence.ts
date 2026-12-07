// Rule 11 at the end of a turn (plan/28 §0o): a turn that changed code must have run a check AFTER the last change before
// it ends. "Done" without a measurement is the failure this rule exists for; a reminder about it is ignorable, evidence in
// the transcript is not. The check is the transcript itself: the tool calls since the person last spoke.
//
// Edits = Write / Edit / MultiEdit / NotebookEdit on a code file OF THE REPO (inside the session's cwd; a scratch file in the
// host's temp folder or a file of another repo is not this repo's code). Checks = a shell command that runs the repo's gate,
// tests, type check or lint (or a command the repo declares in its marker as one of its own gates), or that runs the changed
// script itself - a changed SQL file fed to its client too. The verdict blocks once per turn: the host marks a Stop that
// follows our own block with `stop_hook_active`, and that one always passes.
import { closeSync, existsSync, fstatSync, openSync, readSync } from "node:fs"; import { join } from "node:path";
import { lawQuote } from "./act-door-src.js"; import { finalReply, queuedText, REPLY_DOOR_AT } from "./reply-door-src.js"; // the text before a call is judged at the call (06/12)
import { personWords, replyLanguage } from "./reply-language.js"; // Rule_Gate_96 at the end of a turn (05/12)
import { replyCommitAsk, replyHandback, replyUnverified, replyWaits } from "./reply-claims.js"; // Rule_Gate_11, 50 and 95 at the end of a turn
import { replyToQuiet } from "./reply-quiet.js"; // Rule_Gate_102 v6: no reply to a watch notice without news (05/12)

const CODE = /\.(ts|tsx|js|jsx|mjs|cjs|py|ps1|psm1|sh|sql|cs|go|rs|java|kt|rb|php|vue|svelte)$/i;
const CHECK = /\b(npm\s+(run\s+)?(test|check|lint|build|typecheck)|pnpm\s+(test|check|lint)|yarn\s+(test|check|lint)|node\s+--test|npx\s+(tsc|eslint|vitest|jest|mocha|playwright)|tsc\b|eslint\b|pytest|python\d?\s+-m\s+(pytest|unittest)|py\s+-m\s+(pytest|unittest)|dotnet\s+test|go\s+test|cargo\s+test|zemory\s+(gates|conform|validate|doctor))/i;

interface Call { name: string; input: Record<string, unknown> }

// A command that only shows a file names it without running it.
const SHOWS = /^(cat|type|more|less|head|tail|sed|grep|egrep|rg|findstr|select-string|sls|get-content|gc|ls|dir|wc|diff|git|code|notepad|echo)$/i;
/** Running a script changed this turn is a measurement of that change (a department repo 2026-11-16: `cmd /c "bin\_python.cmd
 *  tasks\...\08_check_output.py"` read 66,240 cells with 0 gaps right after the last edit, and the turn was still held). */
function runsChanged(cmd: string, changed: string[]): boolean {
  if (!changed.length) return false;
  const first = (cmd.trim().match(/^[^\s"'|;&<>]+/) ?? [""])[0];
  if (SHOWS.test(first)) return false;
  const norm = cmd.replace(/\\/g, "/").toLowerCase();
  return changed.some((f) => {
    const name = f.split("/").pop()!.toLowerCase();
    // a SQL file runs through its client (psql -f x.sql · psql < x.sql · sqlcmd -i x.sql): the warehouse repo, 2026-11-23,
    // changed a read-only query, ran it at once, and every later turn was still held for it
    return /\.(py|ps1|psm1|sh|js|mjs|cjs|ts|sql)$/.test(name) && new RegExp(`(^|[\\s"'/])${name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}([\\s"']|$)`).test(norm);
  });
}

// 05/12: a shell command can change code too (sed -i, a redirect, tee, Set-Content) and can only show a check's name (echo,
// grep): a command is judged statement by statement, its check by the statement's command word.
const STATEMENTS = (cmd: string): string[] => cmd.split(/&&|\|\||[;|\n]/).map((s) => s.trim().replace(/^(?:[A-Za-z_]\w*=\S*\s+)+/, "")).filter(Boolean);
const WRITES_ARGS = /^(?:sed\s+(?:-\S*\s+)*-i|perl\s+-\S*i|tee|set-content|add-content|out-file|sc|ac)\b/i;
function shellChanged(stmt: string): string[] {
  const out: string[] = [];
  for (const m of stmt.matchAll(/(?:^|[^\d&<>])>>?\s*["']?([^\s"'|;&<>]+)/g)) if (CODE.test(m[1])) out.push(m[1]);
  if (WRITES_ARGS.test(stmt)) for (const t of stmt.split(/\s+/).slice(1)) { const f = t.replace(/^["']|["']$/g, ""); if (CODE.test(f)) out.push(f); }
  return out;
}
const isCheck = (stmt: string, own: string[]): boolean =>
  !SHOWS.test((stmt.match(/^[^\s"'|;&<>]+/) ?? [""])[0]) && (CHECK.test(stmt) || own.some((g) => g && stmt.includes(g)));

/** Is the file inside the repo (the session's cwd)? Relative paths are; no root known ⇒ every file counts (the old rule).
 *  Compared case-blind with `/` separators: a Windows path and its root differ only in case and slashes. */
function insideRoot(file: string, root: string): boolean {
  if (!root) return true;
  const norm = (p: string) => p.replace(/\\/g, "/").replace(/\/+$/, "").toLowerCase();
  const f = norm(file);
  if (!/^([a-z]:\/|\/)/.test(f)) return true;
  const r = norm(root);
  return f === r || f.startsWith(r + "/");
}

/** The tool calls the agent made since the last thing the person typed (oldest first). */
export function callsThisTurn(transcriptText: string): Call[] {
  let calls: Call[] = [];
  for (const line of transcriptText.split("\n")) {
    if (!line.trim()) continue;
    let j: { type?: string; message?: { role?: string; content?: unknown }; isMeta?: boolean };
    try { j = JSON.parse(line); } catch { continue; }
    const content = j.message?.content;
    if (j.type === "user" && !j.isMeta) {
      // a person's turn: text, not only tool results (a tool result also arrives as a "user" record)
      const typed = typeof content === "string" ? content.trim() !== "" && !/^<(task-notification|system-reminder)/.test(content.trim())
        : Array.isArray(content) && content.some((c: { type?: string; text?: string }) => c?.type === "text" && !/^\s*<(task-notification|system-reminder)/.test(c.text ?? ""));
      if (typed) calls = [];
      continue;
    }
    if (j.type === "assistant" && Array.isArray(content)) {
      for (const c of content as Array<{ type?: string; name?: string; input?: Record<string, unknown> }>) {
        if (c?.type === "tool_use" && c.name) calls.push({ name: c.name, input: c.input ?? {} });
      }
    }
  }
  return calls;
}

/** null = the turn may end · string = why it may not (the code files changed after the last check).
 *  root = the repo (the session's cwd): a file outside it is not the repo's code - 2026-11-23 a read-only query in the host's
 *  scratch folder held every turn of a warehouse session for hours, the repo's gate green each time. */
export function turnEvidence(transcriptText: string, ownGates: string[] = [], root = ""): string | null {
  const calls = callsThisTurn(transcriptText);
  let changed: string[] = [];
  for (const c of calls) {
    const file = String(c.input.file_path ?? c.input.notebook_path ?? "");
    if (["Write", "Edit", "MultiEdit", "NotebookEdit"].includes(c.name) && CODE.test(file)) {
      if (insideRoot(file, root)) changed.push(file.replace(/\\/g, "/").split("/").slice(-2).join("/"));
      continue;
    }
    const cmd = typeof c.input.command === "string" ? c.input.command : "";
    for (const stmt of STATEMENTS(cmd)) {
      const wrote = shellChanged(stmt).filter((f) => insideRoot(f, root));
      if (wrote.length) { changed.push(...wrote.map((f) => f.replace(/\\/g, "/").split("/").slice(-2).join("/"))); continue; }
      if (isCheck(stmt, ownGates) || runsChanged(stmt, changed)) changed = [];
    }
  }
  if (!changed.length) return null;
  const list = [...new Set(changed)];
  return `Rule_Gate_01_DoneMeansRun: this turn changed code (${list.slice(0, 5).join(" · ")}${list.length > 5 ? ` +${list.length - 5}` : ""}) ` +
    "and ran no check after the last change. Run the repo's check (its gate, tests, type check or lint) and report the result " +
    "with its numbers — or say plainly that it was not run and why.";
}

// Rule 27's vocabulary in what the agent SAYS (2026-10-19: the file hook held the shelves and the prose files, and the sessions
// kept saying "kho" to the user and to each other). The same pattern as hook 02-27 (rule-hooks-src.ts — a parity test holds the
// two equal): "kho" alone names two things, the data warehouse (DW) and the harness store (HS).
export const KHO_WORD = /(^|[^\p{L}])[Kk]ho(?![\p{L}])(?!\s+(?:dữ\s+liệu|hàng))/u;
export const KHO_STOCK = /(tồn|nhập|xuất|kiểm)\s+kho(?![\p{L}])/giu;
export const KHO_QUOTED = /"[^"\n]*"|“[^”\n]*”|`[^`\n]*`/g;

/**
 * What the agent wrote since the last Stop (its text blocks after the last typed line or the last `stop_hook_summary`),
 * oldest first. Text before an earlier Stop was already checked there: a turn woken by another session's message (a META
 * user record, so no typed line) kept a blocked line from the person's last prompt in "this turn" and re-blocked every
 * reply with it (a department repo, 2026-11-12).
 */
export function replyThisTurn(transcriptText: string): string {
  let parts: string[] = [];
  for (const line of transcriptText.split("\n")) {
    if (!line.trim()) continue;
    let j: { type?: string; subtype?: string; message?: { content?: unknown }; isMeta?: boolean };
    try { j = JSON.parse(line); } catch { continue; }
    if (j.type === "system" && j.subtype === "stop_hook_summary") { parts = []; continue; }
    const content = j.message?.content;
    if (j.type === "user" && !j.isMeta) {
      const typed = typeof content === "string" ? content.trim() !== "" && !/^<(task-notification|system-reminder)/.test(content.trim())
        : Array.isArray(content) && content.some((c: { type?: string; text?: string }) => c?.type === "text" && !/^\s*<(task-notification|system-reminder)/.test(c.text ?? ""));
      if (typed) parts = [];
      continue;
    }
    if (j.type === "assistant" && Array.isArray(content)) {
      for (const c of content as Array<{ type?: string; text?: string }>) if (c?.type === "text" && c.text) parts.push(c.text);
    }
  }
  return parts.join("\n");
}

/** null = the reply keeps the vocabulary · string = the lines that say "kho" alone (code and quotes are mentions, not uses). */
export function replyVocab(text: string): string | null {
  const prose = text.replace(/```[\s\S]*?```/g, "");
  const bad = prose.split("\n").filter((l) => KHO_WORD.test(l.replace(KHO_QUOTED, "").replace(KHO_STOCK, "")));
  if (!bad.length) return null;
  return "Rule_Gate_27_HarnessLanguage: this reply says \"kho\" alone, which names two different things — write DW (the data " +
    "warehouse) or HS (the harness store) and send it again:\n" + bad.slice(0, 3).map((l) => "  " + l.trim().slice(0, 110)).join("\n");
}

// Rule 100 in what the agent SAYS: given work moved to a later time on the agent's own (the requester complained about it
// more than twenty times, 04/10-27/11, most in the warehouse repo: "sao cứ đợi đêm quài"). Future times only: "last night"
// is a report, not a deferral.
// 04/12 audit: "phiên sau", "lần chạy sau", "next run" and a clock time ("để 22h chạy") passed
export const DEFER_VI = /(?<![\p{L}])(tối nay|đêm nay|khuya nay|sáng mai|ngày mai|để mai|mai (?:làm|chạy|kiểm|đo|xem)|qua đêm|lượt đêm|chạy đêm|làm đêm|ngoài giờ|đợi (?:tới )?(?:tối|đêm)|chờ (?:tới )?(?:tối|đêm|sáng mai)|phiên sau|lần chạy sau|lượt (?:chạy )?sau|hôm sau|(?:để|đợi|chờ) (?:đến |tới )?(?:lúc )?\d{1,2}(?:h\d{0,2}|:\d{2}))(?![\p{L}])/iu;
export const DEFER_EN = /\b(tonight|overnight|tomorrow|after hours|off-hours|next (?:session|run|turn)|later today)\b/i;
/** The requester's own words that set a time: then the time is theirs, not the agent's deferral. Whole words only: "email"
 *  holds "mai" and let every deferral through (04/12). */
export const NAMES_TIME = /(?<![\p{L}\d])(đêm|tối|khuya|mai|ngoài giờ|night|tonight|tomorrow|after hours|\d{1,2}(?:h\d{0,2}|:\d{2}))(?![\p{L}])/iu;

/** What the person typed in this turn (text blocks of the typed lines), "" when the turn was woken by a notice. */
export function typedThisTurn(transcriptText: string): string {
  const out: string[] = [];
  for (const line of transcriptText.split("\n")) {
    if (!typedLine(line)) { const q = queuedText(line); if (q) out.push(q); continue; } // a message typed mid-turn counts too (06/12)
    try {
      const c = (JSON.parse(line) as { message?: { content?: unknown } }).message?.content;
      if (typeof c === "string") out.push(c);
      else if (Array.isArray(c)) for (const b of c as Array<{ type?: string; text?: string }>) if (b?.type === "text" && b.text) out.push(b.text);
    } catch {
      /* a line that does not parse is not typed text */
    }
  }
  return out.join("\n");
}

/** The person only ASKED what is left (07/12: "rồi m còn việc gì ko"): no work was given, so none is to be done. The block told
 *  the agent to "go on with the work" and it made four commits nobody asked for ("t chỉ hỏi vệc cần làm gì thôi mà"). */
export const ASKS_LEFT = /(còn (?:gì|việc gì|việc nào|gì nữa)(?: (?:làm|cần làm))?|việc gì (?:làm|cần làm|nữa)|cần làm gì|làm gì (?:nữa|tiếp)|what(?:'s| is) left|anything (?:left|else) to do)/iu;

/** null = the reply moves nothing to later · string = the block reason with the lines that do (code and quotes are mentions). */
export function replyDeferral(reply: string, typed = ""): string | null {
  if (typed && NAMES_TIME.test(typed)) return null;
  const prose = reply.replace(/```[\s\S]*?```/g, "");
  const bad = prose.split("\n").filter((l) => {
    const s = l.replace(KHO_QUOTED, "");
    return DEFER_VI.test(s) || DEFER_EN.test(s);
  });
  if (!bad.length) return null;
  if (typed && ASKS_LEFT.test(typed))
    return "Rule_Gate_100_NoDeferral: the person only asked what is left - no work was given, so do NONE of it now. Rewrite the " +
      "reply as the list alone, without a time for any item (no \"next turn\", no \"tomorrow\"), and end the turn:\n" +
      bad.slice(0, 3).map((l) => "  " + l.trim().slice(0, 110)).join("\n");
  return "Rule_Gate_100_NoDeferral: this reply moves given work to a later time (tonight · overnight · tomorrow · the next run) on " +
    "the agent's own. Do it now, as a loop - run, measure, fix, run again - until it is measured done; a long run starts now in " +
    "the background and is watched; a real blocker is one line with its measurement, never a date. Only the requester names a " +
    "later time. Rewrite the reply and go on with the work:\n" + bad.slice(0, 3).map((l) => "  " + l.trim().slice(0, 110)).join("\n");
}

// The agent's own words that a law was broken or a skill skipped, and the parts it names (plan/38 §9: a door that missed is
// found from the agent's admission too, not only from the person's complaint).
const ADMIT = /(lỗi (của|do) (tôi|mình|em)|tôi (đã )?(vi phạm|bỏ qua|bỏ sót|quên|làm sai)|\btôi sai\b|\bmy (mistake|fault)\b|\bI (broke|missed|skipped|forgot|violated)\b)/iu;
// a skill's name has several parts (Skill_Db_Base, Skill_Harness_RuleGate)
const PART_NAME = /\b(?:Rule_(?:Gate|Keys|Core)_\d+_[A-Za-z]+|Skill_[A-Z][A-Za-z]*(?:_[A-Z][A-Za-z]*)*)\b/g;

/** null = no admission · string = the block reason: the reply admits breaking a named law or skill and records nothing. */
export function replyAdmission(reply: string): string | null {
  const prose = reply.replace(/```[\s\S]*?```/g, "");
  if (!ADMIT.test(prose) || /gates learn/.test(prose)) return null;
  const parts = [...new Set(prose.match(PART_NAME) ?? [])].slice(0, 5);
  if (!parts.length) return null;
  return "Late door (your own words): this reply says a law or skill was broken or skipped - " + parts.join(" · ") + ". If its " +
    "reminder should have shown before the act and did not, record the act so no repo misses it again, in one step: " +
    "`zemory gates learn " + parts[0] + " --act \"<the call>\"` (or a request: `zemory gates learn " + parts[0] + " \"<the request>\"`; " +
    "add `--keyword` when the door does not catch it yet). A fault a hook caught in time is not a missed door: say so in one line.";
}

/** Is this transcript line something the person typed (not a tool result, a meta record or a host notice)? */
export function typedLine(line: string): boolean {
  if (!line.includes('"user"')) return false;
  let j: { type?: string; message?: { content?: unknown }; isMeta?: boolean };
  try { j = JSON.parse(line); } catch { return false; }
  if (j.type !== "user" || j.isMeta) return false;
  const content = j.message?.content;
  return typeof content === "string" ? content.trim() !== "" && !/^<(task-notification|system-reminder)/.test(content.trim())
    : Array.isArray(content) && content.some((c: { type?: string; text?: string }) => c?.type === "text" && !/^\s*<(task-notification|system-reminder)/.test(c.text ?? ""));
}

/**
 * The current turn of a transcript: its lines from the last thing the person typed to the end, read BACKWARDS in chunks.
 * The Stop hook read and parsed the whole file on every turn end; a long session's transcript is tens of MB on the
 * container's 9p mount, and that held the daemon's event loop for 20-50 s (measured through the inspector, 2026-11-09).
 * Equal for callsThisTurn/replyThisTurn: both reset at the last typed line anyway. No typed line ⇒ the whole file.
 */
export function readTurn(path: string, chunk = 256 * 1024): string {
  const fd = openSync(path, "r");
  try {
    let pos = fstatSync(fd).size;
    let tail = Buffer.alloc(0);
    while (pos > 0) {
      const n = Math.min(chunk, pos);
      pos -= n;
      const buf = Buffer.alloc(n);
      readSync(fd, buf, 0, n, pos);
      tail = Buffer.concat([buf, tail]);
      // the first line may be cut by the chunk edge: a cut piece never parses as a record (quotes inside a JSON string are
      // escaped), so it can never pass for a typed line; the next chunk completes it
      const lines = tail.toString("utf8").split("\n");
      for (let i = lines.length - 1; i >= 0; i--) {
        if (typedLine(lines[i])) return lines.slice(i).join("\n");
      }
    }
    return tail.toString("utf8");
  } finally {
    closeSync(fd);
  }
}

/** The Stop hook's answer: a block decision once per turn, nothing otherwise (fail-open on any error). */
export function stopDecision(
  payload: { transcript_path?: unknown; stop_hook_active?: unknown; cwd?: unknown },
  ownGates: string[] = [],
  checks: { evidence?: boolean; vocab?: boolean; defer?: boolean; learn?: boolean; lang?: boolean; verify?: boolean; handback?: boolean; commitask?: boolean; quiet?: boolean } = { evidence: true },
): string {
  if (payload.stop_hook_active === true) return "";
  const p = typeof payload.transcript_path === "string" ? payload.transcript_path : "";
  if (!p) return "";
  try {
    const text = readTurn(p);
    const root = typeof payload.cwd === "string" ? payload.cwd : "";
    const reply = checks.vocab || checks.defer || checks.learn || checks.lang || checks.verify || checks.handback || checks.commitask ? replyThisTurn(text) : "", last = root && existsSync(join(root, REPLY_DOOR_AT)) ? finalReply(text) : reply;
    const why = [
      checks.evidence ? turnEvidence(text, ownGates, root) : null,
      checks.vocab ? replyVocab(last) : null,
      checks.defer ? replyDeferral(last, typedThisTurn(text)) : null,
      checks.learn ? replyAdmission(reply) : null,
      checks.lang ? replyLanguage(last, personWords(p, typedThisTurn(text))) : null,
      checks.verify ? replyUnverified(reply, callsThisTurn(text).length) : null,
      checks.handback ? replyHandback(last) : null,
      checks.handback ? replyWaits(last) : null,
      checks.commitask ? replyCommitAsk(last) : null,
      checks.quiet ? replyToQuiet(text) : null,
    ].filter((x): x is string => Boolean(x));
    // each block quotes the law it applies, verbatim, once per law (the requester 06/12)
    const quoted = new Set<string>();
    const withLaw = why.map((w) => {
      const q = lawQuote(root, w);
      if (!q || quoted.has(q)) return w;
      quoted.add(q);
      return w + q;
    });
    return why.length ? JSON.stringify({ decision: "block", reason: withLaw.join("\n\n") }) : "";
  } catch {
    return "";
  }
}
