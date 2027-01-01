// The app's own settings — small toggles the UI can flip and that every fresh CLI process reads. They live in
// `settings.db`, scope `app` (settings-store.ts; user 30/12: every setting in one place). Fail-open to defaults if
// missing/corrupt. The env var still wins as an explicit override.
//
// `config.json` was their home until 5.18.0. It is now a COPY written after every change, for the readers that cannot
// open a database: the guards generated into every repo, the installers, preflight-gate.mjs. What someone else writes there
// is still taken in.

import { join } from "node:path";
import { currentMemoryDir } from "../memory/db.js";
import { putSettings, settingsIn, type Home } from "./settings-store.js";
import { toLocalPath } from "../util/hostpath.js";

// Resolved per call (not a module const) so a `memory relocate` mid-process makes
// every subsequent write hits the config.json that moved with the data dir.
function configPath(): string {
  return join(currentMemoryDir(), "config.json");
}

/** A provenance lane selector. Fields left undefined act as wildcards, so
 *  `{origin:'web'}` matches every web session and `{origin:'local',host:'X',
 *  source:'codex'}` matches exactly one agent on one machine. Used to EXCLUDE
 *  "shared" lanes from sync/recall without deleting anything. */
export interface ScopeLane {
  origin?: string;
  host?: string;
  source?: string;
  /** v24 — the ACCOUNT SLOT of a web source. Conversations belong to an ACCOUNT rather than to a platform, so
   *  one platform can hold several child lanes; without this dimension a per-account tick box filters
   *  nothing (user asked for it 2026-08-28). NULL in the store (an older session) => the lane is unknown. */
  account?: string;
}

interface ZConfig {
  hybrid?: boolean;
  rerank?: boolean;
  scope?: boolean;
  drive?: string;
  /** UI language: 'vi' (default) | 'en'. */
  lang?: string;
  scopeExclude?: ScopeLane[];
  /** UI UI layout (panel sizes / resize positions) — persisted so a reopen
   *  restores exactly what the user dragged (localStorage resets per random port). */
  ui?: Record<string, unknown>;
  /** The window frame of the last run: position · size · whether it was maximised.
   *  Reopening must land in the SAME place - opened full means full next time, left in a corner means that corner next time
   *  (user settled 2026-09-17). Kept here, not in localStorage: when the daemon port changes
   *  localStorage is lost, and the window frame is something people set once and want left alone. */
  windowBox?: { x: number; y: number; w: number; h: number; max: boolean };
  /** Whether the Drive channel is on or off. SEPARATE from `drive` (the path) so turning the channel off does not lose the path. */
  driveOn?: boolean;
  /** Start zemory when the OS starts (plan 14 §6.B). Default false. */
  autostart?: boolean;
  /** Auto-sync the memory via the Drive bundle when data drifts (plan 14 §3b).
   *  Default false — it moves data off the machine, so it stays opt-in. */
  autosync?: boolean;
  /** The daemon syncs every linked repo behind HS by itself (jobs/repo-autoupdate.ts); default on (user 24/11). */
  autoRepoUpdate?: boolean;
  /** Idle background scheduler (scan → embed → digest) while the daemon runs
   *  (plan 14 §6.B). Default true — this is the "it just keeps itself current" bit. */
  scheduler?: boolean;
  /** % of the context window at which the hook reminds to close the books. Default 95, clamped to [50,99]. */
  contextWarnPercent?: number;
  /** Realtime capture: load the session into GM after EVERY reply (the host's Stop hook).
   *  Default true - this is the MAIN loading path; the scheduler is only the safety net. */
  realtime?: boolean;
  /** How DEEP a cross-machine sync carries (plan 08 §7). "lean" = source rows
   *  only (default, ~74% smaller); "full" = whole-DB snapshot incl. derived
   *  layers (disaster-restore copy). */
  syncLevel?: SyncLevel;
  /** L3: carry attachment blobs in the sync bundle (default OFF - see getSyncAttachments). */
  syncAttachments?: boolean;
  /** Whether the update chip CHECKS that the other repos of the registry still match the standard (default yes). Off ⇒ the chip only reports
   *  a new zemory build on the shared channel - for a machine that uses zemory as memory only, not to manage repo standards (user 2026-08-29). */
  repoStdCheck?: boolean;
  /** plan/21 §5.7 — watch dead paths across linked repos (row · chip · badge · daemon sweep). Default ON. */
  pathsWatch?: boolean;
  /** plan/45 §10 - the Chat page writes straight into the live sessions (default). Off ⇒ by letters, as before. */
  chatLive?: boolean;
  /** plan/45 §6f - where a session opens that an agent opens in another repo: a terminal window (default) or hidden, on the Chat page. */
  agentOpens?: AgentOpens;
  /** Whether the person was ASKED about the shortcuts (Start Menu + Desktop) at install. It only means "asked", NOT
   *  "created" - asked and answered NO is still never asked again. This flag is the only thing that keeps
   *  the install offer from turning into a nagging reminder. */
  shortcutPrompted?: boolean;
  /** plan/24 §5 - peer-to-peer channel. RECEIVE over the p2p channel; can be on together with Drive. Default OFF. */
  p2pEnabled?: boolean;
  /** plan/24 §5 - the WRITE target, exactly ONE at a time (two writers broke the store twice, constitution article 11). */
  syncTransport?: "drive" | "p2p";
  /**
   * plan/24 §5 - device IDs of the paired machines. Empty ⇒ receive from nobody.
   *
   * 🔄 **Raised to a RECORD 2026-09-23** (`plan/24 §9.2`): each pair also carries the sync DIRECTION
   * of the folder mirror layer. Both forms are read - a bare string is a pair from the earlier build, read as
   * `two-way` (the default). Keeping both forms readable is what makes `p2pPeers` NOT a
   * migration: an old config runs unchanged, and `getP2pPeers()` still returns the same list of IDs as
   * before, so its 15 callers change not one word.
   */
  p2pPeers?: Array<string | PeerRecord>;
  p2pPeerAddrs?: Record<string, string[]>;
  /** plan/24 §9 - the LATEST link to each machine: `{ at, via, ok }`. See getPeerLastSync. */
  p2pPeerLastSync?: Record<string, { at?: string; via?: string; ok?: boolean; error?: string }>;
  /** Names of the paired machines by fingerprint - see `getPeerNames`. */
  p2pPeerNames?: Record<string, string>;
  /** 02-61 Do 6 — xem getMainMachine. */
  mainMachine?: string;
  /** plan/24 §5 - the port the channel layer listens on. */
  p2pPort?: number;
  /** plan/24 §9.6b - approve the two-way queue automatically - see getMirrorAuto. */
  mirrorAuto?: { mode?: string; machine?: string };
  /** The auto-sync schedule - see getAutosyncSchedule. */
  autosyncSchedule?: { mode?: string; everyMin?: number; times?: string[] };
  /** Re-run the Features screen checks on a schedule - see getChecksAuto. */
  checksAuto?: { on?: boolean; everyMin?: number };
  /** "Unlinked" roots the person said to SKIP (kept off the pick list). Only a filter of that list -
   *  the sessions stay in the store, still recalled and synced. Restorable from the "Skipped" group (user settled 2026-08-29). */
  ignoredRoots?: string[];
  /** Time of the last auto-sync (ms epoch) - see getAutosyncLastAt. */
  autosyncLastAt?: number;
  /** Time of the last CHANNEL RECONCILE round (ms epoch) - see getVecReconcileLastAt. */
  vecReconcileLastAt?: number;
  /** Time of the auto-sync round RUNNING now (ms epoch), cleared when it has an outcome - see getAutosyncRunAt. */
  autosyncRunAt?: number | null;
  /** Outcome of the LATEST auto-sync round - see getAutosyncLastResult. */
  autosyncLastResult?: { at: string; ok: boolean; kind?: string; detail?: string };
  /** The latest sign-in check of each web platform - see getWebAuth. */
  webAuth?: Record<string, { ok: boolean; at: string; who?: string }>;
  /**
   * Outcome of the latest PULL of each web lane - see getWebPull.
   *
   * Separate from `webAuth` because these are two different facts: *"is the sign-in still alive"* and
   * *"how did the last pull go"*. Merged, **never ran** cannot be told from
   * **ran and broke** - and those are exactly the two things the person needs to read differently.
   */
  webPull?: Record<string, { at: string; ok: boolean; status: string; pulled?: number; error?: string }>;
  /** Names of the tools whose `tool_use` messages ARE embedded as vectors - see getEmbedTools. */
  embedTools?: string[];
  /** Embedding paused on this machine — see getEmbedPaused. */
  embedPaused?: { reason: string; at: string };
  /** Search-query dtype on this machine, apart from the index's (see getQueryDtype). */
  queryDtype?: string;
  /** The root of this machine's data tree (Struc_Disk_Data), as the host names it — see getTreeRoot. */
  treeRoot?: string;
}

