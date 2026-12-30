// `zemory ui` - live memory UI. The page stays code-native and polls the
// local data layer so new captured messages appear while the user keeps chatting.

import { execFile, execFileSync, spawn } from "node:child_process";
import { existsSync, mkdirSync, openSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from "node:fs";
import { writeJsonAtomic } from "./util/fs-atomic.js";
import { createServer } from "node:http";
import { hostname, networkInterfaces } from "node:os";
import type { IncomingMessage, ServerResponse } from "node:http";
import { basename, dirname, isAbsolute, join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
const execFileP = promisify(execFile);
import {
  listTemplateBundles,
  listBundleDocs,
  appUpdateStatus,
  ensureHarness,
} from "./docs/adopt.js";
// `refreshRemoteVersion` left here with the selfupdate handover round of 2026-09-18: the build now
// happens in an OUTSIDE process, so this daemon no longer has an "after the build finished" to re-measure. The NEW daemon
// measures on its own beat, and since `have` already equals `latest` by then, the chip does not cry wolf.
import { cacheDue, readUpdateCache } from "./update/remote-version.js";
import { npmInvocation } from "./platform/npm.js";
import { runtimeOutsideDist, underDist } from "./platform/runtime-copy.js";
import { generateGuards } from "./docs/guard-gen.js";
import { repoKit } from "./docs/kit-apply.js";
import type { HarnessStaleRow } from "./docs/harness-updates.js";
import { kitSync } from "./docs/kit-sync.js";
import { memoryInfo, memorySummary, refreshSessionTitles, scan } from "./memory/ingest.js";
import { WEB_PLATFORMS, accountsOf, scanWeb, scanWebPlatforms, showLinkedPage } from "./memory/scanweb.js";
import { borrowCookies, dropBackup, findBorrowSource, jarHasSession, restoreProfile } from "./memory/borrowcookies.js";
import { listConnections, probeDue, webProfileDir } from "./memory/connections.js";
import { currentMemoryDb, currentMemoryDir, openMemory } from "./memory/db.js";
import { applyRetitle, displayTitles, planRetitle } from "./memory/retitle.js";
import { attachmentBlob, inlineDisposition, attachmentsFor } from "./memory/attachments.js";
import type { AttachmentMeta } from "./memory/attachments.js";
// `recall` (hybrid+rerank) is NO LONGER called from the daemon — it is the expensive layer, now run in
// a child process via `deepSearchChild`. This surface only keeps the CHEAP path (`search` = FTS + filters).
import { DEFAULT_SEARCH_LIMIT, SNIPPET_MAX_CHARS, getMessageContext, getSessionThread, search } from "./memory/search.js";
import { digestBackfill } from "./memory/digest.js";
import { relocateMemory, storageInfo } from "./memory/relocate.js";
import { withSettings } from "./config/page-settings.js";
import { setContextWarnPercent } from "./config/settings.js";
import { isWithinBase } from "./util/safe-path.js";
import { embedFrontierId, memoryStats, vectorCount, vectorIndexInfo } from "./memory/vectors.js";
import { runCheck } from "./checks.js";
import { appVersion, currentProjectRoot, daemonProjectRoot, harnessPathsAt, isConnected, loadContext, uiPort } from "./core/config.js";
import { deadProjectEntries, forgetProject, listKnownProjects, pinProject, projectIsAdapt, projectProfile, pruneDeadProjects, rememberProject } from "./projects.js";
import { applyFix, deadPathsByFile, deadPathsSummary, loadPathsState, monitorPaths, pathsFixProposals, pathsStateFile, unprovenPathsSummary } from "./docs/paths.js";
import { gatherStatus } from "./status.js";
import type { FolderTree } from "./docs/structure-tree.js";
import { applySkills, applyStandard } from "./docs/standard.js";
import { loadRepoSweep, type RepoGateRow } from "./docs/repo-sweep.js";
import { otherMachineGates, publishRepoGates } from "./docs/machine-gates.js";
import { localChangePlan, readLastUpdate, restoreKept, setAsideClashes } from "./update/local-changes.js";

// Cache of /harness-updates — a cheap measurement but it runs over EVERY project in the registry.
/**
 * EVERY IPv4 address of this machine that other machines can reach — not "the one guessed to be right".
 *
 * Why it returns a LIST: real machines often have several cards. Measured 2026-09-16 on a real machine: ONE
 * Wi-Fi card and ONE wired LAN card, on TWO different ranges — the other machine can only reach one range, so declaring the wrong card
 * hands out an address that can NEVER be reached, and neither side has any way of knowing it just handed out the wrong one.
 * Skips loopback and link-local (`169.254.*`): neither is ever the way another machine comes in.
 */
/** Splits lines for both CRLF and LF. */
const SPLIT_LINES = /\r?\n/;

/**
 * Which addresses are STATIC — read from the operating system, cached because it almost never changes.
 *
 * `os.networkInterfaces()` CANNOT tell static assignment from DHCP, so the OS must be asked. Only Windows has
 * a cheap path (`PrefixOrigin`); other OSes return empty ⇒ the surface puts no label, does NOT guess (constitution articles 9 + 12).
 * Why it is worth asking: measured 2026-09-20 on this very machine, the Wi-Fi address changed `.90` → `.81` within a session,
 * while the wired LAN address declared `Manual` stayed put — the user needs to know which one can be handed out and reused.
 */
let fixedAddrCache: { at: number; set: Set<string> } | null = null;
let fixedAddrInFlight = false;
/**
 * 🔴 NEVER blocks: PowerShell takes ~1 s to start and up to 6 s when the machine is busy — the old version ran it SYNCHRONOUSLY
 * inside the channel-status reply (CPU profiler 25/09: 1.2 s blocking the event loop). Now it returns the CACHED copy at once
 * (first time: empty — the "static" label shows on the next draw), while the PowerShell query runs ASYNCHRONOUSLY behind it.
 */
function fixedAddresses(): Set<string> {
  const stale = !fixedAddrCache || Date.now() - fixedAddrCache.at >= 300_000;
  if (stale && !fixedAddrInFlight && process.platform === "win32") {
    fixedAddrInFlight = true;
    execFile(
      "powershell.exe",
      ["-NoProfile", "-Command", "Get-NetIPAddress -AddressFamily IPv4 | Where-Object PrefixOrigin -eq 'Manual' | ForEach-Object IPAddress"],
      { encoding: "utf8", timeout: 6000, windowsHide: true },
      (err, out) => {
        fixedAddrInFlight = false;
        const set = new Set<string>();
        if (!err) for (const line of String(out).split(SPLIT_LINES)) { const v = line.trim(); if (v) set.add(v); }
        // fail-open: if it cannot be asked keep the old copy (if any), do not label at random
        fixedAddrCache = { at: Date.now(), set: err && fixedAddrCache ? fixedAddrCache.set : set };
      },
    );
  }
  return fixedAddrCache?.set ?? new Set<string>();
}

function lanAddresses(): Array<{ addr: string; iface: string; fixed: boolean }> {
  const out: Array<{ addr: string; iface: string; fixed: boolean }> = [];
  const fixed = fixedAddresses();
  try {
    for (const [iface, list] of Object.entries(networkInterfaces())) {
      for (const n of list ?? []) {
        if (n.family !== "IPv4" || n.internal) continue;
        if (n.address.startsWith("169.254.")) continue;
        out.push({ addr: n.address, iface, fixed: fixed.has(n.address) });
      }
    }
  } catch {
    /* fail-open — if the network cards cannot be read, let it go, do not kill the whole surface */
  }
  return out;
}

let harnessUpdCache: { at: number; stale: Array<{ root: string; name: string; missing: number; guardStale: number }> } | null = null;
/** The repo walk behind /harness-updates while it runs: one at a time, never awaited by a request. */
let harnessUpdInflight: Promise<void> | null = null;
let repoGatesCache: { at: number; rows: RepoGateRow[] } | null = null;
let repoGatesRun: Promise<RepoGateRow[]> | null = null;
/** A sweep (conform · validate · todo verify over every repo) the dialog's re-check asked for: one at a time, never awaited. */
let repoSweepRun: Promise<void> | null = null;

/**
 * Start a sweep in the background. The dialog's "check again" cannot wait for it (over 10 min across 22 repos on the
 * laptop, 30/11), so the gate rows come back at once and the sweep column says when it was measured and that a new pass
 * runs; the rows are rebuilt from the new sweep when it lands.
 */
function kickRepoSweep(): void {
  repoSweepRun ??= runInWorker<{ repos: number; red: number }>("docs/repo-sweep.js", "sweepRepos", [], 30 * 60_000, { isolate: "process" })
    .then(async (w) => {
      if (!w.ok) return;
      // rebuild the rows from the new sweep before saying it is done, so a poll never sees "done" with the old rows
      const g = await runInWorker<RepoGateRow[]>("docs/repo-sweep.js", "repoGateRows", [], 600_000, { isolate: "process" });
      if (!g.ok) return;
      publishRepoGates(g.value);
      repoGatesCache = { at: Date.now(), rows: g.value };
    })
    .finally(() => (repoSweepRun = null));
}

/** When the sweep the rows carry was measured, and whether a new one runs. */
function sweepState(): { sweepAt: string | null; sweeping: boolean } {
  return { sweepAt: loadRepoSweep()?.at ?? null, sweeping: repoSweepRun !== null };
}

/**
 * Measure which linked repos are behind HS (docs/harness-updates.ts), in a worker: it reads every linked repo's harness,
 * minutes through a Docker mount (measured 25/10: > 600 s for 20 repos). No request waits for it: the last result is
 * served at once and the new one lands for the next call - waiting left both rail chips undrawn for as long as the walk
 * took. Then the repos found behind are synced by the daemon itself (jobs/repo-autoupdate.ts, user 24/11: the chips must
 * turn green on their own), and both chips are measured again once that pass ends.
 */
function kickHarnessUpd(): void {
  if (harnessUpdInflight) return;
  harnessUpdInflight = runInWorker<HarnessStaleRow[]>("docs/harness-updates.js", "harnessStaleRows", [], 900_000)
    .then((w) => {
      const stale = w.ok ? w.value : (harnessUpdCache?.stale ?? []); // fail-open: a reminder surface must not die
      harnessUpdCache = { at: Date.now(), stale };
      autoUpdateRepos(stale, () => {
        harnessUpdCache = null;
        repoGatesCache = null;
        kickHarnessUpd();
      });
    })
    .finally(() => {
      harnessUpdInflight = null;
    });
}
/**
 * REFRESHES the remote's version number — in a CHILD PROCESS, never in the event loop.
 *
 * `measureRemoteVersion` runs two or three networked git commands: 1 s when fast, up to the 30 s limit on a bad network.
 * Calling it directly here freezes the daemon for exactly that long — every button click, every window heartbeat
 * goes through this very loop. So: read the cache (cheap), when expired LAUNCH `selfupdate --check` and answer
 * at once with the old number; the new number shows on the next poll.
 *
 * Why it hooks in HERE and not in the scheduler's maintenance chain: that chain sits behind the `scheduler` switch,
 * and turning the scheduler off does not mean "stop telling me about new versions" - one switch must not carry
 * unrelated features. Every open window asks here, whatever the switches say.
 */
let remoteCheckRunning = false;
function kickRemoteVersionCheck(): void {
  try {
    // Passes the RUNNING version in: a version change ⇒ the cache expires at once, see the comment at `cacheDue`.
    if (remoteCheckRunning || !cacheDue(readUpdateCache(), Date.now(), undefined, undefined, appVersion())) return;
    const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
    remoteCheckRunning = true;
    const child = spawn(process.execPath, [join(root, "dist", "cli.js"), "selfupdate", "--check"], { cwd: root, stdio: "ignore", detached: false, windowsHide: true });
    child.on("exit", () => { remoteCheckRunning = false; });
    child.on("error", () => { remoteCheckRunning = false; });
  } catch {
    remoteCheckRunning = false; /* fail-open: nothing measured, the chip stays quiet */
  }
}
// Cache of /check — the Healthy pill must be ready when the window opens, not making the user click Recheck for nothing.
const checkCache = new Map<string, { at: number; r: unknown }>();
/** Checks being measured again in the background for a stale cache entry: one pass per key at a time. */
const checkRunning = new Set<string>();
/**
 * The health check in a WORKER. `runCheck` is declared async but is SYNCHRONOUS inside: scans docs paths, runs `git`
 * via `spawnSync`, lists browser processes with `execFileSync` — CPU profiler 25/09 caught
 * them in the daemon's stall windows (2.4 s for the browser listing alone). Worker broken ⇒ runs in
 * place (slow but does not leave the health chip empty).
 */
async function runCheckOffLoop(feature: string, rootArg?: string): Promise<unknown> {
  const w = await runInWorker<unknown>("checks.js", "runCheck", rootArg === undefined ? [feature] : [feature, rootArg], 180_000);
  if (w.ok) return w.value;
  // too slow for the worker ⇒ far too slow for the event loop: say so instead of freezing the daemon
  if (w.timedOut) return { feature, ok: false, error: `check ran past its limit (${w.error})` };
  daemonLog(`[check] ${feature}: worker hỏng — chạy tại chỗ: ${w.error}`);
  return runCheck(feature, rootArg);
}
import type { CodeGraphParts } from "./memory/graph/graph-disk.js";
import { fitnessHistory, recordFitness } from "./memory/graph/fitness-log.js";
import { buildTouchIndex, touchesFor } from "./memory/graph/graph-memory.js";
import type { WorkspaceGraph } from "./memory/graph/graph-standard.js";
import { edgeId } from "./memory/graph/graph.js";
import { autostartStatus, desktopShortcutStatus, reconcileAutostart, reconcileShortcuts, setAutostart, setDesktopShortcut } from "./platform/autostart.js";
import { schedulerChildRunning, startScheduler, stopScheduler, webLaneKey } from "./jobs/scheduler.js";
import { autoUpdateRepos } from "./jobs/repo-autoupdate.js";
import { setEmbedLaneProbe, startSyncJob, stopSyncJob, syncJobRunning, syncJobStatus, SYNC_WATCHDOG_EMBED_MS } from "./jobs/syncjob.js";
import { FastLane } from "./jobs/fastlane.js";
import type { DriveProbe } from "./jobs/driveprobe.js";
import type { DiskInfo } from "./jobs/diskprobe.js";
import { cliHoldsWrite, daemonJobBusy } from "./jobs/writegate.js";
import { startTray, stopTray } from "./platform/tray.js";
import { sweepDeadTrayIcons } from "./platform/traysweep.js";
import { UI_SWEEP_MIN_AGE_MS, type BrowserSweepResult as OrphanSweepResult } from "./platform/browsersweep.js";
import { acquireCliWrite, releaseCliWrite } from "./jobs/writegate.js";
import { armCrashReport, daemonExitMark, daemonHeartbeat, daemonLog, logsDir } from "./logging/daemon-log.js";
import {
  getAutostart,
  getAutosync,
  getContextWarnPercent,
  getDriveDir,
  getHybridSetting,
  getRerankSetting,
  getLang,
  getRealtime,
  getScheduler,
  getScopeExclude,
  getScopeSetting,
  getSyncLevel,
  setAutostartSetting,
  setAutosyncSetting,
  setDriveDir,
  setHybridSetting,
  setLang,
  setRealtimeSetting,
  setRerankSetting,
  setSchedulerSetting,
  setScopeExclude,
  setSyncLevel,
  getSyncAttachments,
  setSyncAttachments,
  getRepoStdCheck,
  setRepoStdCheck,
  getAutosyncSchedule,
  getChecksAuto,
  setChecksAuto,
  setAutosyncSchedule,
  getAutosyncLastResult,
  getIgnoredRoots,
  setIgnoredRoot,
  getWebAuth,
  setWebAuth,
  setWebPull,
  getDriveOn,
  setDriveOn,
  getWindowBox,
  getP2pPeers,
  setP2pPeers,
  setP2pPeerAddrs,
  getP2pEnabled as getP2pEnabledSync,
} from "./config/settings.js";
import { slotOfIdentity } from "./memory/webslots.js";
import { getAgentOpens, getChatLive, getPathsWatch, setAgentOpens, setChatLive, setPathsWatch } from "./config/settings.js";
import { getShortcutPrompted, setShortcutPrompted } from "./config/settings.js";
import { type ScopeLane, markConnectionsStale, scopeTree, toggleLane } from "./memory/scope.js";
import { hooksInstalled, installHooks, readContextState, uninstallHooks } from "./memory/capture-hook.js";
import { parsePathMap, relayHook } from "./memory/hook-relay.js";
import { deferHarnessCheck } from "./memory/capture-hook.js";
import { harnessNoteInWorker } from "./jobs/harnessworker.js";
import { HookLanes } from "./jobs/hookpool.js";

/** A route that throws still answers: with no reply the caller waits for ever (13/12: two buttons span on, a Vietnamese file name in
 *  a header and a locked browser profile). The reason goes to daemon.log and to the caller. */
export function alwaysAnswers(route: (req: IncomingMessage, res: ServerResponse) => Promise<unknown>): (req: IncomingMessage, res: ServerResponse) => void {
  return (req, res) => {
    route(req, res).catch((e: unknown) => {
      daemonLog(`route ${req.method} ${(req.url ?? "").split("?")[0]} failed: ${e instanceof Error ? (e.stack ?? e.message) : e}`);
      if (res.headersSent) return void res.destroy();
      res.writeHead(500, { "content-type": "application/json; charset=utf-8" });
      res.end(JSON.stringify({ ok: false, error: e instanceof Error ? e.message : String(e) }));
    });
  };
}

/** The daemon's hook workers (jobs/hookpool.ts): a fast lane and a slow lane, one worker each. ZEMORY_HOOK_WORKERS=0 ⇒ none:
 *  hooks run inline, as before. */
let hookWorkers: HookLanes | null | undefined;
function hookPool(): HookLanes | null {
  if (hookWorkers === undefined) hookWorkers = process.env.ZEMORY_HOOK_WORKERS === "0" ? null : new HookLanes();
  return hookWorkers;
}
import { toHostPath, toLocalPath } from "./util/hostpath.js";
import { cliRefusal, ensureCliToken, runCliRelay } from "./util/cli-relay.js";
import { loginViewUrl, otherRuntimeMessage, RUNTIME, runtimeOf, type Runtime } from "./util/runtime.js";
import { readContextUsage, scanCompactions } from "./memory/context-guard.js";
import { deepSearchChild } from "./jobs/searchjob.js";
import { heavyStatsChild, type HeavyStats } from "./jobs/statsjob.js";
import { driveCountsInWorker } from "./jobs/driveprogress.js";
import { runInWorker } from "./jobs/fnworker.js";
import { useFastLaneMerge } from "./memory/channel/p2pio.js";
// The cockpit UI lives in frontend/ (03_STRUCTURE §5 "UI no-build static"): the
// daemon serves those files as-is — no bundler, no TS template. Read per request
// so editing a .css/.js + reloading shows it with no rebuild.
const FRONTEND_DIR = join(dirname(fileURLToPath(import.meta.url)), "..", "frontend");
/** Serve a file from frontend/<sub>/ by basename, path-guarded (no traversal). */
function serveFrontend(res: ServerResponse, sub: string, file: string, type: string): void {
  const dir = resolve(FRONTEND_DIR, sub);
  const target = resolve(dir, file);
  const rel = relative(dir, target);
  if (rel.startsWith("..") || isAbsolute(rel)) {
    res.writeHead(403, { "content-type": "text/plain" });
    res.end("forbidden");
    return;
  }
  // Commit the header ONLY AFTER THE READ IS DONE. The reverse order (writeHead 200 first, readFileSync
  // after) is a HANG trap rather than a 404: missing file ⇒ readFileSync throws, but the 200
  // header was already sent so writeHead(404) in the catch throws ERR_HTTP_HEADERS_SENT ⇒ res.end()
  // never runs ⇒ the client waits forever, no timeout, no error. Measured 2026-07-27 when
  // requesting a file of the old cockpit just retired: curl hung completely, while app.js returned 200 normally.
  let body: string;
  try {
    body = readFileSync(target, "utf8");
  } catch {
    res.writeHead(404, { "content-type": "text/plain" });
    res.end("not found");
    return;
  }
  // WITHOUT a cache header the browser applies HEURISTIC caching: after editing app.js/app.css
  // the open window still runs the old version, and there is no way to know other than seeing
  // a feature "missing". The HTML shell was already `no-store`; scripts/styles were overlooked so
  // a new shell came with an old script. These are files read straight from disk by a local daemon ⇒ no
  // caching is right, at zero cost.
  res.writeHead(200, { "content-type": type, "cache-control": "no-store" });
  res.end(body);
}
const ASSET_MIME: Record<string, string> = {
  ".png": "image/png",
  ".ico": "image/x-icon",
  ".svg": "image/svg+xml",
  ".webmanifest": "application/manifest+json; charset=utf-8",
};
/** Serve a BINARY asset (icon/manifest) from frontend/<sub>/, path-guarded. Sends
 *  no-cache so Edge re-fetches the favicon instead of reusing a stale window icon. */
function serveBinary(res: ServerResponse, sub: string, file: string): void {
  const dir = resolve(FRONTEND_DIR, sub);
  const target = resolve(dir, file);
  const rel = relative(dir, target);
  if (rel.startsWith("..") || isAbsolute(rel)) {
    res.writeHead(403, { "content-type": "text/plain" });
    res.end("forbidden");
    return;
  }
  const ext = file.slice(file.lastIndexOf(".")).toLowerCase();
  // Same hang trap as serveFrontend — read first, commit the header after.
  let body: Buffer;
  try {
    body = readFileSync(target);
  } catch {
    res.writeHead(404, { "content-type": "text/plain" });
    res.end("not found");
    return;
  }
  res.writeHead(200, { "content-type": ASSET_MIME[ext] ?? "application/octet-stream", "cache-control": "no-cache" });
  res.end(body);
}
import { onPath } from "./util.js";
import { checkLoopback } from "./util/loopback.js";
import { NOT_THE_PERSON, fromPerson, placeOf } from "./auth/person-door.js";

/** Read the package version once (same source the CLI uses). Powers the UI's
 *  version label — was hardcoded "v1.0.0" in the page. */
const APP_VERSION: string = (() => {
  try {
    return (JSON.parse(readFileSync(join(dirname(fileURLToPath(import.meta.url)), "..", "package.json"), "utf8")) as { version?: string }).version ?? "";
  } catch {
    return "";
  }
})();

interface DriveSummary {
  path: string;
  linked: boolean;
  /** Whether the channel is ON — separate from `linked` (there is a path and that path works). */
  on: boolean;
  exists: boolean;
  writable: boolean;
  bundles: number;
  error: string | null;
  /** Sync depth (plan 08 §7): "lean" rows bundle (default) | "full" snapshot. */
  level: "lean" | "full";
  /** L3 (§7 step ③): whether attachments/images are carried in the bundle. Independent of `level`. */
  atts: boolean;
  /** % of messages pushed to Drive, COUNTED BY ROWS (not by id). 100 when memory is empty. */
  syncPercent: number;
  syncedMessages: number;
  totalMessages: number;
  pendingMessages: number;
  /** This machine's latest Drive push (sync_state.updated_at) — null = never. */
  lastPushAt: string | null;
  /** Time of the NEWEST message in memory — to check whether "complete" is really the newest. */
  newestAt: string | null;
  /** Sync health light combining every layer (failed job · cut off · stuck · long backlog) — see `syncHealthOf`. */
  health: { level: "ok" | "warn" | "error"; code: string; mins?: number; detail?: string };
}

/**
 * THIS MACHINE's Drive push watermark against the number of messages it holds.
 *
 * COUNTED BY ROWS, NOT by id. The old version took `MAX(id)` as the "total messages" and
 * `MAX(id) − watermark` as "messages pending" — wrong because the id is an AUTOINCREMENT WITH GAPS
 * (forget, whole-replace re-ingest). Measured on the real DB 2026-07-27: MAX(id) = 1.836.847
 * while COUNT(*) was only 172.333 — off by **10.7×**. With a really lagging watermark
 * (1.127.371) the old formula reported **709.476 messages pending** while the truth was **70.247**:
 * inventing 639.229 messages that do not exist (constitution article 12 forbids counterfactual numbers).
 *
 * Comes with `lastPushAt` + `newestAt` so the UI can say WHY it is "complete" — the user reported this card
 * "always says complete" while the scan panel said there were new messages; the two panels answer two different
 * questions (ingested into the DB ≠ pushed to Drive) so timestamps must be shown to compare them.
 */
/**
 * Percentage pushed — 100 is a CLAIM, not a rounding (2026-08-30: short a few hundred messages can never count as 100%). The old `Math.round` turned
 * 321.320/321.818 (498 messages missing) into a round **"100%"** — a solid green donut saying "complete" while the channel
 * was short, and the user looks at the donut to decide whether to click Sync. Now: only when EVERY SINGLE
 * MESSAGE is pushed is it 100; otherwise floor + cap at 99 — better to wrongly report 1% missing than falsely report complete.
 * Pure function, exported for the measuring gate (`last-sync.test.mjs`).
 */
export function syncPercentOf(synced: number, total: number): number {
  if (total <= 0 || synced >= total) return 100;
  return Math.min(99, Math.floor((Math.max(0, synced) / total) * 100));
}

/**
 * ONE SYNC HEALTH LIGHT combining every layer — user settled 2026-08-30 after the case where drive G: froze all session while the dashboard
 * stayed silent: a break at Drive still has to report a sync problem, since the user looks only at the figures and the
 * dashboard and does not care where the problem is. Before that each layer failed its own way and NO layer reached the UI:
 * a failed round only went into `daemon.log` · a cut-off round left nothing · a sync child stuck in a syscall ran
 * "forever" · messages piled up + the last push aged while the donut stayed green. PURE function for the measuring gate (`last-sync.test`).
 *
 * Returns a `code` (i18n key on the UI side) + parameters — NOT wording, because the UI must be bilingual with both dicts complete.
 * Evaluation order = descending danger; `detail` is dynamic content (the error text of a failed round), passed through.
 */
export function syncHealthOf(s: {
  pending: number;
  lastPushAt: string | null;
  now: number;
  autosyncOn: boolean;
  intervalMin: number;
  lastResult: { at: string; ok: boolean; kind?: string; detail?: string } | null;
  runningForMs: number | null;
  phase?: string | null;
}): { level: "ok" | "warn" | "error"; code: string; mins?: number; detail?: string } {
  const mins = (ms: number): number => Math.max(0, Math.round(ms / 60_000));
  // ① A round running too long = suspected stuck (two real cases: 29/08 stuck 55′, 30/08 stuck ~70′ because drive G: froze —
  //   both "running" forever with no one reporting). The cap is PER STEP (a real false alarm at 14:27 the same
  //   day: embed at 56′ grinding 3.552 s of CPU while the light shouted "Drive hang?" — embed is LOCAL work, long
  //   tool-dump messages make 500 messages/round take a legitimate 30–60′): a step touching DRIVE over 45′ = red; `embed`
  //   over 45′ is only YELLOW "embedding a large batch", red only past 180′ (in step with the watchdog cap).
  if (s.runningForMs !== null && s.runningForMs > 45 * 60_000) {
    const m = mins(s.runningForMs);
    if (s.phase !== "embed") return { level: "error", code: "runStuck", mins: m };
    if (s.runningForMs > SYNC_WATCHDOG_EMBED_MS) return { level: "error", code: "runStuck", mins: m };
    return { level: "warn", code: "embedLong", mins: m };
  }
  // ② Running normally ⇒ say "running, minute N, which step" — while not finished it must NOT
  //   stay silent as if finished (a run that has not finished is never shown as done).
  if (s.runningForMs !== null) return { level: "ok", code: "running", mins: mins(s.runningForMs), detail: s.phase ?? undefined };
  // ③ The latest round failed/was cut off AND messages are still pending (no round has redeemed it yet) ⇒ red.
  if (s.lastResult && !s.lastResult.ok && s.pending > 0) {
    const pushedAfter = s.lastPushAt !== null && Date.parse(s.lastPushAt) > Date.parse(s.lastResult.at);
    if (!pushedAfter) {
      return {
        level: "error",
        code: s.lastResult.kind === "interrupted" ? "interrupted" : "lastFail",
        mins: mins(s.now - Date.parse(s.lastResult.at)),
        detail: s.lastResult.detail,
      };
    }
  }
  // ④ Messages piling up while auto-sync is on and the last push is over 3 cycles old (floor 90′) ⇒ auto-sync is
  //   NOT getting its turn — yellow. (Auto-sync off = the user deliberately syncs by hand, the pending number is shown already, no report.)
  if (s.pending > 0 && s.autosyncOn) {
    const staleMs = Math.max(3 * s.intervalMin * 60_000, 90 * 60_000);
    if (s.lastPushAt === null) return { level: "warn", code: "neverPushed" };
    const sincePush = s.now - Date.parse(s.lastPushAt);
    if (sincePush > staleMs) return { level: "warn", code: "pushStale", mins: mins(sincePush) };
  }
  return { level: "ok", code: "ok" };
}

type DriveProgress = {
  syncPercent: number;
  syncedMessages: number;
  totalMessages: number;
  pendingMessages: number;
  lastPushAt: string | null;
  newestAt: string | null;
  /** Worker broken ⇒ the number of the latest successful count (or 0 if never counted), not a fresh number. */
  stale?: true;
  /** No count has landed yet (the first one after a start is still running): the numbers are placeholders, not zeros. */
  counting?: true;
};

/**
 * Drive push progress, WITHOUT locking the event loop — the main path of the figures table and /sync-pulse.
 *
 * Counted in a worker (`jobs/driveprogress.ts`); short TTL (5 s) + one round at a time, so a burst of
 * requests does not spawn a burst of full-table scans. Worker broken ⇒ returns the OLD NUMBER tagged `stale`, does NOT recount
 * on the event loop. Measured 13/10 (home machine, 4.6 GB store on HDD): worker over 60 s, the synchronous fallback
 * stalled the daemon 400 s (12/10: 889 s) — no ingest, no send, no merge. A number a few minutes old is cheaper than that.
 */
const DRIVE_PROG_TTL_MS = 5_000;
let driveProgCache: { at: number; v: DriveProgress } | null = null;
let driveProgInFlight: Promise<DriveProgress> | null = null;
const DRIVE_PROG_NONE: DriveProgress = { syncPercent: 0, syncedMessages: 0, totalMessages: 0, pendingMessages: 0, lastPushAt: null, newestAt: null };
async function driveSyncProgressAsync(opts: { wait?: boolean } = {}): Promise<DriveProgress> {
  if (driveProgCache && Date.now() - driveProgCache.at < DRIVE_PROG_TTL_MS) return driveProgCache.v;
  const pending = driveProgressCount();
  if (opts.wait !== false) return pending;
  // The dashboard does not wait for the count: the first one after a start runs a full scan of a cold store (measured
  // 2026-11-19: the worker hit its 60 s cap three times, and the whole /memory-status - the project cards with it -
  // waited behind it). The last count, or "counting", now; the next call reads the fresh one.
  return driveProgCache ? driveProgCache.v : { ...DRIVE_PROG_NONE, counting: true };
}
function driveProgressCount(): Promise<DriveProgress> {
  if (!driveProgInFlight) {
    driveProgInFlight = (async () => {
      const c = await driveCountsInWorker(currentMemoryDb(), `drive:${hostname()}`, (why) =>
        daemonLog(`[dashboard] đếm tiến độ Drive ở worker hỏng — giữ số cũ, không đếm trên event loop: ${why}`),
      );
      const v: DriveProgress = c
        ? {
            syncPercent: syncPercentOf(c.synced, c.total),
            syncedMessages: c.synced,
            totalMessages: c.total,
            pendingMessages: Math.max(0, c.total - c.synced),
            lastPushAt: c.lastPushAt,
            newestAt: c.newestAt,
          }
        : driveProgCache
          ? { ...driveProgCache.v, stale: true }
          : { ...DRIVE_PROG_NONE, stale: true, counting: true }; // never counted yet: placeholders, not "0 %"
      driveProgCache = { at: Date.now(), v };
      return v;
    })().finally(() => {
      driveProgInFlight = null;
    });
  }
  return driveProgInFlight;
}

/** Probe a Drive sync folder: exists? writable? how many bundles inside? */
// ── DRIVE PROBE — NEVER touch a cloud drive on the daemon's event loop (patched 2026-08-30) ─────
// The real logic MOVED to `jobs/driveprobe.ts` and runs in a CHILD PROCESS with a time limit. Why:
// Google Drive File Stream froze TWICE in one hour (measured the same day) — syscalls on G: neither returned
// nor threw, and every /memory-status poll called the probe synchronously ⇒ the event loop froze solid,
// the heartbeat stopped 13′, /ping died, the dashboard became a still image without a single red line. A syscall hung
// in-process cannot be interrupted, but a CHILD process can be KILLED (execFile timeout —
// verified on the real hang itself). The daemon only reads the CACHE; the child refreshes it in the background.
// The probe's shape is IMPORTED from driveprobe.ts — one source, no second hand-copied version to drift.
const PROBE_TTL_MS = 30_000;
const PROBE_TIMEOUT_MS = 8_000;
let probeCache: { at: number; dir: string; v: DriveProbe } | null = null;
let probeInFlight = false;

function driveprobeEntry(): string {
  return fileURLToPath(new URL("./jobs/driveprobe.js", import.meta.url));
}

/** Probe result when the drive does NOT answer — say it plainly, do not guess "folder not found". */
function probeHungResult(dir: string): DriveProbe {
  return { path: dir.trim(), linked: !!dir.trim(), exists: false, writable: false, bundles: 0, error: "drive not responding (cloud drive hung?)", volume: null, storeBytes: 0 };
}

function kickProbe(dir: string): void {
  if (probeInFlight) return;
  probeInFlight = true;
  execFile(runtimeOutsideDist("probe"), [driveprobeEntry(), dir], { timeout: PROBE_TIMEOUT_MS, windowsHide: true }, (err, stdout) => {
    probeInFlight = false;
    if (!err) {
      try {
        probeCache = { at: Date.now(), dir, v: JSON.parse(String(stdout)) as DriveProbe };
        return;
      } catch {
        /* broken stdout — falls to the error branch */
      }
    }
    // Child killed for timing out / died abnormally ⇒ the drive is hung. This is INFORMATION, not an error
    // to hide: the Drive card shows "✗ drive not responding" — exactly the requirement "a break at drive must be reported".
    probeCache = { at: Date.now(), dir, v: probeHungResult(dir) };
  });
}

/** Cached copy — returns AT ONCE (does not touch G:), refreshes itself in the background past the TTL. */
function probeDrive(dir: string): DriveProbe {
  const now = Date.now();
  if (!probeCache || probeCache.dir !== dir || now - probeCache.at > PROBE_TTL_MS) kickProbe(dir);
  if (probeCache && probeCache.dir === dir) return probeCache.v;
  // Never had a number for this path (path just changed / just started): say "probing", do NOT block.
  const path = dir.trim();
  return { path, linked: !!path, exists: false, writable: false, bundles: 0, error: path ? "probing…" : null, volume: null, storeBytes: 0 };
}

/** FRESH probe for the Link click — the user just typed a new path and needs a verdict now; blocks WITH A CAP of 8 s. */
function probeDriveFresh(dir: string): DriveProbe {
  try {
    const out = execFileSync(runtimeOutsideDist("probe"), [driveprobeEntry(), dir], { timeout: PROBE_TIMEOUT_MS, windowsHide: true, encoding: "utf8" });
    const v = JSON.parse(String(out)) as DriveProbe;
    probeCache = { at: Date.now(), dir, v };
    return v;
  } catch {
    const v = probeHungResult(dir);
    probeCache = { at: Date.now(), dir, v };
    return v;
  }
}

/** Sync health light at call time — gathers store counts + the outcome log + running jobs into `syncHealthOf`. */
function driveHealthNow(prog: DriveProgress): ReturnType<typeof syncHealthOf> {
  const st = syncJobStatus();
  return syncHealthOf({
    pending: prog.pendingMessages,
    lastPushAt: prog.lastPushAt,
    now: Date.now(),
    autosyncOn: getAutosync(),
    intervalMin: getAutosyncSchedule().everyMin,
    lastResult: getAutosyncLastResult(),
    runningForMs: st.running && st.startedAt ? Date.now() - st.startedAt : null,
    phase: (st as { phase?: string }).phase ?? null,
  });
}

async function driveSummary(): Promise<DriveSummary> {
  const prog = await driveSyncProgressAsync({ wait: false });
  const probe = probeDrive(getDriveDir());
  // the cockpit shows the folder the way the user named it on the host, not the container's mount of it
  return { ...probe, path: toHostPath(probe.path), on: getDriveOn(), level: getSyncLevel(), atts: getSyncAttachments(), ...prog, health: driveHealthNow(prog) };
}

// `WebScanRow` · `WEB_PLATFORMS` · `platformsInUse` · `accountsOf` · `scanWebPlatforms`
// MOVED down to `memory/scanweb.ts` (2026-08-28) — the business logic belongs to the domain, the surface only
// wires (`03_STRUCTURE §4`). They are imported at the top of the file; only the UI part remains here.

/** Next free slot — the "add account" button does not make the user pick a name. */
function nextAccountSlot(platform: string): string {
  const have = new Set(accountsOf(platform));
  for (let i = 2; i < 20; i++) if (!have.has(String(i))) return String(i);
  return "20";
}

/**
 * Slot for signing in to ONE account that has no slot yet: reuse a spare slot that is EMPTY (never connected)
 * first, only then spawn a new slot. Measured 2026-08-28: every click on a "not connected" row made a new slot (2·3·4·5)
 * — four profile folders, four CDP ports, none of them signed in; the user clicked again because
 * the previous attempt had not finished, not because they wanted to add an account.
 */
function freeAccountSlot(platform: string): string {
  const auth = getWebAuth();
  for (const a of accountsOf(platform)) {
    if (a === "main") continue;
    if (auth[`${platform}#${a}`]?.ok !== true) return a;
  }
  return nextAccountSlot(platform);
}

/**
 * Pulls web chat for each platform, NON-interactively.
 *
 * Why non-interactive: `scanWeb` takes `onNeedLogin` to ASK and then carry on — fine for the CLI
 * (has a TTY), but over HTTP holding the request open while waiting for the user to sign in hangs the daemon.
 * So the callback is dropped here: `scanWeb` still OPENS the sign-in window and returns 'need-login', the UI reads
 * that line, shows a dialog, and clicking "continue" calls `/memory-scan-web?platform=…`.
 *
 * One broken platform must NOT drag the other down (fail-open, constitution article 9) — the error goes into the line of
 * that platform itself.
 */
/**
 * The Links table + RE-checks every web platform that has an open window.
 *
 * Why check here: the user signed in inside the claude window, but the app at that moment was only
 * watching the platform just CLICKED (chatgpt) ⇒ the claude row stayed at ⚠ even though sign-in had
 * finished (*"got into the web but the app never picked up the sign-in"*). Now every read of the table
 * asks all of them again — `probeOnly` so it does NOT open windows and pulls nothing; for a window that is not
 * alive the result of the previous check is kept.
 */
/**
 * SIGN-IN WATCH — the daemon is the receiver, not the UI (2026-08-28: once the sign-in on the Claude web is done, the daemon reports it and the app
 * receives it).
 *
 * Measured failure: `/connect` opened the window, returned `need-login` after ~73 s and then LET GO. The user signed in
 * (a backend probe afterwards saw `connected=true`), but no one PULLED and no one REPORTED — the store still had
 * 0 new claude-web sessions since 16/07, the "Add source" box stuck at "waiting…". Before, the watch lived in
 * the UI (`connPoll`), i.e. it only ran while the app window was open and only for 3 minutes; the `connPending` flag was not
 * set on the "Sign in" button path, so even when it saw the sign-in it did not pull.
 *
 * Now: after each `need-login`, the daemon probes that slot every 5 s for up to 15 minutes; once signed in ⇒ writes
 * `webAuth`, PULLS right away through the very window that is open (`scanWebPlatforms` — attach, no extra window
 * thanks to the ONE SLOT = ONE WINDOW rule), writes `webPull`, refreshes the dashboard. The UI only redraws from `/connections`.
 */
/** The page that shows a sign-in window the daemon just opened, when the user cannot see it on their screen (Docker). */
function signInView(web: { status?: string }[] | undefined): string | null {
  return web?.some((w) => w?.status === "need-login") ? loginViewUrl() : null;
}

const loginWatch = new Map<string, { since: number }>();
const LOGIN_WATCH_MS = 15 * 60_000;
const LOGIN_WATCH_EVERY_MS = 5_000;
function startLoginWatch(platform: string, account: string | undefined): void {
  const acct = account ?? "main";
  const lane = webLaneKey(platform, acct);
  if (loginWatch.has(lane)) return; // one watcher per slot
  loginWatch.set(lane, { since: Date.now() });
  const tick = async (): Promise<void> => {
    if (Date.now() - (loginWatch.get(lane)?.since ?? 0) > LOGIN_WATCH_MS) {
      loginWatch.delete(lane);
      return;
    }
    try {
      const probe = await scanWeb({ platform, account: acct, probeOnly: true });
      if (probe.status === "done") {
        setWebAuth(lane, true, probe.email ?? undefined);
        invalidateDashboard();
        loginWatch.delete(lane);
        const web = await scanWebPlatforms([platform], acct);
        const r = web[0];
        if (r) setWebPull(lane, { ok: r.status === "done", status: r.status, pulled: r.pulled, error: r.error });
        invalidateDashboard();
        // Step 2 of the sign-in loop: the "✓ Linked" page right inside the window just signed in.
        const q = new URLSearchParams({ platform, who: probe.email ?? "", pulled: String(r?.pulled ?? 0), total: String((r?.pulled ?? 0) + (r?.skipped ?? 0)) });
        void showLinkedPage(platform, acct, `http://127.0.0.1:${uiPort()}/linked?${q.toString()}`);
        return;
      }
    } catch {
      /* fail-open: a failed probe round retries on the next beat */
    }
    setTimeout(() => void tick(), LOGIN_WATCH_EVERY_MS).unref?.();
  };
  setTimeout(() => void tick(), LOGIN_WATCH_EVERY_MS).unref?.();
}

/** Last browser probe per web lane (`platform#account`) — see `probeDue` in connections.ts. (Distinct from PROBE_TTL_MS: that one is the Drive probe.) */
const lastProbeAt = new Map<string, number>();
const LANE_PROBE_TTL_MS = 10 * 60_000;

async function liveConnections(): Promise<ReturnType<typeof listConnections>> {
  // in a worker: it reads the browsers' cookie jars and every adapter's transcript folder (2.9-4.8 s on the event loop,
  // profiled 2026-10-23); only a worker that could not start falls back to here - never one that ran too long
  const w = await runInWorker<ReturnType<typeof listConnections>>("memory/connections.js", "listConnections", [], 120_000);
  const rows = w.ok ? w.value : w.timedOut ? [] : listConnections();
  for (const r of rows) if (r.kind === "web" && r.platform) r.watching = loginWatch.has(webLaneKey(r.platform, r.account ?? "main"));
  await Promise.all(
    rows.map(async (r) => {
      if (r.kind !== "web" || !r.platform || r.connected) return;
      const laneKey = webLaneKey(r.platform, r.account ?? "main");
      // 🔴 A SLOT NEVER CONNECTED ⇒ NO PROBE (2026-09-11: it connected by itself).
      // Probing is to RE-CHECK a session that once existed, not to go try a platform the user has never
      // chosen. And it is not harmless at all: `scanWebInner` creates the profile folder + `imports/` ON
      // its first line, so a "read-only" probe leaves a permanent footprint — and `platformsInUse()`
      // defines "platform in use" = HAS A FOLDER. So one probe self-promotes that platform to
      // in-use status, and the later combined scans take it in.
      // Measured 2026-09-11: after adding the two Microsoft Copilot platforms, opening the app once made `/connections`
      // spawn `browser/mscopilot` + `browser/m365copilot` + two imports folders right away — 24 seconds after
      // the daemon started, not one log line, no one clicked anything. Exactly what the comment on
      // `scanWebPlatforms` warned about: *"an empty profile left by a probe must NOT turn
      // into a sign-in invitation"* — that warning was right, it is just that no one blocked it HERE.
      if (!getWebAuth()[laneKey]) return;
      // One browser probe per lane per PROBE_TTL_MS, not one per Sources-panel load (measured
      // 2026-09-07: 29–30 s per load with one disconnected lane). The user's explicit "Link"
      // click goes through /connect, which never consults this memo.
      if (!probeDue(lastProbeAt.get(laneKey), Date.now(), LANE_PROBE_TTL_MS)) return;
      lastProbeAt.set(laneKey, Date.now());
      try {
        const probe = await scanWeb({ platform: r.platform, account: r.account, probeOnly: true });
        if (probe.status === "done") {
          setWebAuth(r.account && r.account !== "main" ? r.platform + "#" + r.account : r.platform, true, probe.email ?? undefined);
          r.connected = true;
          r.unknown = false;
          r.detail = "vừa kiểm xong";
          r.canBorrow = undefined;
        }
      } catch {
        /* fail-open: keep the saved state */
      }
    }),
  );
  return rows;
}

/** Last look per web lane from the Accounts page (`recheckSignedLanes`). */
const lastSignedLook = new Map<string, number>();
/**
 * The Accounts page's own look at its web rows (13/12: "almost every sign-in does not come back as signed in"): a lane the
 * page shows as not signed in whose jar now holds a session (a file read, no browser) is probed at once, at most once a
 * minute per lane, so a sign-in finished in a window that has since closed shows on the next load.
 */
async function recheckSignedLanes(): Promise<void> {
  let rows: ReturnType<typeof listConnections>;
  try { rows = listConnections(); } catch { return; }
  await Promise.all(rows.map(async (r) => {
    if (r.kind !== "web" || !r.platform || r.connected) return;
    const acct = r.account ?? "main", lane = webLaneKey(r.platform, acct);
    if (loginWatch.has(lane) || Date.now() - (lastSignedLook.get(lane) ?? 0) < 60_000) return;
    // a session in the jar, or a jar a window holds locked (null): look - an open window is read through itself
    if (jarHasSession(join(webProfileDir(r.platform, acct), "Default", "Network", "Cookies"), r.platform) === false) return;
    lastSignedLook.set(lane, Date.now());
    try {
      const probe = await scanWeb({ platform: r.platform, account: acct, probeOnly: true });
      if (probe.status === "done") { setWebAuth(lane, true, probe.email ?? undefined); invalidateDashboard(); }
    } catch { /* fail-open: the row keeps its state */ }
  }));
}

/**
 * Latest sync timestamp (max sync_state.updated_at) — Home "Last Sync". null if nothing has
 * synced yet or the table predates schema v13 (fail-open).
 *
 * 🔴 `updated_at` is TEXT holding an ISO string, NOT an epoch number. The old code read it as
 * `new Date(Number(r.t))` → `Number("2026-08-13T06:59:26.646Z")` is NaN → `.toISOString()` throws
 * → the catch swallowed it → null → the card read "never synced" while the very same payload
 * carried `drive.lastPushAt` from a minute earlier (measured 2026-08-13, reported by the user).
 *
 * Two things made it survive: the mismatch is invisible without looking at the schema, and the
 * fail-open catch — meant for "table doesn't exist yet" — quietly absorbed a plain type bug too.
 * A catch that cannot tell "nothing to report" from "I just crashed" turns a bug into a lie.
 *
 * MAX() over ISO-8601 text is still correct ordering (lexical = chronological). Numbers are
 * accepted too so a store written by an older build keeps working.
 */
export function parseSyncTimestamp(raw: string | number | null | undefined): string | null {
  if (raw === null || raw === undefined || raw === "") return null;
  const d = typeof raw === "number" || /^\d+$/.test(String(raw)) ? new Date(Number(raw)) : new Date(String(raw));
  return Number.isNaN(d.getTime()) ? null : d.toISOString();
}

// "Last Sync" reads exactly ONE source: the `drive:<host>` row that the Drive progress counting worker (`jobs/driveprogress.ts`) already uses —
// i.e. this machine's REAL sync round. See the call site in `dashboardMemory()`.
//
// The old version spawned its own query `SELECT MAX(updated_at) FROM sync_state` — MAX over the WHOLE table,
// so it also picked up rows that were NOT real syncs. Measured 2026-08-13: of 11 rows, 6 were
// `.tmp` rows left by tests (`timed.tmp` · `probe5.tmp` · `probe4.tmp` …) plus `keytest.enc`,
// `test.zemory.enc`, `cli-lean.enc`. Today the `drive:` row happened to be the newest so the number looked
// right — all it takes is one test run after a sync round for this cell to show the time of A TEST ROUND.
//
// This is the same disease as the "complete" cell before: TWO queries answering TWO different questions and both
// pouring into one cell. The cure is not to make the second query smarter, but to DROP it.

/**
 * Attaches attachment metadata to each row with an `id` — ONE query for the whole batch, not
 * one per row. Only metadata (sha/mime/bytes), WITHOUT the bytes: bytes go
 * separately through `/attachment?sha=` so the JSON payload does not swell with image size.
 * A row without attachments does NOT grow an `atts` key (keeps the old payload exactly as it was).
 */
function withAttachments<T extends { id: number }>(rows: T[]): Array<T | (T & { atts: AttachmentMeta[] })> {
  if (!rows.length) return rows;
  const map = attachmentsFor(rows.map((r) => r.id));
  return rows.map((r) => (map[r.id]?.length ? { ...r, atts: map[r.id] } : r));
}

/** Recent messages (newest first), scoped like recall — feeds the Recall default
 *  list so the panel is never empty (user 2026-07-23). Same row shape as recall. */
function queryRecentMessages(
  limit: number,
  o: { all?: boolean; project?: string; days?: number; role?: string; origin?: string; agent?: string; withAtt?: boolean },
): Array<{ id: number; role: unknown; project: unknown; source: unknown; sessionId: unknown; timestamp: unknown; snippet: string }> {
  const db = openMemory();
  try {
    const cond: string[] = [];
    const args: unknown[] = [];
    if (!o.all && o.project) {
      cond.push("lower(s.project_root) = lower(?)");
      args.push(o.project);
    }
    if (o.days && o.days > 0) {
      cond.push("m.timestamp >= ?");
      args.push(new Date(Date.now() - o.days * 86400000).toISOString());
    }
    if (o.role) {
      cond.push("m.role = ?");
      args.push(o.role);
    }
    if (o.origin) {
      cond.push("s.origin = ?");
      args.push(o.origin);
    }
    if (o.agent) {
      cond.push("s.source = ?");
      args.push(o.agent);
    }
    if (o.withAtt) cond.push("EXISTS (SELECT 1 FROM attachment_link al WHERE al.message_id = m.id)");
    const where = cond.length ? "WHERE " + cond.join(" AND ") : "";
    const rows = db
      .prepare(
        `SELECT m.id AS id, m.role AS role, m.content AS content, m.timestamp AS timestamp,
                s.project_root AS project, s.source AS source, s.id AS sessionId
           FROM messages m JOIN sessions s ON s.id = m.session_id
           ${where} ORDER BY m.id DESC LIMIT ?`,
      )
      .all(...args, limit) as Array<Record<string, unknown>>;
    return rows.map((r) => ({
      id: Number(r.id),
      role: r.role,
      project: r.project,
      source: r.source,
      sessionId: r.sessionId,
      timestamp: r.timestamp,
      snippet: String(r.content ?? "").replace(/\s+/g, " ").slice(0, 220),
    }));
  } finally {
    db.close();
  }
}

/** Last session per project (newest first) — Home "Recent Sessions". */
/** Deterministic insights (NO forecast/AI): daily message activity, agent mix,
 *  monthly growth, totals. All straight COUNT/SUM from the DB. */
function insightsData(days: number): unknown {
  const db = openMemory();
  try {
    const daily = db
      .prepare(
        `SELECT substr(timestamp, 1, 10) AS day, COUNT(*) AS messages
           FROM messages
          WHERE timestamp >= date('now', ?)
          GROUP BY day ORDER BY day`,
      )
      .all(`-${days} days`);
    const agents = db
      .prepare(
        `SELECT COALESCE(source, '(unknown)') AS source, COUNT(*) AS sessions,
                COALESCE(SUM(message_count), 0) AS messages
           FROM sessions GROUP BY source ORDER BY messages DESC LIMIT 12`,
      )
      .all();
    const monthly = db
      .prepare(
        `SELECT substr(COALESCE(ended_at, started_at), 1, 7) AS month,
                COUNT(*) AS sessions, COALESCE(SUM(message_count), 0) AS messages
           FROM sessions
          WHERE COALESCE(ended_at, started_at) <> ''
          GROUP BY month ORDER BY month`,
      )
      .all();
    // Which projects take up the most memory — straight COUNT/SUM, 0 inference (constitution article 12).
    const projects = db
      .prepare(
        `SELECT COALESCE(NULLIF(project_root, ''), '(không rõ)') AS project,
                COUNT(*) AS sessions, COALESCE(SUM(message_count), 0) AS messages
           FROM sessions GROUP BY project ORDER BY messages DESC LIMIT 8`,
      )
      .all();
    const totals = db
      .prepare(
        `SELECT (SELECT COUNT(*) FROM sessions) AS sessions,
                (SELECT COUNT(*) FROM messages) AS messages,
                (SELECT COUNT(*) FROM session_digest) AS digests`,
      )
      .get();
    return { daily, agents, monthly, projects, totals };
  } finally {
    db.close();
  }
}

/** List sessions (NOT project-deduped) for the Session Viewer screen, newest first. */
/**
 * Session list for the Recall › Sessions tab, FILTERED ON THE SERVER.
 *
 * Why not filter on the client: the list only loads the first 120 sessions while the DB has 1.206 —
 * client-side filtering searches 120/1.206 while the interface still talks as if it searched everything. Same
 * family of "a read-only surface saying wrong things" cured in F1. So it also returns `total` = the number of sessions that REALLY MATCH,
 * not the number of rows just returned.
 */
function querySessions(
  limit: number,
  offset = 0,
  o: { q?: string; days?: number; origin?: string; agent?: string; host?: string; withAtt?: boolean; light?: boolean } = {},
): { items: unknown[]; total: number } {
  const db = openMemory();
  try {
    // Image count PER SESSION, computed once: goes through `attachment_link` (the full mapping) then maps to
    // the message's session, NOT using `attachment.session_id` — that column only records the session of the
    // FIRST message carrying that content, so an image reused in another session would be undercounted.
    // `light` = without it: it reads every message that carries one (0.5 s, the daemon answers nobody meanwhile).
    const attRows = o.light ? [] : db
      .prepare(
        `SELECT m.session_id AS sid, count(DISTINCT al.attachment_id) AS n
           FROM attachment_link al JOIN messages m ON m.id = al.message_id
          GROUP BY m.session_id`,
      )
      .all() as { sid: string; n: number }[];
    const attBySession = new Map(attRows.map((r) => [r.sid, r.n]));

    const cond: string[] = [];
    const args: unknown[] = [];
    // Display titles the user gave (memory/retitle.ts) - a small table, overlaid on the rows and matched by the filter too.
    const shown = displayTitles(db);
    if (o.q) {
      const q = o.q.toLowerCase();
      const titled = [...shown].filter(([, t]) => t.toLowerCase().includes(q)).map(([id]) => id);
      const like = `%${q}%`;
      cond.push(
        `(lower(COALESCE(s.title,'')) LIKE ? OR lower(COALESCE(s.project_root,'')) LIKE ? OR lower(s.source) LIKE ?${titled.length ? ` OR s.id IN (${titled.map(() => "?").join(",")})` : ""})`,
      );
      args.push(like, like, like, ...titled);
    }
    if (o.days && o.days > 0) {
      cond.push("COALESCE(s.ended_at, s.started_at, '') >= ?");
      args.push(new Date(Date.now() - o.days * 86400000).toISOString());
    }
    if (o.origin) {
      cond.push("COALESCE(s.origin, 'local') = ?");
      args.push(o.origin);
    }
    if (o.agent) {
      cond.push("s.source = ?");
      args.push(o.agent);
    }
    if (o.host) {
      cond.push("s.host = ?");
      args.push(o.host);
    }
    if (o.withAtt) {
      // The list of sessions-with-images is small (measured: 73/1.206) ⇒ putting it straight into IN is much cheaper than
      // an EXISTS re-run for each session.
      const ids = [...attBySession.keys()];
      if (!ids.length) return { items: [], total: 0 };
      cond.push(`s.id IN (${ids.map(() => "?").join(",")})`);
      args.push(...ids);
    }
    const where = cond.length ? "WHERE " + cond.join(" AND ") : "";
    const total = (db.prepare(`SELECT count(*) AS n FROM sessions s ${where}`).get(...args) as { n: number }).n;
    const rows = db
      .prepare(
        `SELECT s.id AS sessionId, s.source AS source, s.origin AS origin, s.project_root AS project,
                s.title AS title, s.host AS host, s.message_count AS messages,
                s.started_at AS startedAt, s.ended_at AS endedAt
           FROM sessions s
           ${where}
          ORDER BY COALESCE(s.ended_at, s.started_at, '') DESC
          LIMIT ? OFFSET ?`,
      )
      .all(...args, limit, offset) as Array<Record<string, unknown>>;
    const items = rows.map((r) => {
      const n = attBySession.get(String(r.sessionId));
      const t = shown.get(String(r.sessionId));
      const row = t ? { ...r, title: t, sourceTitle: r.title } : r;
      return n ? { ...row, atts: n } : row;
    });
    return { items, total };
  } finally {
    db.close();
  }
}

function queryRecentSessions(limit: number): unknown[] {
  const db = openMemory();
  try {
    const shown = displayTitles(db);
    const rows = db
      .prepare(
        `SELECT s.id AS sessionId, s.source AS source, s.project_root AS project,
                s.title AS title, s.ended_at AS endedAt
           FROM sessions s
           JOIN (SELECT project_root, MAX(ended_at) AS m FROM sessions
                  WHERE project_root IS NOT NULL GROUP BY project_root) x
             ON s.project_root = x.project_root AND s.ended_at = x.m
          ORDER BY s.ended_at DESC LIMIT ?`,
      )
      .all(limit) as Array<Record<string, unknown>>;
    return rows.map((r) => {
      const t = shown.get(String(r.sessionId));
      return t ? { ...r, title: t } : r;
    });
  } finally {
    db.close();
  }
}

/** Read one harness doc for the viewer — AGENTS.md (root), docs/agent/* or
 *  docs/plan/* — path-guarded so a request can't escape the project docs. */
/** Exported so tests inspect EXACTLY the function that runs — these two surfaces broke at the PRESENTATION layer (empty file
 *  tree, every file "not found") so no gate caught it, and a test that copies the logic guards
 *  the copy rather than the real thing (audit lesson: the test suite was once anchored to a version already replaced). */
// `probeDriveForTest` points at the REAL MEASUREMENT (`probeDriveFs` — the count/stat logic has lived in driveprobe.ts since
// 2026-08-30); `probeDrive` in this file is now the CACHE layer + child process, whose first round deliberately returns
// "probing…", so a test counting bundles through it would measure the wrong layer.
export { probeDriveFs as probeDriveForTest } from "./jobs/driveprobe.js";
export { listHarnessFiles as listHarnessFilesForTest, readDoc as readProjectDocForTest };

function readDoc(projectRoot: string, rel: string): { ok: boolean; file: string; content: string } {
  const root = resolve(projectRoot);
  const notFound = { ok: false, file: rel, content: "(file not found — run zemory init/sync to create it)" };
  if (rel === "AGENTS.md") {
    try {
      return { ok: true, file: rel, content: readFileSync(resolve(root, "AGENTS.md"), "utf8") };
    } catch {
      return notFound;
    }
  }
  // ADAPT v2 · N2 — the harness home comes from the MARKER, not a hard-coded `docs/`. Before, this surface
  // read `docs/agent` hard-coded, so for a project that put its harness in `harness/` the UI's Harness tab
  // returned "(file not found — run zemory init/sync)" for EVERY file, i.e. inviting people to run exactly the
  // command that would scaffold into the team's `docs/`.
  const hp = harnessPathsAt(root);
  // `base` = the parent of the agent dir: the `plan/` branch is computed from it (the `docs/agent` ↔ `docs/plan`,
  // `harness/agent` ↔ `harness/plan` habit). The folder-escape check is still SHARED with
  // `resolveDocPath` — see `util/safe-path.ts` for why the two functions are not merged outright.
  const base = resolve(hp.agent, "..");
  const target = rel.startsWith("plan/") ? resolve(hp.plan, rel.slice("plan/".length)) : resolve(hp.agent, rel);
  if (!isWithinBase(base, target)) return { ok: false, file: rel, content: "invalid path" };
  try {
    return { ok: true, file: rel, content: readFileSync(target, "utf8") };
  } catch {
    return notFound;
  }
}

/** List a project's own harness docs (docs/agent/*.md · docs/plan/*.md) + whether
 *  a root AGENTS.md exists — feeds the per-project Harness tab's file tree. */
function listHarnessFiles(projectRoot: string): { hasAgents: boolean; agent: string[]; plan: string[] } {
  const root = resolve(projectRoot);
  const md = (dir: string): string[] => {
    try {
      return readdirSync(dir)
        .filter((f) => f.endsWith(".md"))
        .sort();
    } catch {
      return [];
    }
  };
  const hp = harnessPathsAt(root);
  return {
    hasAgents: existsSync(resolve(root, "AGENTS.md")),
    agent: md(hp.agent),
    plan: md(hp.plan),
  };
}

// Same folder captured with a different drive-letter case (d:\ vs D:\) is ONE
// project — Windows paths are case-insensitive. recall already matches
// case-insensitively (search.ts), but the coverage view grouped by the RAW
// project_root and so split the same repo into two rows (user 2026-07-21). Group
// by a canonical form (uppercased drive letter) instead. This is a READ-time
// normalization — the stored session rows keep their captured cwd (constitution article 3).
const CANON_ROOT =
  "CASE WHEN substr(project_root,2,1)=':' THEN upper(substr(project_root,1,1))||substr(project_root,2) ELSE project_root END";

function captureCoverage(limit = 10): {
  stores: { source: string; root: string; foundAt: string | null }[];
  /** `sources` = the sources contributing sessions (e.g. `claude-code` · `chatgpt-web`) — so the "not linked" list can tell real REPOS
   *  (local agents) from PROJECT NAMES on the web (ChatGPT/Claude projects), which have no folder to Add (user 2026-08-29). */
  projects: { host: string; path: string; sessions: number; messages: number; agents: number; sources?: string; last: string | null; profile: "app" | "non-app" | null; adapt?: boolean; gone?: boolean; ignored?: boolean }[];
  totals: { stores: number; projectFolders: number };
  /** THIS machine's hostname — lets the UI mark the local group and split
   *  linked (registry) projects from merely-scanned ones (user 2026-07-21). */
  localHost: string;
} {
  const db = openMemory();
  try {
    const stores = db
      .prepare(
        `SELECT source, store_root AS root, found_at AS foundAt
           FROM known_stores
          ORDER BY COALESCE(found_at, '') DESC, source ASC, store_root ASC
          LIMIT ?`,
      )
      .all(limit) as ReturnType<typeof captureCoverage>["stores"];
    // One layer up: group by MACHINE (host) as well as canonical project, so the
    // Projects tab shows each machine and the repos worked on it (user 2026-07-21).
    const localHost = hostname();
    const ignored = new Set(getIgnoredRoots().map((r) => r.toLowerCase()));
    const projects = (
      db
        .prepare(
          `SELECT COALESCE(host, '(unknown)') AS host,
                ${CANON_ROOT} AS path,
                COUNT(*) AS sessions,
                COALESCE(SUM(message_count), 0) AS messages,
                COUNT(DISTINCT source) AS agents,
                GROUP_CONCAT(DISTINCT source) AS sources,
                MAX(COALESCE(ended_at, started_at, '')) AS last
           FROM sessions
          WHERE project_root IS NOT NULL AND project_root <> ''
          GROUP BY host, ${CANON_ROOT}
          ORDER BY host ASC, last DESC
          LIMIT 400`,
        )
        .all() as Omit<ReturnType<typeof captureCoverage>["projects"][number], "profile">[]
    ).map((p) => ({
      // Real profile only when the repo is on THIS machine and actually has a
      // harness to read — otherwise null (cross-machine / not-set-up projects
      // are genuinely unknowable; the UI hides the badge instead of guessing).
      ...p,
      profile: p.host === localHost && isConnected(p.path) ? projectProfile(p.path) : null,
      // A SECOND axis, not merged into `profile`: an ADAPT-layout repo still has its own app/non-app profile.
      adapt: p.host === localHost && isConnected(p.path) ? projectIsAdapt(p.path) : false,
      // `gone` = the folder no longer exists on THIS MACHINE (only measurable for local hosts). The UI groups these roots into
      // a "lost folders" group instead of mixing them with live repos (user 2026-08-29: the Clean button "does nothing").
      ...(p.host === localHost && /^[A-Za-z]:[\\/]/.test(String(p.path)) ? { gone: !existsSync(String(p.path)) } : {}),
      // `ignored` = the user said to ignore it (the picker hides it, the "Ignored" group keeps the way to bring it back).
      ...(ignored.has(String(p.path).toLowerCase()) ? { ignored: true } : {}),
    }));
    const totals = db
      .prepare(
        `SELECT
           (SELECT COUNT(*) FROM known_stores) AS stores,
           (SELECT COUNT(DISTINCT ${CANON_ROOT})
              FROM sessions
             WHERE project_root IS NOT NULL AND project_root <> '') AS projectFolders`,
      )
      .get() as ReturnType<typeof captureCoverage>["totals"];
    return { stores, projects, totals, localHost };
  } finally {
    db.close();
  }
}

// ── Dashboard caching ────────────────────────────────────────────────────────
// The UI polls /memory-status, but every field it shows is a whole-DB
// aggregate: on a 595MB memory one pass costs ~4s of SYNCHRONOUS SQLite work, and
// Node is single-threaded — while it runs, every click, tab switch and search
// waits behind it. Polled every 2.5s that meant the server never caught up (the
// "the app is very laggy" report, 2026-07-20). Two TTLs, because the numbers move at very
// different speeds; a scan/sync/relocate busts the cache explicitly.
// Must exceed the client poll period (30s) so consecutive polls HIT the cache
// instead of each one triggering a recompute (poll 30s > old TTL 15s meant the
// cache was always expired at poll time — it never protected the poll it existed
// for). Staleness is bounded and safe: scan/sync/relocate invalidate explicitly,
// and the refresh button forces ?fresh=1.
const DASH_TTL_MS = 60_000;
/** Full-table scans (token sum, embed backlog) — barely move between scans. */
const HEAVY_TTL_MS = 300_000;

let dashCache: { at: number; value: Record<string, unknown>; ttl?: number } | null = null;
let heavyCache: {
  at: number;
  value: { tokensEst: number; count: number; remaining: number; covered: number; embeddable: number; outOfScope: number };
} | null = null;

/** Where `heavyCache` is preserved across restarts. A purely DERIVED layer (constitution article 3) — can be deleted any time. */
function heavyCacheFile(): string {
  return join(currentMemoryDir(), "dash-stats.json");
}

/**
 * PRESERVES THE FIGURES TABLE ACROSS RESTARTS — because `heavyCache` only lives in the daemon's RAM.
 *
 * 🔴 Why (measured 2026-09-10): a restart wipes the cache, so the FIRST `/memory-status` after each
 * restart pays the whole full-table-scan bill — **66.8 s** even after merging into a single scan
 * (152–181 s before the merge). And "just opened the app" is exactly when the user looks at the figures. The second
 * round took only 203 ms, i.e. this cost lands entirely on the first impression.
 *
 * The "if there is an old number return it at once, recompute in a child behind" mechanism ALREADY EXISTS in `heavyStatsAsync` — this
 * only gives it a starting point instead of starting from empty. No other behaviour changes: numbers loaded from disk
 * go down the existing "cache expired" branch, so they are always refreshed in the background on the very first round.
 *
 * NOT a source of truth (constitution article 3): broken/missing/old file ⇒ silently skipped, recomputed as before
 * (constitution article 9). And `at` is preserved too so `statsAt` on the payload says EXACTLY when these numbers were measured — showing old
 * numbers while hiding their age is exactly what constitution article 12 forbids.
 */
/**
 * Reads the disk ONLY ONCE per process — and this is the core of the design, not a minor optimisation.
 *
 * 🔴 The first version had `invalidateDashboard()` DELETE the file, and it neutralised the preservation layer: that function runs after every
 * scan/sync round, so the just-written preserved copy was deleted at once — measured, the first-round-after-restart was still
 * **54.6 s** just as if unpatched. (The gate I wrote then even REQUIRED an `rmSync` — i.e. it asserted
 * exactly the bug; fixed.)
 *
 * Now: the disk is only read on the process's FIRST heavy round, exactly where it is worth it. From then on RAM
 * is the truth, so `invalidateDashboard()` and `?fresh=1` keep EXACTLY the old behaviour (null ⇒ recompute), and
 * there is no path for a number already declared invalid to come back within the same session.
 * The copy on disk is still overwritten after every computation, so it is always this machine's LATEST measurement.
 */
let heavyDiskLoaded = false;

function loadHeavyCache(): void {
  if (heavyCache || heavyDiskLoaded) return;
  heavyDiskLoaded = true;
  try {
    const raw = JSON.parse(readFileSync(heavyCacheFile(), "utf8")) as { at?: number; value?: unknown };
    const v = raw.value as { tokensEst: number; count: number; remaining: number; covered: number; embeddable: number; outOfScope: number };
    if (typeof raw.at === "number" && v && typeof v.tokensEst === "number" && typeof v.count === "number") {
      heavyCache = { at: raw.at, value: v };
    }
  } catch {
    /* missing / broken ⇒ recompute as before (constitution article 9) */
  }
}

/** Written along with every change of `heavyCache`. Best-effort: on failure this session still runs, only the preservation layer is lost. */
function saveHeavyCache(): void {
  if (!heavyCache) return;
  try {
    writeJsonAtomic(heavyCacheFile(), heavyCache);
  } catch {
    /* preservation is a convenience, not an obligation */
  }
}

/** Drop cached stats after anything that actually changes the memory. */
function invalidateDashboard(): void {
  dashCache = null;
  // Mark the heavy numbers old, never drop them: this runs after EVERY scan/sync - on a busy machine after every turn -
  // and a dropped cache made the next /memory-status wait for a full recount (measured 2026-11-19: heavy 57-157 s, the
  // project cards held behind it). Old numbers now, the recount in the background (heavyStatsAsync).
  if (heavyCache) heavyCache.at = 0;
  markConnectionsStale();
  // The copy on disk is not deleted either: this runs after every scan/sync, so deleting it would delete what was just
  // written and the copy would never live to the next start (measured: still 54.6 s, as if unfixed). The stale mark
  // above is enough for the next call to recount - `loadHeavyCache()` reads the disk once per process (heavyDiskLoaded).
}

/**
 * Drop ONLY the light snapshot, keeping the expensive full-table scans (heavyCache).
 * Use after a change that alters cheap fields (scope tree / exclude rules) but not
 * message/vector counts — the next /memory-status reflects it in ~40ms instead of
 * paying the ~1s heavy recompute.
 */
function invalidateDashboardSoft(): void {
  dashCache = null;
}

/**
 * The expensive aggregates, behind their own long TTL.
 *
 * `vectorCoverage()` belongs HERE, not in the caller: measured 2026-08-13 it costs ~1.4s (same
 * order as the other two full scans) but used to run on every `dashCache` miss — i.e. every 60s
 * instead of every 300s, for a number that moves just as slowly as its neighbours. That was most
 * of the "/memory-status takes seconds" report: one uncached scan hidden among cached ones.
 */
function heavyStatsSync(): {
  tokensEst: number;
  count: number;
  remaining: number;
  covered: number;
  embeddable: number;
  outOfScope: number;
} {
  const now = Date.now();
  loadHeavyCache();
  if (heavyCache && now - heavyCache.at < HEAVY_TTL_MS) return heavyCache.value;
  // ONE SCAN for all five numbers (`memoryStats`, 2026-09-10) — before it was FOUR separate walks
  // over the same 3 GB `messages` table: `SUM(LENGTH(content))` 22.8 s · `vectorCoverage` 48.7 s
  // · `vectorRemaining` 38.2 s · `vectorOutOfScope` 18.8 s = **129 s of the total 137 s** of
  // `/memory-status`. The semantics of each number are kept intact and cross-checked to match — see `memoryStats()`.
  //
  // `tokensEst` is still a REAL number (how much text the store holds ≈ chars/4), NOT a boast
  // "saved N" which constitution article 12 forbids — capture costs no tokens (the hook reads the transcript file).
  let tokensEst = 0;
  let count = 0;
  let remaining = 0;
  let covered = 0;
  let embeddable = 0;
  // MESSAGES DELIBERATELY LEFT OUT OF EMBEDDING SCOPE — must be measured IN THE SAME PLACE as coverage (the same scan, so
  // the two numbers never fall out of step again; before they only shared a TTL).
  let outOfScope = 0;
  try {
    const s = memoryStats();
    tokensEst = Math.round(s.chars / 4);
    embeddable = s.embeddable;
    covered = s.covered;
    remaining = s.remaining;
    outOfScope = s.outOfScope;
  } catch {
    /* vector lane is optional — fail open (constitution article 9) */
  }
  try {
    count = vectorCount();
  } catch {
    /* counting rows in vec_chunks is a DIFFERENT table that fails on its own — it does not drag the four numbers above down with it */
  }
  const value = { tokensEst, count, remaining, covered, embeddable, outOfScope };
  // STAMPED AT FINISH, not at START (patched 2026-09-02) — see the comment block at `dashCache`.
  heavyCache = { at: Date.now(), value };
  saveHeavyCache();
  return value;
}

/**
 * Gets the four heavy numbers WITHOUT locking the daemon's event loop.
 *
 * The synchronous version above took **16.7 seconds** on a cold round (measured 2026-08-23, store of 284k messages) — and during those 16.7
 * seconds every other endpoint froze, so the rail chip hung at "…" looking switched off. Now:
 *   · within the TTL ⇒ return the cache, just as before;
 *   · expired but an old number EXISTS ⇒ **return the old number AT ONCE**, recompute in a child process behind;
 *   · no number yet (the first cold round) ⇒ wait for the child, but the event loop stays free for other requests.
 * Exactly one computation runs at a time (`heavyInFlight`) — two simultaneous requests must not
 * spawn two full-table scans.
 *
 * `dashCache` (60 s) still sits above, so the everyday path does not touch this.
 */
let heavyInFlight: Promise<HeavyStats | null> | null = null;
async function heavyStatsAsync(): Promise<{ tokensEst: number; count: number; remaining: number; covered: number; embeddable: number; outOfScope: number }> {
  const now = Date.now();
  loadHeavyCache();
  if (heavyCache && now - heavyCache.at < HEAVY_TTL_MS) return heavyCache.value;
  if (!heavyInFlight) {
    heavyInFlight = heavyStatsChild().finally(() => {
      heavyInFlight = null;
    });
  }
  const pending = heavyInFlight;
  // If there is an old number, do NOT wait: heavy numbers change very slowly, and a slightly old table beats a frozen interface.
  if (heavyCache) {
    void pending.then((v) => {
      if (v) { heavyCache = { at: Date.now(), value: v }; saveHeavyCache(); }
    });
    return heavyCache.value;
  }
  const v = await pending;
  if (v) {
    heavyCache = { at: Date.now(), value: v };
    saveHeavyCache();
    return v;
  }
  // Child broken ⇒ fall back to the synchronous path (fail-open, constitution article 9): better slow for one round than return empty.
  return heavyStatsSync();
}

/**
 * SWITCHES the user flips — read FRESH, never through the cache.
 *
 * 🔴 Why separate from the payload (measured 2026-09-10): these four flags are `config.json`, read in ~0 ms, but
 * they were riding along in the app's HEAVIEST package. Two measured consequences, both showing up as *"flipped
 * it and it didn't save"*:
 * · **Cold round 152.253 ms** on this store ⇒ for 2.5 minutes after opening the app, `Z.mem` is still empty so
 *   the Features screen draws Hybrid = Off even though `config.json` says `true`. Same disease as the VI/EN button patched in
 *   `[2026-09-10e]` — that time only `lang` moved to `/ping`, the other three flags were forgotten.
 * · **`dashCache` (TTL 60 s) froze the flags too**, and `/set-hybrid` does not clear the cache ⇒ a
 *   payload cast before the click still carries the OLD state and draws over the button just flipped.
 *
 * Spread onto the cached row on EVERY return path, so however old the package is, the flags are the current truth.
 * The same set goes with `/ping` so the surface lights up correctly on the very first draw.
 */
function liveFlags(): Record<string, unknown> {
  return {
    hybrid: getHybridSetting(),
    rerank: getRerankSetting(),
    pathsWatch: getPathsWatch(),
    chatLive: getChatLive(),
    agentOpens: getAgentOpens(),
    scope: getScopeSetting(),
    lang: getLang(),
  };
}

let dashRevalidating = false;
async function dashboardMemory(opts: { fresh?: boolean; revalidate?: boolean } = {}): Promise<unknown> {
  const now = Date.now();
  // Stale-while-revalidate (user 26/11: a window opened again "keeps running again"): any cached payload is answered at once; a
  // stale one is computed again after this answer, never in front of it. Only `fresh` (the user's refresh) waits.
  if (!opts.fresh && !opts.revalidate && dashCache) {
    if (now - dashCache.at >= (dashCache.ttl ?? DASH_TTL_MS) && !dashRevalidating) {
      dashRevalidating = true;
      setImmediate(() => {
        dashboardMemory({ revalidate: true }).catch(() => {}).finally(() => (dashRevalidating = false));
      });
    }
    return { ...dashCache.value, ...liveFlags(), cached: true, cachedAgeMs: now - dashCache.at };
  }
  if (opts.fresh) invalidateDashboard();
  // Measure EACH part: SQLite here runs SYNCHRONOUSLY, so every millisecond in the synchronous part stalls the whole daemon
  // (measured 25/09: one recomputation blocked /ping for 6.3 s; once the daemon went silent for 213 s, root cause unknown).
  const lap: Array<[string, number]> = [];
  let t0 = performance.now();
  const mark = (k: string): void => {
    const t1 = performance.now();
    lap.push([k, t1 - t0]);
    t0 = t1;
  };
  const summary = memorySummary();
  mark("summary");
  const info = memoryInfo();
  mark("info");
  const heavy = await heavyStatsAsync();
  mark("heavy");
  let vectors: { count: number; remaining: number; coverage: number | null; dims: string; outOfScope: number; error?: string };
  try {
    let dimsLabel = "";
    try {
      dimsLabel = vectorIndexInfo().dims + "d"; // REAL index dim (256d after plan-12 rebuild), not a hardcode
    } catch {
      /* vec module not loadable → leave blank */
    }
    // COVERAGE comes from `vectorCoverage()` — messages-WITH-a-vector / embeddable messages.
    // The old formula `vectorCount / messages` gave **114.6%** on the real DB (against constitution article 12):
    // the numerator counted the CHUNKS of long messages, while the denominator included tool messages that are not
    // in embedding scope. See the full note at `vectors.ts vectorCoverage()`.
    // Exactly the same number as before, only WHERE it is computed changed: now in `heavyStats()` (TTL 300s).
    vectors = {
      count: heavy.count,
      remaining: heavy.remaining,
      coverage: heavy.embeddable ? Number(((heavy.covered / heavy.embeddable) * 100).toFixed(1)) : null,
      dims: dimsLabel,
      // 🔴 `coverage 100% · remaining 0` ON ITS OWN IS A LYING NUMBER (audit 2026-09-03).
      // `vectorRemaining()` counts with THE VERY filter used to pick messages, so what lies out of scope
      // does not appear in any number — measured on the real store: **23.221 messages** without a
      // vector (7.0% of the store) while the surface still showed `remaining 0 · coverage 100%`. `vectorOutOfScope()`
      // was written PRECISELY to cure that back on 12/08 and its test asserts *"must be VISIBLE"* —
      // but it never had a caller outside the test, so that number never reached any surface.
      // Only with the two numbers side by side can "deliberately left out" be told apart from "not done yet".
      outOfScope: heavy.outOfScope,
    };
  } catch (error) {
    vectors = {
      count: 0,
      remaining: 0,
      coverage: null,
      dims: "unknown",
      outOfScope: 0,
      error: error instanceof Error ? error.message : "vector status unavailable",
    };
  }
  const tokensEst = heavy.tokensEst;
  // ONE call, used for BOTH cells: the Drive panel and the "Last Sync" cell. Before, `lastSync` went through
  // a separate query (MAX over the whole `sync_state` table) so the two cells could state two different times for
  // the same event — see the comment at `parseSyncTimestamp()`.
  const drive = await driveSummary();
  mark("drive");
  const coverageNow = captureCoverage();
  mark("coverage");
  const scopeNow = safeScopeTree();
  mark("scope");
  const total = lap.reduce((s, [, ms]) => s + ms, 0);
  if (total > 1000) daemonLog(`[dashboard] tính lại mất ${(total / 1000).toFixed(1)} s — ${lap.map(([k, ms]) => `${k} ${Math.round(ms)}`).join(" · ")} (ms)`);

  const payload = {
    ...summary,
    info,
    sizeKB: info.sizeKB,
    vectors,
    tokensEst,
    coverage: coverageNow,
    // The MEASURED cost of USING the memory (not a counterfactual "saved" number,
    // which constitution article 12 forbids): a default recall injects at most
    // DEFAULT_SEARCH_LIMIT hits × SNIPPET_MAX_CHARS chars of snippet ≈ tokens/4.
    // Full message text is opened on demand (progressive disclosure, constitution article 8).
    recall: {
      hits: DEFAULT_SEARCH_LIMIT,
      snippetChars: SNIPPET_MAX_CHARS,
      tokensApprox: Math.round((DEFAULT_SEARCH_LIMIT * SNIPPET_MAX_CHARS) / 4),
    },
    ...liveFlags(),
    scopeTree: scopeNow,
    scopeExcluded: getScopeExclude().length,
    scopeRules: getScopeExclude(),
    drive,
    // This machine's REAL SYNC time (the `drive:<host>` row), normalized to ISO.
    lastSync: parseSyncTimestamp(drive.lastPushAt),
    storage: safeStorage(),
    // `lang` is NOT repeated here — it is in `liveFlags()` above (one place declares, one place reads).
    // The REAL AGE of the heavy-number block (tokens · vector · coverage). Separate from `generatedAt` because the two
    // times differ: the package is cast NOW, but the four heavy numbers may be the preserved copy from the previous run
    // (see `loadHeavyCache`). A single time would make the reader think the heavy numbers were just measured too (constitution article 12).
    statsAt: heavyCache ? new Date(heavyCache.at).toISOString() : null,
    generatedAt: new Date().toISOString(),
  };
  // 🔴 STAMPED AT FINISH, NOT AT START (patched 2026-09-02, measured).
  //
  // `now` at the top of the function is the REQUEST ARRIVAL time. Stamping with it makes a computation longer than the TTL produce
  // a cache row **already expired the moment it is written** ⇒ the next round recomputes ⇒ the cache DIES exactly on
  // the stores it exists to protect. Measured on a real 2.732 MB store: `/memory-status` cold round
  // **74 s** (DASH_TTL_MS is only 60 s), and the round RIGHT AFTER was still **9.5 s** instead of the ~40 ms the comment
  // above promises — i.e. the elaborate optimisation chain here was neutralised by a single word.
  // Real consequence, which bit in the 2026-09-02 session: those 74 s blocked the event loop so `/connections` called
  // right after the daemon started **timed out twice** (45 s then 240 s).
  // Internal evidence that this was an OVERSIGHT, not intent: the async branch in `heavyStatsAsync` already used
  // `Date.now()` at completion before (two places), only these two synchronous paths still used the arrival time.
  // built on old heavy numbers (their recount is running): hold it 5 s, not the full TTL, so the fresh ones show soon
  const heavyOld = !heavyCache || Date.now() - heavyCache.at >= HEAVY_TTL_MS;
  dashCache = { at: Date.now(), value: payload, ttl: heavyOld ? 5_000 : DASH_TTL_MS };
  return { ...payload, cached: false, cachedAgeMs: 0 };
}

/** Provenance tree for the Global-memory panel; fail-open to empty on any error. */
function safeScopeTree(): unknown {
  try {
    return scopeTree();
  } catch {
    return [];
  }
}

/** Where the memory DB lives (for the UI "storage folder" control). */
function safeStorage(): unknown {
  try {
    return storageInfo();
  } catch {
    return null;
  }
}

function resolveBrowser(): string | null {
  if (process.platform === "win32") {
    const fixed = [
      "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe",
      "C:/Program Files/Google/Chrome/Application/chrome.exe",
    ];
    return onPath("msedge") ?? onPath("chrome") ?? fixed.find(existsSync) ?? null;
  }
  if (process.platform === "darwin") {
    const mac = "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
    return existsSync(mac) ? mac : null;
  }
  return onPath("google-chrome") ?? onPath("chromium") ?? onPath("microsoft-edge");
}

/** File recording the cockpit browser window's pid — one window per machine. */
function windowPidFile(): string {
  return join(currentMemoryDir(), "cockpit", "window.pid");
}

/**
 * Close the window a PREVIOUS `zemory ui` opened, so a new open REPLACES it
 * instead of piling up (a new one closes the old one, with no pile of ghost icons).
 * The pid file records `pid|imageName`; the kill is FILTERED by that image so a
 * REUSED pid (the file survives manual window closes and reboots) can never
 * take down an unrelated process (audit 2026-07-21).
 */
// The code graph's disk half (memory/graph/graph-disk.ts) runs in a worker; the daemon keeps the last build per root and
// its source signature, and one build per root at a time (two tabs asking at once share it).
const graphPartsCache = new Map<string, CodeGraphParts>();
const graphPartsInflight = new Map<string, Promise<CodeGraphParts | null>>();
async function codeGraphParts(root: string): Promise<CodeGraphParts | null> {
  const running = graphPartsInflight.get(root);
  if (running) return running;
  const p = (async (): Promise<CodeGraphParts | null> => {
    const known = graphPartsCache.get(root);
    const w = await runInWorker<{ same: true; sig: string } | ({ same: false } & CodeGraphParts)>("memory/graph/graph-disk.js", "codeGraphDisk", [root, known?.sig ?? null], 600_000);
    if (!w.ok) return known ?? null;
    if (w.value.same) return known ?? null;
    const { same: _same, ...parts } = w.value; // eslint-disable-line @typescript-eslint/no-unused-vars
    graphPartsCache.set(root, parts);
    return parts;
  })().finally(() => graphPartsInflight.delete(root));
  graphPartsInflight.set(root, p);
  return p;
}

function closePrevWindow(): void {
  try {
    const f = windowPidFile();
    if (!existsSync(f)) return;
    const [pidRaw, image = "", title = ""] = readFileSync(f, "utf8").trim().split("|");
    const pid = Number(pidRaw);
    rmSync(f, { force: true });
    if (!Number.isInteger(pid) || pid <= 0) return;
    if (process.platform === "win32") {
      // /T also ends the render/gpu children; the IMAGENAME filter makes a
      // reused pid a no-op instead of a kill.
      const args = ["/F", "/T", "/FI", `PID eq ${pid}`];
      if (image) args.push("/FI", `IMAGENAME eq ${image}`);
      // A node.exe native-window helper shares the daemon's image; the window TITLE
      // makes a reused pid a no-op instead of killing the daemon (it has no window).
      if (title) args.push("/FI", `WINDOWTITLE eq ${title}`);
      try {
        spawn("taskkill", args, { stdio: "ignore", windowsHide: true }).unref();
      } catch {
        /* already gone */
      }
    } else {
      // POSIX: verify the process name still matches before signalling.
      try {
        const comm = execFileSync("ps", ["-o", "comm=", "-p", String(pid)], { windowsHide: true, encoding: "utf8" }).trim();
        if (!image || comm.includes(image.replace(/\.exe$/i, ""))) process.kill(pid);
      } catch {
        /* already gone / ps unavailable */
      }
    }
  } catch {
    /* best-effort — never block opening the new window */
  }
}

/** Window frame flags for this launch — same place as before, same size as before, and maximized stays maximized. */
function windowArgs(): string[] {
  const b = getWindowBox();
  if (!b) return ["--window-size=1320,920"];
  // Maximized: NO --window-size, because the size when maximized is the operating system's business; passing both
  // makes the browser open at that size and then maximize, a visible jolt.
  if (b.max) return ["--start-maximized"];
  return [`--window-position=${b.x},${b.y}`, `--window-size=${b.w},${b.h}`];
}

/** The machine's disk drives — cached copy. Probed in a CHILD PROCESS because `statfs` on a hung cloud drive just sits there
 *  (see `jobs/diskprobe.ts`). Changes very slowly so it is only re-probed every 10 minutes. */
let diskCache: { at: number; v: DiskInfo[] } | null = null;
let diskInFlight = false;
const DISK_TTL_MS = 600_000;

function diskprobeEntry(): string {
  return fileURLToPath(new URL("./jobs/diskprobe.js", import.meta.url));
}

function kickDiskProbe(): void {
  if (diskInFlight) return;
  diskInFlight = true;
  execFile(runtimeOutsideDist("probe"), [diskprobeEntry()], { timeout: PROBE_TIMEOUT_MS, windowsHide: true }, (err, stdout) => {
    diskInFlight = false;
    if (err) return;   // drive hung ⇒ child killed ⇒ KEEP the old copy, do not replace it with an empty list
    try {
      diskCache = { at: Date.now(), v: JSON.parse(String(stdout)) as DiskInfo[] };
    } catch {
      /* broken stdout — keep the old copy */
    }
  });
}

function disksNow(fresh = false): DiskInfo[] {
  // `fresh` = the "Rescan" click. It must probe NOW and WAIT, just like Drive's Link click: dropping the cache and
  // returning while the child is still running hands the surface an EMPTY list — the "rescan" button turned out to wipe
  // the table (measured 2026-09-17: 3 drives → 0 drives right after the click). Blocks WITH A CAP, not forever.
  if (fresh) {
    try {
      const out = execFileSync(runtimeOutsideDist("probe"), [diskprobeEntry()], { timeout: PROBE_TIMEOUT_MS, windowsHide: true, encoding: "utf8" });
      diskCache = { at: Date.now(), v: JSON.parse(String(out)) as DiskInfo[] };
    } catch {
      /* drive hung / child dead ⇒ KEEP the old cached copy, better old numbers than an empty table */
    }
    return diskCache?.v ?? [];
  }
  if (!diskCache || Date.now() - diskCache.at > DISK_TTL_MS) kickDiskProbe();
  return diskCache?.v ?? [];
}

/** Fallback: open the cockpit in an msedge/chrome --app window (browser icon). */
function openWindowMsedge(url: string): void {
  const browser = resolveBrowser();
  if (!browser) {
    console.log(`  (no Chrome/Edge found - open ${url} manually)`);
    return;
  }
  // A dedicated profile dir forces a SEPARATE browser instance so the --app window
  // actually opens even when Edge/Chrome is already running.
  const profileDir = join(currentMemoryDir(), "cockpit", "browser");
  try {
    mkdirSync(profileDir, { recursive: true });
  } catch {
    /* ignore */
  }
  const child = spawn(
    browser,
    [
      `--app=${url}`,
      `--user-data-dir=${profileDir}`,
      "--no-first-run",
      "--no-default-browser-check",
      // The window frame from last time. If there is none, use the default as before.
      //
      // Why pass flags instead of leaving it to the browser to remember: the old version passed a HARD-CODED
      // `--window-size=1320,920` on every launch, i.e. even if it remembered it got overridden. And the MAXIMIZED state
      // cannot be expressed as a size — maximized is a state of its own, so it has its own flag.
      ...windowArgs(),
    ],
    // windowsHide: the browser opens its own GUI window; this flag only stops Node from attaching an extra
    // console — one that, closed by mistake, kills the process (`plan/24 §10.1`).
    { detached: true, stdio: "ignore", windowsHide: true },
  );
  child.on("error", () => console.log(`  (couldn't launch window - open ${url} manually)`));
  try {
    writeFileSync(windowPidFile(), `${child.pid ?? ""}|${basename(browser)}`);
  } catch {
    /* ignore */
  }
  child.unref();
}

/** Compiled native-window helper (dist/platform/window.js) + its app icon. */
function nativeWindowScript(): string {
  return join(dirname(fileURLToPath(import.meta.url)), "platform", "window.js");
}
function appIcon(): string {
  return join(dirname(fileURLToPath(import.meta.url)), "..", "backend", "resources", "packaging", "zemory.ico");
}

/**
 * Open the cockpit window. Prefers a NATIVE webview window that owns the Zemory
 * icon (taskbar shows Z, not the browser); falls back to `msedge --app` if the
 * native helper can't start — no prebuilt binary / no WebView2 (constitution article 9).
 */
function openWindow(url: string, why = "?"): void {
  // Every open is logged with its CAUSE (boot · tray): a window popping over the user's screen several times a second
  // at daemon restart (2026-10-07) left no trace — the helper's stderr went to "ignore" and nothing said who opened it.
  daemonLog(`[window] open (${why})`);
  closePrevWindow();
  const script = nativeWindowScript();
  if (!existsSync(script)) {
    openWindowMsedge(url);
    return;
  }
  // The LOG path goes along: the window writes its own name into it and closes the old windows still listed in the log (see
  // `platform/window.ts` §ONE APP = ONE WINDOW). Before, only THIS PLACE wrote the log, so a window opened through
  // another path was not recorded ⇒ the next launch did not know to close it, and the user saw two windows.
  let errFd: number | "ignore" = "ignore";
  try {
    errFd = openSync(join(logsDir(), "window.log"), "a");
  } catch {
    /* no log file — the window still opens */
  }
  const child = spawn(process.execPath, [script, url, appIcon(), windowPidFile()], {
    detached: true,
    stdio: ["ignore", "ignore", errFd],
    windowsHide: true,
    env: {
      ...process.env,
      WEBVIEW2_USER_DATA_FOLDER: join(currentMemoryDir(), "cockpit", "webview"),
      ZEMORY_WINDOW_PID: windowPidFile(),
    },
  });
  let settled = false;
  const fallback = (): void => {
    if (settled) return;
    settled = true;
    openWindowMsedge(url);
  };
  child.on("error", fallback);
  // The helper exits fast & non-zero when the native window can't be created; if it
  // survives the grace window, the window is up.
  const onExit = (code: number | null): void => {
    daemonLog(`[window] helper pid ${child.pid ?? "?"} exited code ${code} within the 2.5 s grace`);
    clearTimeout(grace);
    if (code !== 0) fallback();
  };
  const grace = setTimeout(() => {
    settled = true;
    child.removeListener("exit", onExit);
  }, 2500);
  child.once("exit", onExit);
  // Record pid + image + window TITLE so the next open closes exactly this window
  // (title spares the daemon, which shares node.exe's image but has no window).
  try {
    writeFileSync(windowPidFile(), `${child.pid ?? ""}|${basename(process.execPath)}|Zemory`);
  } catch {
    /* ignore */
  }
  child.unref();
}

/** The UI home address. One fixed port so it is bookmarkable and the
 *  browser keeps per-origin state; override with ZEMORY_UI_PORT when 4444 clashes. */
// `DEFAULT_UI_PORT` + `uiPort()` MOVED to `core/config.ts` (2026-08-28) — configuration every
// surface needs, not server business logic. Re-exported so old call sites need not change.
export { DEFAULT_UI_PORT } from "./core/config.js";
export { uiPort };

/**
 * Turn the LISTENING side of the peer channel on or off to match the settings.
 *
 * Called from TWO places and it must be one function: at daemon start, and right after the user flips the switch. Two
 * paths are how two surfaces of one feature drift apart - switched on in ⚙ yet listening only after a restart reads as
 * broken.
 *
 * A received block is merged into the db by the fast lane before it is acked (plan/24 §13): nothing waits in a folder.
 */
// ── THE AUTO-CONNECT LOOP ────────────────────────────────────────────────────────────────────────────────
/**
 * Cap for EACH machine in one auto-connect round — much shorter than the 25 seconds of a click.
 *
 * No one is sitting there waiting, so better to drop this round and retry in 5 minutes than keep the daemon's
 * event loop busy for long. With many machines in the registry `cap × machine count` is the real number — 12 seconds keeps it
 * readable even when the registry is long.
 */
const AUTO_CONNECT_BUDGET_MS = 12_000;
/** Whether the registry was empty on the previous round — only say it when the state CHANGES, do not shout every beat. */
let autoLastEmpty: boolean | null = null;

/**
 * How long to wait before reconnect attempt number `fails` — 2s, 4s, 8s… capped at 60s.
 *
 * 🔴 Entirely different from the old backoff (5 → 30 MINUTES), and different because the question changed. The old loop asked *"how often to try
 * syncing"* — sparse was right, because each round is an expensive handshake. This loop asks *"the other machine just
 * dropped, how soon to reconnect"*, and 2026-09-24: must always be connected and auto-connect even when the network changes. Changing Wi-Fi and then
 * waiting 30 minutes cannot be called *"always connected"*.
 *
 * There STILL MUST be a backoff: the other machine off for a whole week while we call every 2 seconds burns battery and burns the public
 * relay on something certain to fail. A 60-second cap is the stopping point — sparse enough to bother no one, dense enough that
 * when the user turns the other machine on, it shows connected within a minute.
 */
export function reconnectDelayMs(fails: number, baseMs = 2_000, capMs = 60_000): number {
  if (fails <= 0) return 0; // just dropped for the first time ⇒ retry AT ONCE, do not make it wait
  return Math.min(capMs, baseMs * 2 ** (fails - 1));
}


/**
 * One auto-connect beat: retry with EVERY machine that has ever connected.
 *
 * 🔴 Why this loop exists (2026-09-22: connected once, it stays in the list and connects by itself from then on): connecting once puts the other
 * machine in the registry (`setP2pPeers` at both receiving doors), but before
 * this version **nothing re-ran by itself** — when the other machine turned on or changed IP this machine was blind until
 * someone clicked. And both of those happen constantly: this machine's external address changed FOUR times in
 * less than two days.
 *
 * **Backoff doubles on a miss, drops to the floor on a connect.** The other machine off for a whole week while we call every 5 minutes
 * burns budget on something certain to fail; but once connected it must become responsive again at once.
 *
 * **Log ONLY on a state change.** Logging every beat means hundreds of "cannot connect" lines a day — a
 * gate that shouts all the time is a gate about to be ignored (`02_RULES §Guardrail`), and it buries the lines worth reading.
 */
/**
 * The LINK state with a machine — what the machine card draws, and what replaces "the latest attempt".
 *
 * 🔴 These three states answer a DIFFERENT question from the old one. The previous version recorded *"the latest connect round failed at X"*, so a
 * machine syncing fine still showed *"cannot connect"* just because the round before had dropped — the connected card keeps showing unknown even
 * though it's connected. With a permanent link the right question is *"connected NOW
 * or not"*, one that can be answered instantly rather than read from history.
 */
export type LinkState = "up" | "connecting" | "off";

/** The path the link is taking. The machine card prints it, and `linkTick` uses it to know when switching paths is worth it. */
export type LinkVia = "direct" | "relay";

/** The session options the link layer needs to thread down — ONE place declares, three doors reuse. */
type LinkOptions = Pick<
  import("./memory/channel/peer.js").SessionOptions,
  "persistent" | "stop" | "onSyncRound" | "onKick" | "roundGapMs" | "pingIdleMs" | "linkDeadMs"
> & {
  /** Handshake done — with the PATH taken, because the session does not know on its own whether it runs over relay or a direct call. */
  onOpen?: (via: LinkVia) => void;
};

/**
 * Shapes `LinkOptions` into session options for ONE specific path — the only place that attaches `via` to `onOpen`.
 *
 * The session (`runSession`) does not know which way it goes: a relay pipe and a direct-call pipe look identical at that
 * layer. Only the CALLER knows, so the caller attaches the label — and attaches it in one function so the two paths do not each
 * label it their own way.
 */
function linkOpts(l: LinkOptions | undefined, via: LinkVia): Partial<import("./memory/channel/peer.js").SessionOptions> {
  if (!l) return {};
  const { onOpen, ...rest } = l;
  return { ...rest, ...(onOpen ? { onOpen: (): void => onOpen(via) } : {}) };
}

interface LinkEntry {
  ctrl: AbortController;
  fails: number;
  state: LinkState;
  /** Timestamp of the current state — the surface prints "connected N minutes". */
  since: number;
  lastError?: string;
  /** The path being taken — present once the handshake is done. If it is `relay` while the other machine shows on the LAN, `linkTick` switches paths. */
  via?: LinkVia;
  /** Kick handle of the live session — starts the next round AT ONCE. See `SessionOptions.onKick`. */
  kick?: () => boolean;
  /** Cuts the backoff sleep short — reconnect AT ONCE instead of waiting up to 60 s. */
  wake?: () => void;
  /** The latest sync round has closed its books — the front end compares this timestamp with the click time to know "is it done yet". */
  lastRound?: { at: number; receivedBlocks: number; sentBlocks: number; receivedFiles: number; sentFiles: number; queuedFiles: number };
}

/** Links being held, by machine fingerprint. One machine ONE link — two means both sides carry the same thing. */
const links = new Map<string, LinkEntry>();

/** p2p fast lane (plan/24 §12): offer new messages and land received blocks in seconds. Created when the daemon starts. */
let fastLane: FastLane | null = null;

/** A round with another machine closed after receiving blocks - each one is already merged into the db (it was acked). */
function onBlocksReceived(blocks: number, via: string): void {
  daemonLog(`[channel] ${via}: ${blocks} block(s) from the other machine are in the store`);
  invalidateDashboard();
}

/**
 * The other machine just completed a round on an INCOMING link ⇒ the link with it is ALIVE.
 *
 * 🔴 Why the card must not read only the OUTGOING link: NAT can be one-way. The other machine being able to call us
 * while we cannot call it is common — then the link **is real**, data is flowing, but
 * the link-keeping layer on this side knows nothing and the card still shows *"reconnecting"*. Exactly the bug being patched,
 * just with a different cause.
 *
 * Does not touch `ctrl`: the incoming link is owned by the LISTEN layer, cutting it is the job of `stopChannelServer`.
 */
/**
 * Number of live INCOMING sessions, by machine. 🔴 With a live incoming session, do NOT call out (`keepLink`).
 *
 * Measured 2026-09-25, two machines both ≥3.5.21 on different networks: the other machine called over and held the link, yet the
 * link-keeping loop on this side still called out via relay every ~20 s; the extra session was cancelled after <0.5 s (`ECONNABORTED`)
 * and that loop dragged the whole link down to *"dropped — reconnecting"* — 393 times in 5 hours, the card flickering.
 * One machine ONE link: while the incoming path carries data the outgoing path is redundant.
 */
const inboundOpen = new Map<string, number>();
export function inboundAlive(peerId: string): boolean {
  return (inboundOpen.get(peerId) ?? 0) > 0;
}
/** Incoming session handshake done. */
export function noteInboundOpen(peerId: string, via?: LinkVia): void {
  inboundOpen.set(peerId, (inboundOpen.get(peerId) ?? 0) + 1);
  noteInboundLink(peerId, via);
}
/** Incoming session closed. When no incoming sessions remain, wake the link-keeping loop so it calls out AT ONCE. */
export function noteInboundClose(peerId: string): void {
  const n = (inboundOpen.get(peerId) ?? 0) - 1;
  if (n > 0) {
    inboundOpen.set(peerId, n);
    return;
  }
  inboundOpen.delete(peerId);
  const e = links.get(peerId);
  if (!e) return;
  if (e.state === "up" && !e.kick) {
    // This entry was only "up" thanks to the incoming path (the outgoing path has no kick handle) ⇒ now it really is reconnecting.
    e.state = "connecting";
    e.since = Date.now();
    daemonLog(`[channel] liên kết đến từ ${peerId.slice(0, 11)}… đã đóng — tự gọi đi`);
  }
  e.fails = 0;
  e.wake?.();
}

function noteInboundLink(peerId: string, via?: LinkVia): void {
  const cur = links.get(peerId);
  if (cur) {
    if (via) cur.via = via;
    if (cur.state !== "up") {
      cur.state = "up";
      cur.since = Date.now();
      daemonLog(`[channel] ${peerId.slice(0, 11)}… gọi tới được — liên kết đang sống`);
    }
    cur.fails = 0;
    delete cur.lastError;
    return;
  }
  // No entry yet (the link-keeping loop has not created it) ⇒ build an entry ONLY so the surface says the right thing.
  // `ctrl` is already cancelled: this entry owns no pipe, so it must not pretend it can cut anything.
  const ctrl = new AbortController();
  ctrl.abort();
  links.set(peerId, { ctrl, fails: 0, state: "up", since: Date.now(), ...(via ? { via } : {}) });
}

/** Snapshot for the surface. Returns a copy: the surface must not hold a reference into live state. */
export function linkStates(): Record<string, { state: LinkState; since: number; fails: number; error?: string; via?: LinkVia; lastRound?: LinkEntry["lastRound"] }> {
  const out: Record<string, { state: LinkState; since: number; fails: number; error?: string; via?: LinkVia; lastRound?: LinkEntry["lastRound"] }> = {};
  for (const [id, e] of links) {
    out[id] = { state: e.state, since: e.since, fails: e.fails, ...(e.lastError ? { error: e.lastError } : {}), ...(e.via ? { via: e.via } : {}), ...(e.lastRound ? { lastRound: e.lastRound } : {}) };
  }
  return out;
}

/**
 * CUTS the link with a machine — the ONLY path, and `unpair` must go through here.
 *
 * Removing the name from the registry without cutting the pipe is unpairing on paper: the two machines still carry data for each other, while the
 * user believes it was cut. Returns whether there really was a link to cut.
 */
export function dropLink(peerId: string, reason = "người dùng ngắt liên kết"): boolean {
  const e = links.get(peerId);
  if (!e) return false;
  // The reason travels on the signal: the session logs it as-is. Without it, the system's own path
  // switch (relay → direct) was logged as "the user cut the link" — a fault nobody caused.
  e.ctrl.abort(reason);
  links.delete(peerId);
  daemonLog(`[channel] đã ngắt liên kết với ${peerId.slice(0, 11)}… (${reason})`);
  return true;
}

/**
 * *Sync now* / *Retry* for ONE paired machine — one door, reusing the existing link.
 *
 * · Link alive ⇒ kick a round AT ONCE on that very pipe (`kicked`). No second session is built:
 *   the previous version rebuilt from scratch and took over 90 seconds, while the pipe was already open.
 * · No link yet ⇒ wake the reconnect loop AT ONCE, clear the backoff (`redial`).
 * · No loop for this machine (channel just turned on, registry just changed) ⇒ `none`, the caller builds one itself.
 */
export function kickLink(peerId: string): "kicked" | "redial" | "none" {
  const e = links.get(peerId);
  if (!e) return "none";
  if (e.state === "up" && e.kick && e.kick()) return "kicked";
  e.fails = 0;
  e.wake?.();
  return "redial";
}



/**
 * KEEPS a live link with a machine, until someone cuts it.
 *
 * 🔴 This loop is where *"auto-connect even when the network changes"* comes true. Every time it enters the loop, `channelSyncOnce`
 * probes addresses AGAIN from scratch — LAN probe, shared table, global discovery cluster, relay. So changing Wi-Fi, changing IP, the other
 * machine restarting: nothing to remember, the next round finds the new place on its own. That is also why NO
 * "in use" address is cached here.
 */
function keepLink(peerId: string, projectRoot: string): void {
  if (links.has(peerId)) return;
  const ctrl = new AbortController();
  const entry: LinkEntry = { ctrl, fails: 0, state: "connecting", since: Date.now() };
  links.set(peerId, entry);

  // A sleep that CAN BE WOKEN — reconnect AT ONCE when someone clicks *Retry* or when an incoming session just closed.
  const nap = (ms: number): Promise<void> =>
    new Promise<void>((resolve) => {
      const done = (): void => {
        clearTimeout(tm);
        if (entry.wake === done) entry.wake = undefined;
        resolve();
      };
      const tm = setTimeout(done, ms);
      tm.unref?.();
      entry.wake = done;
    });

  void (async () => {
    while (!ctrl.signal.aborted) {
      // The INCOMING path is carrying data ⇒ do not call out. Not counted as a miss, state untouched (already "up").
      if (inboundAlive(peerId)) {
        await nap(30_000);
        continue;
      }
      try {
        // This promise only settles when the LINK dies — while it lives, each sync round reports back
        // via `onSyncRound`. That is the difference from the old loop: there each call was one round and done.
        const r = await channelSyncOnce(peerId, {
          budgetMs: AUTO_CONNECT_BUDGET_MS,
          armWait: false,
          projectRoot,
          link: {
            persistent: true,
            stop: ctrl.signal,
            // Handshake done = CONNECTED. Do not wait for the first round to close its books: the first round may carry 800 MB over
            // relay, many minutes, and all that time a card saying "reconnecting" is a lying card (measured 25/09).
            onOpen: (via): void => {
              const cur = links.get(peerId);
              if (!cur || cur.ctrl !== ctrl) return;
              cur.via = via;
              if (cur.state !== "up") {
                cur.state = "up";
                cur.since = Date.now();
                daemonLog(`[channel] đã nối với ${peerId.slice(0, 11)}… qua ${via === "relay" ? "relay" : "gọi thẳng"} — giữ liên kết`);
              }
              cur.fails = 0;
              delete cur.lastError;
            },
            onKick: (k): void => {
              const cur = links.get(peerId);
              if (cur && cur.ctrl === ctrl) cur.kick = k;
            },
            onSyncRound: (r): void => {
              const cur = links.get(peerId);
              if (!cur || cur.ctrl !== ctrl) return;
              // An OUTBOUND link used to only COUNT what it received; the blocks waited in the channel folder for the 30′
              // round (plan/24 §12.1). Now they land at once.
              if (r.receivedBlocks > 0) onBlocksReceived(r.receivedBlocks, "outbound link");
              cur.lastRound = {
                at: Date.now(),
                receivedBlocks: r.receivedBlocks,
                sentBlocks: r.sentBlocks,
                receivedFiles: r.receivedFiles,
                sentFiles: r.sentFiles,
                queuedFiles: r.queuedFiles,
              };
              if (cur.state !== "up") {
                cur.state = "up";
                cur.since = Date.now();
                daemonLog(`[channel] đã nối với ${peerId.slice(0, 11)}… — giữ liên kết`);
              }
              // Connected ⇒ backoff to the floor: the next drop must be responsive again at once.
              cur.fails = 0;
              delete cur.lastError;
            },
          },
        });
        if (ctrl.signal.aborted) break;
        entry.lastError = typeof r.error === "string" ? r.error : undefined;
      } catch (e) {
        if (ctrl.signal.aborted) break;
        entry.lastError = e instanceof Error ? e.message.slice(0, 120) : String(e).slice(0, 120);
      }
      if (ctrl.signal.aborted) break;
      // The OUTGOING session failed while an INCOMING session is alive: the link is still alive — no downgrade, no miss counted.
      if (inboundAlive(peerId)) {
        entry.kick = undefined;
        continue;
      }
      if (entry.state === "up") {
        entry.state = "connecting";
        entry.since = Date.now();
        daemonLog(`[channel] liên kết với ${peerId.slice(0, 11)}… rụng — đang nối lại`);
      }
      entry.kick = undefined; // the old pipe is dead — its kick handle no longer means anything
      entry.fails++;
      // A backoff sleep that CAN BE WOKEN: when someone clicks *Retry* reconnect AT ONCE, without waiting up to 60 s.
      await nap(reconnectDelayMs(entry.fails));
    }
    if (links.get(peerId) === entry) links.delete(peerId);
  })();
}

/**
 * Watch beat: EVERY machine in the registry must have a link being held, and no machine outside the registry has one.
 *
 * Only does registry watching — connecting lives in `keepLink`, reconnecting lives in that very loop. This beat
 * is cheap (read the registry + compare two sets), so it can run often at no cost.
 */
async function linkTick(projectRoot: string): Promise<void> {
  const { getP2pEnabled, getP2pPeers } = await import("./config/settings.js");
  const on = getP2pEnabled();
  const peers = on ? getP2pPeers() : [];

  // 🔴 CHANNEL ON with an EMPTY REGISTRY is a DEAD and completely silent state: there is no one to connect to, so
  // no loop runs and the machine looks like it is working normally. Hit for real on 23/09, it took measuring by
  // hand to see it. Say it ONCE when the state changes.
  if (on && peers.length === 0) {
    if (autoLastEmpty !== true) {
      autoLastEmpty = true;
      daemonLog("[channel] kênh đang bật nhưng SỔ MÁY RỖNG — sẽ không tự kết nối với ai; dán mã máy kia một lần");
    }
  } else if (peers.length > 0) {
    autoLastEmpty = false;
  }

  const want = new Set(peers.map((p) => p.trim()).filter(Boolean));
  // Out of the registry (unpaired) or channel turned off ⇒ CUT the pipe, do not just forget the name.
  for (const id of [...links.keys()]) if (!want.has(id)) dropLink(id);
  for (const id of want) keepLink(id, projectRoot);

  // 🔴 SWITCH PATHS: the link is going over RELAY while the other machine shows on the LAN ⇒ cut and reconnect to go direct.
  //
  // Measured 2026-09-25: two machines on the same Wi-Fi carrying 800 MB over a public relay. The first call ran 2 seconds
  // after the daemon came up, the LAN probe had not seen anyone yet, so the only candidate was the public IP (hairpin,
  // refused) and it fell down to relay — and the permanent link **stayed put** on relay because it never probed again.
  // A live link has no reason to ask itself "is there a better path"; this registry watch beat asks on its behalf.
  try {
    const ch = await import("./memory/channel/index.js");
    const onLan = ch.seenPeers();
    for (const [id, e] of links) {
      if (e.via !== "relay" || e.state !== "up") continue;
      if (!onLan.some((s) => ch.sameDeviceId(s.deviceId, id))) continue;
      daemonLog(`[channel] ${id.slice(0, 11)}… đang đi relay mà có mặt trên mạng nội bộ — đổi sang gọi thẳng`);
      dropLink(id, "tự đổi đường sang gọi thẳng");
      keepLink(id, projectRoot);
    }
  } catch {
    /* cannot read the probe layer ⇒ keep the current path (constitution article 9) */
  }
}

/**
 * ONE connect + sync round with a machine — shared by the **click** and the **AUTO-CONNECT loop**.
 *
 * 🔴 Why ONE function and not two copies: the order of trying addresses here is a RULE (sorted by
 * freshness — LAN probe → shared table → global discovery cluster → address in the code → remembered address), and it was
 * wrong twice before it was right. Copying out a second version for the self-running loop builds in a place for the two copies to drift
 * apart — exactly how two surfaces of the same feature split in two (the `zemory sweep` lesson 12/09).
 *
 * Empty `rawInput` ⇒ follows the registry of known machines on its own. `budgetMs` is the cap for the WHOLE round, not for
 * each candidate.
 *
 * ⛔ `armWait` is only on for a CLICK. The auto-connect loop must NOT open a hole-punch wait slot: `startChannelServer`
 * already holds a permanent one, so opening another every beat holds a NAT hole for something no one clicked —
 * and each wait slot lives 10 minutes, so they pile on top of each other.
 */
/**
 * WHERE the *Sync now* click aims — a PURE function, kept separate so the gate can call it directly.
 *
 * 🔴 This is the step that was wrong and cost the user many days. Typing an address ⇒ aim at that address. Typing
 * nothing ⇒ aim at **each paired machine**, NOT the empty string: the empty string means *"aim at
 * no one"*, and that branch only gathers addresses from the LAN probe + shared table + remembered addresses and **skips both the global
 * discovery cluster and relay** — the two layers that can only be looked up when the ID is known, i.e. exactly the two layers built for
 * the DIFFERENT NETWORK case. The link-keeping layer (`keepLink`) already passed the ID so it ran correctly; only the manual click
 * fell into the LAN branch. Symptom: it had connected the day before, on the same network.
 *
 * Returns an ARRAY rather than one target: with several paired machines all must be tried, not silently skipped.
 */
export function syncTargets(typed: string, peers: readonly string[]): string[] {
  const one = typed.trim();
  if (one) return [one];
  return peers.filter((p) => p.trim().length > 0);
}

async function channelSyncOnce(
  rawInput: string,
  o: {
    budgetMs: number;
    armWait: boolean;
    projectRoot: string;
    /**
     * Turns on the PERMANENT LINK. Present ⇒ the promise only settles when the link DIES, not when the sync
     * finishes. Absent ⇒ exactly like the old generation: one round and return.
     *
     * Threaded through HERE rather than building a second connect function: the order of trying addresses (LAN probe → shared table →
     * global discovery cluster → code → remembered) is a RULE that was wrong twice before it was right, and it is also exactly
     * what makes *"auto-reconnect even when the network changes"* come true — every entry into the loop probes again from scratch.
     */
    link?: LinkOptions;
  },
): Promise<Record<string, unknown>> {
  const ch = await import("./memory/channel/index.js");
  // Accepts exactly the string the surface PRINTS (`203.0.113.7:21038`) — no making people split it and type two boxes.
  // A separate `port` is still accepted (the old path, and CLI/scripts calling it), but the port in the string wins.
  // NO `host` ⇒ goes on its own: the address the LAN probe layer currently sees (newest) + the address remembered from the machine code.
  // The user need not type anything; they only paste the code once when pairing.
  const { getP2pPeerAddrs } = await import("./config/settings.js");
  const raw = rawInput.trim();
  // Pasting a MACHINE CODE (or a bare ID) ⇒ look up the CURRENT address through the LAN probe layer. The code deliberately does NOT carry an address:
  // DHCP addresses change (measured 2026-09-21: `.90 → .81 → .6` in one day), stuffing one in the code means people
  // paste it again later and call a place where no one is left.
  const code = raw ? ch.parseMachineCode(raw) : null;
  const wantId = code ? code.fingerprint : raw && ch.deviceIdLooksTyped(raw) ? raw : "";
  const known = getP2pPeerAddrs();
  const seenAddrs = ch.seenPeers().map((s) => `${s.host}:${s.port}`);
  // The EXTERNAL address sits in the very code just pasted — this is what opens the DIFFERENT NETWORK case without anyone typing
  // an IP. Ranked AFTER the LAN probe layer's address: on the same network the LAN path is cheaper and fresher (`§1c`).
  const fromCode = code?.external ? [`${code.external.host}:${code.external.port}`] : [];
  // 🔴 The ADDRESS TABLE stands BEFORE the address in the code (`plan/24 §11`). The code is a SNAPSHOT — measured:
  // a machine's external address changed THREE times in ~17 hours, so a copied code often points at an address
  // that has changed hands. The shared table is refreshed by each machine itself, and entries older than 10 minutes are dropped.
  // This is what makes the DIFFERENT NETWORK case work without anyone having to time the code paste.
  const me = ch.channelStatus();
  // The presence table sits on a SYNCED drive (Drive) — reading it SYNCHRONOUSLY once blocked the daemon 1.4 s (CPU profiler 25/09),
  // and a hung Drive takes even longer. Read in a worker; on failure treat it as an empty table (fail-open).
  const pres = await runInWorker<ReturnType<typeof ch.readPresence>>("memory/channel/presence.js", "readPresence", [
    getDriveDir(),
    { selfDeviceId: me.deviceId, allowedPeers: wantId ? [wantId] : me.peers },
  ], 15_000);
  const presence = pres.ok ? pres.value : [];
  // An entry with ONLY a relay (the other machine has not measured its external address yet) has nothing to call directly — filter it out, rather
  // than build a headless `:21038` candidate and waste a handshake round certain to miss.
  const fresh = presence.filter((e) => e.host).map((e) => `${e.host}:${e.port}`);
  // 🔴 GLOBAL DISCOVERY — Syncthing's public server cluster (`plan/24 §1c` layer 3). This is the
  // DIFFERENT NETWORK path that needs nothing from the user: no account, no server to maintain, no shared
  // folder, and **no STUN needed** (we declare `0.0.0.0`, the server takes the packet's source IP).
  // Can only be looked up when the ID is known ⇒ skipped in the branch where the user types an address directly.
  // 5-second cap, fired in parallel — it must fit within the 25-second budget of the whole round.
  const globalAddrs = wantId
    ? await ch
        .lookupGlobalAddresses(wantId, { identity: ch.channelIdentity(), timeoutMs: 5000 })
        .catch(() => ({ direct: [], relays: [] }))
    : { direct: [], relays: [] };
  const fromGlobal = globalAddrs.direct;
  // The order is DELIBERATE, sorted by FRESHNESS: LAN (cheapest + freshest) → SHARED TABLE (≤10 minutes, self-updating)
  // → DISCOVERY CLUSTER (the other machine re-announces at the beat the server sets, ~63 minutes, but announces AT ONCE when its address
  // changes) → address in the code (a snapshot, often expired) → remembered address (oldest).
  // The discovery cluster ranks after the shared table because its beat is longer, but BEFORE the code because the code never refreshes itself.
  const candidates = [
    ...new Set(
      wantId
        ? [
            ...ch.seenPeers().filter((s) => ch.sameDeviceId(s.deviceId, wantId)).map((s) => `${s.host}:${s.port}`),
            ...fresh,
            ...fromGlobal,
            ...fromCode,
            ...(known[wantId] ?? []),
          ]
        : raw
        ? [raw]
        : [...seenAddrs, ...fresh, ...me.peers.flatMap((id) => known[id] ?? [])],
    ),
  ];
  // 🔴 HAIRPIN: the other machine's external address EQUALS this machine's external address ⇒ the two machines share one router,
  // and calling out to your own network's public IP gets refused by the router (measured 25/09: `ECONNREFUSED` exactly
  // at that address, all day long). Skip it instead of wasting a call certain to miss — and say that it was
  // skipped, so the log does not read as "not tried".
  const myExt = ch.externalAddress()?.host ?? null;
  const hairpin = myExt ? candidates.filter((c) => ch.parsePeerAddress(c)?.host === myExt) : [];
  const dialable = candidates.filter((c) => !hairpin.includes(c));
  if (!candidates.length) {
    // 🔴 The sentence here was WRONG TWICE, each time because one part of the spec moved ahead while the words stayed behind.
    // ① *"NAT hole punching not built yet"* — wrong since 21/09 when the hole-punch layer shipped (`§6f`).
    // ② *"the machine code only carries the fingerprint"* — wrong since `[2026-09-21l]`, when the code STARTED carrying the external address
    //    (`§6g`). The user read that sentence and went looking for an IP to type by hand, while what was really
    //    missing was that **the OTHER machine had not measured its own external address yet** so the code it exported was the
    //    BARE version. Telling people to do something that solves nothing is worse than silence.
    return ({
      ok: false,
      error: wantId
        ? "không thấy máy đó trên mạng này, và MÃ vừa dán KHÔNG mang địa chỉ ngoài. Mở app ở máy kia, xem hàng `Mã máy này`: nếu nó báo chưa đo được địa chỉ ngoài thì máy đó chưa ra được STUN (mạng chặn, hoặc DNS hỏng) — chép lại mã sau khi hàng đó đã có địa chỉ. Cách khác: dán thẳng `ip:cổng` ngoài của nó vào đây."
        : "chưa biết máy nào — dán mã máy kia",
    });
  }
  const { resolveShareKey } = await import("./memory/share.js");
  const keyFile = resolveShareKey(o.projectRoot);
  if (!keyFile || !existsSync(keyFile)) return ({ ok: false, error: "chưa có chìa share" });
  const st = ch.channelStatus();
  // The user typed an address themselves ⇒ that IS a request to connect to a machine that may not be known yet.
  // Ask to pair ONLY when the target machine is not in the registry yet. The fingerprint of an ALREADY known machine (link-keeping layer, the
  // Retry button) is not a pairing request — treating it as one makes the session send `pair` instead of `have` and the round
  // never closes its books (see `peer.ts`, the `proof` branch).
  const wantPair = Boolean(raw) && !st.peers.some((p) => ch.sameDeviceId(p, wantId || raw));
  // Try ONE BY ONE until a path works. A machine has several network cards, and the address in the code may
  // be stale — report the LAST path tried so the reader knows where it just called.
  let last: Record<string, unknown> = { error: "không còn địa chỉ nào để thử" };
  // 🔴 A CAP FOR THE WHOLE ROUND, not just per candidate. A machine has several network cards so the
  // candidate list can grow, and `cap per candidate × candidate count` is a number no one
  // promised the person clicking. The endpoint must reply within a readable time, even when every address is
  // dead — a hang makes the app window read it as DEAD (the second machine reported exactly that symptom 22/09).
  const untilAll = Date.now() + o.budgetMs;
  // 🔴 Records EACH candidate that missed. The previous version only kept `last` (the LAST candidate), so the machine card showed
  // the `ECONNREFUSED` of an old address while the LAN call — the FIRST candidate, and the only path
  // worth caring about when two machines share Wi-Fi — missed for another reason that no one saw. Measured 2026-09-25:
  // over an hour lost looking in the wrong place because of exactly this blind spot.
  const tried: string[] = hairpin.map((h) => `${h} → bỏ qua (IP ngoài của chính mạng này)`);
  for (const cand of dialable) {
    const a = ch.parsePeerAddress(cand);
    if (!a) continue;
    if (Date.now() > untilAll) {
      last = { error: "ETIMEDOUT", addr: cand, note: "hết trần thử địa chỉ" };
      break;
    }
    const r = await ch.connectToPeer(
      { host: a.host, port: a.port },
      {
        blocks: ch.blockIO(),
        identity: ch.channelIdentity(),
        shareKey: readFileSync(keyFile, "utf8").trim(),
        appVersion: appVersion(),
        allowedPeers: st.peers,
        wantPair,
        // The FOLDER MIRROR layer (plan/24 §9) — the SAME hook set as the daemon and the CLI. Three doors, one
        // implementation: any door lacking it silently skips the four folders.
        mirror: ch.mirrorHooks(),
        hostName: hostname(),
        onPeerName: (id: string, nm: string) => { void import("./config/settings.js").then((s) => s.setPeerName(id, nm)); },
        // PERMANENT link (if the link-keeping layer asks for it) — the same connect path, only differing in when it lets go.
        ...linkOpts(o.link, "direct"),
        // The other machine accepts pairing ⇒ record its fingerprint + the ADDRESS just used, so next time neither code nor address is needed.
        onPaired: (peerId: string): void => {
          setP2pPeers([...getP2pPeers(), peerId]);
          setP2pPeerAddrs({ ...getP2pPeerAddrs(), [peerId]: [`${a.host}:${a.port}`] });
          daemonLog(`[channel] đã kết nối máy ${peerId.slice(0, 11)}… bằng mã máy`);
        },
      },
    );
    last = { ...r, addr: cand };
    if (r.error) tried.push(`${cand} → ${String(r.error).slice(0, 60)}`);
    // Log EVERY outcome, including failures: the machine card must tell "never tried" from "tried and
    // failed for reason X" — folding the two into one word "unknown" makes the user guess.
    ch.notePeerSync(r.peerDeviceId, "gọi thẳng", r);
    if (!r.error) return ({ ok: true, ...last });
  }
  // Say ONE line for the whole direct-call round — not one line per candidate (the link-keeping layer
  // calls again every few seconds up to a minute; one line per candidate floods the log within an hour).
  if (tried.length) daemonLog(`[channel] gọi thẳng tới ${(wantId || raw).slice(0, 11)}…: ${tried.join(" · ")}`);

  // ── LAST PATH: THROUGH A PUBLIC RELAY ────────────────────────────────────────────────────
  //
  // 🔴 Only reached when EVERY direct-call path has missed — i.e. most likely both ends are closed behind NAT,
  // exactly the `§6d` case that was measured and the only case no code can cure without a third machine.
  // Ranked BEFORE the hole-punch wait slot because relay is a REAL connect round (it works or it doesn't), while the wait slot is only
  // an appointment — returning `waiting` to the person clicking while relay already connected wastes a good path.
  // 🔴 Gathers relay addresses from BOTH sources. The first version only read the global discovery cluster, so on any machine where
  // REGISTRATION failed the list was empty and layer 4 **was never tried** — even though both machines were
  // already waiting at the relay. Measured 23/09 on two real machines on different networks: both on the relay, both seeing
  // each other in the shared table, yet neither could call the other.
  //
  // The shared table ranks FIRST: it refreshes every 60 seconds, while the discovery cluster only re-announces at the beat the server sets.
  const relayUrls = [...new Set([...presence.map((e) => e.relay).filter((r): r is string => Boolean(r)), ...globalAddrs.relays])];
  if (wantId && relayUrls.length) {
    const viaRelay = await ch
      .syncViaRelay({
        relayUrls,
        budgetMs: 45_000,
        log: (m: string) => daemonLog(m),
        // 🔴 Must be threaded down THIS path too, not only the direct-call path. For two machines on different networks behind closed NAT
        // relay is the ONLY path that connects — missing it here means exactly the case the user is facing keeps dropping as before.
        ...(o.link ? { link: linkOpts(o.link, "relay") } : {}),
        peerDeviceId: wantId,
        shareKey: readFileSync(keyFile, "utf8").trim(),
        appVersion: appVersion(),
        allowedPeers: st.peers,
        wantPair,
        acceptPeer: (peerId: string): boolean => {
          if (!getP2pPeers().some((x) => x === peerId)) setP2pPeers([...getP2pPeers(), peerId]);
          return true;
        },
        onPaired: (peerId: string): void => {
          setP2pPeers([...getP2pPeers(), peerId]);
          daemonLog(`[channel] đã kết nối máy ${peerId.slice(0, 11)}… qua relay công khai`);
        },
      })
      .catch(() => null);
    if (viaRelay) ch.notePeerSync(viaRelay.peerDeviceId ?? wantId, "relay", viaRelay);
    if (viaRelay && !viaRelay.error) return { ok: true, ...viaRelay, via: "relay" };
    // 🔴 Relay DID RUN but failed ⇒ keep that error. The previous version threw it away and fell straight to the hole-punch
    // wait slot, so the surface was left with only the direct-call path's `dialFailed: ETIMEDOUT` — a sentence about a
    // DIFFERENT path, while what just failed was the relay. The reader goes off fixing the wrong place.
    if (viaRelay?.error) last = { ...last, relayError: String(viaRelay.error).slice(0, 160) };
  }

  // NAT HOLE PUNCHING — OPENS A WAIT SLOT, rather than running a 20-second round and returning an error (`plan/24 §6f`).
  //
  // 🔴 The first version awaited `punchToPeer` directly here, so the two machines had to click almost AT THE SAME TIME. The user rejected exactly
  // that: nobody times a click to the same moment, so a wait slot stands ready for the other side.
  // Now the click **opens a wait slot in the daemon** and returns AT ONCE; whenever the other side clicks, they meet.
  // Only goes when the error code means *no way in* — with a mismatched key or an unknown machine, hole punching is useless.
  const noWayIn = new Set(["ETIMEDOUT", "EHOSTUNREACH", "ENETUNREACH", "ECONNREFUSED", "ECONNRESET"]);
  const target = ch.parsePeerAddress(String(candidates[candidates.length - 1] ?? ""));
  if (o.armWait && target && noWayIn.has(String(last.error ?? ""))) {
    const info = ch.armPunchWait({
      // Aims at the other machine's HOLE-PUNCH PORT, not its LISTEN port: the listen port is held by the daemon over there
      // so that side cannot open a hole on itself (`EADDRINUSE`). Both machines derive the same number.
      target: { host: target.host, port: ch.punchPortOf(target.port), deviceId: wantId || st.peers[0] },
      shareKey: readFileSync(keyFile, "utf8").trim(),
      appVersion: appVersion(),
      allowedPeers: st.peers,
      wantPair,
      // 🔴 `acceptPeer` MUST be here, for the same reason as the self-held wait slot — and without it the fallback
      // *"paste the code on BOTH sides"* (`plan/24 §6g`) dies completely, right when it is needed most.
      //
      // The CALLER/LISTENER role is decided by whichever handshake wins first. When we land in the LISTENER role and the other machine
      // is not in the registry yet, `peer.ts` demands one of two doors: `acceptPeer`, or a pairing request from
      // the other side. The old version only had `wantPair` (the CALLER's door) + `onPaired` (the CALLER's hook) ⇒
      // both machines **had just clicked**, neither knew the other, and both waited for the other to open the door ⇒ the session
      // died with *"this machine does not accept new connections"*. The shared key is still the real gatekeeper.
      acceptPeer: (peerId: string): boolean => {
        if (!getP2pPeers().some((x) => x === peerId)) setP2pPeers([...getP2pPeers(), peerId]);
        daemonLog(`[channel] đã kết nối máy ${peerId.slice(0, 11)}… qua phiên chờ`);
        return true;
      },
      // The hole-punch port must NOT be the port the daemon listens on — the LISTEN half would miss completely.
      localPort: ch.punchPortOf(st.port),
      onPaired: (peerId: string): void => {
        setP2pPeers([...getP2pPeers(), peerId]);
        setP2pPeerAddrs({ ...getP2pPeerAddrs(), [peerId]: [`${target.host}:${target.port}`] });
      },
      // never a merge on the daemon's event loop (24/09: TLS + heartbeats frozen for minutes) - the fast lane merged it
      onReceived: (blocks: number): void => onBlocksReceived(blocks, "waiting session"),
      log: (m: string) => daemonLog(m),
    });
    // `waiting` is what the surface MUST read: returning `ok:true` with 0 blocks without this flag makes it print
    // "✓ sent 0 · received 0" — read as DONE, i.e. the surface lying about something that has not happened.
    return ({ ok: true, waiting: true, ...info, dialFailed: String(last.error ?? "") });
  }
  return ({ ok: false, ...last });
}

async function refreshChannelServer(): Promise<void> {
  try {
    const ch = await import("./memory/channel/index.js");
    const { resolveShareKey } = await import("./memory/share.js");
    const keyFile = resolveShareKey(currentProjectRoot());
    const r = await ch.startChannelServer({
      shareKey: keyFile && existsSync(keyFile) ? readFileSync(keyFile, "utf8").trim() : null,
      appVersion: appVersion(),
      // Any machine that proves it has the same key is accepted — its fingerprint is recorded in the registry right here, so next
      // time no one has to type an address. No more one-time codes: see `channel/peer.ts` `acceptPeer`.
      acceptPeer: (peerId: string): boolean => {
        if (getP2pPeers().some((x) => x === peerId)) return true;
        setP2pPeers([...getP2pPeers(), peerId]);
        daemonLog(`[channel] đã kết nối máy ${peerId.slice(0, 11)}…`);
        return true;
      },
      log: (m: string) => daemonLog(m),
      // An INCOMING link is a link too — the machine card must see it.
      onLinkRound: (peerId: string) => noteInboundLink(peerId),
      // A handshake done at the LISTEN door is also "connected" — do not wait for the first round (measured 25/09: the other machine was green
      // because its OUTGOING path came up right at the handshake, while this side only had the INCOMING path and waited a whole round).
      onLinkOpen: (peerId: string, via: LinkVia) => noteInboundOpen(peerId, via),
      onLinkClose: (peerId: string) => noteInboundClose(peerId),
      // never merged on the daemon's event loop (measured 24/09: TLS + heartbeats frozen for minutes): every received block
      // is merged by the fast lane's child before it is acked (`useFastLaneMerge`), so this only reports the round
      onReceived: (blocks: number) => onBlocksReceived(blocks, "inbound link"),
    });
    if (!r.listening && r.reason) daemonLog(`[channel] không lắng nghe được: ${r.reason}`);
  } catch (e) {
    daemonLog(`[channel] lỗi khi bật: ${String(e).slice(0, 140)}`);
  }
}
function listenOn(server: ReturnType<typeof createServer>, port: number): Promise<void> {
  return new Promise((ok, fail) => {
    const onError = (e: Error) => {
      server.removeListener("listening", onOk);
      fail(e);
    };
    const onOk = () => {
      server.removeListener("error", onError);
      ok();
    };
    server.once("error", onError);
    server.once("listening", onOk);
    // ZEMORY_UI_HOST: the Docker image listens on 0.0.0.0 inside the container (compose publishes it on the host's
    // 127.0.0.1 only, plan/30); a native install keeps 127.0.0.1
    server.listen(port, process.env.ZEMORY_UI_HOST?.trim() || "127.0.0.1");
  });
}

/** Is OUR UI already serving this port? Returns its pid, or null for
 *  "free" / "someone else's server". Short timeout so startup never hangs. */
/**
 * Is our UI already on this port?
 *  • `{pid}`  — yes, it answered /ping.
 *  • `null`   — the port is FREE (connection refused).
 *  • `"busy"` — someone IS listening but didn't answer in time. Treating this as
 *    "free" was a real bug: a daemon saturated by a synchronous embed pass can't
 *    answer /ping for ~28s, so a second `zemory ui` concluded "nobody home",
 *    hit EADDRINUSE, fell back to a random port — TWO daemons writing one DB,
 *    exactly what the write gate exists to prevent (measured 2026-07-21).
 *    Timeout ≠ absent: back off instead of starting a rival.
 */
async function probeZemoryUi(port: number): Promise<{ pid: number; runtime: Runtime } | null | "busy"> {
  try {
    const res = await fetch(`http://127.0.0.1:${port}/ping`, { signal: AbortSignal.timeout(2500) });
    if (!res.ok) return "busy"; // something is there, just not healthy
    const body = (await res.json()) as { app?: string; pid?: number; runtime?: string };
    return body?.app === "zemory" ? { pid: body.pid ?? 0, runtime: runtimeOf(body) } : "busy";
  } catch (error) {
    // AbortError/TimeoutError = someone listening but slow. ECONNREFUSED = free.
    const name = error instanceof Error ? error.name : "";
    const msg = error instanceof Error ? error.message : "";
    if (name === "TimeoutError" || name === "AbortError" || /timeout/i.test(msg)) return "busy";
    return null; // genuinely nothing listening
  }
}

/** `window: false` = builds the daemon + serve but does NOT open a window by itself (the `--no-window` flag).
 *
 *  Why (user settled 2026-08-24): `zemory ui` always throws a real window onto the desktop — right for
 *  users, wrong for smoke tests/automation (the 3-empty-windows incident on the night of 06/08, and every time an agent
 *  restarts the daemon a window jumps in the user's face). This flag only turns off AUTOMATIC launches; the
 *  "Open" button on the tray still opens as usual — that is an action the user clicks, not the machine acting on its own. */
export async function startUi(opts: { window?: boolean } = {}): Promise<void> {
  const showWindow = opts.window !== false;
  const autoOpen = (url: string): void => {
    if (showWindow) openWindow(url, "boot");
    else console.log(`zemory ui — --no-window: not opening a window (serve only) -> ${url}`);
  };
  // The daemon is a MACHINE-level service, not a cwd-bound command: Startup launches it with the
  // working directory Windows hands out (`C:\WINDOWS\System32`), so a purely cwd-based project root
  // leaves every per-project surface pointing at a folder that is not a project. Measured 2026-09-09:
  // `/status` reported `project.root = C:\WINDOWS\System32` with `connected:false`, which is why the
  // Features screen showed "Harness files 0/6" (the not-connected branch of status.ts, NOT a missing
  // file) and "Docs harness (validate)" Off — and why "Recheck all" could never clear them: each press
  // re-ran the same checks against the same wrong root.
  //
  // Fall back to the repo this build runs from, and ONLY when that repo really is a connected project
  // — never invent a root. cwd still WINS when it is a project, so `zemory ui` from another repo keeps
  // reporting on that repo. CLI commands are untouched: they keep pure `currentProjectRoot()` because
  // for them cwd is the user's explicit choice of what to write to.
  const installRoot = () => resolve(dirname(fileURLToPath(import.meta.url)), "..");
  const root = () => daemonProjectRoot(currentProjectRoot(), installRoot(), isConnected);
  /** The body of a request as text; past `max` bytes the reading stops. */
  const readBody = async (req: IncomingMessage, max = Infinity): Promise<string> => {
    const chunks: Buffer[] = [];
    let total = 0;
    for await (const c of req) if ((total += (c as Buffer).length) > max) break; else chunks.push(c as Buffer);
    return Buffer.concat(chunks).toString("utf8");
  };
  /** A hook's payload, which may start with a byte order mark. One that cannot be read is empty: nothing to ask, nothing to judge. */
  const payloadOf = (text: string): Record<string, unknown> => {
    try { return JSON.parse(text.replace(new RegExp("^" + String.fromCharCode(0xfeff)), "") || "{}"); } catch { return {}; }
  };
  const json = (res: ServerResponse, obj: unknown) => {
    res.writeHead(200, { "content-type": "application/json; charset=utf-8" });
    res.end(JSON.stringify(obj));
  };

  // The loopback guard (Host + Origin + Sec-Fetch-Site) now lives in `util/loopback.ts` — SHARED
  // with MCP-over-HTTP. It used to sit inline right here; split out because the second HTTP surface
  // needs exactly that rule, and copying it into a second version creates a place for missed patches later.

  // STATE-CHANGING endpoints ⇒ POST required. This is the missing piece of the guard above:
  // browsers do NOT send `Origin` for GET subresources, so `<img src="http://127.0.0.1:
  // 4444/set-drive?path=…">` on any page would still get through (the image fails to load,
  // but THE REQUEST HAS RUN — CORS blocks reading the result, not sending it). Port 4444 is fixed
  // and written in the README so it can be guessed. A cross-site POST ALWAYS carries `Origin`, and
  // the guard below already blocks it — so forcing POST is enough to seal the whole family.
  // Measured 2026-07-27: 24 state-changing endpoints, 14 of them were accepting GET.
  const MUTATING =
    /^\/(set-|drive-sync|forget-project|prune-projects|memory-(forget|redact|restore|scan|digest|embed|retitle)|relocate|sync$|migrate$|gate-(acquire|release)|mirror-apply)/;
  // `mirror-apply` WRITES TO DISK (approving a pending row ⇒ overwrites a file in `docs/`…), so it
  // belongs to this class even though its name does not start with `set-`. Caught during a manual test after opening the app:
  // a writing endpoint reachable by GET is a write path that needs only a URL.
  // `mirror-queue`/`mirror-diff` ONLY READ ⇒ deliberately NOT anchoring a bare `mirror-`, otherwise those two
  // constantly-reading surfaces would get 405 — exactly the `sync$` lesson right below.
  // `sync$`/`migrate$` are anchored at the end ON PURPOSE: my first version wrote a bare `sync|migrate` and it wrongly
  // caught `/sync-pulse` + `/sync-status` — two READ-ONLY endpoints the UI calls by GET
  // constantly. A security rule that overreaches breaks exactly what it meant to protect.

  const guard = (req: IncomingMessage, res: ServerResponse): boolean => {
    const verdict = checkLoopback(req);
    if (!verdict.ok) {
      res.writeHead(403, { "content-type": "text/plain" });
      res.end(
        verdict.why === "cross-site request"
          ? "forbidden (cross-site request)"
          : "forbidden (zemory ui only serves the local page)",
      );
      return false;
    }
    const p = (req.url ?? "/").split("?")[0];
    if (MUTATING.test(p) && req.method !== "POST") {
      res.writeHead(405, { "content-type": "text/plain", allow: "POST" });
      res.end("method not allowed (state-changing endpoints require POST)");
      return false;
    }
    return true;
  };

  const server = createServer(alwaysAnswers(async (req, res) => {
    if (!guard(req, res)) return;
    const u = new URL(req.url ?? "/", "http://x");
    const p = u.pathname;
    const rootP = u.searchParams.get("root") || undefined;
    const target = rootP ?? root();
    // `target` is the host path (the store keys projects by it); `targetLocal` is where this process opens it - the
    // same path natively, a mount in the Docker container (plan/30 §3 a, util/hostpath.ts)
    const targetLocal = toLocalPath(target);
    // Identity probe: lets a second `zemory ui` tell "our UI already owns
    // this port" from "some other app grabbed 4444" — cheap, no work done.
    // `lang` rides on /ping — the FIRST and cheapest call the shell makes — so the UI can fix its
    // language before any widget renders. It used to arrive only with /memory-status (7–74 s cold),
    // while the rail chip and Drive card had already painted through t() in the default 'vi' and
    // were never repainted: every cold start showed Vietnamese on an English screen (2026-09-07).
    // `...liveFlags()` carries both `lang` (the old path, key name kept) and the three switches
    // hybrid/rerank/scope/pathsWatch. This is the app's CHEAPEST call (~100 ms) and the first
    // one the FE fires, so the switches light up correctly on the very first draw instead of waiting for `/memory-status`.
    if (p === "/ping") return json(res, { app: "zemory", ui: true, pid: process.pid, version: APP_VERSION, host: hostname(), runtime: RUNTIME, ...liveFlags() });
    // Agent mail (plan/40 §4): a hook asks whether the repo of its session has unread letters. Counts and sender hosts
    // only - no subject, no body: the letter itself is read with `zemory msg read` inside the session.
    if (p === "/mail/unread") {
      const { unreadFor } = await import("./memory/mail.js");
      const rows = unreadFor(u.searchParams.get("repo") ?? "");
      return json(res, { unread: rows.length, from: [...new Set(rows.map((r) => r.env.from.host))] });
    }
    // One repo's mail on THIS machine, both directions (plan/41 §6b): a phone merges it with the other machines' into the
    // repo's chat room. Without `repo`: the repos that have any mail, so the room list needs no second source; with
    // `since` too, the heads of the letters that landed after it, for the company view of the Chat page.
    if (p === "/mail/thread") {
      const { letterHeads, listInbox, listOutbox, repoKey } = await import("./memory/mail.js");
      const since = Date.parse(u.searchParams.get("since") ?? "");
      if (!u.searchParams.get("repo") && since > 0) return json(res, { host: hostname(), letters: letterHeads(new Date(since).toISOString()) });
      const inbox = listInbox(500);
      const outbox = listOutbox(500);
      const want = u.searchParams.get("repo");
      if (!want) {
        const repos = new Set<string>();
        for (const r of inbox) repos.add(repoKey(r.env.to.repo));
        for (const r of outbox) repos.add(repoKey(r.env.from.repo));
        return json(res, { host: hostname(), repos: [...repos].sort() });
      }
      const k = repoKey(want);
      // the room = every letter with this repo at EITHER end (an agent's letters, and the person's to it); a letter held
      // in both boxes (a local one) is listed once
      const inRoom = (e: { from: { repo: string }; to: { repo: string } }) => repoKey(e.to.repo) === k || repoKey(e.from.repo) === k;
      const seen = new Set<string>();
      const letters = [
        ...inbox.filter((r) => inRoom(r.env)).map((r) => ({ dir: "in", env: r.env, at: r.receivedAt, readAt: r.readAt })),
        ...outbox.filter((r) => inRoom(r.env)).map((r) => ({ dir: "out", env: r.env, at: r.queuedAt, ackedAt: r.ackedAt })),
      ]
        .filter((x) => !seen.has(x.env.id) && Boolean(seen.add(x.env.id)))
        .sort((a, b) => a.env.sentAt.localeCompare(b.env.sentAt));
      const { getPeerNames } = await import("./config/settings.js");
      const hosts = [hostname(), ...Object.values(getPeerNames()).filter((h) => h && h.toLowerCase() !== hostname().toLowerCase())];
      return json(res, { host: hostname(), repo: k, hosts: [...new Set(hosts)], letters });
    }
    // Phones paired with this machine (plan/41 §4): list · pair (a QR the phone's camera opens the app with) · revoke.
    // A phone can never call these (the phone door refuses `/phone/`): pairing is done at the machine.
    // The project chat's sessions (plan/41 §6b): this repo's agent sessions, newest first, each with whether it is working
    // now (session-live.ts). Read from the GM, so a session of another machine of the cluster shows too (its `host` says
    // where a letter to it goes); only this machine's own sessions can say `busy`.
    if (p === "/chat/sessions") {
      const repo = (u.searchParams.get("repo") ?? "").trim().toLowerCase();
      if (!repo) return json(res, { sessions: [] });
      const { busyRepos, busySessions } = await import("./memory/session-live.js");
      const { listInbox, listOutbox, repoKey } = await import("./memory/mail.js");
      const { ranAlone } = await import("./modules/chat/sessions.js");
      const busy = busySessions();
      // a letter woke this repo (no prompt hook for that turn): the repo's newest session HERE is the one working
      const repoBusy = busyRepos().get(repo) ?? null;
      const me = hostname().toLowerCase();
      const base = (x: unknown) => String(x ?? "").replace(/[\\/]+$/, "").split(/[\\/]/).pop()?.toLowerCase() ?? "";
      // working sessions only: the host's memory notes (claude-code-memory, one per note) are not a conversation to chat in
      // (measured 2026-11-19: 10 of the 20 rows of the picker were notes)
      const found = (querySessions(80, 0, { q: repo, light: true }).items as Array<Record<string, unknown>>)
        // mail threads (zemory-mail) are letters, shown inline in the thread at their time, not a session to chat in
        .filter((s) => base(s.project) === repo && s.source !== "claude-code-memory" && s.source !== "zemory-mail")
        .slice(0, 20);
      const newestHere = found.find((s) => String(s.host ?? "").toLowerCase() === me)?.sessionId;
      const sessions = found.map((s) => {
        const sid = String(s.sessionId);
        const since = busy.get(sid) ?? (repoBusy && sid === newestHere ? repoBusy : null);
        return { ...s, busy: Boolean(since), busySince: since, run: String(s.host ?? "").toLowerCase() === me && s.source === "claude-code" && ranAlone(sid) };
      });
      // what the person wrote to this repo lately: the chat places each letter in the thread at its time (a letter is not a
      // prompt, so the session's record never holds it as one), and marks the ones newer than the last message as waiting
      const cut = Date.now() - 24 * 60 * 60_000;
      const fromPerson = (e: { from: { host: string; repo: string } }) => e.from.repo === "user" || /^phone-/.test(e.from.host);
      const sent = [...listInbox(200).map((r) => r.env), ...listOutbox(200).map((r) => r.env)]
        .filter((e) => fromPerson(e) && repoKey(e.to.repo) === repo && Date.parse(e.sentAt) > cut)
        .filter((e, i, a) => a.findIndex((x) => x.id === e.id) === i)
        .map((e) => ({ id: e.id, body: e.body, sentAt: e.sentAt, to: e.to.host }));
      return json(res, { host: hostname(), sessions, sent });
    }
    // The cluster as seen from this machine (plan/41 §6f): a phone linked here lists every machine and reaches the linked
    // ones through this one
    if (p === "/cluster") {
      const { clusterMachines } = await import("./memory/channel/index.js");
      return json(res, { host: hostname(), machines: clusterMachines() });
    }
    if (p === "/phone/list") return json(res, { host: hostname(), phones: (await import("./memory/phone.js")).listPhones().map((x) => ({ name: x.name, createdAt: x.createdAt })) });
    // plan/42 prototype: the Accounts page from what sits on this machine only (no network call, no write to an agent's files)
    // the page never waits for the look: it runs behind the answer and the next load shows what it found
    if (p === "/accounts-web") void recheckSignedLanes().catch(() => undefined); // behind the answer (16/12, PC: the page waited up to 12 s)
    if (p.startsWith("/accounts") || p.startsWith("/agents") || p.startsWith("/chat/") || p === "/page/settings" || p === "/reviews") { // plan/42 accounts · plan/44 the management tree · plan/45 the live sessions · plan/46 the reviews of the laws
      const r = await (await import("./modules/routes.js")).moduleRoute(req, p);
      // the web rows say whether the daemon is watching their sign-in window now (the page reads again while it is)
      if (p === "/accounts-web" && r && Array.isArray((r as { rows?: unknown[] }).rows))
        for (const row of (r as { rows: { platform?: string; slot?: string; watching?: boolean }[] }).rows)
          if (row.platform) row.watching = loginWatch.has(webLaneKey(row.platform, row.slot ?? "main"));
      if (r !== null) return json(res, r);
    }
    if (req.method === "POST" && p === "/phone/pair") {
      const { pairPhone, pairingCode } = await import("./memory/phone.js");
      const { channelIdentity } = await import("./memory/channel/index.js");
      try {
        const ph = pairPhone(u.searchParams.get("name") ?? "");
        const code = pairingCode({ name: ph.name, host: hostname(), fp: channelIdentity().deviceId, token: ph.token });
        // the camera reads a link and opens the app on it (the app's intent filter): nothing to type, nothing to copy
        const link = `zemory://pair?c=${code}`;
        const QRCode = (await import("qrcode")).default;
        const svg = await QRCode.toString(link, { type: "svg", margin: 1, errorCorrectionLevel: "M" });
        // both ways to the phone: the QR its camera scans, and the same code as text to paste
        return json(res, { ok: true, name: ph.name, link, svg, code });
      } catch (e) {
        return json(res, { ok: false, error: e instanceof Error ? e.message : String(e) });
      }
    }
    if (req.method === "POST" && p === "/phone/revoke") {
      const { revokePhone } = await import("./memory/phone.js");
      const { channelIdentity } = await import("./memory/channel/index.js");
      const ok = revokePhone(u.searchParams.get("name") ?? "", { driveDir: getDriveDir() || undefined, deviceId: channelIdentity().deviceId });
      return json(res, { ok });
    }
    // The person writes to a repo's agent from the interface (desktop or phone, plan/41 §6b). From `<this host>/user`, so
    // the agent's answer comes back to the room, not into this machine's own session of that repo.
    if (req.method === "POST" && p === "/mail/send") {
      if (!fromPerson(req.headers)) return json(res, { ok: false, error: NOT_THE_PERSON });
      const body = await readBody(req);
      const { deliverHere, parseAddress, queueMail, sameHost } = await import("./memory/mail.js");
      const parsed = parseAddress(u.searchParams.get("to") ?? "");
      if (!parsed) return json(res, { ok: false, error: "to: <host>/<repo>" });
      // the session the chat has open: the letter files under it in the GM (mail-gm.ts sessionMailThread)
      const session = (u.searchParams.get("session") ?? "").trim().slice(0, 128);
      const to = session ? { ...parsed, session } : parsed;
      // a session at a console of this machine gets the line typed into it (plan/45 §6c); anything else is a letter
      const live = sameHost(to.host, hostname()) || u.searchParams.get("open") === "first" ? await (await import("./modules/chat/routes.js")).sendInto(session, body, u.searchParams, placeOf(req.headers), to.repo) : null;
      if (live) return json(res, live);
      try {
        const o = { to, body, from: { repo: "user" }, id: u.searchParams.get("client")?.slice(0, 64) };
        const env = sameHost(to.host, hostname()) ? deliverHere(o) : queueMail(o);
        return json(res, { ok: true, id: env.id, local: sameHost(to.host, hostname()) });
      } catch (e) {
        return json(res, { ok: false, error: e instanceof Error ? e.message : String(e) });
      }
    }
    // Remote approval (plan/41 §6e). `/approval/ask` is the PermissionRequest hook's: it waits for the answer of a phone or of an
    // open Chat page and returns what the hook prints (the same {stdout, stderr, code} shape as `/hook/<event>`); a phone may
    // never call it (the phone door refuses the path). `/approvals` + `/approval/answer` are the page's and the phone's.
    if (req.method === "POST" && p === "/approval/ask") {
      const payload = payloadOf(await readBody(req));
      // its own dialog shows at once where the page sees the session's screen, and is answered there
      if (await (await import("./modules/chat/routes.js")).seesScreen(payload.session_id)) return json(res, { stdout: "", stderr: "", code: 0 });
      const { askApproval, permissionOutput } = await import("./memory/approvals.js");
      const d = await askApproval(payload);
      return json(res, { stdout: d ? permissionOutput(d) : "", stderr: "", code: 0 });
    }
    if (p === "/approvals") {
      const { lookApprovals } = await import("./memory/approvals.js");
      const { screenAsks } = await import("./modules/chat/routes.js");
      return json(res, { host: hostname(), pending: [...lookApprovals(), ...await screenAsks()] });
    }
    if (req.method === "POST" && p === "/approval/answer") {
      if (!fromPerson(req.headers)) return json(res, { ok: false, error: NOT_THE_PERSON });
      const note = await readBody(req), id = u.searchParams.get("id") ?? "";
      if (id.startsWith("screen:")) return json(res, await (await import("./modules/chat/routes.js")).answerScreen(id, u.searchParams, note, placeOf(req.headers)));
      const { answerApproval } = await import("./memory/approvals.js");
      const ok = answerApproval(id, u.searchParams.get("allow") === "1", note);
      return json(res, { ok, ...(ok ? {} : { error: "no longer waiting (answered, or the dialog took over on the machine)" }) });
    }
    // Hooks over HTTP (plan/30 §5 ②): the host client posts the payload Claude Code handed it; the answer is what the
    // `zemory hook <event>` process would have printed and exited with.
    if (req.method === "POST" && p.startsWith("/hook/")) {
      const payload = payloadOf(await readBody(req, 4 * 1024 * 1024)); // an unreadable one is let through, as the stdin hook does
      // off the event loop (jobs/hookpool.ts); ZEMORY_HOOK_WORKERS=0 runs them here, as before
      const ev = decodeURIComponent(p.slice("/hook/".length)), map = parsePathMap(process.env.ZEMORY_PATH_MAP);
      return json(res, hookPool() ? await hookPool()!.run(ev, payload, map) : relayHook(ev, payload, map));
    }
    // The CLI over HTTP (util/cli-relay.ts): the host's `zemory` when wsl.exe cannot reach the distro. Token + no Origin.
    if (req.method === "POST" && p === "/cli") {
      let body: { argv?: string[]; cwd?: string | null } | null;
      try { body = JSON.parse(await readBody(req, 1024 * 1024)); } catch { body = null; }
      const no = cliRefusal(req.headers, ensureCliToken(), body);
      if (no) {
        res.writeHead(403, { "content-type": "application/json; charset=utf-8" });
        return res.end(JSON.stringify({ error: no }));
      }
      return runCliRelay(res, body!.argv!, body!.cwd ?? null);
    }
    if (req.method === "POST" && p === "/gate-acquire") {
      // A CLI is about to write the memory — pause the scheduler so they don't
      // collide on SQLite (plan 14 §C write gate). Auto-expires; see writegate.ts.
      // `busy` tells the CLI a daemon child (embed/sync) is ALREADY writing, so
      // it can wait instead of colliding (the gate was one-directional before).
      // `?db=` names the store the CLI writes; another store ⇒ not held (writegate.ts `acquireCliWrite`).
      const held = acquireCliWrite(u.searchParams.get("db") ?? undefined);
      return json(res, { ok: true, held, busy: held && daemonJobBusy() !== null });
    }
    if (req.method === "POST" && p === "/gate-release") {
      releaseCliWrite(u.searchParams.get("db") ?? undefined);
      return json(res, { ok: true, held: false });
    }
    // /init-fresh removed 2026-07-27 (audit F2): 0 callers in both the FE and the CLI, and it was
    // an operation that MOVES old docs away. The capability is not lost — `zemory init --fresh` calls
    // freshHarness() directly. A destructive operation should not be open over HTTP when no one uses it.
    // `GET /migrate` REMOVED 2026-09-18: no FE, no CLI, no MCP calls it (measured by comparing every
    // route with every call). The capability is NOT lost — `analyzeMigration()` still runs through the
    // `zemory` CLI (`commands/harness.ts`). Keeping a dead network door just "in case it's needed" is
    // one more place to maintain and to inspect on every audit round.
    if (p === "/check") {
      // Daemon-side 10' cache (2026-08-21): before, EVERY window opening re-measured from scratch and the check pill
      // hung at "…" until done — the user read it as "health turns off when reopened". Now the result lives
      // with the daemon; only `fresh=1` (the ↻ Recheck button) really re-measures — the button keeps its proper meaning.
      const feat = u.searchParams.get("feature") ?? "";
      // Key by the RESOLVED root, not the raw query: two callers that mean the same project (one
      // passing `?root=`, one relying on the default) must share a cache entry, and a fallback that
      // changes the root must not serve the previous root's verdict.
      const key = `${feat}|${target}`;
      const hit = checkCache.get(key);
      // Stale-while-revalidate (26/11: hiding hides only the interface and turns nothing off, yet it ran again): a window
      // opened after the 10' mark waited for every check to run again from scratch, its rows sitting on "…". The last
      // verdict is answered at once and a stale one is measured again in the background; only `fresh=1` (the user's ↻)
      // waits for a new measurement.
      if (u.searchParams.get("fresh") !== "1" && hit) {
        if (Date.now() - hit.at >= 600_000 && !checkRunning.has(key)) {
          checkRunning.add(key);
          void runCheckOffLoop(feat, target)
            .then((r) => checkCache.set(key, { at: Date.now(), r }))
            .catch(() => {})
            .finally(() => checkRunning.delete(key));
        }
        return json(res, hit.r);
      }
      const r = await runCheckOffLoop(feat, target);
      checkCache.set(key, { at: Date.now(), r });
      return json(res, r);
    }
    // `target`, not `rootP`: with no `?root=` these two must still land on the daemon's project
    // (see `root()` above), otherwise they answer about whatever folder Startup happened to use.
    if (p === "/status") return json(res, await gatherStatus(target));
    // `fresh=1` = the user pressed refresh; the poll takes whatever is cached.
    if (p === "/memory-status") return json(res, await dashboardMemory({ fresh: u.searchParams.get("fresh") === "1" }));
    if (p === "/sync-pulse") {
      // FAST BEAT: only the numbers a scan just changed — how much Drive is still
      // missing, and the Sources tree. All cheap queries (measured: ~0.2 s total), NOT touching
      // vector/token/file size.
      //
      // Why separate from /memory-status: the three panels This machine · Sources · Drive sit side by side
      // because they ARE RELATED (user 2026-07-27) — after a scan Drive must show what is missing
      // AT ONCE. But /memory-status bundles `vectorCoverage()` so the user had to wait ~69 s to
      // see the numbers jump (stuck a very long time before it updated). Coverage was optimised 38 s → 0.58 s, but it is still
      // WRONG to make an instant update go through the whole heavy package: whatever must be instant
      // must have its own path, not depending on the heaviest thing in the package.
      {
        // Comes with the health light — /sync-pulse is the FRESH path of the Drive card, without the light here
        // right when a report is needed most (just scanned/just synced) the card would draw a version without the light.
        const prog = await driveSyncProgressAsync();
        // Comes with the channel ON/OFF flag: the Drive card draws from BOTH paths (/memory-status on load, /sync-pulse when
        // fresh). Missing the flag on one path makes the surface appear and disappear depending on which path arrives last.
        return json(res, { drive: { ...prog, on: getDriveOn(), health: driveHealthNow(prog) }, scopeTree: safeScopeTree() });
      }
    }
    if (p === "/set-lang") {
      // Do NOT invalidate the dashboard cache here. tr() (server-side i18n) is used
      // only by status.ts and checks.ts — NOTHING in the /memory-status payload is
      // server-localized, so the cached memory snapshot stays valid across a language
      // change. Busting it forced every language click through the two full-table
      // scans (the reported multi-second delay). /status and /check ARE localized,
      // and the client refetches those (not memory) after a language change.
      setLang(u.searchParams.get("lang") ?? "vi");
      return json(res, { ok: true, lang: getLang() });
    }
    if (p === "/set-hybrid") {
      setHybridSetting(u.searchParams.get("on") === "1");
      return json(res, { ok: true, hybrid: getHybridSetting() });
    }
    if (p === "/set-rerank") {
      setRerankSetting(u.searchParams.get("on") === "1");
      return json(res, { ok: true, rerank: getRerankSetting() });
    }
    // /ui-state + /set-ui-state retired along with the old cockpit (2026-07-27). They existed
    // because the cockpit bound a random port on each run so localStorage (keyed by
    // origin) lost the layout. What the page keeps now goes through /page/settings (config/page-settings.ts).
    // The old source is in attic/frontend-cockpit/.
    if (p === "/set-scope-exclude") {
      // Toggle one provenance lane in/out of the exclude list (sync + recall).
      const lane: ScopeLane = {};
      const o = u.searchParams.get("origin");
      const h = u.searchParams.get("host");
      const s = u.searchParams.get("source");
      if (o) lane.origin = o;
      if (h) lane.host = h;
      if (s) lane.source = s; const a = u.searchParams.get("account"); if (a) lane.account = a; // a web account lane (v24): without it a per-account switch filtered the whole source
      const exclude = u.searchParams.get("on") === "1";
      if (lane.origin || lane.host || lane.source) {
        setScopeExclude(toggleLane(getScopeExclude(), lane, exclude));
        // scopeTree/scopeExcluded/scopeRules in the snapshot are now stale, but
        // message/vector counts are not — soft-invalidate so the next poll shows
        // the change cheaply without re-running the full-table scans.
        invalidateDashboardSoft();
      }
      return json(res, { ok: true, scopeExcluded: getScopeExclude().length });
    }
    if (req.method === "POST" && p === "/set-drive-on") {
      // Flips the CHANNEL, does not touch the PATH. Turn off then on again and it carries on, no need to find the folder again.
      setDriveOn(u.searchParams.get("on") === "1");
      // The dashboard has a CACHE; without clearing it the surface still reads the old copy and the switch "flipped but nothing changed"
      // — exactly the case measured 2026-09-17: the endpoint returned on=true while the page still held on=false.
      invalidateDashboard();
      return json(res, { ok: true, on: getDriveOn() });
    }
    if (p === "/set-drive") {
      const path = (u.searchParams.get("path") ?? "").trim();
      setDriveDir(path);
      // The Link click needs a FRESH verdict (the user just typed a new path) — blocks with an 8 s cap, not forever.
      return json(res, probeDriveFresh(path));
    }
    if (p === "/doc") {
      return json(res, readDoc(targetLocal, u.searchParams.get("file") ?? ""));
    }
    if (p === "/harness-files") {
      return json(res, listHarnessFiles(targetLocal));
    }
    if (p === "/standard-bundles") {
      // EVERY template set on disk + the readable file tree of each set. The Harness screen draws chips and the tree
      // from HERE, so adding a set to `docs_template/` makes it show up at once — before, both chips
      // and tree were hard-coded in `app.html` (2 chips for 5 sets, 8 rows for 20 files).
      return json(res, {
        bundles: listTemplateBundles().map((b) => {
          const files = listBundleDocs(b.dir);
          return {
            ...b,
            files,
            // Only sets with `agent/03_STRUCTURE.md` can build the tree + routing; distribution sets
            // cannot, and the surface must SAY so instead of leaving a dead tab.
            hasStructure: files.includes("agent/03_STRUCTURE.md"),
          };
        }),
      });
    }
    if (p === "/harness-sets" || p === "/harness-catalog" || p === "/harness-part") {
      // The Harness screen (docs/plan/31): HS and the sets beside it, read in a worker (HS sits on a mount under Docker)
      const call: [string, unknown[]] =
        p === "/harness-sets" ? ["listSets", []] : p === "/harness-catalog" ? ["catalogView", []] : ["partText", [u.searchParams.get("shelf") ?? "", u.searchParams.get("folder") ?? "", (u.searchParams.get("lang") ?? "").replace(/[^a-z]/g, "").slice(0, 2)]];
      const w = await runInWorker<unknown>("docs/harness-screen.js", call[0], call[1], 120_000);
      return json(res, w.ok ? { ok: true, value: w.value } : { ok: false, error: w.error });
    }
    if (req.method === "POST" && (p === "/harness-check" || p === "/harness-preview" || p === "/harness-save")) {
      // a draft set: checked as the user builds it, saved (assembled into its folder beside HS) on confirm
      const chunks: Buffer[] = [];
      let total = 0;
      for await (const c of req) {
        total += (c as Buffer).length;
        if (total > 1024 * 1024) return json(res, { ok: false, error: "draft too large" });
        chunks.push(c as Buffer);
      }
      let draft: unknown;
      try {
        draft = JSON.parse(Buffer.concat(chunks).toString("utf8"));
      } catch {
        return json(res, { ok: false, error: "the draft is not JSON" });
      }
      // check: problem codes the cockpit words in its own language · preview: what Save would write · save: its result
      const fn = p === "/harness-check" ? "draftReport" : p === "/harness-preview" ? "draftPreview" : "saveDraft";
      const w = await runInWorker<unknown>("docs/harness-screen.js", fn, [draft], 300_000);
      return json(res, w.ok ? { ok: true, value: w.value } : { ok: false, error: w.error });
    }
    if (p === "/folder-tree") {
      // Annotated folder tree for the project's Graph sub-tab (structure view).
      // in a worker: a tree walk through a Docker mount is minutes, and the daemon must keep answering meanwhile
      const w = await runInWorker<FolderTree>("docs/structure-tree.js", "buildFolderTree", [targetLocal], 600_000);
      // the root goes back as the host names it (the parity run caught /host/zemory leaking out)
      return json(res, w.ok ? { ...w.value, root: toHostPath(w.value.root) } : { root: target, usedSlots: [], unknownDirs: [], tree: [], error: w.error });
    }
    if (p === "/workspace-graph") {
      // Level 1 of the four-level graph (plan/13 §0c): the repos of this repo's workspace and the owner / uses lines.
      try {
        // the repos come back as host paths: the cockpit sends one back as `?root=` when a repo is opened
        const w = await runInWorker<WorkspaceGraph>("memory/graph/graph-standard.js", "buildWorkspaceGraph", [targetLocal], 600_000);
        if (!w.ok) throw new Error(w.error);
        const wg = w.value;
        return json(res, { ...wg, base: wg.base && toHostPath(wg.base), nodes: wg.nodes.map((n) => ({ ...n, root: toHostPath(n.root) })) });
      } catch (e) {
        return json(res, { base: "", nodes: [], edges: [], error: e instanceof Error ? e.message : String(e) });
      }
    }
    if (p === "/graph-fitness-history") {
      // Fitness trend over time. One row per real graph rebuild, so
      // the X axis is the beat of CODE CHANGES, not the beat of opening the tab. Empty for a new project —
      // the series starts from the first build, the past is not invented (constitution article 12).
      return json(res, { points: fitnessHistory(target) });
    }
    if (p === "/code-graph") {
      // Derived graph (nodes=files) + fitness (plan 13 §9 Phase A) + AST symbols
      // (Phase B, fail-open). Cached per project + source signature so a graph-tab
      // open doesn't re-parse every file each poll.
      // the disk half runs in a worker: through a Docker mount the synchronous build held the event loop for minutes
      const parts = await codeGraphParts(targetLocal);
      if (!parts) return json(res, { nodes: [], edges: [], error: "code graph build failed" });
      const { graph: g, fitness, builtAt, sig } = parts;
      // Records the fitness mark HERE, not in getCodeGraph: the daemon serving a project's graph is
      // the only place that can observe "this project just changed code". Put in
      // getCodeGraph, every test building a temp repo would also write into the REAL global_memory.db.
      // recordFitness skips itself when the source signature is unchanged ⇒ a cache hit spawns no row.
      recordFitness(target, fitness, { sig, builtAt, files: g.stats.files, edges: g.stats.edges });
      // TWO EDGE KINDS, CLEARLY LABELLED (constitution article 13 — inferred edges must NOT pretend to be
      // declared). Before, the payload only had `imports` and NO labels at all, so the
      // `calls` edge (Phase C, built since 07-21) was only usable via the CLI, the UI could not see it.
      const edges: {
        from: string;
        to: string;
        kind: string;
        rel: "declared" | "inferred";
        count?: number;
        confidence?: string;
        /** `api` edge: the FE→BE routes this edge represents (collapsed to file level) */
        routes?: string[];
        /** stable id for citation — stamped after all 3 edge layers are merged */
        eid?: string;
      }[] = g.edges.map((e) => ({ ...e, kind: "imports", rel: "declared" as const }));
      // calls (one edge per file pair, none where an import edge exists) and the api seam (plan 13 §4: which BE route
      // an FE file calls), both inferred - built in the worker (memory/graph/graph-disk.ts)
      for (const v of parts.calls) edges.push({ ...v, kind: "calls", rel: "inferred" });
      for (const s of parts.seams) {
        edges.push({ from: s.from, to: s.to, kind: "api", rel: "inferred", confidence: s.confidence, count: s.count, routes: s.routes });
      }
      // touchedBy = number of agent sessions that ever touched the file (graph ↔ memory, 0 LLM). It is an ATTRIBUTE
      // of the node, NOT built into edges: joining every pair of files from the same session would explode N².
      let touched: Record<string, number> = {};
      let digests = 0;
      try {
        const idx = buildTouchIndex(target);
        digests = idx.digests;
        for (const n of g.nodes) {
          const c = touchesFor(idx, n.id).count;
          if (c) touched[n.id] = c;
        }
      } catch {
        touched = {};
      }
      // callSites are Phase-C raw material for the CLI (impact/callers) — heavy
      // and unrendered in the page, so they stay out of the payload.
      // The `type` of a FILE node = the SLOT ROLE declared in the standard (SLOT_ROLES, 68 slots).
      // Before, the graph had exactly one node type ("file") even though the role was already there.
      const nodes: Record<string, unknown>[] = g.nodes.map((n) => ({
        ...n,
        type: n.slot ?? "(ngoài chuẩn)",
        touchedBy: touched[n.id] ?? 0,
      }));
      // The TAXONOMY layer FROM THE STANDARD (plan 13 §4 specified it long ago, only now wired into the UI):
      // hp_dieu · skill · plan_spec · harness_doc · slot · concern + routing/contains/
      // references edges. All DECLARED kinds — deterministic parsing, 0 LLM (constitution articles 6/13).
      let stdStats: unknown = null;
      const std = parts.standard;
      if (std) {
        for (const n of std.nodes) nodes.push({ ...n, loc: 0, bytes: 0, symbols: [], fanIn: 0, fanOut: 0, touchedBy: 0 });
        for (const e of std.edges) edges.push({ from: e.from, to: e.to, kind: e.kind, rel: "declared" });
        stdStats = std.stats;
      }
      // ── NODE STATUS: DEAD PATHS (plan/13 §4c — user settled 2026-09-16 "report it as
      //    node status"). Source = the sweep's state, NO live scanning: the same `newlyDead` set as the chip
      //    rail + the in-use Projects card badge, so three surfaces do not state three different numbers (plan/21 §5.5b).
      //    `pathsWatch` OFF ⇒ nothing is painted: off means every surface goes silent AT ONCE, the graph is no exception.
      let deadTotal = 0;
      if (getPathsWatch()) {
        try {
          const byFile = deadPathsByFile(loadPathsState(pathsStateFile()), target);
          // Looks up by BOTH keys. Standard-layer nodes carry their own id (`doc:agent/05_TODO.md`,
          // `plan:12_x.md`) rather than a path, so looking up only `id` misses them and spawns
          // a second `doc_file` for THE SAME file — exactly what `plan/13 §4c` forbids. Measured before
          // the patch, on `_Warehouse_Old`: `docs/agent/05_TODO.md` and `docs/plan/01_*.md`
          // showed up twice. `src` is where a standard node declares which file it was generated from.
          const nodeById = new Map<string, Record<string, unknown>>();
          for (const n of nodes) {
            nodeById.set(n.id as string, n);
            const src = n.src as string | undefined;
            if (src && !nodeById.has(src)) nodeById.set(src, n);
          }
          for (const [file, hits] of byFile) {
            deadTotal += hits.length;
            const existing = nodeById.get(file);
            if (existing) {
              // A file that IS ALREADY a node (source code, `plan_spec`, `harness_doc`) ⇒ only attach attributes.
              // Spawning a second node for the same path creates two truths about one file.
              existing.deadPaths = hits.length;
              existing.deadAt = hits.slice(0, 8);
              continue;
            }
            // Not a node yet: build one CONDITIONALLY. Measured 2026-09-16 on `_Warehouse_Old`:
            // 24/24 newly dead paths were in `.md`, while the code layer only has nodes for source code and the
            // standard layer only covers `docs/agent/*` + `docs/plan/*` ⇒ 15/24 had nothing to paint. The node appears
            // BECAUSE it is broken and disappears once no longer broken; building nodes for EVERY `.md` would drown the graph.
            const dir = file.includes("/") ? file.slice(0, file.lastIndexOf("/")) : "";
            const n: Record<string, unknown> = {
              id: file,
              label: file.slice(file.lastIndexOf("/") + 1),
              dir,
              type: "doc_file",
              loc: 0,
              bytes: 0,
              symbols: [],
              fanIn: 0,
              fanOut: 0,
              touchedBy: 0,
              deadPaths: hits.length,
              deadAt: hits.slice(0, 8),
            };
            nodes.push(n);
            nodeById.set(file, n);
            // Hung onto the tier that contains it so the "by folder" layout does not leave the node floating mid-canvas.
            if (dir) edges.push({ from: `layer:${dir}`, to: file, kind: "contains", rel: "declared" });
          }
        } catch {
          /* fail-open (constitution article 9): broken state/missing `where` ⇒ the graph still builds, just without red paint */
        }
      }
      // Node degree computed over ALL edges (including standard edges) — otherwise
      // hp_dieu/skill/slot nodes all have degree 0 ⇒ drawn as tiny dots, no labels, as good as invisible.
      const deg: Record<string, { i: number; o: number }> = {};
      for (const e of edges) {
        (deg[e.from] ??= { i: 0, o: 0 }).o++;
        (deg[e.to] ??= { i: 0, o: 0 }).i++;
      }
      for (const n of nodes) {
        const d = deg[n.id as string];
        if (d && !n.loc) {
          n.fanIn = d.i;
          n.fanOut = d.o;
        }
      }
      // Every edge gets a STABLE id so it can be cited (`edge:9f2c…`). Stamped HERE,
      // after all THREE layers are merged (imports · calls · standard) — doing it per layer would surely
      // miss one layer, and when one is missed exactly those edges are the ones whose source cannot be cited.
      for (const e of edges) e.eid = edgeId(e.from, e.to, e.kind, e.rel);
      return json(res, {
        ...g,
        nodes,
        edges,
        fitness,
        builtAt,
        touchDigests: digests,
        // Total number of NEWLY DEAD paths being painted on the graph (0 when `pathsWatch` is off). The surface uses it
        // for the legend entry — the same number the rail chip reports, not a second count.
        deadPaths: deadTotal,
        standard: stdStats,
      });
    }
    if (req.method === "POST" && p === "/pick-folder") {
      // Native OS folder-browse dialog (Windows: WinForms FolderBrowserDialog via
      // PowerShell — no extra native dependency, runs on the same interactive
      // desktop session as the daemon). Script goes through -EncodedCommand
      // (base64 UTF-16LE): not subject to ExecutionPolicy (unlike a .ps1 file,
      // verified — Restricted policy blocks -File but not -Command/-EncodedCommand
      // on this machine) and side-steps all argv-quoting pitfalls. Fail-open:
      // unsupported OS or a cancelled picker both return ok:false so the UI falls
      // back to manual path entry.
      if (process.platform !== "win32") return json(res, { ok: false, unsupported: true });
      const start = u.searchParams.get("start") ?? "";
      const psQuote = (s: string): string => `'${s.replace(/'/g, "''")}'`;
      const startLine = start && existsSync(start) ? `$f.SelectedPath = ${psQuote(start)}` : "";
      const script = [
        "Add-Type -AssemblyName System.Windows.Forms",
        "$f = New-Object System.Windows.Forms.FolderBrowserDialog",
        `$f.Description = ${psQuote("Chọn folder project")}`,
        startLine,
        'if ($f.ShowDialog() -eq "OK") { Write-Output $f.SelectedPath }',
      ]
        .filter(Boolean)
        .join("\r\n");
      const encoded = Buffer.from(script, "utf16le").toString("base64");
      try {
        const { stdout } = await execFileP("powershell.exe", ["-NoProfile", "-NonInteractive", "-STA", "-EncodedCommand", encoded], {
          timeout: 120_000,
        });
        const picked = stdout.trim();
        return json(res, { ok: true, path: picked || null });
      } catch (e) {
        return json(res, { ok: false, error: String((e as Error).message || e) });
      }
    }
    if (req.method === "POST" && p === "/pick-file") {
      // Native OS file-open dialog (Windows: WinForms OpenFileDialog via PowerShell,
      // -EncodedCommand — same rationale as /pick-folder). `filter` is a WinForms
      // filter spec ("SQLite DB (*.db)|*.db"); `start` seeds the initial folder.
      // Fail-open: unsupported OS / cancel → ok:false, UI falls back to typing.
      if (process.platform !== "win32") return json(res, { ok: false, unsupported: true });
      const start = u.searchParams.get("start") ?? "";
      const filter = u.searchParams.get("filter") || "All files (*.*)|*.*";
      const psQuote = (s: string): string => `'${s.replace(/'/g, "''")}'`;
      const startDir = start && existsSync(start) ? (statSync(start).isDirectory() ? start : dirname(start)) : "";
      const startLine = startDir ? `$f.InitialDirectory = ${psQuote(startDir)}` : "";
      const script = [
        "Add-Type -AssemblyName System.Windows.Forms",
        "$f = New-Object System.Windows.Forms.OpenFileDialog",
        `$f.Filter = ${psQuote(filter)}`,
        startLine,
        'if ($f.ShowDialog() -eq "OK") { Write-Output $f.FileName }',
      ]
        .filter(Boolean)
        .join("\r\n");
      const encoded = Buffer.from(script, "utf16le").toString("base64");
      try {
        const { stdout } = await execFileP("powershell.exe", ["-NoProfile", "-NonInteractive", "-STA", "-EncodedCommand", encoded], {
          timeout: 120_000,
        });
        const picked = stdout.trim();
        return json(res, { ok: true, path: picked || null });
      } catch (e) {
        return json(res, { ok: false, error: String((e as Error).message || e) });
      }
    }
    if (req.method === "POST" && p === "/add-project") {
      // Link a DISCOVERED project (has sessions but not in the registry) into
      // zemory's managed list, and pin it. rememberProject skips scratch roots.
      const root = u.searchParams.get("root") ?? ""; // a path TYPED in the Add dialog (check=1) must be a folder here (15/12)
      if (root && u.searchParams.get("check") === "1" && !existsSync(root)) return json(res, { ok: false, error: "nofolder" }); else if (root) {
        rememberProject(root);
        pinProject(root, true);
      }
      return json(res, { ok: !!root, knownProjects: listKnownProjects() });
    }
    if (req.method === "POST" && p === "/merge-project") {
      // Reassign a discovered folder's sessions into a target project (user-driven
      // merge, e.g. a subfolder into its parent). Repoints project_root AND pins it
      // (project_pinned=1) so the next scan's COALESCE upsert can't revert it to cwd.
      // The original folder stays intact in sessions.cwd — no source is destroyed.
      const from = u.searchParams.get("from") ?? "";
      const to = u.searchParams.get("to") ?? "";
      if (!from || !to) return json(res, { ok: false, error: "from/to required" });
      const db = openMemory();
      try {
        const moved = db.prepare("UPDATE sessions SET project_root = ?, project_pinned = 1 WHERE lower(project_root) = lower(?)").run(to, from).changes ?? 0;
        invalidateDashboard();
        return json(res, { ok: true, moved });
      } finally {
        db.close();
      }
    }
    if (req.method === "POST" && p === "/pin-project") {
      // Pin keeps a project on the tab bar; unpinned ones fall back to recency.
      const ok = pinProject(u.searchParams.get("root") ?? "", u.searchParams.get("on") === "1");
      return json(res, { ok, knownProjects: listKnownProjects() });
    }
    if (req.method === "POST" && p === "/forget-project") {
      // Removes the project from zemory's picker ONLY — the folder, its docs and
      // its memory data are untouched (use `memory forget` to drop memory).
      const ok = forgetProject(u.searchParams.get("root") ?? "");
      return json(res, { ok, knownProjects: listKnownProjects() });
    }
    if (p === "/paths-fix") {
      // Repair PROPOSALS for one linked repo's newly-dead paths (plan/21 §5.6). Runs the monitor for that root (≈0,5 s),
      // so it is fetched lazily when the dialog opens, per repo that has something — not on every /harness-updates.
      const root = u.searchParams.get("root") ?? "";
      const known = listKnownProjects().find((k) => k.root.toLowerCase() === root.toLowerCase());
      if (!known) return json(res, { ok: false, error: "not a linked project" });
      try {
        const r = pathsFixProposals(loadContext(known.root), { newlyOnly: true });
        return json(res, { ok: true, root: known.root, proposals: r.proposals, newlyDead: r.monitor.newlyDead.length });
      } catch (e) {
        return json(res, { ok: false, error: e instanceof Error ? e.message : String(e) });
      }
    }
    if (req.method === "POST" && p === "/paths-fix-apply") {
      // The click IS the consent to write into THAT repo, for THOSE lines (same doctrine as /harness-apply). Each fix is
      // re-checked against the live line (`applyFix` refuses stale proposals); then the monitor re-runs so the chip and
      // the state file reflect the repair immediately instead of at the next 30′ sweep.
      const root = u.searchParams.get("root") ?? "";
      const known = listKnownProjects().find((k) => k.root.toLowerCase() === root.toLowerCase());
      if (!known) return json(res, { ok: false, error: "not a linked project" });
      let fixes: Array<{ file: string; line: number; from: string; to: string }> = [];
      try {
        const raw = JSON.parse(u.searchParams.get("fixes") ?? "[]") as unknown;
        if (Array.isArray(raw)) fixes = raw.filter((f): f is { file: string; line: number; from: string; to: string } => !!f && typeof f === "object" && typeof (f as { file?: unknown }).file === "string" && typeof (f as { to?: unknown }).to === "string");
      } catch {
        return json(res, { ok: false, error: "bad fixes payload" });
      }
      const results = fixes.map((f) => applyFix(known.root, f));
      let newlyDead: number | null = null;
      try {
        newlyDead = monitorPaths(loadContext(known.root)).monitor.newlyDead.length;
      } catch {
        /* fail-open: the writes happened; the next sweep refreshes the state */
      }
      return json(res, { ok: results.every((r) => r.ok), results, newlyDead });
    }
    if (req.method === "POST" && p === "/harness-apply") {
      // The "Update repo" button in the update dialog (2026-08-29: it updates at once). Writes into ANOTHER repo —
      // allowed because the user's click itself is the permission, for EXACTLY that repo, EXACTLY that round (Rule_Gate_44_RepoScope).
      // Does exactly what `zemory sync` + `zemory hook guard` do run inside the repo: fills in MISSING harness files (existing files kept as is —
      // file wins) + regenerates the guard set from the marker + carries standard fixes into existing files (merged, keeping text the repo wrote itself).
      // Does not plug hooks into their runtime.
      const root = u.searchParams.get("root") ?? "";
      const known = listKnownProjects().find((k) => k.root.toLowerCase() === root.toLowerCase());
      if (!known) return json(res, { ok: false, error: "not a linked project" });
      if (!existsSync(known.root)) return json(res, { ok: false, error: "folder is gone" });
      // A kit repo (folder harness): the same pass as `zemory sync` in that repo — docs/kit-sync.ts, one implementation.
      if (repoKit(known.root)) {
        try {
          // the button brings ONE repo up to HS on the daemon's loop: rebuilding the sets (~30 s) is the job of the sync of
          // the repo that changed HS, and a sync of this repo already running is answered at once, not waited on
          const ks = kitSync(known.root, { apply: true, lockWaitMs: 0 });
          if ("error" in ks) return json(res, { ok: false, error: ks.error });
          const steps = ks.assembly.steps;
          const written = steps.filter((s) => s.verdict === "absent" || s.verdict === "clean" || s.verdict === "merged").length;
          const conflicts = steps.filter((s) => s.verdict === "conflict").length;
          const guard = Boolean(ks.guard && !("error" in ks.guard));
          harnessUpdCache = null;
          daemonLog(`[harness-apply] ${known.root}: kit ${ks.assembly.kit.name} · ${written} part(s) written / ${conflicts} conflict(s) · guard ${guard ? "ok" : "skipped"} · off-standard ${ks.todo?.items ?? 0}`);
          // the dialog reads the file-harness fields: parts written count as written, a conflict is a part left for a hand fix
          return json(res, { ok: true, kit: ks.assembly.kit.name, added: [], stdWritten: written, stdSkipped: conflicts, guard, offStandard: ks.todo?.items ?? 0 });
        } catch (e) {
          return json(res, { ok: false, error: e instanceof Error ? e.message : String(e) });
        }
      }
      try {
        const r = ensureHarness(known.root);
        let guard = false;
        try {
          generateGuards(known.root);
          guard = true;
        } catch (e) {
          daemonLog(`[harness-apply] guard ${known.root}: ${e instanceof Error ? e.message : e}`);
        }
        // The STANDARD fix for existing files (plan/26 step ④) — the same operation as `zemory sync --standard --apply`,
        // the same refusal rules (overlapping sections · no mark yet · would lose text the repo wrote itself). The click is the permission.
        const std = applyStandard(known.root, { apply: true });
        // SHARED skills go along with the click (2026-10-04) — same operation as `sync --standard --apply`; hand-edited skills are only reported.
        const sk = applySkills(known.root, { apply: true });
        const skWritten = sk.filter((x) => x.action === "added" || x.action === "replaced").length;
        const skLocal = sk.filter((x) => x.action === "kept-local").length;
        const written = std.filter((x) => x.action === "written").length;
        const skipped = std.filter((x) => x.action === "skipped").length;
        harnessUpdCache = null; // re-measured right away on the next /harness-updates round
        daemonLog(`[harness-apply] ${known.root}: +${r.added.length} file · chuẩn ${written} ghi / ${skipped} bỏ qua · skill ${skWritten} ghi / ${skLocal} sửa tay · guard ${guard ? "ok" : "skipped"}`);
        return json(res, { ok: true, added: r.added, kept: r.present.length, needsReconcile: r.needsReconcile, guard, stdWritten: written, stdSkipped: skipped, skillsWritten: skWritten, skillsLocal: skLocal });
      } catch (e) {
        return json(res, { ok: false, error: e instanceof Error ? e.message : String(e) });
      }
    }
    if (req.method === "POST" && p === "/selfupdate") {
      // The "Update now" button of the update dialog: the same steps and the same latch as `zemory selfupdate` — a local
      // edit the update also changes is asked about, never overwritten. Once built the updater launches the new daemon
      // (detached) and this one exits; the app window reconnects on its heartbeat.
      const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
      if (!existsSync(join(root, ".git"))) return json(res, { ok: false, error: "not a source install (no .git)" });
      // Local edits (plan/27 §2f): only a file the update ALSO changes needs an answer. Without one the dialog gets the list
      // back and asks per file; `?keep=<json list>` is the answer (every other clash takes the new version — its local copy
      // is kept in data/selfupdate-keep/ either way).
      const plan = localChangePlan(root);
      if (!plan.ok) return json(res, { ok: false, error: `git: ${plan.error}` });
      let keepDir = "";
      if (!plan.clash.length && plan.same.length) keepDir = setAsideClashes(root, plan.same, []); // identical: taken, no question
      if (plan.clash.length) {
        const ans = u.searchParams.get("keep");
        if (ans === null) return json(res, { ok: false, clash: plan.clash.map((c) => c.path), dirty: plan.dirty.length });
        let keep: string[];
        try {
          keep = (JSON.parse(ans) as unknown[]).map(String);
        } catch {
          return json(res, { ok: false, error: "keep: not a JSON list" });
        }
        keepDir = setAsideClashes(root, [...plan.clash, ...plan.same], keep);
      }
      // the updater never started ⇒ every clash goes back as it was
      const putBack = (): void => {
        if (keepDir) restoreKept(root, keepDir, true);
      };
      const have = appVersion();
      // HANDS OFF to a process OUTSIDE the daemon — it cannot build in place, and here is why:
      // the daemon runs under `dist/zemory.exe`, Windows LOCKS a loaded image, so `npm run build` calls
      // `clean` which calls `rmSync(dist)` and dies with **EPERM**. Measured 2026-09-18 on the very
      // 89 MB exe running: `EPERM, Permission denied … dist\zemory.exe`. No flag gets around it —
      // a process cannot rebuild the folder it is running from. So the mandatory order is
      // the daemon EXITS first, then the build, then the new version is launched.
      // The worker lives in `backend/scripts/` and NOT `dist/`: inside `dist/` the
      // `clean` step would delete it midway.
      const helper = join(root, "backend", "scripts", "selfupdate-run.mjs");
      if (!existsSync(helper)) {
        putBack();
        return json(res, { ok: false, error: `missing updater: ${helper}` });
      }
      // How npm is invoked is computed HERE (one single source: `platform/npm.ts`) and passed down. The
      // worker deliberately does not decide on its own — one more copy of the logic is exactly what made two places break together.
      const inv = npmInvocation([]);
      const latest = appUpdateStatus()?.latest ?? have;
      // ⚠ Never start the updater with `process.execPath`: the daemon runs as `dist/zemory.exe`, so the updater would lock
      // the very folder it is about to delete (the EPERM this flow exists to avoid). It runs on a copy outside dist/ -
      // Windows lets a running exe be read, never deleted or overwritten (platform/runtime-copy.ts, one helper for all).
      const updaterExe = runtimeOutsideDist("updater", { fresh: true });
      if (updaterExe === process.execPath && underDist(process.execPath, join(installRoot(), "dist"))) {
        putBack();
        return json(res, { ok: false, error: "cannot stage updater binary outside dist/" });
      }
      try {
        spawn(updaterExe, [
          helper,
          "--root", root,
          "--pid", String(process.pid),
          "--kill", "0",
          "--relaunch", "1",
          "--npm-cmd", inv.cmd,
          "--npm-prefix", JSON.stringify(inv.args),
          "--npm-shell", inv.shell ? "1" : "0",
          ...(keepDir ? ["--keep-dir", keepDir] : []),
        ], { detached: true, stdio: "ignore", cwd: root, windowsHide: true }).unref();
      } catch (e) {
        putBack();
        return json(res, { ok: false, error: `cannot start updater: ${e instanceof Error ? e.message : String(e)}` });
      }
      daemonLog(`[selfupdate] bàn giao cho ${helper} (npm qua ${inv.via}) — thoát để nhả khoá dist/`);
      json(res, { ok: true, handoff: true, have, latest });
      // Exits to RELEASE THE LOCK on dist/. The worker waits for exactly this pid to die before building, and it itself
      // launches the new daemon — no launch here, launching early would lock dist/ again.
      setTimeout(() => shutdown("selfupdate"), 800);
      return;
    }
    if (req.method === "POST" && p === "/prune-projects") {
      // "Clean up lost projects" — TWO layers (user settled 2026-08-29): ① registry (linked projects whose folder is gone) as before;
      // ② "not linked" roots of THIS MACHINE whose folder no longer exists: same folder NAME as a linked project ⇒
      // MERGE (repoint project_root + pin, no deletion — same operation as project_merge); no target ⇒ let the UI group them into
      // the "lost folders" group. `?dry=1` only lists so the confirm dialog prints each line before acting.
      const dry = u.searchParams.get("dry") === "1";
      const host = hostname();
      const linked = listKnownProjects().filter((k) => existsSync(k.local));
      const byName = new Map(linked.map((k) => [k.name.toLowerCase(), k.root]));
      const linkedKeys = new Set(linked.map((k) => k.root.toLowerCase()));
      const db = openMemory(currentMemoryDb());
      const merges: { from: string; to: string; n: number }[] = [];
      const gone: { root: string; n: number }[] = [];
      try {
        const roots = db
          .prepare("SELECT project_root AS r, COUNT(*) AS n FROM sessions WHERE host = ? AND project_root IS NOT NULL AND project_root <> '' GROUP BY project_root")
          .all(host) as { r: string; n: number }[];
        for (const x of roots) {
          if (!/^[A-Za-z]:[\\/]/.test(x.r) || linkedKeys.has(x.r.toLowerCase()) || existsSync(x.r)) continue;
          const to = byName.get(basename(x.r).toLowerCase());
          if (to && to.toLowerCase() !== x.r.toLowerCase()) merges.push({ from: x.r, to, n: x.n });
          else gone.push({ root: x.r, n: x.n });
        }
        // Counts on the RAW registry, with the same test as `pruneDeadProjects` — see `deadProjectEntries`.
        const regDead = deadProjectEntries();
        if (dry) return json(res, { ok: true, dry: true, removeReg: regDead.length, merges, gone });
        const upd = db.prepare("UPDATE sessions SET project_root = ?, project_pinned = 1 WHERE project_root = ? AND host = ?");
        let merged = 0;
        db.transaction(() => { for (const m of merges) merged += upd.run(m.to, m.from, host).changes; })();
        const removed = pruneDeadProjects();
        invalidateDashboard();
        daemonLog(`prune-projects: removed ${removed} · merged ${merged} session(s) across ${merges.length} root(s) · gone ${gone.length}`);
        return json(res, { ok: true, removed, merged, mergedRoots: merges.length, grouped: gone.length, knownProjects: listKnownProjects() });
      } finally {
        db.close();
      }
    }
    if (req.method === "POST" && p === "/memory-scan") {
      const r = scan({ deep: u.searchParams.get("deep") === "1" });
      // ONE Scan button does both: sources on the machine, then web chat of the platforms in use.
      // Scan the disk FIRST, because the web part opens a browser and may stop to ask for sign-in —
      // the user must still get the disk scan result in every case. Runs NON-
      // interactively: `scanWeb` opens the window up front and returns 'need-login', the UI asks with a dialog (holding
      // the HTTP request open to wait for a person to sign in hangs the whole daemon).
      // SILENT: the Scan button must not pop browser windows in the user's face (user 2026-08-29). A slot that lost
      // its session ⇒ `need-login` is logged, the tree shows ⚠, and only when the user clicks connect does a window appear — no form opened here.
      const webResults = u.searchParams.get("web") === "0" ? undefined : await scanWebPlatforms(undefined, undefined, { hidden: true });
      invalidateDashboard();
      return json(res, { ...r, web: webResults });
    }
    if (req.method === "POST" && p === "/add-account") {
      // ADD ACCOUNT for a platform: opens a NEW browser profile (the next free slot) so
      // the user can sign in to another account, NOT touching the existing account. Conversations
      // live by account — measured 2026-07-31: 3 Cowork sessions to look up were in another account.
      const platform = u.searchParams.get("platform") ?? "";
      if (!WEB_PLATFORMS.includes(platform)) return json(res, { ok: false, error: `unknown platform '${platform}'` });
      const account = nextAccountSlot(platform);
      const web = await scanWebPlatforms([platform], account);
      // 13/12: Sign in on the Accounts page opened its window and nobody watched it - the sign-in never came back
      if (web[0]?.status !== "done") startLoginWatch(platform, account);
      invalidateDashboard();
      return json(res, { ok: true, account, web, loginView: signInView(web), rows: await liveConnections() });
    }
    if (p === "/linked") {
      // A one-screen static page, shown in the VERY sign-in window after the daemon has received + finished pulling
      // (user settled 2026-08-29: the sign-in loop must have a "signed in" step, not return to the home page).
      // Bilingual on one page (this window has no app language switch); no buttons.
      const who = u.searchParams.get("who") ?? "";
      const plat = u.searchParams.get("platform") ?? "";
      const pulled = Number(u.searchParams.get("pulled") ?? 0);
      const total = Number(u.searchParams.get("total") ?? 0);
      const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c] ?? c);
      const name = plat === "chatgpt" ? "ChatGPT" : plat === "claude" ? "Claude.ai" : esc(plat);
      const html = `<!doctype html><html lang="vi"><head><meta charset="utf-8"><title>Zemory — linked</title>
<style>body{margin:0;min-height:100vh;display:grid;place-items:center;background:#0f1115;color:#e6e6e6;font:15px/1.6 system-ui,Segoe UI,sans-serif}
.card{max-width:520px;padding:32px 36px;border:1px solid #2a2f3a;border-radius:14px;background:#151922;text-align:center}
.ok{font-size:44px;color:#3ddc84;line-height:1}h1{font-size:20px;margin:14px 0 6px}.who{font-weight:700}.n{color:#9aa4b2;font-size:13.5px;margin-top:10px}.en{color:#8a93a0;font-size:13px;margin-top:18px;border-top:1px solid #2a2f3a;padding-top:12px}</style></head>
<body><div class="card"><div class="ok">✓</div><h1>Đã liên kết ${name}</h1><div class="who">${esc(who)}</div>
<div class="n">Đã kéo ${pulled} hội thoại mới · ${total} hội thoại trên tài khoản. Bạn có thể đóng cửa sổ này và quay lại Zemory.</div>
<div class="en">${name} linked as <b>${esc(who)}</b> — pulled ${pulled} new of ${total} conversations. You can close this window and return to Zemory.</div></div></body></html>`;
      res.writeHead(200, { "content-type": "text/html; charset=utf-8" });
      return res.end(html);
    }
    if (p === "/connections") {
      // The "Links" table next to Sources: which sources are connected, which are broken + a reconnect button.
      return json(res, { ok: true, rows: await liveConnections() });
    }
    if (req.method === "POST" && p === "/connect") {
      // The "Link" button of a web source: if a session already exists in the real browser, BORROW it
      // (no password typing); otherwise open a sign-in window and check again.
      const platform = u.searchParams.get("platform") ?? "";
      // `account` may be an IDENTITY (the email of an account row on the tree): look up the slot holding
      // it; no slot ⇒ open a NEW SLOT to sign in to that account, not overwriting someone else's slot.
      const rawAccount = u.searchParams.get("account") ?? undefined;
      const account =
        rawAccount === "new"
          ? freeAccountSlot(platform) // "no account attached" row: sign the owner account into an empty slot
          : rawAccount && rawAccount.includes("@")
            ? (slotOfIdentity(getWebAuth(), platform, rawAccount) ?? freeAccountSlot(platform))
            : rawAccount;
      // no borrow over a profile that already holds a session (13/12: the person's fresh login was swapped out by a borrow and
      // shelved) nor over an open sign-in window: the slot is opened and checked as it is
      const hasOwn = jarHasSession(join(webProfileDir(platform, account), "Default", "Network", "Cookies"), platform) === true;
      const src = (account && account !== "main") || hasOwn || loginWatch.has(webLaneKey(platform, account ?? "main")) ? null : findBorrowSource(platform);
      let backup: string | undefined;
      if (src) {
        const b = borrowCookies({ platform, from: src.from, profile: src.profile, replace: true });
        if (!b.ok) return json(res, { ok: false, error: b.error, rows: await liveConnections() });
        backup = b.backup;
      }
      const web = await scanWebPlatforms([platform], account);
      // ROLL BACK if borrowing does not work. Measured 2026-07-30: cookies copied from Chrome to another profile
      // did NOT open the session (App-Bound Encryption) — while the profile just replaced may have been
      // signed in fine. Without this step the "try borrowing" button is a destroy button.
      if (backup) {
        if (web[0]?.status === "done") dropBackup(backup);
        else {
          restoreProfile(webProfileDir(platform, account), backup);
          const after = await scanWebPlatforms([platform], account);
          if (after[0]?.status !== "done") startLoginWatch(platform, account);
          invalidateDashboard();
          return json(res, { ok: true, borrowed: null, borrowFailed: true, web: after, loginView: signInView(after), rows: await liveConnections() });
        }
      }
      // Sign-in window open ⇒ the daemon keeps watching; the UI need not hold any polling loop.
      if (web[0]?.status !== "done") startLoginWatch(platform, account); // any answer but signed in: keep looking (13/12)
      invalidateDashboard();
      return json(res, { ok: true, borrowed: src ? { ...src } : null, web, loginView: signInView(web), rows: await liveConnections() });
    }
    if (req.method === "POST" && p === "/memory-digest") {
      // Build the extractive digest for every session that lacks one (or whose
      // transcript grew since — digestBackfill is content-hash guarded, so already
      // fresh sessions are a no-op). Powers the System "Build digest" button.
      const r = digestBackfill();
      invalidateDashboard();
      return json(res, { ok: true, ...r });
    }
    // SEARCH: by default the CHEAP layer (FTS + filters), the semantic layer only runs when ASKED for (`deep=1`).
    //
    // This is a return to exactly the original design (constitution article 8 — progressive disclosure) that this surface had
    // drifted from: it called `recall()` = hybrid + rerank directly for EVERY keystroke. Measured on the real store
    // 2026-08-02: **FTS 360ms · hybrid 20.5s · hybrid+rerank 63.6s** (51s even with the model
    // warm) — and since it ran right on the daemon's event loop, every search froze the whole
    // interface, even `/memory-status` which normally takes 4ms. Now: typing a search = 360ms; for semantics click to ask,
    // and that layer runs in a CHILD PROCESS so the daemon does not choke (the same reason embed/sync were split out).
    if (p === "/memory-search") {
      const days = Number(u.searchParams.get("days") || 0);
      const opts = {
        project: target,
        all: u.searchParams.get("all") === "1",
        source: u.searchParams.get("agent") || undefined,
        origin: u.searchParams.get("origin") || undefined,
        role: u.searchParams.get("role") || undefined,
        sinceMs: days > 0 ? Date.now() - days * 86400000 : undefined,
        hasAttachment: u.searchParams.get("withAtt") === "1",
        typed: u.searchParams.get("typed") === "1" ? (await import("./modules/chat/sessions.js")).ranAlone : undefined, // the Chat page: only what a person typed (plan/45 §4a)
      };
      // `also` = OTHER phrasings of the same question (multi-query RRF, plan 17 §1.1). Accepts
      // several `also=` parameters or one string separated by `|`. With `also` ⇒ FORCED onto the deep path:
      // merging several phrasings needs the vector layer, and that layer only lives in the child process (loading ONNX on
      // the daemon's event loop hangs the whole app — the same reason the fast path stays pure FTS).
      const also = [
        ...u.searchParams.getAll("also"),
        ...(u.searchParams.get("alsoList") ?? "").split("|"),
      ]
        .map((s) => s.trim())
        .filter(Boolean);
      const deep = u.searchParams.get("deep") === "1" || also.length > 0;
      if (!deep) return json(res, withAttachments(search(u.searchParams.get("q") ?? "", opts)));
      const r = await deepSearchChild(u.searchParams.get("q") ?? "", opts, also);
      if (!r.ok) return json(res, { error: r.error, hits: [] });
      return json(res, withAttachments(r.hits));
    }
    if (p === "/memory-context") {
      // Drill-down WITHIN a recall already counted by /memory-search; not logged
      // separately (same 'recall' feature) to avoid double-counting.
      const ctx = getMessageContext(Number(u.searchParams.get("id")), 3);
      if (!ctx) return json(res, {});
      return json(res, { ...ctx, messages: withAttachments(ctx.messages) });
    }
    if (p === "/attachments") {
      // ONE endpoint for both lenses of plan/25 §5: the Files screen (overview) and the
      // "Files of the session" panel. Returns METADATA; bytes still go through the existing `/attachment?sha=`.
      const { listFiles } = await import("./memory/filestore.js");
      const num = (k: string, d: number) => {
        const v = Number(u.searchParams.get(k));
        return Number.isFinite(v) && v > 0 ? v : d;
      };
      return json(
        res,
        listFiles({
          session: u.searchParams.get("session") ?? undefined,
          project: u.searchParams.get("project") ?? undefined,
          category: u.searchParams.get("kind") ?? undefined,
          query: u.searchParams.get("q") ?? undefined,
          page: num("page", 1),
          pageSize: num("pageSize", 60),
        }),
      );
    }
    if (req.method === "POST" && p === "/attachments-add") {
      // The `picked` LANE (plan/25 §1b): a PERSON puts a file into the store. This click/drop IS the write permission
      // — same doctrine as `/paths-fix-apply`. Two ways in, because they carry two different things:
      //  · `?path=` — picked through the system dialog (`/pick-file`) ⇒ there is a REAL PATH, Node reads the disk;
      //  · `?name=` + binary body — DRAG-AND-DROP, because the browser deliberately does NOT tell the page the real
      //    path of a dropped file, so only the content is left to send.
      const { addPickedFiles } = await import("./memory/filestore.js");
      const path = u.searchParams.get("path");
      const name = u.searchParams.get("name") ?? undefined;
      if (path) {
        const r = addPickedFiles([{ path }]);
        return json(res, { ok: r.added > 0 || r.already > 0, ...r });
      }
      // A cap so a mistaken drop (a VM file, a video of several GB) does not swallow all of the daemon's RAM.
      const MAX = 64 * 1024 * 1024;
      const chunks: Buffer[] = [];
      let total = 0;
      let tooBig = false;
      for await (const c of req) {
        const buf = c as Buffer;
        total += buf.length;
        if (total > MAX) {
          tooBig = true;
          break;
        }
        chunks.push(buf);
      }
      if (tooBig) return json(res, { ok: false, error: "tệp vượt trần 64 MB" });
      if (!total) return json(res, { ok: false, error: "không có nội dung" });
      const r = addPickedFiles([{ name, bytes: Buffer.concat(chunks) }]);
      return json(res, { ok: r.added > 0 || r.already > 0, ...r });
    }
    if (p === "/attachment") {
      // Content-addressed ⇒ one sha always yields the same bytes ⇒ can be cached forever. `private`
      // because this is this machine's private data. Read FIRST then commit the header — the same hang
      // trap patched in `serveFrontend`/`serveBinary` (writeHead(200) before readFileSync).
      const sent = u.searchParams.get("chat"); // a picture sent from the Chat page, by the name it is kept under
      const a = sent !== null ? (await import("./modules/chat/files.js")).sentPicture(sent) : attachmentBlob(u.searchParams.get("sha") ?? "");
      if (!a) {
        res.writeHead(404, { "content-type": "text/plain" });
        return res.end("not found");
      }
      // A CHARSET is mandatory for every TEXT type. Without it + `nosniff` ⇒ the browser is NOT
      // allowed to guess, so it falls back to the Western European code page and every Vietnamese diacritic becomes `Ã¡`/`â€"`.
      // Measured 2026-09-15 on `/attachment`: a bare `text/markdown` ⇒ mojibake across all the comments.
      // The store always holds UTF-8 bytes (redact + ingest both work on UTF-8 strings).
      const isText = /^text\/|^application\/(json|sql|xml|javascript|x-sh)\b/i.test(a.mime);
      const ctype = isText && !/charset=/i.test(a.mime) ? `${a.mime}; charset=utf-8` : a.mime;
      res.writeHead(200, {
        "content-type": ctype,
        "content-length": String(a.bytes.length),
        // `inline` = still shown in the page, but GIVES A NAME for "Save image as" — otherwise
        // the browser takes the last path segment and every image saves as "attachment".
        "content-disposition": inlineDisposition(a.name),
        "cache-control": "private, max-age=31536000, immutable",
        // Images sent into the chat by other people: stop the browser from guessing the type and block
        // cross-site embedding, in case an "image" is really HTML.
        "x-content-type-options": "nosniff",
        "content-security-policy": "default-src 'none'; sandbox",
      });
      return res.end(a.bytes);
    }
    if (p === "/memory-session") {
      // `tail=N`: only the last N messages (the project chat, plan/41 §6b), with `from=<message>` N of them round that one (plan/45 §4a) - a working
      // session runs to thousands of messages, and the whole of it over a phone's relay link takes seconds the chat cannot wait
      const tail = Number(u.searchParams.get("tail") || 0), from = Number(u.searchParams.get("from") || 0) || undefined;
      const th = getSessionThread(u.searchParams.get("id") ?? "", undefined, tail > 0 ? { tail, from } : undefined);
      if (!th) return json(res, {});
      // `letters=1` (the project chat): what the PERSON wrote TO this session from the chat - its own GM thread
      // (mail:to:<session>, mail-gm.ts) - so the chat reads one store, the GM, on every machine and on the phone
      // body only, and only theirs: an agent's letter to the session files under the same thread (mail-gm.ts personLetters)
      // `places`: where they typed the messages of this session, from the same thread
      let letters: Array<{ body: string; timestamp: string | null }> = [], places: unknown[] = [];
      if (u.searchParams.get("letters") === "1") {
        const { sessionMailThread, personLetters, placesOf } = await import("./memory/mail-gm.js");
        const stored = getSessionThread(sessionMailThread(String(th.sessionId ?? u.searchParams.get("id"))))?.messages ?? [];
        letters = personLetters(stored);
        places = placesOf(stored);
      }
      return json(res, { ...th, messages: withAttachments(th.messages), total: th.total ?? th.messages.length, letters, places });
    }
    if (p === "/recent-messages") {
      // Recall default list (never empty): newest messages, scoped like recall.
      const days = Number(u.searchParams.get("days") || 0);
      return json(res, withAttachments(queryRecentMessages(Math.min(50, Number(u.searchParams.get("limit") || 25)), {
        all: u.searchParams.get("all") === "1",
        project: target,
        days: days > 0 ? days : undefined,
        role: u.searchParams.get("role") || undefined,
        origin: u.searchParams.get("origin") || undefined,
        agent: u.searchParams.get("agent") || undefined,
        withAtt: u.searchParams.get("withAtt") === "1",
      })));
    }
    if (p === "/recent-sessions") {
      // Home "Recent Sessions": the last session of each project, newest first.
      return json(res, queryRecentSessions(Math.min(20, Number(u.searchParams.get("limit") || 8))));
    }
    if (p === "/sessions") {
      // Session Viewer: full session list (not deduped), newest first.
      // `fresh=1` first refreshes titles from each transcript's tail so a session the user
      // just renamed (`/title`) shows its NEW name without waiting for the next full scan
      // (2026-07-26: a change is picked up by itself, always the newest).
      // Cheap + fail-open: metadata only, never touches messages/ingest_state.
      if (u.searchParams.get("fresh") === "1") {
        try {
          refreshSessionTitles();
        } catch {
          /* fail-open (constitution article 9): the list can still be returned with the names currently in the DB */
        }
      }
      const sDays = Number(u.searchParams.get("days") || 0);
      return json(
        res,
        querySessions(Math.min(300, Number(u.searchParams.get("limit") || 80)), Number(u.searchParams.get("offset") || 0), {
          q: (u.searchParams.get("q") || "").trim() || undefined,
          days: sDays > 0 ? sDays : undefined,
          origin: u.searchParams.get("origin") || undefined,
          agent: u.searchParams.get("agent") || undefined,
          host: u.searchParams.get("host") || undefined,
          withAtt: u.searchParams.get("withAtt") === "1", light: u.searchParams.get("light") === "1",
        }),
      );
    }
    // The open sessions of this machine judged now (working · idle · waiting · stuck): the badge on each card of the list.
    if (p === "/session-live") return json(res, { sessions: (await import("./jobs/session-watch.js")).liveSessions() });
    if (p === "/session-context") {
      // Context per session: a SECOND PASS after the list (141 ms per 80 sessions + ~11.5 ms each for the transcript tail),
      // so the list draws at once and the badge comes after - never block a surface for a secondary number.
      //
      // TWO KINDS OF NUMBERS, NEVER TO BE MIXED (settled on 2026-09-02 — no guessing frame of our own):
      //  · `measured` — only for `claude-code` sessions: the `<sid>.ctx.json` log written by the `stop` hook from
      //    the `usage` the HOST itself declares. It has both numerator and denominator ⇒ can state a PERCENTAGE.
      //  · `estimate` — every other source (web, codex…): `SUM(LENGTH(content))/4` from the stored
      //    content. This is a REAL number for conversation size, but **has no denominator** — zemory does not know
      //    which model that conversation ran on, or how big its window is. So return tokens, NEVER a %:
      //    turning it into a % would mean inventing a denominator. (And `chars/4` UNDERCOUNTS for Vietnamese, so the surface
      //    must always add a "~" mark.)
      // CAP of 40 ids/round, and the FE splits batches itself. Why the cap: `readContextUsage` is SYNCHRONOUS I/O
      // (~11.5 ms/session), running right on the daemon's event loop. 40 sessions ≈ 460 ms — acceptable;
      // 120 sessions is ~1.4 s and during those 1.4 s EVERY other endpoint freezes, exactly the bug paid
      // for on 2026-08-23 (a 16.7 s cold round made the rail chip hang at "…" looking like the app had shut down).
      const ids = (u.searchParams.get("ids") || "")
        .split(",")
        .map((x) => x.trim())
        .filter(Boolean)
        .slice(0, 40);
      if (!ids.length) return json(res, { items: {} });
      const items: Record<string, unknown> = {};
      const warnPct = getContextWarnPercent();
      // ① The durable log written by the `stop` hook — the FRESHEST source, available for running sessions.
      for (const id of ids) {
        const st = readContextState(id);
        if (st) items[id] = { kind: "measured", percent: st.percent, tokens: st.tokens, window: st.window, threshold: st.threshold, over: st.over, at: st.at, compactions: st.compactions ?? 0, totalTokens: st.totalTokens ?? st.tokens };
      }
      // ② READ THE TRANSCRIPT DIRECTLY for OLD sessions — a MEASURED source, not an estimate.
      //
      // 🔴 Why this branch must exist (2026-09-02: some rows showed no %):
      // the first version only read the `.ctx.json` log, and the log only exists since the `stop` patch ran ⇒ EVERY session
      // before that fell back to `estimate` even though their transcripts were still intact on disk carrying `usage` the
      // host declared itself. I.e. the endpoint was missing a source, not that zemory could not measure.
      //
      // `ingest_state` already holds `file_path` ↔ `session_id` so only ONE query is needed (measured: 7 ms/40 ids).
      // Two measured traps that must be handled: · one session id may have SEVERAL `file_path`s (the same session ingested
      // from several paths — after moving folders, or from another machine) ⇒ pick the path that EXISTS locally ·
      // 16/52 paths belong to OTHER MACHINES (measured on this store) ⇒ unreadable, must fall back to the estimate rather
      // than stay silent.
      const needMeasure = ids.filter((id) => !items[id]);
      if (needMeasure.length) {
        try {
          const db = openMemory();
          try {
            const ph = needMeasure.map(() => "?").join(",");
            const rows = db
              .prepare(`SELECT session_id, file_path FROM ingest_state WHERE session_id IN (${ph})`)
              .all(...needMeasure) as { session_id: string; file_path: string }[];
            const byId = new Map<string, string>();
            for (const r of rows) {
              // If the chosen path still exists, keep it; only replace it when the new path exists and the old one does not.
              if (!r.file_path || !existsSync(r.file_path)) continue;
              if (!byId.has(r.session_id)) byId.set(r.session_id, r.file_path);
            }
            // A BYTE BUDGET for the compaction scan: `scanCompactions` must read the WHOLE file (the
            // `compact_boundary` records are scattered, the tail alone will not do) — measured 66 ms/file, 40 files is 2.6 s
            // freezing every other endpoint. So: scan until the budget runs out, leave the rest for the next
            // round. Only 2/40 sessions ever compacted so in practice the budget is almost never used up.
            let scanBudget = 40 * 1024 * 1024;
            for (const [id, fp] of byId) {
              const usage = readContextUsage(fp);
              if (!usage || usage.percent === null || usage.window === null) continue;
              let at: string | undefined;
              try {
                // The timestamp is the TRANSCRIPT's mtime, not "when I read it": the FE uses this timestamp to tell
                // RUNNING sessions (● ) from CLOSED ones (◐). Using `Date.now()` would make every old session
                // look like it is running — the surface lying.
                at = new Date(statSync(fp).mtimeMs).toISOString();
              } catch {
                /* cannot get the mtime ⇒ leave it empty, the FE treats it as closed */
              }
              // Accumulated compactions for OLD sessions (no log yet). Budget exhausted ⇒ return 0 compactions rather than
              // guess: "not measured yet" must stay silent, not show up as a misleading "never compacted" —
              // so the FE only shows the accumulated part when `compactions > 0`.
              let compactions = 0;
              let totalTokens = usage.tokens;
              try {
                const sz = statSync(fp).size;
                if (sz <= scanBudget) {
                  scanBudget -= sz;
                  const sc = scanCompactions(fp, 0);
                  if (sc) {
                    compactions = sc.count;
                    totalTokens = sc.preTokensSum + usage.tokens;
                  }
                }
              } catch {
                /* fail-open: if the compaction part cannot be measured, still return the current % */
              }
              items[id] = {
                kind: "measured",
                percent: usage.percent,
                tokens: usage.tokens,
                window: usage.window,
                threshold: warnPct,
                over: usage.percent >= warnPct,
                at,
                compactions,
                totalTokens,
              };
            }
          } finally {
            db.close();
          }
        } catch {
          /* fail-open (constitution article 9): falling back to an estimate beats breaking the list */
        }
      }
      // ③ The rest: estimate from content. One grouped query for the whole batch, no N+1.
      const rest = ids.filter((id) => !items[id]);
      if (rest.length) {
        try {
          const db = openMemory();
          try {
            const ph = rest.map(() => "?").join(",");
            const rows = db
              .prepare(`SELECT session_id, CAST(ROUND(SUM(LENGTH(content)) / 4.0) AS INTEGER) tok FROM messages WHERE session_id IN (${ph}) GROUP BY session_id`)
              .all(...rest) as { session_id: string; tok: number }[];
            for (const r of rows) if (r.tok > 0) items[r.session_id] = { kind: "estimate", tokens: r.tok };
          } finally {
            db.close();
          }
        } catch {
          /* fail-open (constitution article 9): a missing badge beats breaking the list */
        }
      }
      return json(res, { items, warnPercent: warnPct });
    }
    if (p === "/machine-info") {
      // Two questions about THIS MACHINE ITSELF, answered in one round because the surface asks them together:
      //   ① how much room is left on the drives · ② WHERE the scanned things live.
      // ② reads the `known_stores` log directly — that is where the scanner records each store root it finds,
      // so there is no second number to drift from the Sources tree.
      const db = openMemory();
      let rows: { root: string; source: string }[] = [];
      try {
        rows = db.prepare("SELECT store_root AS root, source FROM known_stores ORDER BY source, store_root").all() as { root: string; source: string }[];
      } catch {
        /* log does not exist yet (new store) — return empty, the surface says "nothing scanned yet" itself */
      }
      // ⚠ `known_stores` GOES WITH SYNC, so it also holds store roots of OTHER MACHINES. This panel is called
      // "This machine" ⇒ it may only talk about this machine. Measured 2026-09-17: the log had 27 rows, only 8 really exist here —
      // the other 19 belong to other users/machines. Showing all 27 is lying with a correctly-shaped list.
      // the store keeps host paths; in the container they are looked up under their mounts
      const here = rows.filter((r) => { try { return existsSync(toLocalPath(r.root)); } catch { return false; } });
      // WEB sources have no store of their own: every platform pours into THE SAME `imports/` folder. Listing each
      // platform means six lines for one single place (2026-09-17: it's all in import) ⇒ merged into one
      // line per imports folder, with the number of platforms living in it.
      const isImport = (p: string): boolean => /[\\/]imports[\\/]/i.test(p);
      const impRoots = new Map<string, Set<string>>();
      for (const r of here.filter((x) => isImport(x.root))) {
        const base = r.root.replace(/([\\/])imports[\\/].*$/i, "$1imports");
        if (!impRoots.has(base)) impRoots.set(base, new Set());
        impRoots.get(base)?.add(r.source);
      }
      const stores = [
        ...here.filter((r) => !isImport(r.root)).map((r) => ({ root: r.root, source: r.source, kind: "local" as const, platforms: 0 })),
        ...[...impRoots].map(([root, srcs]) => ({ root, source: "imports", kind: "import" as const, platforms: srcs.size })),
      ];
      return json(res, { disks: disksNow(u.searchParams.get("fresh") === "1"), stores });
    }
    if (p === "/insights") {
      return json(res, insightsData(Math.min(120, Math.max(7, Number(u.searchParams.get("days") || 30)))));
    }
    if (req.method === "POST" && p === "/relocate") {
      // Move the memory DB off the system drive to a plain local folder. Safe:
      // relocateMemory verifies the copy and keeps the old DB as a .bak.
      const path = (u.searchParams.get("path") ?? "").trim();
      const force = u.searchParams.get("force") === "1";
      try {
        const r = relocateMemory(path, { force });
        invalidateDashboard();
        return json(res, { ok: true, ...r });
      } catch (error) {
        return json(res, { ok: false, error: error instanceof Error ? error.message : "relocate failed" });
      }
    }
    if (p === "/set-autostart") {
      // Flip the config flag AND the real OS hook (Startup/launchd/xdg).
      const on = u.searchParams.get("on") === "1";
      setAutostartSetting(on);
      const st = setAutostart(on);
      return json(res, { ok: true, autostart: st });
    }
    if (p === "/set-autosync") {
      setAutosyncSetting(u.searchParams.get("on") === "1");
      return json(res, { ok: true, autosync: getAutosync() });
    }
    if (p === "/set-scheduler") {
      setSchedulerSetting(u.searchParams.get("on") === "1");
      return json(res, { ok: true, scheduler: getScheduler() });
    }
    if (p === "/set-context-warn") {
      // The context % threshold at which the hook reminds to close the books. Odd values (text, empty, out of range) must NOT
      // break the configuration: `setContextWarnPercent` clamps by itself, and NaN keeps the old value.
      const raw = Number(u.searchParams.get("percent"));
      if (Number.isFinite(raw)) setContextWarnPercent(raw);
      return json(res, { ok: Number.isFinite(raw), contextWarnPercent: getContextWarnPercent() });
    }
    // Realtime capture: the config flag is ONLY an intention — what really loads is the hook in the host's
    // settings. So the switch must drive install/uninstall, otherwise turning it on runs nothing
    // (and turning it off leaves the hook in place) — exactly the "log says something different from the code" this repo hates most.
    if (p === "/set-realtime") {
      const on = u.searchParams.get("on") === "1";
      // Docker: the hooks are the host's (its settings.json is mounted read-only here, and its commands post to this
      // container), so the host client writes them, not the daemon
      if (RUNTIME === "docker") {
        return json(res, { ok: false, realtime: getRealtime(), error: `the hooks live on the host: run \`node backend/scripts/host-hook.mjs ${on ? "install" : "uninstall"}\` in the zemory folder` });
      }
      setRealtimeSetting(on);
      let hook: { path: string; changed: string[] };
      try {
        hook = on
          ? (() => { const r = installHooks(); return { path: r.path, changed: r.added }; })()
          : (() => { const r = uninstallHooks(); return { path: r.path, changed: r.removed }; })();
      } catch (e) {
        return json(res, { ok: false, realtime: getRealtime(), error: e instanceof Error ? e.message : "hook write failed" });
      }
      return json(res, { ok: true, realtime: getRealtime(), hookPath: hook.path, changed: hook.changed });
    }
    if (p === "/set-sync-level") {
      setSyncLevel(u.searchParams.get("level") === "full" ? "full" : "lean");
      return json(res, { ok: true, level: getSyncLevel() });
    }
    // L3 (plan 08 §7 step ③) — switch for carrying images/files in the sync bundle. OFF BY DEFAULT:
    // the lean bundle was just cut −74%, dropping blobs in would erase most of that gain so it must be
    // a conscious choice per machine.
    if (p === "/set-sync-attachments") {
      setSyncAttachments(u.searchParams.get("on") === "1");
      return json(res, { ok: true, syncAttachments: getSyncAttachments() });
    }
    if (p === "/set-project-ignore") {
      // "Ignore" / "Bring back" a not-linked root. A filter of the picker list, does NOT touch the store.
      const root = u.searchParams.get("root") ?? "";
      if (!root) return json(res, { ok: false, error: "root required" });
      const list = setIgnoredRoot(root, u.searchParams.get("on") !== "0");
      invalidateDashboardSoft();
      return json(res, { ok: true, ignoredRoots: list });
    }
    if (p === "/set-autosync-schedule") {
      // ⚙ Auto-sync panel: `mode=interval&every=30` or `mode=times&times=12:00,18:00`.
      const mode = u.searchParams.get("mode") === "times" ? "times" : "interval";
      const every = Number(u.searchParams.get("every") ?? "");
      const times = (u.searchParams.get("times") ?? "").split(",").map((s) => s.trim()).filter((s) => /^\d{2}:\d{2}$/.test(s));
      setAutosyncSchedule({ mode, ...(Number.isFinite(every) && every >= 5 ? { everyMin: Math.round(every) } : {}), ...(mode === "times" ? { times } : {}) });
      return json(res, { ok: true, autosyncSchedule: getAutosyncSchedule() });
    }
    if (p === "/set-checks-auto") {
      // ⚙ ⚡ Automatic → "Self-recheck": `on=1` toggles on/off, `every=<minutes>` changes the cycle. The two parameters are INDEPENDENT
      // on purpose — a user changing the cycle while it is off still has the number remembered for the next time it is on,
      // and toggling must not silently reset the cycle they just chose. The [5,1440] clamp lives in settings.
      const every = Number(u.searchParams.get("every") ?? "");
      setChecksAuto({
        ...(u.searchParams.has("on") ? { on: u.searchParams.get("on") === "1" } : {}),
        ...(Number.isFinite(every) && every > 0 ? { everyMin: every } : {}),
      });
      return json(res, { ok: true, checksAuto: getChecksAuto() });
    }
    if (p === "/set-paths-watch") {
      // Switch for watching dead paths (plan/21 §5.7). Off ⇒ Off row · chip/badge silent · daemon skips the sweep step.
      setPathsWatch(u.searchParams.get("on") === "1");
      checkCache.delete("paths|" + root());
      return json(res, { ok: true, pathsWatch: getPathsWatch() });
    }
    if (p === "/set-chat-live") { // plan/45 §10: off ⇒ the Chat page goes by letters
      setChatLive(u.searchParams.get("on") === "1");
      return json(res, { ok: true, chatLive: getChatLive() });
    }
    if (p === "/set-agent-opens") { // plan/45 §6f: where a session an agent opens in another repo stands
      const to = u.searchParams.get("to");
      if (to !== "terminal" && to !== "zemory") return json(res, { ok: false, error: "to=terminal|zemory" });
      setAgentOpens(to);
      return json(res, { ok: true, agentOpens: getAgentOpens() });
    }
    if (p === "/channel-status") {
      // Machine-to-machine channel (plan/24 §5). READ only — opens no socket, probes nothing.
      const ch = await import("./memory/channel/index.js");
      const st = ch.channelStatus();
      // Re-measured in the BACKGROUND, not blocking the reply: STUN is rate-limited so it only asks when the cache is too old
      // (a trap already paid for in `§6e` — hammering one server three times means the next five calls all time out).
      if (ch.externalAddressStale()) void ch.refreshExternalAddress(st.port);
      return json(res, {
        ok: true,
        ...st,
        // 🔴 LINK state — the question *"connected or not"*, answerable INSTANTLY.
        //
        // It replaces `peerState`, which could only read HISTORY (*"the latest attempt failed at X"*).
        // For a one-round-then-close link history is all there is; for a permanent
        // link history is the WRONG answer — the user read exactly that on the card: unknown, though it was connected.
        links: linkStates(),
        // Share key: ONLY the fingerprint, never the value, not even the path (plan/16 §4).
        shareKey: await (async () => {
          const k = (await import("./memory/share.js")).shareKeyStatus(currentProjectRoot());
          return { found: k.found, source: k.source, ...(k.fingerprint ? { fingerprint: k.fingerprint } : {}) };
        })(),
        // REAL STATE, not intention: the port being listened on (`null` = not listening) and which machines
        // layer 1 has seen on the same network. Without these two the surface only says "turned on" while
        // the user has no way of knowing whether it can find anyone.
        listening: ch.channelServingPort(),
        // The hole-punch WAIT SLOT — a BACKGROUND state, so the surface must be able to read it here and not only in
        // the click's reply: closing the dialog and reopening it must still show who it is waiting for.
        punchWait: ch.punchWaitState(),
        // ONE single string to hand to the other machine — gathering fingerprint + relay + LAN addresses. The surface only needs
        // one row and one Copy button; the user no longer has to choose "which address to hand out".
        // The code carries the EXTERNAL ADDRESS once it has been measured — that is what makes the DIFFERENT NETWORK case work with one string
        // (2026-09-13: the ID is the IP declaration). Not measured yet ⇒ the code carries nothing and
        // the same-network case still works exactly as before (fail-open).
        machineCode: ch.encodeMachineCode({ fingerprint: st.deviceId, external: ch.externalAddress() ?? undefined }),
        externalAddr: ch.externalAddress(),
        // Why there is NO external address yet — `dns` (the machine's name resolver) vs `no-answer` (the network blocks
        // STUN). Two diseases, two different fixes; a bare `null` makes the reader guess, and the second machine got
        // stuck exactly there on 22/09.
        externalAddrWhy: ch.externalAddressWhy(),
        // The MACHINE NUMBER (9 digits) goes along EVERYWHERE there is a fingerprint — the surface cannot compute it (the hash lives in the
        // backend), and making people read a 52-character string means no one can type it back.
        // The LAN probe layer has only one QUIET job left: find the NEW address of a paired machine when its IP changes.
        // It is not a second pairing path, so the surface does not invite the user to choose it.
        seen: ch.seenPeers(),

        // ALL addresses, not guessing one: measured 2026-09-16 on a real machine, TWO cards on two different
        // ranges. Declaring the wrong card is the "handed out an IP the other side cannot reach" case, and
        // the user has no way of knowing they just handed out the wrong one.
        addrs: lanAddresses(),
      });
    }
    if (p === "/mirror-queue") {
      // The REVIEW QUEUE of the folder mirror layer (plan/24 §9.6). READ only.
      //
      // User settled: changes from the other machine are NOT auto-applied — *"this side must confirm accepting that change
      // and then it goes in automatically"*. This endpoint is what makes the queue VISIBLE; without it
      // every change sits silently in the store and the user has no way of knowing what is waiting —
      // exactly the "capability built but invisible on a surface" class (0% usable).
      const ch = await import("./memory/channel/index.js");
      try {
        // `freshen`: the verdict is recomputed AGAIN against the file currently on disk — the verdict at receipt is a snapshot, and
        // the *Accept* button on an old snapshot once wiped out an edit just made (see `freshenRow`).
        const rows = ch.listQueue(ch.mirrorDb(), undefined, { freshen: true });
        // Each row carries the NAME of the sending machine + the ORIGIN machine of that pair (`origin`: "peer" | "me" | null) — the card says which machine the file is from and
        // suggests keeping the original (user 13/10). Every row is a version the OTHER MACHINE sent, so "origin = the other machine" ⇒ suggest `theirs`.
        const { getPeerNames, getPeerSync } = await import("./config/settings.js");
        const names = getPeerNames();
        const self = ch.channelIdentity().deviceId;
        const norm = (s: string): string => s.replace(/-/g, "").toUpperCase();
        const out = rows.map((r) => {
          const o = getPeerSync(r.peerId).origin;
          const name = Object.entries(names).find(([k]) => norm(k) === norm(r.peerId))?.[1] ?? null;
          return { ...r, peerName: name, origin: !o ? null : norm(o) === norm(self) ? "me" : "peer" };
        });
        // `count` = what is WAITING FOR A PERSON; "later" entries stay in the queue (the other machine stops sending) but are not counted.
        return json(res, { ok: true, count: out.filter((r) => !r.dismissedAt).length, rows: out });
      } catch (e) {
        return json(res, { ok: false, error: e instanceof Error ? e.message : String(e), count: 0, rows: [] });
      }
    }
    if (p === "/mirror-diff") {
      // See the difference BEFORE approving (§9.6). Returns TEXT for text files; for binaries it says plainly that
      // they cannot be compared instead of showing a pile of bytes — a reader cannot decide from that.
      const ch = await import("./memory/channel/index.js");
      const id = Number(u.searchParams.get("id")) || 0;
      try {
        const { theirs, merged, row } = ch.queueBodies(ch.mirrorDb(), id);
        if (!row) return json(res, { ok: false, error: "mục chờ không còn" });
        const root = ch.mirrorRootFor(row.area); // where it WILL live: the folder of a repo on its first arrival does not exist yet
        const abs = root ? ch.resolveMirrorPath(root, row.rel) : null;
        let mine: string | null = null;
        let mineBinary = false;
        if (abs && existsSync(abs)) {
          const b = readFileSync(abs);
          if (b.includes(0)) mineBinary = true;
          else mine = b.toString("utf8");
        }
        const theirsBinary = Boolean(theirs && theirs.includes(0));
        return json(res, {
          ok: true,
          row,
          mine,
          mineBinary,
          theirs: theirs && !theirsBinary ? theirs.toString("utf8") : null,
          theirsBinary,
          merged: merged && !merged.includes(0) ? merged.toString("utf8") : null,
        });
      } catch (e) {
        return json(res, { ok: false, error: e instanceof Error ? e.message : String(e) });
      }
    }
    if (p === "/mirror-apply") {
      // ONE door for "settling a pending row", four choices (constitution article 17 — no second endpoint
      // for `dismiss`, it is the same function: *resolve this row*).
      //   theirs  — take the other machine's version      ·  merged — take the merged version
      //   mine    — keep our own version (no byte written; baseline = THEIR version ⇒ the next round PUSHES ours over)
      //   dismiss — later (KEEPS the row so the other machine stops resending; it only asks again when they change the content — 🔄 supersedes
      //             the "delete the row, ask again next round" version: with a permanent link that meant asking again every 30 seconds)
      // Every WRITING choice recomputes the verdict against disk before writing; a mismatch ⇒ refuse and return the new `verdict`
      // so the front end redraws — never overwriting something just edited because of an old snapshot.
      // The click IS the write permission — same doctrine as `/paths-fix-apply`.
      const ch = await import("./memory/channel/index.js");
      const id = Number(u.searchParams.get("id")) || 0;
      const choice = (u.searchParams.get("choice") ?? "theirs").trim();
      try {
        if (choice === "dismiss") {
          return json(res, { ok: ch.dismissQueued(ch.mirrorDb(), id), dismissed: true });
        }
        if (choice !== "theirs" && choice !== "merged" && choice !== "mine") {
          return json(res, { ok: false, error: `lựa chọn lạ: ${choice}` });
        }
        // `seen` = the verdict the front end HAD DRAWN when the person clicked — if it differs from disk now, the store refuses.
        const seen = (u.searchParams.get("seen") ?? "").trim() || undefined;
        const r = ch.applyQueued(ch.mirrorDb(), id, choice, {}, seen);
        return json(res, r.ok ? { ok: true, wrote: r.wrote, path: r.path } : { ok: false, error: r.error, verdict: r.verdict });
      } catch (e) {
        return json(res, { ok: false, error: e instanceof Error ? e.message : String(e) });
      }
    }
    if (p === "/daemon-log") {
      // A log READABLE INSIDE THE APP (`plan/24 §10.3`) — a must once console windows are
      // forbidden (`§10.1`). READ only; the daemon only binds loopback anyway so no new network surface is added.
      const tail = Math.min(2000, Math.max(1, Number(u.searchParams.get("tail")) || 300));
      const needle = u.searchParams.get("filter") ?? "";
      try {
        const f = join(logsDir(), "daemon.log");
        if (!existsSync(f)) return json(res, { ok: true, lines: [], file: f });
        // Reads the WHOLE file then cuts the tail: the log is kept under LOG_MAX_BYTES (logging/daemon-log.ts), and reading
        // backwards block by block is far more complex for a file of a few MB. The `tail` cap limits the expensive part on output.
        const all = readFileSync(f, "utf8").split(SPLIT_LINES).filter(Boolean);
        const hit = needle ? all.filter((l) => l.includes(needle)) : all;
        return json(res, { ok: true, lines: hit.slice(-tail), file: f, total: hit.length });
      } catch (e) {
        return json(res, { ok: false, error: e instanceof Error ? e.message : String(e) });
      }
    }
    if (p === "/set-p2p") {
      // 🔴 TWO SEPARATE CONCEPTS, do not merge them (plan/24 §5):
      //   `on`        = whether to RECEIVE over the p2p channel — can be on AT THE SAME TIME as Drive;
      //   `transport` = where to SEND, EXACTLY ONE target. Two writers broke the store TWICE (constitution article 11).
      const { setP2pEnabled, setSyncTransport, getP2pEnabled, getSyncTransport } = await import("./config/settings.js");
      const on = u.searchParams.get("on");
      const transport = u.searchParams.get("transport");
      if (on !== null) setP2pEnabled(on === "1");
      if (transport === "drive" || transport === "p2p") setSyncTransport(transport);
      // Flipping the switch TAKES EFFECT AT ONCE: the same function as at daemon startup, so there is no case of
      // turning it on in ⚙ and then having to reopen the app before it listens (the user would read that as broken).
      await refreshChannelServer();
      const ch = await import("./memory/channel/index.js");
      return json(res, {
        ok: true,
        enabled: getP2pEnabled(),
        transport: getSyncTransport(),
        // REAL state, not intention: the port being listened on, or `null` if it cannot listen.
        listening: ch.channelServingPort(),
      });
    }
    if (req.method === "POST" && p === "/share-key") {
      // The surface's key input box — the SAME write path as `zemory memory key set` (`setShareKey`), no
      // second path. The key travels in the BODY, not the query: the query stays behind in logs and history.
      // Returns ONLY the fingerprint (plan/16 §4) — the key value never comes back to the surface or into the log.
      const chunks: Buffer[] = [];
      let total = 0;
      for await (const c of req) {
        total += (c as Buffer).length;
        if (total > 4096) return json(res, { ok: false, code: "long" });
        chunks.push(c as Buffer);
      }
      const { setShareKey, shareKeyStatus, shareKeyFingerprint } = await import("./memory/share.js");
      const value = Buffer.concat(chunks).toString("utf8");
      // Pasting EXACTLY the existing key again (the Add machine dialog always invites pasting) ⇒ no write, no replace confirmation.
      const cur = shareKeyStatus(currentProjectRoot());
      if (cur.found && value.trim() && cur.fingerprint === shareKeyFingerprint(value)) {
        return json(res, { ok: true, fingerprint: cur.fingerprint, same: true });
      }
      try {
        const r = setShareKey(value, { force: u.searchParams.get("force") === "1" });
        daemonLog(`[share] đã ${r.replaced ? "thay" : "ghi"} chìa share — dấu tay ${r.fingerprint}`);
        // The machine-to-machine channel does not listen without a key ⇒ once there is a key, rebuild the listen layer at once.
        void refreshChannelServer();
        invalidateDashboard();
        return json(res, { ok: true, fingerprint: r.fingerprint, replaced: r.replaced });
      } catch (e) {
        const code = (e as { code?: string }).code;
        return json(res, { ok: false, code: code ?? "error" });
      }
    }
    // Sync direction of one pair (plan/24 §9.2 · §9.6). A MIRROR of `channel mirror direction`:
    // both call `setPeerDirection`, which owns check ① (constitution article 17). `set-` ⇒ POST only (MUTATING).
    if (p === "/set-peer-direction") {
      const id = (u.searchParams.get("id") ?? "").trim();
      const direction = u.searchParams.get("direction");
      if (!id || (direction !== "two-way" && direction !== "one-way")) return json(res, { ok: false, error: "bad-args" });
      const ms = await import("./memory/channel/mirrorstate.js");
      const ch = await import("./memory/channel/index.js");
      const source = direction === "one-way" ? (u.searchParams.get("source") === "peer" ? id : ch.channelIdentity().deviceId) : undefined;
      // ORIGIN machine of a two-way pair: `origin=peer` | `origin=me`; absent ⇒ no origin.
      const og = u.searchParams.get("origin");
      const origin = direction === "two-way" && (og === "peer" || og === "me") ? (og === "peer" ? id : ch.channelIdentity().deviceId) : undefined;
      const r = ms.setPeerDirection(id, { direction, source, origin });
      if (!r.ok) {
        // `zSave` shows `error` to the user verbatim ⇒ it must already be in the UI language.
        const { tr } = await import("./i18n/index.js");
        const n = String(r.count ?? 0);
        const error =
          r.reason === "pending"
            ? tr(`Còn ${n} mục chờ duyệt với máy này — duyệt hết rồi đổi chiều`, `${n} item(s) still awaiting approval from this machine — clear them, then change direction`)
            : r.reason === "diverged"
              ? tr(`Hai máy còn lệch ${n} tệp — đồng bộ cho khớp rồi đổi chiều`, `The two machines still differ on ${n} file(s) — sync until they match, then change direction`)
              : tr("Chưa có kiểm kê tệp của máy kia — đồng bộ một lượt rồi đổi chiều", "No file inventory from the other machine yet — run one sync, then change direction");
        daemonLog(`[channel] không đổi chiều với ${id.slice(0, 11)}…: ${r.reason}${r.count !== undefined ? ` (${r.count})` : ""}`);
        return json(res, { ...r, error });
      }
      daemonLog(`[channel] chiều với ${id.slice(0, 11)}…: ${r.direction}${r.source ? ` · nguồn ${r.source.slice(0, 11)}…` : ""}${r.origin ? ` · gốc ${r.origin.slice(0, 11)}…` : ""}`);
      // The pair's origin answers the "same lines" rows under the author policy (§9.6b), so settle what is waiting now.
      try {
        const { getMirrorAuto } = await import("./config/settings.js");
        const policy = getMirrorAuto();
        if (policy.mode !== "ask") {
          const s = ms.autoResolve(ms.mirrorDb(), policy, ch.channelIdentity().deviceId, { peerId: id });
          if (s.applied.length) daemonLog(`[mirror] tự duyệt sau khi đổi gốc: áp ${s.applied.length}, còn chờ ${s.left}`);
        }
      } catch {
        /* fail-open: the rows stay in the queue for a click */
      }
      return json(res, r);
    }
    // Auto-settle of the two-way review queue (plan/24 §9.6b) — the cluster's gear. Saving a policy settles what is
    // already waiting, so the queue left on screen is exactly what still needs a hand. `set-` ⇒ POST only (MUTATING).
    if (p === "/mirror-auto") {
      const { getMirrorAuto } = await import("./config/settings.js");
      const ms = await import("./memory/channel/mirrorstate.js");
      return json(res, { ok: true, policy: getMirrorAuto(), log: ms.autoLog().slice(0, 5) });
    }
    // Display titles by the 02-48 rule for every session of one project (memory/retitle.ts). apply=0 plans, apply=1 writes.
    if (p === "/memory-retitle") {
      const root = (u.searchParams.get("root") ?? "").trim();
      if (!root) return json(res, { ok: false, error: "bad-args" });
      const db = openMemory();
      try {
        const plan = planRetitle(db, root);
        const change = plan.filter((r) => r.next && r.next !== r.current).length;
        const written = u.searchParams.get("apply") === "1" ? applyRetitle(db, plan) : 0;
        if (written) daemonLog(`[memory] retitle ${root}: ${written} session title(s)`);
        return json(res, { ok: true, total: plan.length, change, written });
      } finally {
        db.close();
      }
    }
    if (p === "/set-mirror-auto") {
      const { setMirrorAuto, getMirrorAuto } = await import("./config/settings.js");
      const mode = u.searchParams.get("mode");
      const machine = (u.searchParams.get("machine") ?? "").trim();
      if (mode !== "ask" && mode !== "author" && mode !== "fixed") return json(res, { ok: false, error: "bad-args" });
      if (mode === "fixed" && !machine) return json(res, { ok: false, error: "bad-args" });
      setMirrorAuto(mode === "fixed" ? { mode, machine } : { mode });
      const ms = await import("./memory/channel/mirrorstate.js");
      const ch = await import("./memory/channel/index.js");
      const r = ms.autoResolve(ms.mirrorDb(), getMirrorAuto(), ch.channelIdentity().deviceId);
      daemonLog(`[mirror] tự duyệt: ${mode}${machine ? ` · ${machine.slice(0, 11)}…` : ""} — áp ${r.applied.length}, còn chờ ${r.left}${r.errors ? `, lỗi ${r.errors}` : ""}`);
      return json(res, { ok: true, policy: getMirrorAuto(), applied: r.applied.length, left: r.left, errors: r.errors });
    }
    if (p === "/channel-pair") {
      const { getP2pPeers, setP2pPeers, getP2pPeerAddrs, setP2pPeerAddrs } = await import("./config/settings.js");
      const id = (u.searchParams.get("id") ?? "").trim();
      const drop = u.searchParams.get("drop") === "1";

      const norm = (s: string): string => s.replace(/[^A-Za-z0-9]/g, "").toUpperCase();
      if (!id) return json(res, { ok: false, error: "thiếu id" });
      // Only ONE thing goes into the registry now: the FINGERPRINT. Pairing is the job of `/channel-sync?host=&code=` (address + one-time
      // pairing code) — this endpoint remains for UNpairing, and for the pairing layer to write the fingerprint into the registry.
      const want = id;
      const cur = getP2pPeers();
      setP2pPeers(drop ? cur.filter((x) => norm(x) !== norm(want)) : [...cur, want]);
      if (drop) {
        const keep = Object.fromEntries(Object.entries(getP2pPeerAddrs()).filter(([k]) => norm(k) !== norm(want)));
        setP2pPeerAddrs(keep);
        // 🔴 CUT THE PIPE, do not just delete the name. Since the link became PERMANENT, missing this line means
        // unpairing only changes a label on screen: the pipe stays open, the two machines still carry data for each other, and
        // the user believes it was cut. `linkTick` also cleans up per the registry, but it runs once every 30 seconds —
        // for an action the user just clicked, 30 seconds of silence is already too long.
        for (const cur of [...getP2pPeers(), want]) if (norm(cur) === norm(want)) dropLink(cur);
        // And cut the INCOMING pipe too. The incoming link is owned by the LISTEN layer, there is no per-machine cut handle —
        // rebuilding the listen layer is how to cut it, and the new listen layer reads a registry that HAS dropped this machine so it is not
        // accepted again. The remaining machines drop for one beat then reconnect on their own; skipping this step means unpairing
        // cuts only half, and the other half still carries data.
        void refreshChannelServer();
        // And forget its mirror state — the review queue must not keep pointing at an unpaired machine.
        try {
          const ms = await import("./memory/channel/mirrorstate.js");
          const f = ms.forgetPeerMirror(ms.mirrorDb(), want);
          if (f.queue || f.bases) daemonLog(`[channel] gỡ ${want.slice(0, 11)}…: bỏ ${f.queue} file chờ duyệt · ${f.bases} mốc`);
        } catch (e) {
          daemonLog(`[channel] gỡ ${want.slice(0, 11)}…: không dọn được trạng thái mirror (${e instanceof Error ? e.message : "?"})`);
        }
      }
      return json(res, { ok: true, peers: getP2pPeers() });
    }
    if (p === "/channel-sync") {
      const ch2 = await import("./memory/channel/index.js");
      // CANCELS the wait slot — the SAME door, no second endpoint (constitution article 17). A wait slot that cannot be withdrawn
      // is a trap: it holds a hole and fires steadily for minutes while the person who clicked cannot remove it.
      if (u.searchParams.get("cancel") === "1") {
        const had = ch2.punchWaitState();
        ch2.cancelPunchWait();
        if (had) daemonLog(`[channel] đã huỷ phiên chờ tới ${had.addr} sau ${had.rounds} vòng`);
        return json(res, { ok: true, cancelled: Boolean(had) });
      }
      // A person CLICKING = a deliberate round: a 25-second cap for the whole round, and ALLOWED to open a hole-punch wait slot.
      const typed = (u.searchParams.get("host") ?? "").trim();
      // 🔴 A PAIRED MACHINE ⇒ use the EXISTING LINK, do not build a second session. The previous version always rebuilt from
      // scratch (probe addresses → direct call → relay → hole-punch wait slot): measured 2026-09-25 no reply after 90
      // seconds, the button did not spin, the user read it as "button broken" — while the pipe was already open. Now: kick a
      // round on that pipe, or wake the reconnect loop. Replies INSTANTLY; the front end follows the result
      // via `links[id].lastRound` / `state`. The build-from-scratch path only remains for machines NOT YET paired (pasting a code).
      const pairedNow = ch2.channelStatus().peers;
      const targetIds = typed ? pairedNow.filter((pid) => ch2.sameDeviceId(pid, typed)) : syncTargets("", pairedNow);
      if (targetIds.length) {
        if (!ch2.channelStatus().enabled) return json(res, { ok: false, error: "kênh máy-tới-máy đang tắt" });
        const at = Date.now();
        const actions: Record<string, "kicked" | "redial"> = {};
        for (const pid of targetIds) {
          const a = kickLink(pid);
          if (a === "none") {
            // No loop yet (channel just turned on, registry just changed) ⇒ build one now, do not wait for the 30-second registry watch beat.
            void linkTick(root());
            actions[pid] = "redial";
          } else actions[pid] = a;
        }
        return json(res, { ok: true, at, actions });
      }
      if (typed) {
        return json(res, await channelSyncOnce(syncTargets(typed, [])[0], { budgetMs: 25_000, armWait: true, projectRoot: root() }));
      }
      // 🔴 NOTHING typed ⇒ aim at EACH PAIRED MACHINE, exactly as the link-keeping layer does.
      //
      // The previous version passed an EMPTY string down, and the empty string means *"aim at no one"*: that branch only
      // gathers addresses from the LAN probe + shared table + remembered addresses, then **skips both the global discovery cluster and
      // relay** — because those two layers can only be looked up when the ID is known. I.e. exactly the two layers built for the
      // DIFFERENT NETWORK case were skipped by the click, while the background loop used them all. The symptom the user saw: it had connected the day
      // before, on the same network, and clicking by hand did nothing.
      //
      // REUSES `channelSyncOnce` for each ID instead of loosening the empty branch: the background loop has already run exactly
      // this path hundreds of times, so this is a second calling door into THE SAME implementation, not
      // a second copy (constitution article 17).
      const peerIds = syncTargets("", ch2.channelStatus().peers);
      if (peerIds.length === 0) {
        return json(res, { ok: false, error: "chưa ghép đôi máy nào — dán mã máy kia một lần" });
      }
      // The cap is split evenly by machine count, floor 10 seconds: one dead machine must not eat all of a live machine's budget.
      const each = Math.max(10_000, Math.floor(25_000 / peerIds.length));
      let lastTry: Record<string, unknown> = { ok: false, error: "không máy nào trả lời" };
      for (const id of peerIds) {
        const r = await channelSyncOnce(id, { budgetMs: each, armWait: true, projectRoot: root() });
        if (r.ok === true && r.waiting !== true) return json(res, r);
        lastTry = r;
      }
      return json(res, lastTry);
    }
    if (p === "/channel-probe") {
      // Measures layer 2 (automatic port opening). Fail-open: no router answering is NOT an error.
      const ch = await import("./memory/channel/index.js");
      const m = await ch.mapPort(ch.channelStatus().port, { lifetimeSeconds: 60 });
      return json(res, { ok: true, mapped: !!m, externalPort: m?.externalPort ?? null, gateways: ch.guessGateways().length });
    }
    if (p === "/sweep-procs") {
      // THE CLICK = PERMISSION TO CLOSE (same doctrine as `/paths-fix-apply`): the background cleanup loop runs every 6 hours,
      // but when the user SEES the number they must be able to clean up at once, not wait.
      //
      // `busy` is NOT a caller parameter: it is a fact of the machine, read from the job lock. Letting the surface
      // pass it in opens the way for a click to cut off a web scan in progress.
      //
      // 🔴 BLOCK EXACTLY WHAT NEEDS BLOCKING, not everything. The first version used `daemonJobBusy() !== null` —
      // i.e. any job at all (vector embedding · digest · backup) disabled the button, and it showed right away
      // when tried: clicking just after the daemon started ⇒ *"busy"* while the work in progress had nothing
      // to do with browsers. A button that does not work without saying clearly why gets read by the user
      // as broken. What REALLY conflicts is only a job that may CURRENTLY OWN a browser.
      const job = daemonJobBusy();
      const busy = job === "web-pull" || job === "scan" || cliHoldsWrite();
      // AGE THRESHOLD different from the background loop on purpose: the background runs when NO ONE IS WATCHING so it must be cautious (30 minutes);
      // a click is a person sitting there saying "clean it", so 5 minutes — enough not to cut off a probe
      // just opened, but not making them wait half an hour to clean what they are looking at.
      // In a WORKER: listing processes with execFileSync + scanning temp folders once blocked the daemon ~5 s (CPU profiler 25/09).
      const w1 = await runInWorker<OrphanSweepResult>("platform/browsersweep.js", "sweepOrphanBrowsers", [{ profileRoot: join(currentMemoryDir(), "browser"), busy, minAgeMs: UI_SWEEP_MIN_AGE_MS }]);
      if (!w1.ok) return json(res, { ok: false, error: w1.error });
      const r = w1.value;
      const w2 = r.skipped ? null : await runInWorker<string[]>("platform/browsersweep.js", "sweepOrphanTempProfiles", []);
      const dirs = w2 && w2.ok ? w2.value : [];
      checkCache.delete("procs|" + root());
      return json(res, { ok: true, killed: r.killed.length, dirs: dirs.length + r.dirs.length, skipped: r.skipped ?? null });
    }
    if (p === "/set-repo-std-check") {
      setRepoStdCheck(u.searchParams.get("on") === "1");
      harnessUpdCache = null;
      return json(res, { ok: true, repoStdCheck: getRepoStdCheck() });
    }
    if (p === "/repo-gates") {
      // Fourth rail chip (user 2026-10-07): does every registered repo RUN its gates — guard wired, pre-commit wired,
      // a row per constitution article. Same function as `zemory gates --all`. Cached 5′ like /harness-updates.
      const now = Date.now();
      const fresh = u.searchParams.get("fresh") === "1";
      // the chip never waits for the walk (minutes through a Docker mount, 25/10): the last rows at once, the new ones next call;
      // only the dialog's explicit re-check waits for the pass it asked for
      if (!fresh && (!repoGatesCache || now - repoGatesCache.at > 300_000)) {
        repoGatesRun ??= runInWorker<RepoGateRow[]>("docs/repo-sweep.js", "repoGateRows", [], 900_000, { isolate: "process" })
          .then((w) => {
            const rows = w.ok ? w.value : (repoGatesCache?.rows ?? []); // fail-open — a reminder surface must not die
            if (w.ok) publishRepoGates(rows); // only a real measurement reaches the other machine
            repoGatesCache = { at: Date.now(), rows };
            return rows;
          })
          .finally(() => (repoGatesRun = null));
        if (!repoGatesCache) return json(res, { checkedAt: null, measuring: true, repos: [], machines: otherMachineGates(), ...sweepState() });
        return json(res, { checkedAt: new Date(repoGatesCache.at).toISOString(), repos: repoGatesCache.rows, machines: otherMachineGates(), ...sweepState() });
      }
      if (fresh) kickRepoSweep();
      if (!repoGatesCache || fresh) {
        // The daemon's 6-hour sweep (conform · validate · todo verify) joins each repo's gaps: one chip, one list. ~5 s of
        // synchronous reads over 20 repos froze every other request (the chip's dialog opened after 7.9 s, 2026-10-20) ⇒ a
        // worker; requests that arrive while it runs share the one pass.
        // never re-run on the event loop when the worker fails: that is the very freeze the worker exists to avoid
        repoGatesRun ??= runInWorker<RepoGateRow[]>("docs/repo-sweep.js", "repoGateRows", [], 600_000, { isolate: "process" })
          .then((w) => {
            if (w.ok) publishRepoGates(w.value); // only a real measurement reaches the other machine
            return w.ok ? w.value : (repoGatesCache?.rows ?? []); // fail-open — a reminder surface must not die
          })
          .finally(() => (repoGatesRun = null));
        const rows = await repoGatesRun;
        repoGatesCache = { at: Date.now(), rows };
      }
      return json(res, { checkedAt: new Date(repoGatesCache.at).toISOString(), repos: repoGatesCache.rows, machines: otherMachineGates(), ...sweepState() });
    }
    if (p === "/harness-updates") {
      // "Update exclamation mark" (2026-08-21): which repos in the registry are OUTDATED against the current
      // standard set (missing template files / stale guards). ONLY MEASURES — applying is the job of the
      // agent/user in that repo. 5' cache: the measurement is a few hundred existsSync calls, cheap but not free,
      // and minute-level freshness has no value for something that changes a few times a week.
      const now = Date.now();
      // `fresh=1` right after applying the standard to a repo: re-measure at once, do not wait out the 5′ cache.
      if (!harnessUpdCache || now - harnessUpdCache.at > 300_000 || u.searchParams.get("fresh") === "1") kickHarnessUpd();
      const measuring = !harnessUpdCache; // no repo measurement yet: the chip says so instead of claiming all is current
      // `appUpdate` is a MACHINE-level fact (this zemory version is older than the released one), NOT cached on
      // the repo loop's 5': it is cheap (reads one small JSON file) and is what the user needs to see soonest.
      kickRemoteVersionCheck();
      // Per-repo NEWLY-dead paths from the sweep's state (plan/21 §2.3) — one small JSON read, no scan, and
      // independent of the repo-std switch: the sweep runs regardless, so its verdict is shown regardless.
      let deadPaths: ReturnType<typeof deadPathsSummary> = [];
      // "Inconclusive" comes along — dead without evidence it ever lived (plan/21 §2.3b). No colour change,
      // but it must SHOW: 2026-09-17: what cannot be probed is reported as not probed.
      let unprovenPaths: ReturnType<typeof unprovenPathsSummary> = [];
      try {
        // Watch OFF ⇒ nothing here: the chip and the Projects badges read this field, and OFF means quiet.
        if (getPathsWatch()) {
          const st = loadPathsState(pathsStateFile());
          const projs = listKnownProjects();
          deadPaths = deadPathsSummary(st, projs);
          unprovenPaths = unprovenPathsSummary(st, projs);
        }
      } catch {
        /* fail-open — a reminder surface must not die */
      }
      return json(res, { checkedAt: harnessUpdCache ? new Date(harnessUpdCache.at).toISOString() : null, measuring, stale: harnessUpdCache?.stale ?? [], appUpdate: appUpdateStatus(), appLastUpdate: readLastUpdate(resolve(dirname(fileURLToPath(import.meta.url)), "..")), repoStdCheck: getRepoStdCheck(), deadPaths, unprovenPaths, pathsWatch: getPathsWatch() });
    }
    if (p === "/automation") {
      // State for the ⚙ automation panel: config flags + real autostart status.
      return json(res, {
        autostart: getAutostart(), autosync: getAutosync(), scheduler: getScheduler(), autosyncSchedule: getAutosyncSchedule(),
        // Periodic self-recheck of the Features screen (user 2026-09-09). Shares the payload with the other automatic
        // switches because it is the SAME kind: a clock-driven job the user can turn on/off.
        checksAuto: getChecksAuto(),
        // `realtime` = intention; `realtimeWired` = FACT (is the hook in the host's settings
        // or not). Both are exposed because they can diverge: the user hand-edits settings.json, or installs on
        // a machine without Claude Code. Showing only the config flag is an empty promise.
        realtime: getRealtime(), realtimeWired: hooksInstalled(),
        // The context % threshold at which the hook reminds to close the books (clamped [50,99] in settings). Goes with the
        // realtime switch because the reminder is part of that feature — the UI adjusts it via /set-context-warn.
        contextWarnPercent: getContextWarnPercent(),
        os: autostartStatus(), shortcut: desktopShortcutStatus(), shortcutPrompted: getShortcutPrompted(),
        // Whether a background job IS running (embed/scan). Measured 2026-07-28: a background embed job ate
        // 4.592 s of CPU making EVERY endpoint 2–9× slower while the interface said nothing — it took opening
        // `Get-Process` to see it. Exposed here so next time a glance tells.
        embedRunning: schedulerChildRunning(),
      });
    }
    if (p === "/set-shortcut") {
      // `menu`/`desk` = the two checkboxes of the install dialog. Not given ⇒ BOTH (the switch in ⚙
      // keeps its old behaviour). `asked=1` stamps "already asked" so the install invitation does not nag.
      const pick = { startMenu: u.searchParams.get("menu") !== "0", desktop: u.searchParams.get("desk") !== "0" };
      const st = setDesktopShortcut(u.searchParams.get("on") === "1", pick);
      if (u.searchParams.get("asked") === "1") setShortcutPrompted(true);
      return json(res, { ok: true, shortcut: st });
    }
    if (p === "/shortcut-asked") {
      // The user has SEEN the invitation (clicked Create, clicked Skip, or closed the dialog) ⇒ stop inviting. "Asked"
      // is NOT "created": choosing no and being asked again on every app launch is a real annoyance.
      setShortcutPrompted(true);
      return json(res, { ok: true });
    }
    if (req.method === "POST" && p === "/drive-sync") {
      // Run-hidden sync (user 2026-07-21): the old handler awaited syncDrive
      // INLINE — scan + encrypt + merge + ONNX embed all on this single-threaded
      // event loop, so the whole daemon froze for the duration (same bug class
      // as the scheduler's in-process embed). Now: start the child job and
      // return immediately; the page polls /sync-status.
      if (!getDriveDir()) return json(res, { ok: false, error: "no Drive folder linked" });
      if (cliHoldsWrite()) return json(res, { ok: false, error: "a CLI write is running — try again shortly" });
      // `preempt`: this is a PERSON clicking, not the machine running on its own ⇒ the maintenance chain must yield
      // (user settled 2026-08-28). The scheduler's auto-sync does NOT pass this flag — it queues.
      const st = startSyncJob(() => invalidateDashboard(), { preempt: true });
      if (!st.running && st.ok === false) {
        // `yielding…` is NOT an error: the maintenance chain is backing off and sync will start itself in
        // a few seconds. Returns `ok:true` so the surface shows "waiting for its turn" instead of a terse red line —
        // reporting failure for something running exactly as planned is the fastest way to make the user click wildly.
        if (st.error?.startsWith("yielding")) return json(res, { ok: true, running: false, pending: true, note: st.error });
        return json(res, { ok: false, error: st.error ?? "could not start sync" });
      }
      return json(res, { ok: true, running: true, startedAt: st.startedAt });
    }
    if (p === "/sync-status") {
      // Progress probe for the run-hidden sync dialog / Global-tab spinner.
      return json(res, syncJobStatus());
    }
    if (p.startsWith("/scripts/") && p.endsWith(".js")) return serveFrontend(res, "scripts", basename(p), "text/javascript; charset=utf-8");
    if (p.startsWith("/public/") && p.endsWith(".js")) return serveFrontend(res, "public", basename(p), "text/javascript; charset=utf-8");
    if (p.startsWith("/styles/") && p.endsWith(".css")) return serveFrontend(res, "styles", basename(p), "text/css; charset=utf-8");
    if (p === "/favicon.ico") return serveBinary(res, "assets", "favicon.ico");
    if (p === "/manifest.webmanifest") return serveBinary(res, "assets", "manifest.webmanifest");
    if (p.startsWith("/assets/")) return serveBinary(res, "assets", basename(p));
    // UI refactor (plan 15) — the 5-screen "AI Memory OS" shell is the ONLY app (served at /
    // and /app). The old cockpit retired 2026-07-27: 18 files moved to
    // attic/frontend-cockpit/, the /cockpit route removed. It was a fallback during
    // the transition, but kept long it became debt: the whole UI test suite was still anchored to it so the real UI
    // ran many rounds with no gate at all (now backend/test/app-ui.test.mjs).
    // An UNKNOWN path that looks like an API must 404, NOT fall into the app shell.
    //
    // Before, every unmatched path returned 200 + HTML. A consequence measured in the audit
    // 2026-08-02: my live surface scan called `/scope-tree` (an endpoint that does NOT exist —
    // that data lives in `/memory-status`) and got **200**, so the result table reported "ALL
    // 200" while one entry was nothing. Clients suffered too: mistype one letter in an
    // endpoint name and you got HTML then broke at `JSON.parse`, with an unrelated message.
    // Only two paths get the app shell: `/` and `/app` — everything else is real or a 404.
    if (p !== "/" && p !== "/app") {
      res.writeHead(404, { "content-type": "application/json; charset=utf-8" });
      return res.end(JSON.stringify({ error: "not found", path: p }));
    }
    // no-store: the shell is read straight from disk on each request; without it the WebView2 window could
    // show an old cached page after an edit + restart.
    res.writeHead(200, { "content-type": "text/html; charset=utf-8", "cache-control": "no-store" });
    res.end(withSettings(readFileSync(join(FRONTEND_DIR, "pages", "app.html"), "utf8"), req.headers));
  }));

  // FIXED port so the UI always lives at one address (bookmarkable; the settings
  // of the page lie in settings.db, not in the browser). If it is
  // already taken by OUR UI, don't start a rival: just open that one.
  const wanted = uiPort();
  const running = await probeZemoryUi(wanted);
  if (running) {
    const url = `http://127.0.0.1:${wanted}`;
    if (running === "busy") {
      // Someone holds the port but is too busy to answer. Do NOT start a second
      // daemon on a fallback port — that is how two writers on one DB happened.
      console.log(`zemory ui — port ${wanted} is held and not responding (busy daemon?).`);
      console.log(`  Not starting a rival instance. Open ${url}, or stop that process and retry.`);
      autoOpen(url);
      server.close();
      return;
    }
    // the OTHER install (native vs Docker) is never joined: they are backups of each other, one runs (plan/30 §0)
    if (running.runtime !== RUNTIME) {
      console.log(`zemory ui — ${otherRuntimeMessage(running.runtime, wanted)}`);
      process.exitCode = 1;
      server.close();
      return;
    }
    console.log(`zemory ui — already running (pid ${running.pid}) -> ${url}`);
    autoOpen(url);
    server.close();
    return;
  }
  let port = wanted;
  try {
    await listenOn(server, wanted);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "EADDRINUSE") throw error;
    // Port held by a NON-zemory process — fall back to an ephemeral one rather
    // than refusing to start, and say why the address is unusual.
    await listenOn(server, 0);
    const addr = server.address();
    port = typeof addr === "object" && addr ? addr.port : 0;
    console.log(`zemory ui — port ${wanted} is taken by another app; using ${port} for this run.`);
  }
  const url = `http://127.0.0.1:${port}`;
  console.log(`zemory ui -> ${url}  (Ctrl+C to stop)`);
  // This process IS the daemon now (it won the port). Arm the crash black box
  // FIRST (a native segfault in a later step must still leave a report), then
  // reconcile the OS autostart hook and start the idle background scheduler.
  armCrashReport();
  daemonLog(`daemon up on ${url} pid=${process.pid}`);
  // the machine's own skills follow the HS this build carries (docs/machine-skills.ts): a machine that just took a zemory
  // update has them at once, with no command of its own
  void import("./docs/machine-skills.js").then(({ installMachineSkills }) => {
    for (const s of installMachineSkills()) if (s.verdict !== "current") daemonLog(`[machine-skills] ${s.name} v${s.version} ${s.verdict}${s.kept ? ` (hand copy kept in ${s.kept})` : ""}`);
  }).catch(() => undefined);
  // the token the host's `zemory` shows on POST /cli (util/cli-relay.ts) - written now, before any host command needs it
  if (RUNTIME === "docker") ensureCliToken();
  // the prompt hook's harness check walks a repo tree: in the daemon it runs in a worker thread, never on this loop (2026-11-09)
  deferHarnessCheck((here, notePath) => void harnessNoteInWorker(here, notePath));
  hookPool()?.warm(); // the hook workers start with the daemon, not on the first prompt
  void import("./modules/chat/boot.js").then((m) => m.bootChat()).catch((e) => daemonLog(`chat did not start: ${e instanceof Error ? e.message : String(e)}`)); // plan/45 §6b, §7a
  // a running turn reaches the GM while it runs, not at its end (jobs/live-ingest.ts): the fast lane ingests what queued
  {
    const sizes = new Map<string, number>();
    setInterval(() => {
      void import("./jobs/live-ingest.js").then((m) => m.liveIngestTick(sizes)).catch(() => {});
    }, 3_000).unref();
  }
  // every letter of the mail store into the GM (idempotent): letters from before 4.19.9, or one whose GM write failed
  setTimeout(() => {
    void import("./memory/mail-gm.js")
      .then((m) => {
        const r = m.mailBackfill();
        if (r.added) daemonLog(`mail: ${r.added} of ${r.letters} letter(s) written into the GM`);
      })
      .catch((e) => daemonLog(`mail backfill failed: ${e instanceof Error ? e.message : String(e)}`));
  }, 5000).unref();
  // Primes 3 CHEAP checks (FTS query · read docs · read skill — <1s each) so the first window that opens
  // has the pill lit right away. DELIBERATELY does not prime deep probes (vector/rerank load a model for 8s+ — kept manual).
  setTimeout(() => {
    // `templates` is CHEAP too (one readdir pass) and is a REMINDER row — primed too so it lights up on the first
    // launch, instead of waiting for someone to click Check to learn there is an unwired template set.
    for (const f of ["memory", "validate", "grill", "templates"]) {
      void runCheckOffLoop(f).then((r) => checkCache.set(`${f}|`, { at: Date.now(), r })).catch(() => {});
    }
  }, 1500);
  // Heartbeat every 30 s — the ONLY thing left when the daemon is hard-killed (see daemon-log.ts).
  // `unref` so it does not keep the process alive for a single extra beat.
  daemonHeartbeat();
  setInterval(() => { daemonHeartbeat(); void import("./jobs/run-watch.js").then((m) => m.runWatchTick()).catch(() => {}); void import("./jobs/session-watch.js").then((m) => m.sessionWatchTick()).catch(() => {}); void import("./modules/agents/queue.js").then((m) => m.agentsTick()).catch(() => {}); void import("./modules/review/flow.js").then((m) => m.reviewTick()).catch(() => {}); void import("./jobs/mail-open.js").then((m) => m.mailOpenTick()).catch((e) => daemonLog(`[mail-open] ${e instanceof Error ? e.message : String(e)}`)); }, 30_000).unref(); // + run and session watch, the agent run queue (plan/44 §5a), the law reviews (plan/46), a session for a letter with work (plan/45 §6f)
  // repos behind HS are measured (and synced, jobs/repo-autoupdate.ts) every 15 minutes with no window open too; the first
  // pass 3 minutes after boot, off the scheduler's starting beats
  setTimeout(kickHarnessUpd, 3 * 60_000).unref();
  setInterval(kickHarnessUpd, 15 * 60_000).unref();
  // Before the first link opens: a block a session receives is merged by the fast lane's child, never on this event loop.
  const blockSink = useFastLaneMerge(() => fastLane?.requestMerge());
  // KEEP LINKS — this beat only watches the REGISTRY (every paired machine must have a link being held, and no
  // machine outside the registry may be held). Connecting and reconnecting live in each link's own loop, so
  // the beat here is cheap and need not be dense. Runs one round right away: waiting the first 30 seconds means 30 seconds of the user opening
  // the app and seeing "not connected" without understanding why.
  void linkTick(root());
  setInterval(() => void linkTick(root()), 30_000).unref();
  reconcileAutostart(getAutostart());
  // a shortcut still pointing at a moved install's icon/launcher is rewritten; one PowerShell call, kept off the start path
  setTimeout(() => void reconcileShortcuts(), 5_000).unref();
  startScheduler();
  // FAST LANE (plan/24 §12, §13): a cheap poll every 2 s — offer this machine's new messages on the links and land received
  // blocks in a child process through the job slot. Off unless p2p is on and a machine is paired.
  const laneOn = (): boolean => getP2pEnabledSync() && getP2pPeers().length > 0;
  // While the lane is on, ITS embed lane does the embedding — the 30′ round skips its embed step (plan/24 §12.7).
  setEmbedLaneProbe(laneOn);
  fastLane = new FastLane({
    dbPath: () => currentMemoryDb(),
    host: () => hostname(),
    enabled: laneOn,
    // One indexed query (~90 ms) every FAST_FRONTIER_PROBE_MS: is a recent message still waiting for its vector?
    frontier: () => embedFrontierId(currentMemoryDb()),
    syncRunning: () => syncJobRunning(),
    kickLinks: () => {
      let n = 0;
      for (const l of links.values()) if (l.kick?.()) n++;
      void import("./memory/channel/index.js").then((ch) => {
        n += ch.kickInboundLinks();
        if (n === 0) daemonLog("[fastlane] no live link right now — the messages go on the next connect");
      });
    },
    peers: () => getP2pPeers(),
    log: (m: string) => daemonLog(m),
    onMerged: () => invalidateDashboard(),
    onBlocksMerged: (r) => blockSink.merged(r),
  });
  setInterval(() => fastLane?.tick(), 2_000).unref();
  // MACHINE-TO-MACHINE CHANNEL: start LISTENING if the user has turned it on (plan/24 §7 step ④).
  // OFF by default ⇒ on a machine where it is not on, this line does nothing and opens no port.
  void refreshChannelServer();
  autoOpen(url);
  // System-tray presence (fail-open, constitution article 9): Open re-focuses the window, Quit
  // stops the daemon. Only the instance that WON the port reaches here — the
  // attach paths above already returned — so there is never a second icon.
  // Clear any GHOST tray icon a hard-killed / crashed prior instance left behind
  // (Windows keeps it until hover); then add ours. Ports DuAnA's startup sweep.
  sweepDeadTrayIcons();
  startTray(url, {
    onOpen: () => openWindow(url, "tray"),
    onQuit: () => shutdown("tray quit"),
  });
  // A hard daemon exit used to ORPHAN the embed/sync child (it kept writing the
  // DB; the next boot spawned a second writer). Clean up on the signals we can
  // catch; taskkill /F still can't be caught — the write-gate busy check plus
  // retry-with-backoff stay as the net for that case (audit 2026-07-21).
  let shuttingDown = false;
  function shutdown(reason: string): void {
    if (shuttingDown) return; // a second signal must not race the tray handshake
    shuttingDown = true;
    daemonLog(`shutting down (${reason})`);
    stopScheduler();
    stopSyncJob();
    fastLane?.stop();
    closePrevWindow();
    // The tray helper needs a moment to tell Windows to REMOVE its icon; exiting
    // synchronously here is what left the ghost icon behind (user 2026-07-21).
    // Hard backstop so a wedged helper can never block the exit.
    // `stopTray` is now SYNCHRONOUS: we launch the tray process ourselves so killing it is an OS signal, there is no longer
    // an IPC loop to wait for — and no more door for ghost icons. A short beat is still kept before
    // exiting so the OS has time to reclaim the icon.
    stopTray();
    setTimeout(() => process.exit(0), 120).unref();
  }
  process.on("SIGINT", () => shutdown("SIGINT"));
  process.on("SIGTERM", () => shutdown("SIGTERM"));
  // Black box: a daemon must never die silently. Whatever path ends the process
  // (signal, tray quit, drained loop, crash) leaves a line saying so.
  process.on("exit", (code) => {
    daemonLog(`process exit code=${code}`);
    daemonExitMark(); // the window tells a daemon that left from one killed from outside by this mark
  });
  process.on("uncaughtException", (e) => {
    daemonLog(`uncaughtException: ${e instanceof Error ? (e.stack ?? e.message) : e}`);
    process.exit(1);
  });
  process.on("unhandledRejection", (e) => {
    daemonLog(`unhandledRejection: ${e instanceof Error ? (e.stack ?? e.message) : e}`);
  });
}
