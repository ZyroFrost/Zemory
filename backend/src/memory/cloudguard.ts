// Detect when the memory store sits in an area a cloud sync client TOUCHES.
//
// Why a separate module instead of keeping only `looksLikeCloudSync` (a regex on the path
// name): the REAL store broke TWICE (2026-08-03 and 04-08) and both times that regex stayed SILENT,
// because the path was `D:\user\...` — containing no "Drive"/"OneDrive" at all. What swept
// it away was Google Drive's **computer backup** channel (Computers), declared in a completely
// different place: `%LOCALAPPDATA%\Google\DriveFS\root_preference_sqlite.db`. A folder name is NOT
// evidence; what decides is where the sync scope has been declared (constitution article 14).
//
// Principle: each check returns concrete EVIDENCE (where it was read, what was seen), not
// a bare word "unsafe" — the reader must be able to check it again, and a measurement that could not run
// says it could not run, it does NOT silently become "clean" (article 9 fail-open, but fail-open
// must SPEAK, because "fail-open by design is the best error-hiding layer there is" — lesson of 05/08).

import Database from "better-sqlite3";
import { existsSync, readdirSync, statSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join, resolve, sep } from "node:path";

export interface CloudEvidence {
  /** Which check caught it. */
  kind: "path-name" | "drivefs-root" | "onedrive-env" | "marker" | "hardlink";
  /** A sentence the reader can check again: what was seen, where. */
  detail: string;
  /** The same sentence in Vietnamese, for the app's Checks screen. */
  vi: string;
}

export interface CloudReport {
  dir: string;
  /** There is AUTHORITATIVE evidence ⇒ the store is in a danger zone for SQLite WAL. */
  atRisk: boolean;
  /**
   * AUTHORITATIVE evidence — speaks about the sync scope CURRENTLY in force: DriveFS's root register,
   * the OneDrive environment variables, the client's own folder names, hard links.
   */
  evidence: CloudEvidence[];
  /**
   * TRACES — junk a client leaves behind. It OUTLIVES the removal of the sync, so it does NOT convict on its own.
   * Measured 2026-08-06: after the user removed `D:\user` from computer backup, an empty folder
   * `.tmp.driveupload` was still there — the first version of this check went RED because of it, a false alarm
   * on the very first case. A warning that cries wolf is not read next time, and "nobody reads it" is exactly
   * how the two store breakages slipped through. A trace is RAISED to evidence only when the authoritative
   * source cannot be read (at that point it is the best we have).
   */
  residue: CloudEvidence[];
  /** A check that could NOT run (missing file, read error) — say so, do not swallow it as "clean". */
  inconclusive: string[];
  /** `inconclusive` in Vietnamese, same order, for the app's Checks screen. */
  inconclusiveVi: string[];
}

/** The old heuristic: the folder name declares itself. Kept because it is cheap and still catches the obvious case. */
export function looksLikeCloudSyncName(dir: string): boolean {
  return /(google drive|[\\/]my drive|onedrive|dropbox|icloud|creative cloud)/i.test(dir);
}

/** Is `child` inside `parent` (or the same)? Compared after normalising, case-insensitive
 *  (Windows), and the case of "C:\a" wrongly matching "C:\ab" is blocked by forcing the boundary to be a separator. */
export function isInside(child: string, parent: string): boolean {
  const c = resolve(child).toLowerCase();
  const p = resolve(parent).toLowerCase().replace(new RegExp(`\\${sep}+$`), "");
  return c === p || c.startsWith(p + sep);
}

/** Path to Google DriveFS's root register (Windows). A separate function so tests can point elsewhere. */
function driveFsPrefsPath(): string {
  const localAppData = process.env.LOCALAPPDATA?.trim() || join(homedir(), "AppData", "Local");
  return join(localAppData, "Google", "DriveFS", "root_preference_sqlite.db");
}

/**
 * Read the roots Google Drive is syncing — INCLUDING the computer backup channel (Computers), the
 * channel that swept both `global_memory.db` and `share.key` up to the cloud UNENCRYPTED on 05/08 without any
 * zemory command seeing it.
 *
 * Schema measured for real on DriveFS on 2026-08-06 (NOT guessed):
 *   roots(root_id, metadata, media_id, title, root_path, account_token, sync_type,
 *         destination, medium, state, one_shot, is_my_drive, doc_id, last_seen_absolute_path)
 * `last_seen_absolute_path` is the absolute path last seen; `root_path` is the original
 * record. Take BOTH because when a machine changes drive letters the two columns diverge.
 */
export function driveFsRoots(prefsPath = driveFsPrefsPath()): { paths: string[]; error: string | null } {
  if (!existsSync(prefsPath)) return { paths: [], error: `not found: ${prefsPath}` };
  let db: Database.Database | null = null;
  try {
    // readonly + immutable NOT used: while DriveFS runs the file has a WAL, immutable would read
    // a stale version. Plain readonly is enough and does not block the sync client.
    db = new Database(prefsPath, { readonly: true, fileMustExist: true });
    const rows = db.prepare("SELECT root_path, last_seen_absolute_path, title FROM roots").all() as {
      root_path: string | null;
      last_seen_absolute_path: string | null;
      title: string | null;
    }[];
    const paths: string[] = [];
    for (const r of rows) {
      for (const p of [r.last_seen_absolute_path, r.root_path]) {
        if (p && p.trim() && /^[a-z]:[\\/]/i.test(p.trim())) paths.push(p.trim());
      }
    }
    return { paths: [...new Set(paths)], error: null };
  } catch (error) {
    return { paths: [], error: error instanceof Error ? error.message : "read failed" };
  } finally {
    db?.close();
  }
}

