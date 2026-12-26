// LLM-facing tool DEFINITIONS + binding (03_STRUCTURE §3 `tools/`): the four
// recall tools an agent can call, each schema + a thin dispatcher that
// delegates execution to the owning slots (memory/search, docs/plan). The MCP
// JSON-RPC surface that ships these over stdio lives in ../mcp.ts — keep wire
// framing OUT of here and tool knowledge OUT of the surface.

import { spawn } from "node:child_process";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { findProjectRoot, normalizeRoot, uiPort } from "../core/config.js";
import { toLocalPath } from "../util/hostpath.js";
import { memoryInfo, scan } from "../memory/ingest.js";
import { scanWebPlatforms } from "../memory/scanweb.js";
import { vectorRemaining } from "../memory/vectors.js";
import { acquireCliWriteLock, cliWriteHolder, daemonJobBusyExternal, releaseCliWriteLock } from "../jobs/writegate.js";
import { getCodeGraph } from "../memory/graph/graph-cache.js";
import { fileImpact } from "../memory/graph/graph.js";
import { getMessage, getMessageContext, searchHybrid, searchMulti } from "../memory/search.js";
import { attachmentsForMessages } from "../memory/filestore.js";
import { searchSections, showSection } from "../docs/plan.js";
import { searchChangelog } from "../docs/changelog.js";
import { listPinned, pinSession, recallCard } from "../memory/recall.js";
import { mergeSplitProjects } from "../memory/mergeprojects.js";
import { conflictCandidates } from "../memory/conflicts.js";
import { recordGraphAsked } from "../docs/graph-asked.js";
import { gatherStatus } from "../status.js";
import { runCheck } from "../checks.js";
import { busyResult, compactResult, errorResult, toolResult } from "./results.js";
import { RECALL_TOOLS } from "./catalog-recall.js";
import { CONTROL_TOOLS } from "./catalog-control.js";
import { ACCOUNT_TOOLS, callAccountTool } from "./accounts.js"; import { AGENT_TOOLS, callAgentTool } from "./agents.js";

export type JsonObject = Record<string, unknown>;

export interface McpEnv {
  dbPath?: string;
  projectRoot?: string | null;
}

const clampLimit = (n: unknown, fallback: number, max: number): number => {
  const v = typeof n === "number" && Number.isFinite(n) ? Math.floor(n) : fallback;
  return Math.max(1, Math.min(max, v));
};

const clampWindow = (n: unknown): number => {
  const v = typeof n === "number" && Number.isFinite(n) ? Math.floor(n) : 0;
  return Math.max(0, Math.min(10, v));
};

export const asString = (v: unknown): string => (typeof v === "string" ? v : "");

const currentProject = (args: JsonObject, env: McpEnv): string | undefined => {
  if (args.all) return undefined;
  if (env.projectRoot === null) return undefined;
  // No harness in cwd is NOT an error: zemory is installed machine-wide, so
  // recall falls back to the whole global memory instead of scoping to cwd.
  // The MCP caller's `project` / env root arrives in whatever casing it had; normalize
  // it or a scoped search looks up a key the index never wrote (see normalizeRoot).
  const picked = asString(args.project) || env.projectRoot;
  // a host path (D:\Workspace\…) is read under the container's mounts first: unmapped, Linux took `D:\…` for a relative
  // name and graph_impact looked in `/host/…/Zemory/D:\Workspace\…` (measured 2026-11-10)
  return picked ? normalizeRoot(toLocalPath(picked)) : findProjectRoot() || undefined;
};

/** Engines that can only be probed by LOADING A MODEL - costly, so they run only when `deep` is asked. */
const DEEP_ONLY_CHECKS = ["vector", "rerank"] as const;

/**
 * The capabilities `memory_doctor` probes.
 *
 * A PURE function so the gate can assert the promise without loading a model: the first test called it for real with `deep`
 * and took **48 seconds** (measured 2026-08-02) - a check that costly is either dropped or slows the whole gate.
 * `listFeatures()` is the Home screen's list (3 rows: memory/validate/grill); the two costly engines live in `runCheck`, so they
 * are added here - the 2026-08-02 audit caught exactly this: the tool returned 3 features while its description said "engines
 * are loaded".
 */
