// Daemon-side sync job (run-hidden, user 2026-07-21). The old /drive-sync
// endpoint ran `await syncDrive(...)` INLINE on the daemon's event loop — the
// modal blocked for 5+ minutes and so did every other request (same bug class
// as the scheduler's in-process embed, fixed the same way): the work now runs
// in a child process (jobs/syncrun.ts) and this module only tracks its state.
// One job at a time, shared with the scheduler through the write-gate's
// daemon-job token; the UI polls /sync-status.

import { spawn, type ChildProcess } from "node:child_process";
import { constants, setPriority } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { claimDaemonJob, releaseDaemonJob, yieldDaemonJob } from "./writegate.js";
import { backgroundChildEnv } from "./childenv.js";

export interface SyncJobStatus {
  running: boolean;
  startedAt: number;
  /** set when the last run finished */
  ok?: boolean;
  error?: string;
  /** The same error in Vietnamese, for the app's screen; absent when the error has no Vietnamese text. */
  errorVi?: string;
  /** the syncDrive result object (parsed from the child's JSON line) */
  result?: unknown;
  /**
   * Tail of the child's stderr, kept ONLY for a failed run.
   *
   * 🔴 Why it exists (2026-08-26): the old version used `stdio: ["ignore","pipe","ignore"]` ⇒ the child's stderr
   * was **dumped straight into the void**, and `daemon.log` only recorded `auto-sync: job finished`. The sync round of
   * 26/08 failed leaving exactly four words `UNKNOWN: unknown error, write`, no stack, not a line
   * saying which write threw — so diagnosis had to be inferred from disk state instead of reading the error. That is exactly
   * the "doing it wrong in silence" kind that `Rule_Keys_22_FailLoud` forbids. Only the TAIL (8 KB) is kept because the part worth
   * reading is where it threw.
   *
   * Kept when the round FAILED, **or** when stderr has a line marked `[sync]`. The second clause was caught while
   * reviewing the diff of this very fix: the most valuable event — *"Drive throws a fake error, a recount
   * shows the block is still complete"* — only happens on a **SUCCESSFUL** round, so the condition "keep only on failure" would
   * throw away exactly what must be kept. Ordinary progress (`merging chunk 3/41`) carries no such mark so it is still dropped.
   */
  stderr?: string;
  /** The STEP running (short code: `scan` · `merge` · `lock-wait:<who>` · `export` · `write` · `verify`
   *  · `embed` · `done`) — ONLY present when `running:true`. See `share.ts::onProgress`. */
  phase?: string;
}

/** Keep the tail of stderr, not the head: where it threw is at the end. */
const STDERR_TAIL = 8192;
/** Mark of an event WORTH KEEPING printed by the sync layer itself, even when the round succeeds. */
const NOTABLE = /\[sync\]/;
/** Prefix of the STEP line on the child's stderr — see `syncrun.ts`. */
const PHASE_PREFIX = "[phase] ";

/**
 * Extract the newest STEP from a stderr chunk just received. A PURE function for the gate to measure (separate from the closure of
 * `startSyncJob`) — user 2026-08-30: *"it must show which step the sync is at"*.
 *
 * Node's `data` event cuts the byte stream arbitrarily, NOT at line boundaries — a `[phase] write` line
 * may arrive as two calls (`"[phase] wr"` then `"ite\n"`). `prevBuf` holds the unfinished part of the previous call;
 * only lines COMPLETE with `\n` count. Several `[phase]` lines in one chunk ⇒ take the LAST one (newest).
 */
export function extractPhase(prevBuf: string, chunk: string, prevPhase: string): { phase: string; buf: string } {
  const lines = (prevBuf + chunk).split("\n");
  const buf = lines.pop() ?? "";
  let phase = prevPhase;
  for (const line of lines) if (line.startsWith(PHASE_PREFIX)) phase = line.slice(PHASE_PREFIX.length).trim();
  return { phase, buf };
}

let status: SyncJobStatus = { running: false, startedAt: 0 };
let child: ChildProcess | null = null;

