// DOOR REMINDERS, every time a door opens (the person 19/12, measured on 350 sessions · 132 real misses): a reminder shown
// once per session caught 8% of the misses, the same reminder shown every time its door opens caught 58% - a miss comes
// turns after the law was shown, so the moment matters, not the law being somewhere in the context. Cost: the whole law
// every time is 23.5k characters a turn; the whole law the first time in a segment (a session start or a compaction opens
// a new one) and one line after that catches the same 58%.
//
// Two layers share this: A - the person's prompt (capture-hook ruleReminders); B - the text the agent wrote before a tool
// call, and the call itself against the door's `act` pattern (the PreToolUse hook `zemory hook memory-guard`, which runs
// before every writing call already, so B adds no process). A wrong reminder costs one line: the agent rereads the law and
// goes on when it does not apply (the person: "nhắc sai thì cứ chú thích, agent đọc lại thấy không sai thì bỏ qua").
// Fail-open everywhere (HP article 9): an error is no reminder.
import { closeSync, existsSync, fstatSync, mkdirSync, openSync, readFileSync, readSync, statSync } from "node:fs";
import { dirname, join, relative } from "node:path";
import { writeFileAtomic } from "../util/fs-atomic.js";
import { currentMemoryDir } from "./db.js";
import { toLocalPath } from "../util/hostpath.js";
import type { PromptGate } from "../docs/store.js";

const flagFile = (sid: string, kind: string): string =>
  join(currentMemoryDir(), "context-guard", `${sid.replace(/[^\w.-]/g, "_")}.${kind}`);

/**
 * The words of a door's reminder. A law: one line, at most once a turn (`turnAt` = when the person's message of this turn was
 * written; a flag newer than that means this turn showed it already, "" then). The whole law the first time was measured to
 * catch no more than the line (58% both) and was ~85% of the reminders' cost (20/12), so the agent opens the file itself.
 * A skill reminder keeps its own text.
 */
export function doorText(g: PromptGate, sid: string, _transcript: string, root = "", turnAt = 0): string {
  if (!g.part) return g.text;
  if (!sid) return doorLine(g, root);
  const flag = flagFile(sid, g.kind);
  let shownAt = 0;
  try { shownAt = statSync(flag).mtimeMs; } catch { /* never shown */ }
  if (turnAt && shownAt >= turnAt) return "";
  try { mkdirSync(dirname(flag), { recursive: true }); writeFileAtomic(flag, new Date().toISOString()); } catch { /* fail-open */ }
  return doorLine(g, root);
}

/** One line: the law's name and file, or the skill reminder's first sentence, with the note that it may not apply. */
export function doorLine(g: PromptGate, root = ""): string {
  const note = "may apply here - if unsure reread it; if it does not apply, ignore this line.";
  if (g.part && g.dir) {
    const file = join(g.dir, `${g.part}.md`);
    const rel = root ? relative(root, file).replace(/\\/g, "/") : file.replace(/\\/g, "/");
    return `[zemory] Again: ${g.part} (${rel}) ${note}`;
  }
  const head = g.text.split("\n")[0].replace(/^\[zemory\]\s*/, "");
  return `[zemory] Again (${g.kind}): ${head.length > 220 ? head.slice(0, 220) + "…" : head} - ${note}`;
}

/** The text of a tool call a door's `act` pattern is matched against (the same shape as the guard's act-doors.cjs). */
export function callText(payload: any): string {
  const tool = String(payload?.tool_name ?? "");
  const ti = payload?.tool_input ?? {};
  if (typeof ti.command === "string") return ti.command;
  const file = String(ti.file_path ?? ti.notebook_path ?? "").replace(/\\/g, "/");
  const withPath = (body: string): string => (file ? file + "\n" : "") + body;
  if (tool === "Write") return withPath(String(ti.content ?? ""));
  if (tool === "Edit") return withPath(String(ti.new_string ?? ""));
  if (tool === "MultiEdit") return withPath((ti.edits ?? []).map((e: any) => String(e?.new_string ?? "")).join("\n"));
  if (tool === "NotebookEdit") return withPath(String(ti.new_source ?? ""));
  return "";
}

const textOf = (c: unknown): string =>
  typeof c === "string" ? c : Array.isArray(c) ? c.filter((p) => p?.type === "text").map((p) => String(p.text ?? "")).join("\n") : "";

/**
 * The text the agent wrote since the last call this layer judged: the assistant text records after the record the state
 * file names, back to the person's last typed message at most. The state then names the newest record, so a text is judged
 * once even when calls with no hook (a Read) came between.
 */
export function freshAgentText(transcript: string, sid: string, turn: { at: number } = { at: 0 }): string {
  const file = toLocalPath(transcript);
  const state = flagFile(sid, "door-b");
  let seen = "";
  try { seen = readFileSync(state, "utf8").trim(); } catch { /* first call */ }
  let fd: number;
  try { fd = openSync(file, "r"); } catch { return ""; }
  let lines: string[];
  try {
    const size = fstatSync(fd).size, n = Math.min(size, 2 * 1024 * 1024), buf = Buffer.alloc(n);
    readSync(fd, buf, 0, n, size - n);
    lines = buf.toString("utf8").split("\n");
  } finally { closeSync(fd); }
  const parts: string[] = [];
  let newest = "", passed = false;
  for (let i = lines.length - 1; i >= 0; i--) {
    let o: any;
    try { o = JSON.parse(lines[i]); } catch { continue; }
    if (o?.uuid && o.uuid === seen) passed = true; // judged already: read on only to find where the turn starts
    if (o?.type === "assistant") {
      if (passed) continue;
      newest ||= String(o.uuid ?? "");
      const t = textOf(o.message?.content);
      if (t.trim()) parts.unshift(t);
      continue;
    }
    const c = o?.type === "user" && !o.isMeta && o.message?.content;
    if (typeof c === "string" && c.trim() && !/^\s*</.test(c)) { turn.at = Date.parse(o.timestamp ?? "") || 0; break; } // the person's own message: this turn starts here
  }
  if (newest) try { mkdirSync(dirname(state), { recursive: true }); writeFileAtomic(state, newest); } catch { /* fail-open */ }
  return parts.join("\n");
}

