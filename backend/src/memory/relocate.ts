// Move the memory data dir OFF the system drive (it grows without bound) to any
// local folder — e.g. inside the app repo under data/ (gitignored). The DB
// location is a FIXED pointer at ~/.zemory/location.json; relocating rewrites it
// and physically moves the DB. SAFE by construction: checkpoint the WAL, copy to
// the new dir, VERIFY (integrity + row count), only THEN flip the pointer, and
// keep the old DB renamed as a .bak (never deleted) so a bad move is reversible.

import Database from "better-sqlite3";
import {
  copyFileSync,
  cpSync,
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  renameSync,
  rmSync,
  statSync,
} from "node:fs";
import { writeFileAtomic, writeJsonAtomic } from "../util/fs-atomic.js";
import { cloudSyncReport } from "./cloudguard.js";
import { isAbsolute, join, resolve } from "node:path";
import {
  MEMORY_DB_PINNED_BY_ENV,
  HOME_ZEMORY_DIR,
  LOCATION_POINTER,
  clearStoragePointerCache,
  currentMemoryDb,
  currentMemoryDir,
  currentStoreRoot,
  pathsOverlap,
} from "./db.js";
import { Q } from "./store/queries.js";

const DB_NAME = "global_memory.db";
const CONFIG_NAME = "config.json";

// ── The WHOLE store CLUSTER, not just the .db file ───────────────────────────────────────
// Why it is written as "carry EVERYTHING, leave out by a list" rather than "carry by a list":
// the old version listed things by name (db + config + models) so EVERY folder created after that —
// `secrets/` · `share.key` · `projects.json` · `browser/` · `imports/` · `logs/` ·
// `cockpit/` · `context-guard/` · `backups/` — was left behind **silently**. That is not
// an inconvenience: an identity key left in a cloud-synced folder is a constitution article 7 hole,
// and it really happened (05/08). An allow list always misses what no one has thought of yet; a
// DENY list carries new things by default — wrong on the safe side.

/** Secrets. If they do not arrive ⇒ CANCEL the whole move, do not leave a key behind in the old place (constitution articles 7/14). */
const CRITICAL = new Set(["share.key", "secrets"]);

/**
 * What DELIBERATELY stays. Three groups, all things-of-the-old-place rather than the live store:
 * this command's own backups, failure evidence (bulky, tied to old incidents),
 * and runtime locks (stale the moment the process moves).
 */
function staysBehind(name: string): boolean {
  if (name === DB_NAME || name.startsWith(`${DB_NAME}-`)) return true; // .db + -wal/-shm: go their own way
  if (name.endsWith(".bak")) return true;
  if (name.startsWith("corrupt-")) return true;
  if (/^global_memory\..+\.db$/.test(name)) return true; // broken copies named like HONG-...
  if (name.endsWith(".lock")) return true;
  return false;
}

export interface ClusterMove {
  /** Names that made it to the new folder. */
  moved: string[];
  /** Names deliberately left behind (see `staysBehind`) — printed so the user knows what remains in the old place. */
  left: string[];
  /** The target already has this name ⇒ NOT overwritten, the source STAYS. If it hits `CRITICAL` the whole move is cancelled. */
  conflict: string[];
  /** Copy failed. If it hits `CRITICAL` the whole move is cancelled. */
  failed: string[];
}

/** Copies (WITHOUT deleting the source yet) everything belonging to the store cluster to the new folder. */
function copyCluster(from: string, to: string): ClusterMove {
  const out: ClusterMove = { moved: [], left: [], conflict: [], failed: [] };
  let entries: string[];
  try {
    entries = readdirSync(from);
  } catch {
    return out;
  }
  for (const name of entries) {
    if (staysBehind(name)) {
      out.left.push(name);
      continue;
    }
    const dst = join(to, name);
    if (existsSync(dst)) {
      // Target already exists: NOT overwritten (it may be a valid old store of this machine). But the source
      // STAYS — for secrets that is exactly the danger, so the caller will cancel, not stay silent.
      out.conflict.push(name);
      continue;
    }
    try {
      cpSync(join(from, name), dst, { recursive: true });
      out.moved.push(name);
    } catch {
      out.failed.push(name);
    }
  }
  return out;
}

/** The live locations (from db.ts). Tests pass an override so they never touch the
 *  real ~/.zemory. `pinned` mirrors the GLOBAL_MEMORY_DB env override. */