// ── WATCHDOG — a sync round is NOT allowed to get stuck forever (fix of 2026-08-30) ──────────────────
// A real case the same day, TWICE: Google Drive File Stream froze at the OS level ⇒ the sync child's syscall hung,
// neither returning nor throwing ⇒ `status.running` stayed `true` FOREVER ⇒ every later auto-sync
// yielded endlessly ("waiting for a running sync round") — sync dead without anyone knowing, a human had to
// kill it. Every retry layer (26/08) only treats THROWN errors; this is a HANG, only killing the process
// can clear it (verified on the real hang itself: TerminateProcess works, an in-process
// syscall cannot be interrupted).
//
// WHY KILLING IS SAFE (measured, not a feeling): every write step of a sync round is idempotent —
// the watermark only moves when a block is PROVEN present (`appendVerdict`), merge dedups by block
// signature, embed writes a transaction per message. Wrongly killing a valid long round only costs ONE redo
// on the next beat; letting it stay stuck loses sync FOREVER. Cap 90′: the heaviest round measured was ~40′ (pushing a catch-up of ~500
// messages); a rare baseline/merge may run longer — we accept paying one retry for that rare case.
const SYNC_WATCHDOG_MS = 90 * 60_000;
/**
 * A SEPARATE cap for the `embed` step — 180′. Why it must be split by STEP (a real false alarm, measured 14:27 the same
 * day): a 56′ embed round was called "suspected stuck (Drive hang?)" by the light while the child was grinding
 * 3,552 s of CPU — embed is LOCAL work (Drive cannot hang it), capped at 500 messages/round but long
 * tool-dump messages chunk into many windows, so 30–60′ is valid. Killing it at 90′ wrongly kills real
 * work; for the steps that TOUCH DRIVE (scan/merge/export/write/verify/lock-wait), 45–90′ already means certainly dead.
 */
/** Exported for `syncHealthOf` (ui.ts) — the embed step's red "runStuck" light must fire at EXACTLY the mark
 *  the watchdog kills at, not a second hand-copied number that then drifts apart. */
export const SYNC_WATCHDOG_EMBED_MS = 180 * 60_000;
/** Set RIGHT BEFORE killing — so `finish()` attaches the right reason instead of a soulless "sync exited null". */
let watchdogReason: string | null = null;

/** A pure function for the gate: has the round from `startedAt` to `now` exceeded its cap — the cap PER STEP. */
export function syncWatchdogDue(startedAt: number, now: number, curPhase: string = ""): boolean {
  const maxMs = curPhase === "embed" ? SYNC_WATCHDOG_EMBED_MS : SYNC_WATCHDOG_MS;
  return startedAt > 0 && now - startedAt > maxMs;
}

/** Kill a sync round stuck past its cap. Returns `true` if it just killed — the caller (scheduler) logs a line. */
export function watchdogSyncJob(now: number = Date.now()): boolean {
  if (!status.running || !child) return false;
  if (!syncWatchdogDue(status.startedAt, now, phase)) return false;
  // Name the likely cause BY PHASE. Before 2026-09-07 every kill said "likely a hung cloud
  // drive" — including 2 of the 5 kills that week, which died in `embed` (the ONNX child had
  // grown to 4 GB and the machine was paging). Blaming Drive for an embed stall sent the
  // diagnosis in the wrong direction; the phase is the one fact the daemon actually has.
  const mins = Math.round((now - status.startedAt) / 60_000);
  const why =
    phase === "embed"
      ? "embed pass over budget (backlog or memory pressure — check the child's RSS), not the drive"
      : "likely a hung cloud drive";
  watchdogReason = `watchdog: run exceeded ${mins}′ (phase ${phase || "?"}) — ${why}; killed so the next cycle retries`;
  try {
    child.kill();
  } catch {
    /* already gone — the exit handler will clean up */
  }
  return true;
}
/** The current STEP, read in real time from the newest `[phase] ...` line on the child's stderr. */
let phase = "";
/** The not-yet-newline-terminated tail of the phase channel — a `data` event may cut a line in the middle. */
let phaseBuf = "";

export function syncJobRunning(): boolean {
  return status.running;
}

/** Is the fast lane's embed lane on (plan/24 §12.7)? The daemon tells; nobody told ⇒ off, the round embeds as before. */
let embedLaneOn: () => boolean = () => false;
export function setEmbedLaneProbe(fn: () => boolean): void {
  embedLaneOn = fn;
}

export function syncJobStatus(): SyncJobStatus {
  return { ...status, ...(status.running && phase ? { phase } : {}) };
}