/**
 * The root of this machine's data tree (Struc_Disk_Data §Tree root): a drive root (`D:\`), a folder, or a cloud folder
 * such as `%OneDrive%\` when the owner keeps everything there. The slots below the root are the same everywhere; only the
 * root is per machine. Empty = not declared, and `conform --layout` then needs the root on the command line.
 * The host's path is kept; readers translate it at their own door (the container sees it through the data-root mount).
 */
export function getTreeRoot(): string {
  return getTreeRoots()[0] ?? "";
}

/**
 * Every root of this machine's tree: a machine whose tree spans several drives declares each (`D:\;F:\;H:\` -
 * Struc_Disk_Data §One logical tree: every storage place holds the whole tree). PC 01/12: one root per machine left F:\
 * and H:\ unjudged. `;` separates, as in PATH; the layout door reads the same key.
 */
export function getTreeRoots(): string[] {
  const v = read().treeRoot;
  return typeof v === "string" ? splitRoots(v) : [];
}

export function splitRoots(v: string): string[] {
  return [...new Set(v.split(";").map((s) => s.trim()).filter(Boolean))];
}

export function setTreeRoot(path: string | string[]): void {
  const c = read();
  const roots = Array.isArray(path) ? path.flatMap(splitRoots) : splitRoots(path);
  if (roots.length) c.treeRoot = roots.join(";");
  else delete c.treeRoot;
  write(c);
}

/**
 * Which TOOL messages get vectors BY DEFAULT - this scope is a MEASURED result, not a
 * guess: it covers 14/14 `tool_use` labels of the corpus and took that layer from **0% to 21%@10**
 * (`06_CHANGES [2026-08-11f]`). The other tools (`Read` · `Grep` · `TodoWrite` · `Glob`…)
 * stay out ON PURPOSE: 29% of that layer is under 200 characters - paths, patterns, arguments - literal
 * tokens that FTS word matching finds better; embedding a path into 768 dimensions means almost nothing
 * (`plan/17 §3.2`). Adding them is ~19,600 messages ≈ hours of machine time for the cheapest part.
 */
export const EMBED_TOOLS_DEFAULT = ["Edit", "Write", "Bash", "PowerShell", "Artifact"];

/** Cross-machine sync depth (plan 08 §7).
 *  • "lean" — source rows only (sessions/messages/known_stores); the receiver
 *    rebuilds FTS + re-embeds. This is the default and the lean bundle (~74%
 *    smaller). Maps to the "rows" bundle payload.
 *  • "full" — a byte-for-byte snapshot of the whole DB (ships every derived
 *    layer). A disaster-restore copy; much larger. Maps to the "full" payload. */
export type SyncLevel = "lean" | "full";

export const APP: Home = { scope: "app", copy: configPath };

/** What the last `read()` gave, as text: `write()` sends only the keys its caller changed, so two processes setting two keys lose neither. */
let base = new Map<string, string>();

