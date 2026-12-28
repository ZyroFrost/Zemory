// Idle background scheduler (plan 14 §6.B) — runs INSIDE the `zemory ui` daemon
// so the memory keeps itself current without the user asking:
//   • maintain chain — scan → embed → digest (opt-OUT: `scheduler`, default ON)
//   • auto-sync      — when data drifts, push/pull the encrypted Drive bundle (opt-in: autosync)
//
// BUG 2026-07-30: this file only had embed + sync, while the UI has always
// promised "the daemon runs scan → embed → digest on its own". So NOTHING ingested new
// transcripts automatically — a machine sat at +2.722 unscanned messages with the
// daemon running and healthy, and `memory digest <session>` answered "no digest"
// because digest never ran either. The user read that as "web scan is broken";
// the real hole was the missing scan/digest steps here. Gate:
// backend/test/scheduler-contract.test.mjs now fails if the UI promises a step
// this file does not run.
//
// CRITICAL (bug 2026-07-21): the heavy work — ONNX embedding, Drive sync — must
// NOT run on the daemon's event loop. A synchronous embed pass froze /ping for
// ~28s (Node is single-threaded; native ONNX inference cannot yield). So each
// heavy pass runs in a SEPARATE PROCESS: embed via `zemory memory embed --all`,
// sync via the shared sync job (jobs/syncjob.ts — same child the UI button uses).
// The daemon only COUNTS the backlog (cheap-ish SQLite) and spawns. Exclusive
// access is coordinated through the write-gate's daemon-job token, so the
// scheduler, the UI sync button and a CLI writer never overlap.

import { spawn, type ChildProcess } from "node:child_process";
import { existsSync } from "node:fs";

/** Tail of stdout/stderr kept for each maintain child — same size as in `syncjob.ts`. */
const CHILD_TAIL = 8192;
import { constants, setPriority } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { hostname } from "node:os";
import { type AutosyncSchedule, getAutosync, getAutosyncLastAt, getAutosyncRunAt, getAutosyncSchedule, getDriveDir, getScheduler, getScopeExclude, getPathsWatch, getVecReconcileLastAt, getWebPull, setAutosyncLastAt, setAutosyncLastResult, setAutosyncRunAt, setVecReconcileLastAt, setWebPull } from "../config/settings.js";

/**
 * AUTO-SYNC SCHEDULE — a PURE function so the gate can measure it (user settled 2026-08-29: pick "every N minutes/hours" or "at set times of day").
 *  · `interval`: due once `everyMin` minutes have passed since the previous auto-sync run (no run yet ⇒ due right away).
 *  · `times`: due when the machine's HH:MM matches a slot and that slot has NOT fired today (`fired` holds the key `YYYY-MM-DD HH:MM`).
 * Returns the key of the slot that fired (for the caller to write into `fired`) or `null` when not due. Called every 60 s ⇒ no minute slot is missed.
 */
export function autosyncDue(s: AutosyncSchedule, lastAt: number | null, now: number, fired: Set<string>): string | null {
  if (s.mode === "interval") return lastAt === null || now - lastAt >= s.everyMin * 60_000 ? "interval" : null;
  const d = new Date(now);
  const hhmm = `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
  if (!s.times.includes(hhmm)) return null;
  const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")} ${hhmm}`;
  return fired.has(key) ? null : key;
}
const firedTimes = new Set<string>();
/** Exported so the gate knocks on exactly the door where hole ② used to be — whether the slot is spent HERE or not. */
export function syncGate(): void {
  // The watchdog runs BEFORE even the schedule: one stuck run (Drive hung — 2 real cases on 30/08) blocks every later run
  // forever if no one kills it. The "watchdog killed" outcome goes through the very same onDone path ⇒ into the durable
  // log ⇒ red light on the card; the next run retries on its own — every write step is idempotent so killing is safe.
  if (watchdogSyncJob()) log("🔴 auto-sync watchdog: the sync run was stuck past its cap - child stopped, the next tick runs it again (Drive is suspected to hang)");
  // The previous run's time is read from CONFIG (durable across restarts) — not a process variable. Measured 2026-08-29: 28 restarts in
  // a day, each time the clock went back to 0 and then yielded to embed 30′ ⇒ 8 hours with no auto-sync run though the switch was on and the schedule "every 30′".
  const key = autosyncDue(getAutosyncSchedule(), getAutosyncLastAt(), Date.now(), firedTimes);
  if (!key) return;
  if (key !== "interval") firedTimes.add(key);
  if (firedTimes.size > 64) firedTimes.clear(); // small log, only today needs remembering
  // The slot is NO longer written here (fix 2026-08-30) — `syncTick` writes it when the run really starts. Writing it
  // here meant a blocked run also spent the 30′ turn, and the retry-in-3-minutes did not survive a restart.
  syncTick();
}
import { PLATFORMS, platformsInUse, pullableAccountsOf, scanWeb } from "../memory/scanweb.js";
import { isExcluded } from "../memory/scope.js";
import { webProfileDir } from "../memory/connections.js";
import { jarHasSession } from "../memory/borrowcookies.js";
import { currentMemoryDb, currentMemoryDir } from "../memory/db.js";
import { legacyFilesDir } from "../memory/filestore.js";
import type { BrowserSweepResult as OrphanSweepResult } from "../platform/browsersweep.js";
import { runInWorker } from "./fnworker.js";
import { daemonLog } from "../logging/daemon-log.js";
import type { SweepResult as ScratchSweepResult } from "./scratchpad.js";
import { backgroundChildEnv } from "./childenv.js";
import type { BrowserSweepResult as ProfileSweepResult } from "../memory/browser-rotate.js";
import { vectorRemainingInWorker } from "./vecworker.js";
import { claimDaemonJob, cliHoldsWrite, cliWriteHolder, daemonJobBusy, registerJobYielder, releaseDaemonJob } from "./writegate.js";
import { startSyncJob, type SyncJobStatus, syncJobRunning, watchdogSyncJob } from "./syncjob.js";

// 2026-08-02 — ROLE CHANGED: ingesting GM is now the Stop hook's job (per-message, <1s, right when a real message
// exists). This loop SHRANK into a SAFETY NET for three things per-message cannot do:
//   ① embed — each load of the ONNX model takes a few seconds, cannot run per message;
//   ② digest sweep + catch-up scan — sources with no hook (web, other machines), or the hook skipped because
//      the write-gate was busy (measured: wait = ~125s/run so the hook skips, leaving it to the safety net);
//   ③ the IMPORT direction of Drive — another machine's bundle lands without firing any event, it must be polled.
// Hence the beat widened 10' → 30': less paid in time, the fresh part is already handled by the hook.
const MAINTAIN_EVERY_MS = 30 * 60_000; // safety net: catch-up scan → embed → digest
const SYNC_EVERY_MS = 30 * 60_000; // check Drive drift every 30 min
// The backlog count is a full anti-join (messages NOT IN vec_chunks) run
// synchronously on the event loop — hundreds of ms on a 595MB memory. When the
// backlog was last seen EMPTY, back off to the sync cadence instead of paying
// that scan every 5 minutes (audit 2026-07-21).
const IDLE_BACKOFF_MS = 30 * 60_000;
// Scratch junk grows by the HOUR, not by the minute — one run every 6 hours is dense enough and costs
// almost nothing (one `readdir` + `stat` pass).
const SCRATCH_EVERY_MS = 6 * 60 * 60_000;
// The sweep code itself loads only in the worker (docs/repo-sweep.js): the daemon's main thread never imports it.
const REPO_SWEEP_EVERY_MS = 6 * 60 * 60_000;
// How often finished sessions are looked for (jobs/rest.ts loads only in the child process).
const REST_EVERY_MS = 10 * 60_000;
// How often the marks of the repos are looked at (jobs/keeper.ts, plan/44 §5b).
const KEEPER_EVERY_MS = 10 * 60_000;

let maintainTimer: ReturnType<typeof setInterval> | null = null;
let syncTimer: ReturnType<typeof setInterval> | null = null;
let scratchTimer: ReturnType<typeof setInterval> | null = null;
let repoSweepTimer: ReturnType<typeof setInterval> | null = null;
let webTimer: ReturnType<typeof setInterval> | null = null;
let restTimer: ReturnType<typeof setInterval> | null = null;
let keeperTimer: ReturnType<typeof setInterval> | null = null;
/** Beat for ASKING "which lane is due" — cheap (reads settings). Whether a lane is due is decided by `webDue`,
 *  so this clock is denser than the pull cycle without raising the number of browser launches. */
