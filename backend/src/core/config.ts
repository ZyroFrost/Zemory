import { existsSync, readFileSync, realpathSync } from "node:fs";
import { basename, delimiter, dirname, isAbsolute, join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { stripBom } from "../util/read-text.js";
import { toHostPath, toLocalPath } from "../util/hostpath.js"; import { wslOffline } from "../util/wsl-offline.js";
import type { Context, HarnessConfig, HarnessPaths } from "./types.js";
import { LEDGER_NAMES } from "../docs/harness-names.js";

/** The DEFAULT marker path when creating new (the old way — zemory's own repo uses it).
 *  READING must NOT use this constant: call `findMarker()`, because the marker may sit
 *  in `harness/` or at the root (ADAPT v2 · N5). */
export const CONFIG_FILE = join("docs", ".harness.json");

/** The ladder for finding the marker in ONE folder, in exact priority order (ADAPT v2 · N5).
 *  ① `harness/` — the v2 default, measured on 23 large repos: 0/23 name clashes.
 *  ② `docs/`    — the old 1.1.0 way. Second so running repos do NOT have to change anything.
 *  ③ repo root  — used for case N4 (the harness folder name must change because it is taken); the content
 *     may be just a pointer `{"home": "<folder>"}`. A dot-entry at the root is a slot
 *     96% of sampled repos accept, so it clashes with nobody. */
export const MARKER_CANDIDATES = [
  join("harness", ".harness.json"),
  join("docs", ".harness.json"),
  ".harness.json",
] as const;

/**
 * The version number of the running zemory — ONE source for every surface (`/ping`, UI, the shared channel stamp).
 *
 * The one read of the number. `cli.ts` had its own at its first line, for a number only `--version` prints: a byte-order mark in front of
 * `package.json` (02/01) stopped every command and every hook of the machine there. Nothing the CLI needs to start reads this file.
 *
 * Fail-open: a failed read ⇒ empty string, the caller understands it as "could not look it up".
 */
export function appVersion(): string {
  try {
    const p = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "package.json");
    return (JSON.parse(stripBom(readFileSync(p, "utf8"))) as { version?: string }).version ?? "";
  } catch {
    return "";
  }
}

/**
 * Daemon port — SETTLED at 4444 (plan 14 §3, user 2026-07-18), changeable through `ZEMORY_UI_PORT`.
 *
 * Here and not in `ui.ts` for the same reason as `appVersion()`: this is **config every surface
 * needs to know**, not the HTTP server's business. Measured 2026-08-28: `tools/index.ts` needs
 * to know the port to ask the daemon *"what are you doing"*, and importing `ui.js` there would drag the WHOLE server
 * (with scheduler · tray · autostart) into the MCP stdio process — something that only needs to read a number.
 */
export const DEFAULT_UI_PORT = 4444;

export function uiPort(): number {
  const raw = Number(process.env.ZEMORY_UI_PORT);
  return Number.isInteger(raw) && raw > 0 && raw < 65536 ? raw : DEFAULT_UI_PORT;
}

/** The REAL marker of a project root — an absolute path, or null if the harness is not connected yet.
 *  This is the ONLY "is the harness connected" test; do not build `join(root, CONFIG_FILE)` yourself
 *  elsewhere, because doing so is blind to the other two rungs of the ladder. */
export function findMarker(projectRoot: string): string | null {
  if (wslOffline(projectRoot)) return null; for (const rel of MARKER_CANDIDATES) { // a stopped WSL distro blocks each check 70-90 s
    // the root rung inside a repo's own `docs/` or `harness/` folder is that repo's rung-1/2 marker seen from one level down,
    // not a project of its own - unless the folder is a git repo itself. Measured 2026-11-27: a command run in
    // `Zemory\docs\plan` climbed to `Zemory\docs`, took `docs/.harness.json` as a root marker, registered `…\Zemory\docs`, and
    // the daemon's repo-autoupdate then assembled kit 04 into `docs/` (AGENTS.md · .claude · scripts · docs/docs/…).
    if (rel === ".harness.json" && isRungFolder(projectRoot)) continue;
    // a host root is looked up where this process sees it - under a mount in the Docker container (util/hostpath.ts)
    const p = toLocalPath(join(projectRoot, rel));
    if (existsSync(p)) return p;
  }
  return null;
}

