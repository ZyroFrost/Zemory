// The context at the end of every turn (the `stop` hook; moved here from capture-hook.ts, which had grown past the size cap of
// Rule_Gate_101): measure it against the session's close point (docs/close-point.ts), keep the durable ledger the app and the
// prompt hook read, learn where models compact, and - past the close point, in a repo whose sessions close with the skill
// harness-session-close - push the session to close its books and hand over (the person 23/12, item B: past the threshold the
// Stop hook tells the agent to finish the work in hand, run the close skill, then `zemory next`, with no one to remind it).
// The same measure speaks at two more doors, right after a compaction and at the next line the person types (27/12: a turn of
// 15 hours and 14 compactions had no stop, the 8 turns after it each ended with a question, and the push never came).
import { closeSync, existsSync, fstatSync, mkdirSync, openSync, readdirSync, readFileSync, readSync, statSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join } from "node:path";
import { findProjectRoot, harnessPathsAt } from "../core/config.js";
import { writeFileAtomic } from "../util/fs-atomic.js";
import { toLocalPath } from "../util/hostpath.js";
import { clearPending, closeVerdict, learnCompactPoints } from "./close-state.js";
import { readContextUsage, scanCompactions } from "./context-guard.js";
import { currentMemoryDir } from "./db.js";
import { launchCwd } from "./ingest.js";

/**
 * A durable ledger of "what % of context this session is at" — written at `stop`, read by the app and by `prompt`.
 * Why it exists (bug measured 2026-09-02): the context check sat ONLY in the `prompt` branch while context swells during the
 * assistant's turn, so a session that filled up and ended without the person typing more never reported: 8 of 40 real
 * sessions crossed the threshold, 7 were missed. Since 23/12 `percent` is the share of the session's COMPACTION POINT.
 */
export interface ContextState {
  /** % of the compaction point at write time. */
  percent: number;
  /** Tokens in use. */
  tokens: number;
  /** The denominator: where the session's model compacts (docs/close-point.ts). */
  window: number;
  /** The close point as % of `window`, kept so the app does not have to guess which threshold applied. */
  threshold: number;
  /** Whether the close point was reached. */
  over: boolean;
  /** Write timestamp (ISO). */
  at: string;
  /** Times the session HAS BEEN COMPACTED, accumulated across turns (after a compaction `percent` drops to ~30%). */
  compactions?: number;
  /** Sum of `preTokens` of the compactions — tokens spent and then compacted away. */
  preTokensSum?: number;
  /** Total tokens the session has SPENT = `preTokensSum` + the current `tokens`: its real size. */
  totalTokens?: number;
  /** Which byte of the transcript was scanned up to (the next turn reads only the new part). */
  scannedTo?: number;
  /** The model that answered last; whether the session was ever compacted; whether harness-session-close ran since. */
  model?: string;
  compacted?: boolean;
  closedSince?: boolean;
  /** The close point in tokens, and when the session was last pushed to close (ISO). */
  closeAt?: number;
  pushedAt?: string;
  /** A close is owed: the session passed its close point (or compacted on its own) and has not run the close skill since;
   *  `owedThrough`: a compaction came before that close, so the debt stands under the point too. */
  owed?: boolean;
  owedThrough?: boolean;
}

const statePath = (sessionId: string, dir?: string): string =>
  join(dir ?? join(currentMemoryDir(), "context-guard"), `${sessionId.replace(/[^\w.-]/g, "_")}.ctx.json`);

/** Reads a session's context ledger; missing / broken ⇒ null. */
export function readContextState(sessionId: string, dir?: string): ContextState | null {
  try {
    const p = statePath(sessionId, dir);
    if (!existsSync(p)) return null;
    const s = JSON.parse(readFileSync(p, "utf8")) as ContextState;
    return typeof s?.percent === "number" && Number.isFinite(s.percent) ? s : null;
  } catch {
    return null;
  }
}

/** Writes the ledger. Fail-open: an observation layer, losing it must not break the load (constitution article 9). */
function writeContextState(sessionId: string, s: ContextState): void {
  try {
    const p = statePath(sessionId);
    mkdirSync(dirname(p), { recursive: true });
    writeFileAtomic(p, JSON.stringify(s));
  } catch {
    // fail-open
  }
}

/** A session pushed once and still not closed (the person stopped the close, or the agent finishes work in hand first) hears
 *  it again only after this span: the person decides whether work goes on, the push only keeps the close from being forgotten. */
export const PUSH_AGAIN_MS = 20 * 60_000;

/** The repo closes its sessions with the skill harness-session-close: its harness carries the skill's own folder (the copy a host
 *  loads in `.claude/skills` is no sign of it, Cons_Gate_09_Purpose). */
function closesItsSessions(root: string): boolean {
  return existsSync(join(harnessPathsAt(root).agent, "03_SKILLS", "Skill_Harness_SessionClose"));
}

