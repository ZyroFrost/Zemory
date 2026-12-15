// Worker thread: probes the connections of local sources (`listConnections`) OUTSIDE the daemon's event loop.
//
// Measured 2026-09-25: `listConnections` takes 2.5 s cold and ~0.37 s warm — it probes the transcript folders
// of every adapter on disk, SYNCHRONOUSLY. It sits in the source tree, and the source tree comes with both the figures table and
// /sync-pulse ⇒ every refresh blocked every endpoint. The worker returns exactly the row array (plain data).
import { parentPort, workerData } from "node:worker_threads";
import { listConnections } from "../memory/connections.js";

const data = workerData as { dbPath?: string };
try {
  parentPort?.postMessage({ ok: true, rows: listConnections(data.dbPath) });
} catch (e) {
  parentPort?.postMessage({ ok: false, error: e instanceof Error ? e.message : String(e) });
}
