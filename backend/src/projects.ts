// Known-projects registry — a global list of projects zemory has seen, so the
// UI can offer a picker (instead of only the launch directory). Stored at
// ~/.zemory/projects.json. Visiting or setting up a project registers it.
//
// Entries carry `pinned` (user keeps it on the tab bar) and `lastSeen` (recency)
// so the UI can show a few projects and tuck the rest behind a "…" menu.
// Temp/scratch directories are NOT registered — test runs used to pollute the
// real registry with hundreds of throwaway roots (see 06_CHANGES 2026-07-20).

import { existsSync, mkdirSync, readFileSync, realpathSync, writeFileSync } from "node:fs";
import { homedir, tmpdir } from "node:os";
import { basename, dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { isConnected, projectKey, readMarker } from "./core/config.js";
import { currentMemoryDir } from "./memory/db.js";
import { samePlace, toLocalPath } from "./util/hostpath.js"; import { wslOffline } from "./util/wsl-offline.js";

/** The pre-2026-08-05 location, kept ONLY so an existing registry still loads. */
function legacyRegistryFile(): string {
  return join(homedir(), ".zemory", "projects.json");
}

/**
 * Where the registry lives: BESIDE THE DATA DIR (`<data>/projects.json`), not in the
 * home folder — user rule 2026-08-05, `Rule_Gate_21_WhatEntersGit` (WHERE secrets live): the DB,
 * its key, its config and this registry are ONE cluster that must move together, so
 * `memory relocate` can't leave half of it on the system drive. Only `location.json`
 * stays in home (it is the pointer that says where the data dir IS).
 *
 * Resolved per call (not frozen at import) so tests — and anyone isolating a run — can
 * point it elsewhere via ZEMORY_REGISTRY_FILE instead of writing the real one.
 */
function registryFile(): string {
  const override = process.env.ZEMORY_REGISTRY_FILE;
  if (override && override.trim()) return override.trim();
  return join(currentMemoryDir(), "projects.json");
}

/** Read path: the new location, falling back to the legacy one until it is migrated. */
function registryReadFile(): string {
  const f = registryFile();
  if (existsSync(f) || process.env.ZEMORY_REGISTRY_FILE) return f;
  return existsSync(legacyRegistryFile()) ? legacyRegistryFile() : f;
}

/**
 * The repo zemory itself lives in. It is the tool's OWN home, so it is pinned for good and its
 * pin button is LOCKED — user rule 2026-09-17 (zemory always sits at the top and its pin button is locked).
 * Walk up from this compiled module (`<repo>/dist/projects.js`) to the folder whose package.json
 * says `name: "zemory"` — works both when run from the repo and through the global junction,
 * and does NOT depend on cwd (the daemon's cwd is wherever the user launched it).
 * Fail-open to "" (constitution article 9): unknown self ⇒ nothing is locked, the picker still works.
 */
let selfRootCache: string | null = null;
export function selfRepoRoot(): string {
  if (selfRootCache !== null) return selfRootCache;
  // the container (plan/30 §3i): zemory's own repo is the clone mounted at ZEMORY_SELF, not the image's /app
  const mounted = process.env.ZEMORY_SELF?.trim();
  if (mounted && existsSync(join(mounted, "package.json"))) return (selfRootCache = mounted);
  selfRootCache = "";
  try {
    let dir = dirname(fileURLToPath(import.meta.url));
    for (let i = 0; i < 5 && dir; i++) {
      const pkg = join(dir, "package.json");
      if (existsSync(pkg)) {
        const name = (JSON.parse(readFileSync(pkg, "utf8")) as { name?: string }).name;
        if (name === "zemory") { selfRootCache = realpathSync(dir); break; }
      }
      const up = dirname(dir);
      if (up === dir) break;
      dir = up;
    }
  } catch { /* fail-open */ }
  return selfRootCache;
}

/** Is this the repo zemory itself lives in? Compared by the same key as the registry. */
export function isSelfRoot(root: string): boolean {
  const self = selfRepoRoot();
  // the registry keeps host paths; in the container self is a mount (and the same repo may sit under a second one)
  if (!self || !root) return false;
  return process.env.ZEMORY_PATH_MAP ? samePlace(self, root) : projectKey(self) === projectKey(root);
}

export interface ProjectEntry {
  root: string;
  /** User pinned it — always visible on the tab bar. */
  pinned?: boolean;
  lastSeen?: string; // ISO timestamp of the last visit — drives "recent" ordering
  removed?: boolean; // the person took it out (forgetProject): kept in the file, so a visit does not bring it back
}

export interface KnownProject extends ProjectEntry {
  name: string;
  /** Where this process opens the repo on disk: the root itself natively, its mount in the container (plan/30). `root`
   *  stays the host's path, the key every store row and the cockpit use. */
  local: string;
  /** Structure standard the project declares in docs/.harness.json (default "app"). */
  profile: "app" | "non-app";
  /** zemory's OWN repo — pinned for good, and the pin button is locked (user rule 2026-09-17). */
  locked?: boolean;
}

/**
 * Read the structure profile from a project's docs/.harness.json. Fail-open to
 * "app" (the default when no key is written) so a missing/garbled config never
 * throws — the UI badge just shows APP. Mirrors config.ts assertConfig's rule.
 */
export function projectProfile(root: string): "app" | "non-app" {
  try {
    const marker = readMarker(root);
    return marker?.data.profile === "non-app" ? "non-app" : "app";
  } catch {
    return "app";
  }
}

/**
 * Does the repo follow the ADAPT layout (`layout: adapt|foreign` in `.harness.json`)?
 *
 * A SEPARATE field, NOT stuffed into `projectProfile`: the ADAPT layout is a DIFFERENT axis — `04_adapt/AGENTS.md`
 * §2 still requires asking *"is this repo APP or NON-APP"*, it only drops the part that FORCES folder names. Merging the two axes into one
 * slot loses that repo's profile information entirely.
 *
 * Accepts both names because `conform.ts` accepts both: `adapt` is the v2 name, `foreign` is the earlier-generation marker.
 * Fail-open to `false` — a failed read only shows the card at the normal tier, it does not throw.
 */
export function projectIsAdapt(root: string): boolean {
  try {
    const layout = (readMarker(root)?.data as { layout?: unknown } | undefined)?.layout;
    return layout === "adapt" || layout === "foreign";
  } catch {
    return false;
  }
}

/**
 * Comparison key for a project root. Windows paths are case-insensitive and the
 * same repo shows up as both `D:\…` and `d:\…` depending on how the shell spelled
 * it — without folding, one project renders as two tabs.
 *
 * The separate copy that lived here was merged into `core/config::projectKey` on 2026-08-02 (F4).
 */
const key = projectKey;

/** Resolve 8.3 short names (`HUY~1.NGU`) to their long form so prefix checks match. */
function longPath(p: string): string {
  try {
    return realpathSync.native(p);
  } catch {
    return p;
  }
}

/** A checkout a piece of work is done in, `<repo>/data/worktrees/<name>`, or `<repo>/.claude/worktrees/<name>` when a host's tool made it by its
 *  default: a part of that repo, gone when its work is. Known here only so that it never counts as a project of its own. */
const WORKTREE = /[\\/](?:data|\.claude)[\\/]worktrees[\\/][^\\/]+$/i;

/**
 * True for scratch/throwaway roots (system temp). The test suite scaffolds dozens
 * of harnesses per run; registering them made the UI tab bar unusable and there is
 * no case where a temp dir is a project worth remembering. Escape hatch: set
 * ZEMORY_REGISTRY_ALLOW_TMP=1.
 * An agent's worktree is one too (25/12: the auto-sync took the worktree of a law change for a repo behind HS); no escape for it.
 */
export function isScratchRoot(root: string): boolean {
  const target = key(longPath(root));
  if (WORKTREE.test(target)) return true;
  if (process.env.ZEMORY_REGISTRY_ALLOW_TMP === "1") return false;
  const tmp = key(longPath(tmpdir()));
  return target === tmp || target.startsWith(tmp + (process.platform === "win32" ? "\\" : "/"));
}

function read(): ProjectEntry[] {
  const FILE = registryReadFile();
  if (!existsSync(FILE)) return [];
  try {
    const v = JSON.parse(readFileSync(FILE, "utf8"));
    // v1 was a bare string[]; keep reading it so an upgrade loses nothing.
    const raw: unknown[] = Array.isArray(v) ? v : Array.isArray(v?.projects) ? v.projects : [];
    const out: ProjectEntry[] = [];
    const seen = new Set<string>();
    for (const item of raw) {
      const entry: ProjectEntry | null =
        typeof item === "string"
          ? { root: item }
          : item && typeof item === "object" && typeof (item as ProjectEntry).root === "string"
            ? (item as ProjectEntry)
            : null;
      if (!entry) continue;
      const k = key(entry.root);
      const prev = out.find((e) => key(e.root) === k);
      if (prev) {
        // Same project spelled two ways — merge rather than list it twice.
        prev.pinned = prev.pinned || entry.pinned;
        if (entry.lastSeen && (!prev.lastSeen || entry.lastSeen > prev.lastSeen)) prev.lastSeen = entry.lastSeen;
        continue;
      }
      seen.add(k);
      out.push({ ...entry });
    }
    return out;
  } catch {
    return [];
  }
}

function write(list: ProjectEntry[]): void {
  const FILE = registryFile();
  mkdirSync(dirname(FILE), { recursive: true });
  writeFileSync(FILE, JSON.stringify({ version: 2, projects: list }, null, 2) + "\n");
}

/** Record a project root (idempotent). Refreshes `lastSeen` on every visit. One the person took out stays out: a status or a sync run there
 *  is no word of theirs. `back`: `zemory init` there is, and so is pinning it (the Add button). */
export function rememberProject(root: string, back = false): void {
  if (isScratchRoot(root)) return;
  const list = read(), now = new Date().toISOString();
  const hit = list.find((e) => key(e.root) === key(root));
  if (hit) hit.lastSeen = now;
  else list.push({ root, lastSeen: now });
  if (hit && back) delete hit.removed;
  write(list);
}

/**
 * Known projects that still exist + are still set up, most recent first.
 * zemory's own repo is FIRST, always, and comes back marked `locked` so the UI can
 * show its pin button disabled instead of pretending the click will do something.
 */
export function listKnownProjects(): KnownProject[] {
  return read()
    .filter((e) => !e.removed && isConnected(e.root))
    .map((e) => {
      const self = isSelfRoot(e.root);
      // HARD-pinned, not reading the flag in the registry: even if the file is hand-edited to `pinned:false`
      // the tool's own home still stays on top — one source of truth, no two branching paths.
      // the name from a `/` path: in the container (Linux) basename does not split a Windows host path on `\`
      return { ...e, name: basename(e.root.replace(/\\/g, "/")), local: toLocalPath(e.root), profile: projectProfile(e.root), pinned: self || e.pinned, locked: self || undefined };
    })
    .sort((a, b) => {
      if (!!a.locked !== !!b.locked) return a.locked ? -1 : 1;
      if (!!a.pinned !== !!b.pinned) return a.pinned ? -1 : 1;
      return (b.lastSeen ?? "").localeCompare(a.lastSeen ?? "");
    });
}

/**
 * Pin/unpin a project so the UI always shows it. Returns false if unknown — or if this is
 * zemory's OWN repo, whose pin is locked (user rule 2026-09-17). The lock must live HERE and not
 * only on the button: any surface can call this endpoint, a disabled button is only a hint.
 */
export function pinProject(root: string, pinned: boolean): boolean {
  if (isSelfRoot(root)) return false;
  const list = read(), hit = list.find((e) => key(e.root) === key(root));
  if (!hit) return false;
  hit.pinned = pinned;
  if (pinned) delete hit.removed;
  write(list);
  return true;
}

/**
 * Take a project out of zemory: nothing measures, syncs or repairs it any more. This only edits
 * zemory's own list — the project folder, its docs and its memory data are left untouched.
 */
export function forgetProject(root: string): boolean {
  const list = read(), hit = list.find((e) => key(e.root) === key(root) && !e.removed);
  if (!hit) return false;
  Object.assign(hit, { pinned: false, removed: true });
  write(list);
  return true;
}

/**
 * A project folder MOVED (`zemory project move`): its entry follows, keeping pin and recency. `apply=false` only
 * answers whether the entry exists. An entry already present for the target is kept and the old one dropped.
 */
export function renameProject(from: string, to: string, apply = true): boolean {
  const list = read(), hit = list.find((e) => key(e.root) === key(from) && e.root !== to); // the same path in other letters is a move too
  if (!hit || !apply) return !!hit;
  const target = list.find((e) => e !== hit && key(e.root) === key(to));
  if (target) {
    target.pinned = target.pinned || hit.pinned;
    write(list.filter((e) => e !== hit));
  } else {
    hit.root = to;
    write(list);
  }
  return true;
}

/**
 * Drop entries whose folder is gone, is no longer set up, or is a scratch dir.
 * Returns how many were removed. Advisory cleanup — never touches the folders.
 */
export function pruneDeadProjects(): number {
  const list = read(), next = list.filter((e) => !isDeadEntry(e.root));
  if (next.length === list.length) return 0;
  write(next);
  return list.length - next.length;
}

/** A registry entry is DEAD when its folder is gone, it no longer has a harness, or it is a scratch folder. */
function isDeadEntry(root: string): boolean {
  if (wslOffline(root)) return false; return !isConnected(root) || isScratchRoot(root); // a stopped WSL distro: offline, not dead (realpath there blocks too)
}

/**
 * The entries `pruneDeadProjects` WILL remove — reads the RAW registry, with the same test as the real run.
 *
 * 🔴 The dry run of the "Clean up lost projects" button used to count on `listKnownProjects()`, but that function ALREADY filters out
 * entries whose folder is gone ⇒ always 0, while the real run read the raw registry and did delete. The dry run said
 * "nothing there", the button did the work. Caught 2026-09-19 with `AcmeAuto`: the repo was renamed, the old folder
 * gone, the registry entry left behind — and invisible to both the Projects screen and the confirm dialog.
 */
export function deadProjectEntries(): string[] {
  return read()
    .filter((e) => isDeadEntry(e.root))
    .map((e) => e.root);
}
