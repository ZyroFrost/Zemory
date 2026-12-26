// Child entry for one Drive sync (plan 14 §3b, run-hidden 2026-07-21). The
// daemon spawns `node dist/jobs/syncrun.js` so the heavy work — scan, encrypt,
// merge, EMBED (ONNX) — happens in THIS process, never on the daemon's event
// loop (the same isolation the scheduler uses for embed passes). The result is
// printed as one JSON line on stdout; the daemon parses it for /sync-status.

import { viOf } from "../util/said-error.js";
import { resolveShareKey, syncDrive } from "../memory/share.js";

import { syncTargets } from "../memory/channel/index.js";

(async () => {
  try {
    // EVERY enabled channel gets written — no more picking one (user settled 2026-09-16).
    // It is safe thanks to `wmKeyFor`: each channel keeps its OWN DELTA WATERMARK. Sharing one watermark as the old
    // version did, whichever channel pushes first swallows the other channel's share, silently and forever.
    const targets = syncTargets();
    if (!targets.length) {
      console.log(JSON.stringify({ ok: false, error: "no sync channel enabled" }));
      process.exitCode = 1;
      return;
    }
    // p2p blocks are merged into the db by the fast lane as they arrive (plan/24 §13): nothing waits in a folder here.
    const phaseMs: Record<string, number> = {};
    let curPhase = "start";
    let curSince = Date.now();
    const onProgress = (phase: string): void => {
      const now = Date.now();
      phaseMs[curPhase] = (phaseMs[curPhase] ?? 0) + (now - curSince);
      curPhase = phase.startsWith("lock-wait:") ? "lock-wait" : phase;
      curSince = now;
      console.error(`[phase] ${phase}`);
      // the time of each step, for the failure detail: the 12/12 run reached "done" and hung 47 min with no way to tell where
      console.error(`[phase-at] ${new Date(now).toISOString()} ${phase}`);
    };
    // Runs SEQUENTIALLY, not in parallel: two exports at once are two readers-writers on the same delta ledger
    // and the same store write lock — exactly what constitution article 11 forbids.
    let r = null;
    const channels = [];
    // The fast lane's embed lane owns embedding (plan/24 §12.7) ⇒ skip this round's embed step; the Drive export still
    // stops at the embed frontier, which the lane keeps moving.
    const embed = process.env.ZEMORY_EMBED_LANE === "1" ? false : undefined;
    for (const tgt of targets) {
      const one = await syncDrive({ driveDir: tgt.dir, channel: tgt.channel, keyFile: resolveShareKey(process.cwd()), onProgress, ...(embed === false ? { embed } : {}) });
      // past "done" syncDrive still stamps the version on the Drive folder: this line tells a hang there from one after it
      console.error(`[phase-at] ${new Date().toISOString()} returned ${tgt.channel}`);
      channels.push({ channel: tgt.channel, dir: tgt.dir, push: one.push, exportedBytes: one.exportedBytes });
      // The MAIN result keeps its old shape for `/sync-status` (the first channel = Drive when present).
      if (!r) r = one;
    }
    phaseMs[curPhase] = (phaseMs[curPhase] ?? 0) + (Date.now() - curSince);
    const phases = Object.entries(phaseMs)
      .filter(([k, ms]) => k !== "done" && ms >= 1000)
      .map(([k, ms]) => `${k} ${Math.round(ms / 1000)}s`)
      .join(" · ");
    // the result is the job's end: exit once it is written, so a handle left open (a timer, a worker, a socket) cannot keep
    // this process alive for the daemon to find stuck
    process.stdout.write(`${JSON.stringify({ ok: true, ...r, channels, phases })}\n`, () => process.exit(0));
  } catch (e) {
    // 🔴 STACK TO STDERR, not just `message` into the JSON (2026-08-26). The real error of the sync run
    // of 26/08 left exactly four words `UNKNOWN: unknown error, write` — not enough to know WHICH write
    // threw, so it could not be patched blind. `message` is what the user reads in the UI; `stack` is what the
    // next session needs, and it must go out on a DIFFERENT channel so the stack is not stuffed into the surface.
    console.error(e instanceof Error ? (e.stack ?? e.message) : String(e));
    console.log(JSON.stringify({ ok: false, error: e instanceof Error ? e.message : String(e), ...(viOf(e) ? { errorVi: viOf(e) } : {}) }));
    process.exitCode = 1;
  }
})();