/** The agent's own words only: code blocks, `code`, "quotes", “quotes” and > lines are what it cites, not what it says
 *  (20/12: layer C fired on a reply quoting its own test sentence). */
export const unquoted = (s: string): string =>
  s.replace(/```[\s\S]*?```/g, " ").replace(/`[^`\n]*`/g, " ").replace(/"[^"\n]*"/g, " ").replace(/“[^”\n]*”/g, " ")
    .split("\n").filter((l) => !/^\s*>/.test(l)).join("\n");

/** Which doors open on this call (layer B): the door's prompt pattern on the fresh agent text (the model's verdict where it
 *  has one), or its act pattern on the call. */
export function doorsOnCall(
  gates: PromptGate[], text: string, call: string, verdicts: Map<string, boolean>, matches: (re: string, s: string) => boolean,
): PromptGate[] {
  // law doors only (g.part): the 58% was measured on them; a skill door on the agent's own words fired on most calls
  return gates.filter((g) => {
    if (!g.part) return false;
    const said = text.trim() ? (g.part && verdicts.has(g.part) ? verdicts.get(g.part)! : matches(g.re, text)) : false;
    const act = (g as PromptGate & { act?: string }).act;
    let acted = false;
    if (act && call) try { acted = new RegExp(act, "i").test(call); } catch { /* a bad pattern never matches */ }
    return said || acted;
  });
}

/** Layer B at a PreToolUse: the reminders for the doors this call opens, joined, or "". */
export async function callReminders(payload: any): Promise<string> {
  try {
    const sid = String(payload?.session_id ?? "");
    const transcript = String(payload?.transcript_path ?? "");
    const { sessionDir } = await import("./mail.js");
    const cwd = sessionDir(sid, String(payload?.cwd ?? "")); // the session's own repo, not where its shell stands (22/12)
    if (!sid || !transcript || !cwd || !existsSync(toLocalPath(transcript))) return "";
    const { promptGatesAt } = await import("./capture-hook.js");
    const { modelVerdicts } = await import("../training/prompt-gates/04_export.js");
    const { promptMatches } = await import("../docs/harness-names.js");
    const { findProjectRoot } = await import("../core/config.js");
    const gates = promptGatesAt(cwd);
    if (!gates.length) return "";
    const turn = { at: 0 };
    const text = unquoted(freshAgentText(transcript, sid, turn));
    const call = callText(payload);
    if (!text.trim() && !call) return "";
    const verdicts = text.trim() ? modelVerdicts(text, gates) : new Map<string, boolean>();
    const root = findProjectRoot(toLocalPath(cwd)) ?? toLocalPath(cwd);
    return doorsOnCall(gates, text, call, verdicts, promptMatches).map((g) => doorText(g, sid, transcript, root, turn.at)).filter(Boolean).join("\n");
  } catch {
    return "";
  }
}

/**
 * Layer C, the end of the turn: the law doors on the final reply, for the laws whose door there tells a miss from a quiet turn
 * (measured 20/12 on the same 132 misses: 100 fires on 6% of quiet replies and 37% of its misses, 07 on 2.5% and 20%; every
 * door on every reply fired on 95% of quiet turns, 11 alone on 63% with no lift). A+B+C caught 64% against 58%, one extra step
 * on 7% of quiet turns. The Stop hook blocks once with this text; the second stop of the turn passes (`stop_hook_active`).
 * OFF since 21/12 (the user: "làm hết và test lại đi"): 07 fired on replies that only listed what waits on the person, one step a turn for nothing. */
export const END_DOORS = new Set<string>(); // was ["Rule_100", "Rule_07"]; a caller passes its own set to turn it on
export function endDoorReminder(
  reply: string, gates: PromptGate[], verdict: (text: string, gates: PromptGate[]) => Map<string, boolean>,
  matches: (re: string, s: string) => boolean, root = "", ends: Set<string> = END_DOORS,
): string | null {
  const mine = gates.filter((g) => g.part && ends.has(g.part.replace(/^Rule_(?:Gate|Keys|Core)_(\d+)_.*$/, "Rule_$1")));
  reply = unquoted(reply);
  if (!reply.trim() || !mine.length) return null;
  const said = verdict(reply, mine);
  const hit = mine.filter((g) => (said.has(g.part!) ? said.get(g.part!)! : matches(g.re, reply)));
  if (!hit.length) return null;
  return "REMINDER (end of turn): this reply may break " + hit.map((g) => doorLine(g, root).replace(/^\[zemory\] Again: /, "").replace(/ may apply here.*$/, "")).join(" · ") +
    ". Reread the law; if the reply breaks it, fix it now (do the work, or write the reply again); if it does not, end the turn as it is - this reminder shows once per turn.";
}