/**
 * dist/jobs/syncjob.js → sibling dist/jobs/syncrun.js.
 *
 * `ZEMORY_SYNC_RUNNER` can replace this path. It exists so **the gate checks BEHAVIOUR instead of checking words
 * in the code**: what is worth watching here is *"does a failed round keep its stderr"* and *"is anyone draining the stderr
 * pipe"*, and both can only be measured with a real child process. Running a REAL sync round in the
 * gate is not feasible (it needs the Drive channel + key + tens of minutes), so a fake child is the only way.
 */
function runnerEntry(): string {
  const override = process.env.ZEMORY_SYNC_RUNNER;
  if (override) return override;
  return join(dirname(fileURLToPath(import.meta.url)), "syncrun.js");
}

/** The interval and number of retries after telling the maintenance chain to yield. 8 × 750 ms = 6 seconds —
 *  plenty for a child process to die and the chain to reach `finally`, yet short enough that the person who pressed the
 *  button sees it start rather than seeing silence. */
const PREEMPT_SETTLE_MS = 750;
const PREEMPT_TRIES = 8;

/**
 * After yielding: try to grab the token at intervals, NOT busy-waiting.
 *
 * If it still cannot get in after the last try it must SAY SO (`status`), because this is the path of a button
 * press — silence here leaves the user watching a spinner that never stops, exactly what
 * `Rule_Keys_22_FailLoud` calls the worst kind of breakage.
 */
function scheduleClaimRetry(onDone: ((s: SyncJobStatus) => void) | undefined, opts: { lowPriority?: boolean }, left: number): void {
  setTimeout(() => {
    if (status.running) return; // someone has already started it
    const s = startSyncJob(onDone, { ...opts, preempt: false });
    if (s.running) return;
    if (left > 1) return scheduleClaimRetry(onDone, opts, left - 1);
    status = { running: false, startedAt: 0, ok: false, error: "could not take the memory after yielding — something else grabbed it; try again" };
    onDone?.(status);
  }, PREEMPT_SETTLE_MS).unref?.();
}

/**
 * Start a sync child unless one (or another daemon job) already runs.
 * Returns the current status either way — the caller treats "already running"
 * as success (the UI just attaches to the ongoing job).
 */
