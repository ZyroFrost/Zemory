// Write gate (plan 14 §C). The root cause of "database is locked" (plan 12) is
// two processes writing the memory at once — typically the daemon's idle scheduler
// AND a CLI `memory embed`/`scan`. This is the daemon-side coordination flag:
// a CLI announces "I'm about to write" and the scheduler yields until it's done.
//
// It is a lightweight ADVISORY hold, not a distributed lock: bounded by an
// auto-expiry so a crashed CLI can never wedge the scheduler forever, and the
// engine's own retry-with-backoff stays as the last line of defence.

import { mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { currentMemoryDb, currentMemoryDir } from "../memory/db.js";

const HOLD_MS = 5 * 60_000; // a CLI hold self-expires after 5 min

let holdUntil = 0;

/** Two db paths name the same file (absolute, and case-insensitive on Windows). */
export function sameStore(a: string, b: string): boolean {
  const norm = (p: string): string => {
    const r = resolve(p);
    return process.platform === "win32" ? r.toLowerCase() : r;
  };
  return norm(a) === norm(b);
}

/**
 * Called by the daemon when a CLI announces a write. `db` = the store the CLI writes; a store other than the daemon's
 * own (a parallel store reached through `GLOBAL_MEMORY_DB`, plan/19) does not touch this daemon's scheduler, so the
 * gate is not held — otherwise a re-embed of a copy lasting tens of hours would stall the live store's scheduler for
 * as long. No `db` (a CLI older than this check) ⇒ held, as before. Returns whether the gate is now held.
 */
export function acquireCliWrite(db?: string): boolean {
  if (db && !sameStore(db, currentMemoryDb())) return false;
  holdUntil = Date.now() + HOLD_MS;
  return true;
}

/** Called by the daemon when the CLI finishes (or gives up). A release for another store never frees this one. */
export function releaseCliWrite(db?: string): void {
  if (db && !sameStore(db, currentMemoryDb())) return;
  holdUntil = 0;
}

/**
 * True while a CLI holds the write gate. Looks at BOTH sources: the flag in the daemon's memory (the CLI reports
 * over HTTP) AND the file lock (any CLI can set it, even when the daemon is dead).
 */
export function cliHoldsWrite(): boolean {
  return Date.now() < holdUntil || cliWriteHolder() !== null;
}

// ── CROSS-PROCESS write lock ────────────────────────────────────────────────
// Why it had to be rewritten (code review after the DB corruption incident of 2026-08-03): `acquireCliWrite` above
// **NEVER REFUSES** — it only sets a timestamp, so two CLIs calling at once both
// get `{ok:true}`. The old gate was ONE-WAY: it told *the daemon's scheduler* to yield, but did not
// exclude CLI↔CLI at all. Worse, the CLI asks for the gate over HTTP so **daemon dead ⇒ no gate at all**.
// On the very day of the corruption: the daemon started 8 times with almost none shutting down cleanly, the hook ran `scan` on every
// reply, and there was a hand-typed `memory embed` — several writing processes, nobody blocking anybody.
//
// So the lock must live in a FILE, not in daemon memory: every process sees it, and it survives
// the daemon dying. It is still an ADVISORY lock with a time limit (constitution article 9: must not get stuck forever) —
// a dead pid or an expired one gets taken over.

const CLI_LOCK_STALE_MS = 15 * 60_000; // held too long ⇒ treat the process as dead without having cleaned up

interface CliLock {
  pid: number;
  label: string;
  at: number;
  /** The db file this process writes (absolute path) — shown by the status tool; an older lock has none. */
  db?: string;
}

function cliLockPath(): string {
  return join(currentMemoryDir(), "cli-write.lock");
}

/** Whether the process is still alive. No permission to ask ⇒ treat as ALIVE (better to wait than to overwrite). */
function pidAlive(pid: number): boolean {
  if (pid === process.pid) return true;
  try {
    process.kill(pid, 0);
    return true;
  } catch (e) {
    return (e as NodeJS.ErrnoException).code === "EPERM";
  }
}

/** Who holds the lock, or null. A lock of a dead / expired pid does NOT count. */
export function cliWriteHolder(): CliLock | null {
  try {
    const l = JSON.parse(readFileSync(cliLockPath(), "utf8")) as CliLock;
    if (!Number.isFinite(l?.pid) || !Number.isFinite(l?.at)) return null;
    if (Date.now() - l.at > CLI_LOCK_STALE_MS) return null; // expired
    if (!pidAlive(l.pid)) return null; // the lock owner is dead
    return l;
  } catch {
    return null; // no file = free
  }
}

export interface CliLockResult {
  ok: boolean;
  /** When `ok:false` — who holds it, so the caller prints it and waits instead of crashing into it. */
  heldBy?: CliLock;
}

/**
 * Take the write right. REFUSES when ANOTHER process holds it — this is the core difference from the
 * old `acquireCliWrite`. Calling again while ONESELF holds it only extends it (used for the heartbeat
 * of jobs lasting many hours).
 */
export function acquireCliWriteLock(label: string): CliLockResult {
  const held = cliWriteHolder();
  if (held && held.pid !== process.pid) return { ok: false, heldBy: held };
  try {
    const p = cliLockPath();
    mkdirSync(dirname(p), { recursive: true });
    // Stamps the STORE being written: `currentMemoryDb()` already takes `GLOBAL_MEMORY_DB` into account, so a job pointing at
    // a parallel store declares exactly the parallel store.
    writeFileSync(
      p,
      JSON.stringify({ pid: process.pid, label, at: Date.now(), db: currentMemoryDb() } satisfies CliLock),
    );
    return { ok: true };
  } catch {
    return { ok: true }; // constitution article 9: cannot set the lock ⇒ RUN, do not block the user's work
  }
}

/** Release the lock — ONLY when we are the owner. Never snatch another process's lock. */
export function releaseCliWriteLock(): void {
  try {
    const l = JSON.parse(readFileSync(cliLockPath(), "utf8")) as CliLock;
    if (l?.pid !== process.pid) return;
    rmSync(cliLockPath(), { force: true });
  } catch {
    /* no lock to release */
  }
}

// ── Daemon-side job token ────────────────────────────────────────────────────
// The daemon itself runs heavy children (scheduler embed pass, sync job). They
// must not overlap each other, and a CLI should know one is running: the gate
// was one-directional before — a CLI acquire told the scheduler to yield, but
// nothing told the CLI a daemon child was ALREADY writing (audit 2026-07-21).

let daemonJob: string | null = null;

// A CROSS-PROCESS flag for the same fact. The `daemonJob` variable above only lives in the daemon
// process, but the realtime hook runs as a SEPARATE, short-lived process — it must know
// "the daemon is writing" to skip at once instead of queueing behind a long embed run (measured 2026-08-02:
// waiting = ~125s per reply). A file instead of asking HTTP: one `statSync` is sub-ms,
// while a fetch round added to EVERY chat turn is not worth it.
const JOB_STALE_MS = 6 * 60 * 60_000; // daemon died midway ⇒ an old marker must not get stuck forever

function jobMarkerPath(): string {
  return join(currentMemoryDir(), "daemon-job.lock");
}

// ── The EMBED LANE (plan/24 §12.7) ───────────────────────────────────────────
// The fast lane's embedder runs BESIDE the slot, not in it: it computes vectors freely and takes the store's write turn
// (`writeturn.ts`) for every write. The fast lane's own jobs take the turn too, so they may run alongside. Every OTHER
// job (the 30′ round, the maintenance chain) writes without a turn — so it must never overlap the lane, either way round:
//   · the lane starts only while the slot is free or held by the fast lane;
//   · a non-fast-lane claim is refused while the lane runs — and REMEMBERED, so the lane yields its next start to it
//     (otherwise a long backlog of vectors would starve the 30′ round forever).
const FAST_LANE_PREFIX = "fastlane-";
let embedLane: string | null = null;
let deniedForLane: { label: string; at: number } | null = null;
/** A refused claim keeps its priority this long — the scheduler retries every 3′, a job that gave up must not jam the lane. */
const DENIED_PRIORITY_MS = 5 * 60_000;

/** Start the embed lane. False when a non-fast-lane job holds the slot, or one is waiting for its turn. */
export function startEmbedLane(label: string): boolean {
  if (embedLane) return false;
  if (daemonJob && !daemonJob.startsWith(FAST_LANE_PREFIX)) return false;
  if (deniedForLane && Date.now() - deniedForLane.at < DENIED_PRIORITY_MS) return false;
  embedLane = label;
  return true;
}

export function endEmbedLane(): void {
  embedLane = null;
}

/** What the embed lane runs right now, or null. */
export function embedLaneBusy(): string | null {
  return embedLane;
}

/** A job was refused the slot because the embed lane runs (2026-11-12): an embed child now lives for a whole burst, so the
 *  daemon asks it to yield rather than let the job wait out the burst. */
export function embedLaneYieldWanted(): boolean {
  return Boolean(embedLane && deniedForLane && Date.now() - deniedForLane.at < DENIED_PRIORITY_MS);
}

/** Claim the single daemon-job slot. Returns false when something already runs. */
export function claimDaemonJob(label: string): boolean {
  if (daemonJob) return false;
  if (embedLane && !label.startsWith(FAST_LANE_PREFIX)) {
    deniedForLane = { label, at: Date.now() }; // the lane gives this job the next turn
    return false;
  }
  if (!label.startsWith(FAST_LANE_PREFIX)) deniedForLane = null;
  daemonJob = label;
  try {
    const p = jobMarkerPath();
    mkdirSync(dirname(p), { recursive: true });
    writeFileSync(p, JSON.stringify({ label, at: Date.now(), pid: process.pid }));
  } catch {
    /* the marker is a convenience layer: losing it only loses an optimisation for the hook, not correctness (constitution article 9) */
  }
  return true;
}

export function releaseDaemonJob(): void {
  daemonJob = null;
  try {
    rmSync(jobMarkerPath(), { force: true });
  } catch {
    /* ignore */
  }
}

/**
 * Whether the daemon is running a heavy job — READABLE FROM ANOTHER PROCESS.
 * Expired marker ⇒ treat as free (the daemon died before it could clean up).
 */
export function daemonJobBusyExternal(): boolean {
  try {
    const raw = readFileSync(jobMarkerPath(), "utf8");
    const at = Number(JSON.parse(raw)?.at ?? 0);
    return Number.isFinite(at) && Date.now() - at < JOB_STALE_MS;
  } catch {
    return false; // no marker = free
  }
}

/** What the daemon is running right now, or null. */
export function daemonJobBusy(): string | null {
  return daemonJob;
}

// ── Give the token up for work a PERSON just clicked ──────────────────────────────────────
// The hook is placed HERE rather than calling the scheduler directly, because `scheduler.ts` already imports `syncjob.ts`
// ⇒ the reverse direction would be a CIRCULAR import. `writegate` owns the token and is what BOTH
// already depend on, so inverting the dependency through here is the cheapest place and spawns no new module.

type Yielder = (reason: string) => boolean;
let yielder: Yielder | null = null;

/** The scheduler declares "I can yield" at start-up. Nobody declares ⇒ nobody yields (fail-open). */
export function registerJobYielder(fn: Yielder | null): void {
  yielder = fn;
}

/**
 * Tell the token holder to back off. `false` = nobody can yield (the token is held by ANOTHER
 * process, or the scheduler has not registered) — the caller must accept waiting, must NOT
 * snatch it: killing another process's work is an irreversible operation on something you do not own.
 */
export function yieldDaemonJob(reason: string): boolean {
  return yielder ? yielder(reason) : false;
}
