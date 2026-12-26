#!/usr/bin/env node
// Refuse to run the gate while the daemon has a background job in flight.
//
// Two separate things go wrong when the gate runs against a busy machine, and BOTH have already
// cost real time in this repo:
//
//   1. FALSE RED. The embed tests load a real ONNX model; when they compete with a background
//      embed/sync pass they fail with messages that say nothing about the real cause
//      (`remaining 1 !== 0`, `SQLITE_ERROR`). Measured 2026-08-13: the full suite reported
//      7 failures while the daemon merged a 1.36 GB sync bundle — re-running the same file on an
//      idle machine gave 13/13 green. Cost: 22 minutes to prove the red was fake. The deeper cost
//      is trust: a red that lies a few times teaches people to ignore red.
//
//   2. KILLING THE JOB. `npm test` runs `npm run build`, which used to be `clean && tsc`: `clean` deleted
//      `dist/` out from under whatever was running from it, and this repo killed a long-running job exactly
//      that way. Since 07/12 build-dist.mjs replaces the files of dist/ in place (never empty), but a job that
//      loads a module later still meets the new build beside the old one it started on.
//
// The note "turn the daemon off before running the gate" has been written down twice and skipped
// twice — including once by the agent that wrote it. So it is a check now, not a note.
//
// THIRD THING, added 2026-08-31: THE GATE MANUFACTURES A RED LIGHT ON THE DASHBOARD.
// The documented procedure is "kill the daemon, run the gate, start it again". If an auto-sync run
// happens to be in flight at that moment, killing the daemon cuts it, and the next daemon start
// reports an auto-sync round that left no outcome on the Drive Sync card. That red is CORRECT (the
// run really was cut) and HARMLESS (the next run pushes the remainder, no message is lost) — but
// its cause is a maintenance action, not an incident. Happened for real 2026-08-31: the run started
// 07:37:04Z, the daemon was killed ~07:44Z to run the gate, and the user saw "986 new messages not
// pushed · push incomplete" and had to ask whether something was broken. A red that gets explained
// only after it scares someone costs the same trust reason (1) above exists to protect. So:
//   · daemon ALIVE → name the in-flight run and say that killing it now produces that red;
//   · daemon DEAD but the ledger still holds a run → say the red is already coming, and why.
// The persistent ledger (`autosyncRunAt` in `config.json`) is the only thing that survives the
// process boundary — which is exactly why it exists (see `scheduler.interruptedRunNote`).
//
// FOURTH THING, added 2026-11-11: TOO LITTLE FREE MEMORY. The gate peaks at ~3.2 GB for its whole tree (gate-cage); on a
// machine with twelve agent sessions, VS Code and a browser open, 0.4-1 GB was left and the gate paged: six timing tests went
// red (one case ran 654 s), each green when run alone. A red the machine made, not the code - so the gate waits for room
// instead of printing it. Floor: ZEMORY_GATE_MIN_FREE_MB (default 2048).
//
// Escape hatch: ZEMORY_GATE_FORCE=1 (say so out loud when you use it).

import { existsSync, readFileSync } from "node:fs";
import { freemem, homedir } from "node:os";
import { dirname, join } from "node:path";
import { pathToFileURL } from "node:url";

const PORT = Number(process.env.ZEMORY_UI_PORT || 4444);
// How long one question to the daemon may take. A test widens it: under a loaded gate (measured 2026-11-03: two workers and
// an embed in the container) a stub answering at once still missed 1.5 s, and "no daemon" was read instead of "idle Docker".
const ASK_MS = Number(process.env.ZEMORY_PREFLIGHT_ASK_MS) || 1500;