const WEB_TICK_EVERY_MS = 20 * 60_000;
let child: ChildProcess | null = null;
let chainRunning = false; // a maintain chain is between claim and release
let lastEmptyAt = 0; // when vectorRemaining() last returned 0
/** When the store last passed `memory verify` (0 = never in this daemon's life ⇒ due at start). */
let lastVerifyAt = 0;
/**
 * How often the maintenance chain re-verifies the store. Was EVERY chain (30 min) — and in-process.
 * Measured 2026-09-07: `PRAGMA quick_check` walks the whole 2.86 GB file, so that was ~137 GB of
 * reads a day and the daemon's event loop frozen 59–301 s after every start (12 starts in the log),
 * with /ping, /sync-status and the window all unanswered meanwhile — the "empty shell" family
 * 02_RULES forbids, and the un-sourced "/ping 12 s cold" number in plan/14 §8. The check now runs
 * in a CHILD (`memory verify`) at start-up and otherwise once a day: corruption is noticed within 24 h
 * instead of 30 min. User settled 2026-09-07.
 */
const VERIFY_EVERY_MS = 24 * 60 * 60_000;

/** Pure for the gate: is a verify due? Never verified ⇒ yes (start-up); else once per `everyMs`. */
export function verifyDue(lastAt: number, now: number, everyMs: number = VERIFY_EVERY_MS): boolean {
  return lastAt === 0 || now - lastAt >= everyMs;
}

/**
 * Run `memory verify` in a child. `ok` stamps `lastVerifyAt`; `corrupt` is exit 2 from the CLI;
 * anything else (spawn failure, killed) is `unknown` — fail-open (constitution article 9): a guard that could not
 * run must not stop maintenance, only a guard that said NO does.
 */
async function verifyStore(): Promise<"ok" | "corrupt" | "unknown"> {
  const code = await runStep("verify", ["memory", "verify", "--json"]);
  if (code === 0) {
    lastVerifyAt = Date.now();
    return "ok";
  }
  return code === 2 ? "corrupt" : "unknown";
}
/**
 * YIELD flag: a job a PERSON clicked needs the store, the maintenance chain must back off.
 *
 * Why a flag and not just `child.kill()`: the job token is held for the WHOLE chain
 * (scan→embed→digest), so killing only the running child just moves the chain to the NEXT step —
 * the token is still held, and the one who clicked is still refused. The chain needs a place to learn to stop for good.
 */
let chainAbort = false;

function log(msg: string): void {
  // 🔴 WRITE TO DISK, not just stderr (2026-08-12).
  // The old version only did `console.error`, but the daemon is launched DETACHED FROM the console (autostart `.vbs`,
  // `WshShell.Run(cmd,0,False)`) so stderr goes nowhere — **not one line reached disk**.
  // The measured cost: a bug starving autosync lived silently for **2 hours 34 minutes**; it DID print
  // "auto-sync — starting background sync job", only no one could read it. A background layer that
  // leaves no trace makes every one of its errors a silent error — exactly what `Rule_Keys_22_FailLoud`
  // forbids. `daemonLog` writes `<store folder>/logs/daemon.log` and still mirrors to stderr.
  daemonLog(`[scheduler] ${msg}`);
}

/** dist/jobs/scheduler.js → its sibling dist/cli.js. */
function cliEntry(): string {
  return join(dirname(fileURLToPath(import.meta.url)), "..", "cli.js");
}

/** True while THIS module's maintain child is alive. */
export function schedulerChildRunning(): boolean {
  return child !== null;
}

/**
 * YIELD the maintenance chain to a job a PERSON just clicked (2026-08-28: want the schedule along with the sync now button too).
 *
 * Why cutting in IS ALLOWED — three grounds, not a feeling:
 *  · **The rule already exists**: `plan/14 §3` settles *"only lower jobs the MACHINE runs on its own; jobs the USER clicks stay
 *    Normal, because the user is sitting there waiting for the result"*. Here it just extends the same priority
 *    order from CPU to access to the store.
 *  · **Embed can be rebuilt**: it writes one transaction PER MESSAGE (`vectors.ts insTx`), and
 *    `embedPending` always picks what is STILL MISSING ⇒ cutting in loses at most one message, the next run embeds it again.
 *  · **Measured in the field, not reasoned**: the daemon log has 80 embed runs started / 48 runs with a
 *    `finished` line ⇒ **32 runs were killed midway** by daemon restarts, and
 *    `verifyMemory` at the head of each chain has never once reported `⛔ STORE BROKEN`.
 *
 * DO NOT cut `scan`: it is the ONLY step that brings new messages in, and it is short (measured: 50–90 s). Cutting it to
 * save a minute trades for the risk of pushing a bundle MISSING messages onto the shared channel — wrong in exactly what
 * constitution article 16 guards.
 *
 * @returns `true` if there really is a chain to yield (the caller must WAIT for it to release the token).
 */
function yieldMaintainFor(reason: string): boolean {
  if (!chainRunning) return false;
  chainAbort = true;
  const c = child;
  if (c) {
    log(`yielding to ${reason} - stopping the running child (embed/digest can be done again at the next tick)`);
    try {
      c.kill();
    } catch {
      /* child already exited on its own — the abort flag still stops the chain at the next checkpoint */
    }
  } else {
    log(`yielding to ${reason} - the chain is between two steps, it stops at the next checkpoint`);
  }
  return true;
}

/**
 * Run ONE maintenance command in a separate process and wait for it.
 * Heavy work must never touch the daemon's event loop (see header), and the
 * chain must be sequential — scan feeds embed, embed feeds digest.
 */
function runStep(label: string, args: string[]): Promise<number> {
  return new Promise((resolve) => {
    let c: ChildProcess;
    try {
      // ZEMORY_DAEMON_CHILD: the child skips the CLI write-gate — THIS daemon
      // already holds the job token for it (gating made it wait on itself).
      // stdout/stderr are "pipe", NOT "ignore". Measured 2026-08-27: the `embed --all` child ran 20 minutes
      // (730 s CPU) without writing a single row, and from outside there was NO WAY to know whether it was starting
      // slowly or stuck — everything it printed fell into the void, `daemon.log` only had "running embed".
      // Sync was patched for exactly this hole on 26/08 (`syncjob.ts`), scan/embed/digest not yet.
      // Keep only the TAIL (8 KB) — the part worth reading is where it threw or the last progress line.
      c = spawn(process.execPath, [cliEntry(), ...args], {
        stdio: ["ignore", "pipe", "pipe"],
        windowsHide: true,
        // ZEMORY_DAEMON_PID: so the child can tell ITS OWN lock (held by the daemon on its behalf) from the lock of
        // an OUTSIDE CLI that is writing. Without it the child has no way to know, and would overwrite —
        // exactly the case of 2026-08-08 (two `embed --all` on the same store).
        // runStep children are always machine-started ⇒ background thread cap (see childenv.ts).
        env: { ...backgroundChildEnv(process.env, true), ZEMORY_DAEMON_CHILD: "1", ZEMORY_DAEMON_PID: String(process.pid) },
      });
    } catch (e) {
      log(`${label}: could not spawn (${e instanceof Error ? e.message : e})`);
      resolve(-1);
      return;
    }
    child = c;
    // YIELD CPU TO THE USER. Background work (ONNX embed · scan · digest) runs at a priority LOWER THAN
    // normal: when the machine is idle it still eats all 12 cores, but while the user is typing / running tests
    // the OS cuts its slices for the work in front. Better than hard-pinning a core count — hard-pinned,
    // an idle machine could also only use the pinned part.
    //
    // Why it is needed (measured 2026-08-13): the capture hook writes ~23 messages/minute while working, so the embed
    // backlog is almost ALWAYS positive and the background job almost ALWAYS runs — at Normal priority it competes for CPU
    // on equal footing with the very work the user is doing.
    // Fail-open: lacking the right to change priority, keep running as before, the job must not be killed over this.
    try {
      if (c.pid) setPriority(c.pid, constants.priority.PRIORITY_BELOW_NORMAL);
    } catch {
      /* could not change priority — still runs, it just does not yield */
    }
    // MUST drain both pipes, not just open them: a pipe no one reads fills at 64 KB and the child HANGS in `write` —
    // turning a diagnostic layer into a new kind of failure.
    let out = "";
    let err = "";
    c.stdout?.on("data", (d: Buffer) => {
      out += String(d);
      if (out.length > CHILD_TAIL) out = out.slice(-CHILD_TAIL);
    });
    c.stderr?.on("data", (d: Buffer) => {
      err += String(d);
      if (err.length > CHILD_TAIL) err = err.slice(-CHILD_TAIL);
    });
    const done = (code: number): void => {
      if (child === c) child = null;
      resolve(code);
    };
    c.on("exit", (code, signal) => {
      // The child's last progress line (the CLI prints `\r` to overwrite in place ⇒ split on `\r` too).
      const last = out.split(/[\r\n]+/u).map((l) => l.trim()).filter(Boolean).pop();
      // KILLED differs from DIED OF AN ERROR. Since 2026-08-28 yielding to a button the user clicks is the NORMAL
      // path, so printing `exit ?` for it teaches the log reader to suspect something that is running
      // correctly — and dilutes exactly the sign they need to see when there is a real error.
      const how = code === null ? `stopped${signal ? ` (${signal})` : ""}` : `exit ${code}`;
      log(`${label}: finished (${how})${last ? " · " + last : ""}`);
      // On error, SAY what the error is — do not leave just the words "exit 1" as in the sync case of 26/08.
      // A KILLED child's stderr is not its own error ⇒ do not dump it (noise).
      if (code !== null && code !== 0 && err.trim()) {
        for (const line of err.trim().split(/\r?\n/u).slice(-20)) log(`${label}: stderr · ${line}`);
      }
      done(code ?? -1);
    });
    c.on("error", (e) => {
      log(`${label}: child error ${e instanceof Error ? e.message : e}`);
      done(-1);
    });
  });
}

