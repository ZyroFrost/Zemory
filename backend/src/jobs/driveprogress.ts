// Drive push progress (pushed / total / newest message) — computed in a WORKER THREAD, not on the event loop.
//
// Why (measured 2026-09-25): three full scans of the `messages` table (COUNT · COUNT by mark · MAX timestamp)
// take ~0.4 s when run alone but 0.9–6.3 s INSIDE the daemon when the disk/store is busy, and better-sqlite3 runs
// SYNCHRONOUSLY ⇒ for that whole time every endpoint stalls, /ping times out. Measured with interleaved pings: one
// recompute of the counts blocked /ping for 6.3 s. Same rule as `statsjob.ts`: heavy work stays off the event loop.
//
// A worker thread and not a child process: these numbers must be FRESH (the Drive card reads them right after each scan,
// via /sync-pulse), so it cannot afford ~0.3 s to start a node process each time. The worker opens its own READ-ONLY
// connection — in WAL mode, readers never wait for the writer.

import { Worker } from "node:worker_threads";
import { createRequire } from "node:module";
import { Q } from "../memory/store/queries.js";

export interface DriveProgress {
  syncPercent: number;
  syncedMessages: number;
  totalMessages: number;
  pendingMessages: number;
  lastPushAt: string | null;
  newestAt: string | null;
}

const WORKER_SRC = `
const { parentPort, workerData } = require("node:worker_threads");
const Database = require(workerData.sqlite);
let db;
try {
  db = new Database(workerData.dbPath, { readonly: true, fileMustExist: true });
  db.pragma("busy_timeout = 5000");
  const row = db.prepare("SELECT last_message_id AS id, updated_at AS at FROM sync_state WHERE bundle = ?").get(workerData.bundle);
  const wm = (row && row.id) || 0;
  const total = db.prepare(workerData.countSql).get().c;
  const synced = db.prepare("SELECT COUNT(*) c FROM messages WHERE id <= ?").get(wm).c;
  const newest = db.prepare("SELECT MAX(timestamp) t FROM messages").get();
  parentPort.postMessage({ ok: true, total, synced, lastPushAt: (row && row.at) || null, newestAt: (newest && newest.t) || null });
} catch (e) {
  parentPort.postMessage({ ok: false, error: String((e && e.message) || e) });
} finally {
  try { if (db) db.close(); } catch (_) {}
}
`;

/** Beyond this it is BROKEN, not slow — the caller falls back to the fallback path. */
const TIMEOUT_MS = 60_000;

const sqlitePath = (): string => createRequire(import.meta.url).resolve("better-sqlite3");

/**
 * Counts in the worker. Returns RAW numbers (total · pushed · mark) — the percentage is computed by the caller with the SAME function as
 * the synchronous version, so the two paths never give two different numbers for the same store.
 * Error / timeout ⇒ `null` (fail-open, constitution article 9): the caller uses the fallback path.
 */
export function driveCountsInWorker(
  dbPath: string,
  bundle: string,
  /** Why it failed — so the caller WRITES IT OUT when it must fall back to the synchronous path (a fallback with no reason is one nobody can trace). */
  onFail?: (why: string) => void,
): Promise<{ total: number; synced: number; lastPushAt: string | null; newestAt: string | null } | null> {
  return new Promise((resolve) => {
    let w: Worker;
    try {
      // The worker source is TEXT (eval) — it cannot import the store, so the named query travels in workerData.
      // A `Q.x` written INSIDE WORKER_SRC is an unbound name at run time (2026-10-14: "Q is not defined" broke the Drive card).
      w = new Worker(WORKER_SRC, { eval: true, workerData: { dbPath, bundle, sqlite: sqlitePath(), countSql: Q.countMessages } });
    } catch (e) {
      onFail?.(`could not start the worker: ${e instanceof Error ? e.message : String(e)}`);
      return resolve(null);
    }
    let done = false;
    const finish = (v: { total: number; synced: number; lastPushAt: string | null; newestAt: string | null } | null): void => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      void w.terminate().catch(() => {});
      resolve(v);
    };
    const fail = (why: string): void => {
      if (!done) onFail?.(why);
      finish(null);
    };
    const timer = setTimeout(() => fail(`over ${TIMEOUT_MS / 1000} s`), TIMEOUT_MS);
    timer.unref?.();
    w.once("message", (m: { ok: boolean; total?: number; synced?: number; lastPushAt?: string | null; newestAt?: string | null; error?: string }) => {
      if (m.ok) finish({ total: m.total ?? 0, synced: m.synced ?? 0, lastPushAt: m.lastPushAt ?? null, newestAt: m.newestAt ?? null });
      else fail(`the worker reported an error: ${m.error ?? "?"}`);
    });
    w.once("error", (e) => fail(`worker error: ${e instanceof Error ? e.message : String(e)}`));
    w.once("exit", (code) => fail(`the worker exited (code ${code}) before it returned the counts`));
  });
}