/** A folder named like a ladder rung (`docs` · `harness`) that is not a git repo of its own: its `.harness.json` belongs to
 *  the folder above (see findMarker). */
function isRungFolder(dir: string): boolean {
  const name = basename(dir).toLowerCase();
  return (name === "docs" || name === "harness") && !existsSync(toLocalPath(join(dir, ".git")));
}

/** Whether the repo has the harness connected (wherever the harness sits). */
export function isConnected(projectRoot: string): boolean {
  return findMarker(projectRoot) !== null;
}

/** READ + PARSE the marker — ONE function for every "soft" reader (fail-open returns null).
 *
 *  Why it had to be consolidated: there used to be 5 places each doing their own `JSON.parse(readFileSync(marker))`
 *  (loadContext · foreignLayout · buildPolicy · projectProfile · doctor) — exactly the bug class
 *  "5 copies of norm", and all 5 fell on one VERY real Windows case: PowerShell 5.1
 *  `Set-Content -Encoding utf8` writes a BOM (U+FEFF), and `JSON.parse` throws on the first character. Measured consequence
 *  on a fixture: buildPolicy swallowed the error silently ⇒ the policy LOST `protected`; harnessPathsAt
 *  fell to the fallback ⇒ the guard generated in the wrong place. Silently wrong, nobody knew what they were losing.
 *  (`loadContext` does NOT use this function — it must THROW LOUDLY when the marker is broken, it only borrows the
 *  BOM-stripping step.) */
export function readMarker(projectRoot: string): { path: string; data: Record<string, unknown> } | null {
  const p = findMarker(projectRoot);
  if (!p) return null;
  try {
    const data: unknown = JSON.parse(stripBom(readFileSync(p, "utf8")));
    return data && typeof data === "object" ? { path: p, data: data as Record<string, unknown> } : null;
  } catch {
    return null;
  }
}


function assertConfig(value: unknown, markerRel: string): HarnessConfig {
  if (!value || typeof value !== "object") throw new Error(`Invalid ${markerRel}: expected an object.`);
  const config = value as Partial<HarnessConfig>;
  if (typeof config.docs !== "string" || !config.docs.trim()) {
    throw new Error(`Invalid ${markerRel}: docs must be a relative path.`);
  }
  // ADAPT v2 · N1/N2 — DROPS the 1.1.0 constraint "docs must live inside docs/".
  // That constraint is why a repo pointing its harness at `harness/` got
  // "not connected" from `zemory doctor`: the tool promised to adapt to every repo but forced exactly one folder name.
  // What NEEDS blocking is escaping outside the repo root, and `resolveHarnessRel` handles that.
  if (!config.adapters || typeof config.adapters !== "object") config.adapters = {};
  if (!config.thresholds || typeof config.thresholds !== "object") config.thresholds = {};
  // Structure profile: which standard validate/structure enforce (03_STRUCTURE).
  config.profile = config.profile === "non-app" ? "non-app" : "app";
  return config as HarnessConfig;
}

/** Canonical spelling of a project root, for use as an index key.
 *
 *  On Windows the case of the drive letter depends on how the shell entered the
 *  directory (`cd d:\x` vs `cd D:\x`), so process.cwd() hands back two different
 *  spellings of the SAME folder. Measured 2026-07-29: this repo's own doc index was
 *  split in two — 24 rows under `D:\Zyro\Tool\Zemory` and 15 stale duplicates under
 *  `d:\Zyro\Tool\Zemory` — so a project-scoped search saw only whichever half matched
 *  the casing of the moment. Upper-casing the drive letter is a safe canonical form
 *  (Windows drive letters are case-insensitive); the rest of the path is left alone,
 *  since folder names are meaningful and other platforms are case-sensitive. */
