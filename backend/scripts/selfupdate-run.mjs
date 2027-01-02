// The worker that rebuilds the install — RUNS OUTSIDE the daemon, and that is the whole reason it exists.
//
// Why not build right inside the daemon (the old way, broken since 2.15.0): the daemon runs under
// `dist/zemory.exe`, and Windows LOCKS a loaded image ⇒ `npm run build` calls `clean` which calls
// `rmSync(dist)` and dies at once with **EPERM**. Measured 2026-09-18: deleting the very 89 MB exe that is running
// returns `EPERM, Permission denied … dist\zemory.exe`. No flag gets around it: a process
// cannot rebuild the very folder it is running from.
//
// So the required order is: **the daemon exits FIRST → then build → then launch the new daemon**. This file
// lives in `backend/scripts/` (SOURCE code, carried by git) and not in `dist/` — if it lived in `dist/`
// the `clean` step would delete it midway.
//
// One updater for both doors: the app's Update button spawns it detached (the arguments below are the ones every build of
// the daemon passes, old ones included - a machine stuck on an old build reaches this file through the tree its last pull
// brought), and `zemory selfupdate` runs it in the terminal with `--link 1`. The steps themselves live in update-steps.mjs.
// Every outcome is written to data/state/selfupdate-last.json, so the app says why after it comes back on the old build.
import { execFileSync, spawn } from "node:child_process";
import { appendFileSync, copyFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { homedir } from "node:os";
import { nodeProblem, pullLatest, restoreEolOnly, stopOthersUnderDist, writeLast } from "./update-steps.mjs";

const argv = process.argv.slice(2);
const opt = (name, dflt = null) => {
  const i = argv.indexOf(name);
  return i >= 0 && i + 1 < argv.length ? argv[i + 1] : dflt;
};
const ROOT = opt("--root");
const PID = Number(opt("--pid", "0")) || 0;
const KILL = opt("--kill", "0") === "1";
// Also turned on below when the updater itself stops a daemon from dist/: a caller that could not reach the daemon's /ping in
// time passes --relaunch 0 (measured 04/12: a daemon busy starting up answered late, was stopped as "another dist/ process",
// and stayed down).
let RELAUNCH = opt("--relaunch", "0") === "1";
const LINK = opt("--link", "0") === "1";
const NPM_CMD = opt("--npm-cmd");
const NPM_PREFIX = JSON.parse(opt("--npm-prefix", "[]"));
const NPM_SHELL = opt("--npm-shell", "0") === "1";
// The daemon copied the local version of every file the update also changes into this folder (update/local-changes.ts)
// and cleared them from the tree; manifest.json says which ones win over the new version.
const KEEP_DIR = opt("--keep-dir");
// A daemon this updater stops is stopped on purpose: its heartbeat gets the ` exit` mark a daemon writes when it leaves by
// itself, so neither the hooks' reviveDaemon nor the window starts the old build mid-update (07/12; a hard kill leaves none).
const BEAT = opt("--beat");
const markExit = () => {
  try {
    const pid = BEAT && Number(/pid=(\d+)/.exec(readFileSync(BEAT, "utf8"))?.[1] ?? 0);
    if (pid) writeFileSync(BEAT, `${new Date().toISOString()} pid=${pid} exit\n`);
  } catch { /* no heartbeat yet: nothing to mark */ }
};
if (!ROOT || !NPM_CMD) { console.error("selfupdate-run: --root or --npm-cmd is missing"); process.exit(2); }

const LOG_DIR = join(ROOT, "data", "logs");
const LOG = join(LOG_DIR, "selfupdate.log");
function say(line) {
  const stamp = `${new Date().toISOString()} ${line}`;
  console.log(stamp);
  // The log is the ONLY thing left when this fails: the daemon has exited, the app window has lost its
  // connection, so there is no surface left to report the error. A failure at any layer must leave a trace.
  try { mkdirSync(LOG_DIR, { recursive: true }); appendFileSync(LOG, stamp + "\n"); } catch { /* without a log it still has to go on */ }
}

const alive = (pid) => { try { process.kill(pid, 0); return true; } catch { return false; } };

async function waitForExit(pid, ms) {
  const deadline = Date.now() + ms;
  while (Date.now() < deadline) {
    if (!alive(pid)) return true;
    await new Promise((r) => setTimeout(r, 300));
  }
  return !alive(pid);
}

/** One npm step; returns null when it passed, else the last lines of its output. */
function step(label, cmd, args, shell = false) {
  say(`· ${label} …`);
  try {
    const out = execFileSync(cmd, args, { cwd: ROOT, encoding: "utf8", stdio: "pipe", shell, timeout: 15 * 60_000, windowsHide: true });
    const tail = String(out).trim().split(/\r?\n/).slice(-3).join(" | ");
    say(`  ✓ ${label}${tail ? " — " + tail.slice(0, 200) : ""}`);
    return null;
  } catch (e) {
    const both = (String(e.stdout ?? "") + String(e.stderr ?? "")).trim() || e.message || "failed";
    const tail = both.split(/\r?\n/).slice(-6).join(" | ").slice(0, 500);
    say(`  ✗ ${label} FAILED: ${tail}`);
    return tail;
  }
}

const npm = (args) => step(`npm ${args.join(" ")}`, NPM_CMD, [...NPM_PREFIX, ...args], NPM_SHELL);
const version = () => { try { return JSON.parse(readFileSync(join(ROOT, "package.json"), "utf8")).version ?? ""; } catch { return ""; } };

(async () => {
  const before = version();
  say(`=== selfupdate start · root=${ROOT} · ${before} · waiting on pid=${PID || "(none)"} · kill=${KILL} · relaunch=${RELAUNCH}`);

  if (PID) {
    if (KILL && alive(PID)) { say(`· asking daemon pid ${PID} to exit`); markExit(); try { process.kill(PID); } catch { /* it left already */ } }
    say(`· waiting for daemon pid ${PID} to exit (the lock on dist/ is released only when the process dies)`);
    const gone = await waitForExit(PID, 60_000);
    if (!gone) {
      say(`  ✗ pid ${PID} still alive after 60 s — stopping, not building, to avoid a half-done EPERM`);
      writeLast(ROOT, { ok: false, from: before, step: "stop the daemon", error: `the daemon (pid ${PID}) did not exit within 60 s` });
      process.exit(3);
    }
    // Windows releases the handle a short beat later than the process disappears.
    await new Promise((r) => setTimeout(r, 1200));
    say("  ✓ daemon exited");
  }

  // A failure midway MUST give the daemon back. Measured 2026-09-18 in a real trial: the pull step went red,
  // the worker exited, and the user lost the app entirely — the daemon had been shut down beforehand and nobody started it again.
  // Leaving someone sitting with a blank screen is a worse failure than the update not going through.
  const bail = (code, stepName, error) => {
    writeLast(ROOT, { ok: false, from: before, step: stepName, error, log: LOG });
    say(`  → update did not complete. Relaunching the daemon on the current build.`); relaunch(); process.exit(code);
  };

  // To the newest commit, whatever the branch looks like (update-steps.mjs#pullLatest): nothing is lost on the way.
  const aside = KEEP_DIR || join(ROOT, "data", "selfupdate-keep", new Date().toISOString().replace(/[:.]/g, "-"));
  say("· pull to the newest commit …");
  const pulled = pullLatest(ROOT, aside, say);
  // A failed pull puts every clash back as it was; a good one puts back only the files answered `keep`.
  if (KEEP_DIR) restoreKept(!pulled.ok);
  if (!pulled.ok) { say(`  ✗ pull FAILED: ${pulled.error}`); bail(4, "pull", pulled.error); }
  say(`  ✓ ${pulled.note}`);
  const eol = restoreEolOnly(ROOT, keptPaths());
  if (eol.length) say(`  · ${eol.length} file(s) differed from git only by line ends, taken from git again: ${eol.slice(0, 5).join(" · ")}`);

  const nodeCmd = /node(\.exe)?$/i.test(NPM_CMD) ? NPM_CMD : "node";
  const badNode = nodeProblem(ROOT, nodeCmd);
  if (badNode) { say(`  ✗ ${badNode}`); bail(7, "check Node", badNode); }

  // The daemon is not the only holder of dist/: the tray and any other dist/zemory.exe are stopped before npm runs.
  const stopped = await stopOthersUnderDist(ROOT, [process.pid, process.ppid], say);
  if (stopped.some((l) => /\szemory\.exe$/i.test(l))) { RELAUNCH = true; markExit(); } // a daemon this updater stopped always comes back

  let failed = npm(["install"]);
  if (failed) bail(5, "npm install", failed);
  failed = npm(["run", "build"]);
  if (failed) bail(6, "npm run build", failed);
  if (LINK) npm(["link"]); // the global `zemory` command; a failed link leaves the build good, so it is only logged
  // hooks a new version adds (4.24.24: the hidden mail waiter, Rule_Gate_102 v7) reach a machine that already has zemory's
  // hooks; a machine whose hooks were turned off stays off. A failure is only logged, like the link.
  try { if (/zemory hook stop/.test(readFileSync(join(homedir(), ".claude", "settings.json"), "utf8"))) step("hook install", process.execPath, [join(ROOT, "dist", "cli.js"), "hook", "install", "--host", "claude"]); } catch { /* no Claude Code here */ }

  relaunch();
  writeLast(ROOT, { ok: true, from: before, to: version(), note: pulled.note });
  say(`=== selfupdate done: ${before} → ${version()}`);
  cleanupSelf();
  process.exit(0);
})().catch((e) => {
  say(`=== selfupdate crashed: ${e && e.stack ? e.stack : e}`);
  writeLast(ROOT, { ok: false, step: "updater", error: String(e && e.message ? e.message : e), log: LOG });
  relaunch(); cleanupSelf(); process.exit(1);
});

/** The files whose local version the person kept (manifest.json); none without a keep folder. */
function keptPaths() {
  try { return KEEP_DIR ? JSON.parse(readFileSync(join(KEEP_DIR, "manifest.json"), "utf8")).keep : []; } catch { return []; }
}

function restoreKept(all) {
  try {
    const m = JSON.parse(readFileSync(join(KEEP_DIR, "manifest.json"), "utf8"));
    const files = all ? [...m.keep, ...m.take] : m.keep;
    let n = 0;
    for (const p of files) {
      const src = join(KEEP_DIR, p);
      if (!existsSync(src)) continue;
      mkdirSync(dirname(join(ROOT, p)), { recursive: true });
      copyFileSync(src, join(ROOT, p));
      n++;
    }
    say(`  ✓ ${all ? "put back" : "kept the local version of"} ${n} file(s) — copies stay in ${KEEP_DIR}`);
  } catch (e) {
    say(`  ✗ could not restore local versions from ${KEEP_DIR}: ${e && e.message} — they are still there, copy them back by hand`);
  }
}

/**
 * Launches the daemon again. Called on BOTH the success path and the failure path — the daemon was shut down at the start of the run,
 * so not launching it again means the user loses the app, whether the update worked or not.
 *
 * Launches with the binary in `dist/`, NOT with `process.execPath`: this process is running from
 * a TEMP COPY outside dist (it has to be, otherwise it locks the very folder it is about to delete). Launching from
 * the temp copy would make the new daemon live in the temp folder — the wrong place, and the next update could not delete
 * that temp copy either. This is exactly the line that `zemory.vbs` runs.
 */
function relaunch() {
  if (!RELAUNCH) return;
  const cli = join(ROOT, "dist", "cli.js");
  if (!existsSync(cli)) { say(`  ✗ ${cli} not found — cannot relaunch`); return; }
  const exe = join(ROOT, "dist", "zemory.exe");
  const launcher = existsSync(exe) ? exe : process.execPath;
  say(`· launching the daemon with ${launcher}`);
  try { spawn(launcher, [cli, "ui"], { detached: true, stdio: "ignore", cwd: ROOT, windowsHide: true }).unref(); }
  catch (e) { say(`  ✗ relaunch FAILED: ${e && e.message}`); }
}

/**
 * Cleans up the temp copy that launched this process. It cannot delete itself while running (Windows
 * locks a loaded image — the very rule that gave rise to this whole file), so it asks a detached process to delete it
 * after a beat. A failure is fine too: this is the operating system's temp folder.
 */
function cleanupSelf() {
  const self = process.execPath;
  if (!/zemory-updater-\d+\.exe$/i.test(self)) return;   // run with plain node ⇒ nothing to clean up
  try {
    spawn(process.platform === "win32" ? "cmd.exe" : "sh",
      process.platform === "win32" ? ["/c", "ping", "127.0.0.1", "-n", "4", ">nul", "&", "del", "/f", "/q", self] : ["-c", `sleep 3; rm -f '${self}'`],
      { detached: true, stdio: "ignore", windowsHide: true }).unref();
  } catch { /* a temporary file left behind is better than a broken update */ }
}
