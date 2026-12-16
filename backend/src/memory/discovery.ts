// Where do agent transcripts live? Two strategies, both feeding the same
// adapters:
//
//   FAST (default scan): enumerate the default signature locations (home/AppData)
//   PLUS every store a previous deep scan already discovered (persisted in the
//   `known_stores` table). Sub-second — never walks the disk.
//
//   DEEP (find storage): walk the machine, match each adapter signature
//   ANYWHERE, and flag transcript-shaped dirs no adapter recognizes. Returns the
//   store roots it found so the caller can remember them — so you only deep-scan
//   to DISCOVER locations, then fast-scan routinely.

import { existsSync } from "node:fs";
import { homedir } from "node:os";
import { join, sep } from "node:path";
import { isDir, safeReaddir, safeStat } from "./adapters/_shared.js";
import type { Adapter, TranscriptFile } from "./adapters/types.js";

export interface StoreRef {
  source: string;
  root: string;
}

export interface UnknownStore {
  path: string;
  files: number;
  sample: string;
}

export interface DiscoveryResult {
  files: TranscriptFile[];
  /** Store roots enumerated this run (for persistence). */
  stores: StoreRef[];
  unknown: UnknownStore[];
  roots: string[];
  deep: boolean;
}

export interface DiscoverOptions {
  home: string;
  deep?: boolean;
  /** Store roots discovered earlier (always re-enumerated, even in fast mode). */
  knownStores?: StoreRef[];
  /** Extra roots to walk in deep mode (e.g. other drives). */
  roots?: string[];
  /** The web-capture import store (usually `<DB folder>/imports`). Passed IN rather than
   *  read globally: tests use a temp DB, reading `currentMemoryDir()` would scan the REAL store by mistake and
   *  swallow outside data into the result (3 drive-sync tests went red exactly because of this bug). */
  importsRoot?: string;
  maxDepth?: number;
}

const SKIP_DIRS = new Set([
  "node_modules", ".git", ".svn", ".hg", "$recycle.bin", "system volume information",
  "windows", "program files", "program files (x86)", "programdata", "$windows.~ws",
  "temp", "tmp", "cache", ".cache", "dist", "build", ".next", "venv", ".venv",
  "site-packages", "__pycache__", ".gradle", ".m2", "go",
]);

const STORE_NAMES = new Set(["sessions", "conversations", "history", "chats", "threads"]);

const IGNORE_TAILS = [
  join(".claude", "sessions"),
  join("hermes", "sessions"),
  join("ms-vscode.powershell", "sessions"),
].map((t) => sep + t.toLowerCase());

/**
 * Roots the FAST scan joins each adapter signature onto.
 *
 * 🔴 Fixed 2026-09-12: the old version dropped `%APPDATA%`/`%LOCALAPPDATA%` when they sat UNDER home — and on
 * Windows they ALWAYS sit under home (`C:\Users\<u>\AppData\Roaming`), so in practice fast scan was left with
 * exactly one root. Nobody noticed for a whole year because every adapter so far kept its store directly under
 * home (`.claude` · `.codex` · `.continue` · `.lmstudio`). The first adapter with a store in
 * `%APPDATA%` (VS Code's Copilot Chat) exposed it at once: `memory scan` reported "scanned 323 file(s)" and
 * did NOT touch it at all — a SILENT failure, the command stayed green.
 *
 * The old filter was an optimization in the wrong place: fast scan only does `join(root, signature)` + one `isDir` per
 * (adapter, root) pair — two more roots is a few dozen more stat calls, not a walk.
 * Duplicates are still harmless: `recordStore` dedupes by path and `seen` dedupes by file.
 *
 * 🔴 And ONLY when scanning the REAL home. A caller passing a different `home` means they want an ISOLATED root
 * (tests, another user's profile) — pulling the machine's `%APPDATA%` into it is contamination. The previous version erred in exactly
 * the opposite direction (`!startsWith`), so it *silently* did both wrong things: a real scan lacked roots, an isolated
 * scan had extra roots. The `scope-ingest` gate caught the second half as soon as the first adapter kept its store
 * in `%APPDATA%` — before that it contaminated without any row falling in, so nobody saw it.
 * Compares with `homedir()` instead of guessing by prefix: a company roaming profile that points `%APPDATA%`
 * outside home must still be scanned.
 */
function defaultRoots(home: string): string[] {
  const roots = [home];
  if (home.toLowerCase() !== homedir().toLowerCase()) return roots;
  for (const p of [process.env.APPDATA, process.env.LOCALAPPDATA]) {
    if (p && !roots.some((r) => r.toLowerCase() === p.toLowerCase())) roots.push(p);
  }
  return roots;
}

export function discover(adapters: Adapter[], opts: DiscoverOptions): DiscoveryResult {
  return opts.deep ? deepDiscover(adapters, opts) : fastDiscover(adapters, opts);
}

