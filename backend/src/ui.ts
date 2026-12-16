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
// `refreshRemoteVersion` đã rời khỏi đây cùng lượt bàn giao selfupdate 2026-09-18: việc dựng nay
// xảy ra ở tiến trình NGOÀI, nên daemon này không còn "sau khi dựng xong" để mà đo lại. Daemon MỚI
// tự đo ở nhịp của nó, và vì `have` lúc đó đã bằng `latest` nên chip không kêu oan.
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
import { attachmentBlob, attachmentsFor } from "./memory/attachments.js";
import type { AttachmentMeta } from "./memory/attachments.js";
// `recall` (hybrid+rerank) KHÔNG còn được gọi từ daemon nữa — nó là lớp đắt, nay chạy ở
// tiến trình con qua `deepSearchChild`. Bề mặt này chỉ giữ đường RẺ (`search` = FTS + lọc).
import { DEFAULT_SEARCH_LIMIT, SNIPPET_MAX_CHARS, getMessageContext, getSessionThread, search } from "./memory/search.js";
import { digestBackfill } from "./memory/digest.js";
import { relocateMemory, storageInfo } from "./memory/relocate.js";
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

// Cache của /harness-updates — phép đo rẻ nhưng chạy trên MỌI project trong registry.
/**
 * MỌI địa chỉ IPv4 của máy này mà máy khác gọi tới được — không phải "cái đoán là đúng".
 *
 * Vì sao trả về DANH SÁCH: máy thật thường có nhiều card. Đo 2026-09-16 trên một máy thật: MỘT card
 * Wi-Fi và MỘT card LAN dây, ở HAI dải khác nhau — máy kia chỉ tới được một dải, nên khai nhầm card là
 * đưa một địa chỉ KHÔNG BAO GIỜ tới được, mà cả hai bên đều không có cách nào biết mình vừa đưa nhầm.
 * Bỏ loopback và link-local (`169.254.*`): cả hai không bao giờ là đường máy kia đi vào.
 */
/** Tách dòng cho cả CRLF lẫn LF. */
const SPLIT_LINES = /\r?\n/;

/**
 * Địa chỉ nào CỐ ĐỊNH — đọc từ hệ điều hành, đệm lại vì nó gần như không đổi.
 *
 * `os.networkInterfaces()` KHÔNG nói được cấp phát tĩnh hay DHCP, nên phải hỏi OS. Chỉ Windows có
 * đường rẻ (`PrefixOrigin`); OS khác trả rỗng ⇒ bề mặt không dán nhãn, KHÔNG đoán (điều 9 + điều 12).
 * Vì sao đáng hỏi: đo 2026-09-20 trên chính máy này, địa chỉ Wi-Fi đổi `.90` → `.81` trong một buổi,
 * còn địa chỉ LAN dây khai `Manual` thì đứng yên — người dùng cần biết cái nào đưa đi mới dùng lại được.
 */
let fixedAddrCache: { at: number; set: Set<string> } | null = null;
let fixedAddrInFlight = false;
/**
 * 🔴 KHÔNG BAO GIỜ chặn: PowerShell khởi động ~1 s và tới 6 s khi máy bận — bản cũ chạy nó ĐỒNG BỘ
 * trong lượt trả lời trạng thái kênh (CPU profiler 25/09: 1,2 s chặn event loop). Nay trả bản ĐỆM ngay
 * (lần đầu: rỗng — nhãn "cố định" hiện ở lượt vẽ kế), còn lời hỏi PowerShell chạy BẤT ĐỒNG BỘ phía sau.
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
        // fail-open: không hỏi được thì giữ bản cũ (nếu có), đừng dán nhãn bừa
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
    /* fail-open — không đọc được card mạng thì thôi, đừng làm chết cả bề mặt */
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
 * LÀM MỚI số phiên bản của remote — ở TIẾN TRÌNH CON, không bao giờ trong vòng lặp sự kiện.
 *
 * `measureRemoteVersion` chạy hai ba lệnh git có mạng: nhanh thì 1 s, mạng xấu thì tới hạn 30 s.
 * Gọi thẳng ở đây là đóng băng daemon đúng khoảng đó — mọi nút bấm, mọi nhịp tim của cửa sổ đều
 * đi qua chính vòng lặp này. Nên: đọc cache (rẻ), hết hạn thì PHÓNG `selfupdate --check` rồi trả
 * lời ngay bằng số cũ; số mới hiện ở nhịp hỏi sau.
 *
 * Why it hooks in HERE and not in the scheduler's maintenance chain: that chain sits behind the `scheduler` switch,
 * and turning the scheduler off does not mean "stop telling me about new versions" - one switch must not carry
 * unrelated features. Every open window asks here, whatever the switches say.
 */
let remoteCheckRunning = false;
function kickRemoteVersionCheck(): void {
  try {
    // Truyền bản ĐANG CHẠY vào: đổi bản ⇒ đệm hết hạn ngay, xem chú thích ở `cacheDue`.
    if (remoteCheckRunning || !cacheDue(readUpdateCache(), Date.now(), undefined, undefined, appVersion())) return;
    const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
    remoteCheckRunning = true;
    const child = spawn(process.execPath, [join(root, "dist", "cli.js"), "selfupdate", "--check"], { cwd: root, stdio: "ignore", detached: false, windowsHide: true });
    child.on("exit", () => { remoteCheckRunning = false; });
    child.on("error", () => { remoteCheckRunning = false; });
  } catch {
    remoteCheckRunning = false; /* fail-open — không đo được thì thôi, chip im */
  }
}
// Cache của /check — pill Healthy phải có sẵn khi cửa sổ mở, không bắt user bấm Recheck oan.
const checkCache = new Map<string, { at: number; r: unknown }>();
/** Checks being measured again in the background for a stale cache entry: one pass per key at a time. */
const checkRunning = new Set<string>();
/**
 * Bộ kiểm sức khoẻ ở WORKER. `runCheck` khai async nhưng bên trong ĐỒNG BỘ: quét đường dẫn docs, `git`
 * qua `spawnSync`, liệt kê tiến trình trình duyệt bằng `execFileSync` — CPU profiler 25/09 bắt được
 * chúng trong các khoảng daemon đứng (2,4 s riêng phần liệt kê trình duyệt). Worker hỏng ⇒ chạy tại
 * chỗ (chậm nhưng không để chip sức khoẻ trống).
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
import { getPathsWatch, setPathsWatch } from "./config/settings.js";
import { getShortcutPrompted, setShortcutPrompted } from "./config/settings.js";
import { type ScopeLane, markConnectionsStale, scopeTree, toggleLane } from "./memory/scope.js";
import { hooksInstalled, installHooks, readContextState, uninstallHooks } from "./memory/capture-hook.js";
import { parsePathMap, relayHook } from "./memory/hook-relay.js";
import { deferHarnessCheck } from "./memory/capture-hook.js";
import { harnessNoteInWorker } from "./jobs/harnessworker.js";
import { HookLanes } from "./jobs/hookpool.js";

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
  // ĐỌC XONG RỒI MỚI cam kết header. Thứ tự ngược lại (writeHead 200 trước, readFileSync
  // sau) là một bẫy TREO chứ không phải 404: file thiếu ⇒ readFileSync ném, nhưng header
  // 200 đã gửi rồi nên writeHead(404) trong catch lại ném ERR_HTTP_HEADERS_SENT ⇒ res.end()
  // không bao giờ chạy ⇒ client chờ mãi, không timeout, không lỗi. Đo được 2026-07-27 khi
  // xin một file của cockpit cũ vừa nghỉ hưu: curl treo hẳn, còn app.js thì 200 bình thường.
  let body: string;
  try {
    body = readFileSync(target, "utf8");
  } catch {
    res.writeHead(404, { "content-type": "text/plain" });
    res.end("not found");
    return;
  }
  // KHÔNG có header cache thì trình duyệt áp cache PHỎNG ĐOÁN: sửa xong app.js/app.css
  // mà cửa sổ đang mở vẫn chạy bản cũ, và không có cách nào biết ngoài việc nhìn thấy
  // tính năng "không có". Vỏ HTML đã `no-store` từ trước; script/style thì bị bỏ sót nên
  // vỏ mới đi kèm script cũ. Đây là file đọc thẳng từ đĩa của một daemon cục bộ ⇒ không
  // cache là đúng, chi phí bằng không.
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
  // Cùng bẫy treo như serveFrontend — đọc trước, cam kết header sau.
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
  /** Kênh có đang BẬT không — tách khỏi `linked` (có đường và đường đó dùng được). */
  on: boolean;
  exists: boolean;
  writable: boolean;
  bundles: number;
  error: string | null;
  /** Sync depth (plan 08 §7): "lean" rows bundle (default) | "full" snapshot. */
  level: "lean" | "full";
  /** L3 (§7 bước ③): có chở ảnh/file đính kèm trong bundle không. Độc lập với `level`. */
  atts: boolean;
  /** % tin đã đẩy lên Drive, ĐẾM THEO HÀNG (không phải theo id). 100 khi bộ nhớ rỗng. */
  syncPercent: number;
  syncedMessages: number;
  totalMessages: number;
  pendingMessages: number;
  /** Lần đẩy Drive gần nhất của máy này (sync_state.updated_at) — null = chưa từng. */
  lastPushAt: string | null;
  /** Thời điểm của tin MỚI NHẤT trong bộ nhớ — để đối chiếu "đã đủ" có thật là mới nhất không. */
  newestAt: string | null;
  /** Đèn sức khoẻ sync gộp mọi tầng (job hỏng · bị cắt · kẹt · ứ lâu) — xem `syncHealthOf`. */
  health: { level: "ok" | "warn" | "error"; code: string; mins?: number; detail?: string };
}

/**
 * Watermark đẩy Drive của MÁY NÀY so với số tin nó đang giữ.
 *
 * ĐẾM THEO HÀNG, KHÔNG theo id. Bản cũ lấy `MAX(id)` làm "tổng số tin" và
 * `MAX(id) − watermark` làm "số tin chờ" — sai vì id là AUTOINCREMENT CÓ LỖ HỔNG
 * (forget, whole-replace re-ingest). Đo trên DB thật 2026-07-27: MAX(id) = 1.836.847
 * nhưng COUNT(*) chỉ 172.333 — lệch **10,7×**. Với một watermark trễ thật
 * (1.127.371) công thức cũ báo **709.476 tin chờ** trong khi sự thật là **70.247**:
 * bịa ra 639.229 tin không tồn tại (điều 12 cấm số phản-thực).
 *
 * Kèm `lastPushAt` + `newestAt` để UI nói được VÌ SAO đang "đủ" — user báo card này
 * "luôn kêu đã đủ" trong khi panel quét bảo có tin mới; hai panel trả lời hai câu
 * khác nhau (nạp vào DB ≠ đẩy lên Drive) nên phải hiện mốc thời gian mới đối chiếu được.
 */
/**
 * Phần trăm đã đẩy — 100 là LỜI KHẲNG ĐỊNH, không phải phép làm tròn (user chốt 2026-08-30:
 * *"hụt mấy trăm mess thì không bao giờ được tính là 100%"*). Bản cũ `Math.round` cho
 * 321.320/321.818 (thiếu 498 tin) ra tròn **"100%"** — donut xanh đặc nói "đủ" trong khi kênh
 * đang hụt, và người dùng nhìn donut để quyết có cần bấm Sync hay không. Nay: chỉ khi đẩy ĐỦ
 * TỪNG TIN mới là 100; còn thiếu thì floor + trần 99 — thà báo thiếu 1% oan còn hơn báo đủ điêu.
 * Hàm thuần, export cho cổng đo (`last-sync.test.mjs`).
 */
export function syncPercentOf(synced: number, total: number): number {
  if (total <= 0 || synced >= total) return 100;
  return Math.min(99, Math.floor((Math.max(0, synced) / total) * 100));
}

/**
 * MỘT ĐÈN SỨC KHOẺ SYNC gộp mọi tầng — user chốt 2026-08-30 sau ca ổ G: đơ cả buổi mà dashboard
 * im re: *"nó gãy ở drive thì cũng phải báo sync vấn đề… user chỉ nhìn thông số và dashboard,
 * chứ ai cần biết vấn đề nằm ở đâu"*. Trước đó mỗi tầng hỏng một kiểu và KHÔNG tầng nào lên UI:
 * lượt hỏng chỉ vào `daemon.log` · lượt bị cắt không để lại gì · con sync kẹt syscall thì chạy
 * "mãi mãi" · tin ứ + lần đẩy cũ dần mà donut vẫn xanh. Hàm THUẦN để cổng đo (`last-sync.test`).
 *
 * Trả `code` (khoá i18n phía UI) + tham số — KHÔNG trả câu chữ, vì UI phải song ngữ đủ hai dict.
 * Thứ tự xét = mức nguy giảm dần; `detail` là nội dung động (câu lỗi của lượt hỏng), passthrough.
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
  // ① Lượt đang chạy quá lâu = nghi kẹt (hai ca thật: 29/08 kẹt 55′, 30/08 kẹt ~70′ vì ổ G: đơ —
  //   cả hai đều "đang chạy" mãi mãi mà không ai báo). Trần THEO BƯỚC (báo oan thật 14:27 cùng
  //   ngày: embed 56′ đang cày 3.552 s CPU mà đèn hô "Drive hang?" — embed là việc LOCAL, tin
  //   tool-dump dài làm 500 tin/lượt tốn 30–60′ hợp lệ): bước đụng DRIVE quá 45′ = đỏ; `embed`
  //   quá 45′ chỉ VÀNG "đang nhúng lô lớn", quá 180′ mới đỏ (đồng bộ với trần watchdog).
  if (s.runningForMs !== null && s.runningForMs > 45 * 60_000) {
    const m = mins(s.runningForMs);
    if (s.phase !== "embed") return { level: "error", code: "runStuck", mins: m };
    if (s.runningForMs > SYNC_WATCHDOG_EMBED_MS) return { level: "error", code: "runStuck", mins: m };
    return { level: "warn", code: "embedLong", mins: m };
  }
  // ② Đang chạy bình thường ⇒ nói "đang chạy, phút thứ mấy, bước nào" — chưa xong thì KHÔNG được
  //   im như đã xong (user: "chưa chạy xong… đéo có được nói là xong").
  if (s.runningForMs !== null) return { level: "ok", code: "running", mins: mins(s.runningForMs), detail: s.phase ?? undefined };
  // ③ Lượt gần nhất hỏng/bị cắt VÀ vẫn còn tin chờ (chưa có lượt nào chuộc lại) ⇒ đỏ.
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
  // ④ Tin ứ mà lịch tự sync bật và lần đẩy cuối đã quá 3 chu kỳ (sàn 90′) ⇒ tự sync đang
  //   KHÔNG tới lượt — vàng. (Tự sync tắt = user chủ động sync tay, số pending hiện sẵn, không báo.)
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
  /** Worker hỏng ⇒ số của lượt đếm được gần nhất (hoặc 0 khi chưa đếm được lần nào), không phải số tươi. */
  stale?: true;
  /** No count has landed yet (the first one after a start is still running): the numbers are placeholders, not zeros. */
  counting?: true;
};

/**
 * Tiến độ đẩy Drive, KHÔNG khoá event loop — đường chính của bảng số và /sync-pulse.
 *
 * Đếm ở worker (`jobs/driveprogress.ts`); TTL ngắn (5 s) + một lượt tại một thời điểm, để một loạt
 * request dồn không đẻ một loạt lượt quét toàn bảng. Worker hỏng ⇒ trả SỐ CŨ gắn `stale`, KHÔNG đếm
 * lại trên event loop. Đo 13/10 (máy nhà, kho 4,6 GB trên HDD): worker quá 60 s, đường lùi đồng bộ
 * đứng daemon 400 s (12/10: 889 s) — không nạp, không gửi, không merge. Số cũ vài phút rẻ hơn thế.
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
// ── PROBE DRIVE — KHÔNG BAO GIỜ sờ ổ đám mây trên event loop của daemon (vá 2026-08-30) ─────
// Logic thật DỜI sang `jobs/driveprobe.ts` và chạy trong TIẾN TRÌNH CON có trần giờ. Vì sao:
// Google Drive File Stream đơ HAI LẦN trong một giờ (đo cùng ngày) — syscall trên G: không trả
// về cũng không ném, và mỗi lượt poll /memory-status gọi probe đồng bộ ⇒ event loop đông cứng,
// nhịp tim đứng 13′, /ping chết, dashboard thành ảnh tĩnh không một dòng đỏ. Syscall treo
// trong-tiến-trình không ngắt được, nhưng tiến trình CON thì GIẾT được (execFile timeout —
// đã kiểm chứng trên chính cú treo thật). Daemon chỉ đọc CACHE; con tự làm tươi ở nền.
// Shape của probe IMPORT từ driveprobe.ts — một nguồn, không chép tay bản thứ hai để rồi lệch.
const PROBE_TTL_MS = 30_000;
const PROBE_TIMEOUT_MS = 8_000;
let probeCache: { at: number; dir: string; v: DriveProbe } | null = null;
let probeInFlight = false;

function driveprobeEntry(): string {
  return fileURLToPath(new URL("./jobs/driveprobe.js", import.meta.url));
}

/** Kết quả probe khi ổ KHÔNG trả lời — nói thẳng, không đoán "folder not found". */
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
        /* stdout hỏng — rơi xuống nhánh lỗi */
      }
    }
    // Con bị giết vì quá giờ / chết bất thường ⇒ ổ đang treo. Đây là THÔNG TIN, không phải lỗi
    // cần giấu: card Drive hiện "✗ drive not responding" — đúng yêu cầu "gãy ở drive phải báo".
    probeCache = { at: Date.now(), dir, v: probeHungResult(dir) };
  });
}

/** Bản cache — trả NGAY (không sờ G:), tự làm tươi ở nền khi quá TTL. */
function probeDrive(dir: string): DriveProbe {
  const now = Date.now();
  if (!probeCache || probeCache.dir !== dir || now - probeCache.at > PROBE_TTL_MS) kickProbe(dir);
  if (probeCache && probeCache.dir === dir) return probeCache.v;
  // Chưa từng có số cho đường này (vừa đổi path / vừa khởi động): nói "đang dò", KHÔNG chặn.
  const path = dir.trim();
  return { path, linked: !!path, exists: false, writable: false, bundles: 0, error: path ? "probing…" : null, volume: null, storeBytes: 0 };
}

/** Probe TƯƠI cho cú bấm Link — user vừa gõ đường mới, cần phán ngay; chặn CÓ TRẦN 8 s. */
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

/** Đèn sức khoẻ sync tại thời điểm gọi — gom số kho + sổ kết cục + job đang chạy vào `syncHealthOf`. */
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
// đã DỜI xuống `memory/scanweb.ts` (2026-08-28) — nghiệp vụ thuộc domain, surface chỉ
// wire (`03_STRUCTURE §4`). Chúng được import ở đầu file; ở đây chỉ còn phần thuộc UI.

/** Khe trống kế tiếp — nút "thêm tài khoản" không bắt người dùng tự đặt tên. */
function nextAccountSlot(platform: string): string {
  const have = new Set(accountsOf(platform));
  for (let i = 2; i < 20; i++) if (!have.has(String(i))) return String(i);
  return "20";
}

/**
 * Khe để đăng nhập MỘT tài khoản chưa có khe: dùng lại khe phụ đang TRỐNG (chưa từng nối được)
 * trước, hết mới đẻ khe mới. Đo 2026-08-28: mỗi lần bấm hàng "chưa nối" là một khe mới (2·3·4·5)
 * — bốn thư mục profile, bốn cổng CDP, không cái nào đăng nhập được; người dùng bấm lại vì
 * lần trước chưa xong, không phải vì muốn thêm tài khoản.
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
 * Kéo web chat cho từng nền, KHÔNG tương tác.
 *
 * Vì sao không tương tác: `scanWeb` nhận `onNeedLogin` để HỎI rồi chạy tiếp — hợp với CLI
 * (có TTY), nhưng qua HTTP thì giữ request mở chờ người dùng đăng nhập là treo daemon.
 * Nên ở đây bỏ callback: `scanWeb` vẫn MỞ cửa sổ đăng nhập rồi trả 'need-login', UI đọc
 * dòng đó, hiện dialog, và bấm "chạy tiếp" là gọi `/memory-scan-web?platform=…`.
 *
 * Một nền hỏng KHÔNG được kéo nền kia theo (fail-open, HP điều 9) — lỗi ghi vào dòng của
 * chính nền đó.
 */
/**
 * Bảng Liên kết + kiểm LẠI mọi nền web đang có cửa sổ mở.
 *
 * Vì sao phải kiểm ở đây: user đăng nhập trong cửa sổ claude, nhưng app lúc đó chỉ đang
 * theo dõi nền vừa được BẤM (chatgpt) ⇒ hàng claude đứng nguyên ở ⚠ dù đã đăng nhập
 * xong (*"vào web xong nhưng app ko hề nhận dc đăng nhập"*). Nay mỗi lần đọc bảng là
 * hỏi lại tất cả — `probeOnly` nên nó KHÔNG mở cửa sổ và không kéo gì; cửa sổ nào không
 * sống thì giữ nguyên kết quả lần kiểm trước.
 */
