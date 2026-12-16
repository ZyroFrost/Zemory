// The four FULL-TABLE scans of the stats board, run in a CHILD PROCESS.
//
// Why (measured 2026-08-23 on a 284k-message store): `/memory-status` COLD run **16.7 seconds**, warm run
// **0.06 seconds**. better-sqlite3 runs SYNCHRONOUSLY, so those 16.7 seconds are the daemon's event loop locked
// solid — EVERY other endpoint froze at the same time, and the chip on the rail hung on "…" looking exactly as if turned off. This
// is exactly the symptom the user reported twice ("heal turns off when reopened", "that part isn't finished").
//
// Same mould as `deepSearchChild` (2026-08-02) and the same rule that has existed since 2026-07-21: *heavy work must not
// go on the daemon's event loop*. This spot is the leftover of that rule.
//
// The child ONLY READS ⇒ does NOT ask for the write-gate: making the stats board queue behind a long embed chain turns a
// read into hours of waiting.

import { spawn } from "node:child_process";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

/** dist/jobs/statsjob.js → dist/cli.js. */
function cliEntry(): string {
  return join(dirname(fileURLToPath(import.meta.url)), "..", "cli.js");
}

/** Beyond this it is BROKEN, not slow — the largest store measured takes ~17 s. */
const TIMEOUT_MS = 180_000;

export interface HeavyStats {
  tokensEst: number;
  count: number;
  remaining: number;
  covered: number;
  embeddable: number;
  /** Messages DELIBERATELY outside the embedding scope — no vector yet and never will have one, as long as the scope
   *  does not change. Must go TOGETHER with `remaining`: on its own `remaining 0 · coverage 100%` is a lying number
   *  (measured 2026-09-03: 23,221 messages without vectors while the surface showed a full 100%). */
  outOfScope: number;
}

/** Compute the four heavy numbers in a child process. Fail-open: error/timeout ⇒ `null`, the caller keeps the old numbers. */
export function heavyStatsChild(): Promise<HeavyStats | null> {
  return new Promise((resolve) => {
    let child;
    try {
      child = spawn(process.execPath, [cliEntry(), "memory", "stats"], {
        stdio: ["ignore", "pipe", "pipe"],
        windowsHide: true,
        env: { ...process.env, ZEMORY_DAEMON_CHILD: "1" },
      });
    } catch {
      return resolve(null);
    }
    let out = "";
    const timer = setTimeout(() => {
      try {
        child.kill();
      } catch {
        /* already dead, never mind */
      }
      resolve(null);
    }, TIMEOUT_MS);
    timer.unref?.();
    child.stdout.on("data", (d: Buffer) => {
      out += d.toString();
    });
    child.on("error", () => {
      clearTimeout(timer);
      resolve(null);
    });
    child.on("close", () => {
      clearTimeout(timer);
      try {
        // The child may print extra stray lines (Node warnings…) ⇒ take the LAST JSON line, do not parse the whole
        // stdout. No valid line ⇒ null, keeping old numbers beats drawing made-up ones.
        const line = out
          .split(/\r?\n/)
          .map((l) => l.trim())
          .filter((l) => l.startsWith("{") && l.endsWith("}"))
          .pop();
        if (!line) return resolve(null);
        const v = JSON.parse(line) as Partial<HeavyStats>;
        if (typeof v.count !== "number" || typeof v.tokensEst !== "number") return resolve(null);
        resolve({
          tokensEst: v.tokensEst,
          count: v.count,
          remaining: v.remaining ?? 0,
          covered: v.covered ?? 0,
          embeddable: v.embeddable ?? 0,
          outOfScope: v.outOfScope ?? 0,
        });
      } catch {
        resolve(null);
      }
    });
  });
}