/** Markers the sync client itself scatters, searched in the store folder AND every parent folder. */
const MARKERS = [".dropbox", ".dropbox.cache", ".dropbox.attr"];

function markerEvidence(dir: string): CloudEvidence[] {
  const out: CloudEvidence[] = [];
  let cur = resolve(dir);
  for (let hops = 0; hops < 12; hops++) {
    for (const m of MARKERS) {
      if (existsSync(join(cur, m))) out.push({ kind: "marker", detail: `${m} in ${cur}`, vi: `${m} ở ${cur}` });
    }
    // Drive's half-finished upload junk: STRONG evidence because it only appears when the client is actually
    // pushing files in exactly this folder.
    try {
      if (readdirSync(cur).some((f) => f.includes(".tmp.driveupload"))) {
        out.push({ kind: "marker", detail: `*.tmp.driveupload files in ${cur}`, vi: `tệp *.tmp.driveupload trong ${cur}` });
      }
    } catch {
      /* folder cannot be read — let it go, it is not evidence */
    }
    const up = dirname(cur);
    if (up === cur) break;
    cur = up;
  }
  return out;
}

function oneDriveEvidence(dir: string): CloudEvidence[] {
  const out: CloudEvidence[] = [];
  for (const key of ["OneDrive", "OneDriveCommercial", "OneDriveConsumer"]) {
    const root = process.env[key]?.trim();
    if (root && isInside(dir, root)) out.push({ kind: "onedrive-env", detail: `%${key}% = ${root}`, vi: `%${key}% = ${root}` });
  }
  return out;
}

/**
 * Score a store folder. `dbPath` (if given) is also checked for its hard link count: >1 means
 * the file has a second name elsewhere — some sync clients build copies that way, and for
 * SQLite this is a sign that someone else is holding the same block of data.
 */
export function cloudSyncReport(
  dir: string,
  opts: { dbPath?: string; prefsPath?: string } = {},
): CloudReport {
  const evidence: CloudEvidence[] = [];
  const inconclusive: string[] = [];
  const inconclusiveVi: string[] = [];

  if (looksLikeCloudSyncName(dir)) {
    evidence.push({ kind: "path-name", detail: `the folder name says so itself: ${dir}`, vi: `tên thư mục tự khai: ${dir}` });
  }

  const roots = driveFsRoots(opts.prefsPath);
  if (roots.error) {
    inconclusive.push(`Google DriveFS: ${roots.error}`);
    inconclusiveVi.push(`Google DriveFS: ${roots.error}`);
  } else {
    for (const r of roots.paths) {
      if (isInside(dir, r)) {
        evidence.push({
          kind: "drivefs-root",
          detail: `Google Drive syncs "${r}" and the store lies INSIDE it (the computer backup channel counts too)`,
          vi: `Google Drive đang đồng bộ "${r}", bộ nhớ nằm bên trong (gồm cả kênh sao lưu máy)`,
        });
      }
    }
  }

  evidence.push(...oneDriveEvidence(dir));

  if (opts.dbPath) {
    try {
      const n = statSync(opts.dbPath).nlink;
      if (n > 1) evidence.push({ kind: "hardlink", detail: `${opts.dbPath} has ${n} hard links (1 is normal)`, vi: `${opts.dbPath} có ${n} liên kết cứng (bình thường là 1)` });
    } catch {
      inconclusive.push(`could not read the hard link count of ${opts.dbPath}`);
      inconclusiveVi.push(`không đọc được số liên kết cứng của ${opts.dbPath}`);
    }
  }

  // Traces: they only carry weight when the authoritative source is mute. If the root register reads fine and says "not
  // syncing this folder", old junk can NOT overturn that conclusion.
  const residue = markerEvidence(dir);
  const authoritativeBlind = inconclusive.length > 0;
  if (authoritativeBlind) evidence.push(...residue);

  return { dir, atRisk: evidence.length > 0, evidence, residue, inconclusive, inconclusiveVi };
}

/**
 * The printout for CLI/UI. Empty when it is clean and there is nothing else worth saying.
 *
 * ⚠ NOT WIRED INTO ANYTHING YET (measured 2026-08-15: 0 calls in the whole repo). The `export` is kept ON PURPOSE —
 * this is NOT junk: it is the printout of the safety net for an incident that REALLY HAPPENED (04/08, Google Drive
 * swept `global_memory.db` up to the cloud, constitution article 11/14). What is missing is the place that CALLS it, not
 * the thing itself. Deleting it would throw away knowledge and someday rewrite it from scratch — see `05_TODO`.
 */
export function formatCloudReport(r: CloudReport): string {
  const lines: string[] = [];
  if (r.atRisk) {
    lines.push(`⚠ The memory store lies in a cloud-synced area - SQLite WAL WILL break there (constitution articles 11/14).`);
    lines.push(...r.evidence.map((e) => `    · [${e.kind}] ${e.detail}`));
    lines.push(`    → Take this folder out of the sync/backup scope, or \`zemory memory relocate <another folder>\`.`);
    lines.push(`      Machines sync through encrypted bundles (\`memory sync\`), NOT by keeping the whole store in the cloud.`);
  }
  if (r.inconclusive.length) {
    lines.push(`ℹ Not everything could be checked: ${r.inconclusive.join(" · ")}`);
  }
  if (!r.atRisk && r.residue.length) {
    // Say it, do not swallow it: old junk is not dangerous, but the user should know it is still there.
    lines.push(`ℹ Traces of an OLD sync remain (no danger - the root register says this folder is not synced):`);
    lines.push(...r.residue.map((e) => `    · ${e.detail}`));
  }
  return lines.join("\n");
}