export function normalizeRoot(path: string): string {
  const abs = realOf(resolve(path));
  return process.platform === "win32" ? abs.replace(/^([a-z]):/, (_m, drive: string) => `${drive.toUpperCase()}:`) : abs;
}

/** The key the docs and changelog index stores a project under: the real place of the folder, spelled as the host names
 *  it (plan/30 §3e). Natively this is `normalizeRoot`; in the container `/host/workspace/…` becomes `D:\Workspace\…`, so
 *  the container reads and writes the rows the host wrote (measured 2026-11-04: `plan search` in the container asked
 *  with the mount path and found nothing in an index of 23 docs). Accepts a host or a local path. */
export function indexKey(root: string): string {
  return toHostPath(normalizeRoot(toLocalPath(root)));
}

/** A repo-relative path as the index stores it under `key`: with the separator of the host that owns the key, so the
 *  same file is one row whichever side indexed it. */
export function indexRel(key: string, rel: string): string {
  return /^[A-Za-z]:/.test(key) ? rel.replace(/\//g, "\\") : rel.replace(/\\/g, "/");
}

const realCache = new Map<string, string>();
/**
 * The real place of a path that exists: junctions and symlinks resolved (Struc_Disk_Data law 5 — one repo reached through a
 * link point and through its real place is ONE project, not two). A path that does not exist here (a host path read in the
 * container, a folder since moved) is kept as given; a result on a network share (`\\server\…`, a mapped drive) is not
 * taken, so a project opened from a mapped drive keeps the key it always had.
 */
function realOf(abs: string): string {
  const hit = realCache.get(abs);
  if (hit !== undefined) return hit;
  let out = abs;
  try {
    const r = realpathSync.native(abs);
    if (!/^\\\\/.test(r)) out = r;
  } catch {
    // not here: keep the path as given
  }
  if (realCache.size > 2000) realCache.clear();
  realCache.set(abs, out);
  return out;
}

/**
 * Normalise the DRIVE LETTER for values written into `sessions.project_root` / `sessions.cwd` — NO `resolve`.
 *
 * Unlike `normalizeRoot`: this column holds both Windows paths (`d:\user\Project\Personal\Zemory`) and project
 * NAMES from web sources (`Tarot study`) — `resolve("Tarot study")` would turn the name into a meaningless absolute
 * path. So it only touches the exact pattern `<letter>:\` or `<letter>:/`; every other value is returned
 * unchanged. Why it is needed (measured 2026-08-29): fix `[2026-07-29d]` guarded the docs/project register but the transcript
 * ingest path still wrote the raw cwd ⇒ **79 `d:\…` sessions + 172 `cwd`** split project groups in two on the UI/digest,
 * and new ones were still being created every day. Platform-independent: a bundle from a Windows machine merged on another machine
 * must yield the same key too.
 */
export function canonProjectRoot<T extends string | null | undefined>(v: T): T {
  if (typeof v !== "string") return v;
  return v.replace(/^([a-z]):(?=[\\/])/, (_m, d: string) => `${d.toUpperCase()}:`) as T;
}

/**
 * The COMPARISON KEY of a project path — ONE single version for the whole system.
 *
 * Unlike `normalizeRoot` (which returns the CANONICAL form to WRITE into the index): this function returns a key to COMPARE,
 * so it additionally straightens three things comparisons often trip on: separators (`/` ↔ `\`), trailing slash, and
 * case on Windows (a case-insensitive file system).
 *
 * Why it had to be consolidated (audit 2026-08-02 — F4): the repo once had **5 home-made versions** —
 * `projects.ts::key` · `mergeprojects.ts::key` · `search.ts::norm` · `recall.ts::norm` ·
 * `graph-memory.ts::norm` — and they HAD DRIFTED APART: two `norm` versions did not cut the trailing slash, the
 * graph version converted `\`→`/` the other way. Measured consequence: `D:\X\` matched through `key()` but MISSED through recall's
 * `norm()` — the same folder, two answers. One truth must have one function.
 *
 * In the container (ZEMORY_PATH_MAP set) the key is the HOST spelling: the store keeps `D:\Workspace\…` while a command
 * run here names the repo `/host/workspace/…` (measured 2026-11-04: `memory search` scoped to this project found 0 hits
 * that `--all` found in the same project). A drive-letter path is never `resolve`d on Linux (it would be read as a
 * relative name); it compares case-insensitively like on Windows.
 */
export function projectKey(path: string): string {
  if (process.env.ZEMORY_PATH_MAP) {
    const direct = toHostPath(path);
    const host = /^[A-Za-z]:/.test(direct) ? direct : toHostPath(realOf(resolve(path)));
    const key = host.replace(/\//g, "\\").replace(/[\\/]+$/, "");
    return /^[A-Za-z]:/.test(key) || process.platform === "win32" ? key.toLowerCase() : key;
  }
  const abs = realOf(resolve(path)).replace(/\//g, "\\").replace(/[\\/]+$/, "");
  return process.platform === "win32" ? abs.toLowerCase() : abs;
}

/** Walk up from `start` to find the nearest project root — the folder CARRYING the marker,
 *  whichever rung of the N5 ladder the marker sits on. */
export function findProjectRoot(start: string = process.cwd()): string | null {
  let dir = normalizeRoot(start);
  const ceilings = projectCeilings();
  while (true) {
    if (findMarker(dir)) return dir;
    // STOP at a repo boundary: a folder with `.git` and no harness marker is the root of a repo not yet
    // wired to a harness — never climb to the folder above and take its marker. Climbing made a repo that
    // sits inside another repo's folder be checked against the standard of the folder that holds it.
    // Measured 2026-09-19: zemory lost its marker (gitignored, gone after a `reset --hard`), so every
    // command and the daemon's start-up checks resolved to the marker of `…/Tools/` and scanned 10k files
    // of every sibling project — `validate` took 123 s, and runCheck at start-up blocked the daemon's
    // event loop (the app opened blank and slow).
    if (existsSync(join(dir, ".git"))) return null;
    const parent = dirname(dir);
    if (parent === dir || ceilings.has(parent.toLowerCase())) return null;
    dir = parent;
  }
}


/** The repo a session works for, by the folder it stands in now: a session that moved into a folder of its repo, or into a checkout of it
 *  (`data/worktrees/…`), still belongs to the repo. Its name was the last part of that folder, so after a /clear the Chat page lost the new
 *  session and opened the old one again (03/01). A folder of no repo stands for itself. */
export function repoRootOf(cwd: string): string {
  const here = cwd.replace(/(?<=[^\\/:])[\\/]+$/, ""), up = findProjectRoot(here), at = up && up !== normalizeRoot(here) ? up : here; // the root itself stays as it was written: one folder may have two paths
  try {
    const main = /^gitdir:\s*(.+?)[\\/]\.git[\\/]worktrees[\\/]/m.exec(readFileSync(join(at, ".git"), "utf8"))?.[1];
    if (main) return normalizeRoot(main);
  } catch { /* .git is a folder, or there is none: the repo itself */ }
  return at;
}
/**
 * Folders the climb never enters, like git's GIT_CEILING_DIRECTORIES: `ZEMORY_PROJECT_CEILING`, a path-delimiter list. The
 * test runner sets it to its run folder inside this repo (slot Data_099_Tmp, user 02/11) - without it a fixture project in
 * `data/tmp/…` climbed into this repo and took its marker (measured 2026-10-29: 31 of 61 paths-* cases red).
 */
export function projectCeilings(): Set<string> {
  return new Set((process.env.ZEMORY_PROJECT_CEILING ?? "").split(delimiter).filter(Boolean).map((p) => normalizeRoot(p).toLowerCase()));
}

/** The project root for the current directory, falling back to the directory itself
 *  when there is no harness above it — always canonical, so what callers look up in
 *  the index matches what was written into it. */
export function currentProjectRoot(): string {
  return findProjectRoot() ?? normalizeRoot(process.cwd());
}

/**
 * Which project a MACHINE-level surface (the daemon) should report on.
 *
 * A CLI command is cwd-bound on purpose — cwd is the user saying which repo to write to. The daemon
 * is not: Startup launches it with the working directory Windows hands out, so `currentProjectRoot()`
 * resolves to `C:\WINDOWS\System32` and every per-project surface answers about a folder that is not
 * a project (measured 2026-09-09: `/status` `connected:false`, Features "Harness files 0/6" from the
 * not-connected branch of status.ts, validate Off — and "Recheck all" re-ran the same wrong root, so
 * it could never clear them).
 *
 * `here` WINS whenever it is a real project, so `zemory ui` from another repo still reports on that
 * repo. `own` (the repo this build runs from) is used only as a fallback, and only when it too is a
 * connected project — the point is to stop answering about a non-project, never to invent a root.
 * Dependency injected so the decision is testable without a filesystem.
 */
export function daemonProjectRoot(here: string, own: string, connected: (p: string) => boolean): string {
  if (connected(here)) return here;
  return connected(own) ? own : here;
}

/** Load the project context (config + resolved docs dir) from a project root. */
export function loadContext(rootIn: string): Context {
  // every file is opened at the local path; the host path is kept for the store (plan/30 §3e) - one path natively
  const projectRoot = toLocalPath(rootIn);
  const hostRoot = toHostPath(projectRoot);
  const markerPath = findMarker(projectRoot) ?? join(projectRoot, CONFIG_FILE);
  const markerRel = relative(projectRoot, markerPath).replace(/\\/g, "/");
  let raw: unknown;
  try {
    raw = JSON.parse(stripBom(readFileSync(markerPath, "utf8")));
  } catch (error) {
    throw new Error(
      `Invalid ${markerRel}: ${error instanceof Error ? error.message : "cannot read config"}`,
      { cause: error },
    );
  }
  // Rung ③ of the N5 ladder: the marker at the root may be just a POINTER `{"home": "<folder>"}` —
  // used when the default harness folder name is taken by the repo (N4). Follow the pointer exactly ONE
  // step; a pointer to a pointer is a loop nobody needs, so it is not followed further.
  const pointer = (raw as { home?: unknown } | null)?.home;
  if (typeof pointer === "string" && pointer.trim()) {
    const homeMarker = join(resolveHarnessRel(projectRoot, pointer), ".harness.json");
    if (existsSync(homeMarker)) {
      try {
        raw = JSON.parse(stripBom(readFileSync(homeMarker, "utf8")));
      } catch (error) {
        throw new Error(
          `Invalid ${relative(projectRoot, homeMarker).replace(/\\/g, "/")} (pointed to by ${markerRel}): ` +
            `${error instanceof Error ? error.message : "cannot read config"}`,
          { cause: error },
        );
      }
    }
  }
  const config = assertConfig(raw, markerRel);
  return {
    projectRoot,
    hostRoot,
    docsDir: resolve(projectRoot, config.docs),
    config,
    log: (msg) => console.log(msg),
  };
}

/** Resolve a harness path, BLOCKING escape outside the repo root.
 *  This is the constraint left after dropping the "must live inside docs/" rule: the harness may be placed
 *  anywhere in the repo, but must not point outside the repo tree. */
function resolveHarnessRel(projectRoot: string, rel: string): string {
  const abs = resolve(projectRoot, rel);
  const out = relative(projectRoot, abs);
  if (out.startsWith("..") || isAbsolute(out)) {
    throw new Error(`Invalid harness path "${rel}": it must lie inside the project tree.`);
  }
  return abs;
}

/**
 * EVERY path of the harness — ONE function, ONE truth (ADAPT v2 · N2).
 *
 * Before v2, `docs/agent` · `docs/plan` · `.claude/skills` were literals scattered across ≥6 modules
 * (measured when writing this function: 147 places / 37 files). Each copy is a chance to drift — exactly the lesson
 * `projectKey` already paid for: *"5 copies of norm had drifted apart — one truth must have one function"*.
 *
 * Derivation keeps the old way UNCHANGED when the marker declares no `paths`: `plan` is a sibling of `agent`,
 * `archive` lives inside `agent`. So a repo running the 1.1.0 standard does not have to change a single word.
 */
/** A repo's harness path table, from the root path alone — for callers that do not hold a `Context`
 *  (gate, checks, graph). FAIL-OPEN (article 9): a repo not connected or a broken marker ⇒ returns the default set
 *  the old way, so the gate still runs instead of throwing midway. */
export function harnessPathsAt(projectRoot: string): HarnessPaths {
  try {
    return harnessPaths(loadContext(projectRoot));
  } catch {
    // Repo not connected / broken marker ⇒ still goes through harnessPaths() ITSELF with the old-way default
    // context — do NOT hand-copy the path set here. The first version of this function hand-copied 5 paths and that
    // was exactly the "5 copies of norm had drifted apart" bug class (audit F4): change the default in
    // harnessPaths() and the copy forgets to follow, and no test watches the fallback regularly.
    const local = toLocalPath(projectRoot);
    return harnessPaths({
      projectRoot: local,
      hostRoot: toHostPath(local),
      docsDir: join(local, "docs", "agent"),
      config: { docs: join("docs", "agent"), adapters: {}, thresholds: {} },
      log: () => {},
    });
  }
}

/** The harness archive (plan/28 §0q, user 2026-10-18): `docs/archive/`, beside the harness folder, not inside it — it is
 *  history reached by search, never read at session start. A repo not yet moved still has `<agent>/archive/`: read there
 *  until sync moves it (the fallback goes once every repo on the board is moved). */
export function archiveDirOf(agent: string): string {
  const now = join(dirname(agent), "archive");
  const old = join(agent, "archive");
  return !existsSync(now) && existsSync(old) ? old : now;
}

export function harnessPaths(ctx: Context): HarnessPaths {
  const p = ctx.config.paths ?? {};
  const rel = (v: string | undefined, fallback: string): string =>
    resolveHarnessRel(ctx.projectRoot, v?.trim() ? v : fallback);
  const agent = p.agent?.trim() ? resolveHarnessRel(ctx.projectRoot, p.agent) : ctx.docsDir;
  return {
    agent,
    plan: p.plan?.trim() ? resolveHarnessRel(ctx.projectRoot, p.plan) : join(dirname(agent), "plan"),
    archive: p.archive?.trim() ? resolveHarnessRel(ctx.projectRoot, p.archive) : archiveDirOf(agent),
    skills: rel(p.skills, join(".claude", "skills")),
    entries: (p.entries?.length ? p.entries : ["AGENTS.md", "CLAUDE.md"]).map((e) =>
      resolveHarnessRel(ctx.projectRoot, e),
    ),
    todo: ledgerFile(agent, "todo"),
    changes: ledgerFile(agent, "changes"),
  };
}

/** A ledger file of a harness folder: the current name when it is there or when no older name is (so a new file gets the
 *  current name), else the older name the repo still has (plan/28 §0q). */
export function ledgerFile(agentDir: string, kind: keyof typeof LEDGER_NAMES): string {
  const names = LEDGER_NAMES[kind];
  for (const n of names) if (existsSync(join(agentDir, n))) return join(agentDir, n);
  return join(agentDir, names[0]);
}