export function startSyncJob(
  onDone?: (s: SyncJobStatus) => void,
  opts: { lowPriority?: boolean; preempt?: boolean } = {},
): SyncJobStatus {
  if (status.running) return status;
  if (!claimDaemonJob("sync")) {
    // 🔴 NO more flat refusal (user settled 2026-08-28: *"want both the schedule and pressing sync now"*).
    //
    // The old sentence here was *"the user can simply retry when the spinner clears"* — a WRONG
    // assumption nobody checked: it only holds if the other child runs for a few minutes. Measured in the real log 27–28/08:
    // embed ran **30 minutes → 3 hours** per round, and the daemon was restarted before it finished
    // ⇒ for **19 hours** auto-sync could NOT TRY even once, the watermark stood still, 5,266 messages piled up.
    // "Just press it again" is unusable advice, and the button became a dead end.
    //
    // Now split by CALLER, in the priority order of `plan/14 §3` (a person pressing > the machine running on its own):
    //  · `preempt` (the Sync now button) ⇒ tell the maintenance chain to YIELD, then go in — a person is sitting and waiting;
    //  · no flag (the scheduler's auto-sync) ⇒ yield the turn, `syncTick` has already rescheduled itself for 3 minutes later.
    if (!opts.preempt) {
      return { running: false, startedAt: 0, ok: false, error: "another background job is writing the memory — queued, it will run on its own shortly" };
    }
    if (!yieldDaemonJob("Sync now")) {
      // Not the maintenance chain holding it (e.g. an outside CLI) — that one can NOT be cut: it is
      // someone else's process, and killing it is an irreversible operation on work we do not own.
      return { running: false, startedAt: 0, ok: false, error: "another writer holds the memory (not the maintenance chain) — try again shortly" };
    }
    // The chain releases the token in `finally`, i.e. a few event loop turns AFTER the child dies. NO busy-waiting
    // in the HTTP handler — locking the daemon's event loop is exactly the bug measured today (one heavy
    // call starving every call after it). So: return "yielding" at once, then retry at intervals.
    //
    // Must try SEVERAL times: the embed child does not die instantly, and the first draft tried only ONCE so
    // a miss meant total failure — exactly the kind of silent bug this whole page was born to kill.
    scheduleClaimRetry(onDone, opts, PREEMPT_TRIES);
    return { running: false, startedAt: 0, ok: false, error: "yielding the maintenance job — sync starts in a moment" };
  }
  status = { running: true, startedAt: Date.now() };
  phase = "";
  phaseBuf = "";
  let out = "";
  let err = "";
  let c: ChildProcess;
  try {
    // stderr is "pipe", NOT "ignore" — see the note at `SyncJobStatus.stderr`.
    // Thread cap ONLY for the machine-started round (same boundary as the priority drop below).
    const env = backgroundChildEnv(process.env, !!opts.lowPriority);
    // The fast lane's EMBED LANE owns embedding while it is on (plan/24 §12.7) ⇒ the round skips its embed step — measured
    // 12/10: that step alone was 606 s of a 12′17″ round, and the slot it held kept every merge and send waiting.
    if (embedLaneOn()) env.ZEMORY_EMBED_LANE = "1";
    c = spawn(process.execPath, [runnerEntry()], { stdio: ["ignore", "pipe", "pipe"], windowsHide: true, env });
  } catch (e) {
    releaseDaemonJob();
    status = { running: false, startedAt: status.startedAt, ok: false, error: e instanceof Error ? e.message : String(e) };
    return status;
  }
  child = c;
  // Lower priority ONLY when this sync round was started by the MACHINE (scheduler). The same function also serves the
  // "Sync now" button — then the user is SITTING AND WAITING, and lowering priority makes them wait longer.
  // Telling "background work" from "work the user asked for" matters more than the priority level itself.
  if (opts.lowPriority && c.pid) {
    try {
      setPriority(c.pid, constants.priority.PRIORITY_BELOW_NORMAL);
    } catch {
      /* no permission to change priority — still runs, just does not yield */
    }
  }
  c.stdout?.on("data", (d: Buffer) => {
    out += String(d);
    if (out.length > 262144) out = out.slice(-262144); // keep the tail — the JSON line is last
  });
  // MUST drain stderr, not just open it: a pipe nobody reads fills at 64 KB and the child HANGS in `write` —
  // turning a diagnostic layer into a new kind of breakage (exactly the law "adding a layer adds a place to break").
  c.stderr?.on("data", (d: Buffer) => {
    const s = String(d);
    err += s;
    if (err.length > STDERR_TAIL) err = err.slice(-STDERR_TAIL);
    // The phase channel is read SEPARATELY from the `err` tail (that tail is CUT at 8 KB, phase lines could fall outside it).
    const r = extractPhase(phaseBuf, s, phase);
    phase = r.phase;
    phaseBuf = r.buf;
  });
  const finish = (ok: boolean, error?: string) => {
    if (child === c) child = null;
    releaseDaemonJob();
    // Killed by the watchdog ⇒ the real reason is "stuck past the cap", not the soulless exit code of the kill.
    if (watchdogReason) {
      ok = false;
      error = watchdogReason;
      watchdogReason = null;
    }
    // The child prints its result as the LAST JSON line on stdout.
    let parsed: { ok?: boolean; error?: string; errorVi?: string } | null = null;
    const lines = out.trim().split("\n");
    for (let i = lines.length - 1; i >= 0; i--) {
      try {
        parsed = JSON.parse(lines[i]) as { ok?: boolean; error?: string; errorVi?: string };
        break;
      } catch {
        /* not the JSON line */
      }
    }
    const good = parsed ? parsed.ok !== false && ok : ok;
    status = {
      running: false,
      startedAt: status.startedAt,
      ok: good,
      ...(parsed ? { result: parsed } : {}),
      ...(parsed && parsed.ok === false ? { error: parsed.error, ...(parsed.errorVi ? { errorVi: parsed.errorVi } : {}) } : !ok && error ? { error } : {}),
      // A failed round ⇒ keep it (the stack is needed). A round that ran ⇒ keep only if it has the `[sync]` mark, because keeping
      // ordinary progress only bloats the log — see the note at `SyncJobStatus.stderr`.
      ...(err.trim() && (!good || NOTABLE.test(err)) ? { stderr: err.trim() } : {}),
    };
    onDone?.(status);
  };
  c.on("exit", (code) => finish(code === 0, code === 0 ? undefined : `sync exited ${code ?? "?"}`));
  c.on("error", (e) => finish(false, e instanceof Error ? e.message : String(e)));
  return status;
}

/** Kill a running sync child (daemon shutdown). */
export function stopSyncJob(): void {
  if (child) {
    try {
      child.kill();
    } catch {
      /* already gone */
    }
    child = null;
  }
}