/**
 * The chain the UI promises: scan → embed → digest.
 * ONE job token for the whole chain so a CLI writer never lands mid-sequence.
 */
async function maintainTick(): Promise<void> {
  if (chainRunning || child || syncJobRunning() || cliHoldsWrite() || !getScheduler()) return; // yield to any other writer
  if (!claimDaemonJob("maintain")) return;
  chainRunning = true;
  try {
    // 0. IS THE STORE HEALTHY — ask BEFORE writing anything more.
    //    Incident 2026-08-03: the store broke at some point and no one knew, it only showed because a bench happened to run.
    //    Broken ⇒ STOP the whole chain: writing more into a broken file only breaks it further.
    //    In the CHILD and on a beat (start-up · daily) — see `VERIFY_EVERY_MS` for why no longer every 30′.
    if (verifyDue(lastVerifyAt, Date.now())) {
      const v = await verifyStore();
      if (v === "corrupt") {
        log("⛔ THE STORE IS DAMAGED - maintenance chain stopped. Run `zemory memory salvage`, then `memory reopen` + `memory scan`.");
        return;
      }
      if (chainAbort) return;
    }
    // 0b. HP 18: attachment bytes still in the legacy files/ folder move into the db, then the folder goes. Runs only
    //     while that folder exists - once per machine, the first chain after the upgrade.
    if (existsSync(legacyFilesDir())) {
      await runStep("files-inline", ["memory", "files", "inline", "--apply"]);
      if (chainAbort) return;
    }
    // 1. scan — ingest new/changed transcripts. Incremental (dedup by uuid), and
    //    it is the ONLY step that brings new messages in, so it never backs off.
    //    NO yield checkpoint before this step: see `yieldMaintainFor` — scan is short, and skipping it
    //    makes the following sync bundle MISS messages.
    await runStep("scan", ["memory", "scan"]);
    if (chainAbort) return; // `finally` releases the token for the job the user just clicked

    // 2. embed — only when there is a vector backlog. Counting is a full
    //    anti-join (hundreds of ms on a 595MB memory), so when the backlog was
    //    last seen EMPTY, skip the count for a while (audit 2026-07-21).
    const skipCount = lastEmptyAt !== 0 && Date.now() - lastEmptyAt < IDLE_BACKOFF_MS;
    if (!skipCount) {
      // Counted in a WORKER: a full-table anti-join once stalled the daemon 3.85 s right after "scan: finished" (measured 25/09).
      // Worker broken/timed out ⇒ null ⇒ skip this count, DO NOT write an "empty" mark (writing it wrongly postpones counting for the whole
      // wait), retry next beat — and DO NOT fall back to counting synchronously (that is exactly what is being removed).
      const counted = await vectorRemainingInWorker(currentMemoryDb());
      const remaining = counted ?? 0;
      if (counted === null) {
        log("embed backlog: count failed in worker — skipped this tick");
      } else if (remaining > 0) {
        lastEmptyAt = 0;
        log(`embed backlog ${remaining} — running embed (--all)`);
        await runStep("embed", ["memory", "embed", "--all"]);
        if (chainAbort) return;
      } else {
        lastEmptyAt = Date.now();
      }
    }
    if (chainAbort) return;

    // 3. digest — cheap when nothing changed (content-hash guard skips sessions
    //    already summarised), so it can run every chain.
    await runStep("digest", ["memory", "digest", "--all"]);
    if (chainAbort) return;

    // 3b. paths — plan/21 §5: monitor every connected project for paths that died since its
    //     baseline (a folder moved/renamed ⇒ docs still point at the old name). ~0.5 s per repo,
    //     read-only on the repos, writes one derived state file under data/. In a CHILD like the
    //     others: 17 repos × fs walks would otherwise stall the daemon's event loop for seconds.
    //     Watch OFF (plan/21 §5.7) ⇒ no sweep: the user asked for silence, so nothing may keep writing state either.
    if (getPathsWatch()) {
      await runStep("paths", ["paths", "sweep"]);
      if (chainAbort) return;
    }

    // 5. CHANNEL RECONCILE — sparse (7 days). See `reconcileTick`.
    await reconcileTick();
  } finally {
    // Release BEFORE lowering the flag: whoever is waiting for the token must see it free, and a new `maintainTick`
    // run must not slip in between these two statements and steal the user's turn.
    chainRunning = false;
    releaseDaemonJob();
    if (chainAbort) {
      chainAbort = false;
      log("yielded - the maintenance chain runs again at the next tick");
    }
  }
}

/**
 * CHANNEL RECONCILE — a 7-DAY beat. Why this step is needed, and why exactly that number:
 *
 * The everyday sync path carries vectors by the LEDGER `vec_shipped` (`unshippedVectorIds`): it asks
 * *"have I sent this yet"*. But that ledger was **SEEDED** with every vector present at the upgrade to
 * schema v23 — on purpose, since without seeding the first sync run would carry ~290,000 vectors again. The cost: any vector
 * that was on the machine then but had NOT really reached the channel got stamped "sent", and **no sync run will
 * ever see it again**, however many runs. `plan/08 §8b` declares this itself and says plainly
 * the ledger's number is only a *LOWER bound*. Measured 2026-09-03: the ledger reported 497 missing, rebuilding the real channel showed
 * **6,310** missing.
 *
 * There is only ONE way to see it: rebuild the shared store into a TEMP store and compare by durable key — exactly what
 * `vectors-catchup` does, and also exactly the method of the recovery drill (`plan/18 §4b`).
 *
 * **7 days, not every maintenance beat:** this method decrypts the WHOLE channel (~2.3 GB, measured 6 minutes). Running it
 * every 30 minutes means reading 2.3 GB × 48 runs/day through the Drive virtual disk — exactly the load that hard-froze DriveFS twice
 * within one hour on 30/08 and gave birth to the chunking path (`plan/08 §8e`). Seven days ≈ 6 minutes of reading
 * per week: sparse enough to be invisible, dense enough that a hand-over to a new machine is never more than a week stale.
 *
 * **Why it sits INSIDE the maintenance chain and not in its own `setInterval`** (`02_RULES §Job ledger`
 * asks: *can it be merged into what already exists*): this chain already holds the daemon token, already has `chainAbort` to yield
 * to jobs the user clicks, already runs children at low priority. A separate tick means one more claim path, one
 * more lock race and one more place to break — for a job that runs once a week.
 *
 * **DIFFERENT from the recovery drill in `plan/18 §4c`**, where the "periodic" part was REJECTED — said plainly so no one reads it
 * as a contradiction: there the drill is a MEASUREMENT for a report, so *"the result expires at the very next
 * sync run"* makes a periodic schedule pointless. Here it is SELF-HEALING: on a mismatch it PATCHES within
 * the same run, so the result expiring does not matter — what matters is that the channel CONVERGES.
 */