/**
 * CANH ĐĂNG NHẬP — daemon là người nhận, không phải UI (user 2026-08-28: *"đăng nhập xong web
 * claude nó phải trả lại đăng nhập xong… rồi app nhận đăng nhập mới đúng"*).
 *
 * Đo ca hỏng: `/connect` mở cửa sổ, trả `need-login` sau ~73 s rồi BUÔNG. Người dùng đăng nhập
 * xong (backend probe sau đó thấy `connected=true`), nhưng không ai KÉO và không ai BÁO — kho vẫn
 * 0 phiên claude-web mới từ 16/07, hộp "Thêm nguồn" đứng ở "đang chờ…". Trước đây phần canh nằm ở
 * UI (`connPoll`), tức chỉ chạy khi cửa sổ app còn mở và chỉ 3 phút; cờ `connPending` lại không
 * được đặt ở đường nút "Đăng nhập" nên có thấy cũng không kéo.
 *
 * Nay: sau mỗi `need-login`, daemon probe khe đó 5 s/lượt tới 15 phút; thấy đăng nhập ⇒ ghi
 * `webAuth`, KÉO ngay qua chính cửa sổ đang mở (`scanWebPlatforms` — attach, không mở thêm cửa sổ
 * nhờ luật MỘT KHE = MỘT CỬA SỔ), ghi `webPull`, làm tươi dashboard. UI chỉ vẽ lại theo `/connections`.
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
  if (loginWatch.has(lane)) return; // một khe một người canh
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
        // Bước 2 của vòng đăng nhập: trang "✓ Đã liên kết" ngay trong cửa sổ vừa đăng nhập.
        const q = new URLSearchParams({ platform, who: probe.email ?? "", pulled: String(r?.pulled ?? 0), total: String((r?.pulled ?? 0) + (r?.skipped ?? 0)) });
        void showLinkedPage(platform, acct, `http://127.0.0.1:${uiPort()}/linked?${q.toString()}`);
        return;
      }
    } catch {
      /* fail-open: lượt probe hỏng thì thử lại nhịp sau */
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
      // 🔴 KHE CHƯA TỪNG NỐI ⇒ KHÔNG DÒ (user 2026-09-11: *"sao cứ tự nối quài vậy"*).
      // Dò là để KIỂM LẠI một phiên đã từng có, không phải để đi thử một nền người dùng chưa
      // hề chọn. Và nó không hề vô hại: `scanWebInner` tạo thư mục profile + `imports/` NGAY
      // dòng đầu, nên một lượt dò "chỉ đọc" để lại dấu chân vĩnh viễn — mà `platformsInUse()`
      // lại định nghĩa "nền đang dùng" = CÓ THƯ MỤC. Tức một lượt dò tự phong cho nền đó tư
      // cách đang-dùng, rồi các lượt quét gộp sau nhận nó vào.
      // Đo 2026-09-11: thêm hai nền Microsoft Copilot xong, mở app một lần là `/connections`
      // đẻ ngay `browser/mscopilot` + `browser/m365copilot` + hai thư mục imports — 24 giây sau
      // khi daemon khởi động, không một dòng log, không ai bấm gì. Đúng thứ chú thích
      // `scanWebPlatforms` đã cảnh báo: *"một profile trống do lượt dò để lại KHÔNG được biến
      // thành lời mời đăng nhập"* — cảnh báo đó đúng, chỉ là chưa ai chặn ở ĐÂY.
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
        /* fail-open: giữ trạng thái đã lưu */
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

// "Last Sync" đọc đúng MỘT nguồn: hàng `drive:<host>` mà worker đếm tiến độ Drive (`jobs/driveprogress.ts`) vốn đã dùng —
// tức lượt đồng bộ THẬT của máy này. Xem chỗ gọi trong `dashboardMemory()`.
//
// Bản cũ tự đẻ một truy vấn riêng `SELECT MAX(updated_at) FROM sync_state` — MAX trên TOÀN bảng,
// nên nó nhặt cả những hàng KHÔNG phải đồng bộ thật. Đo 2026-08-13: trong 11 hàng có 6 hàng
// `.tmp` do phép thử để lại (`timed.tmp` · `probe5.tmp` · `probe4.tmp` …) cộng `keytest.enc`,
// `test.zemory.enc`, `cli-lean.enc`. Hôm nay hàng `drive:` tình cờ mới nhất nên số nhìn có vẻ
// đúng — chỉ cần một phép thử chạy sau lượt sync là ô này hiện giờ của MỘT LƯỢT TEST.
//
// Đây là cùng một bệnh với ô "đã đủ" hồi trước: HAI truy vấn trả lời HAI câu khác nhau rồi cùng
// đổ vào một ô. Cách chữa không phải sửa truy vấn thứ hai cho khéo hơn, mà là BỎ nó đi.

/**
 * Gắn metadata đính kèm vào từng hàng có `id` — MỘT lượt truy vấn cho cả lô, không
 * phải mỗi hàng một lần. Chỉ metadata (sha/mime/bytes), KHÔNG kèm bytes: bytes đi
 * riêng qua `/attachment?sha=` để payload JSON không phình theo kích thước ảnh.
 * Hàng không có đính kèm thì KHÔNG mọc thêm khoá `atts` (giữ payload cũ y nguyên).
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
    // Project nào đang chiếm bộ nhớ nhiều nhất — COUNT/SUM thẳng, 0 suy diễn (điều 12).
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
 * Danh sách phiên cho tab Recall › Phiên, LỌC Ở SERVER.
 *
 * Vì sao không lọc ở client: danh sách chỉ tải 120 phiên đầu trong khi DB có 1.206 —
 * lọc phía client là tìm trong 120/1.206 mà giao diện vẫn nói như thể đã tìm hết. Cùng
 * họ "bề mặt chỉ-đọc nói sai" đã trị ở F1. Nên trả kèm `total` = số phiên KHỚP THẬT,
 * không phải số hàng vừa trả về.
 */
function querySessions(
  limit: number,
  offset = 0,
  o: { q?: string; days?: number; origin?: string; agent?: string; host?: string; withAtt?: boolean } = {},
): { items: unknown[]; total: number } {
  const db = openMemory();
  try {
    // Số ảnh THEO PHIÊN, tính một lần: đi qua `attachment_link` (ánh xạ đầy đủ) rồi quy về
    // session của message, KHÔNG dùng `attachment.session_id` — cột đó chỉ ghi phiên của tin
    // ĐẦU TIÊN mang nội dung ấy, nên một ảnh dùng lại ở phiên khác sẽ đếm thiếu.
    const attRows = db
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
      // Danh sách phiên-có-ảnh nhỏ (đo thật: 73/1.206) ⇒ đưa thẳng vào IN rẻ hơn nhiều so
      // với EXISTS chạy lại cho từng phiên.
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
/** Export để test soi ĐÚNG hàm đang chạy — hai bề mặt này hỏng ở tầng TRÌNH BÀY (cây file
 *  rỗng, mọi file "not found") nên không cổng nào bắt được, mà test chép lại logic thì canh
 *  bản sao chứ không canh bản thật (bài học audit: bộ test từng neo vào bản đã bị thay). */
// `probeDriveForTest` trỏ vào BẢN ĐO THẬT (`probeDriveFs` — logic đếm/stat sống ở driveprobe.ts từ
// 2026-08-30); `probeDrive` trong file này nay là lớp CACHE + tiến trình con, lượt đầu cố ý trả
// "probing…" nên test đếm bundle mà gọi nó là đo nhầm lớp.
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
  // ADAPT v2 · N2 — nhà harness lấy từ MARKER, không phải hằng `docs/`. Trước đó bề mặt này
  // đọc cứng `docs/agent`, nên với project đặt harness ở `harness/` thì tab Harness của UI
  // trả "(file not found — run zemory init/sync)" cho MỌI file, tức mời người ta chạy đúng
  // lệnh sẽ scaffold vào `docs/` của team.
  const hp = harnessPathsAt(root);
  // `base` = cha của agent-dir: nhánh `plan/` tính từ đó (nếp `docs/agent` ↔ `docs/plan`,
  // `harness/agent` ↔ `harness/plan`). Phép kiểm thoát-thư-mục vẫn dùng CHUNG với
  // `resolveDocPath` — xem `util/safe-path.ts` để biết vì sao không gộp thẳng hai hàm.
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
// normalization — the stored session rows keep their captured cwd (HP điều 3).
const CANON_ROOT =
  "CASE WHEN substr(project_root,2,1)=':' THEN upper(substr(project_root,1,1))||substr(project_root,2) ELSE project_root END";

function captureCoverage(limit = 10): {
  stores: { source: string; root: string; foundAt: string | null }[];
  /** `sources` = các nguồn góp phiên (vd `claude-code` · `chatgpt-web`) — để danh sách "chưa liên kết" phân biệt REPO
   *  thật (agent local) với TÊN PROJECT trên web (ChatGPT/Claude project), thứ không có folder để Add (user 2026-08-29). */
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
      // Trục THỨ HAI, không gộp vào `profile`: repo hệ ADAPT vẫn có profile app/non-app riêng.
      adapt: p.host === localHost && isConnected(p.path) ? projectIsAdapt(p.path) : false,
      // `gone` = folder không còn trên MÁY NÀY (chỉ đo được cho host local). UI gom các root này vào
      // nhóm "folder đã mất" thay vì bày lẫn với repo đang sống (user 2026-08-29: nút Dọn "không làm gì").
      ...(p.host === localHost && /^[A-Za-z]:[\\/]/.test(String(p.path)) ? { gone: !existsSync(String(p.path)) } : {}),
      // `ignored` = người dùng bảo bỏ qua (danh sách chọn ẩn nó, nhóm "Đã bỏ qua" giữ đường khôi phục).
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
// "app rất lag" report, 2026-07-20). Two TTLs, because the numbers move at very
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

/** Nơi ướp `heavyCache` qua các lần khởi động. Lớp DẪN XUẤT thuần (điều 3) — xoá lúc nào cũng được. */
function heavyCacheFile(): string {
  return join(currentMemoryDir(), "dash-stats.json");
}

/**
 * ƯỚP BẢNG SỐ QUA CÁC LẦN KHỞI ĐỘNG — vì `heavyCache` chỉ sống trong RAM daemon.
 *
 * 🔴 Vì sao (đo 2026-09-10): restart là mất sạch cache, nên lượt `/memory-status` ĐẦU TIÊN sau mỗi
 * lần bật lại trả nguyên hoá đơn quét toàn bảng — **66,8 s** ngay cả sau khi đã gộp một-lượt-quét
 * (trước khi gộp là 152–181 s). Mà "vừa mở app" đúng là lúc người dùng nhìn vào bảng số. Lượt thứ
 * hai chỉ 203 ms, tức cái giá này rơi trọn vào ấn tượng đầu tiên.
 *
 * Cơ chế "có số cũ thì trả ngay, tính lại ở con phía sau" ĐÃ CÓ trong `heavyStatsAsync` — chỗ này
 * chỉ cho nó một điểm khởi đầu thay vì bắt đầu từ trống. Không đổi hành vi nào khác: số nạp từ đĩa
 * đi đúng nhánh "cache quá hạn" sẵn có, nên nó luôn được làm tươi ở nền ngay lượt đầu.
 *
 * KHÔNG phải nguồn sự thật (điều 3): file hỏng/thiếu/cũ ⇒ bỏ qua im lặng, tính lại như trước
 * (điều 9). Và `at` được ướp theo để `statsAt` trên payload nói ĐÚNG số này đo lúc nào — trưng số
 * cũ mà giấu tuổi của nó là đúng thứ điều 12 cấm.
 */
/**
 * CHỈ đọc đĩa MỘT LẦN mỗi tiến trình — và đây là phần cốt lõi của thiết kế, không phải tối ưu vặt.
 *
 * 🔴 Bản đầu để `invalidateDashboard()` XOÁ file, và nó tự vô hiệu hoá lớp ướp: hàm đó chạy sau mỗi
 * lượt scan/sync, nên bản ướp vừa ghi xong là bị xoá ngay — đo được, lượt-đầu-sau-khởi-động-lại vẫn
 * **54,6 s** y như chưa vá. (Cổng tôi viết lúc đó còn bắt buộc PHẢI có `rmSync` — tức nó khẳng định
 * đúng cái sai; đã sửa.)
 *
 * Nay: đĩa chỉ được đọc ở lượt heavy ĐẦU TIÊN của tiến trình, đúng chỗ nó có giá. Từ đó về sau RAM
 * là sự thật, nên `invalidateDashboard()` và `?fresh=1` giữ NGUYÊN hành vi cũ (null ⇒ tính lại), và
 * không có đường nào để một con số đã bị tuyên bố hết hiệu lực quay lại trong cùng phiên.
 * Bản trên đĩa vẫn được ghi đè mỗi lần tính xong, nên nó luôn là số đo GẦN NHẤT của máy này.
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
    /* chưa có / hỏng ⇒ tính lại như trước (điều 9) */
  }
}

/** Ghi kèm mỗi lần `heavyCache` đổi. Best-effort: hỏng thì phiên này vẫn chạy, chỉ mất lớp ướp. */
function saveHeavyCache(): void {
  if (!heavyCache) return;
  try {
    writeJsonAtomic(heavyCacheFile(), heavyCache);
  } catch {
    /* ướp là tiện nghi, không phải nghĩa vụ */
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
  // MỘT LƯỢT QUÉT cho cả năm con số (`memoryStats`, 2026-09-10) — trước đây là BỐN lượt đi bộ
  // riêng qua cùng bảng `messages` 3 GB: `SUM(LENGTH(content))` 22,8 s · `vectorCoverage` 48,7 s
  // · `vectorRemaining` 38,2 s · `vectorOutOfScope` 18,8 s = **129 s trên tổng 137 s** của
  // `/memory-status`. Ngữ nghĩa từng số giữ nguyên vẹn và đã đối chứng khớp — xem `memoryStats()`.
  //
  // `tokensEst` vẫn là con số THẬT (kho đang chứa bao nhiêu chữ ≈ chars/4), KHÔNG phải lời khoe
  // "đã tiết kiệm N" mà điều 12 cấm — capture không tốn token nào (hook đọc file transcript).
  let tokensEst = 0;
  let count = 0;
  let remaining = 0;
  let covered = 0;
  let embeddable = 0;
  // TIN CỐ Ý BỎ NGOÀI PHẠM VI NHÚNG — phải đo CÙNG CHỖ với coverage (cùng một lượt quét, nên
  // hai con số không bao giờ lệch nhịp nhau nữa; trước chỉ chia chung TTL).
  let outOfScope = 0;
  try {
    const s = memoryStats();
    tokensEst = Math.round(s.chars / 4);
    embeddable = s.embeddable;
    covered = s.covered;
    remaining = s.remaining;
    outOfScope = s.outOfScope;
  } catch {
    /* vector lane is optional — fail open (HP điều 9) */
  }
  try {
    count = vectorCount();
  } catch {
    /* đếm hàng trong vec_chunks là bảng KHÁC, hỏng riêng — không kéo bốn số trên chết theo */
  }
  const value = { tokensEst, count, remaining, covered, embeddable, outOfScope };
  // ĐÓNG DẤU LÚC XONG, không phải lúc BẮT ĐẦU (vá 2026-09-02) — xem khối chú thích ở `dashCache`.
  heavyCache = { at: Date.now(), value };
  saveHeavyCache();
  return value;
}

/**
 * Lấy bốn số nặng mà KHÔNG khoá event loop của daemon.
 *
 * Bản đồng bộ ở trên mất **16,7 giây** lượt lạnh (đo 2026-08-23, kho 284k tin) — và trong 16,7
 * giây đó mọi endpoint khác đứng hình, nên chip ở rail treo "…" nhìn như đã tắt. Nay:
 *   · còn hạn TTL ⇒ trả cache, y như cũ;
 *   · hết hạn mà ĐÃ có số cũ ⇒ **trả số cũ NGAY**, tính lại ở tiến trình con phía sau;
 *   · chưa có số nào (lượt lạnh đầu tiên) ⇒ chờ con, nhưng event loop vẫn rảnh cho request khác.
 * Đúng một lượt tính chạy tại một thời điểm (`heavyInFlight`) — hai request cùng lúc không được
 * đẻ hai lượt quét toàn bảng.
 *
 * `dashCache` (60 s) vẫn nằm trên, nên đường thường ngày không đụng tới đây.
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
  // Có số cũ thì KHÔNG chờ: số nặng đổi rất chậm, và một bảng hơi cũ tốt hơn một giao diện đứng.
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
  // Con hỏng ⇒ rơi về đường đồng bộ (fail-open, HP điều 9): thà chậm một lượt còn hơn trả rỗng.
  return heavyStatsSync();
}

/**
 * CÔNG TẮC người dùng gạt — đọc TƯƠI, không bao giờ đi qua cache.
 *
 * 🔴 Vì sao tách khỏi payload (đo 2026-09-10): bốn cờ này là `config.json`, đọc mất ~0 ms, nhưng
 * chúng đang đi ké gói NẶNG NHẤT của app. Hai hậu quả đo được, cả hai đều hiện ra thành *"gạt
 * xong không lưu"*:
 * · **Lượt lạnh 152.253 ms** trên kho này ⇒ suốt 2,5 phút sau khi mở app, `Z.mem` còn rỗng nên
 *   màn Tính năng vẽ Hybrid = Off dù `config.json` ghi `true`. Cùng bệnh với nút VI/EN đã vá ở
 *   `[2026-09-10e]` — lần đó chỉ chuyển `lang` sang `/ping`, ba cờ còn lại bị bỏ quên.
 * · **`dashCache` (TTL 60 s) đóng băng luôn cả cờ**, mà `/set-hybrid` không xoá cache ⇒ một
 *   payload đúc trước cú bấm vẫn mang trạng thái CŨ và vẽ đè lên nút vừa gạt.
 *
 * Trải lên hàng cache ở MỌI đường trả về, nên gói có cũ tới đâu thì cờ vẫn là sự thật hiện tại.
 * Cùng bộ này đi kèm `/ping` để bề mặt sáng đúng ngay lượt vẽ đầu.
 */
function liveFlags(): Record<string, unknown> {
  return {
    hybrid: getHybridSetting(),
    rerank: getRerankSetting(),
    pathsWatch: getPathsWatch(),
    scope: getScopeSetting(),
    lang: getLang(),
  };
}

let dashRevalidating = false;
async function dashboardMemory(opts: { fresh?: boolean; revalidate?: boolean } = {}): Promise<unknown> {
  const now = Date.now();
  // Stale-while-revalidate (user 26/11: a window opened again "cứ chạy lại"): any cached payload is answered at once; a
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
  // Đo TỪNG phần: SQLite ở đây chạy ĐỒNG BỘ, nên mỗi mili-giây ở phần đồng bộ là cả daemon đứng
  // (đo 25/09: một lượt tính lại chặn /ping 6,3 s; một lần daemon im 213 s chưa rõ gốc).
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
    // COVERAGE lấy từ `vectorCoverage()` — message-CÓ-vector / message-embed-được.
    // Công thức cũ `vectorCount / messages` cho ra **114,6%** trên DB thật (trái điều 12):
    // tử số đếm cả CHUNK của message dài, mẫu số lại gồm cả tool-message vốn không nằm
    // trong diện embed. Xem ghi chú đầy đủ ở `vectors.ts vectorCoverage()`.
    // Con số y hệt như trước, chỉ đổi chỗ TÍNH: nay nằm trong `heavyStats()` (TTL 300s).
    vectors = {
      count: heavy.count,
      remaining: heavy.remaining,
      coverage: heavy.embeddable ? Number(((heavy.covered / heavy.embeddable) * 100).toFixed(1)) : null,
      dims: dimsLabel,
      // 🔴 `coverage 100% · remaining 0` MỘT MÌNH LÀ CON SỐ NÓI DỐI (audit 2026-09-03).
      // `vectorRemaining()` đếm bằng CHÍNH bộ lọc dùng để chọn tin, nên thứ nằm ngoài phạm vi
      // không xuất hiện trong bất kỳ con số nào — đo trên kho thật: **23.221 tin** không có
      // vector (7,0% kho) mà bề mặt vẫn trưng `remaining 0 · coverage 100%`. `vectorOutOfScope()`
      // được viết ĐÚNG để chữa việc đó từ 12/08 và test của nó assert *"phải NHÌN THẤY được"* —
      // nhưng nó chưa từng có người gọi ngoài test, nên số đó chưa bao giờ lên bề mặt nào.
      // Hai con số cạnh nhau thì "cố ý bỏ" mới phân biệt được với "chưa kịp làm".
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
  // MỘT lời gọi, dùng cho CẢ hai ô: panel Drive và ô "Last Sync". Trước đây `lastSync` đi qua
  // một truy vấn riêng (MAX toàn bảng `sync_state`) nên hai ô có thể nói hai mốc khác nhau về
  // cùng một sự việc — xem chú thích ở `parseSyncTimestamp()`.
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
    // which HP điều 12 forbids): a default recall injects at most
    // DEFAULT_SEARCH_LIMIT hits × SNIPPET_MAX_CHARS chars of snippet ≈ tokens/4.
    // Full message text is opened on demand (progressive disclosure, HP điều 8).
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
    // Thời điểm ĐỒNG BỘ THẬT của máy này (hàng `drive:<host>`), chuẩn hoá về ISO.
    lastSync: parseSyncTimestamp(drive.lastPushAt),
    storage: safeStorage(),
    // `lang` KHÔNG lặp ở đây — nó nằm trong `liveFlags()` phía trên (một chỗ khai, một chỗ đọc).
    // TUỔI THẬT của khối số nặng (tokens · vector · coverage). Tách khỏi `generatedAt` vì hai
    // mốc khác nhau: gói được đúc BÂY GIỜ, nhưng bốn số nặng có thể là bản ướp từ lần chạy trước
    // (xem `loadHeavyCache`). Gộp một mốc là để người đọc tưởng số nặng cũng vừa đo (điều 12).
    statsAt: heavyCache ? new Date(heavyCache.at).toISOString() : null,
    generatedAt: new Date().toISOString(),
  };
  // 🔴 ĐÓNG DẤU LÚC XONG, KHÔNG PHẢI LÚC BẮT ĐẦU (vá 2026-09-02, đo được).
  //
  // `now` ở đầu hàm là mốc REQUEST VÀO. Đóng dấu bằng nó thì một lượt tính lâu hơn TTL sinh ra
  // một hàng cache **đã quá hạn ngay khi vừa ghi** ⇒ lượt kế lại tính lại ⇒ cache CHẾT đúng trên
  // những kho mà nó tồn tại để bảo vệ. Đo trên kho thật 2.732 MB: `/memory-status` lượt lạnh
  // **74 s** (DASH_TTL_MS chỉ 60 s), và lượt NGAY SAU vẫn **9,5 s** thay vì ~40 ms như chú thích
  // phía trên hứa — tức chuỗi tối ưu công phu ở đây bị vô hiệu bởi đúng một chữ.
  // Hệ quả thật, đã cắn trong phiên 2026-09-02: 74 s đó chặn event loop nên `/connections` gọi
  // ngay sau khi khởi động daemon **timeout hai lần** (45 s rồi 240 s).
  // Bằng chứng nội tại rằng đây là SÓT, không phải chủ ý: nhánh async ở `heavyStatsAsync` đã dùng
  // `Date.now()` lúc hoàn tất từ trước (hai chỗ), chỉ hai đường đồng bộ này còn dùng mốc vào.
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
 * instead of piling up (user: "mở mới phải tắt cũ, đừng đẻ một đống icon ma").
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

/** Cờ khung cửa sổ cho lần mở này — đúng chỗ cũ, đúng cỡ cũ, và phóng to thì vẫn phóng to. */
function windowArgs(): string[] {
  const b = getWindowBox();
  if (!b) return ["--window-size=1320,920"];
  // Phóng to: KHÔNG kèm --window-size, vì cỡ lúc phóng to là việc của hệ điều hành; truyền cả hai
  // thì trình duyệt mở cỡ đó rồi mới phóng, thấy rõ một nhịp giật.
  if (b.max) return ["--start-maximized"];
  return [`--window-position=${b.x},${b.y}`, `--window-size=${b.w},${b.h}`];
}

/** Ổ đĩa của máy — bản đệm. Dò trong TIẾN TRÌNH CON vì `statfs` trên ổ mây treo thì nằm im
 *  (xem `jobs/diskprobe.ts`). Đổi rất chậm nên 10 phút mới dò lại một lần. */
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
    if (err) return;   // ổ treo ⇒ con bị giết ⇒ GIỮ bản cũ, đừng thay bằng danh sách rỗng
    try {
      diskCache = { at: Date.now(), v: JSON.parse(String(stdout)) as DiskInfo[] };
    } catch {
      /* stdout hỏng — giữ bản cũ */
    }
  });
}

