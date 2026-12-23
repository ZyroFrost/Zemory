// The context at the end of every turn (the `stop` hook; moved here from capture-hook.ts, which had grown past the size cap of
// Rule_Gate_101): measure it against the session's close point (docs/close-point.ts), keep the durable ledger the app and the
// prompt hook read, learn where models compact, and - past the close point, in a repo whose sessions close with the skill
// harness-session-close - push the session to close its books and hand over (the person 23/12, item B: past the threshold the
// Stop hook tells the agent to finish the work in hand, run the close skill, then `zemory next`, with no one to remind it).
import { existsSync, mkdirSync, readdirSync, readFileSync, statSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join } from "node:path";
import { findProjectRoot } from "../core/config.js";
import { writeFileAtomic } from "../util/fs-atomic.js";
import { toLocalPath } from "../util/hostpath.js";
import { closeVerdict, learnCompactPoints } from "./close-state.js";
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

/** The repo closes its sessions with the skill harness-session-close (a harness repo that carries it). */
function closesItsSessions(root: string): boolean {
  return existsSync(join(root, ".claude", "skills", "harness-session-close", "SKILL.md")) ||
    existsSync(join(root, "docs", "agent", "03_SKILLS", "Skill_Harness_SessionClose"));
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

/** The text that makes the agent go on and close (the reason of a Stop `decision: block`). */
export function closePushText(v: { percent: number; point: number; at: number }, model: string, used: number): string {
  return (
    `[zemory] Close point reached: this session's context is at ${v.percent}% of where ${model || "its model"} compacts ` +
    `(${used} of about ${v.point} tokens; it closes at ${v.at}). Close the books now, without waiting for the person ` +
    "(skill harness-session-close § A spent session hands over by itself):\n" +
    "1. Finish the work in hand to a safe step, or stop at a safe step and write it in 04_TODO as [~] with how far it got and " +
    "the next step. Start no new work.\n" +
    "2. Run the skill harness-session-close in full.\n" +
    '3. Run `zemory next --check`, then `zemory next --next "<the first open item>"`, and end the turn with one line.\n' +
    "The person can stop this at any time: their word wins over this note."
  );
}

/** At `stop`: measure, write the ledger, learn the compactions. `over`: past the close point; `push`: the text that makes the
 *  session close now, "" when none is due. */
export function measureAtStop(payload: any, path: string): { over: boolean; push: string } {
  const usage = readContextUsage(path);
  if (!usage || usage.window === null) return { over: false, push: "" }; // an unknown denominator writes no number
  const sid = String(payload?.session_id ?? path);
  const prev = readContextState(sid);
  const sc = scanCompactions(path, prev?.scannedTo ?? 0);
  if (sc?.autos.length) learnCompactPoints(sc.autos);
  const compacted = Boolean(prev?.compacted) || Boolean(sc?.compacted);
  const closedSince = sc?.compacted ? sc.closedAfter : Boolean(prev?.closedSince) || Boolean(sc?.closedAny);
  const model = String(usage.model || sc?.model || prev?.model || "");
  const v = closeVerdict({ used: usage.tokens, model, compacted, closedSince });
  const compactions = (prev?.compactions ?? 0) + (sc?.count ?? 0);
  const preTokensSum = (prev?.preTokensSum ?? 0) + (sc?.preTokensSum ?? 0);
  let push = "";
  // never twice in one stop chain (`stop_hook_active`: the agent already goes on), and again only after PUSH_AGAIN_MS
  if (v.over && !closedSince && !payload?.stop_hook_active && !(Date.now() - Date.parse(prev?.pushedAt ?? "") < PUSH_AGAIN_MS)) {
    let opened: string | null = null;
    try {
      opened = launchCwd(path, statSync(path).size); // the repo is where the session was opened, not where it stands now
    } catch {
      opened = null;
    }
    const root = findProjectRoot(toLocalPath(opened || String(payload?.cwd ?? "")) || ".");
    if (root && closesItsSessions(root) && interactive(String(payload?.session_id ?? ""))) push = closePushText(v, model, usage.tokens);
  }
  writeContextState(sid, {
    percent: v.percent, tokens: usage.tokens, window: v.point, threshold: v.threshold, over: v.over, at: new Date().toISOString(),
    compactions, preTokensSum, totalTokens: preTokensSum + usage.tokens, scannedTo: sc?.scannedTo ?? prev?.scannedTo ?? 0,
    model, compacted, closedSince, closeAt: v.at, pushedAt: push ? new Date().toISOString() : prev?.pushedAt,
  });
  return { over: v.over, push };
}
