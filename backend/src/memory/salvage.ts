// SALVAGE rows from a broken `global_memory.db` into a NEW DB.
//
// Why a capability and not a throwaway script (real incident 2026-08-03): the 1 GB DB reported
// `database disk image is malformed`; the damage sat in the FTS shadow tables + vector index, but it TOUCHED
// the source tables too. The latest backup was 8 DAYS OLD (missing ~28k messages) and the Drive bundle was only a
// delta of a few hundred KB — so scraping whatever was still readable was the path that gave back the MOST, not
// the only path. Combined with `memory scan` (the original transcripts still on disk) this
// salvage run came back 100%: 144 messages sitting on broken pages were re-ingested from the `.jsonl` files.
//
// The key point about METHOD, learned the hard way: a single `SELECT *` pass **STOPS at the first broken
// page**, so it reported "read 197,323/198,902" while in fact **198,758** could be saved —
// a gap of over 1,400 rows. Read in rowid BATCHES, and SPLIT any failing batch IN HALF down to single rows;
// then only the rows sitting on broken pages are lost.
//
// DO NOT touch the original file: open read-only, write to a new path. The derived layer (FTS/vector) is NOT copied
// blindly — FTS is rebuilt from the source content (cheap, no model needed), vectors that can be copied are copied, the
// missing part left for `memory embed` to patch later (re-embedding all 198k messages is >50 hours).

import { existsSync } from "node:fs";
import Database from "better-sqlite3";
import * as sqliteVec from "sqlite-vec";
import { openMemory } from "./db.js";
import { Q } from "./store/queries.js";

export interface SalvageTable {
  table: string;
  copied: number;
  lost: number;
}

export interface SalvageReport {
  src: string;
  dst: string;
  tables: SalvageTable[];
  copied: number;
  lost: number;
}

/** SOURCE tables + state. Deliberately NO FTS/vector: they are derived, rebuilding them is cleaner. */
const SOURCE_TABLES = [
  "sessions",
  "messages",
  "ingest_state",
  "known_stores",
  "doc",
  "section",
  "changelog",
  "session_digest",
  "attachment",
  "attachment_link",
  "sync_state",
  "merged_bundles",
  "graph_fitness",
];

type Db = InstanceType<typeof Database>;

/** Read a rowid range; on error split in half down to single rows. */
function readRange(src: Db, table: string, lo: number, hi: number): { rows: Record<string, unknown>[]; lost: number } {
  try {
    return { rows: src.prepare(`SELECT * FROM "${table}" WHERE rowid BETWEEN ? AND ?`).all(lo, hi) as Record<string, unknown>[], lost: 0 };
  } catch {
    if (lo >= hi) return { rows: [], lost: 1 }; // this very row sits on a broken page
    const mid = Math.floor((lo + hi) / 2);
    const a = readRange(src, table, lo, mid);
    const b = readRange(src, table, mid + 1, hi);
    return { rows: [...a.rows, ...b.rows], lost: a.lost + b.lost };
  }
}

function copyTable(src: Db, dst: Db, table: string): SalvageTable {
  let cols: string[];
  let maxRow: number;
  try {
    cols = (src.prepare(`PRAGMA table_info("${table}")`).all() as { name: string }[]).map((c) => c.name);
    maxRow = ((src.prepare(`SELECT MAX(rowid) m FROM "${table}"`).get() as { m: number | null }).m) ?? 0;
  } catch {
    return { table, copied: 0, lost: 0 }; // table does not exist in this DB generation
  }
  if (!maxRow || !cols.length) return { table, copied: 0, lost: 0 };
  const ins = dst.prepare(
    `INSERT OR IGNORE INTO "${table}" (${cols.map((c) => `"${c}"`).join(",")}) VALUES (${cols.map(() => "?").join(",")})`,
  );
  let copied = 0;
  let lost = 0;
  for (let lo = 1; lo <= maxRow; lo += 2000) {
    const r = readRange(src, table, lo, Math.min(lo + 1999, maxRow));
    lost += r.lost;
    dst.transaction((rows: Record<string, unknown>[]) => {
      for (const row of rows) {
        try {
          ins.run(cols.map((c) => row[c] ?? null));
          copied++;
        } catch {
          lost++; // row violates a constraint in the new DB — counted as lost, does not break the salvage run
        }
      }
    })(r.rows);
  }
  return { table, copied, lost };
}