function read(): ZConfig {
  const c = settingsIn(APP);
  base = new Map(Object.entries(c).map(([k, v]) => [k, JSON.stringify(v)]));
  return c as ZConfig;
}

function write(c: ZConfig): void {
  const next = c as Record<string, unknown>;
  const changed = [...new Set([...base.keys(), ...Object.keys(next)])].filter((k) => JSON.stringify(next[k]) !== base.get(k));
  if (changed.length) putSettings(APP, Object.fromEntries(changed.map((k) => [k, next[k]])));
}

export type AgentOpens = "terminal" | "zemory";
/** An on/off setting: what it is when nobody ever set it, and how it is saved. */
type Flag = "syncAttachments" | "repoStdCheck" | "pathsWatch" | "shortcutPrompted" | "chatLive" | "autostart" | "autoRepoUpdate" | "autosync" | "realtime" | "scheduler";
const flag = (key: Flag, first: boolean): boolean => read()[key] ?? first;
const setFlag = (key: Flag, on: boolean): void => write({ ...read(), [key]: on });

/**
 * The tool-layer embed scope - KEPT IN CONFIG, not in an environment variable.
 *
 * 🔴 Why it had to change (measured 2026-08-12): this scope used to live ONLY in `ZEMORY_EMBED_TOOLS`, so
 * it died with the terminal window the command was typed in. The 11/08 job ran with that variable and covered 100%; but
 * the daemon + scheduler + hook run WITHOUT it ⇒ every tool message made after that was picked up by nobody.
 * The leak rate measured: **72 messages at 10:00 → 146 at 11:30 ≈ 50 messages/hour** drifting out of the vector
 * layer. And because `vectorRemaining()` counts with THIS same filter, they showed up in no
 * number at all - `/memory-status` still said `remaining 0`. A layer shrinking by itself with no gate
 * crying out, exactly the silent breakage `02_RULES` forbids.
 *
 * In config EVERY process can read it: set once and the scheduler takes care of it from then on.
 * The environment variable STILL wins when present (a one-off trial path, not written to config).
 */
export function getEmbedTools(): string[] {
  const v = read().embedTools;
  return Array.isArray(v) ? v : EMBED_TOOLS_DEFAULT;
}

export function setEmbedTools(names: string[]): void {
  const c = read();
  c.embedTools = names;
  write(c);
}

/**
 * Embedding paused on THIS machine (`zemory memory embed --pause <reason>` / `--resume`). While set, no path embeds:
 * the fast lane, the maintain chain and `memory embed` all stop at `embedPending`. Messages still sync without vectors -
 * the send lane never waits for a vector - so the other machine keeps receiving everything.
 *
 * Why it exists: an index being replaced (one machine moved to a new profile, this one still on the old) makes every
 * vector this machine writes a vector the other refuses and this one drops at the swap. Stopping the old model is the
 * only way to stop that waste; turning the channel off would stop the messages too.
 */
export function getEmbedPaused(): { reason: string; at: string } | null {
  const v = read().embedPaused;
  return v && typeof v.reason === "string" ? v : null;
}

export function setEmbedPaused(reason: string | null): void {
  const c = read();
  if (reason) c.embedPaused = { reason, at: new Date().toISOString() };
  else delete c.embedPaused;
  write(c);
}

/**
 * Dtype for SEARCH QUERIES on THIS machine, apart from the index's dtype (`zemory memory embed --query-dtype q4|off`).
 * Null = the query uses the index's dtype (the default everywhere).
 *
 * Why it exists (2026-11-18): the shared index is Gemma 2 fp32 - the home PC embeds it - and the laptop runs in a 2 GB WSL
 * VM where the fp32 model (954 MB peak) chokes it. Measured on 40 real queries against 240 GM messages: q4 queries over
 * fp32 documents MRR 0.552 vs fp32 over fp32 0.557, #1 18/40 both, top-10 28 vs 29/40, at 522 MB peak. The laptop stops
 * embedding documents (the PC does, vectors arrive in packages) and only encodes its queries in q4.
 */
export function getQueryDtype(): string | null {
  const v = read().queryDtype;
  return typeof v === "string" && v ? v : null;
}

export function setQueryDtype(dtype: string | null): void {
  const c = read();
  if (dtype) c.queryDtype = dtype;
  else delete c.queryDtype;
  write(c);
}

/** The window frame of the last run - `null` means never saved (first run). */
export function getWindowBox(): { x: number; y: number; w: number; h: number; max: boolean } | null {
  const b = read().windowBox;
  if (!b || typeof b.w !== "number" || typeof b.h !== "number") return null;
  // A senseless frame (a window minimised to nothing, or junk numbers) counts as NONE - better to open the default
  // than a 1×1 window the person cannot find.
  if (b.w < 320 || b.h < 240) return null;
  return { x: Math.round(b.x), y: Math.round(b.y), w: Math.round(b.w), h: Math.round(b.h), max: !!b.max };
}

export function setWindowBox(b: { x: number; y: number; w: number; h: number; max: boolean }): void {
  const c = read();
  c.windowBox = { x: Math.round(b.x), y: Math.round(b.y), w: Math.round(b.w), h: Math.round(b.h), max: !!b.max };
  write(c);
}

/** Hybrid recall on? Default true (benchmark gate passed). */
export function getHybridSetting(): boolean {
  return read().hybrid ?? true;
}

export function setHybridSetting(on: boolean): void {
  const c = read();
  c.hybrid = on;
  write(c);
}

/**
 * Cross-encoder rerank on? **OFF BY DEFAULT** - `plan/05 §4.E` settled rerank as *opt-in*, turned on
 * by the UI button / `ZEMORY_RERANK=1` / `--rerank`; and constitution article 12 forbids turning on by default a layer that has not
 * passed a net-win gate.
 *
 * This function used to return `?? true` because "UI defaults all filters on" - the cost measured
 * 2026-07-28 on the real corpus: **rerank=false 4,616 ms · rerank=true 29,304 ms (6.3×)**.
 * The 07-26 round caught the right symptom but only patched the VALUE in `config.json`; when that file was
 * empty the default turned it on again and recall went back to 23–29 s. The right place to fix it is here.
 */