export interface StoragePaths {
  dir: string;
  /** Store ROOT (plan/25 §1). Absent ⇒ same as `dir` = the old single-folder layout. Tests inject this path
   *  so they never touch the real pointer in home. */
  storeRoot?: string;
  db: string;
  pointer: string;
  home: string;
  pinned: boolean;
}

function livePaths(): StoragePaths {
  // Resolve FRESH (not the module-load consts) so a `where`/dashboard call right
  // after a relocate in the same process already reports the new location.
  return { dir: currentMemoryDir(), storeRoot: currentStoreRoot(), db: currentMemoryDb(), pointer: LOCATION_POINTER, home: HOME_ZEMORY_DIR, pinned: MEMORY_DB_PINNED_BY_ENV };
}

export interface StorageInfo {
  /** Directory the memory data cluster currently lives in. */
  dir: string;
  dbPath: string;
  exists: boolean;
  sizeKB: number;
  /** How the location was resolved. */
  source: "env" | "pointer" | "default";
  /** Where the fixed bootstrap pointer lives (always in the home dir). */
  pointer: string;
  /** True if `dir` looks like a cloud-synced folder (unsafe for a live WAL DB). */
  onCloud: boolean;
  /** True while GLOBAL_MEMORY_DB pins the location (relocate is disabled). */
  pinnedByEnv: boolean;
}

/**
 * A folder a desktop cloud client keeps in sync — a live WAL DB there corrupts.
 *
 * No longer looks only at the folder NAME: the name is the weakest sign. In the two real store failures (03/08 and
 * 04/08) the paths carried NO "Drive" word at all; what swept it away was the machine backup channel
 * declared in DriveFS's registry. `cloudSyncReport` reads exactly those declared sources; the folder name
 * is now only one of five pieces of evidence.
 */
export function looksLikeCloudSync(dir: string): boolean {
  return cloudSyncReport(dir).atRisk;
}

function dirSource(P: StoragePaths): StorageInfo["source"] {
  if (P.pinned) return "env";
  try {
    const p = JSON.parse(readFileSync(P.pointer, "utf8")) as { dataDir?: unknown };
    if (typeof p.dataDir === "string" && p.dataDir.trim()) return "pointer";
  } catch {
    /* none */
  }
  return "default";
}

export function storageInfo(paths: StoragePaths = livePaths()): StorageInfo {
  let sizeKB = 0;
  let exists = false;
  try {
    sizeKB = Math.round(statSync(paths.db).size / 1024);
    exists = true;
  } catch {
    /* no DB yet */
  }
  return {
    dir: paths.dir,
    dbPath: paths.db,
    exists,
    sizeKB,
    source: dirSource(paths),
    pointer: paths.pointer,
    onCloud: looksLikeCloudSync(paths.dir),
    pinnedByEnv: paths.pinned,
  };
}

/** Write (or clear) the bootstrap pointer. Pass null to reset to the home default. */
function setStoragePointer(dataDir: string | null, paths: StoragePaths = livePaths()): void {
  mkdirSync(paths.home, { recursive: true });
  if (!dataDir) {
    try {
      rmSync(paths.pointer, { force: true }); // reset to default = remove the pointer
    } catch {
      /* already gone */
    }
    return;
  }
  // This pointer decides where zemory looks for the DB. A half-finished write ⇒ truncated JSON ⇒
  // resolveMemoryDir() falls back to the home folder and OPENS AN EMPTY MEMORY next to the real DB.
  // KEEPS the existing `memoryRoot`: this file carries TWO paths (plan/25 §1a-1), overwriting the whole object
  // silently pulls the store root back to the machine folder — and drags the store along to another machine.
  const keep = readPointerAt(paths.pointer).memoryRoot;
  writeJsonAtomic(paths.pointer, keep ? { dataDir, memoryRoot: keep } : { dataDir });
  clearStoragePointerCache();
}

/** Reads the pointer AT THE PATH PASSED IN. DELIBERATELY does NOT use `readStoragePointer()`: that function
 *  always reads the pointer in home, so a call with injected `paths` would read the machine's file by mistake
 *  — wrong in tests, and wrong on every call path that injects paths. */
function readPointerAt(file: string): { dataDir?: string; memoryRoot?: string } {
  try {
    const parsed = JSON.parse(readFileSync(file, "utf8")) as Record<string, unknown>;
    const out: { dataDir?: string; memoryRoot?: string } = {};
    for (const k of ["dataDir", "memoryRoot"] as const) {
      const v = parsed[k];
      if (typeof v === "string" && v.trim()) out[k] = v.trim();
    }
    return out;
  } catch {
    return {};
  }
}