function disksNow(fresh = false): DiskInfo[] {
  // `fresh` = cú bấm "Quét lại". Phải dò NGAY và CHỜ, đúng như cú bấm Link của Drive: vứt đệm rồi
  // trả về trong lúc con còn đang chạy thì bề mặt nhận danh sách RỖNG — nút "quét lại" hoá ra xoá
  // sạch bảng (đo 2026-09-17: 3 ổ → 0 ổ ngay sau cú bấm). Chặn CÓ TRẦN, không vô hạn.
  if (fresh) {
    try {
      const out = execFileSync(runtimeOutsideDist("probe"), [diskprobeEntry()], { timeout: PROBE_TIMEOUT_MS, windowsHide: true, encoding: "utf8" });
      diskCache = { at: Date.now(), v: JSON.parse(String(out)) as DiskInfo[] };
    } catch {
      /* ổ treo / con chết ⇒ GIỮ bản đệm cũ, thà số cũ còn hơn bảng trống */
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
      // Khung cửa sổ lần trước. Chưa có thì dùng mặc định như cũ.
      //
      // Vì sao truyền cờ chứ không phó mặc trình duyệt tự nhớ: bản cũ truyền CỨNG
      // `--window-size=1320,920` mỗi lần mở, tức là có nhớ cũng bị đè. Và trạng thái PHÓNG TO
      // không diễn tả được bằng kích thước — phóng to là một trạng thái riêng, nên nó có cờ riêng.
      ...windowArgs(),
    ],
    // windowsHide: trình duyệt tự mở cửa sổ GUI của nó; cờ này chỉ chặn Node kèm thêm một
    // console — thứ mà đóng nhầm là giết tiến trình (`plan/24 §10.1`).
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
 * native helper can't start — no prebuilt binary / no WebView2 (HP điều 9).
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
  // Đường SỔ đi kèm: cửa sổ tự ghi tên nó vào đó và tự đóng cửa sổ cũ còn ghi trong sổ (xem
  // `platform/window.ts` §MỘT APP = MỘT CỬA SỔ). Trước đây chỉ CHỖ NÀY ghi sổ, nên cửa sổ mở bằng
  // đường khác không được ghi ⇒ lượt mở sau không biết mà đóng, và người dùng thấy hai cửa sổ.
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
// `DEFAULT_UI_PORT` + `uiPort()` đã DỜI sang `core/config.ts` (2026-08-28) — cấu hình mọi
// bề mặt cần, không phải nghiệp vụ của máy chủ. Re-export để nơi gọi cũ không phải đổi.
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
// ── VÒNG TỰ NỐI ────────────────────────────────────────────────────────────────────────────────
/**
 * Trần cho MỖI máy trong một lượt tự nối — ngắn hơn hẳn 25 giây của cú bấm.
 *
 * Không ai đang ngồi chờ, nên thà bỏ lượt này và thử lại sau 5 phút còn hơn giữ event loop của
 * daemon bận lâu. Với nhiều máy trong sổ thì `trần × số máy` mới là con số thật — 12 giây giữ nó
 * ở mức đọc được ngay cả khi sổ dài.
 */
const AUTO_CONNECT_BUDGET_MS = 12_000;
/** Lượt trước sổ có rỗng không — chỉ nói ra khi trạng thái ĐỔI, đừng kêu mỗi nhịp. */
let autoLastEmpty: boolean | null = null;

/**
 * Chờ bao lâu trước lần nối lại thứ `fails` — 2s, 4s, 8s… trần 60s.
 *
 * 🔴 Khác hẳn thụt lùi cũ (5 → 30 PHÚT), và khác vì câu hỏi đã đổi. Vòng cũ hỏi *"bao lâu thì thử
 * đồng bộ một lần"* — thưa là đúng, vì mỗi lượt là một lần bắt tay đắt. Vòng này hỏi *"máy kia vừa
 * rụng, bao lâu thì nối lại"*, mà user chốt 2026-09-24: *"phải luôn kết nối và tự động kết nối dù
 * đổi mạng"*. Đổi Wi-Fi rồi ngồi chờ 30 phút thì không gọi là *"luôn kết nối"* được.
 *
 * Vẫn PHẢI có thụt lùi: máy kia tắt cả tuần mà cứ 2 giây gọi một lần là đốt pin và đốt relay công
 * khai cho việc chắc chắn hỏng. Trần 60 giây là chỗ dừng — đủ thưa để không phiền ai, đủ dày để
 * người dùng mở máy kia lên thì trong vòng một phút là thấy nối.
 */
export function reconnectDelayMs(fails: number, baseMs = 2_000, capMs = 60_000): number {
  if (fails <= 0) return 0; // vừa rụng lần đầu ⇒ thử lại NGAY, đừng bắt chờ
  return Math.min(capMs, baseMs * 2 ** (fails - 1));
}


/**
 * Một nhịp tự nối: thử lại với MỌI máy đã từng nối được.
 *
 * 🔴 Vì sao vòng này tồn tại (user chốt 2026-09-22: *"kết nối 1 lần, để nó ghi nhớ trong list tự
 * nối luôn"*): nối một lần là máy kia đã vào sổ (`setP2pPeers` ở cả hai cửa nhận), nhưng trước
 * bản này **không có gì tự chạy lại** — máy kia bật lên hay đổi IP thì máy này mù cho tới lúc có
 * người bấm. Mà cả hai chuyện đó xảy ra liên tục: địa chỉ ngoài của máy này đổi BỐN lần trong
 * chưa tới hai ngày.
 *
 * **Thụt lùi nhân đôi khi trượt, về đáy khi nối được.** Máy kia tắt cả tuần mà cứ 5 phút gọi một
 * lần là đốt ngân sách cho việc chắc chắn hỏng; nhưng vừa nối được thì phải nhạy trở lại ngay.
 *
 * **Log CHỈ khi đổi trạng thái.** Ghi mỗi nhịp là mỗi ngày mấy trăm dòng "không nối được" — một
 * cổng kêu suốt là cổng sắp bị bỏ qua (`02_RULES §Guardrail`), và nó chôn mất dòng đáng đọc.
 */
/**
 * Trạng thái LIÊN KẾT với một máy — thứ thẻ máy vẽ, và thứ thay cho "lượt thử gần nhất".
 *
 * 🔴 Ba trạng thái này KHÁC câu hỏi cũ. Bản trước ghi *"lượt nối gần nhất hỏng lúc X"*, nên một
 * máy đang đồng bộ tốt vẫn hiện *"không nối được"* chỉ vì lượt trước đó rụng — user đọc đúng chỗ
 * sai: *"card nối vào cứ hiện ko rõ dù đã nối"*. Liên kết thường trực thì câu đúng là *"ĐANG nối
 * hay không"*, một câu trả lời được tức thời chứ không phải đọc trong lịch sử.
 */
export type LinkState = "up" | "connecting" | "off";

/** Đường mà liên kết đang đi. Thẻ máy in ra, và `linkTick` dùng để biết khi nào đáng đổi đường. */
export type LinkVia = "direct" | "relay";

/** Phần tuỳ chọn của phiên mà lớp liên kết cần luồn xuống — MỘT chỗ khai, ba cửa dùng lại. */
type LinkOptions = Pick<
  import("./memory/channel/peer.js").SessionOptions,
  "persistent" | "stop" | "onSyncRound" | "onKick" | "roundGapMs" | "pingIdleMs" | "linkDeadMs"
> & {
  /** Bắt tay xong — kèm ĐƯỜNG đã đi, vì phiên không tự biết nó đang chạy trên relay hay gọi thẳng. */
  onOpen?: (via: LinkVia) => void;
};

/**
 * Nắn `LinkOptions` thành tuỳ chọn phiên cho MỘT đường cụ thể — chỗ duy nhất gắn `via` vào `onOpen`.
 *
 * Phiên (`runSession`) không biết nó đi qua đâu: ống relay và ống gọi thẳng trông y hệt nhau ở tầng
 * đó. Chỉ nơi GỌI mới biết, nên nơi gọi gắn nhãn — và gắn ở một hàm để hai đường không mỗi bên tự
 * gắn một kiểu.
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
  /** Mốc của trạng thái hiện tại — bề mặt in "đã nối N phút". */
  since: number;
  lastError?: string;
  /** Đường đang đi — có từ lúc bắt tay xong. `relay` mà máy kia hiện trên LAN thì `linkTick` đổi đường. */
  via?: LinkVia;
  /** Tay đá của phiên đang sống — mở lượt kế NGAY. Xem `SessionOptions.onKick`. */
  kick?: () => boolean;
  /** Cắt giấc ngủ thụt lùi — nối lại NGAY thay vì chờ tới 60 s. */
  wake?: () => void;
  /** Lượt đồng bộ gần nhất đã đóng sổ — mặt trước so mốc này với lúc bấm để biết "đã xong chưa". */
  lastRound?: { at: number; receivedBlocks: number; sentBlocks: number; receivedFiles: number; sentFiles: number; queuedFiles: number };
}

/** Liên kết đang giữ, theo vân tay máy. Một máy MỘT liên kết — hai là hai bên cùng chở một thứ. */
const links = new Map<string, LinkEntry>();

/** p2p fast lane (plan/24 §12): offer new messages and land received blocks in seconds. Created when the daemon starts. */
let fastLane: FastLane | null = null;

/** A round with another machine closed after receiving blocks - each one is already merged into the db (it was acked). */
function onBlocksReceived(blocks: number, via: string): void {
  daemonLog(`[channel] ${via}: ${blocks} block(s) from the other machine are in the store`);
  invalidateDashboard();
}

/**
 * Máy kia vừa hoàn tất một lượt trên liên kết ĐẾN ⇒ liên kết với nó đang SỐNG.
 *
 * 🔴 Vì sao thẻ không được chỉ đọc liên kết ĐI: NAT có thể một chiều. Máy kia gọi được ta trong
 * khi ta gọi không được nó là chuyện thường — lúc đó liên kết **có thật**, dữ liệu đang chảy, mà
 * lớp giữ-liên-kết bên này không biết gì và thẻ vẫn hiện *"đang nối lại"*. Đúng con bug đang vá,
 * chỉ đổi nguyên nhân.
 *
 * Không đụng `ctrl`: liên kết đến do lớp NGHE sở hữu, cắt nó là việc của `stopChannelServer`.
 */
/**
 * Số phiên ĐẾN đang sống, theo máy. 🔴 Có phiên đến sống thì KHÔNG gọi đi (`keepLink`).
 *
 * Đo 2026-09-25, hai máy cùng ≥3.5.21 khác mạng: máy kia gọi sang và giữ được liên kết, vậy mà vòng
 * giữ-liên-kết bên này vẫn gọi đi qua relay mỗi ~20 s; phiên thừa bị huỷ sau <0,5 s (`ECONNABORTED`)
 * và vòng đó hạ cả liên kết xuống *"rụng — đang nối lại"* — 393 lần trong 5 giờ, thẻ nhấp nháy.
 * Một máy MỘT liên kết: đường đến đang chở thì đường đi là thừa.
 */
const inboundOpen = new Map<string, number>();
export function inboundAlive(peerId: string): boolean {
  return (inboundOpen.get(peerId) ?? 0) > 0;
}
/** Phiên đến bắt tay xong. */
export function noteInboundOpen(peerId: string, via?: LinkVia): void {
  inboundOpen.set(peerId, (inboundOpen.get(peerId) ?? 0) + 1);
  noteInboundLink(peerId, via);
}
/** Phiên đến đã đóng. Hết phiên đến thì đánh thức vòng giữ-liên-kết để nó gọi đi NGAY. */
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
    // Mục này chỉ "up" nhờ đường đến (đường đi không có tay đá) ⇒ nay thật sự đang nối lại.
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
  // Chưa có mục nào (vòng giữ-liên-kết chưa kịp tạo) ⇒ dựng một mục CHỈ để bề mặt nói đúng.
  // `ctrl` đã huỷ sẵn: mục này không sở hữu ống nào, nên nó không được giả vờ cắt được gì.
  const ctrl = new AbortController();
  ctrl.abort();
  links.set(peerId, { ctrl, fails: 0, state: "up", since: Date.now(), ...(via ? { via } : {}) });
}

/** Ảnh chụp cho bề mặt. Trả bản sao: bề mặt không được cầm tham chiếu vào trạng thái sống. */
export function linkStates(): Record<string, { state: LinkState; since: number; fails: number; error?: string; via?: LinkVia; lastRound?: LinkEntry["lastRound"] }> {
  const out: Record<string, { state: LinkState; since: number; fails: number; error?: string; via?: LinkVia; lastRound?: LinkEntry["lastRound"] }> = {};
  for (const [id, e] of links) {
    out[id] = { state: e.state, since: e.since, fails: e.fails, ...(e.lastError ? { error: e.lastError } : {}), ...(e.via ? { via: e.via } : {}), ...(e.lastRound ? { lastRound: e.lastRound } : {}) };
  }
  return out;
}

/**
 * NGẮT liên kết với một máy — đường DUY NHẤT, và `unpair` phải đi qua đây.
 *
 * Xoá tên khỏi sổ mà không ngắt ống là gỡ cặp trên giấy: hai máy vẫn chở dữ liệu cho nhau, người
 * dùng thì tin là đã cắt. Trả về có thật sự có liên kết để cắt hay không.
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
 * *Đồng bộ ngay* / *Thử lại* cho MỘT máy đã ghép — một cửa, dùng lại liên kết đang có.
 *
 * · Liên kết đang sống ⇒ đá một lượt NGAY trên chính ống đó (`kicked`). Không dựng phiên thứ hai:
 *   bản trước dựng lại từ đầu và mất hơn 90 giây, trong khi ống đã mở sẵn.
 * · Chưa có liên kết ⇒ đánh thức vòng nối lại NGAY, xoá thụt lùi (`redial`).
 * · Không có vòng nào cho máy này (kênh vừa bật, sổ vừa đổi) ⇒ `none`, nơi gọi tự dựng.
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
 * GIỮ một liên kết sống với một máy, tới khi có người ngắt.
 *
 * 🔴 Vòng này là chỗ *"tự động kết nối dù đổi mạng"* thành thật. Mỗi lần vào vòng, `channelSyncOnce`
 * dò LẠI địa chỉ từ đầu — dò LAN, bảng chung, cụm dò toàn cầu, relay. Nên đổi Wi-Fi, đổi IP, máy
 * kia khởi động lại: không có gì phải nhớ, lượt sau tự tìm ra chỗ mới. Đó cũng là lý do KHÔNG cache
 * một địa chỉ "đang dùng" ở đây.
 */
function keepLink(peerId: string, projectRoot: string): void {
  if (links.has(peerId)) return;
  const ctrl = new AbortController();
  const entry: LinkEntry = { ctrl, fails: 0, state: "connecting", since: Date.now() };
  links.set(peerId, entry);

  // Ngủ mà ĐÁNH THỨC được — nối lại NGAY khi người bấm *Thử lại* hoặc khi phiên đến vừa đóng.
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
      // Đường ĐẾN đang chở ⇒ không gọi đi. Không tính là trượt, không đụng trạng thái (đã "up").
      if (inboundAlive(peerId)) {
        await nap(30_000);
        continue;
      }
      try {
        // Lời hứa này chỉ tan khi LIÊN KẾT chết — trong lúc nó còn sống, từng lượt đồng bộ báo về
        // qua `onSyncRound`. Đây là khác biệt với vòng cũ: ở đó mỗi lời gọi là một lượt rồi thôi.
        const r = await channelSyncOnce(peerId, {
          budgetMs: AUTO_CONNECT_BUDGET_MS,
          armWait: false,
          projectRoot,
          link: {
            persistent: true,
            stop: ctrl.signal,
            // Bắt tay xong = ĐANG NỐI. Không đợi lượt đầu đóng sổ: lượt đầu có thể chở 800 MB qua
            // relay, nhiều phút, và suốt lúc đó thẻ nói "đang nối lại" là thẻ nói dối (đo 25/09).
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
              // Nối được thì thụt lùi về đáy: lần rụng kế phải nhạy lại ngay.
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
      // Phiên ĐI hỏng trong lúc một phiên ĐẾN đang sống: liên kết vẫn sống — không hạ, không đếm trượt.
      if (inboundAlive(peerId)) {
        entry.kick = undefined;
        continue;
      }
      if (entry.state === "up") {
        entry.state = "connecting";
        entry.since = Date.now();
        daemonLog(`[channel] liên kết với ${peerId.slice(0, 11)}… rụng — đang nối lại`);
      }
      entry.kick = undefined; // ống cũ đã chết — tay đá của nó không còn nghĩa
      entry.fails++;
      // Ngủ thụt lùi mà ĐÁNH THỨC được: người bấm *Thử lại* thì nối lại NGAY, không chờ tới 60 s.
      await nap(reconnectDelayMs(entry.fails));
    }
    if (links.get(peerId) === entry) links.delete(peerId);
  })();
}

/**
 * Nhịp canh: MỌI máy trong sổ phải có một liên kết đang được giữ, và không máy nào ngoài sổ có.
 *
 * Chỉ làm việc canh sổ — việc nối nằm trong `keepLink`, việc nối lại nằm trong chính vòng đó. Nhịp
 * này rẻ (đọc sổ + so hai tập), nên chạy dày được mà không tốn gì.
 */
async function linkTick(projectRoot: string): Promise<void> {
  const { getP2pEnabled, getP2pPeers } = await import("./config/settings.js");
  const on = getP2pEnabled();
  const peers = on ? getP2pPeers() : [];

  // 🔴 KÊNH BẬT mà SỔ RỖNG là một trạng thái CHẾT và hoàn toàn im lặng: không có ai để nối, nên
  // không vòng nào chạy và máy trông như đang hoạt động bình thường. Gặp thật 23/09, phải đo bằng
  // tay mới thấy. Nói ra MỘT lần khi trạng thái đổi.
  if (on && peers.length === 0) {
    if (autoLastEmpty !== true) {
      autoLastEmpty = true;
      daemonLog("[channel] kênh đang bật nhưng SỔ MÁY RỖNG — sẽ không tự kết nối với ai; dán mã máy kia một lần");
    }
  } else if (peers.length > 0) {
    autoLastEmpty = false;
  }

  const want = new Set(peers.map((p) => p.trim()).filter(Boolean));
  // Ra khỏi sổ (gỡ cặp) hoặc tắt kênh ⇒ CẮT ống, không chỉ quên cái tên.
  for (const id of [...links.keys()]) if (!want.has(id)) dropLink(id);
  for (const id of want) keepLink(id, projectRoot);

  // 🔴 ĐỔI ĐƯỜNG: liên kết đang đi RELAY mà máy kia hiện trên LAN ⇒ cắt và nối lại để đi thẳng.
  //
  // Đo 2026-09-25: hai máy cùng Wi-Fi mà chở 800 MB qua relay công cộng. Lượt gọi đầu chạy 2 giây
  // sau khi daemon lên, dò LAN chưa thấy ai, nên ứng viên duy nhất là IP công cộng (hairpin, bị từ
  // chối) rồi rơi xuống relay — và liên kết thường trực **ở lì** trên relay vì không bao giờ dò lại.
  // Một liên kết sống không có lý do để tự hỏi "có đường tốt hơn không"; nhịp canh sổ này hỏi hộ.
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
    /* không đọc được tầng dò ⇒ giữ đường đang có (điều 9) */
  }
}