export function getRerankSetting(): boolean {
  return read().rerank === true;
}

export function setRerankSetting(on: boolean): void {
  const c = read();
  c.rerank = on;
  write(c);
}

/** Recall scope = all projects? Default true (memory is global); persisted. */
export function getScopeSetting(): boolean {
  return read().scope ?? true;
}

// `setScopeSetting` REMOVED 2026-09-09 (audit face ③): not one caller, tests included. It lost its
// caller when the `/set-scope` route was deleted in 2.15.1 (the FE uses `/set-scope-exclude`); since then the `scope` flag is
// only READ (`getScopeSetting` → the `/memory-status` payload). Keeping a setter nobody can reach is
// keeping a false promise: the code reads as if this flag can be set, when in fact there is no way to set it.

/** Start-with-OS toggle (the config flag; the actual OS hook is in autostart.ts). */
export function getAutostart(): boolean {
  return read().autostart ?? false;
}
export function setAutostartSetting(on: boolean): void {
  setFlag("autostart", on);
}

/** Auto-sync the memory via Drive when data drifts (plan 14 §3b). Opt-in. */
export function getAutoRepoUpdate(): boolean {
  return read().autoRepoUpdate !== false;
}
export function setAutoRepoUpdate(on: boolean): void {
  setFlag("autoRepoUpdate", on);
}
export function getAutosync(): boolean {
  return read().autosync ?? false;
}
export function setAutosyncSetting(on: boolean): void {
  setFlag("autosync", on);
}

/**
 * Realtime capture - load the session into GM after EVERY reply (Stop hook), instead of waiting for the background beat.
 *
 * On BY DEFAULT (2026-08-02: every message goes up by itself). Cheaper than
 * polling, not dearer: the hook pays by WORK (no message = 0 runs, a message = <1 s
 * for ONE file), while a 10' beat pays by TIME (6 scans/hour even on an idle machine, 1.8–7 s each).
 * This flag is only the user's INTENT; what really does the work is the hook in the host's settings, so
 * `setRealtimeSetting` must carry install/uninstall with it (see ui.ts `/set-realtime`).
 */
export function getRealtime(): boolean {
  return read().realtime ?? true;
}
export function setRealtimeSetting(on: boolean): void {
  setFlag("realtime", on);
}

/** Idle background scheduler (scan/embed/digest). Default ON. */
export function getScheduler(): boolean {
  return read().scheduler ?? true;
}
export function setSchedulerSetting(on: boolean): void {
  setFlag("scheduler", on);
}

/** Default context warning threshold (%). See `getContextWarnPercent`. */
const CONTEXT_WARN_PERCENT_DEFAULT = 95;

/**
 * The % of the context window at which the `UserPromptSubmit` hook closes the books + reminds ONCE.
 *
 * This used to be the constant `WARN_AT_PERCENT` buried in `capture-hook.ts`, on the grounds that "nobody asked for it,
 * so do not expose it". Exposed now because one threshold does NOT suit every window: at 200k, 95%
 * leaves ~10k tokens to wrap up, at 1M 95% leaves 50k - and at 200k, 95% may already be too late.
 * Clamped to [50, 99]: under 50 it reminds all day (noise, then ignored), from 100
 * up it is never in time.
 */
export function getContextWarnPercent(): number {
  const raw = read().contextWarnPercent;
  if (typeof raw !== "number" || !Number.isFinite(raw)) return CONTEXT_WARN_PERCENT_DEFAULT;
  return Math.min(99, Math.max(50, Math.round(raw)));
}
export function setContextWarnPercent(percent: number): void {
  const c = read();
  c.contextWarnPercent = Math.min(99, Math.max(50, Math.round(percent)));
  write(c);
}

/** Cross-machine sync depth (plan 08 §7). Default "lean" (the ~74%-smaller
 *  rows bundle); "full" ships the whole-DB snapshot for disaster restore. */
export function getSyncLevel(): SyncLevel {
  return read().syncLevel === "full" ? "full" : "lean";
}
export function setSyncLevel(level: SyncLevel): void {
  const c = read();
  c.syncLevel = level === "full" ? "full" : "lean";
  write(c);
}

/**
 * L3 (plan 08 §7 step ③) - whether IMAGES/FILES attached are carried in the sync bundle.
 *
 * OFF BY DEFAULT, on purpose: the lean bundle has just been cut by −74%, dropping 54 MB of blobs in erases most
 * of that gain. So this is a per-machine SWITCH (2026-07-28: a check box says whether to take them, like the other settings) - a machine that needs
 * images across machines turns it on itself.
 */
export function getSyncAttachments(): boolean {
  return flag("syncAttachments", false);
}
export function setSyncAttachments(on: boolean): void {
  setFlag("syncAttachments", on);
}

/**
 * The auto-sync SCHEDULE (user settled 2026-08-29: ⚙ on the Auto-sync panel → a picker). Two kinds, one at a time:
 *  · `interval` - after every `everyMin` minutes (default 30 = the old behaviour, nothing changes until set);
 *  · `times` - at the times of day listed (`"12:00"` · `"18:00"`, machine time), each fires once a day.
 * The "Sync now" button is not bound by this schedule.
 */
export interface AutosyncSchedule {
  mode: "interval" | "times";
  everyMin: number;
  times: string[];
}
export function getAutosyncSchedule(): AutosyncSchedule {
  const s = read().autosyncSchedule;
  const everyMin = Number(s?.everyMin);
  return {
    mode: s?.mode === "times" ? "times" : "interval",
    everyMin: Number.isFinite(everyMin) && everyMin >= 5 ? Math.round(everyMin) : 30,
    times: Array.isArray(s?.times) ? s.times.filter((t) => /^\d{2}:\d{2}$/.test(String(t))).slice(0, 12) : [],
  };
}
export function setAutosyncSchedule(v: Partial<AutosyncSchedule>): void {
  const c = read();
  c.autosyncSchedule = { ...getAutosyncSchedule(), ...v };
  write(c);
}