function timestamp(): string {
  return new Date().toISOString().replace(/[:.]/g, "-");
}

export interface RelocateResult {
  from: string;
  to: string;
  dbPath: string;
  movedBytes: number;
  messages: number;
  configMoved: boolean;
  /** True if the (expensive to re-download) model cache was carried along. */
  modelsMoved: boolean;
  backup: string | null;
  /** True when there was no DB to move — only the pointer was set. */
  pointerOnly: boolean;
  /** The whole store cluster along with it: what moved, what deliberately stayed, what failed to copy. */
  cluster: ClusterMove;
}

/**
 * Move the memory data dir to `targetDir`. Non-destructive: the old DB is kept as
 * a timestamped `.bak` (delete it yourself once you've confirmed the move). Throws
 * (leaving everything untouched) if the target is unsafe or verification fails.
 */
export function relocateMemory(targetDir: string, opts: { force?: boolean; paths?: StoragePaths } = {}): RelocateResult {
  const P = opts.paths ?? livePaths();
  if (P.pinned) {
    throw new Error("GLOBAL_MEMORY_DB is set — it pins the DB location. Unset it before relocating.");
  }
  const to = resolve(targetDir.trim());
  if (!to || !isAbsolute(to)) throw new Error(`Invalid target folder: ${targetDir}`);
  const from = P.dir;
  const oldDb = P.db;
  const newDb = join(to, DB_NAME);

  if (to === from) {
    return { from, to, dbPath: oldDb, movedBytes: 0, messages: 0, configMoved: false, modelsMoved: false, backup: null, pointerOnly: true, cluster: { moved: [], left: [], conflict: [], failed: [] } };
  }
  if (looksLikeCloudSync(to) && !opts.force) {
    throw new Error(
      `Refusing: "${to}" looks like a cloud-synced folder. A live WAL database there WILL corrupt. ` +
        `Sync the encrypted bundle via \`memory sync\` instead, or pass --force if you are sure.`,
    );
  }
  mkdirSync(to, { recursive: true });

  // No DB yet → nothing to verify, BUT the cluster may still exist (key/vault/settings
  // created before the first ingest). Skipping them in this branch would leave behind exactly the most dangerous things.
  if (!existsSync(oldDb)) {
    const only = copyCluster(from, to);
    setStoragePointer(to, P);
    for (const name of only.moved) {
      try {
        rmSync(join(from, name), { recursive: true, force: true });
      } catch {
        /* the new copy is already live; this is only junk in the old place */
      }
    }
    return {
      from,
      to,
      dbPath: newDb,
      movedBytes: 0,
      messages: 0,
      configMoved: only.moved.includes(CONFIG_NAME),
      modelsMoved: only.moved.includes("models"),
      backup: null,
      pointerOnly: true,
      cluster: only,
    };
  }
  if (existsSync(newDb) && !opts.force) {
    throw new Error(`A memory DB already exists at ${newDb}. Move/rename it first, or pass --force.`);
  }

  // 1+2. Fold the WAL into the .db, take a WRITE LOCK (BEGIN IMMEDIATE blocks
  //    every other writer), and only then count + copy — so no writer can slip
  //    rows into the WAL between the checkpoint and the file copy. If one did
  //    get in before we locked (non-empty WAL), unlock, re-checkpoint, retry.
  //    Copy-then-verify-then-swap: the old file stays intact until proven good.
  // Definite-assignment: set inside the locked block below, or the throw exits.
  let beforeCount!: number;
  let movedBytes!: number;
  const chk = new Database(oldDb);
  try {
    let locked = false;
    for (let attempt = 0; attempt < 3; attempt++) {
      chk.pragma("wal_checkpoint(TRUNCATE)");
      chk.exec("BEGIN IMMEDIATE");
      let walBytes = 0;
      try {
        walBytes = statSync(`${oldDb}-wal`).size;
      } catch {
        /* no WAL file = fully folded */
      }
      if (walBytes <= 32) {
        locked = true;
        break;
      }
      chk.exec("ROLLBACK"); // a writer landed between checkpoint and lock — retry
    }
    if (!locked) throw new Error("Memory DB is being written to right now — close other zemory processes and retry.");
    try {
      beforeCount = (chk.prepare(Q.countMessages).get() as { c: number }).c;
      movedBytes = statSync(oldDb).size;
      copyFileSync(oldDb, newDb);
    } finally {
      chk.exec("ROLLBACK"); // release the write lock; nothing was modified
    }
  } finally {
    chk.close();
  }
  // 2b. COPY the whole cluster (source not deleted yet): settings · registry · key · vault · model cache ·
  //     browser profiles · import store · logs · cockpit · context-guard · backups…
  const cluster = copyCluster(from, to);

  // 3. VERIFY the copy before committing to it.
  try {
    const check = new Database(newDb, { readonly: true, fileMustExist: true });
    let ok: string;
    let afterCount: number;
    try {
      ok = (check.prepare("PRAGMA integrity_check").get() as { integrity_check: string }).integrity_check;
      afterCount = (check.prepare(Q.countMessages).get() as { c: number }).c;
    } finally {
      check.close();
    }
    if (ok !== "ok" || afterCount !== beforeCount) {
      throw new Error(`Verify failed (integrity=${ok}, messages ${afterCount}/${beforeCount})`);
    }
  } catch (error) {
    rmSync(newDb, { force: true }); // roll back the partial copy; old DB untouched
    throw error instanceof Error ? error : new Error("Verify failed");
  }

  // 3b. SECRETS could not arrive ⇒ CANCEL while the pointer has NOT flipped yet, so nothing has changed. Both cases
  //     count: a FAILED copy, and a target that ALREADY HAS that name (then the source stays — that is the hole itself).
  //     A half-done move with the key left in a cloud-synced folder was a real incident on 05/08;
  //     better not to move at all than to move with a gap.
  const criticalStuck = [...cluster.failed, ...cluster.conflict].filter((n) => CRITICAL.has(n));
  if (criticalStuck.length) {
    rmSync(newDb, { force: true });
    for (const n of cluster.moved) rmSync(join(to, n), { recursive: true, force: true });
    throw new Error(
      `Refusing: cannot carry ${criticalStuck.join(", ")} to ${to} (already present there, or copy failed). ` +
        `Leaving a secret behind in the old folder is exactly the leak this move is meant to close. ` +
        `Nothing was changed — clear those names at the target (or move them by hand) and retry.`,
    );
  }

  // 4. Commit: flip the pointer, THEN vacate the old copies (source removed only after the
  //    new home is the official one, so a crash in between leaves a readable duplicate,
  //    never a hole).
  setStoragePointer(to, P);
  for (const name of cluster.moved) {
    try {
      rmSync(join(from, name), { recursive: true, force: true });
    } catch {
      /* source could not be deleted: the new copy is already live, this is only junk in the old place */
    }
  }

  const backup = `${oldDb}.relocated-${timestamp()}.bak`;
  const base = {
    from,
    to,
    dbPath: newDb,
    movedBytes,
    messages: beforeCount,
    configMoved: cluster.moved.includes(CONFIG_NAME),
    modelsMoved: cluster.moved.includes("models"),
    pointerOnly: false,
    cluster,
  };
  try {
    renameSync(oldDb, backup);
  } catch {
    return { ...base, backup: null };
  }
  return { ...base, backup };
}

