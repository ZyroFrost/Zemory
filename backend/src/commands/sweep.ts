// `zemory sweep` — clean up leftover PROCESSES zemory left behind (user settled 2026-09-12:
// *"add a function to clean up leftover processes"*).
//
// Why a CLI version when the background loop already runs every 6 hours and the UI already has a button: both of those need the daemon
// alive. Exactly when cleaning is most needed — the daemon just died or was hard-killed, leaving a whole browser tree —
// there is no daemon at all. This command runs on its own, it does not need port 4444.
//
// By default it ACTS FOR REAL: a user typing a cleanup command has stated their intent (unlike `paths fix` — that one WRITES INTO
// source files so it must dry-run by default). `--dry-run` to preview before closing.

import { join } from "node:path";
import { currentMemoryDir } from "../memory/db.js";
import { UI_SWEEP_MIN_AGE_MS, sweepOrphanBrowsers, sweepOrphanTempProfiles } from "../platform/browsersweep.js";
import { cliHoldsWrite } from "../jobs/writegate.js";

export function cmdSweep(args: string[]): void {
  const dry = args.includes("--dry-run");
  const all = args.includes("--all"); // drop the 30-minute age threshold — use right after killing the daemon by hand
  const json = args.includes("--json");

  // `busy`: this command runs OUTSIDE the daemon so it cannot read variables in its memory; the only cross-process
  // thing is the FILE lock (`plan/14 §8` trap ①). Someone holding the write lock ⇒ yield, do not cut into
  // a web scan run (it opens browsers too, and we cannot tell them apart from outside).
  const busy = cliHoldsWrite();
  // THRESHOLD = the CLICKER's threshold, not the background loop's. Measured 2026-09-12 while testing: the CLI used a default
  // of 30 minutes while the row in the app used 5 minutes ⇒ the app reported "2 leftover processes" while `zemory
  // sweep` said "nothing". Two surfaces of THE SAME function saying two numbers is a bug in itself, regardless of
  // each side being "right by its own parameters" — same family as the `/connections` vs `scope.ts` lesson.
  const r = sweepOrphanBrowsers({
    profileRoot: join(currentMemoryDir(), "browser"),
    busy,
    dryRun: dry,
    minAgeMs: all ? 0 : UI_SWEEP_MIN_AGE_MS,
  });
  const dirs = dry || r.skipped ? [] : sweepOrphanTempProfiles();

  if (json) {
    console.log(JSON.stringify({ dryRun: dry, killed: r.killed, candidates: r.candidates, dirs, skipped: r.skipped ?? null }, null, 1));
    return;
  }
  console.log("zemory sweep — clean leftover processes");
  if (r.skipped) {
    console.log(`  · skipped: ${r.skipped}`);
    return;
  }
  if (dry) {
    console.log(
      r.candidates.length
        ? `  · would close ${r.candidates.length} process(es): ${r.candidates.join(", ")}`
        : "  · no leftover processes",
    );
    console.log("  (dry-run — nothing closed; drop the flag to do it)");
    return;
  }
  console.log(
    r.killed.length
      ? `  ✓ closed ${r.killed.length} process(es)`
      : "  · no leftover processes",
  );
  if (dirs.length || r.dirs.length) {
    console.log(`  ✓ removed ${dirs.length + r.dirs.length} temp profile dir(s)`);
  }
  // A folder just left behind often cannot be deleted right away (the browser tree still holds the lock) — say so so
  // the user does not think the command did too little.
  if (r.killed.length && !dirs.length && !r.dirs.length) {
    console.log("  · temp dirs will be cleaned next run (file locks not released yet)");
  }
}