/**
 * RE-RUN the Features screen checks (user 2026-09-09). Off by default, on the same grounds as
 * autostart/autosync: running things by the clock must be a conscious choice, not a default.
 * `everyMin` clamped to [5, 1440] - under 5 minutes is knocking on the daemon for nothing (the `/check` result is already cached
 * for 10 minutes on the daemon side), over a day it is no longer "periodic".
 */
export interface ChecksAuto {
  on: boolean;
  everyMin: number;
}
export function getChecksAuto(): ChecksAuto {
  const s = read().checksAuto;
  const everyMin = Number(s?.everyMin);
  return {
    on: s?.on === true,
    everyMin: Number.isFinite(everyMin) ? Math.min(1440, Math.max(5, Math.round(everyMin))) : 30,
  };
}
export function setChecksAuto(v: Partial<ChecksAuto>): void {
  const c = read();
  c.checksAuto = { ...getChecksAuto(), ...v };
  write(c);
}

/** Time of the last AUTO sync - KEPT ON DISK, not a variable in the process (measured 2026-08-29: the daemon restarted 28 times
 *  that day, each time the sync clock went back to 0 and yielded to embed ⇒ 8 hours without one auto sync, 5,896 messages not pushed). */
export function getAutosyncLastAt(): number | null {
  const v = read().autosyncLastAt;
  return typeof v === "number" && Number.isFinite(v) ? v : null;
}
export function setAutosyncLastAt(ms: number): void {
  const c = read();
  c.autosyncLastAt = ms;
  write(c);
}

/**
 * Time of the last CHANNEL RECONCILE round - rebuild the shared store into a temp store, then compare the vectors (`vectors-catchup`).
 *
 * Why it needs its OWN time, not the one of `autosyncLastAt`: the two jobs answer two different
 * questions. The sync round asks THE LEDGER (`vec_shipped`) *"have I sent this yet"*; the reconcile asks
 * THE CHANNEL ITSELF *"is this really on it"*. The ledger was **seeded** with every vector there was
 * at the schema v23 upgrade, so it is structurally blind to a gap from BEFORE that point (`plan/08 §8b`) - meaning
 * the sync path will NEVER find it by itself, however many rounds it runs.
 * KEPT ON DISK, not a variable in the process: the daemon restarts dozens of times a day (measured
 * 2026-08-29: 28 times), an in-RAM time would go to 0 every time and turn a 7-day beat into "every start".
 */
export function getVecReconcileLastAt(): number | null {
  const v = read().vecReconcileLastAt;
  return typeof v === "number" && Number.isFinite(v) ? v : null;
}
export function setVecReconcileLastAt(ms: number): void {
  const c = read();
  c.vecReconcileLastAt = ms;
  write(c);
}

/**
 * Time of the auto-sync round RUNNING now - set when the job starts, cleared when it has an outcome.
 *
 * Still there when the daemon starts = that round died WITHOUT a word (the outcome callback lives
 * in the daemon process, the daemon dies and it dies with it). Measured 2026-08-30: of the 11 auto syncs since
 * the outcome log existed (27/08), **7 were SILENT** - no OK, no FAIL, only a "starting" line
 * and then nothing, because the next restart cut it off. It must be KEPT ON DISK to say so in the next session.
 */
export function getAutosyncRunAt(): number | null {
  const v = read().autosyncRunAt;
  return typeof v === "number" && Number.isFinite(v) ? v : null;
}
export function setAutosyncRunAt(ms: number | null): void {
  const c = read();
  c.autosyncRunAt = ms;
  write(c);
}

/**
 * Outcome of the LATEST auto-sync round - so the UI can read it, not only `daemon.log`.
 *
 * Why it is KEPT ON DISK (2026-08-30: a break at Drive is still reported, because the user reads only the figures and the dashboard): the outcome
 * used to go only into the log, and
 * the person does not read the log - they look at the Drive Sync card. A failed round (Drive flaky · cut by a
 * restart) was shown nowhere ⇒ the dashboard showed OLD numbers as if all were fine. `kind`:
 * `"fail"` = ran to the end and broke · `"interrupted"` = died without a word (found when the daemon comes up).
 */
export function getAutosyncLastResult(): { at: string; ok: boolean; kind?: string; detail?: string } | null {
  const v = read().autosyncLastResult;
  return v && typeof v.at === "string" && typeof v.ok === "boolean" ? v : null;
}
export function setAutosyncLastResult(v: { ok: boolean; kind?: string; detail?: string }): void {
  const c = read();
  c.autosyncLastResult = { at: new Date().toISOString(), ...v };
  write(c);
}

export function getIgnoredRoots(): string[] {
  const v = read().ignoredRoots;
  return Array.isArray(v) ? v.filter((x) => typeof x === "string" && x) : [];
}
/** Add/remove a root from the skip list - compared case-insensitively (Windows paths). */
export function setIgnoredRoot(root: string, on: boolean): string[] {
  const c = read();
  const cur = getIgnoredRoots().filter((r) => r.toLowerCase() !== root.toLowerCase());
  c.ignoredRoots = on ? [...cur, root] : cur;
  write(c);
  return c.ignoredRoots;
}

export function getRepoStdCheck(): boolean {
  return flag("repoStdCheck", true);
}
export function setRepoStdCheck(on: boolean): void {
  setFlag("repoStdCheck", on);
}

/** Dead-path watch (plan/21 §5.7). OFF ⇒ the Features row says Off, /harness-updates carries no deadPaths (chip + badge
 *  go quiet), the daemon skips the `paths` sweep. The CLI (`paths check|sweep|fix`) still runs — typing it is intent. */