/** The host's record of the session says it runs in a window the person sees, not a `claude -p` run of a tool or an agent. */
function interactive(sessionId: string): boolean {
  const dir = join(process.env.ZEMORY_CLAUDE_HOME || join(homedir(), ".claude"), "sessions");
  try {
    for (const f of readdirSync(dir)) {
      if (!f.endsWith(".json")) continue;
      try {
        const j = JSON.parse(readFileSync(join(dir, f), "utf8")) as { sessionId?: string; kind?: string };
        if (j.sessionId === sessionId) return j.kind === undefined || j.kind === "interactive";
      } catch {
        // a record the host is rewriting right now
      }
    }
  } catch {
    // no registry: no session this push serves
  }
  return false;
}

/** An agent this session started stands at the end of its own window: the host runs the hook of a compaction for an agent's one
 *  too, with this session's transcript in the payload, and the push would send the agent to close its launcher's books. Measured
 *  27/12: at 10 of 10 such compactions the agent held 96% or more of its point; of 558 compactions of the sessions themselves 3
 *  had an agent at 90% then (nothing is said at those: a later door says it). */
function agentFull(path: string): boolean {
  const dir = join(path.replace(/\.jsonl$/i, ""), "subagents");
  try {
    return readdirSync(dir, { recursive: true, encoding: "utf8" }).some((f) => f.endsWith(".jsonl") &&
      Date.now() - statSync(join(dir, f)).mtimeMs < 15 * 60_000 && (readContextUsage(join(dir, f))?.percent ?? 0) >= 90);
  } catch {
    return false; // it started none
  }
}

/** The text that makes the agent go on and close (the reason of a Stop `decision: block`, or a note at the other two doors). The
 *  work in hand is carried to its end first, never cut off at a safe step (the person 23/12: the close finishes the work in
 *  progress, it does not cut it). `used` 0: the size after the compaction is not known yet. */
export function closePushText(v: { percent: number; point: number; at: number }, model: string, used: number, compactedFirst = false): string {
  const head = compactedFirst
    ? "[zemory] Close owed: this session passed its close point and was compacted before it closed its books" +
      (used ? ` (its context is now ${used} of about ${v.point} tokens where ${model || "its model"} compacts).` : ".")
    : `[zemory] Close point reached: this session's context is at ${v.percent}% of where ${model || "its model"} compacts ` +
      `(${used} of about ${v.point} tokens; it closes at ${v.at}).`;
  return (
    head + " Close the books once the work in hand is done, without waiting for the person " +
    "(skill harness-session-close § A spent session hands over by itself):\n" +
    "1. Finish the work in hand: carry it to its end and measure it, never cut it off half-way (it is the item under way; the " +
    "rest of a list goes on in the next conversation by itself); a run of your own still going is waited for. Start no new " +
    "work beside it. Only work that waits on something outside this session (the person, another repo, a scheduled run) goes to " +
    "04_TODO as [~] with what it waits for and the next step.\n" +
    "2. Run the skill harness-session-close in full.\n" +
    '3. Run `zemory next --check`, then `zemory next --next "<the first open item>"`, and end the turn with one line.\n' +
    "The person can stop this at any time: their word wins over this note."
  );
}

/** The reply ends with a question to the person (its last paragraph ends with "?"): the turn waits for their answer, and a
 *  push now would cut the talk off - it comes at a later stop, once the answer is in and the work is done. */