const RECONCILE_EVERY_MS = 7 * 24 * 60 * 60_000;

export function reconcileDue(lastAt: number | null, now = Date.now()): boolean {
  if (!getDriveDir()) return false; // channel not connected ⇒ nothing to reconcile
  if (lastAt === null) return true; // never run ⇒ run the first time
  return now - lastAt >= RECONCILE_EVERY_MS;
}

async function reconcileTick(): Promise<void> {
  if (!reconcileDue(getVecReconcileLastAt())) return;
  log("channel reconcile (once in 7 days) - rebuilding the shared store in a temporary one to compare vectors…");
  // Write the mark BEFORE running: a failed run must not turn into a retry loop every 30 minutes
  // on a 2.3 GB read. Failed ⇒ try again next week.
  setVecReconcileLastAt(Date.now());
  const code = await runStep("reconcile", ["memory", "vectors-catchup"]);
  // Two DIFFERENT lines for two outcomes (`plan/08 §8d` rule ⑤: a log line that cannot tell
  // success from failure is noise). Fail-open: a failure does NOT drag the maintenance chain down (constitution article 9).
  // Exit ≠ 0 carries TWO meanings that must not be merged: ① the command really failed (Drive glitch…) · ② the command finished
  // and FOUND the channel short of messages. Both print the reason to stderr, and `runStep` dumps 20 stderr lines on
  // exit ≠ 0 ⇒ the line right below in `daemon.log` says which. Do not guess for the reader.
  if (code === 0) log("channel reconcile: done - the channel misses no message and holds every vector (or what was missing has just been appended).");
  else log("🔴 channel reconcile: exit " + code + " - EITHER the command failed OR the channel MISSES MESSAGES. Read the line `reconcile: stderr ·` right below. By hand: zemory memory vectors-catchup --dry-run");
}

/**
 * Clean up the host's scratch folder (`<temp>/claude/<project>/<session>/scratchpad`).
 *
 * Why a JOB and not a line of rules: measured 2026-08-20 on just ONE heavy work session —
 * **3.97 GB** sitting there (ONNX model downloaded for measuring, HuggingFace cache, browser profile). No one
 * cleaned it, no gate complained, and the user only found out when the disk was full. The user never remembers to check and does it once in a long while.
 *
 * NOT inside the job token and asks NO switch: it does not touch the store, does not compete for writes with anyone
 * (only reads/deletes inside the host's temp folder), so it is not hung on another feature's switch. Fail-open like every side layer (constitution article 9).
 */
/** Periodic repo sweep: conform · validate · todo verify over every registered repo, in a worker; report only. */
async function repoSweepTick(): Promise<void> {
  // 30 min: 22 repos sum to ~600 s alone (30/11: the two slowest, conform alone, 130 s and 90 s), so a 10 min ceiling dropped the
  // sweep whenever the machine was busy (skipped twice that morning). It reads only, in a child process.
  const r = await runInWorker<{ repos: number; red: number }>("docs/repo-sweep.js", "sweepRepos", [], 30 * 60_000, { isolate: "process" });
  if (!r.ok) log(`repo sweep skipped: ${r.error}`);
  else log(`repo sweep: ${r.value.repos} repo(s), ${r.value.red} with findings`);
}

/** Finished sessions are asked to close (jobs/rest.ts). In a child process: it reads whole transcripts. */
async function restTick(): Promise<void> {
  const r = await runInWorker<string[]>("jobs/rest.js", "restSweep", [], 120_000, { isolate: "process" });
  if (!r.ok) log(`rest sweep skipped: ${r.error}`);
  else for (const line of r.value) log(`rest: ${line}`);
}

/** Yellow marks are repaired without being asked for (jobs/keeper.ts). In a child process: it scans repos. */
async function keeperTick(): Promise<void> {
  const r = await runInWorker<string[]>("jobs/keeper.js", "keeperSweep", [], 10 * 60_000, { isolate: "process" });
  if (!r.ok) log(`keeper skipped: ${r.error}`);
  else for (const line of r.value) log(`keeper: ${line}`);
}

async function scratchTick(): Promise<void> {
  // 🔴 ALL FOUR cleanup passes run in a WORKER (`fnworker.ts`). Measured 2026-09-25 with a CPU profiler attached to the real
  // daemon: they are `statSync`/`readdirSync` over the whole scratch tree + `execFileSync` listing processes —
  // ~5 s blocking the event loop per pass, while the daemon still has to hold links and answer the stats board.
  const scratch = await runInWorker<ScratchSweepResult>("jobs/scratchpad.js", "sweepScratchpads", [{ keepSession: process.env.CLAUDE_SESSION_ID }]);
  try {
    if (!scratch.ok) throw new Error(scratch.error);
    const r = scratch.value;
    if (r.removed.length) {
      const mb = (n: number): string => (n / 1024 / 1024).toFixed(0);
      log(
        `scratch sweep: removed ${r.removed.length} sessions (${mb(r.removed.reduce((a, x) => a + x.bytes, 0))} MB) — ` +
          r.removed.map((x) => `${x.why} ${x.ageDays}d`).join(" · ") +
          ` · ${mb(r.keptBytes)} MB kept`,
      );
    }
  } catch (e) {
    log(`scratch sweep skipped: ${(e as Error).message}`);
  }
  // Same tick: zemory's own temp folders a killed process left behind (`sweepStaleTemps`).
  const temps = await runInWorker<string[]>("jobs/scratchpad.js", "sweepStaleTemps", [{}]);
  try {
    if (!temps.ok) throw new Error(temps.error);
    if (temps.value.length) log(`stale temp folders removed: ${temps.value.length} (${temps.value.slice(0, 3).join(" · ")})`);
  } catch (e) {
    log(`stale temp sweep skipped: ${(e as Error).message}`);
  }
  // Same 6-hour beat, same nature: "junk grows by the HOUR, sits under a gitignored path so no
  // gate sees it". Own try: a failed pass here must not steal the scratch cleanup pass above.
  const prof = await runInWorker<ProfileSweepResult>("memory/browser-rotate.js", "sweepBrowserProfiles", [{}]);
  try {
    if (!prof.ok) throw new Error(prof.error);
    const b = prof.value;
    if (b.reclaimed.length) {
      log(
        `browser profile sweep: reclaimed ${b.reclaimed.length} set-aside copies older than ${Math.round(b.keepMs / 86_400_000)} days` +
          ` (${b.kept} still kept inside the rollback window)`,
      );
    }
  } catch (e) {
    log(`browser profile sweep skipped: ${(e as Error).message}`);
  }
  // Same beat, and the MISSING PIECE of this very loop: the two passes above clean **FOLDERS**, no one cleans
  // **PROCESSES**. Measured 2026-09-12: 75 headless Edge processes still alive since morning, each window holding a
  // temp profile — not shown in `git status`, no gate looks, the user only sees Task
  // Manager full of strange processes (it cleans up after itself).
  // The safety constraints live in `sweepOrphanBrowsers`; here we only add the fact it cannot know
  // by itself: **whether a web job is running**. Running ⇒ touch nothing.
  try {
    // Block exactly what may CURRENTLY OWN a browser: the daemon's own web pull run
    // (`webRunning`), or a web/scan job holding the token (including one run by an outside CLI). Vector embedding
    // is NOT related — blocking on it turns the cleanup loop into one that never gets a turn.
    const job = daemonJobBusy();
    const busy = webRunning || job === "web-pull" || job === "scan" || cliHoldsWrite();
    const orphans = await runInWorker<OrphanSweepResult>("platform/browsersweep.js", "sweepOrphanBrowsers", [{ profileRoot: join(currentMemoryDir(), "browser"), busy }]);
    if (!orphans.ok) throw new Error(orphans.error);
    const b = orphans.value;
    if (b.killed.length) {
      log(`orphan browser sweep: closed ${b.killed.length} headless processes${b.dirs.length ? ` · deleted ${b.dirs.length} temporary profiles` : ""}`);
    }
    const temp = await runInWorker<string[]>("platform/browsersweep.js", "sweepOrphanTempProfiles", []);
    if (!temp.ok) throw new Error(temp.error);
    const gone = temp.value;
    if (gone.length) log(`temporary profiles nobody holds removed: ${gone.length} folders`);
  } catch (e) {
    log(`orphan browser sweep skipped: ${(e as Error).message}`);
  }
}