export function doctorFeatureKeys(base: string[], deep: boolean): string[] {
  return deep ? [...new Set([...base, ...DEEP_ONLY_CHECKS])] : base;
}

// ── Shared infrastructure for the three CONTROL tools ────────────────────────────────

/**
 * Who is writing the store, or `null` when idle.
 *
 * Two sources, and they must be two sources READABLE FROM ANOTHER PROCESS: the MCP server is a SEPARATE
 * process, so `daemonJobBusy()` / `schedulerChildRunning()` (variables in the daemon's memory)
 * **always** return false here — using them would build a lying surface. FILE locks and FILE
 * markers are what cross processes.
 */
function writeBusy(): string | null {
  const held = cliWriteHolder();
  if (held) return `${held.label} (pid ${held.pid})`;
  if (daemonJobBusyExternal()) return "a daemon background job";
  return null;
}

/** Ask the daemon an endpoint. `null` = the daemon did not answer — do NOT infer "nothing is running". */
async function askDaemon<T>(path: string, ms = 800): Promise<T | null> {
  try {
    const r = await fetch(`http://127.0.0.1:${uiPort()}${path}`, { signal: AbortSignal.timeout(ms) });
    return r.ok ? ((await r.json()) as T) : null;
  } catch {
    return null;
  }
}

/** Path to the built CLI — the same computation as `scheduler.ts` (both in `dist/<slot>/`). */
function cliEntry(): string {
  return join(dirname(fileURLToPath(import.meta.url)), "..", "cli.js");
}

/**
 * Number of messages still waiting to be embedded — ASK THE DAEMON FIRST, counting directly is the LAST resort.
 *
 * Measured 2026-08-28 on the real store (309k messages · 2.5 GB): `vectorRemaining()` is a full-table anti-join
 * taking **15.7 seconds**, while the daemon has cached exactly that number and returns it in **107 ms**
 * (7.4 s on a cold round). The first version of `memory_jobs` called `vectorRemaining()` directly and so
 * could NOT answer within 6 seconds — the tool description then said "read-only and cheap", i.e. the surface
 * misdescribed itself. `ui.ts heavyStatsSync` recorded the same lesson on 08-23 (16.7 s
 * cold round froze the whole daemon); there is no reason to walk that road again in another process.
 *
 * Returns `source` too so the reader knows how FRESH the number is — the daemon's cache has an age, and
 * presenting an old number as new is exactly what article 12 forbids.
 */
async function embedBacklog(dbPath: string | undefined, forceDirect = false): Promise<{ value: number | string; source: string }> {
  // A SEPARATE store ⇒ always count directly: the daemon caches the number of the DEFAULT store; returning it to someone asking
  // about another store hands them someone else's number. Inferred HERE rather than making callers remember — both current
  // callers pass it correctly, but "correct because someone remembered" is where the third time breaks.
  const direct = forceDirect || Boolean(dbPath);
  if (!direct) {
    // 6 s: measured 2026-08-28 — WARM round 107 ms, COLD round 7.4 s. The first version's 3 s threshold caught the
    // warm round but missed every cold one, and the cold round is exactly when people need the number most
    // (just after starting the machine). Cold only happens once per daemon lifetime: `heavyStats` then returns the old number
    // AT ONCE and recomputes in a child process (`ui.ts §heavyStats`), so this is not a recurring cost.
    const st = await askDaemon<{ vectors?: { remaining?: number }; cachedAgeMs?: number }>("/memory-status", 6000);
    const v = st?.vectors?.remaining;
    if (typeof v === "number") {
      return { value: v, source: `daemon cache (${Math.round((st?.cachedAgeMs ?? 0) / 1000)}s old)` };
    }
  }
  if (!direct) {
    return {
      value: "not counted — costs ~16s on a store this size; the daemon (which caches it) is not answering",
      source: "skipped",
    };
  }
  try {
    return { value: vectorRemaining(dbPath), source: "direct count (full anti-join)" };
  } catch (e) {
    // Article 9 + article 12: if it fails, SAY it failed, do not return 0 (0 reads as "everything is embedded").
    return { value: `unknown — could not count (${e instanceof Error ? e.message : "read failed"})`, source: "failed" };
  }
}

