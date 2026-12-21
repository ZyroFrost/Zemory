// The watch of the agent sessions themselves (the person 06/12: "check whether each session hangs", shown on each session
// of the Sessions list). Claude Code writes one file per open session in ~/.claude/sessions/<pid>.json with its status
// ("busy" while a turn runs). This code judges each in code: closed (its process is gone), working, idle, waiting (the host
// asks the person) or stuck - busy while its transcript has not grown for STUCK_MS. A stuck session cannot be woken (it is
// mid-turn, no hook runs), so the daemon tells the person with one Windows toast per stuck episode.
import { existsSync, mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { homedir, tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { toast } from "../platform/toast.js";

/** A foreground tool call may wait up to 10 min with no transcript line; past that a busy turn with no growth is stuck. */
export const STUCK_MS = 12 * 60_000;

export type SessionState = "working" | "idle" | "waiting" | "stuck";
export interface LiveSession { session: string; name: string; cwd: string; state: SessionState; quietMs: number; status: string; pid?: number }

const claudeDir = (): string => process.env.CLAUDE_CONFIG_DIR || join(homedir(), ".claude");

const alive = (pid: number): boolean => {
  if (!(pid > 0)) return false;
  try {
    process.kill(pid, 0);
    return true;
  } catch (e) {
    return (e as NodeJS.ErrnoException).code === "EPERM";
  }
};

/** The transcript of a session: <claude>/projects/<any>/<session>.jsonl. Newest write time, or 0 when not found. */
function transcriptAt(root: string, session: string): number {
  let best = 0;
  try {
    for (const proj of readdirSync(join(root, "projects"))) {
      const f = join(root, "projects", proj, `${session}.jsonl`);
      if (existsSync(f)) best = Math.max(best, statSync(f).mtimeMs);
    }
  } catch {
    /* no projects folder */
  }
  return best;
}

/** One session file judged. Pure, for the tests. */
export function judgeSession(status: string, statusAt: number, transcriptMs: number, now: number): { state: SessionState; quietMs: number } {
  const quietMs = now - Math.max(statusAt || 0, transcriptMs || 0);
  if (status === "busy") return { state: quietMs > STUCK_MS ? "stuck" : "working", quietMs };
  if (/wait|permission|input|ask/i.test(status)) return { state: "waiting", quietMs };
  return { state: "idle", quietMs };
}

/** Every open session of this machine, judged now. A session whose process is gone is closed and not listed. */
export function liveSessions(root = claudeDir(), now = Date.now(), isAlive = alive): LiveSession[] {
  const out: LiveSession[] = [];
  let names: string[];
  try {
    names = readdirSync(join(root, "sessions")).filter((n) => n.endsWith(".json"));
  } catch {
    return out;
  }
  for (const name of names) {
    try {
      const m = JSON.parse(readFileSync(join(root, "sessions", name), "utf8")) as Record<string, unknown>;
      const session = String(m.sessionId ?? "");
      if (!session || !isAlive(Number(m.pid))) continue;
      const status = String(m.status ?? "");
      const { state, quietMs } = judgeSession(status, Number(m.statusUpdatedAt ?? m.updatedAt ?? 0), transcriptAt(root, session), now);
      out.push({ session, name: String(m.name ?? ""), cwd: String(m.cwd ?? ""), state, quietMs, status, pid: Number(m.pid) || undefined });
    } catch {
      /* a file being written: next look */
    }
  }
  return out;
}

/**
 * Is this session open now: a session file names it and its process is alive? null when the folder or one of its files
 * cannot be read (the host may be rewriting it), so a half-written file is never taken for a closed session.
 */
export function sessionOpen(session: string, root = claudeDir(), isAlive = alive): boolean | null {
  let names: string[];
  try {
    names = readdirSync(join(root, "sessions")).filter((n) => n.endsWith(".json"));
  } catch {
    return null;
  }
  let unsure = false;
  for (const name of names) {
    try {
      const m = JSON.parse(readFileSync(join(root, "sessions", name), "utf8")) as Record<string, unknown>;
      if (m.sessionId === session && isAlive(Number(m.pid))) return true;
    } catch {
      unsure = true;
    }
  }
  return unsure ? null : false;
}

/**
 * The end of one session, for a waiter bound to it (msg wait · msg watch). 07/12: 13 hidden waiters lived for 5 open
 * sessions, up to 20 h old - each one waits for its own session only, so a waiter whose session ended waited for ever:
 * /clear or /resume moved its Claude Code process to another session, or the process exited and Windows ended none of its
 * children. The host's session file says which session each process runs. Named once, then not named on two looks in a
 * row (`everyMs` apart) ⇒ over. A session never named (a host with no session files) is never over: it waits as before.
 * ZEMORY_SESSION_LOOK_MS shortens the look for the tests.
 */
export function sessionEndWatch(session: string, everyMs = Number(process.env.ZEMORY_SESSION_LOOK_MS) || 30_000, root = claudeDir()): () => boolean {
  let seen = false, gone = 0, next = 0;
  return () => {
    if (!session || Date.now() < next) return false;
    next = Date.now() + everyMs;
    const open = sessionOpen(session, root);
    if (open) {
      seen = true;
      gone = 0;
    } else if (open === false && seen) gone++;
    return gone >= 2;
  };
}

/** The daemon's pass: one toast per stuck episode (keyed by session + when it went quiet). Returns the sessions told. */
export function sessionWatchTick(root = claudeDir(), now = Date.now(), notify = toast, stateFile = join(tmpdir(), "zemory-heartbeat", "sessions-told.json")): string[] {
  let told: Record<string, number> = {};
  try {
    told = JSON.parse(readFileSync(stateFile, "utf8")) as Record<string, number>;
  } catch {
    /* first pass */
  }
  const shown: string[] = [], keep: Record<string, number> = {};
  for (const s of liveSessions(root, now)) {
    if (s.state !== "stuck") continue;
    const since = Math.round((now - s.quietMs) / 60_000); // the minute it went quiet: the same episode keeps the same key
    keep[s.session] = since;
    if (told[s.session] === since) continue;
    notify(`zemory: session ${s.name || s.session.slice(0, 8)} is STUCK`, `${s.cwd} - busy with no new line for ${Math.round(s.quietMs / 60_000)} min. Open it and check.`);
    shown.push(s.session);
  }
  try {
    mkdirSync(dirname(stateFile), { recursive: true });
    writeFileSync(stateFile, JSON.stringify(keep));
  } catch {
    /* the next pass may tell again: better than never */
  }
  return shown;
}
