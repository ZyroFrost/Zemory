// Counts the messages still waiting to embed (`vectorRemaining`) in a WORKER THREAD — not on the daemon's event loop.
//
// Measured 2026-09-25: an interleaved ping caught the daemon standing still 3.85 s EXACTLY when the maintenance chain reported "scan: finished";
// the next "embed backlog" line printed 4 s later. The count is a whole-table anti-join (`id NOT IN vec_chunks`)
// — the old note said "a few hundred ms on a 595 MB store", the store is now 3.6 GB. With a cold disk it takes much longer.
import { Worker } from "node:worker_threads";

const WORKER_SRC = `
const { parentPort, workerData } = require("node:worker_threads");
import(workerData.mod)
  .then((m) => parentPort.postMessage({ ok: true, n: m.vectorRemaining(workerData.dbPath) }))
  .catch((e) => parentPort.postMessage({ ok: false, error: String((e && e.message) || e) }));
`;

/** Past this limit it is BROKEN ⇒ `null`, the caller drops the count and tries again next beat (fail-open, constitution article 9). */
const TIMEOUT_MS = 10 * 60_000;

export function vectorRemainingInWorker(dbPath: string): Promise<number | null> {
  return new Promise((resolve) => {
    let w: Worker;
    try {
      const mod = new URL("../memory/vectors.js", import.meta.url).href;
      w = new Worker(WORKER_SRC, { eval: true, workerData: { mod, dbPath } });
    } catch {
      return resolve(null);
    }
    let done = false;
    const finish = (v: number | null): void => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      void w.terminate().catch(() => {});
      resolve(v);
    };
    const timer = setTimeout(() => finish(null), TIMEOUT_MS);
    timer.unref?.();
    w.once("message", (m: { ok: boolean; n?: number }) => finish(m.ok && typeof m.n === "number" ? m.n : null));
    w.once("error", () => finish(null));
    w.once("exit", () => finish(null));
  });
}