// The catalogue: recall + control lists (catalog-*.ts), the account tools of plan/42 (accounts.ts), the agent tree of plan/44 (agents.ts).
export const TOOLS = [...RECALL_TOOLS, ...CONTROL_TOOLS, ...ACCOUNT_TOOLS, ...AGENT_TOOLS];

export async function callMcpTool(name: string, args: JsonObject = {}, env: McpEnv = {}) {
  const account = await callAccountTool(name, args); // plan/42: account_status · account_use · account_run_command
  if (account) return account; const agent = await callAgentTool(name, args); if (agent) return agent; // plan/44: agents_tree · agent_runs · agent_give
  if (name === "memory_search") {
    const query = asString(args.query).trim();
    if (!query) return errorResult("memory_search requires a non-empty query.");
    // Default: FTS + vector (hybrid), NO rerank. Measured in an ALREADY WARM process on a store of
    // 198,334 messages: FTS 172ms · hybrid **746ms** · hybrid+rerank **29,420ms**. This tool used to
    // call `recall()` and so followed the machine's rerank switch — measured for real over MCP: **27–34s FOR EVERY
    // search**, not just the first. Agents call search constantly, so that was a huge tax to
    // pay for something unproven: on the labelled gate corpus, rerank 8/8 = hybrid 8/8.
    // `deep=true` when the agent really needs finer ranking — it chooses, with numbers to choose by.
    // `also`: OTHER phrasings of the same question, merged with RRF (plan 17 §1.1). Measured on the
    // 56-label corpus: `@10` 39% → 50%, `prose@40` **68% → 94%**. Cost: each extra phrasing is
    // one more search (~0.9 s). The agent writes the variants — article 6②, the core does not generate text.
    const also = Array.isArray(args.also) ? args.also.map(asString).filter((s) => s.trim()) : [];
    const sOpts = {
      all: Boolean(args.all),
      project: currentProject(args, env),
      limit: clampLimit(args.limit, 12, 50),
      rerank: Boolean(args.deep),
      // `expand_duplicates:true` ⇒ merging OFF (list every copy separately). Merging is ON by default.
      ...(args.expand_duplicates ? { collapse: false } : {}),
      dbPath: env.dbPath,
    };
    const hits = also.length ? await searchMulti([query, ...also], sOpts) : await searchHybrid(query, sOpts);
    return toolResult(hits);
  }

  if (name === "memory_show") {
    const id = Number(args.id);
    if (!Number.isFinite(id) || id <= 0) return errorResult("memory_show requires a positive numeric id.");
    const window = clampWindow(args.window);
    const value = window > 0 ? getMessageContext(id, window, env.dbPath) : getMessage(id, env.dbPath);
    // ATTACHMENTS come with the message: only if the agent can open the image can it answer "look at the image again to see why".
    // Fail-open (article 9) — this layer is an ADDITION; if it fails the message text must still be returned verbatim.
    let withFiles = value;
    if (value) {
      try {
        const att = attachmentsForMessages([id], { dbPath: env.dbPath }).get(id);
        if (att?.length) withFiles = { ...(value as Record<string, unknown>), attachments: att };
      } catch {
        /* if the file store cannot be opened, let it go */
      }
    }
    // memory_show is a drill-down WITHIN a recall already counted by memory_search;
    // not logged separately (same 'recall' feature) to avoid double-counting.
    return withFiles ? toolResult(withFiles) : errorResult(`No memory message #${id}.`);
  }

  if (name === "changelog_search") {
    const query = asString(args.query).trim();
    if (!query) return errorResult("changelog_search requires a non-empty query.");
    return toolResult(
      searchChangelog(query, {
        project: currentProject(args, env),
        limit: clampLimit(args.limit, 10, 50),
        dbPath: env.dbPath,
      }),
    );
  }

  if (name === "memory_context") {
    // Fail-open by design: no project resolved ⇒ say so, never throw. An agent calling
    // this at session start must not be blocked by a missing harness.
    const project = asString(args.project) || env.projectRoot || findProjectRoot();
    if (!project) return toolResult("No project resolved — nothing to summarise. Call project_current for details.");
    const card = recallCard(normalizeRoot(project), env.dbPath);
    return toolResult(card || "No sessions recorded for this project yet.");
  }

  if (name === "project_current") {
    const root = env.projectRoot ?? findProjectRoot();
    return toolResult({
      connected: Boolean(root),
      project_root: root ? normalizeRoot(root) : null,
      detected_from: env.projectRoot ? "caller" : root ? "cwd walk (docs/.harness.json)" : "none",
      note: root
        ? "Tools scope to this root unless you pass all=true."
        : "No docs/.harness.json found upward from cwd — searches fall back to the WHOLE memory.",
    });
  }

  if (name === "memory_stats") {
    return toolResult(memoryInfo(env.dbPath));
  }

  if (name === "memory_doctor") {
    // Read-only, and deliberately a real PROBE: the switch-only read-only version once reported "on" for an engine that
    // could not load its model (fixed 2026-07-27). A lying diagnosis is worse than no diagnosis.
    const root = asString(args.project) || env.projectRoot || undefined;
    const s = await gatherStatus(root ?? undefined);
    const keys = doctorFeatureKeys(s.features.map((f) => f.key), Boolean(args.deep));
    const meta = new Map(s.features.map((f) => [f.key, f]));
    const features = await Promise.all(
      keys.map(async (key) => {
        const c = await runCheck(key, s.project.root ?? undefined);
        const f = meta.get(key);
        return { key, group: f?.group ?? "token", label: f?.label ?? key, state: c.state, ok: c.ok, detail: c.detail };
      }),
    );
    const missingDocs = s.docs.filter((d) => !d.ok).map((d) => d.file);
    return toolResult({
      project: { connected: s.project.connected, root: s.project.root, docs: s.project.docs },
      setup: s.setup,
      docs: { missing: missingDocs, ok: missingDocs.length === 0 },
      plan: s.plan,
      features,
      failing: features.filter((f) => !f.ok).map((f) => f.key),
      // Say CLEARLY what has NOT been tried, instead of letting the reader think everything was examined: a diagnosis
      // silent about the part it skipped is exactly how it lies.
      notProbed: args.deep ? [] : [...DEEP_ONLY_CHECKS],
      hint: args.deep ? undefined : "Pass deep=true to actually load and exercise the vector/rerank engines (~30-60s).",
    });
  }

  if (name === "memory_conflicts") {
    const topic = asString(args.topic).trim();
    if (!topic) return errorResult("memory_conflicts requires a topic.");
    const r = await conflictCandidates(topic, {
      all: Boolean(args.all),
      project: currentProject(args, env),
      limit: clampLimit(args.limit, 20, 50),
      dbPath: env.dbPath,
    });
    // State the confidence level clearly: these are PAIRS WORTH A LOOK, not a verdict. zemory does not judge —
    // keeping exactly the article 6 boundary (the script filters, the agent judges).
    return toolResult({
      ...r,
      note:
        r.candidates.length === 0
          ? "No decision-shaped pairs far enough apart in time. This is NOT proof the memory agrees with itself — only that this topic has no obvious pair."
          : "CANDIDATES ONLY — zemory did not judge these. Read both sides, decide if they truly conflict, and prefer the newer one unless it says otherwise.",
    });
  }

  if (name === "session_pin") {
    const sid = asString(args.session_id).trim();
    if (!sid) return errorResult("session_pin requires a session_id.");
    const on = args.on === undefined ? true : Boolean(args.on);
    const ok = pinSession(sid, on, env.dbPath);
    if (!ok) return errorResult(`No session "${sid}" — pin not applied. Check the id from memory_search.`);
    return toolResult({ session_id: sid, pinned: on, pinned_now: listPinned(undefined, env.dbPath).length });
  }

  if (name === "project_merge") {
    // DRY RUN by default: this is a data-changing command, and when an agent calls a tool there is no one nodding
    // in between. To write, apply=true must be said explicitly.
    const apply = Boolean(args.apply);
    const r = mergeSplitProjects({ apply, dbPath: env.dbPath });
    if (!r.groups.length) return toolResult({ split_groups: [], note: "No split projects found." });
    return toolResult({
      applied: r.applied,
      split_groups: r.groups,
      outcomes: r.outcomes,
      note: r.applied
        ? "Merged. Each session kept its original cwd; nothing was deleted."
        : "DRY RUN — nothing changed. Show these groups to the user, then call again with apply=true.",
    });
  }

  if (name === "plan_search") {
    const query = asString(args.query).trim();
    if (!query) return errorResult("plan_search requires a non-empty query.");
    const hits = searchSections(query, {
      project: currentProject(args, env),
      limit: clampLimit(args.limit, 10, 50),
      dbPath: env.dbPath,
    });
    return toolResult(hits);
  }

  if (name === "plan_show") {
    const id = Number(args.id);
    if (!Number.isFinite(id) || id <= 0) return errorResult("plan_show requires a positive numeric id.");
    const section = showSection(id, env.dbPath);
    return section ? toolResult(section) : errorResult(`No plan section #${id}.`);
  }

  // ── The three CONTROL tools (plan 14) ───────────────────────────────────────────

  if (name === "memory_jobs") {
    // Pure read, NOT through the write-gate: this is exactly what TELLS the caller whether the gate is
    // busy or idle. Making it ask the gate would mean the busiest moment is when you cannot ask.
    // THE ORDER IS DELIBERATE: ask `/ping` (cheap) BEFORE `/memory-status` (possibly heavy).
    //
    // The first version did it the other way round and shot itself in the foot — measured 2026-08-28: `/memory-status` on a cold round
    // took 7.4 s and LOCKED the daemon's event loop the whole time, so the `/ping` sent right after
    // queued behind it and timed out ⇒ the tool reported "daemon not responding" while a curl at the same
    // moment pinged in 110 ms. That is, the measurement itself created what it measured.
    //
    // 2 s not 600 ms: `/ping` measured 85–183 ms when idle, but while the daemon runs a heavy job
    // it answers much slower — `06_CHANGES [2026-08-27b]` even records a ~4-minute jam after
    // startup. A tight threshold turns "busy" into "dead".
    const ping = await askDaemon<{ pid: number; version: string; host: string }>("/ping", 2000);
    const alive = ping !== null;
    const jobFresh = daemonJobBusyExternal();
    // Three facts ONLY the daemon knows. Daemon dead ⇒ "unknown", NOT false — the law
    // `Rule_Gate_11_VerifyClaims`: what cannot be verified is said to be unverified. Returning false here
    // is exactly the "empty shell that looks alive" kind that `Rule_Keys_22_FailLoud` forbids.
    //
    // These two CHEAP endpoints must run BEFORE `embedBacklog` (the `/memory-status` path, cold round
    // 7.4 s and locks the event loop): measured 2026-08-28, placed after it both were starved and the tool printed
    // "daemon not responding" right under the `alive:true` line. The same lesson twice in
    // one round — the order of asking IS part of the measurement, not an ordering detail.
    const automation = alive ? await askDaemon<{ embedRunning: boolean; scheduler: boolean; autosync: boolean }>("/automation", 2000) : null;
    const sync = alive ? await askDaemon<Record<string, unknown>>("/sync-status", 2000) : null;
    const backlog = await embedBacklog(env.dbPath, Boolean(args.deep));
    const held = cliWriteHolder();
    // Distinguish TWO kinds of not-knowing. Merging them is half a lie: "daemon not
    // responding" printed next to `alive:true` leaves the reader not knowing which line to trust.
    const UNKNOWN = alive ? "unknown — daemon is alive but did not answer in time" : "unknown — daemon not responding";
    return toolResult({
      // NOT answering ≠ DEAD. With the daemon's job marker still fresh while `/ping` is silent, inferring
      // "daemon dead" is a WRONG sentence that contradicts the `daemonJobRunning:true` line
      // right below — exactly that pair was measured during acceptance on 2026-08-28, and it is why this third
      // branch exists instead of a binary flag.
      daemon: alive
        ? { alive: true, pid: ping.pid, version: ping.version, host: ping.host }
        : { alive: jobFresh ? "unknown — not answering, but a background job marker is fresh (busy, not dead)" : false },
      writeLock: held ? { holder: held.label, pid: held.pid, store: held.db, since: new Date(held.at).toISOString() } : null,
      daemonJobRunning: jobFresh,
      embedBacklog: backlog.value,
      embedBacklogSource: backlog.source,
      embedRunning: automation ? automation.embedRunning : UNKNOWN,
      scheduler: automation ? automation.scheduler : UNKNOWN,
      autosync: automation ? automation.autosync : UNKNOWN,
      sync: sync ?? UNKNOWN,
      canWriteNow: writeBusy() === null,
      note: alive
        ? undefined
        : (jobFresh
            ? "The daemon did not answer within 2s but a background job marker is fresh — it is most likely ALIVE and "
              + "busy, not dead. Treat its fields as unknown, not as zero. "
            : "The daemon is not answering, so anything only it knows is reported as unknown rather than guessed. ")
          + "Scans/embeds still work from here (they fall back to direct access), and `writeLock` + "
          + "`daemonJobRunning` are read from files so they stay trustworthy.",
    });
  }

  if (name === "memory_scan") {
    const busy = writeBusy();
    if (busy) return busyResult("memory_scan", busy);
    // A CROSS-PROCESS lock: two writers on the same store caused store breakage TWICE (03+04/08,
    // which gave birth to constitution article 11). `acquireCliWriteLock` REFUSES when another process holds it —
    // quite unlike the old `acquireCliWrite`, which never refused.
    const lock = acquireCliWriteLock("mcp memory_scan");
    if (!lock.ok) return busyResult("memory_scan", `${lock.heldBy?.label} (pid ${lock.heldBy?.pid})`);
    try {
      const report = scan({ deep: Boolean(args.deep), dbPath: env.dbPath });
      // Scan the disk FIRST, then the web — the web part opens a browser and may stop to ask for a
      // login, but the user must receive the disk scan result in EVERY case.
      const platform = asString(args.platform).trim();
      // An agent calling over MCP ⇒ pull SILENTLY: no person sits at the screen to log in, so opening a window opens into the void.
      const web = args.web ? await scanWebPlatforms(platform ? [platform] : undefined, undefined, { hidden: true }) : undefined;
      const needLogin = (web ?? []).filter((r) => r.status === "need-login");
      return toolResult({
        ok: true,
        deep: report.deep,
        scannedFiles: report.scannedFiles,
        changedFiles: report.changedFiles,
        totals: report.totals,
        // An excluded lane must SHOW — cutting silently is how memory goes missing without anyone knowing.
        skippedLanes: report.skippedLanes,
        unknownStores: report.unknown,
        web,
        // Do not stand still while the browser is waiting: this is a PERSON's job, and the tool is the only
        // place that knows the window has opened. Not saying so leaves the user waiting on something that is waiting for them.
        action_required: needLogin.length
          ? `A browser window is OPEN and waiting for the user to sign in: ${needLogin
              .map((r) => `${r.platform}${r.account && r.account !== "main" ? `#${r.account}` : ""}`)
              .join(" · ")}. Tell them NOW, then call memory_scan again with web=true once they are signed in.`
          : undefined,
      });
    } finally {
      releaseCliWriteLock();
    }
  }

  if (name === "memory_embed") {
    const busy = writeBusy();
    if (busy) return busyResult("memory_embed", busy);
    // The daemon's cache is enough to decide "is there work or not": it is at most a few minutes old, while
    // counting directly takes ~16 s for a binary decision. Only when the daemon cannot be asked ⇒ count for real,
    // because here the number MUST exist: launching a job that holds the write lock for hours with no work blocks
    // every scan in exchange for a zero.
    const backlog = await embedBacklog(env.dbPath);
    const remaining = typeof backlog.value === "number" ? backlog.value : await embedBacklog(env.dbPath, true).then((b) => b.value);
    if (typeof remaining !== "number") return errorResult(`memory_embed could not count the backlog: ${remaining}`);
    if (remaining === 0) {
      return toolResult({ ok: true, started: false, remaining: 0, source: backlog.source, note: "Nothing to embed — every message already has a vector." });
    }
    // LAUNCH AND RETURN AT ONCE. Three constraints, each with a reason already paid for:
    //  · do NOT hold the lock here — the child is an ordinary CLI, it asks for the lock itself; holding it on its behalf makes
    //    it wait for itself (exactly the bug `ZEMORY_DAEMON_CHILD` was born to avoid).
    //  · `detached` + `unref` ⇒ the job outlives the agent session (plan 19 §3: two long jobs once
    //    died with the console on 10/08).
    //  · `stdio: ignore` because nobody reads it — progress is read through `memory_jobs`, not the log.
    let pid: number | undefined;
    try {
      const child = spawn(process.execPath, [cliEntry(), "memory", "embed", "--all"], {
        detached: true,
        stdio: "ignore",
        windowsHide: true,
        env: { ...process.env, ...(env.dbPath ? { GLOBAL_MEMORY_DB: env.dbPath } : {}) },
      });
      child.unref();
      pid = child.pid;
    } catch (e) {
      return errorResult(`memory_embed could not start the job: ${e instanceof Error ? e.message : "spawn failed"}`);
    }
    // ~58 messages/minute measured on this machine. Give an estimate so the agent knows this is HOURS, not
    // seconds — and say clearly it is an estimate, not a commitment (article 12).
    const etaMin = Math.max(1, Math.round(remaining / 58));
    return toolResult({
      ok: true,
      started: true,
      pid,
      remaining,
      etaMinutes: etaMin,
      note: `Embedding ${remaining} message(s) in a detached background job — this call did NOT wait for it. `
        + `Rough estimate ${etaMin} minute(s) at ~58 messages/minute measured on this machine; treat it as an `
        + "order of magnitude, not a promise. Call memory_jobs to watch `embedBacklog` fall. The job survives "
        + "this session, and it takes the write lock itself, so scans will report busy while it runs.",
    });
  }

  // ── Graph (plan 13 §5) — the MIRROR of `zemory graph impact` for hosts that speak MCP.
  //
  // Why it was only wired now: the user's agent system drives the TERMINAL, so the CLI is the main delivery
  // path and MCP is only a mirror (plan 13 §9). But "nobody uses it" is different from "cannot be wired" —
  // `mcp.ts` with 0 matches for `graph` is a real gap, and it means any host that DOES connect MCP
  // loses the blast-radius layer entirely. These two tools do NOT block file edits (the authority belongs to the host, constitution article
  // 10) — they only provide facts, in the role of an "ADVISORY gate".
  if (name === "graph_impact" || name === "graph_neighbors") {
    const file = asString(args.file).trim();
    if (!file) return errorResult(`${name} requires a non-empty file.`);
    const root = currentProject(args, env);
    if (!root) return errorResult(`${name} needs a project root (pass project=, or run inside a project).`);
    let impact;
    try {
      const { graph } = await getCodeGraph(root);
      impact = fileImpact(graph, file);
    } catch (error) { // fail-open (constitution 9): a broken or missing graph must not kill the MCP session
      return errorResult(`graph unavailable for ${root}: ${error instanceof Error ? error.message : "build failed"}`);
    }
    if (impact.file || !impact.candidates.length) recordGraphAsked(root, impact.file || file); // Rule_Gate_99 (docs/graph-asked.ts)
    if (!impact.file) {
      return impact.candidates.length
        ? errorResult(`"${file}" is ambiguous — did you mean: ${impact.candidates.join(" · ")}`)
        : errorResult(`No file matching "${file}" in the code graph of ${root}.`);
    }
    // Compact on purpose: an agent pays for every byte of this answer. Pretty JSON plus symbolsDetail (the line span of each
    // function) made a hub file ~1.2k tokens, as much as one grep round. Names stay in `symbols`; spans are a Read away.
    if (name === "graph_impact") {
      const lean: Partial<typeof impact> = { ...impact };
      delete lean.symbolsDetail;
      delete lean.candidates;
      return compactResult(lean);
    }

    const dir = asString(args.direction).trim() || "both";
    const cap = clampLimit(args.limit, 20, 100);
    return compactResult({
      file: impact.file,
      isHub: impact.isHub,
      ...(dir === "out" ? {} : { importedBy: impact.importers.slice(0, cap), fanIn: impact.fanIn }),
      ...(dir === "in" ? {} : { imports: impact.imports.slice(0, cap), fanOut: impact.fanOut }),
    });
  }

  return errorResult(`Unknown zemory MCP tool: ${name}`);
}