/**
 * MỘT lượt nối + đồng bộ với một máy — dùng chung cho **cú bấm** và **vòng TỰ NỐI**.
 *
 * 🔴 Vì sao là MỘT hàm chứ không phải hai bản: thứ tự thử địa chỉ ở đây là một LUẬT (xếp theo độ
 * tươi — dò LAN → bảng chung → cụm dò toàn cầu → địa chỉ trong mã → địa chỉ đã nhớ), và nó đã
 * sai hai lần rồi mới đúng. Chép ra bản thứ hai cho vòng tự chạy là dựng sẵn chỗ để hai bản lệch
 * nhau — đúng cách hai bề mặt của cùng một chức năng tách đôi (bài học `zemory sweep` 12/09).
 *
 * `rawInput` rỗng ⇒ tự đi theo sổ máy đã biết. `budgetMs` là trần cho CẢ lượt, không phải cho
 * từng ứng viên.
 *
 * ⛔ `armWait` chỉ bật cho CÚ BẤM. Vòng tự nối KHÔNG được mở chỗ chờ đục lỗ: `startChannelServer`
 * đã giữ sẵn một chỗ vĩnh viễn, nên mở thêm mỗi nhịp là giữ lỗ NAT cho một việc không ai bấm —
 * và mỗi chỗ chờ sống 10 phút, tức chúng chồng lên nhau.
 */