// ── Background WEB auto-pull ───────────────────────────────────────────────────────────
// 🔄 REVERSES the old rule *"the background scheduler must NOT pull web on its own"* (gate `scanweb-platforms.test.mjs`,
// reason at the time: *"opening a browser on its own every 10 minutes is wrong"*).
//
// **User settled 2026-08-28, and the argument belongs to the SURFACE, not the code:** the left panel of the tab
// *Sync & Backup* lays out `Web chat` as TICK boxes, right next to the block *"AUTOMATION — what the
// daemon does when on"*. Ticked yet nothing arrives for 24 days means the surface promises one thing and does another
// — exactly what `Rule_Keys_22_FailLoud` calls LYING. What was asked for: every source that is ticked goes into the store by
// itself, all of it, with nothing missing.
//
// The OLD reason was not wrong — it just stopped being right: the wrong thing was *a window jumping into the user's face*, and that
// is now solved by `hidden` (real Chrome, pushed off screen; measured 2026-08-28: pulled
// 914 listed conversations successfully, `status:done`, no window shown).
//
// Two constraints that must NOT be dropped:
//  · **box NOT ticked ⇒ not touched** — `scanWeb` returns `excluded` itself, and here we filter FIRST so as
//    not to spend a browser launch on a lane the person turned off;
//  · **a failure must be REPORTED** (a checked source that fails to pull is reported) ⇒ every outcome is written into `setWebPull`, failures included.

/** Session expired ⇒ back off FULLY, do not retry every beat: a web pull needs a PERSON to sign in, so retrying
 *  densely only wastes the machine and spawns hidden windows, it never heals itself. */
const WEB_RETRY_AFTER_FAIL_MS = 6 * 60 * 60_000;
/** A healthy lane must still be re-asked on a beat — but more sparsely than maintain, since each run is a
 *  real browser launch (measured: ~1 minute just to start + list). */
const WEB_EVERY_MS = 3 * 60 * 60_000;
let webRunning = false;

export function webLaneKey(platform: string, account: string): string {
  return account === "main" ? platform : `${platform}#${account}`;
}

/**
 * The `main` slot is PERMANENTLY DEAD — stop retrying, NOT "back off longer" (fix 2026-08-31).
 *
 * Why the `main` slot needs its own rule: `accountsOf()` (webslots.ts) DELIBERATELY always lists `main`
 * whether or not its profile folder exists — every OTHER slot is only pulled after it has
 * signed in successfully once (`pullableAccountsOf`), but `main` is not, since it is the DEFAULT slot,
 * the first one before the user knows about numbered slots. Measured consequence: the `chatgpt` (main) slot broke since
 * 2026-08-29, **0/0 successful pulls** across the whole log, and every ~6 hours it opened a
 * Brave window on its own (hidden off screen) and failed — forever, since no rule let it STOP.
 *
 * Stop conditions, both MUST hold — narrow on purpose, so a live `main` slot is not touched
 * (e.g. `claude` main still pulls normally, this fix must NOT reach it):
 *  ① the LATEST outcome of `main` is `need-login` — the DECISIVE signal "a PERSON must sign in again",
 *    quite unlike a passing error (`no-tab`/CDP dropped) that the next run may get past on its own;
 *  ② a NUMBERED slot of the SAME platform has an `ok:true` outcome — proving that platform IS covered, `main`
 *    is a dead duplicate, not "no one ever signed in".
 *
 * NOT locked permanently in the absolute sense: clicking Link/+ Add source in the UI still calls
 * `scanWeb` directly (the `probeOnly`/`/connect` path), not through `webPullTargets` — the user can sign
 * in again by hand at any time, all that is turned off is the HIDDEN SELF-RETRY LOOP.
 */
export function deadMainLane(platform: string, pulled: Record<string, { ok: boolean; status: string }>): boolean {
  const own = pulled[platform];
  if (!own || own.status !== "need-login") return false;
  const prefix = `${platform}#`;
  return Object.entries(pulled).some(([lane, r]) => lane.startsWith(prefix) && r.ok === true);
}

/** Is this lane due? Failed recently ⇒ back off; just finished ⇒ wait. */
export function webDue(prev: { at: string; ok: boolean } | undefined, now = Date.now()): boolean {
  if (!prev) return true; // never run
  const age = now - Date.parse(prev.at);
  if (!Number.isFinite(age)) return true; // broken timestamp ⇒ treat as due, do not get stuck forever
  return age >= (prev.ok ? WEB_EVERY_MS : WEB_RETRY_AFTER_FAIL_MS);
}

/**
 * Which web lanes are WORTH pulling this run — a PURE function, so the gate can measure BEHAVIOUR.
 *
 * Split out because the first version kept this logic inside `webTick` and the gate could only grep words in
 * `scheduler.ts`. A mutation run exposed it at once: editing `dist` left the gate green — it inspected the SOURCE FILE
 * not the behaviour, exactly the kind of "decorative gate" that `02_RULES` requires to be proven
 * able to go red. With a pure function, a mutation in it really turns the gate red.
 *
 * Three rules, each treats one kind of mistake:
 *  · **box NOT ticked ⇒ dropped AT ONCE, before even asking whether it is due** — `scanWeb` drops it too,
 *    but by then a browser launch has already been spent on a lane the person turned off;
 *  · **failed ⇒ back off longer** — a web pull needs a PERSON to sign in, dense retries never heal by themselves;
 *  · **`main` fully dead once a numbered slot covers it (`deadMainLane`) ⇒ removed FROM the hidden self-retry loop** — backing off
 *    6 hours is still backing off, not stopping; this slot would retry forever without its own rule.
 */
/**
 * This slot NEEDS A PERSON TO SIGN IN — the auto-pull loop must SKIP it, permanently, until the user
 * clicks reconnect themselves.
 *
 * 🔴 FEATURE BUG, caught by the user on 2026-09-02: the UI opened a sign-in window by itself, which only the user's own choice may do. Right: pulling
 * IN THE BACKGROUND
 * is something the machine may do itself; **opening a sign-in window demands a person's attention**, and no one
 * allowed the machine to do that by itself.
 *
 * The measured cost: the machine switched default browser Brave → Edge ⇒ `borrowCookies` moved all 4 profiles
 * over ⇒ **all 4 slots `need-login` at once**. With `WEB_RETRY_AFTER_FAIL_MS` = 6 hours, each slot
 * opened ONE REAL WINDOW every 6 hours ⇒ **4 windows / 6 hours, forever**. The log has exactly that trace:
 * 15:58 · 16:01 · 16:01 then 02:14 · 02:16 · 02:19 then 04:03, and the user screenshotted 3 Edge icons on the
 * taskbar. `deadMainLane` could not save it since it only suppresses `main` WHEN a numbered slot of the same platform is alive —
 * here no slot was alive.
 *
 * Why STOP FULLY and not back off longer: `need-login` does not heal by itself **WHEN NO PERSON IS THERE**.
 * With no human, backing off 6 hours or 60 hours only changes the beat of the same useless work — and each
 * useless time is a window slapped in the user's face. This state already lives in `webPull` so
 * the UI can show the "disconnected" exclamation mark; the user clicking it goes down the `/connect` path (started
 * by a PERSON) and the slot comes back to life.
 *
 * 🔴 **BUT WHEN A PERSON IS THERE IT DOES HEAL — and the first version of this rule left the slot HANGING FOREVER.**
 * The phrase *"never heals by itself"* above was my wording and it is WRONG in exactly the most common case: the
 * user signs in BY HAND in the open window. Then the session is real, but:
 *   · the slot was already removed from the auto-pull loop (line below) ⇒ no run checks it again;
 *   · `startLoginWatch` only watches for **15 minutes** and lives in daemon RAM ⇒ once the time is up, or the daemon
 *     restarts, the watcher is gone.
 * ⇒ The surface shows "disconnected" for a slot that IS signed in, forever. Really measured 2026-09-02 (the user screenshotted
 * ChatGPT fully signed in next to the box saying *"NOT linked — signed out"*): slot `chatgpt#2` had
 * `webAuth ok:true` 08:27 but `webPull need-login` 15:53, and 16 minutes later it still hung — the window WAS
 * open and signed in. Same family of "the surface lies" bugs as the two cases fixed the same day, just in the opposite direction.
 *
 * **The way out, without breaking the rule "the machine does not open a sign-in window on its own":** before skipping, READ the
 * cookie jar of that very slot (`jarHasSession`) — a file read, **no window opened**:
 *   · `true`  ⇒ the old verdict is STALE, put the slot back into the pull loop (background pulling is something the machine may do);
 *   · `false` ⇒ really still signed out ⇒ keep as is: skip;
 *   · `null`  ⇒ could not read (Chromium holds the lock because the window is open) ⇒ **skip**, do not guess.
 *     The `null` case heals as soon as the user closes the window: the next web beat reads the jar and the slot recovers.
 */
