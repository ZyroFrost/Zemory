// CLEANS UP ORPHANED BROWSER PROCESSES — the missing piece of the self-cleaning loop.
//
// The existing cleanup loop (`jobs/scheduler.scratchTick`, every 6 hours) sweeps **FOLDERS**: `sweepScratchpads`
// (agent session scratch) and `sweepBrowserProfiles` (profiles moved aside). No one swept
// **PROCESSES**. Measured 2026-09-12: **75 headless Edge processes** still alive since 10:17 am — 9 probe
// windows + their children, each window holding a temp profile `%TEMP%\zemory-peek-*`. They do not show in
// `git status`, no gate looks at them, and the user only sees Task Manager full of strange processes
// (user: *"this has to clean itself up, how can it keep spawning them like that"*).
//
// 🔴 FOUR SAFETY CONSTRAINTS — killing the user's own browser by mistake is worse than what is being fixed:
//  ① only processes whose `--user-data-dir` points to a ZEMORY profile: `<store>/data/browser/…` or a
//     temp folder named `zemory-*`. The user's normal browser never carries that flag.
//  ② **HEADLESS ONLY.** A VISIBLE window is a sign-in window waiting for a PERSON (`startLoginWatch` watches
//     up to 15 minutes, and the user may leave it there to sign in later) — closing it by ourselves steals their work.
//     Headless is the opposite: no one can see it, so a survivor can only be junk.
//  ③ **OVER AGE** (default 30 minutes): a real web scan lasts a few minutes; cutting it off breaks
//     exactly the work in progress.
//  ④ **IF A JOB IS RUNNING, TOUCH NOTHING** — the caller passes `busy` in; this is the final latch, because ①–③
//     are all indirect guesses while this one is a direct fact.
// DELIBERATELY does NOT touch `<store>/cockpit/browser` (the `msedge --app` fallback of the app window itself) — that is
// a user interface that is open, not junk.
//
// Full fail-open (constitution article 9): if processes cannot be listed, skip the round, never throw.

import { execFileSync } from "node:child_process";
import { platform, tmpdir } from "node:os";
import { readdirSync, rmSync, statSync } from "node:fs";
import { join } from "node:path";

/**
 * Two age thresholds, DIFFERENT on purpose:
 *  · `BG_SWEEP_MIN_AGE_MS` (30 minutes) — the BACKGROUND cleanup loop, runs when no one is watching ⇒ cautious.
 *  · `UI_SWEEP_MIN_AGE_MS` (5 minutes) — the check row + the *Clean now* button: the person sitting there says "clean it",
 *    making them wait half an hour to clean what they see in front of them is absurd; 5 minutes is still enough not to cut off
 *    a probe that was just opened.
 * The numbers sit NEXT TO EACH OTHER here so whoever changes them next time sees both at once, instead of editing one and drifting.
 */
export const BG_SWEEP_MIN_AGE_MS = 30 * 60_000;
export const UI_SWEEP_MIN_AGE_MS = 5 * 60_000;

export interface BrowserSweepResult {
  /** pids closed. */ killed: number[];
  /** temp profile folders deleted along with them. */ dirs: string[];
  /** pids ELIGIBLE for cleanup — equal to `killed` in a real round, and the ONLY thing present in a dry run.
   *  Kept separate so the UI check row can count WITHOUT killing anything (same doctrine as `paths check`:
   *  measure first, write after). */
  candidates: number[];
  /** why nothing was done (if nothing was done). */ skipped?: string;
}

export interface Proc {
  pid: number;
  cmd: string;
  ageMs: number;
  /** Windows: the process owns a top-level window (minimised counts). undefined = not known (POSIX). */
  windowed?: boolean;
}