// Shared: enumerate a known store root via the adapter that owns its source.
function enumStore(
  bySource: Map<string, Adapter>,
  store: StoreRef,
  seen: Set<string>,
  files: TranscriptFile[],
): void {
  const adapter = bySource.get(store.source);
  if (!adapter || !isDir(store.root)) return;
  for (const f of adapter.enumerate(store.root)) {
    if (seen.has(f.path)) continue;
    seen.add(f.path);
    files.push(f);
  }
}

function fastDiscover(adapters: Adapter[], opts: DiscoverOptions): DiscoveryResult {
  const bySource = new Map(adapters.map((a) => [a.source, a]));
  const roots = defaultRoots(opts.home);
  const seen = new Set<string>();
  const files: TranscriptFile[] = [];
  const stores: StoreRef[] = [];
  const seenStore = new Set<string>();

  const recordStore = (s: StoreRef) => {
    const key = s.root.toLowerCase();
    if (!seenStore.has(key)) {
      seenStore.add(key);
      stores.push(s);
    }
  };

  // Default signature locations.
  for (const a of adapters) {
    for (const root of roots) {
      const storeRoot = join(root, a.signature);
      if (!isDir(storeRoot)) continue;
      enumStore(bySource, { source: a.source, root: storeRoot }, seen, files);
      recordStore({ source: a.source, root: storeRoot });
    }
  }
  // The web-capture IMPORT store sits NEXT TO the DB, not in home: `scan-web` writes into
  // `currentMemoryDir()/imports/<platform>`. Yet the adapter signature is written as
  // `.zemory/imports/<platform>` — right while the DB is still at ~/.zemory, WRONG as soon as the user runs
  // `memory relocate` to move the DB off drive C:.
  // Measured consequence 2026-07-28: capturing claude.ai reported "ingested 2" but the DB had 0 sessions,
  // and ChatGPT the same — every capture after the relocate fell where nobody
  // looks. A SILENT failure: the command reports success, the data never arrives.
  const importsRoot = opts.importsRoot;
  for (const a of adapters) {
    if (!importsRoot) break;
    if (a.origin !== "web") continue; // only web adapters read from the import store
    const platform = a.signature.split(sep).pop() ?? "";
    if (!platform) continue;
    const storeRoot = join(importsRoot, platform);
    if (!isDir(storeRoot)) continue;
    enumStore(bySource, { source: a.source, root: storeRoot }, seen, files);
    recordStore({ source: a.source, root: storeRoot });
  }
  // Plus everything a deep scan found before.
  for (const ks of opts.knownStores ?? []) {
    enumStore(bySource, ks, seen, files);
    recordStore(ks);
  }

  return { files, stores, unknown: [], roots, deep: false };
}

function deepDiscover(adapters: Adapter[], opts: DiscoverOptions): DiscoveryResult {
  const bySource = new Map(adapters.map((a) => [a.source, a]));
  const roots = opts.roots && opts.roots.length ? opts.roots : [opts.home];
  const maxDepth = opts.maxDepth ?? 8;
  const sigs = adapters.map((a) => ({ a, tail: sep + a.signature.toLowerCase() }));

  const seen = new Set<string>();
  const files: TranscriptFile[] = [];
  const stores: StoreRef[] = [];
  const seenStore = new Set<string>();
  const unknown: UnknownStore[] = [];

  const recordStore = (s: StoreRef) => {
    const key = s.root.toLowerCase();
    if (!seenStore.has(key)) {
      seenStore.add(key);
      stores.push(s);
    }
  };

  // Re-enumerate already-known stores too (cheap, ensures nothing is lost).
  for (const ks of opts.knownStores ?? []) {
    enumStore(bySource, ks, seen, files);
    recordStore(ks);
  }

  const matchAdapter = (dirPath: string): Adapter | null => {
    const low = dirPath.toLowerCase();
    for (const s of sigs) if (low.endsWith(s.tail)) return s.a;
    return null;
  };

  const walk = (dir: string, depth: number): void => {
    const entries = safeReaddir(dir);
    const owner = matchAdapter(dir);
    if (owner) {
      enumStore(bySource, { source: owner.source, root: dir }, seen, files);
      recordStore({ source: owner.source, root: dir });
      return; // don't descend into a known store
    }
    const low = dir.toLowerCase();
    if (IGNORE_TAILS.some((t) => low.endsWith(t))) return;
    const base = dir.split(sep).pop()?.toLowerCase() ?? "";
    if (STORE_NAMES.has(base)) {
      const hits = entries.filter((e) => e.endsWith(".json") || e.endsWith(".jsonl"));
      if (hits.length >= 3) {
        unknown.push({ path: dir, files: hits.length, sample: hits[0] });
        return;
      }
    }
    if (depth <= 0) return;
    for (const name of entries) {
      if (name.startsWith("$") || SKIP_DIRS.has(name.toLowerCase())) continue;
      const child = join(dir, name);
      if (safeStat(child)?.isDirectory()) walk(child, depth - 1);
    }
  };

  for (const root of roots) if (existsSync(root)) walk(root, maxDepth);
  return { files, stores, unknown, roots, deep: true };
}