/**
 * Does a web slot's cookie jar HAVE a signed-in session — READ ONLY, no window opened.
 * `null` = cannot conclude (Chromium holds the lock because the window is open · the platform has not declared its session cookie name).
 */
function webLaneSessionOnDisk(platform: string, account: string): boolean | null {
  try {
    const jar = join(webProfileDir(platform, account), "Default", "Network", "Cookies");
    return jarHasSession(jar, platform);
  } catch {
    return null; // fail-safe: cannot read ⇒ do not judge, keep the old behaviour
  }
}

export function needsLoginLane(
  prev: { ok: boolean; status: string } | undefined,
  laneHasSession?: () => boolean | null,
): boolean {
  if (!(!!prev && prev.ok === false && prev.status === "need-login")) return false;
  // Only `true` cancels the old verdict — `null`/error keeps the old behaviour (fail-safe, constitution article 9).
  try {
    return laneHasSession?.() !== true;
  } catch {
    return true;
  }
}
export function webPullTargets(
  platforms: string[],
  accountsFor: (p: string) => string[],
  sourceOf: (p: string) => string | undefined,
  host: string,
  excludes: Parameters<typeof isExcluded>[1],
  pulled: Record<string, { at: string; ok: boolean; status: string }>,
  now = Date.now(),
  /** Does this slot HAVE a session on disk — read only, no window opened. Injectable so the gate needs no disk. */
  laneHasSession: (platform: string, account: string) => boolean | null = webLaneSessionOnDisk,
): { platform: string; account: string; lane: string }[] {
  const out: { platform: string; account: string; lane: string }[] = [];
  for (const platform of platforms) {
    const source = sourceOf(platform);
    if (source && isExcluded({ origin: "web", host, source }, excludes)) continue;
    for (const account of accountsFor(platform)) {
      if (account === "main" && deadMainLane(platform, pulled)) continue;
      const lane = webLaneKey(platform, account);
      const prev = pulled[lane];
      // Needs sign-in ⇒ OUT OF the auto-pull loop. The machine must not open a sign-in window on its own; the UI shows the
      // "disconnected" exclamation mark, it opens only when the user clicks. BUT if the slot's cookie jar HAS a session again
      // (the user just signed in by hand) then the old verdict is STALE — see the comment block of `needsLoginLane`.
      if (needsLoginLane(prev, () => laneHasSession(platform, account))) continue;
      // Got past the line above EVEN THOUGH the log says `need-login` ⇒ the session really is back. Make it due AT ONCE,
      // do not make it wait out the `WEB_RETRY_AFTER_FAIL_MS` (6 hours) of the old failed run: the user just signed
      // in and is LOOKING at the surface, and the surface is saying something wrong. This pull run is still HIDDEN (window pushed
      // out of sight) so it does not break the rule "the machine does not demand a person's attention on its own".
      const healedFromNeedLogin = !!prev && prev.ok === false && prev.status === "need-login";
      if (healedFromNeedLogin || webDue(prev, now)) out.push({ platform, account, lane });
    }
  }
  return out;
}

/**
 * 🔴 IF YOU YIELD YOU MUST SCHEDULE A RETURN — the THIRD time this repo has paid for the same shape of bug.
 *
 * The first version of `webTick` (written 2026-08-28) just did `return` on meeting another writer, waiting out the
 * 20-minute cycle. Caught RIGHT in the first acceptance run: daemon starts → maintenance chain
 * runs embed (30 minutes → 3 hours) → `webTick` fires at minute 3, sees `child`, skips the run. With a beat of
 * 20 minutes and an embed lasting hours it **never gets a turn** — exactly what just stalled auto-sync
 * for 19 hours, and before that stalled it 2.5 hours back on 12/08.
 *
 * Written here because the lesson is not "remember to add a retry": it is **every background job must assume the blocker
 * NEVER takes a break**. Fighting starvation with "wait for the next cycle" only works when the machine has idle moments —
 * and measured for real, the embed backlog almost never reaches 0 (`plan/14 §3`).
 */
const WEB_RETRY_MS = 4 * 60_000;
let webRetry: ReturnType<typeof setTimeout> | null = null;

async function webTick(): Promise<void> {
  if (!getScheduler()) return;
  if (webRunning || chainRunning || child || syncJobRunning() || cliHoldsWrite()) {
    if (!webRetry) {
      webRetry = setTimeout(() => {
        webRetry = null;
        void webTick();
      }, WEB_RETRY_MS);
      webRetry.unref?.();
    }
    return;
  }
  // The work list is built BEFORE grabbing the token: if no lane is due then do not touch
  // the write gate — an empty claim/release still makes `memory_jobs` report "busy".
  const todo = webPullTargets(
    platformsInUse().filter((k) => !PLATFORMS[k]?.loginOnly),
    pullableAccountsOf,
    (p) => PLATFORMS[p]?.source,
    hostname() || "unknown",
    getScopeExclude(),
    getWebPull(),
  );
  if (!todo.length) return;
  if (!claimDaemonJob("web-pull")) return;
  webRunning = true;
  try {
    for (const j of todo) {
      if (chainAbort) break; // a button the user clicked — yield at once, the rest is left for the next beat
      try {
        const r = await scanWeb({ platform: j.platform, account: j.account, hidden: true }, (m) => log(`web ${j.lane}: ${m}`));
        // `login-only` is a GOOD OUTCOME for a platform with no pull path yet: the slot is linked, nothing to pull.
        // Counting it as a failure leaves the source row hanging ⚠ forever for a perfectly normal state.
        const ok = r.status === "done" || r.status === "login-only";
        setWebPull(j.lane, { ok, status: r.status, pulled: r.pulled });
        log(
          ok
            ? `web ${j.lane}: pulled · +${r.pulled ?? 0} conversations (skipped ${r.skipped ?? 0} · failed ${r.failed ?? 0})`
            : `🔴 web ${j.lane}: NOT pulled - ${r.status}${r.status === "need-login" ? " (needs signing in again; the Sources table shows ⚠)" : ""}`,
        );
      } catch (e) {
        const error = e instanceof Error ? e.message.slice(0, 200) : String(e);
        setWebPull(j.lane, { ok: false, status: "error", error });
        log(`🔴 web ${j.lane}: error - ${error}`);
      }
    }
  } finally {
    webRunning = false;
    releaseDaemonJob();
    if (chainAbort) chainAbort = false;
  }
}

/**
 * 🔴 IF YOU YIELD YOU MUST COME BACK — otherwise yielding once means yielding forever.
 *
 * The old version: blocked ⇒ `return`, wait out the 30-minute cycle. Sounds harmless, but combined with two
 * clocks of the SAME cycle created at the SAME instant it becomes **permanent starvation**:
 * `maintainTick` registers FIRST so when due it runs first, and it runs synchronously right up to the moment
 * of `spawn` (assigning `child`) before releasing the event loop — `syncTick` runs right after, sees `child` ⇒ skips
 * the run. And so on every 30 minutes.
 *
 * Measured 2026-08-12: turned the scheduler on at noon ⇒ **2.5 hours without a single sync run**, Drive
 * completely empty, no error, no log. Before that autosync ran steadily **only because the scheduler was OFF**
 * (maintainTick returned early ⇒ no `child` ⇒ sync had a clear road). So turning one switch on
 * killed another switch, and no gate saw it.
 */