export function getPathsWatch(): boolean {
  return flag("pathsWatch", true);
}
export function setPathsWatch(on: boolean): void {
  setFlag("pathsWatch", on);
}
/** The Chat page writes into the live sessions (plan/45 §6c); off ⇒ letters. ZEMORY_CHAT=0 turns it off for one run. */
export function getChatLive(): boolean {
  return process.env.ZEMORY_CHAT !== "0" && flag("chatLive", true);
}
export function setChatLive(on: boolean): void {
  setFlag("chatLive", on);
}

/** Where an agent opens a session of another repo (plan/45 §6f). A value nobody knows counts as the default. */
export const getAgentOpens = (): AgentOpens => (read().agentOpens === "zemory" ? "zemory" : "terminal");
export function setAgentOpens(to: AgentOpens): void {
  write({ ...read(), agentOpens: to });
}

/** Whether the shortcuts were asked about at install (see `shortcutPrompted`). Default NOT YET. */
export function getShortcutPrompted(): boolean {
  return flag("shortcutPrompted", false);
}
export function setShortcutPrompted(on: boolean): void {
  setFlag("shortcutPrompted", on);
}

/**
 * THE MACHINE-TO-MACHINE CHANNEL (plan/24 §5). **OFF** by default - turning it on is a conscious choice of
 * each machine, and off means everything runs exactly as today (Drive unchanged).
 *
 * 🔴 Two SEPARATE notions, never merge them into one switch:
 *   · `p2pEnabled`   = whether to RECEIVE over the machine-to-machine channel  → can be on TOGETHER with Drive.
 *   · `syncTransport` = where to SEND, **exactly ONE target** at a time.
 * Two writers broke the store TWICE (constitution article 11, plan/22 §0); a tick box
 * read as "turn on one more channel" is exactly how people get this wrong.
 */
export function getP2pEnabled(): boolean {
  return read().p2pEnabled === true;
}
export function setP2pEnabled(on: boolean): void {
  const c = read();
  c.p2pEnabled = on;
  write(c);
}
/** The current WRITE target. `drive` is the default and the path that has run all along. */
export function getSyncTransport(): "drive" | "p2p" {
  return read().syncTransport === "p2p" ? "p2p" : "drive";
}
export function setSyncTransport(t: "drive" | "p2p"): void {
  const c = read();
  c.syncTransport = t;
  write(c);
}
/** Paired machines (device IDs). Empty ⇒ receive from nobody - never open by default. */
export function getP2pPeers(): string[] {
  return readPeerRecords().map((r) => r.id);
}
export function setP2pPeers(peers: string[]): void {
  const c = read();
  // 🔴 WIPING THE MACHINE LIST is IRREVERSIBLE for the person: losing the pairing means
  // no machine can call in any more, and nothing on the surface says why. It happened TWICE
  // (23/09 and 24/09) and the ledger says flatly *"writer not found"* - because that write was SILENT.
  //
  // Not FORBIDDEN (removing the last machine is legitimate), but it must leave a TRACE with the call
  // stack. Next time the list is empty the culprit is named in the log instead of a session hunting for it.
  const before = readPeerRecords().length;
  if (before > 0 && peers.filter((p) => p.trim()).length === 0) {
    console.error(
      `zemory: the list of paired machines is being EMPTIED (${before} machines) - if nobody meant this, here is where to look:
` +
        (new Error("stack").stack ?? "(no call stack)"),
    );
  }
  // Keep the direction already set for a machine still on the list - an old record must not drop just because
  // an earlier caller only knows how to pass an array of IDs. This is the other half of backward compatibility:
  // reading the old form is not enough, the new form's part must SURVIVE when the old path writes over it.
  const known = new Map(readPeerRecords().map((r) => [normPeerId(r.id), r]));
  const seen = new Set<string>();
  const out: Array<string | PeerRecord> = [];
  for (const raw of peers) {
    const id = raw.trim();
    if (!id) continue;
    const key = normPeerId(id);
    if (seen.has(key)) continue;
    seen.add(key);
    const prev = known.get(key);
    out.push(prev && (prev.direction === "one-way" || prev.origin) ? { ...prev, id } : id);
  }
  c.p2pPeers = out;
  write(c);
}

/**
 * The sync DIRECTION of the folder mirror layer, PER PAIR (`plan/24 §9.2`).
 *
 * `two-way` (default) - both sides push, the classification rules + approval queue apply.
 * `one-way` - `source` is the SOURCE machine; the other side only reads, receives and applies straight, never pushes back
 * and has no queue (nothing to contend for).
 */
export type PeerDirection = "two-way" | "one-way";
export interface PeerRecord {
  id: string;
  direction?: PeerDirection;
  /** Device ID of the SOURCE machine. Means something only when `direction === "one-way"`. */
  source?: string;
  /**
   * Device ID of the ORIGIN machine when `two-way`: both sides still push and still approve, but a blocked file SUGGESTS keeping the copy
   * of this machine, and the queue has a keep-origin button for every file (13/10: whichever side is the origin keeps its copy).
   */
  origin?: string;
}

/** Compare device IDs without dashes, case-insensitively - the same `sameDeviceId` as the channel layer. */
const normPeerId = (s: string): string => s.replace(/-/g, "").toUpperCase();

function readPeerRecords(): PeerRecord[] {
  const v = read().p2pPeers;
  if (!Array.isArray(v)) return [];
  const out: PeerRecord[] = [];
  for (const x of v) {
    if (typeof x === "string") {
      if (x.trim()) out.push({ id: x.trim() });
    } else if (x && typeof x === "object" && typeof x.id === "string" && x.id.trim()) {
      out.push({ id: x.id.trim(), direction: x.direction, source: x.source, ...(typeof x.origin === "string" && x.origin ? { origin: x.origin } : {}) });
    }
  }
  return out;
}

