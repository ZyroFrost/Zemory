// Black-box logger for the long-running daemon.
//
// The daemon exited with code 1 once (2026-07-21) and left NOTHING in stderr —
// not even the lifecycle lines the JS black box prints. Two failure modes explain
// that, and this module closes both:
//   1. A NATIVE crash (a segfault inside better-sqlite3 / onnxruntime) tears the
//      process down before any JS handler — uncaughtException included — can run.
//      Node's diagnostic report is the only thing that captures WHERE a native
//      fatal happened, so we arm it to dump a JSON report (with a native stack)
//      next to the log.
//   2. When the daemon is detached (autostart / tray), its stderr is not attached
//      to any console, so console.error goes nowhere. Mirroring every lifecycle
//      line to a FILE means the next boot can always see how the last one died.
//
// Fail-open at every step (constitution article 9): logging must never be the thing that kills
// the process it exists to record.

import { renameSync, statSync, appendFileSync, mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { currentMemoryDir } from "../memory/db.js";

/** `<memory dir>/logs` — the data-dir logs folder (moves with `memory relocate`).
 *  NOT `~/.zemory/logs`: the comment used to say that, and a later session went
 *  looking there, found nothing, and concluded there were no logs at all. Home
 *  only ever holds `location.json`; everything else lives beside the store. */
/** Exported because the in-app log surface (`plan/24 §10.3`) needs to read exactly this folder. Before that it
 *  was private, and as a result the log could ONLY be seen by opening the daemon's console window — exactly what
 *  `§10.1` had just forbidden. Hiding the console without opening a way to read the log shuts off diagnosis too. */
export function logsDir(): string {
  const dir = join(currentMemoryDir(), "logs");
  mkdirSync(dir, { recursive: true });
  return dir;
}

/** Append one ISO-timestamped line to daemon.log AND mirror it to stderr. */
/**
 * HEARTBEAT — the ONLY trace left when the daemon is HARD-KILLED.
 *
 * Measured 2026-08-10 on a real death: NO `shutting down`, NO
 * `process exit code=`, NO `report.*.json`, and Windows recorded no
 * `Application Error` for `node.exe` either. Four sources silent together rule out every
 * exit path that goes through Node (signal · tray · uncaughtException · clean exit) — leaving
 * exactly one possibility: **TerminateProcess from outside**, and in that case the process
 * gets NO chance to run any handler.
 *
 * ⇒ An in-process black box can in PRINCIPLE not catch this case. The only thing still
 * usable is a trace written BEFORE death: each beat overwrites a timestamp, so
 * next time we know in which MINUTE it died and can compare with the system log, RAM
 * pressure, or what the user just did. Overwrite (not append) so the file does not grow.
 */
export function daemonHeartbeat(): void {
  try {
    mkdirSync(logsDir(), { recursive: true });
    writeFileSync(join(logsDir(), "daemon-heartbeat"), `${new Date().toISOString()} pid=${process.pid}\n`);
  } catch {
    /* the heartbeat is diagnostics; if it fails, let it go — it must not take the daemon down with it */
  }
}

/** The last beat of a daemon that leaves on its own (signal · tray · crash it could log): the heartbeat ends in ` exit`.
 *  A heartbeat without it, and a port that refuses, is a daemon killed from outside (TerminateProcess) - the window
 *  then starts a new one (platform/window.ts, user 24/11: the app keeps itself running). */
export function daemonExitMark(): void {
  try {
    writeFileSync(join(logsDir(), "daemon-heartbeat"), `${new Date().toISOString()} pid=${process.pid} exit\n`);
  } catch {
    /* diagnostic only */
  }
}

/** Pure: did the heartbeat's owner `pid` leave on its own? Unknown (no file, another pid) counts as not killed. */
export function killedFromOutside(heartbeat: string | null, pid: number): boolean {
  if (!heartbeat) return false;
  const m = /pid=(\d+)( exit)?\s*$/.exec(heartbeat.trim());
  return !!m && Number(m[1]) === pid && !m[2];
}

/** Over this the log becomes `daemon.log.1` (the one before it goes) and a new one starts: one noisy day in October left 120 MB,
 *  and the log screen reads the file whole. */
export const LOG_MAX_BYTES = 20 * 1024 * 1024;
const ROTATE_CHECK_EVERY = 500;
let sinceCheck = ROTATE_CHECK_EVERY; // the first line of a process checks

export function rotateLog(file: string, max: number = LOG_MAX_BYTES): boolean {
  try {
    if (statSync(file).size <= max) return false;
    renameSync(file, `${file}.1`);
    return true;
  } catch {
    return false; // no log yet, or another process holds it: the next check tries again
  }
}

export function daemonLog(line: string): void {
  const msg = `${new Date().toISOString()} ${line}`;
  console.error(msg);
  try {
    const file = join(logsDir(), "daemon.log");
    if (++sinceCheck > ROTATE_CHECK_EVERY) { sinceCheck = 0; rotateLog(file); }
    appendFileSync(file, msg + "\n");
  } catch {
    /* disk full / permission — never let logging crash the daemon */
  }
}

/** Arm Node's diagnostic report so a FATAL error (native segfault, OOM, or an
 *  uncaught JS exception) writes a report.*.json with a full native + JS stack
 *  into the same logs dir. This is the ONLY way to see where a native-addon crash
 *  occurred, because no JS handler ever runs for it. Fail-open on older runtimes
 *  where process.report is unavailable. */
export function armCrashReport(): void {
  try {
    const rep = process.report;
    if (!rep) return;
    rep.directory = logsDir();
    rep.reportOnFatalError = true;
    rep.reportOnUncaughtException = true;
    rep.reportOnSignal = false;
  } catch {
    /* process.report missing / not writable — fail-open */
  }
}