export function asksThePerson(reply: string): boolean {
  const paras = String(reply ?? "").replace(/\r/g, "").split(/\n[ \t]*\n/).map((p) => p.trim()).filter(Boolean);
  return /[?？][\s"'”’»)\]*_`]*$/.test(paras[paras.length - 1] ?? "");
}

/** The reply the turn ended with: the host hands it in the payload; else the assistant's last text after the last user record
 *  (a person's line or a tool result), read from the tail of the transcript. */
function finalReplyOf(payload: any, path: string): string {
  const handed = payload?.last_assistant_message;
  if (typeof handed === "string" && handed.trim()) return handed;
  let fd: number | null = null;
  try {
    fd = openSync(path, "r");
    const size = fstatSync(fd).size, n = Math.min(size, 256 * 1024), buf = Buffer.alloc(n);
    readSync(fd, buf, 0, n, size - n);
    const lines = buf.toString("utf8").split("\n");
    for (let i = lines.length - 1; i >= 0; i--) {
      let rec: any;
      try {
        rec = JSON.parse(lines[i]);
      } catch {
        continue; // a blank line, or one cut by the tail's edge
      }
      if (rec?.type === "user") return "";
      if (rec?.type !== "assistant" || !Array.isArray(rec?.message?.content)) continue;
      const text = rec.message.content.filter((c: any) => c?.type === "text").map((c: any) => String(c.text ?? "")).join("\n");
      if (text.trim()) return text;
    }
  } catch {
    // unreadable: nothing to judge
  } finally {
    if (fd !== null) closeSync(fd);
  }
  return "";
}

/** Where a session hears that it should close: the end of a turn, a line the person typed, the start after a compaction. */
type Door = "stop" | "prompt" | "compact";

/** Measure, write the ledger, learn the compactions. `over`: past the close point; `push`: the text that makes the session close
 *  now, "" when none is due at this door. The host writes a compaction into the transcript only after its hook has answered: at
 *  `compact` the last answer on disk still holds the size the session was compacted at. */
function measure(payload: any, path: string, door: Door): { over: boolean; push: string } {
  const usage = readContextUsage(path);
  if (!usage || usage.window === null) return { over: false, push: "" }; // an unknown denominator writes no number
  const sid = String(payload?.session_id ?? path);
  const prev = readContextState(sid);
  const sc = scanCompactions(path, prev?.scannedTo ?? 0, prev?.model ?? "");
  if (sc?.autos.length) learnCompactPoints(sc.autos);
  const compacted = Boolean(prev?.compacted) || Boolean(sc?.compacted);
  const closedSince = sc?.compacted ? sc.closedAfter : Boolean(prev?.closedSince) || Boolean(sc?.closedAny);
  const model = String(usage.model || sc?.model || prev?.model || "");
  const v = closeVerdict({ used: usage.tokens, model, compacted, closedSince });
  const compactions = (prev?.compactions ?? 0) + (sc?.count ?? 0);
  const preTokensSum = (prev?.preTokensSum ?? 0) + (sc?.preTokensSum ?? 0);
  // The close owed, read on what this door scanned: owed from the door that finds the session past its close point (under it at
  // the one before) or an automatic compaction made past it (judged on the context it held then; one Claude Code made after
  // the session sat idle, under the point, owes nothing), until the close skill runs - a close run before the crossing does not
  // count, and a compaction that came first does not cancel it; under the point with no compaction since (a model with a
  // larger window now) nothing is owed. A ledger of the build before this one carries no `owed`.
  let owed = prev ? (prev.owed ?? Boolean(prev.over && !prev.closedSince)) : false;
  let through = owed && Boolean(prev?.owedThrough);
  const passed = (sc?.autos ?? []).some((a) => closeVerdict({ used: a.pre, model: a.model || model, compacted: false, closedSince: false }).over);
  if ((v.over && !prev?.over) || passed) owed = true;
  if (owed && sc?.compacted) through = true;
  if (sc?.compacted ? sc.closedAfter : sc?.closedAny) owed = false;
  if (!v.over && !through) owed = false;
  if (!owed) through = false;
  let push = "";
  // never twice in one stop chain (`stop_hook_active`: the agent already goes on); never while a /clear waits for this turn to
  // end (the books are closed; the debt stays in the ledger, a clear that fails is told again); again only after PUSH_AGAIN_MS,
  // but at once after a compaction, which drops what was told before it
  const again = door === "compact" || !(Date.now() - Date.parse(prev?.pushedAt ?? "") < PUSH_AGAIN_MS);
  if (owed && again && !payload?.stop_hook_active && !clearPending(sid)) {
    let opened: string | null;
    try {
      opened = launchCwd(path, statSync(path).size); // the repo is where the session was opened, not where it stands now
    } catch {
      opened = null;
    }
    const root = findProjectRoot(toLocalPath(opened || String(payload?.cwd ?? "")) || ".");
    // a turn that ends with a question to the person is not cut off: the push comes at the line they answer with
    const held = door === "stop" ? asksThePerson(finalReplyOf(payload, path)) : door === "compact" && agentFull(path);
    if (root && closesItsSessions(root) && interactive(String(payload?.session_id ?? "")) && !held) {
      push = door === "compact" ? closePushText(v, model, 0, true) : closePushText(v, model, usage.tokens, !v.over);
    }
  }
  writeContextState(sid, {
    percent: v.percent, tokens: usage.tokens, window: v.point, threshold: v.threshold, over: v.over, at: new Date().toISOString(),
    compactions, preTokensSum, totalTokens: preTokensSum + usage.tokens, scannedTo: sc?.scannedTo ?? prev?.scannedTo ?? 0,
    model, compacted, closedSince, closeAt: v.at, pushedAt: prev?.pushedAt, owed, owedThrough: through,
  });
  return { over: v.over, push };
}

/** The measure at the end of a turn. The Stop hook may still hold the push back for a block of its own: it marks the one it sends. */
export const measureAtStop = (payload: any, path: string): { over: boolean; push: string } => measure(payload, path, "stop");

/** The push at the other two doors: it goes out in that hook's own answer, so its clock starts here. */
export function pushAt(door: "prompt" | "compact", payload: any): string {
  try {
    const path = payload?.transcript_path ?? payload?.transcriptPath;
    const push = path ? measure(payload, String(path), door).push : "";
    if (push) markPushed(payload);
    return push;
  } catch {
    return ""; // fail-open (constitution article 9)
  }
}

/** The push went out (the Stop hook returned it): the clock of PUSH_AGAIN_MS starts now. A push another block held back starts
 *  nothing (23/12: a stop that blocked on Rule_Gate_01 recorded a push the session never saw, and it heard none for 20 min). */
export function markPushed(payload: any): void {
  const sid = String(payload?.session_id ?? payload?.transcript_path ?? payload?.transcriptPath ?? "");
  const s = sid ? readContextState(sid) : null;
  if (s) writeContextState(sid, { ...s, pushedAt: new Date().toISOString() });
}