/** Lists Chromium processes with their command line + age. Windows uses CIM; POSIX uses `ps`. */
function listChromium(): Proc[] {
  if (platform() === "win32") {
    // `CreationDate` comes as CIM_DATETIME (yyyyMMddHHmmss.ffffff±UTCoffset) — converted to epoch by
    // PowerShell itself so Node does not have to parse that format.
    const ps = String.raw`
$ErrorActionPreference='SilentlyContinue'
$win = @{}
Get-Process msedge,chrome,brave | ForEach-Object { if ($_.MainWindowHandle -ne 0) { $win[$_.Id] = 1 } }
Get-CimInstance Win32_Process -Filter "Name='msedge.exe' or Name='chrome.exe' or Name='brave.exe'" |
  ForEach-Object {
    $t = 0
    try { $t = [int]((Get-Date) - $_.CreationDate).TotalMilliseconds } catch {}
    $w = 0
    if ($win.ContainsKey([int]$_.ProcessId)) { $w = 1 }
    '{0}|{1}|{2}|{3}' -f $_.ProcessId, $t, $w, ($_.CommandLine -replace '\r|\n',' ')
  }`;
    const out = execFileSync("powershell", ["-NoProfile", "-NonInteractive", "-Command", ps], {
      encoding: "utf8",
      timeout: 20_000,
      windowsHide: true,
    });
    return out
      .split("\n")
      .map((l) => l.trim())
      .filter(Boolean)
      .map((l) => {
        const i = l.indexOf("|");
        const j = l.indexOf("|", i + 1);
        const k = l.indexOf("|", j + 1);
        return { pid: Number(l.slice(0, i)), ageMs: Number(l.slice(i + 1, j)), windowed: l.slice(j + 1, k) === "1", cmd: l.slice(k + 1) };
      })
      .filter((p) => Number.isInteger(p.pid) && p.pid > 0);
  }
  const out = execFileSync("ps", ["-eo", "pid=,etimes=,args="], { windowsHide: true, encoding: "utf8", timeout: 20_000 });
  return out
    .split("\n")
    .map((l) => l.trim())
    .filter(Boolean)
    .map((l) => {
      const m = /^(\d+)\s+(\d+)\s+(.*)$/u.exec(l);
      return m ? { pid: Number(m[1]), ageMs: Number(m[2]) * 1000, cmd: m[3] } : null;
    })
    .filter((p): p is Proc => !!p && /chrome|chromium|msedge|brave/iu.test(p.cmd));
}

function killPid(pid: number): boolean {
  try {
    if (platform() === "win32") {
      // `/T` to close the whole render/gpu tree — killing only the parent process orphans the children a second time.
      execFileSync("taskkill", ["/PID", String(pid), "/T", "/F"], { timeout: 15_000, windowsHide: true, stdio: "ignore" });
    } else {
      process.kill(pid, "SIGKILL");
    }
    return true;
  } catch {
    return false; // already exited by itself, or not enough rights — the next round tries again
  }
}

const userDataDir = (cmd: string): string | null => {
  const m = /--user-data-dir=(?:"([^"]+)"|(\S+))/u.exec(cmd);
  return m ? (m[1] ?? m[2]).replace(/\\/gu, "/").replace(/\/+$/u, "").toLowerCase() : null;
};
const isMain = (cmd: string): boolean => !/\s--type=/u.test(cmd);

/** A browser's main process with no top-level window in any process of its tree (same user-data-dir). Unknown ⇒ false. */
export function windowless(p: Proc, all: Proc[]): boolean {
  if (!isMain(p.cmd) || p.windowed === undefined) return false;
  const dir = userDataDir(p.cmd);
  if (!dir) return false;
  return !all.some((q) => q.windowed && userDataDir(q.cmd) === dir);
}

/**
 * Frees a slot profile a zemory browser still holds, before the profile is replaced (borrow) or reopened (reconnect).
 * "open": a window of it is on screen - the person may be signing in there, nothing is closed. "freed": only browsers with
 * no window held it; they are closed. "none": nothing held it (the lock is something else).
 */
export function freeSlotProfile(profileDir: string): "open" | "freed" | "none" {
  if (platform() !== "win32") return "none";
  const dir = profileDir.replace(/\\/gu, "/").replace(/\/+$/u, "").toLowerCase();
  let procs: Proc[];
  try { procs = listChromium(); } catch { return "none"; }
  const holders = procs.filter((q) => userDataDir(q.cmd) === dir);
  if (!holders.length) return "none";
  if (holders.some((q) => q.windowed)) return "open";
  for (const q of holders.filter((h) => isMain(h.cmd))) killPid(q.pid);
  return "freed";
}