const SYNC_RETRY_MS = 3 * 60_000;
let syncRetry: ReturnType<typeof setTimeout> | null = null;

/**
 * A one-line summary of a SUCCESSFUL sync run, read from the JSON the child prints.
 *
 * Needed because a bare "OK" cannot tell *"pushed 3,812 messages"* from *"nothing to push"* — and
 * the 26/08 case itself was a string of runs that looked done. Read loosely (`unknown` → narrowed) since this is JSON
 * over a pipe between two processes, not a value inside the same process.
 */
export function describePush(result: unknown, vi = false): string {
  const r = result as { push?: { kind?: string; messages?: number; bytes?: number }; embedded?: number; phases?: string } | undefined;
  if (!r?.push) return "";
  const { kind, messages = 0, bytes = 0 } = r.push;
  // `phases` = per-phase seconds from the child (`syncrun.ts`), so a slow round can be blamed on
  // the phase that was slow instead of on "sync". Older children do not send it — then nothing.
  const phases = r.phases ? ` · ${r.phases}` : "";
  if (kind === "none") return vi ? ` · không có gì để đẩy${phases}` : ` · nothing to push${phases}`;
  if (vi) return ` · ${kind} ${messages} tin / ${bytes} byte${r.embedded ? ` · nhúng thêm ${r.embedded}` : ""}${phases}`;
  return ` · ${kind} ${messages} messages / ${bytes} bytes${r.embedded ? ` · embedded ${r.embedded} more` : ""}${phases}`;
}

/**
 * WHO is holding the store — a PURE function so the gate can measure it, and so the message calls the blocker by its RIGHT NAME.
 *
 * The order of checks keeps the old semantics (`child || syncJobRunning() || cliHoldsWrite()`); the only
 * addition is *saying* which one. A "waiting" line with no name still makes the reader dig through
 * the logs of three different things — so it is still silence, just longer.
 */
export function syncBlockedBy(s: {
  maintainChain: boolean;
  syncRunning: boolean;
  cliHolder: string | null;
  /**
   * Label of whoever holds the DAEMON job slot (`claimDaemonJob`), if any — `null` means free.
   *
   * 🔴 Why this dimension is needed (bug measured 2026-08-31): the three dimensions above do NOT cover every token holder.
   * `web-pull` (scheduler §web) also does `claimDaemonJob`, but it is not a `child` of the maintenance
   * chain, not sync, not a CLI ⇒ this gate returned `null` = "free" while the token was
   * held. Measured consequence in a real log: 08:24:56 the gate said "go" → the scheduler spent the schedule slot,
   * opened the `autosyncRunAt` log, printed "starting background sync job" → only then did `claimDaemonJob("sync")`
   * fail because `web-pull` was holding it. Two runs (08:24:56 · 08:25:56) "starting" yet NOT one
   * ran, no outcome was written, the log stuck open ⇒ the Drive Sync card showed red "cut off mid-run" for
   * a run that NEVER started. A red light that lies is a red light that loses its worth.
   */
  jobHolder?: string | null;
}): string | null {
  if (s.maintainChain) return "the maintenance chain (scan/embed/digest)";
  if (s.syncRunning) return "a sync run in progress";
  // `"?"` = we know SOMEONE holds it but not the name: the hold flag in daemon memory carries no label, only
  // the FILE lock has one. Saying "name unknown" is more honest than making up a tidy-sounding name.
  if (s.cliHolder) return s.cliHolder === "?" ? "a CLI command writing the store (name unknown)" : `the CLI command ${s.cliHolder}`;
  // Checked LAST: the three dimensions above can say a MORE SPECIFIC line for the same holder (e.g. `sync` already became "a
  // sync run is in progress"), so only when none of them claims it do we fall back to the token's raw label.
  if (s.jobHolder && s.jobHolder !== "sync") return `the job ${s.jobHolder} holding the store`;
  return null;
}

/** Inside a waiting spell (the "waiting" line was already printed) — so that line is not printed again every 3 minutes. */
let waitingSince = 0;

/**
 * 🔴 A YIELD MUST BE SAID OUT LOUD, AND A YIELD MUST NOT SPEND THE TURN (fix 2026-08-30).
 *
 * Two holes measured in the same run, same family *"backing off in silence"*:
 *  ① the yield branch `return`ed SILENTLY — not one line. Evidence: `autosyncLastAt` only reached
 *    06:00:50Z while `daemon.log` had NO `starting` line at that time ⇒ the gate fired, yielded,
 *    and a user reading the log sees exactly *"auto-sync never ran"* (the user saw manual syncs only).
 *  ② `syncGate` wrote the mark BEFORE knowing whether the run could go ⇒ one yield **eats
 *    a 30′ turn**. The rescue was `syncRetry` at 3 minutes, but it is an IN-PROCESS variable: a daemon
 *    restart loses the appointment, while the mark was already made durable. Now the mark is only spent when the run REALLY
 *    starts (or when there is nothing left to do), so no matter how long it yields, no turn is lost.
 *
 * Returns a verdict so `syncGate` and the test gate can read BEHAVIOUR, not words in the log.
 */
type SyncTickVerdict = "started" | "blocked" | "off";

function syncTick(): SyncTickVerdict {
  // "off" also SPENDS the turn, quite unlike "blocked": switch off / Drive not linked is a DURABLE fact —
  // asking again after 60 s only costs a config read and changes nothing. Not spending it here makes
  // the 60 s gate spin forever. A blocker is the opposite: it WILL finish, so the turn must be kept.
  if (!getAutosync() || !getDriveDir()) {
    setAutosyncLastAt(Date.now());
    return "off"; // no Drive folder linked → nothing to sync
  }
  const holder = syncBlockedBy({
    maintainChain: !!child,
    syncRunning: syncJobRunning(),
    cliHolder: cliWriteHolder()?.label ?? (cliHoldsWrite() ? "?" : null),
    jobHolder: daemonJobBusy(),
  });
  if (holder) {
    // Yield to the writer, but SCHEDULE A RETURN soon instead of waiting out the cycle.
    if (!syncRetry) {
      syncRetry = setTimeout(() => {
        syncRetry = null;
        syncTick();
      }, SYNC_RETRY_MS);
      syncRetry.unref?.();
    }
    // Print ONCE per waiting spell, not every 3 minutes — noise makes people skip the log,
    // and skipping the log is exactly how the 26/08 case drifted for 20 hours.
    if (!waitingSince) {
      waitingSince = Date.now();
      log(`auto-sync - waiting for ${holder}; trying again every ${Math.round(SYNC_RETRY_MS / 60_000)}′ (the turn is kept)`);
    }
    return "blocked";
  }
  if (waitingSince) {
    log(`auto-sync - the way is free after ${Math.round((Date.now() - waitingSince) / 60_000)}′, starting`);
    waitingSince = 0;
  }
  // 🔴 DO NOT spend the mark / DO NOT open the log / DO NOT print "starting" BEFORE KNOWING THE RUN WILL GO (fix 2026-08-31).
  //
  // The old version did all three here and only then called `startSyncJob`, yet that function has ONE MORE failure door
  // after the gate above: `claimDaemonJob("sync")` can miss because another daemon job holds the token —
  // and in the no-preempt branch it EXITS EARLY, **without calling `onDone`**, so `setAutosyncRunAt(null)`
  // never runs. Three consequences at once, measured in a real log 2026-08-31:
  //   ① the `autosyncRunAt` log STUCK OPEN ⇒ the next daemon start printed 🔴 "cut off mid-run" for a run that NEVER
  //      started, and the Drive Sync card showed a false red (exactly what made the user ask "what is this error");
  //   ② `autosyncLastAt` got spent ⇒ TURN LOST: exactly bug ② that the 2026-08-30 round fixed for the `holder` branch,
  //      while this branch was missed — the same bug, two ways in, only one way sealed;
  //   ③ the log printed "starting background sync job" twice (08:24:56 · 08:25:56) for two runs that did NOT run
  //      ⇒ that log line lies, and it is the line people rely on to believe auto-sync is alive.
  // Now: call first, write the log only when `running` is REAL. The `startSyncJob` callback runs from the child's
  // 'exit'/'close' event, so it CANNOT fire before this call returns, hence there is no race
  // window where the callback closes the log and we then reopen it.
  const started = startSyncJob(onSyncOutcome, { lowPriority: true });
  if (!started.running) {
    // Not an ERROR — a yield. Say it (silence is exactly how the 26/08 case drifted 20 hours) and KEEP the turn:
    // `syncTick` schedules a retry, the schedule mark is not spent so the next run still comes.
    if (!syncRetry) {
      syncRetry = setTimeout(() => {
        syncRetry = null;
        void syncTick();
      }, SYNC_RETRY_MS);
      syncRetry.unref?.();
    }
    if (!waitingSince) {
      waitingSince = Date.now();
      log(`auto-sync - could not take the store yet (${started.error ?? "unknown"}); trying again every ${Math.round(SYNC_RETRY_MS / 60_000)}′ (the turn is kept)`);
    }
    return "blocked";
  }
  // The mark is spent HERE, not in `syncGate` — see ② above.
  setAutosyncLastAt(Date.now());
  // "Running" log: still left when the daemon comes up = this run died without managing to report (see `startScheduler`).
  setAutosyncRunAt(Date.now());
  log("auto-sync — starting background sync job");
  // lowPriority: this run is started by the MACHINE. The "Sync now" button calls the same function but does NOT pass the flag
  // — then the user is sitting there waiting.
  // 🔴 LOG THE OUTCOME, not "finished running" (2026-08-26). The old line `auto-sync: job finished` printed
  // EXACTLY the same for a run that pushed and a run that failed — so when the 26/08 run died with `UNKNOWN: unknown
  // error, write`, `daemon.log` still only said "finished" and no one knew anything was wrong for 20 hours
  // (watermark stuck, the shared channel bloated with duplicate blocks). A log line that cannot tell
  // success from failure is not an observation layer, it is noise.
  return "started";
}

