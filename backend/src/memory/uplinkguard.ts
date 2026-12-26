// Gate "has the bundle LEFT THE MACHINE yet" — reads Google DriveFS's QUEUE LEDGER, read-only.
//
// Why this module exists: incident 2026-08-11 — the Drive client's queue got stuck, two 317 MB bundles
// and a 1.63 GB hand-over copy sat still for **3 days** in the Drive folder, while `memory sync`
// reported a successful "exported" every run. "File written into the Drive folder" and "file is UP IN
// THE CLOUD" are two different facts, and the gap between them fails silently — no gate went red
// (plan/18 face ⑨: watch "has the bundle left the machine"). The other machine received nothing during
// that whole time. The words in the client's log ("Syncing is paused") fooled us once; what
// can be trusted is the QUEUE + IDENTIFIER, and both live in the client's SQLite ledger.
//
// How it is measured — schema REALLY MEASURED 2026-08-24 on `metadata_sqlite_db` (not guessed):
//   items(stable_id, id, local_title, file_size, is_tombstone, trashed, is_folder, …)
//   stable_parents(item_stable_id, parent_stable_id)
// An item NOT yet in the cloud carries a LOCAL identifier `local-<n>` in the `id` column; once uploaded the client replaces it
// with the cloud id. Older generations of the same file name stay behind with `trashed=1` (measured: 5/6 rows of
// `global_memory.enc` were old trashed rows) ⇒ filter `trashed=0 AND is_tombstone=0`; if still duplicated
// take the LARGEST `stable_id` — ids increase monotonically, the newest row is the live one.
//
// THREE CONSTRAINTS the user set (05_TODO 2026-08-24):
// ① ONLY READ the client's ledger — open readonly, never edit/delete its state.
// ② Fail-open (constitution article 9): ledger not found / read error ⇒ say "could not check", DO NOT guess and
//    DO NOT show a false red — the client's ledger path/format can change at any time.
// ③ Cross-check against files STILL ON DISK. The ledger keeps `local-` rows of DELETED files too (measured: 17 rows
//    of `.zemory-write-probe`, all long gone from disk) — reading only the ledger without looking at the disk
//    raises a false alarm on the very first case, and a warning that cries wolf is read by no one next time (cloudguard
//    paid exactly this lesson on 2026-08-06).

import Database from "better-sqlite3";
import { existsSync, readdirSync, statSync } from "node:fs";
import { basename, join } from "node:path";
import { homedir } from "node:os";

export interface UplinkFile {
  file: string;
  /** Age counted from the mtime on DISK — how long the file has sat waiting. */
  ageMs: number;
  sizeBytes: number;
}

export interface UplinkReport {
  dir: string;
  /** Could at least one DriveFS ledger be opened — false ⇒ every other conclusion is "could not check". */
  journalFound: boolean;
  /** Number of files on disk the ledger confirms HAVE a cloud id (have left the machine). */
  departed: number;
  /** Identifier still `local-` but younger than the threshold — most likely uploading, not worth reporting yet. */
  pending: UplinkFile[];
  /** Identifier still `local-` and OLDER than the threshold — exactly the shape of the 3-day incident. This is the red case. */
  stuck: UplinkFile[];
  /** Wherever the measurement could not run, say so there — do not swallow it as "clean" (constitution article 9). */
  inconclusive: string[];
}

/**
 * The "sat too long" threshold: default 60 minutes. Longer than one autosync beat (30′) and enough for a
 * bundle of a few GB to get through on an office connection — the real incident was 3 DAYS, not 3 minutes,
 * so a wide threshold does not blind the gate but prevents false alarms during a real upload.
 */
export function uplinkStaleMs(): number {
  const raw = Number(process.env.ZEMORY_UPLINK_STALE_MIN);
  return (Number.isFinite(raw) && raw > 0 ? raw : 60) * 60_000;
}

function defaultDriveFsBase(): string {
  const localAppData = process.env.LOCALAPPDATA?.trim() || join(homedir(), "AppData", "Local");
  return join(localAppData, "Google", "DriveFS");
}

/** Every account ledger found (each account a folder of all digits holding `metadata_sqlite_db`). */
export function driveFsJournals(base = defaultDriveFsBase()): string[] {
  try {
    return readdirSync(base, { withFileTypes: true })
      .filter((d) => d.isDirectory() && /^\d+$/.test(d.name))
      .map((d) => join(base, d.name, "metadata_sqlite_db"))
      .filter((p) => existsSync(p));
  } catch {
    return [];
  }
}