/**
 * Cú bấm *Đồng bộ ngay* nhắm vào ĐÂU — hàm THUẦN, tách riêng để cổng gọi thẳng được.
 *
 * 🔴 Đây là phép đã sai và đã tốn của user nhiều ngày. Gõ một địa chỉ ⇒ nhắm địa chỉ đó. KHÔNG
 * gõ gì ⇒ nhắm **từng máy đã ghép**, KHÔNG phải chuỗi rỗng: chuỗi rỗng nghĩa là *"không nhắm
 * ai"*, và nhánh đó chỉ gom địa chỉ từ dò LAN + bảng chung + địa chỉ đã nhớ rồi **bỏ qua cả cụm
 * dò toàn cầu lẫn relay** — hai tầng chỉ tra được khi biết ID, tức đúng hai tầng dựng riêng cho
 * ca KHÁC MẠNG. Lớp giữ-liên-kết (`keepLink`) vốn đã truyền ID nên nó chạy đúng; chỉ cú bấm tay
 * rơi xuống nhánh LAN. Triệu chứng: *"hôm qua nối được là do cùng mạng"*.
 *
 * Trả về MẢNG chứ không phải một đích: nhiều máy đã ghép thì phải thử hết, không im lặng bỏ sót.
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
     * Bật LIÊN KẾT THƯỜNG TRỰC. Có ⇒ lời hứa chỉ tan khi liên kết CHẾT, không phải khi đồng bộ
     * xong. Vắng ⇒ y hệt đời cũ: một lượt rồi trả về.
     *
     * Luồn qua ĐÂY chứ không dựng một hàm nối thứ hai: thứ tự thử địa chỉ (dò LAN → bảng chung →
     * cụm dò toàn cầu → mã → đã nhớ) là một LUẬT đã sai hai lần rồi mới đúng, và nó cũng chính là
     * thứ làm *"tự nối lại dù đổi mạng"* thành thật — mỗi lần vào vòng là dò lại từ đầu.
     */
    link?: LinkOptions;
  },
): Promise<Record<string, unknown>> {
  const ch = await import("./memory/channel/index.js");
  // Nhận đúng chuỗi bề mặt IN RA (`203.0.113.7:21038`) — không bắt người cắt đôi rồi gõ hai ô.
  // `port` rời vẫn nhận (đường cũ, và CLI/script đang gọi), nhưng cổng trong chuỗi thắng.
  // KHÔNG có `host` ⇒ tự đi: địa chỉ tầng dò LAN đang thấy (mới nhất) + địa chỉ đã nhớ từ mã máy.
  // Người dùng không phải gõ gì; họ chỉ dán mã một lần lúc ghép.
  const { getP2pPeerAddrs } = await import("./config/settings.js");
  const raw = rawInput.trim();
  // Dán MÃ MÁY (hoặc ID trần) ⇒ tra địa chỉ HIỆN TẠI qua tầng dò LAN. Mã cố ý KHÔNG mang địa chỉ:
  // địa chỉ DHCP đổi (đo 2026-09-21: `.90 → .81 → .6` trong một ngày), nhét vào mã là để người ta
  // dán lại sau rồi gọi vào chỗ không còn ai.
  const code = raw ? ch.parseMachineCode(raw) : null;
  const wantId = code ? code.fingerprint : raw && ch.deviceIdLooksTyped(raw) ? raw : "";
  const known = getP2pPeerAddrs();
  const seenAddrs = ch.seenPeers().map((s) => `${s.host}:${s.port}`);
  // Địa chỉ NGOÀI nằm trong chính mã vừa dán — đây là thứ mở được ca KHÁC MẠNG mà không ai gõ
  // một IP. Xếp SAU địa chỉ tầng dò LAN: cùng mạng thì đường LAN rẻ hơn và tươi hơn (`§1c`).
  const fromCode = code?.external ? [`${code.external.host}:${code.external.port}`] : [];
  // 🔴 BẢNG ĐỊA CHỈ đứng TRƯỚC địa chỉ trong mã (`plan/24 §11`). Mã là một ẢNH CHỤP — đo được:
  // địa chỉ ngoài của một máy đổi BA lần trong ~17 giờ, nên mã đã chép thường trỏ vào một địa
  // chỉ đã đổi chủ. Bảng chung thì mỗi máy tự làm tươi, và mục quá 10 phút bị bỏ.
  // Đây là thứ làm ca KHÁC MẠNG chạy được mà không ai phải canh giờ dán mã.
  const me = ch.channelStatus();
  // Bảng presence nằm trên ổ ĐỒNG BỘ (Drive) — đọc nó ĐỒNG BỘ từng chặn daemon 1,4 s (CPU profiler 25/09),
  // và ổ Drive treo thì còn lâu hơn. Đọc ở worker; hỏng thì coi như bảng rỗng (fail-open).
  const pres = await runInWorker<ReturnType<typeof ch.readPresence>>("memory/channel/presence.js", "readPresence", [
    getDriveDir(),
    { selfDeviceId: me.deviceId, allowedPeers: wantId ? [wantId] : me.peers },
  ], 15_000);
  const presence = pres.ok ? pres.value : [];
  // Mục CHỈ có relay (máy kia chưa đo được địa chỉ ngoài) không có gì để gọi thẳng — lọc ra, chứ
  // đừng dựng một ứng viên `:21038` cụt đầu rồi tốn một lượt bắt tay chắc chắn trượt.
  const fresh = presence.filter((e) => e.host).map((e) => `${e.host}:${e.port}`);
  // 🔴 DÒ TOÀN CẦU — cụm server công khai của Syncthing (`plan/24 §1c` tầng 3). Đây là đường
  // KHÁC MẠNG không cần gì của user: không tài khoản, không máy chủ phải nuôi, không thư mục
  // chung, và **không cần STUN** (ta khai `0.0.0.0`, server lấy IP nguồn của gói).
  // Chỉ tra được khi biết ID ⇒ bỏ qua ở nhánh người dùng gõ thẳng một địa chỉ.
  // Trần 5 giây, bắn song song — nó phải nằm gọn trong ngân sách 25 giây của cả lượt.
  const globalAddrs = wantId
    ? await ch
        .lookupGlobalAddresses(wantId, { identity: ch.channelIdentity(), timeoutMs: 5000 })
        .catch(() => ({ direct: [], relays: [] }))
    : { direct: [], relays: [] };
  const fromGlobal = globalAddrs.direct;
  // Thứ tự có Ý, xếp theo ĐỘ TƯƠI: LAN (rẻ + tươi nhất) → BẢNG CHUNG (≤10 phút, tự cập nhật)
  // → CỤM DÒ (máy kia đăng lại theo nhịp server nói, ~63 phút, nhưng đăng NGAY khi đổi địa
  // chỉ) → địa chỉ trong mã (ảnh chụp, hay hết hạn) → địa chỉ đã nhớ (cũ nhất).
  // Cụm dò xếp sau bảng chung vì nhịp dài hơn, nhưng TRƯỚC mã vì mã không tự tươi bao giờ.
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
  // 🔴 HAIRPIN: địa chỉ ngoài của máy kia TRÙNG địa chỉ ngoài của máy này ⇒ hai máy cùng một router,
  // và gọi ra IP công cộng của chính mạng mình thì router từ chối (đo 25/09: `ECONNREFUSED` đúng
  // ở địa chỉ đó, suốt cả ngày). Bỏ qua thay vì tốn một cú gọi chắc chắn trượt — và nói ra là đã
  // bỏ, để nhật ký không đọc thành "không thử".
  const myExt = ch.externalAddress()?.host ?? null;
  const hairpin = myExt ? candidates.filter((c) => ch.parsePeerAddress(c)?.host === myExt) : [];
  const dialable = candidates.filter((c) => !hairpin.includes(c));
  if (!candidates.length) {
    // 🔴 Câu ở đây đã SAI HAI LẦN, mỗi lần vì một vế của spec đi trước mà chữ ở lại.
    // ① *"đục lỗ NAT chưa dựng"* — sai từ 21/09 khi lớp đục lỗ ship (`§6f`).
    // ② *"mã máy chỉ mang vân tay"* — sai từ `[2026-09-21l]`, khi mã BẮT ĐẦU chở địa chỉ ngoài
    //    (`§6g`). Người dùng đọc câu đó rồi đi tìm một IP để gõ tay, trong khi thứ thật sự
    //    thiếu là **máy KIA chưa đo được địa chỉ ngoài của chính nó** nên mã nó xuất ra là bản
    //    TRẦN. Bảo người ta làm một việc không giải quyết gì là tệ hơn im lặng.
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
  // Người dùng tự gõ địa chỉ ⇒ đó LÀ lời xin nối tới một máy có thể chưa quen.
  // Xin ghép CHỈ khi máy đích chưa có trong sổ. Vân tay của một máy ĐÃ quen (lớp giữ-liên-kết, nút
  // Thử lại) không phải lời xin ghép — coi nó là lời xin thì phiên gửi `pair` thay cho `have` và lượt
  // không bao giờ đóng sổ (xem `peer.ts`, nhánh `proof`).
  const wantPair = Boolean(raw) && !st.peers.some((p) => ch.sameDeviceId(p, wantId || raw));
  // Thử LẦN LƯỢT tới khi có một đường đi được. Một máy có nhiều card mạng, và địa chỉ trong mã có
  // thể đã cũ — báo đường CUỐI cùng đã thử để người đọc biết nó vừa gọi tới đâu.
  let last: Record<string, unknown> = { error: "không còn địa chỉ nào để thử" };
  // 🔴 TRẦN CHO CẢ LƯỢT, không chỉ cho từng ứng viên. Một máy có nhiều card mạng nên danh
  // sách ứng viên dài ra được, và `trần mỗi ứng viên × số ứng viên` là một con số không ai
  // hứa với người bấm. Endpoint phải trả trong thời gian đọc được, kể cả khi mọi địa chỉ đều
  // chết — treo thì cửa sổ app đọc thành CHẾT (máy thứ hai báo đúng triệu chứng đó 22/09).
  const untilAll = Date.now() + o.budgetMs;
  // 🔴 Ghi lại TỪNG ứng viên đã trượt. Bản trước chỉ giữ `last` (ứng viên CUỐI), nên thẻ máy ghi
  // `ECONNREFUSED` của một địa chỉ cũ trong khi cú gọi LAN — ứng viên ĐẦU, và là đường duy nhất
  // đáng quan tâm khi hai máy cùng Wi-Fi — trượt vì lý do khác mà không ai thấy. Đo 2026-09-25:
  // mất hơn một giờ soi nhầm vì đúng chỗ mù này.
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
        // Lớp MIRROR THƯ MỤC (plan/24 §9) — CÙNG bộ hook với daemon và với CLI. Ba cửa, một
        // bản cài đặt: cửa nào thiếu nó là cửa đó âm thầm bỏ qua bốn thư mục.
        mirror: ch.mirrorHooks(),
        hostName: hostname(),
        onPeerName: (id: string, nm: string) => { void import("./config/settings.js").then((s) => s.setPeerName(id, nm)); },
        // Liên kết THƯỜNG TRỰC (nếu lớp giữ-liên-kết xin) — cùng một đường nối, chỉ khác lúc buông.
        ...linkOpts(o.link, "direct"),
        // Máy kia nhận ghép ⇒ ghi vân tay + ĐỊA CHỈ vừa dùng, để lần sau khỏi cần mã lẫn địa chỉ.
        onPaired: (peerId: string): void => {
          setP2pPeers([...getP2pPeers(), peerId]);
          setP2pPeerAddrs({ ...getP2pPeerAddrs(), [peerId]: [`${a.host}:${a.port}`] });
          daemonLog(`[channel] đã kết nối máy ${peerId.slice(0, 11)}… bằng mã máy`);
        },
      },
    );
    last = { ...r, addr: cand };
    if (r.error) tried.push(`${cand} → ${String(r.error).slice(0, 60)}`);
    // Ghi sổ MỌI kết cục, kể cả hỏng: thẻ máy cần phân biệt "chưa thử lần nào" với "thử rồi và
    // hỏng vì lý do X" — gộp hai cái đó thành một chữ "chưa rõ" là bắt người dùng đoán.
    ch.notePeerSync(r.peerDeviceId, "gọi thẳng", r);
    if (!r.error) return ({ ok: true, ...last });
  }
  // Nói ra MỘT dòng cho cả lượt gọi thẳng — không phải một dòng mỗi ứng viên (lớp giữ-liên-kết
  // gọi lại mỗi vài giây tới một phút; mỗi ứng viên một dòng là nhật ký ngập trong một giờ).
  if (tried.length) daemonLog(`[channel] gọi thẳng tới ${(wantId || raw).slice(0, 11)}…: ${tried.join(" · ")}`);

  // ── ĐƯỜNG CUỐI: QUA RELAY CÔNG KHAI ────────────────────────────────────────────────────
  //
  // 🔴 Chỉ tới đây khi MỌI đường gọi thẳng đã trượt — tức nhiều khả năng cả hai đầu kín NAT,
  // đúng ca `§6d` đo được và là ca duy nhất không code nào chữa được nếu không có máy thứ ba.
  // Xếp TRƯỚC chỗ chờ đục lỗ vì relay là một lượt nối THẬT (ăn hoặc không), còn chỗ chờ chỉ là
  // lời hẹn — trả `waiting` cho người bấm trong khi relay đã nối được là bỏ phí một đường ngon.
  // 🔴 Gom địa chỉ relay từ CẢ HAI nguồn. Bản đầu chỉ đọc cụm dò toàn cầu, nên trên máy nào lượt
  // ĐĂNG KÝ thất bại thì danh sách rỗng và tầng 4 **không bao giờ được thử** — dù cả hai máy đều
  // đang chờ sẵn ở relay. Đo 23/09 trên hai máy thật khác mạng: cả hai vào relay, cả hai thấy
  // nhau trong bảng chung, mà không bên nào gọi được bên nào.
  //
  // Bảng chung xếp TRƯỚC: nó làm tươi mỗi 60 giây, còn cụm dò chỉ đăng lại theo nhịp server nói.
  const relayUrls = [...new Set([...presence.map((e) => e.relay).filter((r): r is string => Boolean(r)), ...globalAddrs.relays])];
  if (wantId && relayUrls.length) {
    const viaRelay = await ch
      .syncViaRelay({
        relayUrls,
        budgetMs: 45_000,
        log: (m: string) => daemonLog(m),
        // 🔴 Phải luồn xuống CẢ đường này, không chỉ đường gọi thẳng. Hai máy khác mạng kín NAT thì
        // relay là đường DUY NHẤT nối được — bỏ sót ở đây là đúng ca user đang gặp vẫn rụng như cũ.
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
    // 🔴 Relay đã CHẠY mà hỏng ⇒ giữ lại lỗi đó. Bản trước vứt đi rồi rơi thẳng xuống chỗ chờ đục
    // lỗ, nên bề mặt chỉ còn `dialFailed: ETIMEDOUT` của đường gọi thẳng — một câu nói về đường
    // KHÁC, trong khi thứ vừa thất bại là relay. Người đọc đi sửa nhầm chỗ.
    if (viaRelay?.error) last = { ...last, relayError: String(viaRelay.error).slice(0, 160) };
  }

  // ĐỤC LỖ NAT — MỞ CHỖ CHỜ, không chạy một lượt 20 giây rồi trả lỗi (`plan/24 §6f`).
  //
  // 🔴 Bản đầu await thẳng `punchToPeer` ở đây, nên hai máy phải bấm gần như CÙNG LÚC. User bác
  // đúng chỗ đó: *"ai lại canh đi bấm cùng lúc"* · *"phải tạo sẵn slot chờ để bên kia nhận chứ"*.
  // Nay cú bấm **mở một chỗ chờ trong daemon** rồi trả về NGAY; bên kia bấm lúc nào cũng gặp.
  // Chỉ đi khi mã lỗi nghĩa là *không có đường vào* — chìa lệch hay máy lạ thì đục lỗ vô ích.
  const noWayIn = new Set(["ETIMEDOUT", "EHOSTUNREACH", "ENETUNREACH", "ECONNREFUSED", "ECONNRESET"]);
  const target = ch.parsePeerAddress(String(candidates[candidates.length - 1] ?? ""));
  if (o.armWait && target && noWayIn.has(String(last.error ?? ""))) {
    const info = ch.armPunchWait({
      // Nhắm CỔNG ĐỤC LỖ của máy kia, không nhắm cổng NGHE của nó: cổng nghe do daemon bên đó
      // giữ nên bên đó không thể tự mở lỗ trên chính nó (`EADDRINUSE`). Hai máy suy ra cùng số.
      target: { host: target.host, port: ch.punchPortOf(target.port), deviceId: wantId || st.peers[0] },
      shareKey: readFileSync(keyFile, "utf8").trim(),
      appVersion: appVersion(),
      allowedPeers: st.peers,
      wantPair,
      // 🔴 `acceptPeer` PHẢI có ở đây, cùng lý do như chỗ chờ tự giữ — và thiếu nó thì đường
      // lùi *"dán mã ở CẢ HAI bên"* (`plan/24 §6g`) chết hẳn, đúng lúc cần nó nhất.
      //
      // Vai GỌI/NGHE do cú bắt tay nào ăn trước quyết định. Khi ta rơi vào vai NGHE và máy kia
      // chưa có trong sổ, `peer.ts` đòi một trong hai cửa: `acceptPeer`, hoặc lời xin ghép của
      // bên kia. Bản cũ chỉ có `wantPair` (cửa của bên GỌI) + `onPaired` (hook của bên GỌI) ⇒
      // hai máy **đều vừa bấm**, đều chưa quen nhau, và cả hai cùng chờ bên kia mở cửa ⇒ phiên
      // chết bằng *"máy này không nhận kết nối mới"*. Chìa chung vẫn là thứ gác cửa thật.
      acceptPeer: (peerId: string): boolean => {
        if (!getP2pPeers().some((x) => x === peerId)) setP2pPeers([...getP2pPeers(), peerId]);
        daemonLog(`[channel] đã kết nối máy ${peerId.slice(0, 11)}… qua phiên chờ`);
        return true;
      },
      // Cổng đục lỗ KHÔNG được là cổng daemon đang nghe — nửa NGHE sẽ trượt sạch.
      localPort: ch.punchPortOf(st.port),
      onPaired: (peerId: string): void => {
        setP2pPeers([...getP2pPeers(), peerId]);
        setP2pPeerAddrs({ ...getP2pPeerAddrs(), [peerId]: [`${target.host}:${target.port}`] });
      },
      // never a merge on the daemon's event loop (24/09: TLS + heartbeats frozen for minutes) - the fast lane merged it
      onReceived: (blocks: number): void => onBlocksReceived(blocks, "waiting session"),
      log: (m: string) => daemonLog(m),
    });
    // `waiting` là thứ bề mặt PHẢI đọc: trả `ok:true` với 0 khối mà không có cờ này thì nó in
    // "✓ gửi 0 · nhận 0" — đọc thành ĐÃ XONG, tức bề mặt nói dối về một việc chưa xảy ra.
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
      // Máy nào chứng minh được cùng chìa thì nhận — ghi vân tay nó vào sổ ngay tại đây, để lần
      // sau khỏi ai phải gõ địa chỉ. Không còn mã một lần: xem `channel/peer.ts` `acceptPeer`.
      acceptPeer: (peerId: string): boolean => {
        if (getP2pPeers().some((x) => x === peerId)) return true;
        setP2pPeers([...getP2pPeers(), peerId]);
        daemonLog(`[channel] đã kết nối máy ${peerId.slice(0, 11)}…`);
        return true;
      },
      log: (m: string) => daemonLog(m),
      // Liên kết ĐẾN cũng là một liên kết — thẻ máy phải thấy nó.
      onLinkRound: (peerId: string) => noteInboundLink(peerId),
      // Bắt tay xong ở cửa NGHE cũng là "đang nối" — không đợi lượt đầu (đo 25/09: máy kia xanh
      // vì đường ĐI của nó lên ngay lúc bắt tay, còn bên này chỉ có đường ĐẾN và đợi trọn lượt).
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

/** `window: false` = dựng daemon + serve nhưng KHÔNG tự bật cửa sổ (cờ `--no-window`).
 *
 *  Vì sao (user chốt 2026-08-24): `zemory ui` luôn ném một cửa sổ thật lên desktop — đúng cho
 *  người dùng, sai cho smoke-test/tự động hoá (sự cố 3 cửa sổ rỗng đêm 06/08, và mỗi lần agent
 *  restart daemon là một cửa sổ nhảy vào mặt user). Cờ này chỉ tắt các lượt mở TỰ ĐỘNG; nút
 *  "Open" trên tray vẫn mở như thường — đó là hành động người dùng bấm, không phải máy tự tiện. */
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
  const json = (res: ServerResponse, obj: unknown) => {
    res.writeHead(200, { "content-type": "application/json; charset=utf-8" });
    res.end(JSON.stringify(obj));
  };

  // Guard loopback (Host + Origin + Sec-Fetch-Site) nay ở `util/loopback.ts` — dùng CHUNG
  // với MCP-over-HTTP. Trước đây nó nằm inline ngay đây; tách ra vì bề mặt HTTP thứ hai
  // cần đúng luật đó, mà chép sang bản thứ hai là tạo chỗ để vá sót về sau.

  // Endpoint LÀM ĐỔI TRẠNG THÁI ⇒ bắt buộc POST. Đây là mảnh còn thiếu của guard trên:
  // trình duyệt KHÔNG gửi `Origin` cho GET subresource, nên `<img src="http://127.0.0.1:
  // 4444/set-drive?path=…">` trên một trang bất kỳ vẫn lọt qua (ảnh không tải được,
  // nhưng REQUEST ĐÃ CHẠY — CORS chặn đọc kết quả, không chặn gửi đi). Cổng 4444 cố định
  // và có ghi trong README nên đoán được. Cross-site POST thì LUÔN kèm `Origin`, và
  // guard bên dưới đã chặn — nên chỉ cần ép POST là bịt cả họ.
  // Đo 2026-07-27: 24 endpoint đổi trạng thái, 14 trong số đó đang nhận GET.
  const MUTATING =
    /^\/(set-|drive-sync|forget-project|prune-projects|memory-(forget|redact|restore|scan|digest|embed|retitle)|relocate|sync$|migrate$|gate-(acquire|release)|mirror-apply)/;
  // `mirror-apply` GHI RA ĐĨA (duyệt một dòng chờ ⇒ ghi đè một file trong `docs/`…), nên nó
  // thuộc hạng này dù tên không bắt đầu bằng `set-`. Bắt được lúc thử tay sau khi mở app:
  // endpoint ghi mà đi được bằng GET là một đường ghi chỉ cần một URL.
  // `mirror-queue`/`mirror-diff` CHỈ ĐỌC ⇒ cố ý KHÔNG neo `mirror-` trần, nếu không hai bề
  // mặt đọc-liên-tục đó ăn 405 — đúng bài học `sync$` ngay dưới đây.
  // `sync$`/`migrate$` neo cuối CÓ CHỦ Ý: bản đầu tôi viết `sync|migrate` trần và nó bắt
  // nhầm `/sync-pulse` + `/sync-status` — hai endpoint CHỈ ĐỌC mà UI gọi bằng GET liên
  // tục. Một luật bảo mật quá tay thì hỏng đúng thứ nó định bảo vệ.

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

  const server = createServer(async (req, res) => {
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
    // `...liveFlags()` mang theo cả `lang` (đường cũ, giữ nguyên tên khoá) lẫn ba công tắc
    // hybrid/rerank/scope/pathsWatch. Đây là lời gọi RẺ NHẤT của app (~100 ms) và là lượt đầu
    // tiên FE phát ra, nên công tắc sáng đúng ngay lần vẽ đầu thay vì chờ `/memory-status`.
    if (p === "/ping") return json(res, { app: "zemory", ui: true, pid: process.pid, version: APP_VERSION, host: hostname(), runtime: RUNTIME, ...liveFlags() });
    // Agent mail (plan/40 §4): a hook asks whether the repo of its session has unread letters. Counts and sender hosts
    // only - no subject, no body: the letter itself is read with `zemory msg read` inside the session.
    if (p === "/mail/unread") {
      const { unreadFor } = await import("./memory/mail.js");
      const rows = unreadFor(u.searchParams.get("repo") ?? "");
      return json(res, { unread: rows.length, from: [...new Set(rows.map((r) => r.env.from.host))] });
    }
    // One repo's mail on THIS machine, both directions (plan/41 §6b): a phone merges it with the other machines' into the
    // repo's chat room. Without `repo`: the repos that have any mail, so the room list needs no second source.
    if (p === "/mail/thread") {
      const { listInbox, listOutbox, repoKey } = await import("./memory/mail.js");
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
      const busy = busySessions();
      // a letter woke this repo (no prompt hook for that turn): the repo's newest session HERE is the one working
      const repoBusy = busyRepos().get(repo) ?? null;
      const me = hostname().toLowerCase();
      const base = (x: unknown) => String(x ?? "").replace(/[\\/]+$/, "").split(/[\\/]/).pop()?.toLowerCase() ?? "";
      // working sessions only: the host's memory notes (claude-code-memory, one per note) are not a conversation to chat in
      // (measured 2026-11-19: 10 of the 20 rows of the picker were notes)
      const found = (querySessions(80, 0, { q: repo }).items as Array<Record<string, unknown>>)
        // mail threads (zemory-mail) are letters, shown inline in the thread at their time, not a session to chat in
        .filter((s) => base(s.project) === repo && s.source !== "claude-code-memory" && s.source !== "zemory-mail")
        .slice(0, 20);
      const newestHere = found.find((s) => String(s.host ?? "").toLowerCase() === me)?.sessionId;
      const sessions = found.map((s) => {
        const sid = String(s.sessionId);
        const since = busy.get(sid) ?? (repoBusy && sid === newestHere ? repoBusy : null);
        return { ...s, busy: Boolean(since), busySince: since };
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
    if (p.startsWith("/accounts") || p.startsWith("/agents")) { // plan/42 accounts · plan/44 the management tree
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
      const chunks: Buffer[] = [];
      for await (const c of req) chunks.push(c as Buffer);
      const { deliverHere, parseAddress, queueMail, sameHost } = await import("./memory/mail.js");
      const parsed = parseAddress(u.searchParams.get("to") ?? "");
      if (!parsed) return json(res, { ok: false, error: "to: <host>/<repo>" });
      // the session the chat has open: the letter files under it in the GM (mail-gm.ts sessionMailThread)
      const session = (u.searchParams.get("session") ?? "").trim().slice(0, 128);
      const to = session ? { ...parsed, session } : parsed;
      const body = Buffer.concat(chunks).toString("utf8");
      try {
        const o = { to, body, from: { repo: "user" } };
        const env = sameHost(to.host, hostname()) ? deliverHere(o) : queueMail(o);
        return json(res, { ok: true, id: env.id, local: sameHost(to.host, hostname()) });
      } catch (e) {
        return json(res, { ok: false, error: e instanceof Error ? e.message : String(e) });
      }
    }
    // Remote approval (plan/41 §6e). `/approval/ask` is the PermissionRequest hook's: it waits for a phone's answer and
    // returns what the hook prints (the same {stdout, stderr, code} shape as `/hook/<event>`); a phone may never call it
    // (the phone door refuses the path). `/approvals` + `/approval/answer` are the phone's.
    if (req.method === "POST" && p === "/approval/ask") {
      const chunks: Buffer[] = [];
      for await (const c of req) chunks.push(c as Buffer);
      let payload: Record<string, unknown> = {};
      try {
        payload = JSON.parse(Buffer.concat(chunks).toString("utf8").replace(new RegExp("^" + String.fromCharCode(0xfeff)), "") || "{}");
      } catch {
        // unreadable: no question to ask, the dialog decides
      }
      const { askApproval, permissionOutput } = await import("./memory/approvals.js");
      const d = await askApproval(payload);
      return json(res, { stdout: d ? permissionOutput(d) : "", stderr: "", code: 0 });
    }
    if (p === "/approvals") {
      const { pendingApprovals } = await import("./memory/approvals.js");
      return json(res, { host: hostname(), pending: pendingApprovals() });
    }
    if (req.method === "POST" && p === "/approval/answer") {
      const chunks: Buffer[] = [];
      for await (const c of req) chunks.push(c as Buffer);
      const { answerApproval } = await import("./memory/approvals.js");
      const ok = answerApproval(u.searchParams.get("id") ?? "", u.searchParams.get("allow") === "1", Buffer.concat(chunks).toString("utf8"));
      return json(res, { ok, ...(ok ? {} : { error: "no longer waiting (answered, or the dialog took over on the machine)" }) });
    }
    // Hooks over HTTP (plan/30 §5 ②): the host client posts the payload Claude Code handed it; the answer is what the
    // `zemory hook <event>` process would have printed and exited with.
    if (req.method === "POST" && p.startsWith("/hook/")) {
      const chunks: Buffer[] = [];
      let total = 0;
      for await (const c of req) {
        total += (c as Buffer).length;
        if (total > 4 * 1024 * 1024) break;
        chunks.push(c as Buffer);
      }
      let payload: Record<string, unknown> = {};
      try {
        payload = JSON.parse(Buffer.concat(chunks).toString("utf8").replace(new RegExp("^" + String.fromCharCode(0xfeff)), "") || "{}");
      } catch {
        // an unreadable payload is nothing to judge: let it through, as the stdin hook does
      }
      // off the event loop (jobs/hookpool.ts); ZEMORY_HOOK_WORKERS=0 runs them here, as before
      const ev = decodeURIComponent(p.slice("/hook/".length)), map = parsePathMap(process.env.ZEMORY_PATH_MAP);
      return json(res, hookPool() ? await hookPool()!.run(ev, payload, map) : relayHook(ev, payload, map));
    }
    // The CLI over HTTP (util/cli-relay.ts): the host's `zemory` when wsl.exe cannot reach the distro. Token + no Origin.
    if (req.method === "POST" && p === "/cli") {
      const chunks: Buffer[] = [];
      let total = 0;
      for await (const c of req) {
        total += (c as Buffer).length;
        if (total > 1024 * 1024) break;
        chunks.push(c as Buffer);
      }
      let body: { argv?: string[]; cwd?: string | null } | null;
      try { body = JSON.parse(Buffer.concat(chunks).toString("utf8")); } catch { body = null; }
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
    // /init-fresh đã gỡ 2026-07-27 (audit F2): 0 người gọi ở cả FE lẫn CLI, mà nó là
    // thao tác DỜI docs cũ đi. Năng lực không mất — `zemory init --fresh` gọi thẳng
    // freshHarness(). Không nên mở một thao tác phá huỷ trên HTTP khi không ai dùng.
    // `GET /migrate` GỠ 2026-09-18: không FE, không CLI, không MCP nào gọi (đo bằng cách so mọi
    // route với mọi lời gọi). Năng lực KHÔNG mất — `analyzeMigration()` vẫn chạy qua
    // `zemory` CLI (`commands/harness.ts`). Giữ một cửa mạng chết chỉ để "biết đâu cần" là
    // thêm một chỗ phải bảo trì và phải soi mỗi lượt audit.
    if (p === "/check") {
      // Cache 10' phía daemon (2026-08-21): trước đây MỖI cửa sổ mở đo lại từ đầu và pill
      // check treo "…" tới khi xong — user đọc thành "heal mở lại là tắt". Nay kết quả sống
      // theo daemon; `fresh=1` (nút ↻ Recheck) mới đo lại thật — nút giữ đúng nghĩa của nó.
      const feat = u.searchParams.get("feature") ?? "";
      // Key by the RESOLVED root, not the raw query: two callers that mean the same project (one
      // passing `?root=`, one relying on the default) must share a cache entry, and a fallback that
      // changes the root must not serve the previous root's verdict.
      const key = `${feat}|${target}`;
      const hit = checkCache.get(key);
      // Stale-while-revalidate (user 26/11: "ẩn xuống chỉ ẩn giao diện chứ đâu có tắt đâu mà cứ chạy lại"): a window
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
      // NHỊP NHANH: chỉ những con số mà một lần quét vừa làm đổi — Drive còn thiếu bao
      // nhiêu, và cây Sources. Toàn truy vấn rẻ (đo: ~0,2 s tổng), KHÔNG đụng gì tới
      // vector/token/kích-thước-file.
      //
      // Vì sao tách khỏi /memory-status: ba panel Máy này · Sources · Drive nằm cạnh nhau
      // vì chúng LIÊN QUAN NHAU (user 2026-07-27) — quét xong thì Drive phải hiện thiếu
      // NGAY. Nhưng /memory-status gói cả `vectorCoverage()` nên user phải chờ ~69 s mới
      // thấy số nhảy ("kẹt rất lâu mới lên"). Đã tối ưu coverage 38 s → 0,58 s, nhưng vẫn
      // KHÔNG nên bắt một cập nhật tức thời đi qua cả gói nặng: cái nào phải tức thời thì
      // phải có đường riêng, không phụ thuộc thứ nặng nhất trong gói.
      {
        // Kèm đèn sức khoẻ — /sync-pulse là đường TƯƠI của card Drive, thiếu đèn ở đây thì
        // đúng lúc cần báo nhất (vừa quét/vừa sync xong) card lại vẽ bản không có đèn.
        const prog = await driveSyncProgressAsync();
        // Kèm cờ BẬT/TẮT kênh: card Drive vẽ từ CẢ HAI đường (/memory-status lúc nạp, /sync-pulse lúc
        // tươi). Thiếu cờ ở một đường thì bề mặt lúc ẩn lúc hiện tuỳ đường nào về sau.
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
    // /ui-state + /set-ui-state đã nghỉ hưu cùng cockpit cũ (2026-07-27). Chúng tồn
    // tại vì cockpit bind cổng ngẫu nhiên mỗi lần chạy nên localStorage (khoá theo
    // origin) mất layout. App hiện chốt cổng 4444 ⇒ localStorage giữ được, seam tự
    // lưu lấy. Nguồn cũ ở attic/frontend-cockpit/.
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
      // Gạt KÊNH, không đụng tới ĐƯỜNG. Tắt rồi bật lại là chạy tiếp, không phải đi tìm lại thư mục.
      setDriveOn(u.searchParams.get("on") === "1");
      // Bảng điều khiển có CACHE; không xoá thì bề mặt còn đọc bản cũ và công tắc "gạt xong không đổi"
      // — đúng ca đo được 2026-09-17: endpoint trả on=true trong khi trang vẫn giữ on=false.
      invalidateDashboard();
      return json(res, { ok: true, on: getDriveOn() });
    }
    if (p === "/set-drive") {
      const path = (u.searchParams.get("path") ?? "").trim();
      setDriveDir(path);
      // Cú bấm Link cần phán TƯƠI (user vừa gõ đường mới) — chặn có trần 8 s, không vô hạn.
      return json(res, probeDriveFresh(path));
    }
    if (p === "/doc") {
      return json(res, readDoc(targetLocal, u.searchParams.get("file") ?? ""));
    }
    if (p === "/harness-files") {
      return json(res, listHarnessFiles(targetLocal));
    }
    if (p === "/standard-bundles") {
      // MỌI bộ mẫu trên đĩa + cây file đọc được của từng bộ. Màn Harness vẽ chip và cây
      // từ ĐÂY, nên thêm một bộ vào `docs_template/` là nó hiện ra ngay — trước đó chip
      // và cây đều gõ cứng trong `app.html` (2 chip cho 5 bộ, 8 hàng cho 20 file).
      return json(res, {
        bundles: listTemplateBundles().map((b) => {
          const files = listBundleDocs(b.dir);
          return {
            ...b,
            files,
            // Chỉ bộ có `agent/03_STRUCTURE.md` mới dựng được cây + routing; bộ phân phối
            // thì không, và bề mặt phải NÓI ra thay vì để một tab chết.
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
      // Xu hướng fitness theo thời gian. Một hàng mỗi lần graph dựng lại thật, nên
      // trục X là nhịp THAY ĐỔI CODE, không phải nhịp mở tab. Rỗng ở project mới —
      // chuỗi bắt đầu từ lần dựng đầu tiên, quá khứ không bịa (điều 12).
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
      // Ghi mốc fitness Ở ĐÂY, không phải trong getCodeGraph: daemon phục vụ graph của
      // một project là chỗ duy nhất quan sát được "project này vừa đổi code". Đặt trong
      // getCodeGraph thì mọi test dựng repo tạm cũng ghi vào global_memory.db THẬT.
      // recordFitness tự bỏ qua khi chữ ký nguồn không đổi ⇒ cache-hit không đẻ hàng.
      recordFitness(target, fitness, { sig, builtAt, files: g.stats.files, edges: g.stats.edges });
      // HAI HẠNG CẠNH, GẮN NHÃN RÕ (HP điều 13 — cạnh suy luận KHÔNG được giả dạng
      // khai báo). Trước đây payload chỉ có `imports` và KHÔNG có nhãn nào, nên cạnh
      // `calls` (Phase C, đã build từ 07-21) chỉ dùng được qua CLI, UI không thấy.
      const edges: {
        from: string;
        to: string;
        kind: string;
        rel: "declared" | "inferred";
        count?: number;
        confidence?: string;
        /** cạnh `api`: các route FE→BE mà cạnh này đại diện (gộp về mức file) */
        routes?: string[];
        /** id ổn định để trích dẫn — đóng dấu sau khi gộp đủ 3 lớp cạnh */
        eid?: string;
      }[] = g.edges.map((e) => ({ ...e, kind: "imports", rel: "declared" as const }));
      // calls (one edge per file pair, none where an import edge exists) and the api seam (plan 13 §4: which BE route
      // an FE file calls), both inferred - built in the worker (memory/graph/graph-disk.ts)
      for (const v of parts.calls) edges.push({ ...v, kind: "calls", rel: "inferred" });
      for (const s of parts.seams) {
        edges.push({ from: s.from, to: s.to, kind: "api", rel: "inferred", confidence: s.confidence, count: s.count, routes: s.routes });
      }
      // touchedBy = số phiên agent từng đụng file (graph ↔ memory, 0 LLM). Là THUỘC
      // TÍNH của node, KHÔNG dựng thành cạnh: nối mọi cặp file cùng-một-phiên sẽ nổ N².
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
      // `type` của node FILE = VAI TRÒ SLOT đã khai trong chuẩn (SLOT_ROLES, 68 slot).
      // Trước đây graph chỉ có đúng một loại node ("file") dù vai trò đã nằm sẵn đó.
      const nodes: Record<string, unknown>[] = g.nodes.map((n) => ({
        ...n,
        type: n.slot ?? "(ngoài chuẩn)",
        touchedBy: touched[n.id] ?? 0,
      }));
      // Lớp TAXONOMY TỪ BẢN CHUẨN (plan 13 §4 đặc tả đã lâu, tới giờ mới nối vào UI):
      // hp_dieu · skill · plan_spec · harness_doc · slot · concern + cạnh routing/contains/
      // references. Toàn bộ hạng KHAI BÁO — parse tất định, 0 LLM (điều 6/13).
      let stdStats: unknown = null;
      const std = parts.standard;
      if (std) {
        for (const n of std.nodes) nodes.push({ ...n, loc: 0, bytes: 0, symbols: [], fanIn: 0, fanOut: 0, touchedBy: 0 });
        for (const e of std.edges) edges.push({ from: e.from, to: e.to, kind: e.kind, rel: "declared" });
        stdStats = std.stats;
      }
      // ── TRẠNG THÁI NODE: ĐƯỜNG DẪN CHẾT (plan/13 §4c — user chốt 2026-09-16 "báo cáo dạng
      //    node status"). Nguồn = state của sweep, KHÔNG quét sống: cùng tập `newlyDead` mà chip
      //    rail + badge thẻ Dự án đang dùng, nên ba bề mặt không nói ba số khác nhau (plan/21 §5.5b).
      //    `pathsWatch` TẮT ⇒ không tô gì: tắt là mọi bề mặt im CÙNG LÚC, graph không có ngoại lệ.
      let deadTotal = 0;
      if (getPathsWatch()) {
        try {
          const byFile = deadPathsByFile(loadPathsState(pathsStateFile()), target);
          // Tra theo CẢ HAI khoá. Node lớp chuẩn mang id riêng (`doc:agent/05_TODO.md`,
          // `plan:12_x.md`) chứ không phải đường dẫn, nên tra mỗi `id` là bỏ sót chúng và đẻ
          // một `doc_file` thứ hai cho CÙNG một file — đúng thứ `plan/13 §4c` cấm. Đo trước khi
          // vá, trên `_Warehouse_Old`: `docs/agent/05_TODO.md` và `docs/plan/01_*.md`
          // hiện ra hai lần. `src` là chỗ node chuẩn khai nó được sinh từ file nào.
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
              // File ĐÃ là node (mã nguồn, `plan_spec`, `harness_doc`) ⇒ chỉ gắn thuộc tính.
              // Đẻ node thứ hai cho cùng một đường dẫn là tự tạo hai sự thật về một file.
              existing.deadPaths = hits.length;
              existing.deadAt = hits.slice(0, 8);
              continue;
            }
            // Chưa là node: dựng CÓ ĐIỀU KIỆN. Đo 2026-09-16 trên `_Warehouse_Old`:
            // 24/24 đường mới chết nằm trong `.md`, mà lớp code chỉ có node cho mã nguồn và lớp
            // chuẩn chỉ phủ `docs/agent/*` + `docs/plan/*` ⇒ 15/24 không có gì để tô. Node mọc
            // VÌ nó hỏng và biến mất khi hết hỏng; dựng node cho MỌI `.md` là nhấn chìm graph.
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
            // Treo vào tầng chứa nó để layout "theo folder" không bỏ node lơ lửng giữa canvas.
            if (dir) edges.push({ from: `layer:${dir}`, to: file, kind: "contains", rel: "declared" });
          }
        } catch {
          /* fail-open (điều 9): state hỏng/thiếu `where` ⇒ graph vẫn dựng, chỉ không tô đỏ */
        }
      }
      // Bậc của node tính trên TOÀN BỘ cạnh (kể cả cạnh chuẩn) — nếu không, node
      // hp_dieu/skill/slot đều bậc 0 ⇒ vẽ ra chấm bé xíu, không có nhãn, coi như vô hình.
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
      // Mọi cạnh nhận một id ỔN ĐỊNH để trích dẫn được (`edge:9f2c…`). Đóng dấu Ở ĐÂY,
      // sau khi cả BA lớp đã gộp (imports · calls · chuẩn) — làm ở từng lớp thì chắc
      // chắn sót một lớp, và sót thì đúng cạnh đó là cạnh không dẫn nguồn được.
      for (const e of edges) e.eid = edgeId(e.from, e.to, e.kind, e.rel);
      return json(res, {
        ...g,
        nodes,
        edges,
        fitness,
        builtAt,
        touchDigests: digests,
        // Tổng số đường MỚI CHẾT đang được tô trên graph (0 khi `pathsWatch` tắt). Bề mặt dùng nó
        // cho mục legend — cùng con số mà chip rail đang báo, không phải một phép đếm thứ hai.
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
      // Nút "Cập nhật repo" trong hộp cập nhật (user 2026-08-29: *"có cập nhật luôn được không"*). Ghi vào repo KHÁC —
      // được phép vì chính cú bấm của người dùng là lời cho phép, cho ĐÚNG repo đó, ĐÚNG lượt đó (02_RULES §Phạm vi).
      // Làm y hệt `zemory sync` + `zemory hook guard` chạy bên trong repo: bù file harness THIẾU (file có sẵn giữ nguyên —
      // file wins) + sinh lại bộ guard từ marker + chở bản sửa chuẩn vào file đã có (hợp nhất, giữ chữ repo tự viết).
      // Không cắm hook vào runtime của họ.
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
        // Bản sửa CHUẨN cho file đã có (plan/26 bước ④) — cùng một phép với `zemory sync --standard --apply`,
        // cùng các luật từ chối (đoạn chồng · chưa có dấu · sẽ mất chữ repo tự viết). Cú bấm là lời cho phép.
        const std = applyStandard(known.root, { apply: true });
        // Skill CHUNG đi cùng cú bấm (2026-10-04) — cùng phép với `sync --standard --apply`; skill đã sửa tay chỉ báo.
        const sk = applySkills(known.root, { apply: true });
        const skWritten = sk.filter((x) => x.action === "added" || x.action === "replaced").length;
        const skLocal = sk.filter((x) => x.action === "kept-local").length;
        const written = std.filter((x) => x.action === "written").length;
        const skipped = std.filter((x) => x.action === "skipped").length;
        harnessUpdCache = null; // đo lại ngay ở lượt /harness-updates kế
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
      // BÀN GIAO ra một tiến trình NGOÀI daemon — không dựng tại chỗ được, và đây là lý do:
      // daemon chạy dưới `dist/zemory.exe`, Windows KHOÁ ảnh đang nạp, nên `npm run build` gọi
      // `clean` gọi `rmSync(dist)` và chết bằng **EPERM**. Đo 2026-09-18 trên chính tệp exe
      // 89 MB đang chạy: `EPERM, Permission denied … dist\zemory.exe`. Không cờ nào lách được —
      // một tiến trình không thể dựng lại thư mục nó đang chạy từ đó. Nên thứ tự bắt buộc là
      // daemon THOÁT trước, rồi mới dựng, rồi phóng bản mới.
      // Người thợ nằm ở `backend/scripts/` chứ KHÔNG phải `dist/`: để trong `dist/` thì bước
      // `clean` xoá mất chính nó giữa chừng.
      const helper = join(root, "backend", "scripts", "selfupdate-run.mjs");
      if (!existsSync(helper)) {
        putBack();
        return json(res, { ok: false, error: `missing updater: ${helper}` });
      }
      // Cách gọi npm do ĐÂY tính (một nguồn duy nhất: `platform/npm.ts`) rồi truyền xuống. Người
      // thợ cố tình không tự quyết — thêm một bản sao logic nữa chính là thứ đã làm hai chỗ cùng hỏng.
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
      // Thoát để NHẢ KHOÁ trên dist/. Người thợ đang chờ đúng pid này chết rồi mới dựng, và chính
      // nó phóng daemon mới — ở đây không phóng nữa, phóng sớm là lại khoá dist/ lần nữa.
      setTimeout(() => shutdown("selfupdate"), 800);
      return;
    }
    if (req.method === "POST" && p === "/prune-projects") {
      // "Dọn dự án đã mất" — HAI lớp (user chốt 2026-08-29): ① registry (dự án đã liên kết mà folder mất) như cũ;
      // ② root "chưa liên kết" của MÁY NÀY mà folder không còn: cùng TÊN folder với một dự án đang liên kết ⇒
      // GỘP (trỏ lại project_root + ghim, không xoá — cùng phép với project_merge); không có đích ⇒ để UI gom vào
      // nhóm "folder đã mất". `?dry=1` chỉ liệt kê để hộp xác nhận in từng dòng trước khi làm.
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
        // Đếm trên sổ THÔ, cùng phép thử với `pruneDeadProjects` — xem `deadProjectEntries`.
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
      // MỘT nút Quét làm cả hai: nguồn trên máy rồi web chat của những nền đang dùng.
      // Quét đĩa TRƯỚC, vì phần web mở trình duyệt và có thể dừng lại hỏi đăng nhập —
      // người dùng vẫn phải nhận được kết quả quét đĩa trong mọi trường hợp. Chạy KHÔNG
      // tương tác: `scanWeb` mở sẵn cửa sổ rồi trả 'need-login', UI hỏi bằng dialog (giữ
      // request HTTP mở để chờ người đăng nhập là treo cả daemon).
      // NGẦM: nút Quét không được bật cửa sổ trình duyệt vào mặt người dùng (user 2026-08-29). Khe mất
      // phiên ⇒ `need-login` ghi sổ, cây hiện ⚠, người dùng bấm nối mới có cửa sổ — không mở form ở đây.
      const webResults = u.searchParams.get("web") === "0" ? undefined : await scanWebPlatforms(undefined, undefined, { hidden: true });
      invalidateDashboard();
      return json(res, { ...r, web: webResults });
    }
    if (req.method === "POST" && p === "/add-account") {
      // THÊM TÀI KHOẢN cho một nền: mở một profile trình duyệt MỚI (khe trống kế tiếp) để
      // người dùng đăng nhập tài khoản khác, KHÔNG đụng tới tài khoản đang có. Hội thoại
      // nằm theo tài khoản — đo 2026-07-31: 3 phiên Cowork cần tra nằm ở tài khoản khác.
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
      // Trang tĩnh một màn, hiện trong CHÍNH cửa sổ đăng nhập sau khi daemon nhận + kéo xong
      // (user chốt 2026-08-29: vòng đăng nhập phải có bước "đã đăng nhập", không trả về trang chủ).
      // Song ngữ trên một trang (cửa sổ này không có công tắc ngôn ngữ của app); không nút bấm.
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
      // Bảng "Liên kết" cạnh Sources: nguồn nào đang nối, nguồn nào đứt + nút nối lại.
      return json(res, { ok: true, rows: await liveConnections() });
    }
    if (req.method === "POST" && p === "/connect") {
      // Nút "Liên kết" của một nguồn web: có phiên sẵn trong trình duyệt thật thì MƯỢN
      // (không gõ mật khẩu); không thì mở cửa sổ đăng nhập rồi kiểm lại.
      const platform = u.searchParams.get("platform") ?? "";
      // `account` có thể là DANH TÍNH (email của một hàng tài khoản trên cây): tra khe đang giữ
      // nó; không khe nào ⇒ mở KHE MỚI để đăng nhập tài khoản đó, không đè lên khe của người khác.
      const rawAccount = u.searchParams.get("account") ?? undefined;
      const account =
        rawAccount === "new"
          ? freeAccountSlot(platform) // hàng "chưa gắn tài khoản": đăng nhập tài khoản chủ vào khe trống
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
      // LÙI LẠI nếu mượn không ăn. Đo 2026-07-30: cookie chép từ Chrome sang profile khác
      // KHÔNG mở được phiên (App-Bound Encryption) — mà profile vừa bị thay có thể đang
      // đăng nhập ngon. Không có bước này thì nút "thử mượn" là nút phá.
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
      // Cửa sổ đăng nhập đang mở ⇒ daemon canh tiếp; UI không phải giữ vòng hỏi nào.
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
    // TÌM: mặc định lớp RẺ (FTS + bộ lọc), lớp ngữ nghĩa chỉ chạy khi được XIN (`deep=1`).
    //
    // Đây là quay về đúng thiết kế gốc (HP điều 8 — progressive disclosure) mà bề mặt này đã
    // trôi khỏi: nó gọi thẳng `recall()` = hybrid + rerank cho MỌI lần gõ. Đo trên kho thật
    // 2026-08-02: **FTS 360ms · hybrid 20,5s · hybrid+rerank 63,6s** (51s cả khi model đã
    // ấm) — và vì chạy ngay trên event loop của daemon, mỗi lần tìm là cả giao diện đứng
    // hình, kể cả `/memory-status` vốn 4ms. Nay: gõ tìm = 360ms; muốn ngữ nghĩa thì bấm xin,
    // và lớp đó chạy ở TIẾN TRÌNH CON để daemon không nghẹt (cùng lý do embed/sync đã tách).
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
      };
      // `also` = cách diễn đạt KHÁC của cùng câu hỏi (đa-truy-vấn RRF, plan 17 §1.1). Nhận
      // nhiều tham số `also=` hoặc một chuỗi ngăn bằng `|`. Có `also` ⇒ BUỘC đi đường sâu:
      // gộp nhiều lối nói cần lớp vector, mà lớp đó chỉ sống ở tiến trình con (nạp ONNX trên
      // event loop của daemon là treo cả app — cùng lý do đường nhanh vẫn là FTS thuần).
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
      // MỘT endpoint cho cả hai lăng kính của plan/25 §5: màn Tệp (tổng hợp) và panel
      // "Tệp của phiên". Trả METADATA; byte vẫn đi qua `/attachment?sha=` sẵn có.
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
      // LÀN `picked` (plan/25 §1b): NGƯỜI đưa tệp vào kho. Cú bấm/thả này LÀ lời cho phép ghi
      // — cùng doctrine `/paths-fix-apply`. Hai đường vào, vì chúng mang hai thứ khác nhau:
      //  · `?path=` — chọn qua hộp thoại của hệ (`/pick-file`) ⇒ có ĐƯỜNG THẬT, Node đọc đĩa;
      //  · `?name=` + body nhị phân — KÉO-THẢ, vì trình duyệt cố ý KHÔNG cho trang biết đường
      //    dẫn thật của tệp được thả, nên chỉ còn nội dung để gửi.
      const { addPickedFiles } = await import("./memory/filestore.js");
      const path = u.searchParams.get("path");
      const name = u.searchParams.get("name") ?? undefined;
      if (path) {
        const r = addPickedFiles([{ path }]);
        return json(res, { ok: r.added > 0 || r.already > 0, ...r });
      }
      // Trần để một cú thả nhầm (file máy ảo, video vài GB) không nuốt hết RAM của daemon.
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
      // Content-addressed ⇒ một sha luôn ra cùng bytes ⇒ cache vĩnh viễn được. `private`
      // vì đây là dữ liệu riêng của máy này. Đọc TRƯỚC rồi mới cam kết header — cùng bẫy
      // treo đã vá ở `serveFrontend`/`serveBinary` (writeHead(200) trước readFileSync).
      const a = attachmentBlob(u.searchParams.get("sha") ?? "");
      if (!a) {
        res.writeHead(404, { "content-type": "text/plain" });
        return res.end("not found");
      }
      // CHARSET là bắt buộc với mọi kiểu CHỮ. Thiếu nó + `nosniff` ⇒ trình duyệt KHÔNG được
      // phép đoán, nên nó rơi về bảng mã Tây Âu và mọi dấu tiếng Việt thành `Ã¡`/`â€"`.
      // Đo 2026-09-15 trên `/attachment`: `text/markdown` trần ⇒ mojibake toàn bộ chú thích.
      // Kho luôn giữ byte UTF-8 (redact + ingest đều làm việc trên chuỗi UTF-8).
      const isText = /^text\/|^application\/(json|sql|xml|javascript|x-sh)\b/i.test(a.mime);
      const ctype = isText && !/charset=/i.test(a.mime) ? `${a.mime}; charset=utf-8` : a.mime;
      res.writeHead(200, {
        "content-type": ctype,
        "content-length": String(a.bytes.length),
        // `inline` = vẫn hiện trong trang, nhưng ĐẶT TÊN cho lúc "Save image as" — nếu
        // không, trình duyệt lấy đoạn cuối đường dẫn và mọi ảnh đều lưu thành "attachment".
        // Tên đã lọc ký tự cấm ở `downloadName()`, nên nhét vào header là an toàn.
        "content-disposition": `inline; filename="${a.name}"`,
        "cache-control": "private, max-age=31536000, immutable",
        // Ảnh do người khác gửi vào chat: chặn trình duyệt tự đoán kiểu và chặn nhúng
        // chéo trang, phòng ca một "ảnh" thật ra là HTML.
        "x-content-type-options": "nosniff",
        "content-security-policy": "default-src 'none'; sandbox",
      });
      return res.end(a.bytes);
    }
    if (p === "/memory-session") {
      const th = getSessionThread(u.searchParams.get("id") ?? "");
      if (!th) return json(res, {});
      // `tail=N`: only the last N messages (the project chat, plan/41 §6b) - a working session runs to thousands of
      // messages, and the whole of it over a phone's relay link takes seconds the chat cannot wait
      const tail = Number(u.searchParams.get("tail") || 0);
      const msgs = tail > 0 && th.messages.length > tail ? th.messages.slice(-tail) : th.messages;
      // `letters=1` (the project chat): what was written TO this session from the chat - its own GM thread
      // (mail:to:<session>, mail-gm.ts) - so the chat reads one store, the GM, on every machine and on the phone
      // body only: the stored text is headed "✉ from → to · letter <id8>" (letterText), the chat shows what was written
      let letters: Array<{ body: string; timestamp: string | null }> = [];
      if (u.searchParams.get("letters") === "1") {
        const { sessionMailThread } = await import("./memory/mail-gm.js");
        const lt = getSessionThread(sessionMailThread(String(th.sessionId ?? u.searchParams.get("id"))));
        letters = (lt?.messages ?? []).map((m) => ({ body: m.content.replace(/^✉[^\n]*\n\n/, ""), timestamp: m.timestamp ?? null }));
      }
      return json(res, { ...th, messages: withAttachments(msgs), total: th.messages.length, letters });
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
      // (user 2026-07-26: "tui đổi xong thì trên app phải lấy cái mới nhất tự đổi theo").
      // Cheap + fail-open: metadata only, never touches messages/ingest_state.
      if (u.searchParams.get("fresh") === "1") {
        try {
          refreshSessionTitles();
        } catch {
          /* fail-open (điều 9): danh sách vẫn trả được với tên đang có trong DB */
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
          withAtt: u.searchParams.get("withAtt") === "1",
        }),
      );
    }
    // The open sessions of this machine judged now (working · idle · waiting · stuck): the badge on each card of the list.
    if (p === "/session-live") return json(res, { sessions: (await import("./jobs/session-watch.js")).liveSessions() });
    if (p === "/session-context") {
      // Context per session: a SECOND PASS after the list (141 ms per 80 sessions + ~11.5 ms each for the transcript tail),
      // so the list draws at once and the badge comes after - never block a surface for a secondary number.
      //
      // HAI LOẠI SỐ, KHÔNG ĐƯỢC TRỘN (user chốt 2026-09-02 — *"đừng tự tạo khung đoán riêng"*):
      //  · `measured` — chỉ có ở phiên `claude-code`: sổ `<sid>.ctx.json` do hook `stop` ghi từ
      //    `usage` mà HOST tự khai. Có cả tử số và mẫu số ⇒ nói được PHẦN TRĂM.
      //  · `estimate` — mọi nguồn khác (web, codex…): `SUM(LENGTH(content))/4` từ nội dung đã
      //    lưu. Đây là số THẬT về độ lớn hội thoại, nhưng **không có mẫu số** — zemory không biết
      //    hội thoại đó chạy model nào, cửa sổ bao nhiêu. Nên trả token, TUYỆT ĐỐI không trả %:
      //    đổi nó thành % là phải bịa mẫu số. (Và `chars/4` đếm HỤT với tiếng Việt, nên bề mặt
      //    phải luôn kèm dấu "~".)
      // TRẦN 40 id/lượt, và FE tự chia lô. Vì sao có trần: `readContextUsage` là I/O ĐỒNG BỘ
      // (~11,5 ms/phiên), chạy thẳng trên event loop của daemon. 40 phiên ≈ 460 ms — chấp nhận
      // được; 120 phiên là ~1,4 s và trong 1,4 s đó MỌI endpoint khác đứng hình, đúng lỗi đã trả
      // giá 2026-08-23 (lượt lạnh 16,7 s làm chip ở rail treo "…" nhìn như app đã tắt).
      const ids = (u.searchParams.get("ids") || "")
        .split(",")
        .map((x) => x.trim())
        .filter(Boolean)
        .slice(0, 40);
      if (!ids.length) return json(res, { items: {} });
      const items: Record<string, unknown> = {};
      const warnPct = getContextWarnPercent();
      // ① Sổ bền do hook `stop` ghi — nguồn TƯƠI nhất, có cho phiên đang chạy.
      for (const id of ids) {
        const st = readContextState(id);
        if (st) items[id] = { kind: "measured", percent: st.percent, tokens: st.tokens, window: st.window, threshold: st.threshold, over: st.over, at: st.at, compactions: st.compactions ?? 0, totalTokens: st.totalTokens ?? st.tokens };
      }
      // ② ĐỌC THẲNG TRANSCRIPT cho phiên CŨ — nguồn số ĐO, không phải ước tính.
      //
      // 🔴 Vì sao phải có nhánh này (user bắt được 2026-09-02: *"sao có mấy cái nó ko hiện %"*):
      // bản đầu chỉ đọc sổ `.ctx.json`, mà sổ chỉ tồn tại từ lúc bản vá `stop` chạy ⇒ MỌI phiên
      // trước đó rơi về `estimate` dù transcript của chúng còn nguyên trên đĩa và mang `usage` do
      // host tự khai. Tức endpoint đọc thiếu một nguồn, không phải zemory không đo được.
      //
      // `ingest_state` đã giữ `file_path` ↔ `session_id` nên chỉ cần MỘT truy vấn (đo: 7 ms/40 id).
      // Hai bẫy đã đo và phải xử: · một session id có thể có NHIỀU `file_path` (cùng phiên ingest
      // từ nhiều đường — sau khi dời thư mục, hoặc từ máy khác) ⇒ chọn đường TỒN TẠI tại chỗ ·
      // 16/52 đường là của MÁY KHÁC (đo trên kho này) ⇒ không đọc được, phải rơi về ước tính chứ
      // không được im.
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
              // Đường đã chọn mà vẫn tồn tại thì giữ; chỉ thay khi đường mới tồn tại mà cũ không.
              if (!r.file_path || !existsSync(r.file_path)) continue;
              if (!byId.has(r.session_id)) byId.set(r.session_id, r.file_path);
            }
            // NGÂN SÁCH BYTE cho phần quét nén: `scanCompactions` phải đọc CẢ file (bản ghi
            // `compact_boundary` nằm rải, không đọc đuôi được) — đo 66 ms/file, 40 file là 2,6 s
            // đứng hình mọi endpoint khác. Nên: quét cho tới khi hết ngân sách, phần dư để lượt
            // sau. Chỉ 2/40 phiên từng nén nên thực tế ngân sách gần như không bị dùng hết.
            let scanBudget = 40 * 1024 * 1024;
            for (const [id, fp] of byId) {
              const usage = readContextUsage(fp);
              if (!usage || usage.percent === null || usage.window === null) continue;
              let at: string | undefined;
              try {
                // Mốc là mtime của TRANSCRIPT, không phải "lúc tôi đọc": FE dùng mốc này để phân
                // biệt phiên ĐANG CHẠY (● ) vs ĐÃ ĐÓNG (◐). Lấy `Date.now()` là mọi phiên cũ đều
                // hiện như đang chạy — bề mặt nói dối.
                at = new Date(statSync(fp).mtimeMs).toISOString();
              } catch {
                /* không lấy được mtime ⇒ để trống, FE coi là đã đóng */
              }
              // Cộng dồn nén cho phiên CŨ (chưa có sổ). Hết ngân sách ⇒ trả 0 lần nén thay vì
              // đoán: "chưa đo được" phải im, không được hiện thành "chưa nén lần nào" sai lệch —
              // nên FE chỉ hiện phần cộng dồn khi `compactions > 0`.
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
                /* fail-open: không đo được phần nén thì vẫn trả % hiện tại */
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
          /* fail-open (điều 9): rơi về ước tính còn hơn gãy danh sách */
        }
      }
      // ③ Còn lại: ước tính từ nội dung. Một truy vấn nhóm cho cả lô, không N+1.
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
          /* fail-open (điều 9): thiếu badge còn hơn gãy danh sách */
        }
      }
      return json(res, { items, warnPercent: warnPct });
    }
    if (p === "/machine-info") {
      // Hai câu hỏi về CHÍNH MÁY NÀY, trả chung một lượt vì bề mặt hỏi chúng cùng lúc:
      //   ① còn bao nhiêu chỗ trên các ổ · ② những gì quét được nằm ở ĐÂU.
      // ② đọc thẳng sổ `known_stores` — đó là nơi bộ quét ghi lại từng gốc store nó tìm thấy,
      // nên không có con số thứ hai để lệch với cây Nguồn.
      const db = openMemory();
      let rows: { root: string; source: string }[] = [];
      try {
        rows = db.prepare("SELECT store_root AS root, source FROM known_stores ORDER BY source, store_root").all() as { root: string; source: string }[];
      } catch {
        /* sổ chưa có (kho mới) — trả rỗng, bề mặt tự nói "chưa quét được gì" */
      }
      // ⚠ `known_stores` ĐI THEO ĐỒNG BỘ, nên nó chứa cả gốc store của MÁY KHÁC. Panel này tên là
      // "Máy này" ⇒ chỉ được nói về máy này. Đo 2026-09-17: sổ 27 hàng, chỉ 8 hàng có thật ở đây —
      // 19 hàng còn lại là của user/máy khác. Bày cả 27 là nói dối bằng một danh sách đúng-kiểu.
      // the store keeps host paths; in the container they are looked up under their mounts
      const here = rows.filter((r) => { try { return existsSync(toLocalPath(r.root)); } catch { return false; } });
      // Nguồn WEB không có store riêng: mọi nền đều đổ vào CÙNG một thư mục `imports/`. Liệt kê từng
      // nền là sáu dòng cho đúng một chỗ (user 2026-09-17: *"toàn nằm trong import"*) ⇒ gộp lại một
      // dòng cho mỗi thư mục imports, kèm số nền đang nằm trong đó.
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
      // Ngưỡng % context mà hook nhắc chốt sổ. Giá trị lạ (chữ, rỗng, ngoài khoảng) KHÔNG
      // được làm hỏng cấu hình: `setContextWarnPercent` tự kẹp, còn NaN thì giữ nguyên bản cũ.
      const raw = Number(u.searchParams.get("percent"));
      if (Number.isFinite(raw)) setContextWarnPercent(raw);
      return json(res, { ok: Number.isFinite(raw), contextWarnPercent: getContextWarnPercent() });
    }
    // Realtime capture: cờ config CHỈ là ý định — thứ thật sự nạp là hook trong settings của
    // host. Nên công tắc phải kéo theo install/uninstall, không thì bật xong không có gì chạy
    // (và tắt xong hook vẫn còn) — đúng kiểu "sổ nói khác code" mà repo này ghét nhất.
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
    // L3 (plan 08 §7 bước ③) — công tắc chở ảnh/file trong bundle sync. MẶC ĐỊNH TẮT:
    // bundle lean vừa cắt −74%, thả blob vào là xoá phần lớn lợi ích đó nên phải là
    // lựa chọn có ý thức của từng máy.
    if (p === "/set-sync-attachments") {
      setSyncAttachments(u.searchParams.get("on") === "1");
      return json(res, { ok: true, syncAttachments: getSyncAttachments() });
    }
    if (p === "/set-project-ignore") {
      // "Bỏ qua" / "Khôi phục" một root chưa liên kết. Bộ lọc của danh sách chọn, KHÔNG đụng kho.
      const root = u.searchParams.get("root") ?? "";
      if (!root) return json(res, { ok: false, error: "root required" });
      const list = setIgnoredRoot(root, u.searchParams.get("on") !== "0");
      invalidateDashboardSoft();
      return json(res, { ok: true, ignoredRoots: list });
    }
    if (p === "/set-autosync-schedule") {
      // ⚙ panel Auto-sync: `mode=interval&every=30` hoặc `mode=times&times=12:00,18:00`.
      const mode = u.searchParams.get("mode") === "times" ? "times" : "interval";
      const every = Number(u.searchParams.get("every") ?? "");
      const times = (u.searchParams.get("times") ?? "").split(",").map((s) => s.trim()).filter((s) => /^\d{2}:\d{2}$/.test(s));
      setAutosyncSchedule({ mode, ...(Number.isFinite(every) && every >= 5 ? { everyMin: Math.round(every) } : {}), ...(mode === "times" ? { times } : {}) });
      return json(res, { ok: true, autosyncSchedule: getAutosyncSchedule() });
    }
    if (p === "/set-checks-auto") {
      // ⚙ ⚡ Tự động → "Tự kiểm lại": `on=1` bật/tắt, `every=<phút>` đổi chu kỳ. Hai tham số ĐỘC LẬP
      // nhau có chủ đích — người dùng đổi chu kỳ khi đang tắt thì con số vẫn được nhớ cho lần bật sau,
      // và bật/tắt không được âm thầm đặt lại chu kỳ họ vừa chọn. Kẹp [5,1440] nằm ở settings.
      const every = Number(u.searchParams.get("every") ?? "");
      setChecksAuto({
        ...(u.searchParams.has("on") ? { on: u.searchParams.get("on") === "1" } : {}),
        ...(Number.isFinite(every) && every > 0 ? { everyMin: every } : {}),
      });
      return json(res, { ok: true, checksAuto: getChecksAuto() });
    }
    if (p === "/set-paths-watch") {
      // Công tắc theo dõi đường dẫn chết (plan/21 §5.7). Tắt ⇒ hàng Off · chip/badge im · daemon bỏ bước sweep.
      setPathsWatch(u.searchParams.get("on") === "1");
      checkCache.delete("paths|" + root());
      return json(res, { ok: true, pathsWatch: getPathsWatch() });
    }
    if (p === "/channel-status") {
      // Kênh máy-tới-máy (plan/24 §5). Chỉ ĐỌC — không mở socket, không dò gì.
      const ch = await import("./memory/channel/index.js");
      const st = ch.channelStatus();
      // Đo lại ở NỀN, không chặn lượt trả về: STUN giới hạn nhịp nên chỉ hỏi khi đệm quá tuổi
      // (bẫy đã trả giá ở `§6e` — nện một server ba lượt là năm phép sau hết giờ sạch).
      if (ch.externalAddressStale()) void ch.refreshExternalAddress(st.port);
      return json(res, {
        ok: true,
        ...st,
        // 🔴 Trạng thái LIÊN KẾT — câu hỏi *"đang nối hay không"*, trả lời được TỨC THÌ.
        //
        // Nó thay cho `peerState`, vốn chỉ đọc được LỊCH SỬ (*"lượt thử gần nhất hỏng lúc X"*).
        // Với liên kết một-lượt-rồi-đóng thì lịch sử là tất cả những gì có; với liên kết thường
        // trực thì lịch sử là câu trả lời SAI — user đọc đúng chỗ đó: *"card nối vào cứ hiện ko rõ
        // dù đã nối"*.
        links: linkStates(),
        // Chìa share: CHỈ dấu tay, không bao giờ giá trị, không cả đường dẫn (plan/16 §4).
        shareKey: await (async () => {
          const k = (await import("./memory/share.js")).shareKeyStatus(currentProjectRoot());
          return { found: k.found, source: k.source, ...(k.fingerprint ? { fingerprint: k.fingerprint } : {}) };
        })(),
        // TRẠNG THÁI THẬT, không phải ý định: cổng đang nghe (`null` = không nghe) và máy nào
        // tầng 1 đã thấy trên cùng mạng. Thiếu hai thứ này thì bề mặt chỉ nói "đã bật" trong khi
        // người dùng không có cách nào biết nó có tìm được ai không.
        listening: ch.channelServingPort(),
        // CHỖ CHỜ đục lỗ — trạng thái NỀN, nên bề mặt phải đọc được nó ở đây chứ không chỉ trong
        // câu trả lời của cú bấm: đóng hộp thoại rồi mở lại vẫn phải thấy nó đang chờ ai.
        punchWait: ch.punchWaitState(),
        // MỘT chuỗi duy nhất để đưa máy kia — gom vân tay + relay + địa chỉ LAN. Bề mặt chỉ cần
        // một hàng và một nút Chép; người dùng thôi phải chọn "đưa địa chỉ nào".
        // Mã mang ĐỊA CHỈ NGOÀI khi đã đo được — đó là thứ làm ca KHÁC MẠNG chạy bằng một chuỗi
        // (user chốt 2026-09-13: *"ID chính là bộ khai báo IP"*). Chưa đo được ⇒ mã không mang gì và
        // ca cùng mạng vẫn chạy y nguyên (fail-open).
        machineCode: ch.encodeMachineCode({ fingerprint: st.deviceId, external: ch.externalAddress() ?? undefined }),
        externalAddr: ch.externalAddress(),
        // Vì sao CHƯA có địa chỉ ngoài — `dns` (bộ giải tên của máy) vs `no-answer` (mạng chặn
        // STUN). Hai bệnh vá hai kiểu; một `null` trần bắt người đọc đoán, và máy thứ hai đã
        // kẹt đúng chỗ đó 22/09.
        externalAddrWhy: ch.externalAddressWhy(),
        // SỐ MÁY (9 chữ số) đi kèm ở MỌI chỗ có vân tay — bề mặt không tự tính được (băm nằm ở
        // backend), mà bắt người đọc một chuỗi 52 ký tự thì không ai gõ lại nổi.
        // Tầng dò LAN chỉ còn một việc THẦM LẶNG: tìm lại địa chỉ MỚI của máy đã ghép khi IP đổi.
        // Nó không phải một đường ghép thứ hai, nên bề mặt không mời người dùng chọn nó.
        seen: ch.seenPeers(),

        // ĐỦ MỌI địa chỉ, không đoán một cái: đo 2026-09-16 trên máy thật thấy HAI card ở hai dải
        // khác nhau. Khai nhầm card là ca "đưa IP mà bên kia không tới được", và
        // người dùng không có cách nào biết mình vừa đưa nhầm.
        addrs: lanAddresses(),
      });
    }
    if (p === "/mirror-queue") {
      // HÀNG ĐỢI DUYỆT của lớp mirror thư mục (plan/24 §9.6). Chỉ ĐỌC.
      //
      // User chốt: thay đổi từ máy kia KHÔNG tự áp — *"bên đây phải confirm chấp nhận sửa đó
      // thì sẽ tự động lên"*. Endpoint này là thứ làm hàng đợi NHÌN THẤY ĐƯỢC; thiếu nó thì
      // mọi thay đổi nằm im trong kho và người dùng không có cách nào biết có gì đang chờ —
      // đúng hạng "năng lực đã xây mà một bề mặt không thấy" (0% dùng được).
      const ch = await import("./memory/channel/index.js");
      try {
        // `freshen`: verdict tính LẠI theo tệp đang có trên đĩa — verdict lúc nhận là ảnh chụp, và
        // nút *Nhận* trên một ảnh chụp cũ đã xoá mất việc vừa sửa một lần (xem `freshenRow`).
        const rows = ch.listQueue(ch.mirrorDb(), undefined, { freshen: true });
        // Mỗi dòng mang TÊN máy gửi + máy GỐC của cặp đó (`origin`: "peer" | "me" | null) — thẻ nói tệp từ máy nào và
        // gợi ý giữ bản gốc (user 13/10). Mọi dòng đều là bản của MÁY KIA gửi tới, nên "gốc = máy kia" ⇒ gợi ý `theirs`.
        const { getPeerNames, getPeerSync } = await import("./config/settings.js");
        const names = getPeerNames();
        const self = ch.channelIdentity().deviceId;
        const norm = (s: string): string => s.replace(/-/g, "").toUpperCase();
        const out = rows.map((r) => {
          const o = getPeerSync(r.peerId).origin;
          const name = Object.entries(names).find(([k]) => norm(k) === norm(r.peerId))?.[1] ?? null;
          return { ...r, peerName: name, origin: !o ? null : norm(o) === norm(self) ? "me" : "peer" };
        });
        // `count` = thứ đang CHỜ NGƯỜI; mục "để sau" vẫn trong hàng (máy kia thôi gửi) nhưng không đếm.
        return json(res, { ok: true, count: out.filter((r) => !r.dismissedAt).length, rows: out });
      } catch (e) {
        return json(res, { ok: false, error: e instanceof Error ? e.message : String(e), count: 0, rows: [] });
      }
    }
    if (p === "/mirror-diff") {
      // Xem khác biệt TRƯỚC khi duyệt (§9.6). Trả CHỮ cho file chữ; nhị phân thì nói thẳng là
      // không so được thay vì trưng một đống byte — người đọc không quyết được bằng thứ đó.
      const ch = await import("./memory/channel/index.js");
      const id = Number(u.searchParams.get("id")) || 0;
      try {
        const { theirs, merged, row } = ch.queueBodies(ch.mirrorDb(), id);
        if (!row) return json(res, { ok: false, error: "mục chờ không còn" });
        const roots = ch.mirrorRoots();
        const root = roots.find((r) => r.area === row.area);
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
      // MỘT cửa cho việc "chốt một dòng chờ", bốn lựa chọn (HP điều 17 — không đẻ endpoint thứ
      // hai cho `dismiss`, nó là cùng một chức năng: *giải quyết dòng này*).
      //   theirs  — lấy bản máy kia      ·  merged — lấy bản đã gộp
      //   mine    — giữ bản của mình (không ghi byte nào; mốc = bản CỦA HỌ ⇒ lượt sau ĐẨY bản mình sang)
      //   dismiss — để sau (GIỮ dòng để máy kia thôi gửi lại; họ đổi nội dung mới hỏi lại — 🔄 supersede
      //             bản "xoá dòng, lượt sau hỏi lại": với liên kết thường trực đó là hỏi lại mỗi 30 giây)
      // Mọi lựa chọn GHI đều tính lại verdict theo đĩa trước khi ghi; lệch ⇒ từ chối và trả `verdict`
      // mới để mặt trước vẽ lại — không bao giờ đè lên thứ vừa sửa vì một ảnh chụp cũ.
      // Cú bấm LÀ lời cho phép ghi — cùng doctrine `/paths-fix-apply`.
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
        // `seen` = verdict mặt trước ĐÃ VẼ lúc người bấm — lệch với đĩa bây giờ thì kho từ chối.
        const seen = (u.searchParams.get("seen") ?? "").trim() || undefined;
        const r = ch.applyQueued(ch.mirrorDb(), id, choice, {}, seen);
        return json(res, r.ok ? { ok: true, wrote: r.wrote, path: r.path } : { ok: false, error: r.error, verdict: r.verdict });
      } catch (e) {
        return json(res, { ok: false, error: e instanceof Error ? e.message : String(e) });
      }
    }
    if (p === "/daemon-log") {
      // Nhật ký ĐỌC ĐƯỢC TRONG APP (`plan/24 §10.3`) — thứ bắt buộc phải có khi đã cấm cửa sổ
      // console (`§10.1`). Chỉ ĐỌC; daemon vốn chỉ bind loopback nên không thêm bề mặt mạng mới.
      const tail = Math.min(2000, Math.max(1, Number(u.searchParams.get("tail")) || 300));
      const needle = u.searchParams.get("filter") ?? "";
      try {
        const f = join(logsDir(), "daemon.log");
        if (!existsSync(f)) return json(res, { ok: true, lines: [], file: f });
        // Đọc CẢ file rồi cắt đuôi: log này do chính daemon xoay vòng, và đọc ngược từng khối
        // là phức tạp hơn nhiều cho một file cỡ vài MB. Trần `tail` chặn phần đắt ở đầu ra.
        const all = readFileSync(f, "utf8").split(SPLIT_LINES).filter(Boolean);
        const hit = needle ? all.filter((l) => l.includes(needle)) : all;
        return json(res, { ok: true, lines: hit.slice(-tail), file: f, total: hit.length });
      } catch (e) {
        return json(res, { ok: false, error: e instanceof Error ? e.message : String(e) });
      }
    }
    if (p === "/set-p2p") {
      // 🔴 HAI KHÁI NIỆM TÁCH ĐÔI, đừng gộp (plan/24 §5):
      //   `on`        = có NHẬN qua kênh p2p không — bật được CÙNG LÚC với Drive;
      //   `transport` = GỬI đi đâu, ĐÚNG MỘT đích. Hai kẻ cùng ghi đã hỏng kho HAI LẦN (HP điều 11).
      const { setP2pEnabled, setSyncTransport, getP2pEnabled, getSyncTransport } = await import("./config/settings.js");
      const on = u.searchParams.get("on");
      const transport = u.searchParams.get("transport");
      if (on !== null) setP2pEnabled(on === "1");
      if (transport === "drive" || transport === "p2p") setSyncTransport(transport);
      // Gạt công tắc là ĂN NGAY: cùng một hàm với lúc daemon khởi động, nên không có chuyện
      // bật trong ⚙ rồi phải mở lại app mới nghe (người dùng sẽ đọc cảnh đó thành hỏng).
      await refreshChannelServer();
      const ch = await import("./memory/channel/index.js");
      return json(res, {
        ok: true,
        enabled: getP2pEnabled(),
        transport: getSyncTransport(),
        // Trạng thái THẬT, không phải ý định: cổng đang nghe, hoặc `null` nếu không nghe được.
        listening: ch.channelServingPort(),
      });
    }
    if (req.method === "POST" && p === "/share-key") {
      // Ô nhập chìa của bề mặt — CÙNG đường ghi với `zemory memory key set` (`setShareKey`), không
      // đường thứ hai. Chìa đi trong BODY, không trong query: query nằm lại ở nhật ký và lịch sử.
      // Trả về CHỈ dấu tay (plan/16 §4) — giá trị chìa không bao giờ quay lại bề mặt hay vào log.
      const chunks: Buffer[] = [];
      let total = 0;
      for await (const c of req) {
        total += (c as Buffer).length;
        if (total > 4096) return json(res, { ok: false, code: "long" });
        chunks.push(c as Buffer);
      }
      const { setShareKey, shareKeyStatus, shareKeyFingerprint } = await import("./memory/share.js");
      const value = Buffer.concat(chunks).toString("utf8");
      // Dán lại ĐÚNG chìa đang có (hộp Thêm máy luôn mời dán) ⇒ không ghi, không bắt xác nhận thay.
      const cur = shareKeyStatus(currentProjectRoot());
      if (cur.found && value.trim() && cur.fingerprint === shareKeyFingerprint(value)) {
        return json(res, { ok: true, fingerprint: cur.fingerprint, same: true });
      }
      try {
        const r = setShareKey(value, { force: u.searchParams.get("force") === "1" });
        daemonLog(`[share] đã ${r.replaced ? "thay" : "ghi"} chìa share — dấu tay ${r.fingerprint}`);
        // Kênh máy-tới-máy không nghe khi chưa có chìa ⇒ có chìa rồi thì dựng lại lớp nghe ngay.
        void refreshChannelServer();
        invalidateDashboard();
        return json(res, { ok: true, fingerprint: r.fingerprint, replaced: r.replaced });
      } catch (e) {
        const code = (e as { code?: string }).code;
        return json(res, { ok: false, code: code ?? "error" });
      }
    }
    // Sync direction of one pair (plan/24 §9.2 · §9.6). A MIRROR of `channel mirror direction`:
    // both call `setPeerDirection`, which owns check ① (HP điều 17). `set-` ⇒ POST only (MUTATING).
    if (p === "/set-peer-direction") {
      const id = (u.searchParams.get("id") ?? "").trim();
      const direction = u.searchParams.get("direction");
      if (!id || (direction !== "two-way" && direction !== "one-way")) return json(res, { ok: false, error: "bad-args" });
      const ms = await import("./memory/channel/mirrorstate.js");
      const ch = await import("./memory/channel/index.js");
      const source = direction === "one-way" ? (u.searchParams.get("source") === "peer" ? id : ch.channelIdentity().deviceId) : undefined;
      // Máy GỐC của cặp two-way: `origin=peer` | `origin=me`; vắng ⇒ không có gốc.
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
      // Chỉ còn MỘT thứ đi vào sổ: VÂN TAY. Ghép là việc của `/channel-sync?host=&code=` (địa chỉ + mã
      // ghép một lần) — endpoint này còn lại để BỎ ghép, và để lớp ghép ghi vân tay vào sổ.
      const want = id;
      const cur = getP2pPeers();
      setP2pPeers(drop ? cur.filter((x) => norm(x) !== norm(want)) : [...cur, want]);
      if (drop) {
        const keep = Object.fromEntries(Object.entries(getP2pPeerAddrs()).filter(([k]) => norm(k) !== norm(want)));
        setP2pPeerAddrs(keep);
        // 🔴 CẮT ỐNG, không chỉ xoá cái tên. Từ khi liên kết là THƯỜNG TRỰC, bỏ sót dòng này nghĩa
        // là gỡ cặp chỉ đổi nhãn trên màn hình: ống vẫn mở, hai máy vẫn chở dữ liệu cho nhau, và
        // người dùng tin là đã cắt. `linkTick` cũng dọn theo sổ, nhưng nó chạy 30 giây một lần —
        // với một hành động người dùng vừa bấm thì 30 giây im lặng đã là quá dài.
        for (const cur of [...getP2pPeers(), want]) if (norm(cur) === norm(want)) dropLink(cur);
        // Và cắt cả ống ĐẾN. Liên kết đến do lớp NGHE sở hữu, không có tay ngắt riêng từng máy —
        // dựng lại lớp nghe là cách cắt nó, và lớp nghe mới đọc sổ ĐÃ bỏ máy này nên nó không
        // được nhận lại. Các máy còn lại rụng một nhịp rồi tự nối lại; bỏ qua bước này thì gỡ cặp
        // chỉ cắt được một nửa, và nửa còn lại vẫn chở dữ liệu.
        void refreshChannelServer();
        // Và quên trạng thái mirror của nó — hàng đợi duyệt không được còn trỏ vào máy đã gỡ.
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
      // HUỶ chỗ chờ — CÙNG cửa, không đẻ endpoint thứ hai (HP điều 17). Một chỗ chờ không rút lại
      // được là một cái bẫy: nó giữ lỗ và bắn đều trong nhiều phút mà người bấm không gỡ ra được.
      if (u.searchParams.get("cancel") === "1") {
        const had = ch2.punchWaitState();
        ch2.cancelPunchWait();
        if (had) daemonLog(`[channel] đã huỷ phiên chờ tới ${had.addr} sau ${had.rounds} vòng`);
        return json(res, { ok: true, cancelled: Boolean(had) });
      }
      // Người BẤM = lượt có chủ đích: trần 25 giây cho cả lượt, và ĐƯỢC mở chỗ chờ đục lỗ.
      const typed = (u.searchParams.get("host") ?? "").trim();
      // 🔴 MÁY ĐÃ GHÉP ⇒ dùng LIÊN KẾT ĐANG CÓ, không dựng phiên thứ hai. Bản trước luôn dựng lại từ
      // đầu (dò địa chỉ → gọi thẳng → relay → chỗ chờ đục lỗ): đo 2026-09-25 không trả lời sau 90
      // giây, nút không xoay, người dùng đọc thành "nút hỏng" — trong khi ống đã mở sẵn. Nay: đá một
      // lượt trên ống đó, hoặc đánh thức vòng nối lại. Trả lời TỨC THÌ; mặt trước theo dõi kết quả
      // qua `links[id].lastRound` / `state`. Đường dựng-từ-đầu chỉ còn cho máy CHƯA ghép (dán mã).
      const pairedNow = ch2.channelStatus().peers;
      const targetIds = typed ? pairedNow.filter((pid) => ch2.sameDeviceId(pid, typed)) : syncTargets("", pairedNow);
      if (targetIds.length) {
        if (!ch2.channelStatus().enabled) return json(res, { ok: false, error: "kênh máy-tới-máy đang tắt" });
        const at = Date.now();
        const actions: Record<string, "kicked" | "redial"> = {};
        for (const pid of targetIds) {
          const a = kickLink(pid);
          if (a === "none") {
            // Chưa có vòng nào (kênh vừa bật, sổ vừa đổi) ⇒ dựng ngay, không đợi nhịp canh sổ 30 giây.
            void linkTick(root());
            actions[pid] = "redial";
          } else actions[pid] = a;
        }
        return json(res, { ok: true, at, actions });
      }
      if (typed) {
        return json(res, await channelSyncOnce(syncTargets(typed, [])[0], { budgetMs: 25_000, armWait: true, projectRoot: root() }));
      }
      // 🔴 KHÔNG nhập gì ⇒ nhắm TỪNG MÁY ĐÃ GHÉP, đúng như lớp giữ-liên-kết vẫn làm.
      //
      // Bản trước truyền chuỗi RỖNG xuống, và chuỗi rỗng nghĩa là *"không nhắm ai"*: nhánh đó chỉ
      // gom địa chỉ từ dò LAN + bảng chung + địa chỉ đã nhớ, rồi **bỏ qua cả cụm dò toàn cầu lẫn
      // relay** — vì hai tầng đó chỉ tra được khi biết ID. Tức đúng hai tầng dựng riêng cho ca
      // KHÁC MẠNG bị cú bấm bỏ qua, trong khi vòng nền vẫn dùng đủ. Triệu chứng người dùng thấy:
      // *"hôm qua nối được là do cùng mạng"*, và bấm tay thì im.
      //
      // Dùng LẠI `channelSyncOnce` cho từng ID thay vì nới nhánh rỗng: vòng nền đã chạy đúng
      // đường này hàng trăm lượt, nên đây là một cửa gọi thứ hai vào CÙNG một bản cài đặt, không
      // phải một bản thứ hai (HP điều 17).
      const peerIds = syncTargets("", ch2.channelStatus().peers);
      if (peerIds.length === 0) {
        return json(res, { ok: false, error: "chưa ghép đôi máy nào — dán mã máy kia một lần" });
      }
      // Trần chia đều cho số máy, sàn 10 giây: một máy chết không được ăn hết ngân sách của máy sống.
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
      // Đo tầng 2 (mở cổng tự động). Fail-open: không router nào trả lời KHÔNG phải lỗi.
      const ch = await import("./memory/channel/index.js");
      const m = await ch.mapPort(ch.channelStatus().port, { lifetimeSeconds: 60 });
      return json(res, { ok: true, mapped: !!m, externalPort: m?.externalPort ?? null, gateways: ch.guessGateways().length });
    }
    if (p === "/sweep-procs") {
      // CÚ BẤM = LỜI CHO PHÉP ĐÓNG (cùng doctrine `/paths-fix-apply`): vòng dọn nền chạy mỗi 6 giờ,
      // nhưng khi người dùng NHÌN THẤY con số thì họ phải dọn được ngay, không phải chờ.
      //
      // `busy` KHÔNG phải tham số của người gọi: nó là sự thật của máy, đọc từ khoá job. Để bề mặt
      // truyền vào là mở đường cho một cú bấm cắt ngang lượt quét web đang chạy.
      //
      // 🔴 CHẶN ĐÚNG THỨ CẦN CHẶN, không chặn mọi thứ. Bản đầu dùng `daemonJobBusy() !== null` —
      // tức bất kỳ job nào (nhúng vector · digest · backup) cũng làm nút thành vô hiệu, và đo ngay
      // lúc thử: bấm sau khi daemon vừa khởi động ⇒ *"đang bận"* trong khi việc đang chạy chẳng
      // liên quan gì tới trình duyệt. Một nút bấm không ăn mà không nói rõ vì sao thì người dùng
      // đọc thành hỏng. Thứ THẬT SỰ xung đột chỉ là job có thể ĐANG SỞ HỮU một trình duyệt.
      const job = daemonJobBusy();
      const busy = job === "web-pull" || job === "scan" || cliHoldsWrite();
      // NGƯỠNG TUỔI khác vòng nền có chủ đích: nền chạy khi KHÔNG AI NHÌN nên phải dè dặt (30 phút);
      // cú bấm là người đang ngồi đó nói "dọn đi", nên 5 phút — đủ để không cắt ngang một lượt dò
      // vừa mở, nhưng không bắt họ chờ nửa tiếng để dọn thứ họ đang nhìn thấy.
      // Ở WORKER: liệt kê tiến trình bằng execFileSync + quét thư mục tạm từng chặn daemon ~5 s (CPU profiler 25/09).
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
      // "Chấm than update" (2026-08-21): repo nào trong registry đang CŨ so với bộ chuẩn
      // hiện hành (file template thiếu / guard lỗi thời). CHỈ ĐO — hành động áp là việc của
      // agent/user bên repo đó. Cache 5': phép đo là vài trăm existsSync, rẻ nhưng không free,
      // và độ tươi từng phút không có giá trị với thứ đổi vài lần một tuần.
      const now = Date.now();
      // `fresh=1` sau khi vừa áp chuẩn cho một repo: đo lại ngay, không đợi hết 5′ cache.
      if (!harnessUpdCache || now - harnessUpdCache.at > 300_000 || u.searchParams.get("fresh") === "1") kickHarnessUpd();
      const measuring = !harnessUpdCache; // no repo measurement yet: the chip says so instead of claiming all is current
      // `appUpdate` là sự thật cấp MÁY (bản zemory này cũ hơn bản đã phát hành), KHÔNG cache theo
      // 5' của vòng repo: nó rẻ (đọc một file JSON nhỏ) và là thứ user cần thấy sớm nhất.
      kickRemoteVersionCheck();
      // Per-repo NEWLY-dead paths from the sweep's state (plan/21 §2.3) — one small JSON read, no scan, and
      // independent of the repo-std switch: the sweep runs regardless, so its verdict is shown regardless.
      let deadPaths: ReturnType<typeof deadPathsSummary> = [];
      // "Không kết luận được" đi kèm — chết mà không có bằng chứng từng sống (plan/21 §2.3b). Không đổi màu,
      // nhưng phải HIỆN: user 2026-09-17 *"cái nào không dò được thì phải báo không dò được"*.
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
        // Tự kiểm lại màn Tính năng theo chu kỳ (user 2026-09-09). Đi chung payload với các công tắc
        // tự động khác vì nó CÙNG loại: một việc chạy theo đồng hồ mà người dùng bật/tắt được.
        checksAuto: getChecksAuto(),
        // `realtime` = ý định; `realtimeWired` = SỰ THẬT (hook có trong settings của host
        // không). Phơi cả hai vì chúng lệch được: user sửa tay settings.json, hoặc cài trên
        // máy chưa có Claude Code. Chỉ hiện cờ config là hứa suông.
        realtime: getRealtime(), realtimeWired: hooksInstalled(),
        // Ngưỡng % context mà hook nhắc chốt sổ (kẹp [50,99] ở settings). Đi cùng công tắc
        // realtime vì lời nhắc là một phần của tính năng đó — UI chỉnh qua /set-context-warn.
        contextWarnPercent: getContextWarnPercent(),
        os: autostartStatus(), shortcut: desktopShortcutStatus(), shortcutPrompted: getShortcutPrompted(),
        // Có ĐANG chạy job nền không (embed/scan). Đo 2026-07-28: job embed nền ngốn
        // 4.592 s CPU làm MỌI endpoint chậm 2–9× mà giao diện không hề nói gì — phải mở
        // `Get-Process` mới thấy. Phơi ra đây để lần sau nhìn là biết.
        embedRunning: schedulerChildRunning(),
      });
    }
    if (p === "/set-shortcut") {
      // `menu`/`desk` = hai ô tick của hộp thoại lúc cài. Không nêu ⇒ CẢ HAI (công tắc trong ⚙
      // giữ nguyên hành vi cũ). `asked=1` đóng dấu "đã hỏi rồi" để lời mời lúc cài không lải nhải.
      const pick = { startMenu: u.searchParams.get("menu") !== "0", desktop: u.searchParams.get("desk") !== "0" };
      const st = setDesktopShortcut(u.searchParams.get("on") === "1", pick);
      if (u.searchParams.get("asked") === "1") setShortcutPrompted(true);
      return json(res, { ok: true, shortcut: st });
    }
    if (p === "/shortcut-asked") {
      // Người dùng đã THẤY lời mời (bấm Tạo, bấm Bỏ qua, hay đóng hộp) ⇒ thôi mời. "Đã hỏi"
      // KHÔNG phải "đã tạo": chọn không mà bị hỏi lại mỗi lần mở app là một kiểu phiền có thật.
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
      // `preempt`: đây là NGƯỜI bấm, không phải máy tự chạy ⇒ chuỗi bảo trì phải nhường
      // (user chốt 2026-08-28). Auto-sync của scheduler KHÔNG truyền cờ này — nó xếp hàng.
      const st = startSyncJob(() => invalidateDashboard(), { preempt: true });
      if (!st.running && st.ok === false) {
        // `yielding…` KHÔNG phải lỗi: chuỗi bảo trì đang rút lui và sync sẽ tự khởi động sau
        // vài giây. Trả `ok:true` để bề mặt hiện "đang chờ tới lượt" thay vì một câu đỏ cụt —
        // báo hỏng cho một việc đang chạy đúng kế hoạch là cách nhanh nhất làm người dùng bấm loạn.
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
    if (p.startsWith("/styles/") && p.endsWith(".css")) return serveFrontend(res, "styles", basename(p), "text/css; charset=utf-8");
    if (p === "/favicon.ico") return serveBinary(res, "assets", "favicon.ico");
    if (p === "/manifest.webmanifest") return serveBinary(res, "assets", "manifest.webmanifest");
    if (p.startsWith("/assets/")) return serveBinary(res, "assets", basename(p));
    // UI refactor (plan 15) — vỏ "AI Memory OS" 5 màn là app DUY NHẤT (phục vụ ở /
    // và /app). Cockpit cũ đã nghỉ hưu 2026-07-27: 18 file chuyển sang
    // attic/frontend-cockpit/, route /cockpit gỡ bỏ. Nó từng là đường lui trong lúc
    // chuyển đổi, nhưng giữ lâu thành nợ: cả bộ test UI vẫn neo vào nó nên UI thật
    // chạy nhiều vòng mà không có gate nào (nay là backend/test/app-ui.test.mjs).
    // Đường LẠ mà trông như API thì phải 404, KHÔNG rơi vào vỏ app.
    //
    // Trước đây mọi path không khớp đều trả 200 + HTML. Hệ quả đo được trong audit
    // 2026-08-02: phép quét bề mặt sống của tôi gọi `/scope-tree` (endpoint KHÔNG tồn tại —
    // dữ liệu đó nằm trong `/memory-status`) và nhận **200**, nên bảng kết quả báo "TẤT CẢ
    // 200" trong khi một mục là hư không. Client cũng chịu chung: gõ sai một chữ trong tên
    // endpoint thì nhận HTML rồi vỡ ở `JSON.parse`, với thông báo chẳng liên quan gì.
    // Chỉ hai đường được nhận vỏ app: `/` và `/app` — phần còn lại là thật hoặc là 404.
    if (p !== "/" && p !== "/app") {
      res.writeHead(404, { "content-type": "application/json; charset=utf-8" });
      return res.end(JSON.stringify({ error: "not found", path: p }));
    }
    // no-store: vỏ đọc thẳng từ đĩa mỗi request; thiếu nó thì cửa sổ WebView2 có thể
    // hiện trang cũ đã cache sau khi sửa + khởi động lại.
    res.writeHead(200, { "content-type": "text/html; charset=utf-8", "cache-control": "no-store" });
    res.end(readFileSync(join(FRONTEND_DIR, "pages", "app.html"), "utf8"));
  });

  // FIXED port so the UI always lives at one address (bookmarkable, and the
  // browser keeps its localStorage — a random port lost it every run). If it is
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
  // the token the host's `zemory` shows on POST /cli (util/cli-relay.ts) - written now, before any host command needs it
  if (RUNTIME === "docker") ensureCliToken();
  // the prompt hook's harness check walks a repo tree: in the daemon it runs in a worker thread, never on this loop (2026-11-09)
  deferHarnessCheck((here, notePath) => void harnessNoteInWorker(here, notePath));
  hookPool()?.warm(); // the hook workers start with the daemon, not on the first prompt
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
  // Mồi 3 check RẺ (FTS query · đọc docs · đọc skill — <1s mỗi cái) để cửa sổ đầu tiên mở ra
  // là pill sáng liền. CỐ Ý không mồi probe sâu (vector/rerank nạp model 8s+ — giữ thủ công).
  setTimeout(() => {
    // `templates` cũng RẺ (một lượt readdir) và là hàng NHẮC — mồi luôn để nó sáng ngay lượt mở
    // đầu, thay vì chờ ai đó bấm Kiểm mới biết có bộ mẫu chưa nối.
    for (const f of ["memory", "validate", "grill", "templates"]) {
      void runCheckOffLoop(f).then((r) => checkCache.set(`${f}|`, { at: Date.now(), r })).catch(() => {});
    }
  }, 1500);
  // Nhịp tim mỗi 30 s — thứ DUY NHẤT còn lại khi daemon bị giết cứng (xem daemon-log.ts).
  // `unref` để nó không giữ tiến trình sống thêm một nhịp nào.
  daemonHeartbeat();
  setInterval(() => { daemonHeartbeat(); void import("./jobs/run-watch.js").then((m) => m.runWatchTick()).catch(() => {}); void import("./jobs/session-watch.js").then((m) => m.sessionWatchTick()).catch(() => {}); }, 30_000).unref(); // + run and session watch
  // repos behind HS are measured (and synced, jobs/repo-autoupdate.ts) every 15 minutes with no window open too; the first
  // pass 3 minutes after boot, off the scheduler's starting beats
  setTimeout(kickHarnessUpd, 3 * 60_000).unref();
  setInterval(kickHarnessUpd, 15 * 60_000).unref();
  // Before the first link opens: a block a session receives is merged by the fast lane's child, never on this event loop.
  const blockSink = useFastLaneMerge(() => fastLane?.requestMerge());
  // GIỮ LIÊN KẾT — nhịp này chỉ canh SỔ (mọi máy đã ghép phải có một liên kết đang giữ, và không
  // máy nào ngoài sổ được giữ). Việc nối và nối lại nằm trong chính vòng của từng liên kết, nên
  // nhịp ở đây rẻ và không cần dày. Chạy ngay một lượt: chờ 30 giây đầu là 30 giây người dùng mở
  // app lên và thấy "chưa nối" mà không hiểu vì sao.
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
  // KÊNH MÁY-TỚI-MÁY: bắt đầu NGHE nếu người dùng đã bật (plan/24 §7 bước ④).
  // Mặc định TẮT ⇒ máy chưa bật thì dòng này không làm gì và không mở cổng nào.
  void refreshChannelServer();
  autoOpen(url);
  // System-tray presence (fail-open, HP điều 9): Open re-focuses the window, Quit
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
    // `stopTray` nay ĐỒNG BỘ: ta tự phóng tiến trình khay nên giết nó là tín hiệu OS, không còn
    // vòng IPC nào để chờ — và cũng không còn cửa cho icon ma. Vẫn giữ một nhịp ngắn trước khi
    // thoát để OS kịp thu hồi icon.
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