async function ask(path) {
  // AbortController + an UNREF'd timer, not AbortSignal.timeout(): the latter leaves a live
  // handle behind, and calling process.exit() while it is pending aborts the process on Windows
  // ("Assertion failed: !(handle->flags & UV_HANDLE_CLOSING)", exit 127) — which would have made
  // the very check that guards the gate the thing that breaks it.
  const ac = new AbortController();
  const timer = setTimeout(() => ac.abort(), ASK_MS);
  timer.unref?.();
  try {
    const res = await fetch(`http://127.0.0.1:${PORT}${path}`, { signal: ac.signal });
    return res.ok ? await res.json() : null;
  } catch {
    return null; // no daemon (or it cannot answer) → nothing to wait for
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Where `config.json` lives. Mirrors `memory/db.resolveMemoryDir` by hand on purpose instead of
 * importing it: this script runs BEFORE `npm run build`, so `dist/` may be stale or absent, and a
 * preflight that needs a build to run is useless as a preflight. Fail-open everywhere — a missing
 * or unreadable config must never become the reason the gate refuses to start.
 */
function configPath() {
  const envDb = process.env.GLOBAL_MEMORY_DB?.trim();
  if (envDb) return join(dirname(envDb), "config.json");
  const home = join(homedir(), ".zemory");
  try {
    const parsed = JSON.parse(readFileSync(join(home, "location.json"), "utf8"));
    if (typeof parsed?.dataDir === "string" && parsed.dataDir.trim()) {
      return join(parsed.dataDir.trim(), "config.json");
    }
  } catch {
    /* no pointer (or unreadable) → home default */
  }
  return join(home, "config.json");
}

/** Epoch ms of an auto-sync run the scheduler opened and never closed, else null. Fail-open. */
export function readAutosyncRunAt() {
  try {
    const p = configPath();
    if (!existsSync(p)) return null;
    const v = JSON.parse(readFileSync(p, "utf8"))?.autosyncRunAt;
    return typeof v === "number" && Number.isFinite(v) ? v : null;
  } catch {
    return null;
  }
}

/**
 * What to say about an auto-sync run the ledger still holds open — PURE, so the gate can test it.
 * Returns null when there is nothing to say, so a caller never prints an empty warning.
 *
 * `daemonAlive` splits two states that read IDENTICALLY in the ledger but need opposite advice:
 * alive means the run is probably still going and the reader is about to cut it (prevention);
 * dead means it was already cut and the reader is about to meet a red they did not mean to cause
 * (explanation). Clock skew is clamped the way `interruptedRunNote` clamps it — a machine whose
 * clock stepped backwards must not print "-40′ ago".
 */
export function syncCutNote(runAt, now, daemonAlive) {
  if (runAt === null || runAt === undefined) return null;
  const mins = Math.max(0, Math.round((now - runAt) / 60_000));
  const when = `started ${new Date(runAt).toISOString()}, ${mins}′ ago`;
  if (daemonAlive) {
    return [
      `  ⚠ AN AUTO-SYNC RUN is still open (${when}).`,
      '    Stopping the daemon NOW cuts it off ⇒ the Drive Sync card turns red with "push incomplete".',
      "    Harmless - no message is lost, the next run pushes the rest - but wait for it to finish to see no red.",
    ].join("\n");
  }
  return [
    `  ⚠ The durable ledger holds AN AUTO-SYNC RUN without an outcome (${when}) - it was cut off when the daemon stopped.`,
    '    The Drive Sync card WILL turn red with "push incomplete": that comes from stopping the daemon to run the gate,',
    "    it is NOT a new fault. The next run pushes the rest - no need to press Sync Now.",
  ].join("\n");
}

/** Free memory below which the gate would page and time out. */
export const MIN_FREE_MB_DEFAULT = 2048;

/**
 * What to say when the machine has too little free memory for the gate - PURE, so the gate can test it. Null when there
 * is room (or the floor is 0). `availMb` is what the OS can hand out now (os.freemem: available, standby included).
 */
export function memoryNote(availMb, minMb) {
  if (!(minMb > 0) || !Number.isFinite(availMb) || availMb >= minMb) return null;
  return [
    `[preflight] ⛔ only ${Math.round(availMb)} MB of memory free; the gate needs ${minMb} MB (it peaks at ~3.2 GB).`,
    "  Below that the machine pages and timing tests go red with no fault in the code (measured 2026-11-11: 6 red at",
    "  ~1 GB free, every one green alone).",
    // never VS Code: the user works in it, and freeing memory on this machine means making room FOR it
    "  Next: close what you are not using (idle agent sessions, browser tabs) and run it again;",
    "  or run one file: node --test backend/test/<file>; or ZEMORY_GATE_FORCE=1 (and say so).",
  ].join("\n");
}

/** Free memory in MB now; ZEMORY_GATE_AVAIL_MB stands in for it in a test. */
function availableMb() {
  const fake = Number(process.env.ZEMORY_GATE_AVAIL_MB);
  return Number.isFinite(fake) && process.env.ZEMORY_GATE_AVAIL_MB !== undefined ? fake : freemem() / 1_048_576;
}

// Wrapped in a function (it used to be top-level await) so a test can import `syncCutNote` without
// the import itself probing the daemon and setting `process.exitCode = 1` — which would turn every
// test file that imports this into a spurious red on any machine where the daemon happens to be up.
async function main() {
const [auto, sync, ping] = await Promise.all([ask("/automation"), ask("/sync-status"), ask("/ping")]);
// The Docker install (plan/30): its daemon runs its own dist/ inside the image and its own store, so the gate can neither
// delete the files under its feet nor share its database. A job in flight still competes for CPU and is waited for.
const docker = ping?.app === "zemory" && ping?.runtime === "docker";
const busy = [];
if (auto?.embedRunning) busy.push("embed");
if (sync?.running) busy.push("sync");
// A LIVE daemon (even idle) also blocks — not only while it runs a job. Measured 2026-08-27: the gate runs 4 workers,
// the embedding test group loads an ONNX model of ~1 GB per worker, plus the daemon + embed child hold ~4 GB (after stopping them
// free RAM jumped 352 → 4.414 MB) ⇒ a 16 GB machine overflows, the agent session dies mid-gate — the second time. And
// the daemon's scheduler can launch a job IN THE MIDDLE of a gate run, so "idle at check time" does not guarantee
// "idle for the whole gate". Stop the daemon first, run the gate, start it again — or ZEMORY_GATE_FORCE=1 if you accept the risk.
if (auto && !busy.length && docker) console.log("[preflight] the Docker zemory is up and idle: its dist/ and store are its own, the gate runs beside it.");
if (auto && !busy.length && !docker) busy.push("a live daemon (idle, but it holds RAM and may start a job in the middle of the gate)");

// Reads the DURABLE LOG, does not ask the daemon: this line must be able to speak EXACTLY WHEN the daemon is off (see the THIRD THING block).
const cutNote = syncCutNote(readAutosyncRunAt(), Date.now(), Boolean(auto));

// exitCode (not process.exit): calling exit while undici is still closing sockets makes Node
// on Windows die on a libuv assertion and return 127 — i.e. the very check that guards the gate becomes
// the thing that turns the gate red. Set the exit code and let the process end on its own.
const floor = process.env.ZEMORY_GATE_MIN_FREE_MB === undefined ? MIN_FREE_MB_DEFAULT : Number(process.env.ZEMORY_GATE_MIN_FREE_MB);
const memNote = busy.length ? null : memoryNote(availableMb(), floor);
if (memNote && process.env.ZEMORY_GATE_FORCE === "1") {
  console.log(memNote.replace("⛔", "⚠").split("\n")[0] + " - run anyway because ZEMORY_GATE_FORCE=1; a timing red may be the machine's.");
} else if (memNote) {
  console.error(memNote);
  process.exitCode = 1;
  return;
}
if (!busy.length) {
  console.log("[preflight] the machine is free - running the gate.");
  if (cutNote) console.log(cutNote);
  process.exitCode = 0;
} else if (process.env.ZEMORY_GATE_FORCE === "1") {
  console.log(`[preflight] ⚠ the daemon is running: ${busy.join(" + ")} - PASSED OVER because ZEMORY_GATE_FORCE=1.`);
  console.log("[preflight] ⚠ The result may be a FALSE RED, and the build replaces the code in dist/ under a running job.");
  if (cutNote) console.log(cutNote);
  process.exitCode = 0;
} else {
  console.error(`[preflight] ⛔ gate NOT run: the daemon is running the job ${busy.join(" + ")}.`);
  console.error("");
  console.error("  Why it is blocked (both really happened):");
  console.error("   · the embed tests load an ONNX model ⇒ they fight for CPU/I-O ⇒ a FALSE RED with a meaningless message");
  console.error("     (measured: 7 red while the daemon merged 1.36 GB · 13/13 green when run again on a free machine);");
  console.error("   · `npm test` calls `build` ⇒ it replaces the code in `dist/` UNDER the running job (the job loads old and new files mixed).");
  if (cutNote) {
    console.error("");
    console.error(cutNote);
  }
  console.error("");
  console.error("  How to go on:");
  console.error("   · wait for the job - see `curl 127.0.0.1:4444/sync-status` and `/automation`;");
  if (docker) console.error("   · the Docker zemory: `docker compose stop` in the zemory folder, then `docker compose start` after the gate;");
  console.error("   · or run the part that does NOT touch dist: `npx tsc && npx eslint …`, then `node --test <file>`;");
  console.error("   · to run over it all the same: ZEMORY_GATE_FORCE=1 (and say plainly that it was forced).");
  process.exitCode = 1;
}
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  await main();
}