interface JournalRow {
  id: string | null;
  file_size: number | null;
}

/**
 * Look up ONE file in ONE ledger: the newest live row of exactly that file name, inside the folder with
 * exactly the name `folderTitle`. Returns `undefined` when the ledger does not know this file (unlike "knows it and
 * still local-"), and throws for the caller to gather into `inconclusive` when the ledger cannot be read.
 */
function lookupInJournal(db: Database.Database, folderTitle: string, fileName: string): JournalRow | undefined {
  const row = db
    .prepare(
      `SELECT i.id, i.file_size
       FROM items i
       JOIN stable_parents p ON p.item_stable_id = i.stable_id
       JOIN items f ON f.stable_id = p.parent_stable_id
       WHERE f.is_folder = 1 AND f.local_title = ? AND f.trashed = 0 AND f.is_tombstone = 0
         AND i.local_title = ? AND i.trashed = 0 AND i.is_tombstone = 0
       ORDER BY i.stable_id DESC
       LIMIT 1`,
    )
    .get(folderTitle, fileName) as JournalRow | undefined;
  return row;
}

/** Local identifier = has never left the machine. */
export function isLocalOnlyId(id: string | null | undefined): boolean {
  return typeof id === "string" && id.startsWith("local-");
}

export function uplinkReport(
  driveDir: string,
  opts: { driveFsBase?: string; staleMs?: number; now?: number } = {},
): UplinkReport {
  const report: UplinkReport = {
    dir: driveDir,
    journalFound: false,
    departed: 0,
    pending: [],
    stuck: [],
    inconclusive: [],
  };
  const now = opts.now ?? Date.now();
  const staleMs = opts.staleMs ?? uplinkStaleMs();

  let diskFiles: { name: string; ageMs: number; sizeBytes: number }[];
  try {
    diskFiles = readdirSync(driveDir, { withFileTypes: true })
      .filter((d) => d.isFile())
      .map((d) => {
        const st = statSync(join(driveDir, d.name));
        return { name: d.name, ageMs: Math.max(0, now - st.mtimeMs), sizeBytes: st.size };
      });
  } catch {
    report.inconclusive.push(`could not read the Drive folder: ${driveDir}`);
    return report;
  }
  if (diskFiles.length === 0) return report;

  const journals = driveFsJournals(opts.driveFsBase);
  if (journals.length === 0) {
    report.inconclusive.push("no DriveFS journal found (the client is not installed, or the journal moved)");
    return report;
  }

  const folderTitle = basename(driveDir);
  // Open each ledger ONCE for the whole batch of files, not again per file.
  const opened: { path: string; db: Database.Database }[] = [];
  for (const j of journals) {
    try {
      opened.push({ path: j, db: new Database(j, { readonly: true, fileMustExist: true }) });
    } catch (error) {
      report.inconclusive.push(`journal could not be opened: ${j} (${error instanceof Error ? error.message : "read error"})`);
    }
  }
  if (opened.length === 0) return report;
  report.journalFound = true;

  try {
    for (const f of diskFiles) {
      let row: JournalRow | undefined;
      for (const o of opened) {
        try {
          row = lookupInJournal(o.db, folderTitle, f.name);
        } catch (error) {
          report.inconclusive.push(`looking up ${f.name} failed in ${o.path}: ${error instanceof Error ? error.message : "query failed"}`);
          continue;
        }
        if (row) break;
      }
      if (!row) {
        // A file on disk with no row in the ledger yet: either just written (the ledger lags a few seconds), or
        // this folder is outside the client's scope. Neither is evidence of being stuck.
        report.inconclusive.push(`the journal has no row for ${f.name} yet`);
        continue;
      }
      if (!isLocalOnlyId(row.id)) {
        report.departed++;
        continue;
      }
      const entry: UplinkFile = { file: f.name, ageMs: f.ageMs, sizeBytes: f.sizeBytes };
      if (f.ageMs > staleMs) report.stuck.push(entry);
      else report.pending.push(entry);
    }
  } finally {
    for (const o of opened) {
      try {
        o.db.close();
      } catch {
        /* closing failed, never mind — the ledger belongs to the client, not to us */
      }
    }
  }
  // Oldest first — the report line only has room to name one, it must be the worst.
  report.stuck.sort((a, b) => b.ageMs - a.ageMs);
  return report;
}