// ─────────────────────────────────────────────────────────────────────────────
// STORE ROOT (plan/25 §1a) — moves EXACTLY two items: `global_memory.db` and `channel/`.
// UNLIKE `relocateMemory` above, which moves the machine's WHOLE CLUSTER. Here the cluster MUST stay:
// `share.key` · `secrets/` · `browser/` (sign-in sessions) · `models/` · `backups/`
// must never go to another machine (constitution article 14).
// ─────────────────────────────────────────────────────────────────────────────

/** Names allowed to move to the store root. An EXPLICIT list, not "everything except X":
 *  the lesson of `copyCluster` is that what is not named follows the default branch,
 *  and here a wrong default branch means carrying secrets away. */
const STORE_MEMBERS = [DB_NAME, `${DB_NAME}-wal`, `${DB_NAME}-shm`, "channel", "files"] as const;

export interface RelocateStoreResult {
  from: string;
  to: string;
  dbPath: string;
  /** Names that moved. */
  moved: string[];
  /** How it moved: rename (same drive, nearly instant) or copy (different drive). */
  mode: "rename" | "copy";
  messages: number;
  /** Fallback copy of the DB in the old place; null when there is no DB to move. */
  backup: string | null;
  pointerOnly: boolean;
}

/**
 * Moves the STORE ROOT to `targetDir` and writes `memoryRoot` into the pointer.
 *
 * Safe on exactly the `relocateMemory` pattern: fold the WAL → write lock → count → transfer →
 * verify (integrity + row count) → only then flip the pointer → keep the old copy as `.bak`.
 */