/**
 * Scrape every still-readable row into `dstPath`. Does NOT rebuild FTS/vector here — call
 * `zemory reindex` + `memory digest --all` + `memory embed --all` after swapping.
 */
export function salvageMemory(srcPath: string, dstPath: string): SalvageReport {
  const src = new Database(srcPath, { readonly: true });
  const dst = openMemory(dstPath); // full schema + FTS + triggers built in the right mould
  try {
    const tables = SOURCE_TABLES.map((t) => copyTable(src, dst, t));
    return {
      src: srcPath,
      dst: dstPath,
      tables,
      copied: tables.reduce((n, t) => n + t.copied, 0),
      lost: tables.reduce((n, t) => n + t.lost, 0),
    };
  } finally {
    src.close();
    dst.close();
  }
}

/**
 * Copy the VECTOR index into the salvaged DB. Split from `salvageMemory` because it needs the vec0 extension.
 *
 * Three traps learned the hard way (2026-08-03), written down so no one has to grope for them again:
 *   ① The `vec0` virtual table does NOT accept `WHERE rowid > ? ORDER BY rowid` — the rowid list must be taken
 *      from the shadow table `vec_chunks_rowids` (a normal table) then vectors loaded with `rowid IN (…)`.
 *   ② chunk rowids start at **2^40** (an INTENTIONAL offset, not a broken rowid), so
 *      any loop like `lo += n` is hopeless — paginate by key.
 *   ③ better-sqlite3 by default returns integers as `number` (float64) ⇒ vec0 refuses:
 *      *"Only integers are allowed for primary key values"*. `safeIntegers` (BigInt) must be turned on.
 *
 * DELIBERATELY saves AS MUCH AS IT CAN: this is a DERIVED layer (constitution article 3). Once the broken region
 * starts, every later batch throws and the loop crawls very slowly while adding nothing — real incident:
 * 120,000 vectors in 50 seconds then 7 minutes without writing another byte. Hence `maxFailPages`:
 * hitting the threshold STOPS and returns `copied`; the missing part is left for `memory embed --all` to rebuild.
 */
/**
 * Vector dimension the source store is CURRENTLY using, read from `vec_config`. Returns 0 when unreadable —
 * the store never embedded, or the broken region swallowed the config table too.
 *
 * Here rather than in the command layer because it is a detail of the vector layer (and the command layer should not open
 * SQLite directly). Returns 0 instead of throwing: this is a RESCUE path — a side probe must not
 * break the main salvage run (constitution article 9).
 */
export function vectorDimsOf(dbPath: string): number {
  try {
    const db = new Database(dbPath, { readonly: true, fileMustExist: true });
    try {
      const row = db.prepare(Q.vecDims).get() as { dims?: number } | undefined;
      return Number(row?.dims ?? 0) || 0;
    } finally {
      db.close();
    }
  } catch {
    return 0;
  }
}