/**
 * The LATEST link to each machine - what the surface needs to say *"linked"* instead of *"unknown"*.
 *
 * 🔴 Why it is KEPT, not derived from the discovery layer: the machine card used to read ONLY LAN discovery, so
 * two machines on different networks forever showed *"not found"* - even while files were moving over the relay
 * at that very moment. The surface said the opposite of the truth, exactly the *empty shell* that `app-design §F3`
 * forbids. LAN discovery answers *"is it seen on the local network"*; it does NOT answer *"can it be reached"*.
 *
 * Kept in config, not in the daemon's RAM: people restart the app all the time, and losing the
 * state puts the card back to *"unknown"* just as they open the app to look.
 */
/**
 * NAMES of the paired machines, by fingerprint - what the machine card prints instead of a piece of fingerprint.
 *
 * Names only come from LAN discovery (and from `hello` in the new build); over the relay there is none ⇒ they must be REMEMBERED. Without that
 * two machines on different networks see each other as `SGEKJ2R3-A6KS7XNZ…` (25/09: the machine's name is shown, not its long id).
 * A name is a string ANOTHER machine sends ⇒ the writer filters characters + cuts it short.
 */
export function getPeerNames(): Record<string, string> {
  const v = read().p2pPeerNames;
  return v && typeof v === "object" ? v : {};
}
export function setPeerName(peerId: string, name: string): void {
  const id = peerId.trim();
  const nm = name.replace(/[^\w.-]/g, "").slice(0, 40);
  if (!id || !nm) return;
  const c = read();
  if (c.p2pPeerNames?.[id] === nm) return; // unchanged ⇒ not written - LAN discovery reports every 30 s
  c.p2pPeerNames = { ...(c.p2pPeerNames ?? {}), [id]: nm };
  write(c);
}

/** The requester's main machine (02-61 Do 6): on the OTHER machines, a letter from it that quotes the requester's own words
 *  verbatim counts as their word in the session. Empty = none declared (every letter is only another agent's word). */
export function getMainMachine(): string {
  const v = read().mainMachine;
  return typeof v === "string" ? v.trim() : "";
}
export function setMainMachine(host: string): void {
  const c = read();
  const h = host.replace(/[^\w.-]/g, "").slice(0, 64);
  if (h) c.mainMachine = h;
  else delete c.mainMachine;
  write(c);
}
export function getPeerLastSync(): Record<string, { at?: string; via?: string; ok?: boolean; error?: string }> {
  const v = read().p2pPeerLastSync;
  return v && typeof v === "object" ? v : {};
}
export function setPeerLastSync(peerId: string, info: { at: string; via: string; ok: boolean; error?: string }): void {
  const id = peerId.trim();
  if (!id) return; // no identity ⇒ nothing written - do not spawn a "(unknown)" row
  const c = read();
  c.p2pPeerLastSync = { ...(c.p2pPeerLastSync ?? {}), [id]: info };
  write(c);
}

/**
 * plan/24 §9.6b — how THIS machine settles the two-way review queue without asking:
 *   · `ask`    every item waits for a click (the default — the old behaviour);
 *   · `author` the machine that made the change wins; both changed the same lines ⇒ the EARLIER edit wins and the later
 *              one is stashed on the machine that wrote it; no way to tell which was earlier ⇒ ask;
 *   · `fixed`  one chosen machine of the cluster (`machine` = its device ID, this machine included) always wins.
 * One-way pairs are untouched (their source already wins). Per machine: each machine decides what it takes.
 */
export type MirrorAutoMode = "ask" | "author" | "fixed";
export interface MirrorAuto {
  mode: MirrorAutoMode;
  machine?: string;
}
export function getMirrorAuto(): MirrorAuto {
  const v = read().mirrorAuto;
  if (v && (v.mode === "author" || v.mode === "ask")) return { mode: v.mode };
  if (v && v.mode === "fixed" && typeof v.machine === "string" && v.machine.trim()) return { mode: "fixed", machine: v.machine.trim() };
  return { mode: "ask" };
}
export function setMirrorAuto(v: MirrorAuto): void {
  const c = read();
  c.mirrorAuto = v.mode === "fixed" ? { mode: "fixed", machine: v.machine } : { mode: v.mode };
  write(c);
}

/** Direction setting of one machine. An unknown machine or an old pair ⇒ `two-way` - the default of `§9.2`. */
export function getPeerSync(peerId: string): { direction: PeerDirection; source?: string; origin?: string } {
  const key = normPeerId(peerId);
  const rec = readPeerRecords().find((r) => normPeerId(r.id) === key);
  if (rec?.direction === "one-way") return { direction: "one-way", source: rec.source };
  return rec?.origin ? { direction: "two-way", origin: rec.origin } : { direction: "two-way" };
}

/**
 * Set the direction of one pair.
 *
 * 🔴 Do NOT check "have both sides converged" here - that is latch ① of `§9.2` and it belongs to the DOOR
 * the person presses (where the number of files still apart can be read to give the reason for a refusal), not to the config
 * writer. A check here would make every other config write path remember it once more.
 */
export function setPeerSync(peerId: string, cfg: { direction: PeerDirection; source?: string; origin?: string }): void {
  const c = read();
  const key = normPeerId(peerId);
  const recs = readPeerRecords();
  const next: Array<string | PeerRecord> = [];
  // two-way + origin machine ⇒ a record; plain two-way ⇒ a bare ID as in the earlier build.
  const rec = (id: string): string | PeerRecord =>
    cfg.direction === "one-way"
      ? { id, direction: "one-way", source: cfg.source }
      : cfg.origin
        ? { id, direction: "two-way", origin: cfg.origin }
        : id;
  let found = false;
  for (const r of recs) {
    if (normPeerId(r.id) !== key) {
      next.push(r.direction === "one-way" || r.origin ? r : r.id);
      continue;
    }
    found = true;
    next.push(rec(r.id));
  }
  if (!found) next.push(rec(peerId));
  c.p2pPeers = next;
  write(c);
}
/**
 * The KNOWN addresses of each paired machine: `{ <device id>: ["203.0.113.7:21038", …] }`.
 *
 * The person does NOT handle IPs. The machine code pasted across already carries the address (2026-09-19: one id carries the address too), so once
 * paired there is a way to dial - even when the two machines are on different networks, where LAN discovery sees
 * nothing. Discovery still runs alongside and always wins when it sees the other machine: the address it reports is
 * TODAY's, while the address in the code is the one from when the code was made.
 */