export function relocateStore(
  targetDir: string,
  opts: { force?: boolean; paths?: StoragePaths } = {},
): RelocateStoreResult {
  const P = opts.paths ?? livePaths();
  if (P.pinned) {
    throw new Error("GLOBAL_MEMORY_DB is set — it pins the store location. Unset it before relocating.");
  }
  const to = resolve(targetDir.trim());
  if (!to || !isAbsolute(to)) throw new Error(`Invalid target folder: ${targetDir}`);
  const machineDir = P.dir;
  const from = P.storeRoot ?? P.dir;
  const oldDb = join(from, DB_NAME);
  const newDb = join(to, DB_NAME);

  if (to === from) {
    return { from, to, dbPath: oldDb, moved: [], mode: "rename", messages: 0, backup: null, pointerOnly: true };
  }
  // Nested ⇒ "what moves" becomes ambiguous: a store root inside the machine folder would drag along
  // `browser/` and `models/`; the other way round dumps secrets into exactly the thing that goes to another machine.
  if (pathsOverlap(to, machineDir)) {
    throw new Error(
      `Refusing: the store root (${to}) overlaps this machine's folder (${machineDir}). ` +
        `Pick a folder OUTSIDE it — the store travels to other machines, the machine folder must not.`,
    );
  }
  if (looksLikeCloudSync(to) && !opts.force) {
    throw new Error(
      `Refusing: "${to}" looks like a cloud-synced folder. A live WAL database there WILL corrupt. ` +
        `Sync through the peer channel instead, or pass --force if you are sure.`,
    );
  }
  if (existsSync(newDb) && !opts.force) {
    throw new Error(`A memory DB already exists at ${newDb}. Move/rename it first, or pass --force.`);
  }
  mkdirSync(to, { recursive: true });

  // Same disk drive ⇒ rename (nearly instant, no rewriting of several GB). On a different drive `rename`
  // throws EXDEV — the very trap that broke the real channel on 03/09 (plan/08 §8e) — so it falls back to copying.
  // Probes with a SCRATCH file, NOT the store file itself: the first version renamed `global_memory.db`
  // to the target and back, i.e. there was a moment when the store carried a temp name in another folder — a crash
  // right then and the user goes looking for the store and cannot find it. The probe must not gamble
  // on the thing it is protecting.
  const sameVolume = (() => {
    const a = join(from, `.zemory-vol-probe-${process.pid}`);
    const b = join(to, `.zemory-vol-probe-${process.pid}`);
    try {
      // Uses the atomic helper even though this is only a SCRATCH file: the `fs-atomic` gate inspects the TEXT of the whole file
      // and cannot tell "scratch write" from "source write". Loosening the gate for a trivial case is how
      // gates lose their value — much cheaper to go through the right door.
      writeFileAtomic(a, "probe");
      renameSync(a, b);
      rmSync(b, { force: true });
      return true;
    } catch {
      rmSync(a, { force: true });
      rmSync(b, { force: true });
      return false;
    }
  })();
  const mode: "rename" | "copy" = sameVolume ? "rename" : "copy";

  rescueChannelIdentity(from, machineDir);

  if (!existsSync(oldDb)) {
    const moved = moveStoreMembers(from, to, mode, new Set([DB_NAME, `${DB_NAME}-wal`, `${DB_NAME}-shm`]));
    setStoreRootPointer(to, P);
    return { from, to, dbPath: newDb, moved, mode, messages: 0, backup: null, pointerOnly: true };
  }

  let beforeCount!: number;
  const chk = new Database(oldDb);
  try {
    let locked = false;
    for (let attempt = 0; attempt < 3; attempt++) {
      chk.pragma("wal_checkpoint(TRUNCATE)");
      chk.exec("BEGIN IMMEDIATE");
      let walBytes = 0;
      try {
        walBytes = statSync(`${oldDb}-wal`).size;
      } catch {
        /* no WAL file = fully folded */
      }
      if (walBytes <= 32) {
        locked = true;
        break;
      }
      chk.exec("ROLLBACK");
    }
    if (!locked) throw new Error("Memory DB is being written to right now — close other zemory processes and retry.");
    beforeCount = (chk.prepare(Q.countMessages).get() as { c: number }).c;
    copyFileSync(oldDb, newDb);
    chk.exec("ROLLBACK");
  } finally {
    chk.close();
  }

  // VERIFY before flipping the pointer — the old copy stays intact until the new one proves itself.
  const check = new Database(newDb, { readonly: true });
  try {
    const integrity = (check.pragma("integrity_check") as Array<{ integrity_check: string }>)[0]?.integrity_check;
    const after = (check.prepare(Q.countMessages).get() as { c: number }).c;
    if (integrity !== "ok" || after !== beforeCount) {
      check.close();
      rmSync(newDb, { force: true });
      throw new Error(`Move verification failed (integrity=${integrity}, messages ${beforeCount} → ${after}). Nothing was changed.`);
    }
  } finally {
    check.close();
  }

  const moved = moveStoreMembers(from, to, mode, new Set([DB_NAME]));
  moved.unshift(DB_NAME);
  setStoreRootPointer(to, P);

  // The source is only renamed to .bak AFTER the target has been accepted — not deleted, so it can be rolled back.
  const backup = `${oldDb}.relocated-${timestamp()}.bak`;
  try {
    renameSync(oldDb, backup);
  } catch {
    return { from, to, dbPath: newDb, moved, mode, messages: beforeCount, backup: null, pointerOnly: false };
  }
  return { from, to, dbPath: newDb, moved, mode, messages: beforeCount, backup, pointerOnly: false };
}