/** Outcome of one auto-sync run — split out of `syncTick` so the `startSyncJob` call stands BEFORE the log writing. */
function onSyncOutcome(s: SyncJobStatus): void {
  setAutosyncRunAt(null); // has an outcome ⇒ close the "running" log
  // The outcome goes into the DURABLE LOG for the Drive Sync card to read — the log file is for people digging, the durable log is for the
  // dashboard: the user only looks at the dashboard, whichever layer breaks must show THERE (user 2026-08-30).
  if (s.ok) setAutosyncLastResult({ ok: true, detail: describePush(s.result, true).replace(/^ · /, "") });
  else setAutosyncLastResult({ ok: false, kind: "fail", detail: s.errorVi ?? s.error ?? "unknown" });
  if (s.ok) log(`auto-sync: OK${describePush(s.result)}`);
  else log(`🔴 auto-sync FAILED: ${s.error ?? "reason unknown"}`);
  // Print on BOTH outcomes. A SUCCESSFUL run can also carry a warning worth reading — e.g.
  // "Drive threw a false error but a recount shows the blocks are all there"; printing only on failure means exactly the
  // rarest and most valuable event is the one swallowed.
  if (s.stderr) log(`auto-sync - details:\n${s.stderr}`);
}

/** Start the background loops. Idempotent — a second call is a no-op. */
export function startScheduler(): void {
  if (maintainTimer || syncTimer) return;
  // Tell the write-gate that the maintenance chain CAN yield, so the "Sync now" button cuts into the middle of
  // a long embed run instead of being refused. Registered via the write-gate (not called directly) since
  // `scheduler → syncjob` already exists, the reverse direction would be a circular import.
  registerJobYielder(yieldMaintainFor);
  maintainTimer = setInterval(() => void maintainTick(), MAINTAIN_EVERY_MS);
  // Web pull beat: phase-shifted so it does not come due at the same time as maintain (same starvation lesson as in
  // `syncTick`). Prime one run after 3 minutes so that right after the machine starts the web sources begin arriving, rather
  // than waiting out the first cycle.
  webTimer = setInterval(() => void webTick(), WEB_TICK_EVERY_MS);
  setTimeout(() => void webTick(), 3 * 60_000).unref?.();
  scratchTimer = setInterval(() => void scratchTick(), SCRATCH_EVERY_MS);
  setTimeout(() => void scratchTick(), 90_000).unref?.(); // prime one run after the daemon settles
  // Repo sweep (plan/28 §0q): its own clock like the scratch sweep — it reads, never writes a store, so it hangs on no
  // feature switch. First run 5 minutes after boot, off the other clocks' starting beats.
  repoSweepTimer = setInterval(() => void repoSweepTick(), REPO_SWEEP_EVERY_MS);
  repoSweepTimer.unref?.();
  setTimeout(() => void repoSweepTick(), 5 * 60_000).unref?.();
  restTimer = setInterval(() => void restTick(), REST_EVERY_MS);
  keeperTimer = setInterval(() => void keeperTick(), KEEPER_EVERY_MS);
  keeperTimer.unref?.();
  setTimeout(() => void keeperTick(), 4 * 60_000).unref?.();
  restTimer.unref?.();
  setTimeout(() => void restTick(), 2 * 60_000).unref?.();
  // PHASE-SHIFTED by half a cycle: two clocks of the same cycle created at the same time come due at the SAME
  // instant, and the one registered first always wins the turn (see the comment in syncTick). Put sync
  // between two maintenance beats so by the time it is due the other chain finished long ago.
  // The sync clock is now a 60 s GATE asking the schedule (`autosyncDue`): default `interval 30′` = exactly the old beat, counted from the DURABLE mark
  // in config — a restart does not reset the clock to 0. Due while the machine is busy (scan/embed) ⇒ `syncTick` reschedules itself in 3′.
  syncTimer = setInterval(syncGate, 60_000);
  void SYNC_EVERY_MS; void import("../modules/accounts/watch.js").then((m) => m.startAccountWatch()).catch(() => undefined); // plan/42: every account's usage
  // The HTTP server keeps the process alive; don't let these timers do it.
  maintainTimer.unref?.();
  syncTimer.unref?.();
  scratchTimer?.unref?.();
  // Kick the chain shortly after boot, then on the interval.
  setTimeout(() => void maintainTick(), 15_000).unref?.();
  log(`started (maintain ${getScheduler() ? "on" : "off"}, auto-sync ${getAutosync() ? "on" : "off"})`);
  // 🔴 If the previous run died without managing to report, it MUST be said here — this is the ONLY place left that can say it.
  const note = interruptedRunNote(getAutosyncRunAt(), Date.now());
  if (note) {
    log(note);
    // A cut-off run is also an OUTCOME — into the durable log for the dashboard, not just the log file.
    setAutosyncLastResult({ ok: false, kind: "interrupted" });
    setAutosyncRunAt(null); // once reported, close the log, do not let it cry again on every start
  }
}

/**
 * Message for an auto-sync run with NO outcome — a PURE function so the gate can measure it.
 *
 * A sync run's outcome lives in the `startSyncJob` callback, i.e. inside the daemon process.
 * Daemon killed midway ⇒ the callback never runs ⇒ `daemon.log` only has one
 * "starting" line then silence. Measured 2026-08-30 on a real log: **7/11 runs silent in exactly that way**, and each silent run
 * reads exactly like a run that never happened. The durable log `autosyncRunAt` is the only thing that can bridge
 * the process boundary so the next start can say this line.
 */
export function interruptedRunNote(runAt: number | null, now: number): string | null {
  if (runAt === null) return null;
  const mins = Math.max(0, Math.round((now - runAt) / 60_000));
  return `🔴 auto-sync: the run started ${new Date(runAt).toISOString()} (${mins}′ ago) left NO outcome - almost certainly cut off by this restart. The next run pushes what is still missing.`;
}

/** Stop the loops and any running child (tests / shutdown). */
export function stopScheduler(): void {
  if (maintainTimer) clearInterval(maintainTimer);
  if (syncTimer) clearInterval(syncTimer);
  if (scratchTimer) clearInterval(scratchTimer);
  if (webTimer) clearInterval(webTimer);
  if (repoSweepTimer) clearInterval(repoSweepTimer);
  if (keeperTimer) clearInterval(keeperTimer);
  if (restTimer) clearInterval(restTimer);
  maintainTimer = syncTimer = scratchTimer = webTimer = repoSweepTimer = restTimer = keeperTimer = null;
  chainRunning = false;
  if (child) {
    try {
      child.kill();
    } catch {
      /* already gone */
    }
    child = null;
    releaseDaemonJob();
  }
}