export function getP2pPeerAddrs(): Record<string, string[]> {
  const v = read().p2pPeerAddrs;
  if (!v || typeof v !== "object") return {};
  const out: Record<string, string[]> = {};
  for (const [id, list] of Object.entries(v)) {
    if (Array.isArray(list)) out[id] = list.filter((x): x is string => typeof x === "string" && x.trim().length > 0);
  }
  return out;
}
export function setP2pPeerAddrs(map: Record<string, string[]>): void {
  const c = read();
  c.p2pPeerAddrs = map;
  write(c);
}

/** The port the channel layer listens on. 0 ⇒ let the system choose (for tests). */
export function getP2pPort(): number {
  const raw = read().p2pPort;
  // an explicit 0 stays 0 so the OS picks a free port (measured 20/11: read as 21038, the gate's channel-serve tests
  // fought the running daemon for its real port and failed EADDRINUSE); only a missing or bad value takes the default
  if (raw === 0) return 0;
  const v = Number(raw);
  return Number.isFinite(v) && v > 0 && v < 65536 ? v : 21038;
}
export function setP2pPort(port: number): void {
  const c = read();
  c.p2pPort = port;
  write(c);
}

/**
 * The LATEST sign-in check of each web platform.
 *
 * A real check has to open a browser, so the "Link" table cannot check by itself every time it draws.
 * It shows the last result WITH its time - saying plainly it shows an old figure, instead of guessing
 * "probably still linked" (article 12). No record ⇒ it shows "never checked", quite different from "broken".
 */
export function getWebAuth(): Record<string, { ok: boolean; at: string; who?: string }> {
  const v = read().webAuth;
  return v && typeof v === "object" ? v : {};
}
export function setWebAuth(platform: string, ok: boolean, who?: string): void {
  const c = read();
  // KEEP the old identity when a check carries no `who` (a lost session ⇒ `ok:false` with no email). The old build cleared
  // `who` ⇒ the email matched no slot ⇒ pressing "Link" on the zyrofrost row opened a NEW SLOT `chatgpt#2` instead of
  // the main slot holding the history (measured 2026-08-29 06:15Z). A lost session changes the STATE, not the PERSON.
  const prev = c.webAuth?.[platform];
  const keep = who ?? prev?.who;
  c.webAuth = { ...(c.webAuth ?? {}), [platform]: { ok, at: new Date().toISOString(), ...(keep ? { who: keep } : {}) } };
  write(c);
}

export function getWebPull(): Record<string, { at: string; ok: boolean; status: string; pulled?: number; error?: string }> {
  return read().webPull ?? {};
}

/**
 * Record the outcome of one pull. **Record it ALSO when it fails** - that is the whole reason this table exists
 * (2026-08-28: any source that is checked and fails to pull must be reported).
 * Recording only successes makes a dead source look exactly like one whose turn has not come.
 */
export function setWebPull(lane: string, v: { ok: boolean; status: string; pulled?: number; error?: string }): void {
  const c = read();
  c.webPull = { ...(c.webPull ?? {}), [lane]: { at: new Date().toISOString(), ...v } };
  write(c);
}

/** Drive sync folder (where encrypted bundles live), as THIS process opens it. Empty = not linked.
 *  The config keeps the host's path (G:\My Drive\…); in the container the folder is mounted, so the path is translated
 *  here, the one door every Drive reader and writer goes through (plan/30 §3e rule: patch at the door). */
export function getDriveDir(): string {
  return toLocalPath(read().drive ?? "");
}

/**
 * Whether the Drive channel is ON. Default: on once a path exists.
 *
 * ⚠ Why separate from the path: the old build used THE PATH ITSELF as the switch - turning it off called
 * `/set-drive?path=`, i.e. DELETED the path from config. Turning a feature off must never lose its
 * configuration: turning it back on meant hunting for the folder again, which the app itself had just forgotten. Measured 2026-09-17:
 * `drive` in config went to an empty string right after one flick, and the card showed "not linked".
 */
export function getDriveOn(): boolean {
  const c = read();
  if (!(c.drive ?? "")) return false;      // no path yet ⇒ nothing to turn on
  return c.driveOn !== false;
}

export function setDriveOn(on: boolean): void {
  const c = read();
  c.driveOn = !!on;
  write(c);
}

export function setDriveDir(path: string): void {
  const c = read();
  c.drive = path;
  write(c);
}

/** UI language. Default Vietnamese (the tool's primary audience); 'en' available. */
export function getLang(): string {
  return read().lang === "en" ? "en" : "vi";
}

export function setLang(lang: string): void {
  const c = read();
  c.lang = lang === "en" ? "en" : "vi";
  write(c);
}

/** Lanes EXCLUDED from sync + recall (default none). A filter, never a delete. */
export function getScopeExclude(): ScopeLane[] {
  const v = read().scopeExclude;
  return Array.isArray(v) ? v : [];
}

export function setScopeExclude(lanes: ScopeLane[]): void {
  const c = read();
  c.scopeExclude = lanes;
  write(c);
}

// getUiState/setUiState removed 2026-07-27 together with the old cockpit. They existed because the cockpit
// bound a random port on every run, so localStorage (keyed by origin) lost the layout;
// the app now pins port 4444, so the seam saves itself through localStorage. The `ui` key in
// settings of old machines becomes an orphan - harmless, no migration needed to delete it.