/** The `zemory-*` temp folder the process holds (if any) — deleted along with it after closing. */
function tempProfileOf(cmd: string): string | null {
  const m = /--user-data-dir="?([^"\s]+)"?/u.exec(cmd);
  if (!m) return null;
  const dir = m[1];
  const tmp = tmpdir().replace(/\\/gu, "/").toLowerCase();
  const norm = dir.replace(/\\/gu, "/").toLowerCase();
  return norm.startsWith(tmp) && /[/\\]zemory-/u.test(norm) ? dir : null;
}

/**
 * @param opts.profileRoot `<store>/data/browser` — zemory's slot profiles.
 * @param opts.busy        whether a web job is running (if true, touch NOTHING).
 * @param opts.minAgeMs    minimum age before it counts as orphaned.
 * @param opts.dryRun      only COUNT, close nothing (the UI check row and the CLI's `--dry-run`).
 */
export function sweepOrphanBrowsers(opts: { profileRoot: string; busy?: boolean; minAgeMs?: number; dryRun?: boolean }): BrowserSweepResult {
  const res: BrowserSweepResult = { killed: [], dirs: [], candidates: [] };
  if (opts.busy) return { ...res, skipped: "a web job is running" };
  const minAge = opts.minAgeMs ?? BG_SWEEP_MIN_AGE_MS;
  const root = opts.profileRoot.replace(/\\/gu, "/").toLowerCase();
  let procs: Proc[];
  try {
    procs = listChromium();
  } catch {
    return { ...res, skipped: "the processes could not be listed" };
  }
  for (const p of procs) {
    const cmd = p.cmd ?? "";
    // ② headless, or a visible-kind browser that owns no window at all: a sign-in window the person closed while the
    // browser stayed in the background, or one whose daemon died (13/12: two such Brave held the ChatGPT and Copilot
    // profiles for hours and every Borrow said "the sign-in window is open"). A window the person can see is never closed.
    if (!/--headless/u.test(cmd) && !windowless(p, procs)) continue;
    // ③ over age
    if (!(p.ageMs >= minAge)) continue;
    const norm = cmd.replace(/\\/gu, "/").toLowerCase();
    // ① zemory's: a slot profile, or a `zemory-*` temp profile
    const mine = norm.includes(root) || /--user-data-dir="?[^"]*[/\\]zemory-/u.test(norm);
    if (!mine) continue;
    // Never touch the `--app` fallback of the cockpit window itself.
    if (norm.includes("/cockpit/browser")) continue;
    res.candidates.push(p.pid);
    if (opts.dryRun) continue; // DRY run: done once counted, touch no process
    const tmpDir = tempProfileOf(cmd);
    if (killPid(p.pid)) {
      res.killed.push(p.pid);
      if (tmpDir) {
        try {
          rmSync(tmpDir, { recursive: true, force: true });
          res.dirs.push(tmpDir);
        } catch {
          /* the browser that just died still holds a lock — the next round deletes it */
        }
      }
    }
  }
  return res;
}

/**
 * Leftover `zemory-*` temp folders that NO process holds (the owner died before it could clean up).
 *
 * Why a SEPARATE round instead of deleting right when killing the process: measured 2026-09-12 — `rmSync` right after
 * `taskkill` **missed** because the just-killed browser tree still held file locks (test round: closed 2 processes,
 * deleted 0 folders). So the real deletion path is the next round, once the locks are released.
 * 1-hour threshold: a probe only lives a few minutes, so a folder no one has touched for an hour is junk.
 */
export function sweepOrphanTempProfiles(minAgeMs = 3_600_000): string[] {
  const gone: string[] = [];
  try {
    const base = tmpdir();
    for (const name of readdirSync(base)) {
      if (!/^zemory-/u.test(name)) continue;
      const dir = join(base, name);
      try {
        if (Date.now() - statSync(dir).mtimeMs < minAgeMs) continue;
        rmSync(dir, { recursive: true, force: true });
        gone.push(dir);
      } catch {
        /* still held — next round */
      }
    }
  } catch {
    /* cannot read temp — skip the round */
  }
  return gone;
}