export function salvageVectors(
  srcPath: string,
  dstPath: string,
  dims: number,
  maxFailPages = 200,
): { copied: number; lost: number } {
  const src = new Database(srcPath, { readonly: true });
  const dst = new Database(dstPath);
  try {
    sqliteVec.load(src);
    sqliteVec.load(dst);
    src.defaultSafeIntegers(true);
    dst.defaultSafeIntegers(true);
    dst.exec(`CREATE VIRTUAL TABLE IF NOT EXISTS vec_chunks USING vec0(embedding float[${dims}])`);
    const ins = dst.prepare(Q.putVecChunk);
    const put = dst.transaction((rows: { rowid: bigint; embedding: unknown }[]) => {
      for (const r of rows) ins.run(r.rowid, r.embedding);
    });
    let cursor = -1n;
    let copied = 0;
    let lost = 0;
    let failStreak = 0;
    let deadPages = 0;
    for (;;) {
      if (deadPages >= maxFailPages) break; // well into the broken region — stop, let `memory embed` patch
      let ids: bigint[];
      try {
        ids = (src.prepare("SELECT rowid FROM vec_chunks_rowids WHERE rowid > ? ORDER BY rowid LIMIT 500").all(cursor) as { rowid: bigint }[]).map((r) => r.rowid);
      } catch {
        if (++failStreak >= 3) break;
        cursor += 500n;
        continue;
      }
      if (!ids.length) break;
      failStreak = 0;
      cursor = ids[ids.length - 1];
      try {
        const rows = src.prepare(`SELECT rowid, embedding FROM vec_chunks WHERE rowid IN (${ids.join(",")})`).all() as { rowid: bigint; embedding: unknown }[];
        put(rows);
        copied += rows.length;
        lost += ids.length - rows.length;
        deadPages = 0; // readable again ⇒ not yet in a continuous broken region
      } catch {
        lost += ids.length; // batch sits on a broken page — `memory embed` patches it later
        deadPages++;
      }
    }
    return { copied, lost };
  } finally {
    src.close();
    dst.close();
  }
}

/**
 * Is the store HEALTHY — the cheapest and most important question, yet before 2026-08-03 NO ONE ASKED.
 *
 * The incident that day was not broken-then-known-at-once: it broke at some unknown time, and only showed when
 * I happened to run a bench. Had the bench not run that day it would only be known the next day or the day after — and
 * each passing day makes the latest backup older. So this check is wired into the daemon's maintenance
 * chain: detection measured in minutes, not by luck.
 *
 * Uses `quick_check` not `integrity_check`: on a 1 GB file, `integrity_check` takes a few
 * minutes (it scans indexes too), while `quick_check` skips the index scan so it is much faster yet still
 * catches broken pages — exactly what we need for a check that runs regularly.
 */
export function verifyMemory(dbPath: string): { ok: boolean; detail: string; fresh?: boolean } {
  // STORE DOES NOT EXIST YET ≠ STORE BROKEN. A freshly installed machine that never ran has no file yet — `openMemory`
  // creates it when first used. The first version of this function opened read-only so it got `unable to open database
  // file` and then **reported BROKEN and told the user to go salvage their rows** — a false scare right on the very first run.
  // Worse: `verify` sits at step 0 of the maintenance chain and STOPS the whole chain when not ok, so a freshly
  // installed machine could not scan/embed/digest/backup anything. This bug was caused by version [2026-08-03d] itself
  // and showed when test-running a completely fresh install — seen by measuring, not by reading code.
  if (!existsSync(dbPath)) return { ok: true, detail: "no store yet (new machine) - it is made at first use", fresh: true };
  let db: Db | null = null;
  try {
    db = new Database(dbPath, { readonly: true });
    const r = (db.prepare("PRAGMA quick_check").get() as { quick_check: string }).quick_check;
    if (r !== "ok") return { ok: false, detail: r };
    // Really read one row of each SOURCE table: `quick_check` does not touch table contents so a broken page
    // in the middle of a table can still slip through.
    // ⚠ HONESTLY: NO check has yet proven this line is needed — a mutation test (removing it)
    // still leaves tests green, because `quick_check` already caught the scenarios I could build. Kept because
    // it is cheap and guards exactly the class of bug that `quick_check` per its docs does NOT cover, not because
    // it was measured. Anyone removing it will not see a gate go red — so do not take a green gate as proof.
    for (const t of ["sessions", "messages"]) db.prepare(`SELECT * FROM "${t}" LIMIT 1`).all();
    return { ok: true, detail: "ok" };
  } catch (e) {
    return { ok: false, detail: (e as Error).message };
  } finally {
    db?.close();
  }
}