/**
 * Takes the CHANNEL IDENTITY out of `channel/` before that cluster moves to the store root.
 *
 * The previous version of the channel layer kept `device.key` in `<dir>/channel/identity`, and the migration only
 * COPIED it to `secrets/` without cleaning up the old copy ⇒ one store move carried the private key straight into
 * exactly the folder that goes to another machine. Measured on the real machine 2026-09-14, and it is an
 * IMPERSONATION-class hole: whoever has that key can build a machine claiming to be this one.
 *
 * MOVES, does not delete (`Rule_Gate_10_DestructiveOps`): if a copy is already in `secrets/channel` the extra one falls back to
 * `secrets/channel-legacy-<timestamp>` for a person to look at and decide.
 */
function rescueChannelIdentity(storeDirFrom: string, machineDir: string): void {
  const legacy = join(storeDirFrom, "channel", "identity");
  if (!existsSync(legacy)) return;
  const home = join(machineDir, "secrets", "channel");
  const target = existsSync(join(home, "device.key")) ? join(machineDir, "secrets", `channel-legacy-${timestamp()}`) : home;
  try {
    mkdirSync(join(target, ".."), { recursive: true });
    renameSync(legacy, target);
  } catch {
    try {
      cpSync(legacy, target, { recursive: true });
      rmSync(legacy, { recursive: true, force: true });
    } catch {
      /* could not remove ⇒ the caller will see it still in the store root; better exposed than silent */
    }
  }
}

/** Moves the remaining members of the store root (skipping `skip`, usually the DB file itself
 *  since it already took its own verify path). Returns the names moved. */
function moveStoreMembers(from: string, to: string, mode: "rename" | "copy", skip: Set<string>): string[] {
  const moved: string[] = [];
  for (const name of STORE_MEMBERS) {
    if (skip.has(name)) continue;
    const src = join(from, name);
    if (!existsSync(src)) continue;
    const dst = join(to, name);
    if (existsSync(dst)) continue; // do not overwrite what already exists at the target
    try {
      if (mode === "rename") renameSync(src, dst);
      else {
        cpSync(src, dst, { recursive: true });
        rmSync(src, { recursive: true, force: true });
      }
      moved.push(name);
    } catch {
      /* one item failing to move must NOT break the move: the DB is already verified */
    }
  }
  return moved;
}

/** Writes `memoryRoot`, KEEPING the existing `dataDir` (the pointer carries two paths). */
function setStoreRootPointer(memoryRoot: string | null, paths: StoragePaths = livePaths()): void {
  mkdirSync(paths.home, { recursive: true });
  const cur = readPointerAt(paths.pointer);
  const next: { dataDir?: string; memoryRoot?: string } = {};
  if (cur.dataDir) next.dataDir = cur.dataDir;
  else next.dataDir = paths.dir;
  if (memoryRoot) next.memoryRoot = memoryRoot;
  writeJsonAtomic(paths.pointer, next);
  clearStoragePointerCache();
}