/** Rebuild every FTS index from the source content. Cheap: no model, no network. */
/**
 * Reopen the INGEST path for sessions with holes, so `memory scan` pulls them again from the ORIGINAL transcript.
 *
 * This is the key the 2026-08-03 salvage run taught: `salvage` is NOT the last step. For rows
 * ingested from files, **the real source is the `.jsonl` transcript on disk**, the DB is only an index (exactly the
 * spirit of "file wins"). That day 144 messages sitting on broken pages all came back thanks to this step alone.
 *
 * How: compare the REAL message count in `messages` with `sessions.message_count` (the counter written at ingest).
 * Any session that differs has holes ⇒ set `last_line = 0` so the next scan reads again from the start of the file.
 * Re-inserting is harmless: `UNIQUE(session_id, uuid)` skips messages already present.
 *
 * `all: true` reopens ALL of them (used when the counter can no longer be trusted — it also lives in the broken DB).
 * `source` reopens every transcript of ONE source read line by line, after its reader learned a kind of line it used to pass: no
 * counter holds those lines. The lines already stored keep their ids (a source read whole would be replaced, under new ids).
 */
export function reopenIngest(dbPath: string, opts: { all?: boolean; source?: string } = {}): { sessions: number; missing: number } {
  const db = openMemory(dbPath);
  try {
    const gaps = db
      .prepare(
        `SELECT s.id, s.message_count - COUNT(m.id) AS gap
           FROM sessions s LEFT JOIN messages m ON m.session_id = s.id
          GROUP BY s.id HAVING gap > 0`,
      )
      .all() as { id: string; gap: number }[];
    const missing = gaps.reduce((n, g) => n + g.gap, 0);
    if (opts.all || opts.source) {
      const r = db.prepare("UPDATE ingest_state SET last_line = 0, size = 0 WHERE source = COALESCE(?, source)").run(opts.all ? null : opts.source);
      return { sessions: r.changes, missing };
    }
    const reset = db.prepare("UPDATE ingest_state SET last_line = 0, size = 0 WHERE session_id = ?");
    return { sessions: gaps.reduce((n, g) => n + reset.run(g.id).changes, 0), missing };
  } finally {
    db.close();
  }
}

/** Adjust `sessions.message_count` to match the REAL message count. A drifting counter makes every report wrong. */
export function reconcileCounts(dbPath: string): number {
  const db = openMemory(dbPath);
  try {
    return db.prepare("UPDATE sessions SET message_count = (SELECT COUNT(*) FROM messages WHERE session_id = sessions.id)").run().changes;
  } finally {
    db.close();
  }
}

// ⚠ `messages_fts_tri` must NOT be built with 'rebuild'. For an external-content table, 'rebuild'
// reloads EVERY row of the source table — completely ignoring the trigger's WHEN condition. The trigram lane deliberately
// excludes `[tool_result]` (the biggest dumps, already covered by word + vector), so 'rebuild' here SILENTLY
// REVERSES THE POLICY: the rescue path reloads exactly what the policy just excluded, and no gate complains.
//
// This is not a hypothesis — the real store got hit: after two rescues (03–04/08), measured 2026-08-12
// found 54,879 `tool_result` messages in trigram against the policy, while new messages were not, creating
// a HALF-BAKED index no one meant to create. So this lane reloads by EXACTLY the trigger's
// predicate; the other lanes can still 'rebuild' since they index the whole source table.
const FTS_REBUILD_SQL: Record<string, string> = {
  messages_fts_tri:
    "INSERT INTO messages_fts_tri(messages_fts_tri) VALUES('delete-all');" +
    "INSERT INTO messages_fts_tri(rowid, content) SELECT id, COALESCE(content, '') FROM messages WHERE COALESCE(content, '') NOT LIKE '[tool_result]%';",
};

export function rebuildFts(dbPath: string): { table: string; ok: boolean }[] {
  const db = openMemory(dbPath);
  const out: { table: string; ok: boolean }[] = [];
  try {
    for (const t of ["messages_fts", "messages_fts_tri", "section_fts", "section_fts_tri", "changelog_fts", "session_digest_fts", "session_digest_fts_tri"]) {
      try {
        const custom = FTS_REBUILD_SQL[t];
        if (custom) db.exec(custom);
        else db.prepare(`INSERT INTO ${t}(${t}) VALUES('rebuild')`).run();
        out.push({ table: t, ok: true });
      } catch {
        out.push({ table: t, ok: false });
      }
    }
  } finally {
    db.close();
  }
  return out;
}
