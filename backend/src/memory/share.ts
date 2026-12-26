// Encrypted memory bundles for sharing <repo>/data/global_memory.db safely.
// The raw DB is sensitive; export writes one authenticated AES-GCM file and
// keeps the key out-of-band via --key-file or ZEMORY_SHARE_KEY.

import { saidError } from "../util/said-error.js";
import Database from "better-sqlite3";
import { sweepStaleTemps } from "../jobs/scratchpad.js";
import { appVersion } from "../core/config.js";
import { cmpSemver } from "../util/semver.js";
import { createCipheriv, createDecipheriv, createHash, randomBytes, scryptSync } from "node:crypto";
import {
  appendFileSync,
  closeSync,
  createReadStream,
  createWriteStream,
  existsSync,
  mkdirSync,
  mkdtempSync,
  openSync,
  readFileSync,
  readSync,
  readdirSync,
  writeSync,
  renameSync,
  rmSync,
  statSync,
  statfsSync,
  truncateSync,
  writeFileSync,
} from "node:fs";
import { hostname, tmpdir } from "node:os";
import { Worker } from "node:worker_threads";
import { basename, dirname, join, resolve } from "node:path";
import { pipeline } from "node:stream/promises";
import { setTimeout as sleep } from "node:timers/promises";
import { currentMemoryDb, currentMemoryDir, openMemory } from "./db.js";
import { scan } from "./ingest.js";
import { embedFrontierId, embedPending, pruneOrphanVectors, vectorRemaining } from "./vectors.js";
import { messageKey, receiveVectorsFrom, shipVectorsInto } from "./vecship.js";
import { markVectorsShipped, unshippedVectorIds } from "./vectors.js";
import { type ScopeLane, isExcluded, laneSqlClause } from "./scope.js";
import { type SyncLevel, getScopeExclude, getSyncAttachments, getSyncLevel } from "../config/settings.js";
import { Q } from "./store/queries.js"; import { lostOwnSince, recordOwnBlock } from "./drive-lost.js"; import { quarantineTail } from "./channel-tail.js"; // plan/08 §8c ⑤
import { applyReplaces, followReplacedText, receiveReplaces, shipReplaces } from "./replace.js";
import { mergeTitles, shipTitles } from "./retitle.js"; import { mergeAccounts, shipAccounts } from "./session-account.js";
import { markTrainingShipped, mergeTrainingFiles, restoreTrainingFiles, shipTrainingFiles, storeTrainingFiles, trainingRoot } from "./training-files.js";
import { forgetVectors } from "./vectors.js";
import { srcTableHasRowsSql } from "./store/bundles.js";
import { type AttachmentsOnly, receiveAttachments, shipAttachmentsOnly, shippedAttachments } from "./attachment-ship.js";

const MAGIC = "ZEMORY-MEMORY-ENC v1\n";
const TAG_BYTES = 16;
const KDF = { n: 16384, r: 8, p: 1 };

export interface MemoryShareKeyOptions {
  keyFile?: string;
  env?: NodeJS.ProcessEnv;
}

/**
 * What the bundle carries.
 *  • "full" — a byte snapshot of the whole DB (v1 behaviour). Ships every derived
 *    layer (FTS + vector + digest ≈ 87% of the file) that `mergeMemoryBundle` then
 *    IGNORES — kept only for compatibility / disaster restore.
 *  • "rows" — SOURCE ROWS ONLY (sessions + messages + known_stores): exactly what
 *    merge reads. The receiver rebuilds FTS on insert and re-embeds locally
 *    (vectors are keyed by local ids and never travel anyway).
 */
export type BundlePayload = "full" | "rows";

export interface ExportMemoryBundleOptions extends MemoryShareKeyOptions {
  dbPath?: string;
  outPath: string;
  force?: boolean;
  /** Provenance lanes to leave OUT of the bundle (scoped sync). */
  excludeLanes?: ScopeLane[];
  /** Payload shape. Default "rows" (lean) — "full" only for a byte-for-byte copy. */
  payload?: BundlePayload;
  /**
   * DELTA: carry only messages newer than this local `messages.id` (plus the
   * sessions they belong to). Implies payload "rows". Merge is additive and
   * idempotent, so a delta grafts straight onto a receiver that already holds
   * the earlier rows.
   */
  sinceMessageId?: number;
  /**
   * This machine's identity for the "ship only what I originated" rule of a DELTA (see `buildRowsSnapshot`). Defaults to
   * `os.hostname()` — the value ingest writes into `sessions.host`. Tests and the channel pass their own.
   */
  ownHost?: string;
  /**
   * VECTOR CATCH-UP PACKAGE: ids of OLD messages whose vectors must be carried even though the messages are not in the package. Used by
   * `memory vectors-catchup` — fills what the shared store is missing by APPENDING a small block,
   * NOT overwriting the shared store (constitution article 16). Such a package may hold 0 messages and still be useful.
   */
  vectorCatchUpIds?: number[];
  /**
   * `memory vectors-catchup` — local message ids the shared store does not hold at all (by the stable key): they travel in
   * the same appended block, with their sessions. Measured 29/10: 1,755 messages never reached Drive - each past incident
   * moved the watermark past a range no block carried (793 of them on the day the store moved to Docker).
   */
  messageCatchUpIds?: number[];
  /**
   * Do NOT stop the delta at the embed frontier: messages go now, their vectors follow in a later block through the
   * `vec_shipped` ledger. Only the p2p fast lane sets it (user 2026-10-12: *"Messages first, vectors later"* — embedding first
   * made every block 17–75 s). Every other export keeps the frontier rule.
   */
  vectorsLater?: boolean;
  /** Carry messages up to this local `messages.id` only - the p2p sender cuts a large delta into blocks that fit a frame. */
  untilMessageId?: number;
  /** Carry the attachments' bytes whatever the machine's attachments switch says (the p2p channel: HP 16, 18). */
  attachments?: boolean;
  /** Carry attachments only, for a machine that holds their messages already (memory/attachment-ship.ts). */
  attachmentsOnly?: AttachmentsOnly;
  /** A delta also carries the training_file rows not yet shipped (memory/training-files.ts) - the Drive append sets it, the p2p
   *  fast lane does not. A baseline carries every row whatever this says. */
  trainingFiles?: boolean;
}

export interface ExportMemoryBundleResult {
  outPath: string;
  sourcePath: string;
  sourceBytes: number;
  bundleBytes: number;
  payload: BundlePayload;
  /** rows payload only: what actually went in, and the new watermark. */
  rows?: { sessions: number; messages: number; since: number; maxMessageId: number; attachments?: number };
  /** Vectors carried in the package (constitution article 16). Exposed so a round that carries SHORT shows at once on the surface —
   *  the 75% hole of 2026-08-12 survived precisely because this number went nowhere. */
  vectorsShipped?: number;
  /** Message ids (source store) whose main vector went into the package — the caller records `vec_shipped` AFTER appending is done. */
  vectorShippedIds?: number[];
  /** local ids of the training_file rows this bundle carried (mark them shipped once the block is proved present) */
  trainingShippedIds?: number[];
  /** Rows SQLite rejected while putting them into the package. Non-zero means something is wrong, do not ignore it. */
  vectorsRejected?: number;
}

export interface ImportMemoryBundleOptions extends MemoryShareKeyOptions {
  bundlePath: string;
  dbPath?: string;
  force?: boolean;
}

export interface ImportMemoryBundleResult {
  dbPath: string;
  bundlePath: string;
  bytes: number;
  backupPath: string | null;
}

interface BundleHeader {
  format: "zemory.memory.bundle";
  /** 1 = full-snapshot only (pre-2026-07). 2 = adds `payload`/`rows`. */
  version: 1 | 2;
  alg: "aes-256-gcm";
  kdf: { name: "scrypt"; n: number; r: number; p: number; salt: string };
  iv: string;
  createdAt: string;
  source: { name: string; bytes: number };
  /** v2+. Absent on a v1 bundle → treat as "full". */
  payload?: BundlePayload;
  /** v2+, rows payload: counts + watermark span carried by this bundle. */
  rows?: { sessions: number; messages: number; since: number; maxMessageId: number; host: string };
}

function readShareSecret(opts: MemoryShareKeyOptions): Buffer {
  const fromFile = opts.keyFile ? readFileSync(opts.keyFile, "utf8").trim() : "";
  const fromEnv = opts.env?.ZEMORY_SHARE_KEY?.trim() ?? process.env.ZEMORY_SHARE_KEY?.trim() ?? "";
  const secret = fromFile || fromEnv;
  if (!secret) {
    // The old error message only named two FLAGS without saying where the key must be, so the user on the second
    // machine did not know what the next step was. Now it points straight at the command.
    throw new Error(
      [
        "No share key yet.",
        `  first machine  : zemory memory keygen        (makes a new key → ${shareKeyPath()})`,
        "  second machine : zemory memory key set      (takes the key of the first machine, read from stdin)",
        "  or             : --key-file <path> · the variable ZEMORY_SHARE_KEY",
      ].join("\n"),
    );
  }
  return Buffer.from(secret, "utf8");
}

function deriveKey(secret: Buffer, salt: Buffer, kdf = KDF): Buffer {
  return scryptSync(secret, salt, 32, { N: kdf.n, r: kdf.r, p: kdf.p, maxmem: 64 * 1024 * 1024 });
}

async function snapshotSqlite(dbPath: string): Promise<{ path: string; cleanup: () => void }> {
  const dir = mkdtempSync(join(tmpdir(), "zemory-memory-export-"));
  const snapshot = join(dir, "global_memory.snapshot.db");
  const db = new Database(dbPath, { readonly: true, fileMustExist: true });
  try {
    await db.backup(snapshot);
  } finally {
    db.close();
  }
  return { path: snapshot, cleanup: () => rmSync(dir, { recursive: true, force: true }) };
}

/**
 * Drop excluded lanes from a throwaway snapshot BEFORE it is encrypted, so a
 * scoped export never ships "shared" sessions. Deletes their messages first (FTS
 * delete triggers fire), then the sessions and any now-orphan vectors, and drops
 * the WAL so the file streams as a plain SQLite DB.
 */
function filterSnapshot(path: string, lanes: ScopeLane[]): void {
  const { match, params } = laneSqlClause("sessions", lanes);
  if (!match) return;
  const db = openMemory(path);
  try {
    db.transaction(() => {
      db.prepare(`DELETE FROM messages WHERE session_id IN (SELECT id FROM sessions WHERE ${match})`).run(...params);
      db.prepare(`DELETE FROM sessions WHERE ${match}`).run(...params);
    })();
    // Vectors of the dropped messages are keyed by local message ids; orphans are
    // harmless (importer re-embeds) but drop them so the bundle stays clean.
    // Needs its own sqlite-vec-loaded connection (vec0 table).
    pruneOrphanVectors(path);
    db.pragma("wal_checkpoint(TRUNCATE)");
    db.pragma("journal_mode = DELETE");
  } finally {
    db.close();
  }
}

/** The only tables `mergeMemoryBundle` ever reads out of a bundle. Everything
 *  else in the DB is a DERIVED layer the receiver rebuilds locally. */
const ROWS_TABLES = ["schema_version", "sessions", "messages", "known_stores"] as const;

interface RowsStats {
  sessions: number;
  messages: number;
  since: number;
  maxMessageId: number;
  /** L3: number of attachment links carried (0 when the switch is off). */
  attachments?: number;
  /** training_file rows carried (local ids) */
  trainingIds?: number[];
}

/**
 * Build a throwaway SQLite holding ONLY the source rows merge consumes — no FTS,
 * no vec_*, no digest, no doc/section/changelog, no ingest_state (per-machine).
 * Table DDL is copied verbatim from the source, so a schema change upstream needs
 * no edit here. `since` > 0 makes it a DELTA: only messages past that local
 * `messages.id`, plus the sessions those messages belong to.
 *
 * Reads run in one transaction so a concurrent writer can't tear the export
 * (WAL gives the reader a consistent snapshot).
 */
function buildRowsSnapshot(
  sourcePath: string,
  opts: { excludeLanes?: ScopeLane[]; since?: number; until?: number; attachments?: boolean; ownHost?: string; catchUpIds?: number[]; trainingFiles?: boolean; attachmentsOnly?: AttachmentsOnly },
): { path: string; cleanup: () => void; stats: RowsStats } {
  const dir = mkdtempSync(join(tmpdir(), "zemory-memory-rows-"));
  const out = join(dir, "global_memory.rows.db");
  const cleanup = () => rmSync(dir, { recursive: true, force: true });
  const since = opts.since ?? 0;
  const db = new Database(out);
  try {
    db.pragma("journal_mode = OFF"); // throwaway: no WAL sidecar to ship
    db.prepare(Q.attachSrc).run(sourcePath);
    try {
      for (const t of db
        .prepare(
          `SELECT sql FROM src.sqlite_master WHERE type='table' AND sql IS NOT NULL
             AND name IN (${ROWS_TABLES.map(() => "?").join(",")})`,
        )
        .all(...ROWS_TABLES) as { sql: string }[]) {
        db.exec(t.sql); // unqualified CREATE lands in main (the new lean file)
      }

      const excl = opts.excludeLanes?.length
        ? laneSqlClause("s", opts.excludeLanes)
        : { match: "", params: [] as unknown[] };
      const notExcluded = (col: string) =>
        excl.match ? ` AND ${col} NOT IN (SELECT id FROM src.sessions s WHERE ${excl.match})` : "";
      // UPPER BOUND = the embedded boundary (`embedFrontierId`): a message without a vector waits for the next trip
      // to go TOGETHER with its vector (constitution article 16). The number is interpolated directly because it is a `number` already cast —
      // the same habit as `vecship.ts`, no outside strings scattered into SQL.
      const untilSql = opts.until !== undefined ? ` AND id <= ${Number(opts.until)}` : "";
      // 🔴 A DELTA SHIPS ONLY WHAT THIS MACHINE ORIGINATED (user ruling 2026-10-07: *"one machine sends, the other agrees and then it stops…
      // if 3-4 machines get joined into the group it will loop like crazy"*). Measured that day: 29 of 377 deltas this machine exported
      // re-shipped 2,242 messages that had come FROM the other machine — a merge gives them fresh local ids, so `id > since`
      // picks them up again. With two machines that is waste; with three it is an echo: A→B, B→C, C→A… forever. A session's
      // `host` is the machine that INGESTED it, so "mine" = `host` is this machine; `NULL`/`'unknown'` (pre-v4 rows) count
      // as mine. Baselines (since = 0) are a REPLACEMENT of the container and stay whole.
      let own = since > 0 ? (opts.ownHost ?? (hostname() || "unknown")) : null;
      // A store holding NO session ingested under this machine's name (a store copied from elsewhere, a test fixture)
      // cannot tell its own rows from merged ones ⇒ no filter, the old behaviour. An explicit `ownHost` always filters.
      if (own !== null && opts.ownHost === undefined) {
        const has = db.prepare("SELECT 1 FROM src.sessions WHERE host = ? LIMIT 1").get(own);
        if (!has) own = null;
      }
      const ownSql = own !== null ? ` AND (host = ? OR host IS NULL OR host = 'unknown')` : "";
      const ownParams = own !== null ? [own] : [];
      const deltaSessions =
        since > 0 ? ` AND id IN (SELECT DISTINCT session_id FROM src.messages WHERE id > ?${untilSql})${ownSql}` : "";
      const ownMessages =
        own !== null ? ` AND session_id IN (SELECT id FROM src.sessions WHERE (host = ? OR host IS NULL OR host = 'unknown'))` : "";

      const stats: RowsStats = { sessions: 0, messages: 0, since, maxMessageId: 0, attachments: 0 };
      db.transaction(() => {
        const maxInStore = (db.prepare("SELECT COALESCE(MAX(id),0) m FROM src.messages").get() as { m: number }).m;
        // Watermark = the HIGHEST id SENT, not the highest id in the store. Taking the latter by mistake
        // marks the held-back part (messages without vectors yet) as "sent" and loses it forever.
        // …and NEVER BELOW `since`: everything ≤ since has already gone. Measured 12/10 (p2p "messages first, vectors
        // next"): the fast push ships messages before their vectors, so the frontier sits BELOW the watermark; the vector
        // round's `until = frontier − 1` then wrote the watermark BACK and the next push re-shipped the same 129 messages.
        stats.maxMessageId = Math.max(since, opts.until !== undefined ? Math.min(maxInStore, opts.until) : maxInStore);
        db.exec("INSERT INTO main.schema_version SELECT * FROM src.schema_version");
        // attachments only: the receiver holds the sessions and messages already (memory/attachment-ship.ts)
        if (opts.attachmentsOnly) { stats.attachments = shipAttachmentsOnly(db, opts.attachmentsOnly); return; }
        db.prepare(
          `INSERT INTO main.sessions SELECT * FROM src.sessions WHERE 1=1${deltaSessions}${notExcluded("id")}`,
        ).run(...(since > 0 ? [since, ...ownParams] : []), ...excl.params);
        // `id` is local AUTOINCREMENT — omitted so it never travels (merge keys on
        // UNIQUE(session_id, uuid) / content identity, never on id).
        db.prepare(
          `INSERT INTO main.messages (session_id, uuid, role, content, tool_name, timestamp)
             SELECT session_id, uuid, role, content, tool_name, timestamp FROM src.messages
             WHERE id > ?${untilSql}${ownMessages}${notExcluded("session_id")}`,
        ).run(since, ...ownParams, ...excl.params);
        // catch-up: messages the shared store lacks, whatever their id or origin. The caller has already left out every
        // session the scope excludes (vectorCatchUp); the id list sits in a TEMP table, so it never travels.
        if (opts.catchUpIds?.length) {
          db.exec(Q.catchUpIdsTable);
          const put = db.prepare(Q.catchUpIdPut);
          for (const id of opts.catchUpIds) put.run(id);
          db.exec(Q.catchUpSessions);
          db.exec(Q.catchUpMessages);
        }
        db.exec("INSERT INTO main.known_stores SELECT * FROM src.known_stores");
        // the origin's whole replaces of the sessions carried here, so the receiver follows them (memory/replace.ts)
        shipReplaces(db);
        // every display title the user gave a session (memory/retitle.ts) - a small table, carried whole
        shipTitles(db); shipAccounts(db, notExcluded("id"), excl.params); // and every e-mail stamp (session-account.ts, 20/12)
        // the reviewed labels of the training corpora (memory/training-files.ts, plan/38 §5): all of them in a baseline, the
        // unshipped ones in a delta that asks for them
        if (since === 0 || opts.trainingFiles) stats.trainingIds = shipTrainingFiles(db, since === 0, own);
        // L3: only carried when this machine has the switch ON. Follows exactly the set of messages just carried (delta +
        // scope exclude) — carrying attachments of messages not in the bundle is carrying junk.
        if (opts.attachments) {
          db.exec(Q.attachmentShipTable);
          db.prepare(
            `INSERT INTO main.attachment_ship
                    (sha256, name, mime, bytes, kind, content, blob, src_path, created_at, session_id, msg_uuid)
             SELECT a.sha256, COALESCE(al.name, a.name), a.mime, a.bytes, a.kind, a.content, a.blob,
                    a.src_path, a.created_at, m.session_id, m.uuid
               FROM src.attachment_link al
               JOIN src.attachment a ON a.id = al.attachment_id
               JOIN src.messages m   ON m.id = al.message_id
              WHERE m.id > ?${untilSql.replace(/ AND id /, " AND m.id ")}${ownMessages.replace("AND session_id", "AND m.session_id")}${notExcluded("m.session_id")}`,
          ).run(since, ...ownParams, ...excl.params);
          stats.attachments = shippedAttachments(db);
        }
        const c = (sql: string) => (db.prepare(sql).get() as { c: number }).c;
        stats.sessions = c("SELECT COUNT(*) c FROM main.sessions");
        stats.messages = c("SELECT COUNT(*) c FROM main.messages");
      })();
      return { path: out, cleanup, stats };
    } finally {
      db.prepare(Q.detachSrc).run();
    }
  } catch (error) {
    db.close();
    cleanup();
    throw error;
  } finally {
    if (db.open) db.close();
  }
}

function writeHeader(outPath: string, header: BundleHeader, force: boolean | undefined): Buffer {
  mkdirSync(dirname(resolve(outPath)), { recursive: true });
  const aad = Buffer.from(MAGIC + JSON.stringify(header) + "\n", "utf8");
  writeFileSync(outPath, aad, { flag: force ? "w" : "wx" });
  return aad;
}

export async function exportMemoryBundle(opts: ExportMemoryBundleOptions): Promise<ExportMemoryBundleResult> {
  const sourcePath = opts.dbPath ?? currentMemoryDb();
  if (!existsSync(sourcePath)) throw new Error(`Memory DB not found: ${sourcePath}`);
  const secret = readShareSecret(opts);
  // "rows" is the default: ship only what merge consumes. "full" (byte snapshot)
  // stays available for a disaster-restore copy.
  const payload: BundlePayload = opts.sinceMessageId ? "rows" : (opts.payload ?? "rows");
  // MESSAGES AND VECTORS TRAVEL ON THE SAME TRIP (constitution article 16): stop the package right BEFORE the first unembedded message.
  // Nothing to wait for ⇒ `null` ⇒ behaviour exactly as before. See `embedFrontierId` for why.
  //
  // 🔴 APPLIES ONLY TO DELTAS (`sinceMessageId > 0`). With `since = 0` — baseline, **container MERGE**,
  // machine handover — the package is a REPLACEMENT, not an addition: a merge overwrites the shared store, so cutting
  // at the embedded boundary would **remove from the channel** the messages above the boundary that the old container
  // has. The messages are not lost from the machine (they are still in `.bak` too) but the channel is short until the next sync round, and
  // any machine merging within that window receives less. Between "channel missing VECTORS" and "channel missing MESSAGES",
  // missing messages is worse — vectors can still be filled by `vectors-catchup`, messages cannot.
  const frontier = payload === "rows" && opts.sinceMessageId && !opts.vectorsLater ? embedFrontierId(sourcePath) : null;
  const cuts = [frontier && frontier > 0 ? frontier - 1 : undefined, opts.untilMessageId].filter((x): x is number => typeof x === "number");
  const until = cuts.length ? Math.min(...cuts) : undefined;
  const snapshot =
    payload === "rows"
      ? buildRowsSnapshot(sourcePath, {
          excludeLanes: opts.excludeLanes,
          since: opts.sinceMessageId,
          until,
          ownHost: opts.ownHost,
          attachments: opts.attachments ?? getSyncAttachments(),
          catchUpIds: opts.messageCatchUpIds,
          attachmentsOnly: opts.attachmentsOnly,
          trainingFiles: opts.trainingFiles,
        })
      : await snapshotSqlite(sourcePath);
  const rows = "stats" in snapshot ? (snapshot.stats as RowsStats) : undefined;
  try {
    // CARRYING VECTORS ALONG (2026-08-12): the receiving machine can use hybrid right after merging, instead of having
    // all the text while recall falls back to FTS until re-embedding finishes (measured: FTS-only @10 26% strict /
    // 50% equivalent, versus hybrid 38% / 71% — more than half lost, exactly the "understanding the question" part).
    // Applies only to the "rows" payload: the "full" version is already a snapshot of the whole store, vectors included.
    const shipped =
      payload === "rows" && !opts.attachmentsOnly ? shipVectorsInto(snapshot.path, sourcePath, opts.sinceMessageId, opts.vectorCatchUpIds, opts.untilMessageId) : null;
    if (payload === "full" && opts.excludeLanes?.length) filterSnapshot(snapshot.path, opts.excludeLanes);
    const sourceBytes = statSync(snapshot.path).size;
    const salt = randomBytes(16);
    const iv = randomBytes(12);
    const header: BundleHeader = {
      format: "zemory.memory.bundle",
      version: 2,
      alg: "aes-256-gcm",
      kdf: { name: "scrypt", ...KDF, salt: salt.toString("base64") },
      iv: iv.toString("base64"),
      createdAt: new Date().toISOString(),
      source: { name: basename(sourcePath), bytes: sourceBytes },
      payload,
      ...(rows
        ? {
            rows: {
              sessions: rows.sessions,
              messages: rows.messages,
              since: rows.since,
              maxMessageId: rows.maxMessageId,
              host: (hostname() || "unknown").replace(/[^A-Za-z0-9._-]/g, "_"),
            },
          }
        : {}),
    };
    const aad = writeHeader(opts.outPath, header, opts.force);
    const cipher = createCipheriv(header.alg, deriveKey(secret, salt), iv);
    cipher.setAAD(aad);
    try {
      await pipeline(createReadStream(snapshot.path), cipher, createWriteStream(opts.outPath, { flags: "a" }));
      appendFileSync(opts.outPath, cipher.getAuthTag());
    } catch (error) {
      rmSync(opts.outPath, { force: true });
      throw error;
    }
    return {
      outPath: opts.outPath,
      sourcePath,
      sourceBytes,
      bundleBytes: statSync(opts.outPath).size,
      payload,
      ...(rows ? { rows } : {}),
      ...(shipped ? { vectorsShipped: shipped.shipped, vectorsRejected: shipped.rejected, vectorShippedIds: shipped.shippedIds } : {}),
      ...(rows?.trainingIds?.length ? { trainingShippedIds: rows.trainingIds } : {}),
    };
  } finally {
    snapshot.cleanup();
  }
}

/**
 * Export watermark = the highest local `messages.id` already shipped in `bundle`.
 * Kept per-machine in `sync_state` (never travels in a bundle), so the next
 * `--delta` export carries only rows added since. 0 = never exported → full set.
 */
export function readExportWatermark(bundle: string, dbPath?: string): number {
  const db = openMemory(dbPath ?? currentMemoryDb());
  try {
    const row = db.prepare("SELECT last_message_id AS id FROM sync_state WHERE bundle = ?").get(bundle) as
      | { id: number }
      | undefined;
    return row?.id ?? 0;
  } finally {
    db.close();
  }
}

export function writeExportWatermark(bundle: string, lastMessageId: number, dbPath?: string): void {
  const db = openMemory(dbPath ?? currentMemoryDb());
  try {
    db.prepare(
      `INSERT INTO sync_state (bundle, last_message_id, updated_at) VALUES (?, ?, ?)
         ON CONFLICT(bundle) DO UPDATE SET last_message_id = excluded.last_message_id, updated_at = excluded.updated_at`,
    ).run(bundle, lastMessageId, new Date().toISOString());
  } finally {
    db.close();
  }
}

/**
 * A cheap fingerprint of a bundle file WITHOUT decrypting it: byte size + the
 * `createdAt` from its plaintext header. It changes whenever the file is
 * rewritten, so the receiver can skip files it has already merged.
 */
function bundleSignature(bundlePath: string): string {
  const bytes = statSync(bundlePath).size;
  let createdAt = "";
  try {
    createdAt = readHeader(bundlePath).header.createdAt;
  } catch {
    /* unreadable header → sig falls back to size only (still detects rewrites) */
  }
  return `${bytes}:${createdAt}`;
}

/**
 * The bundle tables this build's merge reads. A block may carry a table a NEWER build added (a side table such as
 * `training_file_ship`); this build drops it, so the ledger records it as unread (`merged_bundles.unread`) and the first build
 * that lists it here merges the block again (measured 2026-12-03: a 4.23.0 daemon dropped the labels of a 4.24.0 block and
 * recorded the block merged, so 4.24.0 never read it). Adding a table a merge reads ⇒ add it here, or blocks merged before
 * the upgrade keep it unread.
 */
export const MERGE_READS: ReadonlySet<string> = new Set([
  "schema_version",
  "sessions",
  "messages",
  "known_stores",
  "attachment_ship",
  "session_replaced",
  "session_title", "session_account",
  "training_file_ship",
  "vector_ship",
  "vector_ship_meta",
]);

/** The tables of the attached bundle (`src`) that hold rows this build does not read. */
function unreadSrcTables(db: Database.Database): string[] {
  const names = (db.prepare(Q.srcUserTables).all() as { name: string }[]).map((r) => r.name);
  return names.filter((n) => !MERGE_READS.has(n) && db.prepare(srcTableHasRowsSql(n)).get() !== undefined);
}

/** A ledger row's unread list names a table this build reads: the block holds rows never merged here. */
export function unreadNowReadable(unread: string | null | undefined): boolean {
  return !!unread && unread.split(",").some((t) => MERGE_READS.has(t));
}

/** Has this exact bundle file (by signature) already been merged here - everything in it this build reads? */
function isBundleMerged(file: string, sig: string, dbPath?: string): boolean {
  const db = openMemory(dbPath ?? currentMemoryDb());
  try {
    const row = db.prepare(Q.mergedLedgerGet).get(file) as { sig: string; unread: string | null } | undefined;
    return row?.sig === sig && !unreadNowReadable(row.unread);
  } finally {
    db.close();
  }
}

/** Record that a bundle file (by signature) has been merged here, with the tables it held that this build did not read. */
function markBundleMerged(file: string, sig: string, dbPath?: string, unread?: string[]): void {
  const db = openMemory(dbPath ?? currentMemoryDb());
  try {
    db.prepare(Q.mergedLedgerPut).run(file, sig, new Date().toISOString(), unread?.length ? unread.join(",") : null);
  } finally {
    db.close();
  }
}

function readHeader(bundlePath: string): { header: BundleHeader; aad: Buffer; dataOffset: number } {
  const fd = openSync(bundlePath, "r");
  try {
    const probe = Buffer.alloc(64 * 1024);
    readSync(fd, probe, 0, probe.length, 0);
    const firstNl = probe.indexOf(10, 0);
    const secondNl = firstNl >= 0 ? probe.indexOf(10, firstNl + 1) : -1;
    if (firstNl < 0 || secondNl < 0) throw new Error("Invalid zemory memory bundle header.");
    const magic = probe.subarray(0, firstNl + 1).toString("utf8");
    if (magic !== MAGIC) throw new Error("Not a zemory encrypted memory bundle.");
    const header = JSON.parse(probe.subarray(firstNl + 1, secondNl).toString("utf8")) as BundleHeader;
    if (header.format !== "zemory.memory.bundle" || (header.version !== 1 && header.version !== 2) || header.alg !== "aes-256-gcm") {
      throw new Error("Unsupported zemory memory bundle version.");
    }
    return { header, aad: probe.subarray(0, secondNl + 1), dataOffset: secondNl + 1 };
  } finally {
    closeSync(fd);
  }
}

function readAuthTag(bundlePath: string): Buffer {
  const size = statSync(bundlePath).size;
  if (size <= TAG_BYTES) throw new Error("Invalid zemory memory bundle: missing auth tag.");
  const fd = openSync(bundlePath, "r");
  try {
    const tag = Buffer.alloc(TAG_BYTES);
    readSync(fd, tag, 0, TAG_BYTES, size - TAG_BYTES);
    return tag;
  } finally {
    closeSync(fd);
  }
}

function timestamp(): string {
  return new Date().toISOString().replace(/[:.]/g, "-");
}

/** Decrypt a bundle's SQLite payload to `outPath` (must not yet exist). */
export async function decryptBundleToFile(
  opts: MemoryShareKeyOptions & { bundlePath: string },
  outPath: string,
): Promise<BundleHeader> {
  const { header, aad, dataOffset } = readHeader(opts.bundlePath);
  const size = statSync(opts.bundlePath).size;
  const cipherEnd = size - TAG_BYTES - 1;
  if (cipherEnd < dataOffset) throw new Error("Invalid zemory memory bundle: empty ciphertext.");
  const secret = readShareSecret(opts);
  const salt = Buffer.from(header.kdf.salt, "base64");
  const iv = Buffer.from(header.iv, "base64");
  const decipher = createDecipheriv(header.alg, deriveKey(secret, salt, header.kdf), iv);
  decipher.setAAD(aad);
  decipher.setAuthTag(readAuthTag(opts.bundlePath));
  await pipeline(
    createReadStream(opts.bundlePath, { start: dataOffset, end: cipherEnd }),
    decipher,
    createWriteStream(outPath, { flags: "wx" }),
  );
  return header;
}

export async function importMemoryBundle(opts: ImportMemoryBundleOptions): Promise<ImportMemoryBundleResult> {
  // The main store is a CONTAINER of many blocks, not a snapshot of the whole store ⇒ there is nothing to "replace
  // the whole DB" with. Point the way to `--merge` (works even on a blank machine: merge creates the store itself)
  // instead of letting the user get the sentence "Not a zemory encrypted memory bundle" and guess.
  if (isChunkContainer(opts.bundlePath)) {
    throw new Error(
      "This is the MAIN container of many blocks, not a snapshot of a whole store - use `zemory memory import <file> --merge` " +
        "(merge also works on a machine that has no store yet).",
    );
  }
  const targetPath = opts.dbPath ?? currentMemoryDb();
  if (existsSync(targetPath) && !opts.force) {
    throw new Error(`Refusing to overwrite existing memory DB: ${targetPath}. Re-run with --force to replace it.`);
  }
  mkdirSync(dirname(resolve(targetPath)), { recursive: true });
  const tmpPath = join(dirname(resolve(targetPath)), `.zemory-import-${process.pid}-${Date.now()}.tmp`);
  let backupPath: string | null = null;
  try {
    const header = await decryptBundleToFile(opts, tmpPath);
    // A "rows" bundle carries source rows only — it is NOT a runnable memory DB
    // (no FTS, no vec_*, no digest). Materialize a fully-migrated empty DB and
    // merge the rows in, so the result is a complete memory either way.
    if ((header.payload ?? "full") === "rows") {
      if (existsSync(targetPath)) {
        backupPath = `${targetPath}.bak-${timestamp()}`;
        renameSync(targetPath, backupPath);
      }
      openMemory(targetPath).close(); // create + migrate a fresh, complete schema
      await mergeMemoryBundle({ ...opts, dbPath: targetPath });
      rmSync(tmpPath, { force: true });
      return { dbPath: targetPath, bundlePath: opts.bundlePath, bytes: header.source.bytes, backupPath };
    }
    if (existsSync(targetPath)) {
      backupPath = `${targetPath}.bak-${timestamp()}`;
      renameSync(targetPath, backupPath);
    }
    renameSync(tmpPath, targetPath);
    return { dbPath: targetPath, bundlePath: opts.bundlePath, bytes: header.source.bytes, backupPath };
  } catch (error) {
    rmSync(tmpPath, { force: true });
    if (backupPath && !existsSync(targetPath) && existsSync(backupPath)) renameSync(backupPath, targetPath);
    throw error;
  }
}

export interface MergeMemoryBundleOptions extends MemoryShareKeyOptions {
  bundlePath: string;
  dbPath?: string;
  /** Provenance lanes to NOT pull from the incoming bundle (scoped sync). */
  excludeLanes?: ScopeLane[];
  /**
   * Where the decrypted chunk and the merge copy go (each about the size of one channel segment - 5 GB on 21/11).
   * Default: the OS temp folder. `vectors-catchup --tmp` passes its folder here too: it moved only the probe until
   * 21/11, and the 10 GB of chunk + merge copies still filled C: (PC).
   */
  tmpDir?: string;
}

export interface MergeMemoryBundleResult {
  dbPath: string;
  bundlePath: string;
  sessionsBefore: number;
  sessionsAfter: number;
  messagesBefore: number;
  messagesAfter: number;
  sessionsAdded: number;
  messagesAdded: number;
  /** Vectors received from the package (carried along since 2026-08-12) — 0 for old-generation packages. */
  vectorsApplied?: number;
  /** Why vectors were NOT accepted (usually an embedding config mismatch). Said out loud instead of silently dropped. */
  vectorsSkippedReason?: string;
  /** Tables of the bundle holding rows this build does not read (a newer build's side table) - kept in the merged ledger. */
  unreadTables?: string[];
  /** Attachments the bundle added (0 when it carried none, or only ones held already). */
  attachmentsAdded?: number;
}

/**
 * MERGE a bundle into the existing local memory — ADDITIVE, never destructive.
 * Sessions/messages are copied with INSERT OR IGNORE (sessions keyed by id;
 * messages by their UNIQUE(session_id, uuid)), so anything already present is
 * kept untouched and only genuinely new rows are added — no machine overwrites
 * another, and the original DB is never replaced. Each session keeps the `host`
 * stamped by its producing machine, so provenance survives the merge.
 *
 * NOT copied: ingest_state (per-machine file offsets — merging would corrupt the
 * local incremental scan), vec_chunks (keyed by local message ids that differ
 * across DBs — re-embed new messages with `memory embed`), and doc/section/
 * changelog (those travel via git, not the memory bundle).
 */
/**
 * Merge a package into the local store. Accepts BOTH shapes:
 *  • a single bundle (every old-generation package, and each block inside a container);
 *  • a **multi-block container** — the main store on Drive since 2026-08-12.
 *
 * 🔴 Why this door must be open: `zemory memory import` is the NEW MACHINE HANDOVER path in the docs.
 * The first version of the one-file route only taught `syncDrive` to read containers, so `import` meeting the main store
 * returned *"Not a zemory encrypted memory bundle"* — someone following the docs exactly still failed, exactly the
 * BROKEN handover path that `skill sync-path` was born to catch. Measured as soon as it was tried for real.
 */
export async function mergeMemoryBundle(opts: MergeMemoryBundleOptions): Promise<MergeMemoryBundleResult> {
  if (isChunkContainer(opts.bundlePath)) {
    const chunks = listChunks(opts.bundlePath);
    if (!chunks.length) throw new Error("The main container is empty (no block could be read).");
    const targetPath = opts.dbPath ?? currentMemoryDb();
    let first: MergeMemoryBundleResult | null = null;
    let last: MergeMemoryBundleResult | null = null;
    let vectors = 0;
    let attachments = 0;
    let skipReason: string | undefined;
    const unread = new Set<string>();
    for (const chunk of chunks) {
      const tmp = mkdtempSync(join(opts.tmpDir?.trim() || tmpdir(), "zemory-mchunk-"));
      try {
        const part = join(tmp, "chunk.enc");
        await extractChunk(opts.bundlePath, chunk, part);
        const r = await mergeSingleBundle({ ...opts, bundlePath: part });
        vectors += r.vectorsApplied ?? 0;
        attachments += r.attachmentsAdded ?? 0;
        // a chunk whose vectors were skipped says why - dropping the reason here hid a full disk as "804,626 vectors
        // missing" (PC 21/11)
        skipReason ??= r.vectorsSkippedReason;
        for (const t of r.unreadTables ?? []) unread.add(t);
        first ??= r;
        last = r;
      } finally {
        rmSync(tmp, { recursive: true, force: true });
      }
    }
    return {
      dbPath: targetPath,
      bundlePath: opts.bundlePath,
      sessionsBefore: first!.sessionsBefore,
      sessionsAfter: last!.sessionsAfter,
      messagesBefore: first!.messagesBefore,
      messagesAfter: last!.messagesAfter,
      sessionsAdded: last!.sessionsAfter - first!.sessionsBefore,
      messagesAdded: last!.messagesAfter - first!.messagesBefore,
      vectorsApplied: vectors,
      attachmentsAdded: attachments,
      ...(skipReason ? { vectorsSkippedReason: skipReason } : {}),
      ...(unread.size ? { unreadTables: [...unread].sort() } : {}),
    };
  }
  return mergeSingleBundle(opts);
}

async function mergeSingleBundle(opts: MergeMemoryBundleOptions): Promise<MergeMemoryBundleResult> {
  const targetPath = opts.dbPath ?? currentMemoryDb();
  const dir = mkdtempSync(join(opts.tmpDir?.trim() || tmpdir(), "zemory-memory-merge-"));
  const srcPath = join(dir, "incoming.db");
  try {
    const incoming = await decryptBundleToFile(opts, srcPath);
    // A "rows" bundle is already at the current schema and carries no WAL, so it
    // attaches as-is. A "full" snapshot still needs normalizing (adds `host` on a
    // pre-v4 bundle) and its WAL dropped before ATTACH.
    if ((incoming.payload ?? "full") !== "rows") {
      const src = openMemory(srcPath);
      try {
        src.pragma("wal_checkpoint(TRUNCATE)");
        src.pragma("journal_mode = DELETE");
      } finally {
        src.close();
      }
    }

    const db = openMemory(targetPath);
    try {
      const count = (sql: string): number => (db.prepare(sql).get() as { c: number }).c;
      const sessionsBefore = count("SELECT COUNT(*) c FROM sessions");
      const messagesBefore = count("SELECT COUNT(*) c FROM messages");
      let replacedIds: number[] = [];
      let attachmentsAdded = 0;
      let unreadTables: string[] = [];
      db.prepare(Q.attachSrc).run(srcPath);
      try {
        unreadTables = unreadSrcTables(db);
        // Scoped sync: don't pull "shared" lanes the user excluded. Skip the
        // incoming sessions that match, and any messages under them.
        const excl = opts.excludeLanes?.length ? laneSqlClause("x", opts.excludeLanes) : { match: "", params: [] as unknown[] };
        const sessionsWhere = excl.match ? ` WHERE id NOT IN (SELECT id FROM src.sessions x WHERE ${excl.match})` : "";
        const notExcluded = (col: string) =>
          excl.match ? ` AND ${col} NOT IN (SELECT id FROM src.sessions x WHERE ${excl.match})` : "";
        db.transaction(() => {
          // Carry `origin` across machines (v6) so captured web-chat keeps its
          // 'web' lane on the receiving PC. COALESCE guards a pre-v6 bundle
          // (openMemory above migrates the incoming DB, so src.sessions.origin
          // exists; the COALESCE is belt-and-braces for a null).
          db.prepare(
            `INSERT OR IGNORE INTO sessions (id, source, origin, project_root, cwd, title, host, started_at, ended_at, message_count)
             SELECT id, source, COALESCE(origin, 'local'), project_root, cwd, title, host, started_at, ended_at, message_count FROM src.sessions${sessionsWhere}`,
          ).run(...excl.params);
          // id is AUTOINCREMENT and differs across DBs — omit it (FTS triggers
          // fire on real inserts). Dedup in two passes:
          //  • uuid present → UNIQUE(session_id, uuid) + OR IGNORE handles it.
          //  • uuid NULL (≈ tool/codex/lmstudio lines) → UNIQUE treats NULLs as
          //    distinct, so OR IGNORE would re-insert on every merge. Match on
          //    content identity instead so a re-merge of the same bundle adds 0.
          db.prepare(
            `INSERT OR IGNORE INTO messages (session_id, uuid, role, content, tool_name, timestamp)
             SELECT session_id, uuid, role, content, tool_name, timestamp FROM src.messages WHERE uuid IS NOT NULL${notExcluded("session_id")}`,
          ).run(...excl.params);
          db.prepare(
            `INSERT INTO messages (session_id, uuid, role, content, tool_name, timestamp)
             SELECT s.session_id, s.uuid, s.role, s.content, s.tool_name, s.timestamp
             FROM src.messages s
             WHERE s.uuid IS NULL
               AND NOT EXISTS (
                 SELECT 1 FROM messages m
                 WHERE m.session_id = s.session_id AND m.uuid IS NULL
                   AND m.role IS s.role AND m.timestamp IS s.timestamp AND m.content IS s.content
               )
               -- Dedup INSIDE the incoming bundle too: the NOT EXISTS above compares only with rows ALREADY HERE, so two equal
               -- copies in one bundle were both inserted (measured 2026-08-27: the shared folder carried 10,271 NULL duplicates
               -- of one machine, a rebuild gave 21,502 rows). The copy with the smallest rowid is kept.
               AND s.rowid = (
                 SELECT MIN(d.rowid) FROM src.messages d
                 WHERE d.session_id = s.session_id AND d.uuid IS NULL
                   AND d.role IS s.role AND d.timestamp IS s.timestamp AND d.content IS s.content
               )${notExcluded("s.session_id")}`,
          ).run(...excl.params);
          db.exec(
            `INSERT OR IGNORE INTO known_stores (store_root, source, found_at)
             SELECT store_root, source, found_at FROM src.known_stores`,
          );
          // Re-derive per-session counts/spans now that messages may have grown - for the sessions this bundle carries only.
          // Over every session it re-read the whole messages table per block: 72 s on an SSD, past the channel's 30-minute
          // merge wait on a 5.5 GB store on a spinning disk (2026-10-25: every block the second machine received expired).
          db.exec(
            `UPDATE sessions SET
               message_count = (SELECT COUNT(*) FROM messages WHERE session_id = sessions.id),
               started_at    = (SELECT MIN(timestamp) FROM messages WHERE session_id = sessions.id),
               ended_at      = (SELECT MAX(timestamp) FROM messages WHERE session_id = sessions.id)
             WHERE id IN (SELECT id FROM src.sessions UNION SELECT session_id FROM src.messages)`,
          );
          // L3: the attachments a bundle carries, on this machine's own message ids (memory/attachment-ship.ts)
          if (MERGE_READS.has("attachment_ship")) attachmentsAdded = receiveAttachments(db);
          // a session replaced whole at its origin: drop the older copies here once every listed line has arrived
          // web sessions: the bigger copy wins (plan/24 §14); the lines whose text grew lose their stale vectors and digest
          const grown = db.prepare(Q.webLongerWins).all() as { id: number; session_id: string }[];
          if (grown.length && db.prepare(Q.tableExists).get("session_digest")) for (const sid of new Set(grown.map((g) => g.session_id))) db.prepare(Q.deleteSessionDigest).run(sid);
          // a side table is merged only when listed in MERGE_READS: the list and the merge cannot drift apart
          if (MERGE_READS.has("session_replaced")) receiveReplaces(db, hostname() || "unknown");
          if (MERGE_READS.has("session_title")) mergeTitles(db); if (MERGE_READS.has("session_account")) mergeAccounts(db);
          if (MERGE_READS.has("training_file_ship")) mergeTrainingFiles(db);
          replacedIds = [...grown.map((g) => g.id), ...followReplacedText(db), ...applyReplaces(db)];
          db.exec("DELETE FROM sessions WHERE message_count = 0 AND id IN (SELECT id FROM src.sessions)");
        })();
      } finally {
        db.prepare(Q.detachSrc).run();
      }
      const sessionsAfter = count("SELECT COUNT(*) c FROM sessions");
      const messagesAfter = count("SELECT COUNT(*) c FROM messages");
      db.close(); // release the store before the vector layer reopens it with a connection that has sqlite-vec
      // Vectors travel WITH the package: appended after the messages are in the store, because they look up local ids by
      // (session_id, uuid) — running first there would be nothing to look up. Fail-open: an embedding config
      // mismatch or a missing extension only loses the vector part, the messages still all go in.
      const vec = receiveVectorsFrom(srcPath, targetPath);
      if (replacedIds.length) forgetVectors(targetPath, replacedIds);
      return {
        dbPath: targetPath,
        bundlePath: opts.bundlePath,
        sessionsBefore,
        sessionsAfter,
        messagesBefore,
        messagesAfter,
        sessionsAdded: sessionsAfter - sessionsBefore,
        messagesAdded: messagesAfter - messagesBefore,
        vectorsApplied: vec.applied,
        attachmentsAdded,
        ...(vec.reason ? { vectorsSkippedReason: vec.reason } : {}),
        ...(unreadTables.length ? { unreadTables } : {}),
      };
    } finally {
      if (db.open) db.close();
    }
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

/** Find the share key: explicit path → ~/.zemory/share.key → <root>/share/share.key. */
export function resolveShareKey(projectRoot: string, explicit?: string): string | undefined {
  for (const c of [explicit, join(currentMemoryDir(), "share.key"), join(projectRoot, "share", "share.key")]) {
    if (c && existsSync(c)) return c;
  }
  return undefined; // fall back to ZEMORY_SHARE_KEY env (export/import read it)
}

export interface DriveSyncResult {
  driveDir: string;
  /** Fresh ingest of THIS machine's transcripts done right before export. */
  scanned: { newMessages: number; changedFiles: number };
  exported: string;
  exportedBytes: number;
  /** Sync depth used for the export (plan 08 §7): "lean" rows | "full" snapshot. */
  level: SyncLevel;
  /** What this machine wrote out this run (delta series, plan 08 §7 / plan 14 §3b). */
  push: {
    /** "baseline" (full row set) · "delta" (rows since watermark) · "full" (whole-DB
     *  snapshot) · "compact" (fresh baseline that replaced old deltas) · "none". */
    kind: "baseline" | "delta" | "full" | "compact" | "none";
    file: string;
    bytes: number;
    messages: number;
    /** Old delta files removed by a compaction (their rows live on in the baseline). */
    removed: number;
    /** kind "none" for a reason other than "nothing new": what stopped the write (said, not swallowed). */
    reason?: string;
  };
  merged: { file: string; sessionsAdded?: number; messagesAdded?: number; skipped?: boolean; error?: string;
    /** Skipped by a SIGNATURE READ IN PLACE, NOT by copying the block out (`plan/08 §8c` ①). Exposed so the
     *  test gate can measure it — without this flag "skipped" and "copied then skipped" look exactly
     *  alike, and the gate watching it becomes decoration (the 2026-08-25 mutation caught exactly that case). */
    cheap?: boolean }[];
  /** New vectors built at the end of sync (this machine's + merged messages). */
  embedded: number;
  vectorRemaining: number;
}

/** Delta series knobs (plan 08 §7). */
const DRIVE_SEQ_PAD = 6; // zero-padded so files sort lexically by age
const DRIVE_COMPACT_AT = 12; // ≥ this many of MY files → fold them into a fresh baseline

/**
 * ONE MAIN STORE ON DRIVE (user settled 2026-08-12) — replacing the "one series per machine" route entirely.
 *
 * The request verbatim: *"on drive there is always only 1 main store, 1 single file… no matter which machine
 * presses sync it always writes to that 1 single file, it must not write to another file"*.
 *
 * Why the old route had to go: per-machine series made EACH machine spawn its own baseline of the same
 * converged store. Measured 2026-08-12 on the real Drive: `MAY-B.000003` (1,312 sessions · 235,839
 * messages · 331 MB) and `MAY-A.000024` (1,314 · 238,422 · 336 MB) had almost THE SAME content —
 * 667 MB for what one package covers. Add the case of the other machine re-dumping its baseline three times in one day
 * (watermark dead after `import`) ⇒ 13 files / 2.9 GB.
 *
 * A KNOWN TRADE-OFF, written down so nobody is surprised: an encrypted package can NOT be edited piecemeal, so
 * every sync with changes rewrites the WHOLE package (~336 MB) instead of a ~100 KB delta. This is the price
 * of "one file", which the user settled on accepting. In return we only write when there REALLY is a change.
 *
 * WHY LOSING MESSAGES IS NOT A CATASTROPHE (the user's argument, and it is right): the REAL store lives in
 * `<repo>/data/global_memory.db` of EACH machine — the package on Drive is just a meeting place. When two machines
 * sync close together, the later one overwrites the earlier one's part; the earlier machine's next sync pushes it all
 * back. So the design here favours **clear error reporting** over trying to prevent every conflict.
 */
const MAIN_BUNDLE = "global_memory.enc";
/** The previous generation of the main store. Exactly ONE copy is kept — enough to roll back when a write breaks midway,
 *  without spawning again exactly the pile of files just cleaned up. */
const MAIN_BAK = "global_memory.bak.enc";
const SYNC_LOCK = "global_memory.sync.lock";
/** A lock older than this counts as ORPHANED (the other machine died midway). Generous because writing
 *  336 MB through a sync folder can take long; too tight and both machines think they have the right. */
const LOCK_STALE_MS = 15 * 60_000;

/**
 * MAIN STORE FORMAT — AN APPEND CONTAINER (user settled 2026-08-12: *"but it can append"*).
 *
 * ```
 * ZEMORY-MEMORY-CHUNKS v1\n
 * ZCHUNK <byte count>\n<one whole .enc bundle>
 * ZCHUNK <byte count>\n<one whole .enc bundle>
 * ```
 *
 * Each block is **a complete bundle** (with its own header · salt · iv · auth tag),
 * and may only be appended to the end of the file. Two consequences, and that is why this shape was chosen instead of reworking
 * the encryption layer:
 *  ① **Appending really is appending** — no decrypting, no re-encrypting, no touching old bytes.
 *    A normal sync round appends ~100 KB at the end, instead of rewriting ~336 MB.
 *  ② **No rewriting of the crypto layer** — every block goes through the existing `exportMemoryBundle` /
 *    `mergeMemoryBundle`; the only addition here is cutting bytes by a length prefix. Home-making
 *    a new crypto frame is the easiest place to go wrong in the whole repo, and there is no reason to touch it.
 *
 * A LENGTH prefix rather than scanning for a package-start marker: ciphertext looks random so it may
 * contain exactly the marker string, and a marker-scanning reader would cut wrongly in the middle of a package body.
 */
const CHUNKS_MAGIC = "ZEMORY-MEMORY-CHUNKS v1\n";
const CHUNK_PREFIX = "ZCHUNK ";
// ── SEGMENTED STORE (user settled 2026-08-30 — constitution article 16 amended, spec `plan/08 §8e`) ───────────
// The MEASURED root of the illness: Drive does not upload deltas ⇒ appending 0.3 MB to a 2,066 MB file makes DriveFS
// re-upload ALL 2 GB, 10–20 rounds/day ≈ 20–40 GB through the virtual drive layer ⇒ DriveFS hard-froze the OS layer
// 2 times/hour (30/08), dragging the daemon down with it. Segmenting: segment 1 keeps the old name `global_memory.enc`
// (backward compatible); when it reaches `SEGMENT_MAX` it is SEALED and `global_memory.002.enc` is opened… —
// each append round only touches the OPEN segment (≤256 MB); sealed segments are IMMUTABLE, Drive never
// uploads them again. The READ side is unchanged: the merge loop already scans every `.enc` and dedups by
// `file-name#block` + signature. The segment sequence is a GLOBAL order shared by all machines — NOT a
// per-machine series (what article 16 forbade and still forbids).
function segmentMaxBytes(): number {
  const v = Number(process.env.ZEMORY_SEGMENT_MAX ?? "");
  return Number.isFinite(v) && v > 0 ? v : 256 * 1024 * 1024;
}
const SEGMENT_RE = /^global_memory\.(\d{3})\.enc$/;
function segmentName(n: number): string {
  return n <= 1 ? MAIN_BUNDLE : `global_memory.${String(n).padStart(3, "0")}.enc`;
}
/** Every existing segment, in order — segment 1 is `global_memory.enc`, then `.002`, `.003`… */
/**
 * A channel folder that CANNOT BE READ ≠ an EMPTY channel — and confusing the two results in pushing the WHOLE store.
 *
 * Measured 2026-09-17: three auto-sync rounds died with *"File size (2.487.460.255) is greater than 2 GiB"*.
 * Traced: `readdirSync` on the Drive folder slipped (exactly the FLAKY code group of `§8d`) ⇒ `listSegments`
 * swallowed the error and returned EMPTY ⇒ `since = segs.length === 0 ? 0 : watermark` chose **0** ⇒ exported **the whole
 * store** (~2.4 GB) ⇒ hit Node's 2 GiB cap at the append step. Proof the folder really was flaky: the very
 * listing that day returned a line `-????????? global_memory.sync.lock` (stat slipped).
 *
 * 🔴 Had that round NOT hit the cap it would have been worse: it would have appended a 2.4 GB block **duplicating the whole store**
 * onto the channel — exactly what the 256 MB segmenting (`§8e`) was born to kill.
 *
 * `ENOENT` is the ONLY case counted as truly empty (first time, nobody has written anything). Every other code means
 * *could not read* ⇒ the caller must STOP, and must not infer any conclusion.
 */
export function segmentsReadVerdict(code: string | undefined): "empty" | "unreadable" {
  return code === "ENOENT" || code === undefined ? "empty" : "unreadable";
}

function listSegments(dir: string, strict = false): { path: string; n: number }[] {
  const out: { path: string; n: number }[] = [];
  let names: string[];
  try {
    names = readdirSync(dir);
  } catch (e) {
    const code = (e as NodeJS.ErrnoException).code;
    if (strict && segmentsReadVerdict(code) === "unreadable") {
      throw saidError(
        `The channel folder could not be read (${code ?? "?"}) - it is NOT taken as an empty channel. ` +
          "The store of this machine is whole; run again once the cloud drive answers.",
        `Không đọc được thư mục kênh (${code ?? "?"}), không coi là kênh trống. Bộ nhớ của máy này vẫn đủ; chạy lại khi ổ đám mây trả lời được.`,
        e,
      );
    }
    return out;
  }
  if (names.includes(MAIN_BUNDLE)) out.push({ path: join(dir, MAIN_BUNDLE), n: 1 });
  for (const f of names) {
    const m = SEGMENT_RE.exec(f);
    if (m) out.push({ path: join(dir, f), n: Number(m[1]) });
  }
  return out.sort((a, b) => a.n - b.n);
}
/**
 * What `memory import <file> --merge` reads: segment 1 of a Drive store (`global_memory.enc`) stands for the whole store, so
 * every segment beside it, in order; any other file is itself. An unreadable folder throws (never "only segment 1").
 */
export function containerSegments(file: string): string[] {
  if (basename(file) !== MAIN_BUNDLE) return [file];
  const segs = listSegments(dirname(resolve(file)), true).map((s) => s.path);
  return segs.length ? segs : [file];
}

/**
 * Is the channel EMPTY, for the one decision "export a BASELINE (since = 0) instead of a delta": no segment in this dir.
 * The caller lists STRICTLY (unreadable ≠ empty — `segmentsReadVerdict`, incident 2026-09-17).
 */
export function channelEmptyForBaseline(segments: number): boolean {
  return segments === 0;
}

/** The segment that will TAKE the next write: the last segment if it has room, otherwise the next one (not yet existing). */
function activeSegment(dir: string): { path: string; name: string; fresh: boolean } {
  // STRICT: this function decides WHERE TO WRITE. Wrongly guessing "empty" here means opening a fresh segment and
  // exporting a baseline — two irreversible decisions on the shared channel.
  const segs = listSegments(dir, true);
  if (segs.length === 0) return { path: join(dir, MAIN_BUNDLE), name: MAIN_BUNDLE, fresh: true };
  const last = segs[segs.length - 1];
  let full = false;
  try {
    full = statSync(last.path).size >= segmentMaxBytes();
  } catch {
    /* vanished midway — treat as not full, appendChunkVerified will build it itself */
  }
  if (!full) return { path: last.path, name: basename(last.path), fresh: false };
  const name = segmentName(last.n + 1);
  return { path: join(dir, name), name, fresh: true };
}

interface DriveLock {
  host: string;
  pid: number;
  at: string;
  /** v2: the lock owner HEARTBEATS (touches `at` again every `LOCK_BEAT_MS`). Missing flag = an OLD version, must be read
   *  with the WIDE orphan threshold — see `lockStaleMs()`. */
  beat?: boolean;
}

/** Heartbeat: the lock owner touches `at` again every 30 seconds while still working. */
// ZEMORY_LOCK_BEAT_MS: the test seam (same mould as ZEMORY_SEGMENT_MAX) - a test cannot wait 3 × 30 s for a missed beat
const LOCK_BEAT_MS = Number(process.env.ZEMORY_LOCK_BEAT_MS) > 0 ? Number(process.env.ZEMORY_LOCK_BEAT_MS) : 30_000;
/** Only after 3 missed beats is it considered dead. One beat missed because the machine was busy is NOT death (the same doctrine as
 *  `Rule_Keys_22_FailLoud`: N CONSECUTIVE beats must slip before concluding). */
const LOCK_BEAT_MISSES = 3;
/** Waiting for a turn: gradually widening, with a cap per wait beat. NO TOTAL cap — user settled "if you see the other machine
 *  writing then wait, run afterwards"; giving up would bring back exactly the old behaviour. */
const LOCK_WAIT_STEP_MAX_MS = 30_000;

/**
 * The threshold for considering a lock ORPHANED, depending on whether the lock owner heartbeats.
 *
 * 🔴 Why NOT one shared threshold: a machine running an old version (≤2.6.0) writes the lock ONCE and then works
 * for tens of minutes. Applying the heartbeat threshold (90 s) to it would **steal the lock midway** — recreating exactly the bug
 * being patched, only in the other direction. Measured 2026-08-25: the other machine appended a block at 13:08 while this machine's lock was already over
 * 15 minutes old, breaking both the sync round and the vector catch-up round.
 */
const lockStaleMs = (l: DriveLock): number => (l.beat ? LOCK_BEAT_MS * LOCK_BEAT_MISSES : LOCK_STALE_MS);

interface ChunkRef {
  index: number;
  offset: number; // first byte of the inner bundle (after skipping the prefix line)
  len: number;
}

function isChunkContainer(path: string): boolean {
  if (!existsSync(path)) return false;
  const fd = openSync(path, "r");
  try {
    const probe = Buffer.alloc(CHUNKS_MAGIC.length);
    readSync(fd, probe, 0, probe.length, 0);
    return probe.toString("utf8") === CHUNKS_MAGIC;
  } finally {
    closeSync(fd);
  }
}

/** Block index of the container. On a broken frame ⇒ STOP there and return the blocks that could be read:
 *  a write cut off midway (power loss, a sync client butting in) may only lose
 *  the TAIL, it must not make the whole file useless. */
function listChunks(path: string): ChunkRef[] {
  const size = statSync(path).size;
  const fd = openSync(path, "r");
  const out: ChunkRef[] = [];
  try {
    let pos = CHUNKS_MAGIC.length;
    for (let index = 0; pos < size; index++) {
      const head = Buffer.alloc(64);
      const got = readSync(fd, head, 0, Math.min(64, size - pos), pos);
      const nl = head.subarray(0, got).indexOf(10);
      if (nl < 0) break;
      const line = head.subarray(0, nl).toString("utf8");
      if (!line.startsWith(CHUNK_PREFIX)) break;
      const len = Number(line.slice(CHUNK_PREFIX.length));
      if (!Number.isSafeInteger(len) || len <= 0) break;
      const offset = pos + nl + 1;
      if (offset + len > size) break; // half-written block ⇒ drop it, the earlier part is still usable
      out.push({ index, offset, len });
      pos = offset + len;
    }
  } finally {
    closeSync(fd);
  }
  return out;
}

/** Append a prebuilt bundle to the end of the container (creating the container if it does not exist). */
/**
 * Append a package to the container — COPY IN BLOCKS, never `readFileSync` the whole package.
 *
 * `readFileSync` has a HARD CAP of ~2 GiB in Node (`ERR_FS_FILE_TOO_LARGE`), and this store's baseline package
 * is already **2.4 GB** — i.e. `--compact` (which always exports `since=0`) could NOT run today,
 * and the error fell out at the append step so it read as *"channel broken"* rather than *"package too big"*.
 * Copying in blocks makes the cap disappear, and memory use is constant instead of equal to the whole package.
 */
function appendChunk(containerPath: string, bundlePath: string): number {
  const len = statSync(bundlePath).size;
  if (!existsSync(containerPath)) writeFileSync(containerPath, CHUNKS_MAGIC);
  appendFileSync(containerPath, Buffer.from(`${CHUNK_PREFIX}${len}\n`, "utf8"));
  const rfd = openSync(bundlePath, "r");
  const wfd = openSync(containerPath, "a");
  try {
    const buf = Buffer.allocUnsafe(8 * 1024 * 1024);
    let done = 0;
    while (done < len) {
      const got = readSync(rfd, buf, 0, Math.min(buf.length, len - done), done);
      if (got <= 0) break;
      writeSync(wfd, buf, 0, got);
      done += got;
    }
    // Copying short in silence leaves a junk tail — `listChunks` STOPS on a junk tail, and every block
    // appended after it becomes invisible to EVERY machine (`§8d` rule ②). Throw so the layer above truncates again.
    if (done !== len) throw saidError(`appending the block copied short: ${done}/${len} bytes`, `nối khối chép thiếu: ${done}/${len} byte`);
  } finally {
    closeSync(rfd);
    closeSync(wfd);
  }
  return len;
}

/** Copy a file with a read/write loop (8 MB blocks), creating or truncating the target; no kernel copy, no mode copy. */
function copyByBlocks(src: string, dst: string): void {
  const len = statSync(src).size;
  const rfd = openSync(src, "r");
  const wfd = openSync(dst, "w");
  try {
    const buf = Buffer.allocUnsafe(8 * 1024 * 1024);
    let done = 0;
    while (done < len) {
      const got = readSync(rfd, buf, 0, Math.min(buf.length, len - done), done);
      if (got <= 0) break;
      writeSync(wfd, buf, 0, got);
      done += got;
    }
    if (done !== len) throw saidError(`copied short: ${done}/${len} bytes`, `chép thiếu: ${done}/${len} byte`);
  } finally {
    closeSync(rfd);
    closeSync(wfd);
  }
}

/** Number of append attempts before giving up (`plan/08 §8c` ④ — the "at most 3 times" clause, never built until now). */
const APPEND_ATTEMPTS = 3;

/**
 * Whether an append round SUCCEEDED or FAILED — decided by the BLOCK COUNT, not by whether it threw.
 *
 * Split out as a pure function because this is where it REVERSES the old version, and the only place worth guarding with
 * a gate: the old version let the exception judge, so the 26/08 round was counted as failed even though the block sat complete on the channel.
 * `threw && count complete ⇒ "ok"` is exactly that case, written out so nobody flips it back by accident.
 */
export function appendVerdict(threw: boolean, afterCount: number, expected: number): "ok" | "ok-despite-error" | "retry" {
  if (afterCount !== expected) return "retry"; // count wrong ⇒ failure, even when it did NOT throw
  return threw ? "ok-despite-error" : "ok"; // count complete ⇒ success, even when it DID throw
}

/**
 * Append a block then **RECOUNT THE BLOCKS** to judge success/failure — do not ask the exception.
 *
 * 🔴 THE EXCEPTION IS NOT THE REFEREE, THE CONTAINER STATE IS (2026-08-26). The auto-sync round of
 * 05:45 threw `UNKNOWN: unknown error, write` — libuv could not map the Windows error code that Google Drive
 * File Stream returned — **while the block sat COMPLETE on the channel**: re-measured, 40 blocks, 0 junk bytes,
 * the last block of the right length. Believing the exception throws away a block already written, then the next round exports
 * the same range again and appends a DUPLICATE — measured: blocks #37 and #39 matched byte for byte (22,270,367 bytes
 * / 3,812 messages), the shared channel bloated with copies rather than new data.
 *
 * Why it must TRUNCATE before retrying: a half-finished append leaves extra bytes at the tail, and `listChunks`
 * STOPS at extra bytes ⇒ appending on top of that would **bury alive every later block**. Truncating to the exact
 * length before appending is the only way for the next attempt not to spawn a worse breakage than the one being patched.
 */
/**
 * Read-to-count blocks, TOLERANT OF FLAKINESS — wraps `listChunks` in a synchronous retry for exactly the transient error family.
 *
 * Why it must exist (measured 2026-08-30, round 04:18Z): the write FINISHED, embed FINISHED (backlog at 0 for the first time that day),
 * but the verifying RE-READ hit Google Drive File Stream's `UNKNOWN: unknown error, read` and threw
 * STRAIGHT out — a whole 40-minute sync round died from one flaky read, the watermark did not move, 6,054 messages had to
 * queue for the next round. The write side already had 3 attempts (`appendChunkVerified`), the read-merge side already had
 * `withDriveRetry` — exactly ONE read slipped through the net. Synchronous sleep via `Atomics.wait` (the calling function is sync,
 * switching to async would change a signature that spreads into the tests); short waits 300ms→1200ms because Drive transients usually
 * pass in under a second (measured on earlier withDriveRetry rounds).
 */
function listChunksRetry(path: string, what: string): ChunkRef[] {
  let wait = 300;
  for (let attempt = 1; ; attempt++) {
    try {
      return listChunks(path);
    } catch (e) {
      if (attempt >= DRIVE_READ_ATTEMPTS || !isTransientFsError(e)) throw e;
      const code = (e as NodeJS.ErrnoException).code;
      console.error(`[sync] ${what}: counting blocks hit a flaky read (${code}) - try ${attempt + 1}/${DRIVE_READ_ATTEMPTS} in ${wait} ms.`);
      Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, wait);
      wait *= 2;
    }
  }
}

export function appendChunkVerified(containerPath: string, bundlePath: string, expected: number): number {
  const sizeBefore = existsSync(containerPath) ? quarantineTail(containerPath, listChunksRetry(containerPath, "before appending")) : 0; // unreadable tail moved aside first
  let written = 0;
  let lastErr: unknown = null;
  for (let attempt = 1; attempt <= APPEND_ATTEMPTS; attempt++) {
    try {
      written = appendChunk(containerPath, bundlePath);
      lastErr = null;
    } catch (e) {
      lastErr = e; // kept to report if the COUNT also says it failed — but no conclusion yet
    }
    // A SECOND measurement path, a different mechanism from what `appendFileSync` says (`Rule_Gate_11_VerifyClaims`).
    const after = existsSync(containerPath) ? listChunksRetry(containerPath, "checking after the append") : [];
    const tail = after[after.length - 1];
    const verdict = appendVerdict(lastErr !== null, after.length, expected);
    if (verdict !== "retry" && tail) {
      if (verdict === "ok-despite-error") {
        // Written out so the next round still knows this DID happen — the child's stderr is now kept.
        console.error(
          `[sync] the append threw "${lastErr instanceof Error ? lastErr.message : String(lastErr)}" ` +
            `but a recount finds ALL ${after.length} blocks => taken as APPENDED (the Drive channel reported a false error).`,
        );
      }
      return written || tail.len;
    }
    // TRUNCATE AFTER EVERY MISS — including the LAST one. The first version of this very fix only truncated while there were
    // attempts left, so the third attempt left the whole part it had just written on the shared channel (the gate caught
    // it: a 149-byte container instead of 132). That is exactly what is being patched: extra bytes at the tail make
    // `listChunks` stop early, and every block appended after it becomes invisible to EVERY machine.
    console.error(`[sync] the append failed (found ${after.length} blocks, expected ${expected}) - cut back to ${sizeBefore} bytes.`);
    try {
      truncateSync(containerPath, sizeBefore);
    } catch (e) {
      throw saidError(
        `The append failed and the tail of the container could NOT be cut back (${e instanceof Error ? e.message : String(e)}). ` +
          `The store of this machine is whole; do not sync again until ${containerPath} has been looked at.`,
        `Nối khối trượt và không cắt lại được đuôi file (${e instanceof Error ? e.message : String(e)}). ` +
          `Bộ nhớ của máy này vẫn đủ; đừng đồng bộ tiếp cho tới khi soi lại ${containerPath}.`,
        e,
      );
    }
  }
  const cause = lastErr ? `: ${lastErr instanceof Error ? lastErr.message : String(lastErr)}` : "";
  throw saidError(
    `Appending the block to the shared store failed ${APPEND_ATTEMPTS} times${cause}. The store of this machine is whole; run \`zemory memory sync\` again.`,
    `Nối khối lên kênh chung trượt sau ${APPEND_ATTEMPTS} lần${cause}. Bộ nhớ của máy này vẫn đủ; hãy đồng bộ lại.`,
  );
}

/** Cut a block out into a separate file to go through the existing merge path. */
/**
 * The signature of ONE BLOCK, read DIRECTLY in the container — the block is not copied out.
 *
 * 🔴 Why it is needed: the first `mergeContainer` extracted **every** block to a temp file before asking "already merged
 * or not". With a 1.7 GB container each sync round copied that many bytes again **just to discover
 * there was NOTHING new** — measured 2026-08-25: one sync round read **2.4 GB** and took ~1 hour on a
 * 0.55 MB/s channel, while the really new part was just one block of a few hundred KB.
 *
 * Signature = `<length>:<createdAt in the header>`, and the header is **plaintext at the start of the block** ⇒ reading
 * 64 KB at `chunk.offset` is enough. A known block ⇒ skipped at almost zero cost.
 */
/**
 * BLOCK IDENTITY — durable across machines, independent of POSITION (plan/24 §7c ①).
 *
 * 🔴 Differs from `chunkSignature` in the decisive way: that signature is for detecting a
 * FILE being rewritten, so `<file name>#<index>` as the key is enough — right for the SHARED
 * channel, where file names are a vocabulary common to all machines. On the machine-to-machine channel each machine
 * has its own segment order (constitution article 16, amended 2026-09-13), so `#21` on two
 * machines is TWO different blocks. Measured (plan/24 §6b test ⑤): keying by position
 * LOSES blocks, silently — each side thinks the other already has its block so it does not send.
 *
 * Uses `kdf.salt`: 16 random bytes generated FRESH for each package (see `exportMemoryBundle`),
 * sitting in the PLAINTEXT header ⇒ readable without decrypting, at the same cost of the first 64 KB of the
 * block as the signature. Missing salt (foreign/broken package) ⇒ `null` so the caller fails open itself.
 */
export function chunkBlockId(containerPath: string, chunk: { offset: number; len: number }): string | null {
  const fd = openSync(containerPath, "r");
  try {
    const probe = Buffer.alloc(Math.min(64 * 1024, chunk.len));
    readSync(fd, probe, 0, probe.length, chunk.offset);
    const firstNl = probe.indexOf(10, 0);
    const secondNl = firstNl >= 0 ? probe.indexOf(10, firstNl + 1) : -1;
    if (firstNl < 0 || secondNl < 0) return null;
    const header = JSON.parse(probe.subarray(firstNl + 1, secondNl).toString("utf8")) as BundleHeader;
    const salt = header?.kdf?.salt;
    return typeof salt === "string" && salt.length > 0 ? salt : null;
  } catch {
    return null;
  } finally {
    closeSync(fd);
  }
}

/** Merged-ledger key of a block: its id (`blk:<kdf.salt>`), or the position label when the id cannot be read. ONE rule
 *  for every writer of the ledger — merge, our own pushed block, the vector catch-up block. */
function ledgerKey(containerPath: string, chunk: { offset: number; len: number; index: number }, label?: string): string {
  const id = chunkBlockId(containerPath, chunk);
  return id ? `blk:${id}` : (label ?? `${basename(containerPath)}#${chunk.index}`);
}

/** The blocks of one container, read-only (where each sits and its size) - the ledger checks read it. */
export function listContainerChunks(path: string): ChunkRef[] {
  return listChunks(path);
}

export function chunkSignature(containerPath: string, chunk: ChunkRef): string {
  const fd = openSync(containerPath, "r");
  try {
    const probe = Buffer.alloc(Math.min(64 * 1024, chunk.len));
    readSync(fd, probe, 0, probe.length, chunk.offset);
    const firstNl = probe.indexOf(10, 0);
    const secondNl = firstNl >= 0 ? probe.indexOf(10, firstNl + 1) : -1;
    if (firstNl < 0 || secondNl < 0) return `${chunk.len}:`;
    const header = JSON.parse(probe.subarray(firstNl + 1, secondNl).toString("utf8")) as BundleHeader;
    return `${chunk.len}:${header.createdAt ?? ""}`;
  } catch {
    return `${chunk.len}:`; // unknown header ⇒ fall back to the length (a rewritten block is still detected)
  } finally {
    closeSync(fd);
  }
}

/** Number of attempts at a READ on the shared channel before giving up. */
const DRIVE_READ_ATTEMPTS = 3;

/**
 * FLAKY error codes of the cloud drive — a retry gets through, it is not really broken.
 *
 * `UNKNOWN` is the code libuv returns when Windows produces an error code it **cannot map** — exactly what
 * Google Drive File Stream produces. Measured 2026-08-26: `vectors-catchup` died at minute 5:42 with
 * `UNKNOWN: unknown error, read`, rerunning **exactly that command finished it**, and a full sequential
 * read of 1,832 MB the same session took 42.9 s **without a single error** (42.7 MB/s). Those three facts together
 * rule out the "channel broken/slow" hypothesis entirely: it is FLAKY.
 *
 * Deliberately does NOT accept `ENOENT`/`EACCES`: a missing file or missing permission is a durable fact; retrying
 * only slows things down and then reports the same error anyway — and hides a real config error.
 */
// ENOMEM: the WSL drive mount refuses a read when the 2 GB VM is short of memory (18/11: a 3.8 GB catch-up block died
// at 98% with "ENOMEM: not enough memory, read"; 29/10 the same on a 271 MB segment, clean on the retry).
const TRANSIENT_FS_CODES = new Set(["UNKNOWN", "EBUSY", "EIO", "EAGAIN", "ETIMEDOUT", "EPERM", "ENOMEM"]);

export function isTransientFsError(e: unknown): boolean {
  const code = (e as NodeJS.ErrnoException | null)?.code;
  return typeof code === "string" && TRANSIENT_FS_CODES.has(code);
}

/**
 * Retry a READ on the shared channel when the cloud drive is flaky.
 *
 * Symmetric with `appendChunkVerified` on the WRITE side: the write side re-measures itself by block count, the read side
 * has nothing to measure so the only path is **retrying**. Without this layer a single flake
 * kills the whole sync round — and the sync round may already have run for several minutes.
 */
export async function withDriveRetry<T>(what: string, fn: () => Promise<T>): Promise<T> {
  let wait = 500;
  for (let attempt = 1; ; attempt++) {
    try {
      return await fn();
    } catch (e) {
      if (attempt >= DRIVE_READ_ATTEMPTS || !isTransientFsError(e)) throw e;
      const code = (e as NodeJS.ErrnoException).code;
      // `[sync]` is the mark that makes the layer above KEEP this line even when the round succeeds — a
      // flake swallowed silently means next time nobody knows the channel has a problem (see `jobs/syncjob.ts`).
      console.error(`[sync] ${what}: flaky error ${code} - try ${attempt + 1}/${DRIVE_READ_ATTEMPTS} in ${wait} ms.`);
      await sleep(wait);
      wait *= 2;
    }
  }
}

async function extractChunk(containerPath: string, chunk: ChunkRef, outPath: string): Promise<void> {
  // Start clean once; a retry then RESUMES from the bytes already copied instead of re-reading the whole block
  // (a 3.8 GB block over the WSL drive mount takes 15-25 min; restarting it from zero on a hiccup at 98% wastes
  // all of that). Every byte written came from a successful read, and the GCM tag still checks the whole block.
  rmSync(outPath, { force: true });
  await withDriveRetry(`reading block #${chunk.index}`, async () => {
    let have = existsSync(outPath) ? statSync(outPath).size : 0;
    if (have > chunk.len) {
      rmSync(outPath, { force: true });
      have = 0;
    }
    if (have === chunk.len) return;
    await pipeline(
      createReadStream(containerPath, { start: chunk.offset + have, end: chunk.offset + chunk.len - 1 }),
      createWriteStream(outPath, { flags: have > 0 ? "a" : "w" }),
    );
  });
}

/** Take the right to write the main store. Returns a release function; throws a CLEAR error when another machine holds it.
 *  NOT a real lock (Drive has no file locks) — it only narrows the conflict window and,
 *  more importantly, turns a silent stepping-on-toes into a readable error message. */
function readDriveLock(path: string): DriveLock | null {
  try {
    const cur = JSON.parse(readFileSync(path, "utf8")) as DriveLock;
    return cur && typeof cur.host === "string" && typeof cur.at === "string" ? cur : null;
  } catch {
    return null; // no lock yet, or junk — both mean "nobody holds it"
  }
}

/**
 * THE SHARED STORE WRITE QUEUE (`plan/08 §8c`, user settled 2026-08-25:
 * *"if the other machine is writing then my machine must wait, run afterwards, sync afterwards"*).
 *
 * The previous version was NOT a queue: on meeting a lock it **threw an error** telling the user to press again, and the lock was written
 * ONCE so long-running work was read as dead. Measured consequence 2026-08-25: a merge round reading at
 * 0.55 MB/s held the lock ~1 hour ⇒ past the 15-minute orphan threshold ⇒ the other machine **legitimately** appended a block in the middle
 * of this machine's read ⇒ `UNKNOWN: unknown error, read`, breaking both the sync round and the vector catch-up round.
 *
 * Now: WAIT for the turn (gradually widening) · HEARTBEAT while holding · only go in when the old owner is **really dead**.
 *
 * `onWait` so the calling surface prints *"waiting for machine X"* — queuing must be VISIBLE, otherwise the user
 * reads it as a hang (`02_RULES`: an empty shell is the worst kind of breakage because it does not report an error, it lies).
 */
/**
 * Keep a lock file fresh every LOCK_BEAT_MS from a worker thread, whatever the main thread is doing. Returns the stop
 * function. No worker (an environment without worker_threads) ⇒ the old in-loop timer, still better than none.
 */
function startLockBeat(path: string, claim: DriveLock): () => void {
  const body = `const { workerData: d } = require("node:worker_threads"); const fs = require("node:fs");
    setInterval(() => { try { fs.writeFileSync(d.path, JSON.stringify({ ...d.claim, at: new Date().toISOString() })); } catch {} }, d.every);`;
  try {
    const w = new Worker(body, { eval: true, workerData: { path, claim, every: LOCK_BEAT_MS } });
    w.unref();
    w.on("error", () => { /* a beat that cannot write is a missed beat, never a crash of the run */ });
    return () => { void w.terminate(); };
  } catch {
    const t = setInterval(() => {
      try { writeFileSync(path, JSON.stringify({ ...claim, at: new Date().toISOString() } satisfies DriveLock)); } catch { /* missed beat */ }
    }, LOCK_BEAT_MS);
    if (typeof t.unref === "function") t.unref();
    return () => clearInterval(t);
  }
}

async function acquireDriveLock(
  dir: string,
  host: string,
  opts: { onWait?: (holder: string, waitedMs: number) => void; signal?: { aborted: boolean } } = {},
): Promise<() => void> {
  const path = join(dir, SYNC_LOCK);
  const started = Date.now();
  let step = 1_000;

  for (;;) {
    if (opts.signal?.aborted) throw saidError("Cancelled while waiting for the turn to write the shared store.", "Đã huỷ khi đang chờ tới lượt ghi kênh chung.");
    const cur = readDriveLock(path);
    // Same host is NOT enough to call the lock ours (plan/24 §4, 2026-10-07). The p2p channel has two
    // writers on ONE machine — the sync child (`pushAppend`) and the daemon appending received blocks —
    // and both carry the same host name. Host-only ownership let either one walk straight in; two
    // concurrent appends then make `appendChunkVerified` count `before + 2`, read it as a failed write and
    // truncate the tail, deleting the OTHER writer's block. Ours = same host AND (same pid, or a pid
    // that is no longer alive — a crashed run must not jam the queue).
    const mine = !cur || (cur.host === host && (cur.pid === process.pid || !pidAlive(cur.pid)));
    const dead = cur ? Date.now() - Date.parse(cur.at) >= lockStaleMs(cur) : true;

    if (mine || dead) {
      const claim: DriveLock = { host, pid: process.pid, at: new Date().toISOString(), beat: true };
      writeFileSync(path, JSON.stringify(claim));
      // RE-READ to confirm we really are the owner. If two machines both see "empty" they both write; the later
      // writer wins, and the other must know it LOST instead of thinking it holds the lock. The race cannot be eliminated
      // (Drive has no atomic writes) but the window is narrowed to one read.
      const back = readDriveLock(path);
      if (back && back.host === host && back.pid === process.pid) {
        // The beat runs in a WORKER THREAD, not on this event loop: an export is long synchronous work (29/10: a
        // `--compact` exporting the whole store for ~1 h) and a setInterval here never fired, so after 3 missed beats the
        // daemon's own auto-sync read the lock as dead and appended 4 blocks under it - the compaction then had to stop.
        const beat = startLockBeat(path, claim);
        return () => {
          beat();
          rmSync(path, { force: true });
        };
      }
      // lost the race ⇒ fall into the waiting branch like every other machine
    }

    opts.onWait?.(cur?.host ?? "?", Date.now() - started);
    await new Promise((r) => setTimeout(r, step));
    step = Math.min(step * 2, LOCK_WAIT_STEP_MAX_MS);
  }
}

/** Is a process on THIS machine still running? `EPERM` means it exists but belongs to someone else. */
function pidAlive(pid: number): boolean {
  if (!Number.isInteger(pid) || pid <= 0) return false;
  try {
    process.kill(pid, 0);
    return true;
  } catch (e) {
    return (e as NodeJS.ErrnoException).code === "EPERM";
  }
}

/** In-process queue per channel dir: one daemon can run several peer sessions at once, all with one pid. */
const channelWriteQueue = new Map<string, Promise<void>>();

/**
 * THE WRITE QUEUE of a channel container (plan/24 §4, user 2026-10-07: *"both machines may only write into 1 file
 * 1 db, and there must be a queue, whichever machine sends first goes in first, then the other machine"*).
 *
 * Every writer of a channel dir goes through here: our own export (`syncDrive` → `pushAppend`), blocks
 * received from another machine (`appendReceivedBlock`), and the move of legacy pens into the root.
 * Two layers, because there are two kinds of "another writer":
 *  ① same process (several peer sessions in the daemon) — a promise chain, first come first served;
 *  ② another process or another machine — the lock file with heartbeat (`acquireDriveLock`).
 * Returns the release function; the caller MUST call it in `finally`.
 */
export async function acquireChannelWriteLock(
  dir: string,
  opts: { host?: string; onWait?: (holder: string, waitedMs: number) => void; signal?: { aborted: boolean } } = {},
): Promise<() => void> {
  const key = resolve(dir).toLowerCase();
  const prev = channelWriteQueue.get(key) ?? Promise.resolve();
  let releaseLocal!: () => void;
  const mine = new Promise<void>((r) => (releaseLocal = r));
  const chained = prev.then(() => mine);
  channelWriteQueue.set(key, chained);
  await prev;
  let releaseFile: () => void;
  try {
    releaseFile = await acquireDriveLock(dir, opts.host ?? sanitizeHost(), { onWait: opts.onWait, signal: opts.signal });
  } catch (e) {
    releaseLocal();
    if (channelWriteQueue.get(key) === chained) channelWriteQueue.delete(key);
    throw e;
  }
  let done = false;
  return () => {
    if (done) return;
    done = true;
    try {
      releaseFile();
    } finally {
      releaseLocal();
      if (channelWriteQueue.get(key) === chained) channelWriteQueue.delete(key);
    }
  };
}

const sanitizeHost = (): string => (hostname() || "unknown").replace(/[^A-Za-z0-9._-]/g, "_");
const seriesName = (host: string, seq: number): string =>
  `global_memory.${host}.${String(seq).padStart(DRIVE_SEQ_PAD, "0")}.enc`;
const legacyName = (host: string): string => `global_memory.${host}.zemory.enc`;

/** My delta-series files in the folder, with their parsed sequence numbers. */
function listMySeries(dir: string, host: string): { file: string; seq: number }[] {
  const prefix = `global_memory.${host}.`;
  const out: { file: string; seq: number }[] = [];
  for (const f of readdirSync(dir)) {
    if (!f.startsWith(prefix) || !f.endsWith(".enc")) continue;
    const mid = f.slice(prefix.length, -".enc".length); // between prefix and .enc
    if (/^\d+$/.test(mid)) out.push({ file: f, seq: Number(mid) });
  }
  return out.sort((a, b) => a.seq - b.seq);
}

/** Every host with a series in the Drive folder, with file count + total size. */
function listDriveHosts(dir: string): { host: string; files: string[]; bytes: number }[] {
  const byHost = new Map<string, { host: string; files: string[]; bytes: number }>();
  for (const f of readdirSync(dir)) {
    const m = /^global_memory\.(.+?)\.(?:\d+|zemory)\.enc$/.exec(f);
    if (!m) continue;
    const host = m[1];
    const e = byHost.get(host) ?? { host, files: [], bytes: 0 };
    e.files.push(f);
    try {
      e.bytes += statSync(join(dir, f)).size;
    } catch {
      /* file vanished during listing */
    }
    byHost.set(host, e);
  }
  return [...byHost.values()].sort((a, b) => b.bytes - a.bytes);
}

export interface PruneHostResult {
  host: string;
  files: { file: string; bytes: number; merged: boolean }[];
  bytes: number;
  /** Eligible for safe deletion? */
  safe: boolean;
  /** Why it is NOT safe (empty when safe). */
  blockers: string[];
  /** Whether it was actually deleted (false on dry-run). */
  applied: boolean;
  removed: string[];
}

/**
 * Clean up the series of a DEAD host (a machine retired, nobody runs compact for it any more).
 *
 * Why it is needed: `pushToDrive` only compacts `listMySeries(dir, host)` — the series of the running machine
 * ITSELF. When an old machine stops being used its files **stay there forever** (measured 2026-08-05:
 * `MAY-C` left 9 files ~338 MB). This case will RECUR every time a machine is replaced.
 *
 * Safety rests on exactly the argument used for compaction — "the new one is a SUPERSET of what is
 * deleted" — but it must be proven, not trusted:
 *  ① EVERY file of that host has been merged into the local store (the `merged_bundles` table);
 *  ② this machine HAS its own series in the folder, and its watermark covers all local
 *     `messages`. Because merge is ADDITIVE (constitution article 11), the local store contains the old machine's whole content, so
 *     this machine's series is a superset ⇒ a third machine still gets all the data from it.
 * Missing either ⇒ REFUSE and say clearly what is missing. DRY-RUN by default.
 */
export function pruneDriveHost(o: {
  dir: string;
  host: string;
  apply?: boolean;
  dbPath?: string;
  /** This machine's identity (hostname by default) — a seam for tests. */
  selfHost?: string;
}): PruneHostResult {
  const dir = o.dir.trim();
  if (!existsSync(dir) || !statSync(dir).isDirectory()) throw new Error(`Drive folder not found: ${dir}`);
  const self = o.selfHost ? o.selfHost.replace(/[^A-Za-z0-9._-]/g, "_") : sanitizeHost();
  const host = o.host.trim().replace(/[^A-Za-z0-9._-]/g, "_");
  if (!host) throw new Error("Missing --prune-host <host>");
  if (host === self) {
    throw new Error(`"${host}" is THIS machine — its series is compacted automatically; prune is for retired hosts.`);
  }

  const entry = listDriveHosts(dir).find((h) => h.host === host);
  if (!entry) throw new Error(`No bundles for host "${host}" in ${dir}`);

  const files = entry.files.map((f) => {
    let merged: boolean;
    try {
      merged = isBundleMerged(f, bundleSignature(join(dir, f)), o.dbPath);
    } catch {
      merged = false; // cannot read ⇒ treat as NOT merged (leaning toward not deleting)
    }
    let bytes = 0;
    try {
      bytes = statSync(join(dir, f)).size;
    } catch {
      /* just vanished */
    }
    return { file: f, bytes, merged };
  });

  const blockers: string[] = [];
  const unmerged = files.filter((f) => !f.merged);
  if (unmerged.length) {
    blockers.push(`${unmerged.length}/${files.length} bundles are not merged into the store of this machine yet: ${unmerged.map((f) => f.file).join(", ")}`);
  }

  // ② This machine must be EMITTING a series covering the whole local store, otherwise after deletion
  //    the old machine's content has no remaining path to a third machine.
  // Since 2026-08-12 this machine's emitting path is the MAIN STORE (an append container), no longer a
  // host-named series. The two old shapes are still accepted so repos midway through do not get stuck.
  const mySeries = listMySeries(dir, self);
  const publishes = mySeries.length > 0 || existsSync(join(dir, legacyName(self))) || listSegments(dir).length > 0;
  if (!publishes) {
    blockers.push(`this machine (${self}) has no bundle in the folder yet - run \`zemory memory sync\` first, so what the old machine held has a way on`);
  } else {
    const db = openMemory(o.dbPath ?? currentMemoryDb());
    let maxLocal: number;
    try {
      maxLocal = (db.prepare(Q.maxMessageId).get() as { m: number }).m;
    } finally {
      db.close();
    }
    const wm = readExportWatermark(`drive:${self}`, o.dbPath);
    if (wm < maxLocal) {
      blockers.push(`the series of this machine covers only up to message #${wm}/${maxLocal} - run \`zemory memory sync\` to the end, then clean up`);
    }
  }

  const safe = blockers.length === 0;
  const removed: string[] = [];
  if (safe && o.apply) {
    for (const f of files) {
      try {
        rmSync(join(dir, f.file), { force: true });
        removed.push(f.file);
      } catch {
        /* a missed deletion of one file breaks nothing — the next cleanup continues */
      }
    }
  }
  return { host, files, bytes: entry.bytes, safe, blockers, applied: Boolean(o.apply) && safe, removed };
}

/**
 * One-shot cross-machine sync through a synced Drive FOLDER (not the live DB):
 * export THIS machine's bundle into the folder, then merge every OTHER machine's
 * bundle found there. Bundles are named per host so machines never clobber each
 * other. Returns what was pushed/merged; embedding of new rows is left to the
 * caller (`memory embed`).
 */
/** The WRITE channel. Each channel keeps ITS OWN mark — see `wmKeyFor`. */
export type SyncChannel = "drive" | "p2p";

/**
 * The key of the delta ledger, PER CHANNEL.
 *
 * 🔴 Why it changed (user settled 2026-09-16: *"there's no picking a side, because they don't collide at all"*):
 * the user is right — Drive and the machine-to-machine channel are TWO different DESTINATIONS, writing both does not break either.
 * What blocked that was not a conflict but **the ledger sharing one key**: the old version always wrote
 * `drive:<host>` regardless of destination. After a push to Drive the mark jumped up, so the other channel **never
 * saw** those messages again — silently and forever, the same family as the bug that hid 6,310 vectors
 * (`plan/08 §8b`). Splitting the key is the condition for turning on both channels at once.
 *
 * Backward compatible: the `drive` channel KEEPS the old key, so every running install does not push again from
 * scratch. The `p2p` channel starts at 0 — correct, because the channel folder has never received anything from this machine.
 */
export function wmKeyFor(channel: SyncChannel, host: string): string {
  return `${channel}:${host}`;
}

/** One training-label step of a sync on its own connection: it names what it did, and an error never fails the sync. */
function withTrainingDb(dbPath: string | undefined, did: string, step: (db: ReturnType<typeof openMemory>) => string[]): void {
  try {
    const db = openMemory(dbPath ?? currentMemoryDb());
    try {
      const names = step(db);
      // stdout: a report, not an error (PowerShell 5.1 paints a native command's stderr red - the PC read a green sync as failed)
      if (names.length) console.log(`[sync] training labels ${did}: ${names.join(", ")}`);
    } finally {
      db.close();
    }
  } catch (error) {
    console.error(`[sync] training labels: not ${did} - ${error instanceof Error ? error.message : String(error)}`);
  }
}

export async function syncDrive(opts: {
  driveDir: string;
  keyFile?: string;
  dbPath?: string;
  /** Sync depth (plan 08 §7). Omitted → the persisted setting (getSyncLevel). */
  level?: SyncLevel;
  /** This machine's identity for the delta series. Omitted → os.hostname().
   *  A seam for tests (to simulate two machines) and multi-identity setups. */
  host?: string;
  /** Build vectors for new rows at the end (default true). Off in tests that
   *  exercise the sync protocol, not the embedder. */
  embed?: boolean;
  /** FORCE a merge of the shared store this round instead of waiting for the block threshold (`--compact`).
   *  Used when the shared store has drifted and needs settling as "take THIS MACHINE's store" — see `pushAppend`. */
  compact?: boolean;
  /** Cut the WAIT-FOR-TURN loop (`plan/08 §8c` ③). The queue deliberately has no total cap — waiting is waiting —
   *  so there must be an explicit cancel path for the user (and for tests). */
  lockSignal?: { aborted: boolean };
  /**
   * Report the RUNNING STEP — a short stable code (`"scan"` · `"merge"` · `"lock-wait:<who>"` · `"export"` ·
   * `"write"` · `"verify"` · `"embed"`), NOT a human-readable sentence (the FE translates by code via i18n).
   * User settled 2026-08-30: *"it must show which step the sync is at"* — before, `/sync-status`
   * only had `running:true/false`, a whole long sync round was one black box, and when it "finished" while
   * the numbers had not changed there was no way to tell "not really finished" from "finished with nothing to push".
   */
  onProgress?: (phase: string) => void;
  /** The channel being written — decides the delta LEDGER KEY (`wmKeyFor`). Left empty ⇒ `drive` (the old path). */
  channel?: SyncChannel;
  /** `data/training/` whose reviewed labels go into the GM and come back from it (plan/38 §5). Omitted: zemory's own clone
   *  when this run syncs the live GM (no `dbPath`), none otherwise - a test store never touches the real labels. */
  trainingRoot?: string;
}): Promise<DriveSyncResult> {
  const dir = opts.driveDir.trim();
  if (!dir) throw new Error("No Drive folder linked.");
  if (!existsSync(dir) || !statSync(dir).isDirectory()) throw new Error(`Drive folder not found: ${dir}`);
  const onProgress = opts.onProgress ?? (() => {});
  // Capture THIS machine's latest transcripts into the DB FIRST, so the bundle
  // we upload can never miss the newest chat lines when switching machines.
  onProgress("scan");
  const scanReport = scan({ dbPath: opts.dbPath });
  const trainRoot = opts.trainingRoot ?? (opts.dbPath ? null : trainingRoot());
  // the labels of 01_raw into the GM before the export, so this run already carries them (plan/38 §5); fail-open
  if (trainRoot) withTrainingDb(opts.dbPath, "stored in the GM", (db) => storeTrainingFiles(db, trainRoot));
  const excludeLanes = getScopeExclude(); // scoped sync: same list both directions
  const host = opts.host ? opts.host.replace(/[^A-Za-z0-9._-]/g, "_") : sanitizeHost();
  const level = opts.level ?? getSyncLevel();

  // ── ONE MAIN STORE: MERGE FIRST, WRITE AFTER ───────────────────────────────────────
  // This order is mandatory and is the whole design: the main store (+ every leftover old-generation
  // package) must be merged into the local store FIRST, and only then is the local store exported over the main store. Doing
  // it the other way round and the package we write up lacks the other machine's part ⇒ overwriting really loses it.
  // After writing, the main store = the UNION of both sides, so the other machine merging down gets everything too.
  const merged: DriveSyncResult["merged"] = [];
  let push: DriveSyncResult["push"];

  // ── MINIMAL CRITICAL SECTION (`plan/08 §8c` ①) ────────────────────────────────
  // Merge is the HEAVY part (measured 2026-08-25: ~1 hour on a 0.55 MB/s channel). Holding the lock through that whole round
  // means the other machine queues correctly but **waits an hour**. Now: merge runs OUTSIDE the lock; the lock only
  // wraps the write part. A SECOND merge round right after taking the lock catches what another machine appended while
  // we were merging — almost free thanks to `chunkSignature` (known blocks are not copied).
  const mergeAll = async (record: "all" | "changed-only"): Promise<void> => {
    for (const f of readdirSync(dir).filter((f) => f.endsWith(".enc"))) {
      const full = join(dir, f);
      // The second round (inside the lock) only records what is REALLY new — otherwise the result table fills with
      // duplicate "skipped" lines, reading as if merged twice.
      const keep = (e: DriveSyncResult["merged"][number]): void => {
        // 🔴 ERRORS MUST NOT BE SILENT (audit 2026-09-03). Before, an `error` entry only sat in
        // `merged[]` while the sync round still returned `ok:true` and the log printed `auto-sync: OK` — so a file
        // on the shared store COULD NOT BE DECRYPTED on EVERY round, for 20 hours, without a single line complaining
        // (measured: segment 1 was left at 0 bytes by a `--compact` round ⇒ two entries
        // `"Invalid zemory memory bundle header."` per round). Exactly what `§8d rule ⑤` was born to
        // block: *a log line that cannot tell success from failure is noise*.
        // Does NOT fail the whole sync round (fail-open, article 9 — one odd file must not block the sync
        // path); it only must SAY SO. The `[sync]` mark is what makes `syncjob` keep the 8 KB tail.
        if (e.error) console.error(`[sync] shared store: could NOT merge "${e.file}" - ${e.error}`);
        if (record === "all" || !e.skipped) merged.push(e);
      };
      if (isChunkContainer(full)) {
        for (const e of await mergeContainer(full, f, { dbPath: opts.dbPath, keyFile: opts.keyFile, excludeLanes })) keep(e);
        continue;
      }
      let sig: string;
      try {
        sig = bundleSignature(full);
      } catch {
        continue; // vanished mid-listing → skip
      }
      if (isBundleMerged(f, sig, opts.dbPath)) {
        keep({ file: f, skipped: true });
        continue;
      }
      try {
        const r = await mergeMemoryBundle({ bundlePath: full, dbPath: opts.dbPath, keyFile: opts.keyFile, excludeLanes });
        markBundleMerged(f, sig, opts.dbPath, r.unreadTables);
        keep({ file: f, sessionsAdded: r.sessionsAdded, messagesAdded: r.messagesAdded });
      } catch (error) {
        keep({ file: f, error: error instanceof Error ? error.message : "merge failed" });
      }
    }
  };

  // Merge EVERY package in the folder: the main store (multi-block container) AND every leftover old-generation `.enc` file
  // — the user does not have to clean up by hand when switching to the one-file route. Does NOT exclude this machine's own
  // packages: in the one-file route a package name no longer says "whose"; dedup by SIGNATURE handles that.
  onProgress("merge");
  await mergeAll("all"); // ← OUTSIDE the lock: the heavy part, other machines can still write meanwhile

  // 🔴 THE ROLLBACK COPY IS A BACKUP, NOT THE MAIN STORE — say so when the shared store is LIVING OFF it
  // (user settled 2026-09-04: *"hey, I remember that one is the backup"*).
  //
  // `mergeAll` scans EVERY `*.enc` so it reads `global_memory.bak.enc` too. That is RIGHT and must be kept
  // (fail-open — never drop readable data). But it has a price already paid for real on
  // 03/09: a slipped merge round left segment 1 at **0 bytes**, all 48 blocks only remained in the rollback copy, and
  // because merge still read the rollback copy **sync still converged, all numbers still looked fine** — nobody knew the main store
  // had been empty for 20 hours. The breakage was never "it converges", but **converging silently while
  // broken**. And the rollback copy is what the NEXT merge round deletes on its first line (`rmSync(MAIN_BAK)`), so
  // living off it is living on a file already sentenced to death.
  //
  // A CHEAP probe: only reads the length prefix + 64-byte header of each block (no decrypting) — the same
  // path `chunkSignature` already uses in §8c ①. Compares BLOCK COUNTS: the rollback copy having more than the whole main segment sequence
  // ⇒ the main segments are short, and that is the only thing this test asserts.
  // TWO signs, and the FIRST is the one that really happened:
  //   ① SEGMENT 1 is missing / unreadable, while the rollback copy IS a valid container ⇒ the channel is living
  //      off the rollback copy. This is exactly the 03/09 situation and the clearest sign.
  //   ② segment 1 is there but the whole main segment sequence has FEWER blocks than the rollback copy ⇒ the main store has been truncated.
  // Comparing *block counts* alone is NOT enough: my first draft had only clause ②, and the gate caught it at once —
  // a fixture of 1 block vs 1 block did not fire, while segment 1 was ENTIRELY ABSENT. Equal counts
  // do not mean healthy.
  try {
    const bakPath = join(dir, MAIN_BAK);
    if (existsSync(bakPath) && isChunkContainer(bakPath)) {
      const bakChunks = listChunks(bakPath).length;
      const segs = listSegments(dir);
      const mainOk = segs.some((s) => basename(s.path) === MAIN_BUNDLE && isChunkContainer(s.path));
      let segChunks = 0;
      for (const s of segs) {
        if (isChunkContainer(s.path)) segChunks += listChunks(s.path).length;
      }
      if (!mainOk || bakChunks > segChunks) {
        console.error(
          `[sync] the shared store LIVES ON ITS ROLLBACK COPY: ${MAIN_BAK} has ${bakChunks} blocks` +
            (mainOk ? `, all main segments together only ${segChunks}` : `, and ${MAIN_BUNDLE} (segment 1) is MISSING or cannot be read`) +
            `. The rollback copy is a BACKUP and the next compaction DELETES it - rebuild the main segment BEFORE compacting. ` +
            `Look: \`zemory memory vectors-catchup --dry-run\`.`,
        );
      }
    }
  } catch {
    /* a side probe — if it fails, stay silent, it must NOT block the sync path (article 9) */
  }
  // ── EMBED FIRST, EXPORT AFTER (order reversed 2026-08-30) ───────────────────────────
  // Before, embed sat at the END of the round, while export was cut by `embedFrontierId` at the first message NOT yet embedded
  // (messages and vectors travel together — article 16). Measured consequence on the real store on the morning of 30/08: each round only
  // carried what the PREVIOUS round had embedded — always one beat behind; the auto round 03:56Z exported while the frontier was still
  // stuck ⇒ **carried 0 messages** and only then embedded, the watermark stood still (6504552) while 5,926 messages queued.
  // Embedding BEFORE export moves the frontier forward within this round and the package carries exactly what was just embedded.
  // Still: one capped batch (keeps the sync round from growing without limit) · OUTSIDE the lock (embedding 9 minutes while holding the lock would
  // make the other machine wait — plan/08 §8c ①) · fail-open (missing model ⇒ 0, FTS carries the load) · covers messages just merged
  // from other machines too (mergeAll finished right above).
  onProgress("embed");
  const embedded = opts.embed === false ? 0 : (await embedPending({ dbPath: opts.dbPath })).embedded;
  const release =
    level === "full"
      ? () => {}
      : await acquireChannelWriteLock(dir, {
          host,
          signal: opts.lockSignal,
          // Queuing must be VISIBLE: in silence the user reads it as a hang. Print once every ~30 s,
          // not every loop — the first loops widen gradually from 1 s, so printing every loop would be spam.
          onWait: (holder, waited) => {
            if (waited < 2_000 || Math.floor(waited / 30_000) !== Math.floor((waited - 1) / 30_000)) return;
            console.log(`  ⏳ waiting for the machine "${holder}" to finish writing the shared store (${Math.round(waited / 1000)}s)…`);
            onProgress(`lock-wait:${holder}`);
          },
        });
  try {
    // MERGE FIRST, WRITE AFTER — the invariant of the one-file route: overwriting before having the other machine's part really loses it.
    // This round catches exactly what appeared while we merged outside the lock.
    onProgress("merge");
    await mergeAll("changed-only");
    push =
      level === "full"
        ? await pushToDrive({ dir, host, level, excludeLanes, keyFile: opts.keyFile, dbPath: opts.dbPath, onProgress, channel: opts.channel })
        : await pushAppend({ dir, host, excludeLanes, keyFile: opts.keyFile, dbPath: opts.dbPath, compact: opts.compact, onProgress, channel: opts.channel });
  } finally {
    release();
  }
  // labels another machine sent (merged above) and this one lacks: written back into 01_raw, never over a file on disk
  if (trainRoot) withTrainingDb(opts.dbPath, "restored into 01_raw", (db) => {
    const r = restoreTrainingFiles(db, trainRoot);
    if (r.differs.length) console.log(`[sync] training labels: on disk with another content, left as they are: ${r.differs.join(", ")}`);
    return r.restored;
  });
  onProgress("done");

  // Stamp this machine's version onto the channel (only goes up — see `publishChannelVersion`).
  // Placed at the END, after the sync round has passed the heavy part: the stamp should only appear when this machine
  // really ran that version through cleanly, not when it has just started.
  publishChannelVersion(dir, appVersion(), host);

  return {
    driveDir: dir,
    scanned: { newMessages: scanReport.totals.newMessages, changedFiles: scanReport.changedFiles },
    exported: push.file,
    exportedBytes: push.bytes,
    level,
    push,
    merged,
    embedded,
    vectorRemaining: vectorRemaining(opts.dbPath),
  };
}

/**
 * FAST LANE embed step (plan/24 §12.7): embed from the frontier, in id order - the messages just written, not the shortest
 * pending ones anywhere in the store. No block is sealed (HP 18): the p2p channel ships a vector to each machine from the
 * db through `peer_vec_sent` the next time a link offers what it owes (user 2026-10-12: *"Messages first, vectors later"*).
 */
export async function embedFastLane(o: {
  dbPath?: string;
  /** Cap on one embed batch (default 256). */
  embedLimit?: number;
  /** Time budget for the embed step (ms). Past it the round seals what it has and reports `more` (plan/24 §12.7). */
  embedBudgetMs?: number;
  /** Messages per model batch — the budget is checked between batches, so a slow machine needs small ones. */
  embedBatch?: number;
  /**
   * The store's write queue (plan/24 §12.7). Given ⇒ this round runs as the EMBED LANE, in parallel with the fast lane's
   * other jobs: the model runs outside any turn, each batch write takes one.
   */
  writeTurn?: () => Promise<() => void>;
  /** No recent message waits ⇒ embed older ones, newest first, in the same pass (the fast lane's burst child). */
  backfill?: boolean;
}): Promise<{ embedded: number; embedMs: number; more: boolean; stuckAt: number | null }> {
  // No frontier ⇒ every recent message already has its vector.
  const t0 = Date.now();
  const frontier = embedFrontierId(o.dbPath ?? currentMemoryDb());
  const r = frontier
    ? await embedPending({
        dbPath: o.dbPath,
        limit: o.embedLimit ?? 256,
        fromId: frontier,
        countRemaining: false, // the round only needs `stoppedEarly`; the store-wide count cost ~13 s per round
        ...(o.embedBatch ? { batchSize: o.embedBatch } : {}),
        ...(o.embedBudgetMs ? { deadline: t0 + o.embedBudgetMs } : {}),
        ...(o.writeTurn ? { writeTurn: o.writeTurn } : {}),
      })
    : null;
  // A frontier the pass could not move (0 embedded: the message cannot be embedded here) — the lane must not respawn on it.
  const stuckAt = frontier !== null && (r?.embedded ?? 0) === 0 ? frontier : null;
  // Recent messages all embedded ⇒ the same child (one model in memory) goes on with the older ones, newest first. A
  // second process for the backfill (`embed --all`) loaded a second model beside this one and filled a 4 GB WSL (12/11).
  if (!frontier && o.backfill) {
    const b = await embedPending({
      dbPath: o.dbPath,
      limit: o.embedLimit ?? 256,
      newestFirst: true,
      countRemaining: false,
      ...(o.embedBatch ? { batchSize: o.embedBatch } : {}),
      ...(o.embedBudgetMs ? { deadline: t0 + o.embedBudgetMs } : {}),
      ...(o.writeTurn ? { writeTurn: o.writeTurn } : {}),
    });
    return { embedded: b.embedded, embedMs: Date.now() - t0, more: b.embedded > 0, stuckAt: null };
  }
  return { embedded: r?.embedded ?? 0, embedMs: Date.now() - t0, more: r?.stoppedEarly === true, stuckAt };
}

/**
 * Merge each NOT-yet-merged block of the main store into the local store.
 *
 * Dedup at the BLOCK level, not the FILE level: the main store changes every time a machine appends, so the whole-file
 * signature always differs ⇒ using it would merge from scratch on every sync. The dedup key is
 * `<file name>#<block index>` plus the signature of THAT block — the index alone is not enough,
 * because after a merge block #0 has completely different content.
 *
 * This machine's own blocks are merged again too (cheap: `INSERT OR IGNORE` adds nothing) — in exchange for
 * not having to guess "whose block is this" from the file name.
 */
async function mergeContainer(
  containerPath: string,
  displayName: string,
  o: { dbPath?: string; keyFile?: string; excludeLanes: ScopeLane[] },
): Promise<DriveSyncResult["merged"]> {
  const out: DriveSyncResult["merged"] = [];
  const chunks = listChunks(containerPath);
  for (const chunk of chunks) {
    const label = `${displayName}#${chunk.index}`;
    // The merged-ledger key is the BLOCK ID (`kdf.salt`), not the position (plan/24 §7c ①). Measured 2026-10-07: once the
    // p2p channel writes to its ROOT (one container), `global_memory.005.enc#3` names a Drive block AND a different channel
    // block — the two kept overwriting each other's ledger row, so each sync decrypted again what it already had. A block
    // id is the same wherever the block sits (Drive · root · legacy pen), so it is merged once. No id ⇒ position label.
    const id = chunkBlockId(containerPath, chunk);
    const key = ledgerKey(containerPath, chunk, label);
    const cheapSig = chunkSignature(containerPath, chunk);
    // CHEAP GATE: ask "already merged" with a signature read IN PLACE, before copying any byte.
    // Before, the block had to be extracted before asking ⇒ every sync round copied the whole container again (measured
    // 2026-08-25: read 2.4 GB / ~1 hour just to conclude "nothing new").
    if (isBundleMerged(key, cheapSig, o.dbPath)) {
      out.push({ file: label, skipped: true, cheap: true });
      continue;
    }
    // Carry-over from the position-keyed ledger: the same signature under the old label IS this block (signature =
    // length + createdAt). Record it under the id and skip — upgrading must not decrypt every channel again.
    if (id && isBundleMerged(label, cheapSig, o.dbPath)) {
      markBundleMerged(key, cheapSig, o.dbPath);
      out.push({ file: label, skipped: true, cheap: true });
      continue;
    }
    const tmp = mkdtempSync(join(tmpdir(), "zemory-chunk-"));
    const part = join(tmp, "chunk.enc");
    try {
      await extractChunk(containerPath, chunk, part);
      const sig = bundleSignature(part);
      if (isBundleMerged(key, sig, o.dbPath)) {
        out.push({ file: label, skipped: true });
        continue;
      }
      const r = await mergeMemoryBundle({ bundlePath: part, dbPath: o.dbPath, keyFile: o.keyFile, excludeLanes: o.excludeLanes });
      markBundleMerged(key, sig, o.dbPath, r.unreadTables);
      out.push({ file: label, sessionsAdded: r.sessionsAdded, messagesAdded: r.messagesAdded });
      // 🔴 YIELD the event loop after EVERY package. `mergeMemoryBundle` writes SQLite synchronously; merging the whole store takes
      // many minutes during which not a single network frame is handled: the heartbeat cannot answer, the TLS handshake
      // does not complete, and the machine card freezes in its last state. Measured 2026-09-25 on the other machine right after
      // it received the whole store: both ports accepted TCP without speaking TLS for many minutes, the green card stuck dead
      // while the link had already dropped. Yielding between packages is not the full answer yet (one big package still
      // blocks for that whole package) — the full answer is moving the merge into a child process, noted in `05_TODO`.
      await new Promise<void>((resolve) => setImmediate(resolve));
    } catch (error) {
      out.push({ file: label, error: error instanceof Error ? error.message : "merge failed" });
    } finally {
      rmSync(tmp, { recursive: true, force: true });
    }
  }
  return out;
}

// ── VERSION STAMP ON THE SHARED CHANNEL ─────────────────────────────────────────────
//
// The problem: once machine A finishes `git pull` + build, the repos ON MACHINE A get a yellow chip reminder
// (`syncCheck`, 2026-08-21) — but machine B is **completely blind**, nobody tells it there is a new
// version. The ledger recorded exactly the symptom: *"Repos on the SAME machine can do it AT ONCE; the other machine waits for a push."*
//
// Why go through DRIVE rather than ask GitHub (user settled 2026-08-23):
//   · this channel is already the cross-machine path approved by the constitution (article 16), and **every machine already polls
//     it every 30 minutes** through autosync ⇒ NO extra network layer, NO extra clock (article 1);
//   · asking GitHub would collide with article 7 (local-only), add a network dependency + rate limits, in exchange for
//     exactly one number.
// The file only holds a VERSION NUMBER — no user data — so it is NOT encrypted (unlike the `.enc` bundles).

/** Version stamp placed next to the main store: `<driveDir>/version.json`. */
export interface ChannelVersion {
  /** The HIGHEST semver ever seen on the channel. */
  latest: string;
  /** The commit that built that version (empty if it cannot be looked up — not blocking). */
  commit?: string;
  at: string;
  /** The machine that stamped it — so the reader knows whom to ask if that version breaks. */
  host: string;
}

const VERSION_STAMP = "version.json";

/** Semver comparison — the body is in `util/semver.ts`; re-exported here so old callers do not have to change their anchor. */
export { cmpSemver };

/** Read the channel's stamp. Fail-open: no Drive / no file / broken JSON ⇒ `null`. */
export function readChannelVersion(driveDir: string): ChannelVersion | null {
  try {
    const f = join(driveDir, VERSION_STAMP);
    if (!existsSync(f)) return null;
    const v = JSON.parse(readFileSync(f, "utf8")) as Partial<ChannelVersion>;
    return typeof v.latest === "string" && v.latest ? { latest: v.latest, commit: v.commit, at: v.at ?? "", host: v.host ?? "?" } : null;
  } catch {
    return null;
  }
}

/**
 * Stamp THIS MACHINE's version onto the channel — only when it is NEWER than the existing stamp.
 *
 * The "only goes up" constraint is the whole design: a machine still running an old version overwriting the stamp would
 * **drag back** the warning of every other machine, and that illness is silent (everyone sees "up to date").
 * The same ADDITIVE doctrine as article 11 — the shared channel may only move forward.
 *
 * Fail-open (article 9): if the write fails, let it go, it must NOT kill the sync round.
 *
 * One exception goes down: a stamp THIS machine wrote, above the build it now runs. A machine only stamps the build it
 * runs, so that gap means the version was renumbered (26/10: 5.9.1 became 4.8.3) or rolled back, and the stamp names a
 * build no one can fetch. A Docker install has no .git, so `isPhantomStamp` never gets a git measure there and the
 * phantom would win forever. Another machine that really runs the higher build stamps it again on its next sync.
 */
export function publishChannelVersion(driveDir: string, version: string, host: string, commit?: string): ChannelVersion | null {
  try {
    if (!version) return null;
    const cur = readChannelVersion(driveDir);
    const ownPhantom = cur !== null && cur.host === host && cmpSemver(version, cur.latest) < 0;
    if (cur && !ownPhantom && cmpSemver(version, cur.latest) <= 0) return cur;
    const next: ChannelVersion = { latest: version, commit, at: new Date().toISOString(), host };
    writeFileSync(join(driveDir, VERSION_STAMP), JSON.stringify(next, null, 2) + "\n", "utf8");
    return next;
  } catch {
    return null;
  }
}

/** A staged copy older than this belongs to a compaction that died: none runs this long (measured 20/11: 29 min for 5 GB). */
export const STALE_STAGED_MS = 12 * 3600_000;

/**
 * Remove the staged copies a dead compaction left in the channel folder (measured 20/11: `.global_memory.enc.staged-20400`,
 * 2.1 GB, survived a compaction on the PC). Judged by AGE, not by pid: the folder is shared, so the pid may be a live
 * process on the other machine, and a pid check here would be asked of the wrong machine.
 */
export function sweepStaleStaged(dir: string, now = Date.now()): string[] {
  const gone: string[] = [];
  let names: string[];
  try {
    names = readdirSync(dir);
  } catch {
    return gone;
  }
  for (const f of names) {
    if (!/^\..+\.staged-\d+$/.test(f)) continue;
    const p = join(dir, f);
    try {
      if (now - statSync(p).mtimeMs < STALE_STAGED_MS) continue;
      rmSync(p, { force: true });
      gone.push(f);
    } catch {
      /* a file another machine holds open stays for the next round */
    }
  }
  return gone;
}

/**
 * APPEND this machine's new part to the main store — the default write path since 2026-08-12.
 *
 * Nothing new ⇒ the file is NOT touched. This is the condition for a sync folder not to be woken
 * for no reason every 30 minutes.
 *
 * Merge when the block count passes the threshold: write a NEW container (one block, `since=0`) to a temp file then rename it
 * over — the old copy rolls back to `.bak`. A rename is an atomic operation on the same drive, so
 * there is no moment when the main store exists in a half state.
 */
async function pushAppend(o: {
  dir: string;
  host: string;
  excludeLanes: ScopeLane[];
  keyFile?: string;
  dbPath?: string;
  /** Force a merge of the shared store THIS round (`memory sync --compact`), without waiting for the block threshold. */
  compact?: boolean;
  onProgress?: (phase: string) => void;
  /** The channel being written — each channel has ONE delta mark of its own (`wmKeyFor`). */
  channel?: SyncChannel;
  /** See `ExportMemoryBundleOptions.vectorsLater` — the p2p fast lane only. */
  vectorsLater?: boolean;
}): Promise<DriveSyncResult["push"]> {
  const { dir, host, excludeLanes, keyFile, dbPath } = o;
  const onProgress = o.onProgress ?? (() => {});
  const segs = listSegments(dir, true);
  const active = activeSegment(dir);
  const wmKey = wmKeyFor(o.channel ?? "drive", host);
  // Blocks counted on the OPEN segment — the guard before/after writing compares on this SAME file (sealed
  // segments are immutable, no need to watch them).
  const chunks = !active.fresh && isChunkContainer(active.path) ? listChunks(active.path) : [];
  // FORCED MERGE (`--compact`): fold EVERY segment into one fresh segment 1 carrying this machine's whole store (since=0).
  //
  // Why this is a REAL operational action, not a one-off trick: the merge exports `since=0`, so the new container
  // carries ALL the vectors of the machine running it. That is the only way to make the shared store COMPLETE again after
  // it has drifted — and drift is real (measured 2026-08-25: ~22,000 vectors missing because embedded-later vectors
  // were not carried, see `plan/08 §8b`).
  //
  // 🔄 THE 48-BLOCK AUTOMATIC MERGE THRESHOLD IS **ABOLISHED** (2026-08-30, same round as segmenting — constitution article 16
  // amended): merging = rewriting the WHOLE store = exactly the 2 GB re-upload load that froze DriveFS, which segmenting was born
  // to kill. New machines lose nothing: every block is still decrypted exactly ONCE whichever file it sits in,
  // known blocks are skipped by an in-place signature (§8c ①). Merging is now only a MANUAL command.
  const compacting = o.compact === true;
  // `segs.length === 0` may only be read as "empty channel" when the listing SUCCEEDED — see
  // `segmentsReadVerdict`. `segs` here is taken with the STRICT yardstick, so empty is truly empty.
  // "Empty" for a p2p pen means the WHOLE channel (root + every pen) — `channelEmptyForBaseline`.
  const since = compacting || channelEmptyForBaseline(segs.length) ? 0 : (await lostOwnSince(dir, wmKey, dbPath, Date.now(), keyFile)) ?? readExportWatermark(wmKey, dbPath); // a block of ours the channel lost or garbled goes again

  const tmp = mkdtempSync(join(tmpdir(), "zemory-push-"));
  const part = join(tmp, "part.enc");
  try {
    // VECTORS EMBEDDED AFTER THE MESSAGE IS ALREADY ON THE CHANNEL (v23, 2026-08-27): a delta only carries vectors of messages
    // with id > watermark, so a message embedded after it has gone has no trip left to carry it — a recovery
    // drill measured 16,405 vectors missing even though this store has them all (constitution article 16). Now each round also carries the vectors
    // present in the store but NOT yet recorded in `vec_shipped` (the `vectorCatchUpIds` path of the catch-up command, reused
    // as is). A merge (since = 0) carries everything so it does not need this.
    const lateIds = since ? unshippedVectorIds(dbPath, since) : [];
    onProgress("export");
    const r = await exportMemoryBundle({
      outPath: part,
      dbPath,
      keyFile,
      force: true,
      excludeLanes,
      ...(since ? { sinceMessageId: since } : {}),
      ...(lateIds.length ? { vectorCatchUpIds: lateIds } : {}),
      ...(o.vectorsLater ? { vectorsLater: true } : {}),
      trainingFiles: true,
    });
    // A round with NO new messages but WITH embedded-later vectors must still go — that is exactly the case being patched. Labels alone go too (plan/38 §5).
    if (!r.rows || (r.rows.messages === 0 && !(r.vectorsShipped ?? 0) && !(r.trainingShippedIds?.length ?? 0))) {
      return { kind: "none", file: "", bytes: 0, messages: 0, removed: 0 };
    }
    // 🔴 RECHECK BEFORE WRITING (`plan/08 §8c` ⑤). Drive syncs WHOLE FILES: appending 76 MB = creating
    // a new version of the whole container. If the local copy is already STALE (the other machine just appended and we have not pulled
    // it yet) then what we push up is *old + our block* ⇒ **the other machine's block disappears, nobody reports it**.
    // The lock can NOT save this case — it only blocks both sides writing at once, not overwriting a stale copy.
    const chunksNow = !active.fresh && isChunkContainer(active.path) ? listChunks(active.path) : [];
    if (chunksNow.length !== chunks.length) {
      // Unknown blocks appeared after we listed ⇒ STOP, and let the next sync round merge them and then write.
      // Better to skip one round than swallow another machine's blocks (the REAL store lives on each machine — article 16).
      // Said, not swallowed (29/10: a 1-hour `--compact` stopped here and printed "nothing new to push").
      return { kind: "none", file: "", bytes: 0, messages: 0, removed: 0,
        reason: `the shared store changed while this machine was exporting (${chunks.length} → ${chunksNow.length} block(s) in ${basename(active.path)}) — nothing written, run again` };
    }
    let removed = 0;
    let written = 0; // bytes ACTUALLY appended this round — see the note at `bytes` below
    // A FRESH segment (just opened / empty store) starts with the magic ⇒ after appending it has exactly 1 block.
    const expected = compacting || active.fresh ? 1 : chunks.length + 1;
    const target = compacting ? join(dir, MAIN_BUNDLE) : active.path;
    onProgress("write");
    if (compacting) {
      sweepStaleStaged(dir);
      // MERGE: every segment folds into ONE fresh segment 1; the old segment-1 copy keeps exactly one generation as the rollback;
      // segments ≥2 are deleted (their content is already in the fresh segment — export since=0 AFTER merging everything).
      //
      // 🔴 THE PREVIOUS VERSION BROKE THE REAL CHANNEL (audit 2026-09-03). It built the fresh segment in `tmp` — i.e.
      // `os.tmpdir()`, drive `C:` — then `renameSync(fresh, target)` into the Drive folder (`G:`, a
      // DIFFERENT filesystem) ⇒ **EXDEV**, and Node left the target NONEXISTENT. The old note right here claimed
      // *"rename is atomic on the same drive"*, but the channel folder is almost never on the same drive
      // as the system temp. Worse: every DESTRUCTIVE step (delete the rollback · move segment 1 to the rollback · delete segments
      // ≥2) ran BEFORE the step that could slip, with no try/catch ⇒ one `--compact` round left the channel
      // losing segment 1 entirely, with the whole history only in `global_memory.bak.enc` — one more merge command would
      // `rmSync(MAIN_BAK)` and delete the only complete copy. Measured on the real channel: segment 1 **0 bytes
      // / 0 blocks**, `bak.enc` **48 blocks / 2.22 GB**, and EVERY sync round returned
      // `"Invalid zemory memory bundle header."` for segment 1.
      // The old gate could not fire: the fixture put `driveDir` right inside `tempDir()` ⇒ the same volume.
      //
      // Now: ① build the fresh segment LOCALLY (fast, does not wake DriveFS) → ② copy it into the TARGET
      // FOLDER under a temp name and RECOUNT the blocks there (the replacement must prove it is present and readable
      // BEFORE destroying anything) → ③ only then move segment 1 to the rollback → ④ rename on the SAME VOLUME into place.
      // A slip anywhere ⇒ put the rollback back in segment 1's place, the channel returns to exactly its old state.
      const fresh = join(tmp, "fresh.enc");
      writeFileSync(fresh, CHUNKS_MAGIC);
      written = appendChunk(fresh, part);
      for (const s of segs) removed += isChunkContainer(s.path) ? listChunks(s.path).length : 0;
      // The temp name lives INSIDE the channel folder: that is the condition for the final rename NOT crossing volumes.
      // It has a pid so two machines merging at once do not step on each other's temp file.
      const staged = join(dir, `.${MAIN_BUNDLE}.staged-${process.pid}`);
      const bak = join(dir, MAIN_BAK);
      let movedToBak = false;
      try {
        // byte-for-byte through read/write, not copyFileSync: on the Drive letter mounted in WSL (drvfs) the kernel copy
        // path is refused - EPERM, measured 30/10 on the first compaction that got this far - while appendChunk's
        // read/write loop works on the same folder every round
        copyByBlocks(fresh, staged);
        // RECOUNT ON THE TARGET, do not trust the local copy: this is where Drive is flaky (§8d) and also the only test
        // proving the replacement is readable before we destroy the existing copy.
        const stagedChunks = listChunksRetry(staged, "checking the compacted copy on the channel");
        if (stagedChunks.length !== expected) {
          throw saidError(
            `The compacted copy on the channel does not read whole (${stagedChunks.length} blocks, expected ${expected}) - the shared store is left untouched.`,
            `Bản gộp chép sang kênh không đọc đủ khối (${stagedChunks.length}, chờ ${expected}), kênh chung được giữ nguyên.`,
          );
        }
        if (existsSync(target)) {
          rmSync(bak, { force: true });
          renameSync(target, bak);
          movedToBak = true;
        }
        // FAULT-INJECTION seam for the test gate (same mould as `ZEMORY_SYNC_RUNNER` · `ZEMORY_SEGMENT_MAX`):
        // the "last step slips" case REALLY HAPPENED but only fires when the channel folder sits on a volume
        // different from the system temp — it cannot be reproduced in a test on every machine. Without this seam
        // the RECOVERY path right below is code no gate can measure, i.e. exactly the kind of "decorative gate"
        // this fix is out to cure.
        if (process.env.ZEMORY_COMPACT_FAULT === "rename") throw new Error("EXDEV (fault injected for the test gate)");
        renameSync(staged, target); // same volume ⇒ atomic, no EXDEV
        for (const s of segs) if (s.n > 1) rmSync(s.path, { force: true });
      } catch (e) {
        // RECOVERY: the channel must not be left in a "segment 1 lost" state. Put the rollback back first, then
        // throw the error up — better one failed merge round than a shared store that cannot be rebuilt.
        rmSync(staged, { force: true });
        if (movedToBak && !existsSync(target) && existsSync(bak)) renameSync(bak, target);
        throw e;
      }
    } else {
      // Fresh segment: build the magic shell IN PLACE then append — appendChunkVerified recounts as usual.
      if (active.fresh && !existsSync(target)) writeFileSync(target, CHUNKS_MAGIC);
      // Appending STRAIGHT onto the channel ⇒ this is where Drive throws fake errors, so we must recount before daring to conclude.
      // (The merge branch above writes to a LOCAL temp file then `rename`s, it does not go through that path.)
      written = appendChunkVerified(target, part, expected);
    }
    // EXACTLY the real stuck spot measured 2026-08-29: the write (`appendChunk`) usually finishes in a few seconds, while
    // the RE-READ to count blocks on a flaky Drive volume can hang a long time — the badge must say "verifying",
    // not stay silent so the user thinks the machine froze at the write step.
    onProgress("verify");
    // 🔴 CHECK AFTER WRITING (`plan/08 §8c` ④). Drive does not guarantee atomicity; if our block
    // disappears (overwritten by another copy) we must KNOW, not report "pushed" and leave it — that is exactly
    // the "lying surface" kind that `02_RULES` forbids. There is nothing to fix automatically here (writing again might
    // overwrite the newer copy in turn), so say it plainly and let the next sync round redo it.
    const after = listChunksRetry(target, "checking after the write");
    if (after.length !== expected) {
      throw saidError(
        `The shared store changed right after the write (${after.length} blocks, expected ${expected}) - the block just appended may have been overwritten. ` +
          `The store of this machine is whole; run \`zemory memory sync\` again to append it again.`,
        `Kênh chung đổi ngay sau khi ghi (${after.length} khối, chờ ${expected}), khối vừa nối có thể đã bị đè. ` +
          `Bộ nhớ của máy này vẫn đủ; hãy đồng bộ lại để nối lại.`,
      );
    }
    // 🔴 THE WATERMARK MOVES AS SOON AS THE BLOCK IS PROVEN PRESENT — before any optimisation (2026-08-26).
    // It used to sit AFTER the marking step below, so an error in the optimisation step also ate the truth of
    // "how far it was pushed". That was the mechanism of the 26/08 case: block #39 finished appending at 05:46:26, the job round
    // died afterwards, the watermark stayed at the 25/08 09:54 mark for **20 hours** — and every following round
    // exported the same old range again and appended a DUPLICATE block. The right order: once proven, record it,
    // then optimise. An optimisation layer must NOT be allowed to lose a fact already measured.
    writeExportWatermark(wmKey, r.rows.maxMessageId, dbPath); recordOwnBlock(dbPath, wmKey, chunkSignature(target, after[after.length - 1]), since, r.rows.maxMessageId);
    // RECORD the vectors that reached the channel — AFTER the block is proven present, for the same reason as the watermark above.
    markVectorsShipped(dbPath, r.vectorShippedIds ?? []);
    // the same for the training labels the block carried (memory/training-files.ts)
    if (r.trainingShippedIds?.length) {
      const tdb = openMemory(dbPath ?? currentMemoryDb());
      try {
        markTrainingShipped(tdb, r.trainingShippedIds);
      } finally {
        tdb.close();
      }
    }
    // MARK OUR OWN BLOCK AS MERGED — pure OPTIMISATION; if it fails we bear it and drag no one along.
    // This block's content was taken from the local store, so merging it back into that same store is
    // 100% redundant. Without the mark every later sync round would have to DECRYPT the whole block again just to
    // discover "0 new rows" — for a 336 MB block that is tens of seconds and a read of
    // the whole file, exactly what the append route was born to avoid. (Caught thanks to the `receiver dedup` case.)
    const mine = after[after.length - 1];
    if (mine) {
      const tmp2 = mkdtempSync(join(tmpdir(), "zemory-mark-"));
      try {
        const copy = join(tmp2, "mine.enc");
        await extractChunk(target, mine, copy);
        // Keyed by the REAL SEGMENT NAME — the merge side dedups by `<file name>#<block>`; hard-coding
        // MAIN_BUNDLE would mean blocks in segment .002 onward are never marked.
        markBundleMerged(ledgerKey(target, mine), bundleSignature(copy), dbPath);
      } catch (e) {
        // Fail-open (article 9) but NOT silent: the price is that the next sync round decrypts this block again
        // once. Swallowed silently, the next time is slow and nobody knows why.
        console.error(
          `[sync] could not mark this machine's own block (${e instanceof Error ? e.message : String(e)}) - ` +
            `the next sync decrypts it once more. No data is lost.`,
        );
      } finally {
        rmSync(tmp2, { recursive: true, force: true });
      }
    }
    return {
      kind: compacting ? "compact" : segs.length === 0 ? "baseline" : "delta",
      file: basename(target),
      // Bytes APPENDED this round, NOT the size of the whole main store. This is the number the
      // user needs: it says what the last sync round cost. Reporting the whole file size would make every
      // sync round show ~336 MB and the "appending is cheap" feeling would vanish from the screen even though
      // only 100 KB was actually written.
      bytes: written,
      messages: r.rows.messages,
      removed,
    };
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }
}

/**
 * Write this machine's changes into the Drive folder.
 *
 * FULL depth → one whole-DB snapshot (`global_memory.<host>.zemory.enc`),
 * overwritten each sync; the delta series (if any) is cleared so the two schemes
 * never coexist for one host.
 *
 * LEAN depth → a delta series. Rules:
 *  • no series yet → write a BASELINE (all rows, since=0) as seq 0; drop any
 *    legacy single-file bundle it supersedes.
 *  • series exists, few files → write a DELTA (rows past the watermark). Empty
 *    delta (nothing new) → write nothing.
 *  • series exists, many files (≥ DRIVE_COMPACT_AT) → COMPACT: write a fresh
 *    baseline as the next seq, then delete all older files. The baseline is a
 *    superset of the deletes, so no receiver can lose data.
 *
 * The watermark (`sync_state` key `drive:<host>`) tracks the highest local
 * message id already shipped in the series.
 */
async function pushToDrive(o: {
  dir: string;
  host: string;
  level: SyncLevel;
  excludeLanes: ScopeLane[];
  keyFile?: string;
  dbPath?: string;
  onProgress?: (phase: string) => void;
  /** The channel being written — each channel has ONE delta mark of its own (`wmKeyFor`). */
  channel?: SyncChannel;
}): Promise<DriveSyncResult["push"]> {
  const { dir, host, level, excludeLanes, keyFile, dbPath } = o;

  if (level === "full") {
    // Disaster-restore snapshot: one self-contained file, overwritten each sync.
    o.onProgress?.("export");
    const name = legacyName(host);
    const r = await exportMemoryBundle({ outPath: join(dir, name), dbPath, keyFile, force: true, excludeLanes, payload: "full" });
    // A prior lean series is now redundant (the full snapshot carries everything).
    for (const s of listMySeries(dir, host)) rmSync(join(dir, s.file), { force: true });
    // "full" payload carries no rows stats (whole-file snapshot, not row-tracked),
    // so record the watermark separately — it's what the UI sync-progress donut
    // reads (drive:<host> in sync_state), and every message is in this snapshot.
    const wdb = openMemory(dbPath);
    try {
      const maxId = (wdb.prepare(Q.maxMessageId).get() as { m: number }).m;
      writeExportWatermark(wmKeyFor(o.channel ?? "drive", host), maxId, dbPath);
    } finally {
      wdb.close();
    }
    return { kind: "full", file: name, bytes: r.bundleBytes, messages: 0, removed: 0 };
  }

  const wmKey = wmKeyFor(o.channel ?? "drive", host);
  const series = listMySeries(dir, host);
  const nextSeq = series.length ? series[series.length - 1].seq + 1 : 0;

  // BASELINE — no series yet, or a scheduled compaction folds the deltas back in.
  const compacting = series.length >= DRIVE_COMPACT_AT;
  if (series.length === 0 || compacting) {
    const name = seriesName(host, nextSeq);
    const r = await exportMemoryBundle({ outPath: join(dir, name), dbPath, keyFile, force: true, excludeLanes });
    if (!r.rows || r.rows.messages === 0) {
      rmSync(join(dir, name), { force: true }); // empty memory → nothing to publish
      return { kind: "none", file: "", bytes: 0, messages: 0, removed: 0 };
    }
    writeExportWatermark(wmKey, r.rows.maxMessageId, dbPath);
    let removed = 0;
    if (compacting) {
      // The new baseline is a superset of every older file → deleting them cannot
      // lose data for any receiver (worst case they re-merge the baseline).
      for (const s of series) {
        rmSync(join(dir, s.file), { force: true });
        removed++;
      }
    } else {
      rmSync(join(dir, legacyName(host)), { force: true }); // supersede a legacy single file
    }
    return { kind: compacting ? "compact" : "baseline", file: name, bytes: r.bundleBytes, messages: r.rows.messages, removed };
  }

  // DELTA — only rows added since the last shipped watermark.
  const since = readExportWatermark(wmKey, dbPath);
  const name = seriesName(host, nextSeq);
  const r = await exportMemoryBundle({ outPath: join(dir, name), dbPath, keyFile, force: true, excludeLanes, sinceMessageId: since });
  if (!r.rows || r.rows.messages === 0) {
    rmSync(join(dir, name), { force: true }); // nothing new this sync
    return { kind: "none", file: "", bytes: 0, messages: 0, removed: 0 };
  }
  writeExportWatermark(wmKey, r.rows.maxMessageId, dbPath);
  return { kind: "delta", file: name, bytes: r.bundleBytes, messages: r.rows.messages, removed: 0 };
}

export function writeMemoryShareKey(path: string, opts: { force?: boolean } = {}): string {
  mkdirSync(dirname(resolve(path)), { recursive: true });
  const key = randomBytes(32).toString("base64");
  writeFileSync(path, key + "\n", { flag: opts.force ? "w" : "wx", mode: 0o600 });
  return path;
}

/** The CANONICAL path of the share key: next to the DB, NOT inside the repo.
 *
 *  Why this function is needed instead of letting the user guess: `currentMemoryDir()` is movable
 *  (`memory relocate` moves the DB off the system drive), so "the key is in data/" is a WRONG statement on a machine
 *  that has not relocated — there the DB lives in `~/.zemory/`. The second machine does NOT need to clone the zemory repo;
 *  `npm i -g zemory` is enough, and the key goes next to that machine's DB. */
export function shareKeyPath(dbDir = currentMemoryDir()): string {
  return join(dbDir, "share.key");
}

/** The fingerprint of a secret string — the first 8 hex of sha256.
 *
 *  This is the most valuable part of the whole carry-the-key-by-hand flow: the real error when retyping the key on
 *  another machine is a TYPO, and today a typo only shows up as "unable to authenticate data"
 *  after importing a 254 MB bundle. Comparing fingerprints is instant. NEVER print the key value
 *  anywhere: agent sessions are ingested into global_memory.db itself, so printing the key would stuff it
 *  into the very thing it protects, and then it rides the bundle up to Drive. */
export function shareKeyFingerprint(secret: string): string {
  return createHash("sha256").update(secret.trim(), "utf8").digest("hex").slice(0, 8);
}

export interface SetShareKeyResult {
  path: string;
  fingerprint: string;
  replaced: boolean;
}

/** Write an EXISTING key into the canonical path (the "add a second machine" flow).
 *
 *  Unlike `writeMemoryShareKey` (generates a NEW random key — used for the FIRST machine): this function takes
 *  the key the user brings. Before, there was no path doing this, so on the second machine
 *  the user had to know the path themselves and create the file with an editor — with no way to check
 *  whether they had typed it right. */
/** Errors of `setShareKey` with a CODE — the surface picks its sentence by code, not by matching Vietnamese wording. */
export type ShareKeyErrorCode = "empty" | "short" | "space" | "exists";
const keyError = (code: ShareKeyErrorCode, message: string): Error => Object.assign(new Error(message), { code });

export function setShareKey(secret: string, opts: { dbDir?: string; force?: boolean } = {}): SetShareKeyResult {
  const value = secret.trim();
  if (!value) throw keyError("empty", "The key is empty - nothing written.");
  // The key is an arbitrary passphrase (readShareSecret accepts any UTF-8 string), but if it is too short then
  // the bundle on the share channel is covered by only a few bits. Block it before it becomes a habit.
  if (value.length < 16) throw keyError("short", `The key is too short (${value.length} characters) - 16 or more are needed.`);
  if (/\s/.test(value)) throw keyError("space", "The key may not hold spaces (join words with '-').");
  const path = shareKeyPath(opts.dbDir);
  const replaced = existsSync(path);
  if (replaced && !opts.force) {
    throw keyError("exists", `There is a key at ${path} already - add --force to replace it (old bundles can then NOT be decrypted any more).`);
  }
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, `${value}\n`, { mode: 0o600 });
  return { path, fingerprint: shareKeyFingerprint(value), replaced };
}

/** The current key state — ONLY the fingerprint + path, never returns the value. */
export function shareKeyStatus(projectRoot: string, dbDir = currentMemoryDir()): {
  found: boolean;
  path?: string;
  fingerprint?: string;
  source: "file" | "env" | "none";
} {
  const file = resolveShareKey(projectRoot);
  if (file) {
    return { found: true, path: file, fingerprint: shareKeyFingerprint(readFileSync(file, "utf8")), source: "file" };
  }
  const env = process.env.ZEMORY_SHARE_KEY?.trim();
  if (env) return { found: true, fingerprint: shareKeyFingerprint(env), source: "env" };
  return { found: false, source: "none", path: shareKeyPath(dbDir) };
}

/** Vectors per catch-up block: ~3 KB each in fp32 768d, so ~150 MB a block - a Drive upload and a receiver read that fit. */
export const CATCHUP_MAX_VECTORS = 50_000;

/**
 * VECTOR CATCH-UP FOR THE SHARED STORE - appends blocks (at most CATCHUP_MAX_VECTORS vectors each) carrying exactly the
 * vectors the shared store lacks.
 *
 * 🔴 Why it exists: vectors embedded AFTER the message was sent are carried by no round coming back (the forward
 * direction was patched with `embedFrontierId`, but that patch cannot handle the BACKLOG). Measured 2026-08-25:
 * the shared store lacked **~22,000 vectors** ⇒ the receiving machine had to re-embed for ~12 hours, against constitution article 16.
 *
 * Why APPEND rather than merge: a merge would also cure it (it exports `since=0`) but must rewrite the whole
 * 1.6 GB container and OVERWRITE the shared store of every machine. The catch-up block is only ~3 KB/vector and **touches
 * not a single old byte** — exactly constitution article 16 (*"writing is APPENDING, not overwriting"*).
 *
 * How to know what the channel lacks (NO guessing): rebuild the shared store into a TEMP file exactly as a new machine would
 * receive it, then compare by the DURABLE key `(session_id, uuid)` — not `messages.id`, because the id is a local number
 * of each machine. Messages lacking a vector over there that this side has ⇒ go into the catch-up list.
 */
/** A disk-full error from writing a LOCAL file (node ENOSPC, or SQLite finding its disk full) - not a fault of what was read. */
export function isLocalDiskFull(e: unknown): boolean {
  const code = (e as { code?: unknown } | null)?.code;
  if (code === "ENOSPC" || code === "SQLITE_FULL") return true;
  return /ENOSPC|no space left on device|database or disk is full/i.test(e instanceof Error ? e.message : String(e));
}

/** Rebuilding a channel takes about this many times its size on the local disk. Measured on the PC 21/11: a 5.26 GB
 *  channel peaked at >= 17.5 GB of temp (3.33x, sampled every 30 s, so the true peak is a little higher) - 2.5x told
 *  the user 12.9 GB was enough when 15.4 GB free still failed. */
export const CATCHUP_TMP_FACTOR = 3.5;

function segmentBytes(segments: string[]): number {
  let size = 0;
  for (const p of segments) {
    try {
      size += statSync(p).size;
    } catch {
      /* a segment that cannot be measured adds nothing */
    }
  }
  return size;
}

/** Free bytes in the temp folder, or null when it cannot be measured. ZEMORY_CATCHUP_TMP_FREE overrides it for the gate. */
function tmpFreeBytes(tmpBase: string): number | null {
  const forced = process.env.ZEMORY_CATCHUP_TMP_FREE;
  if (forced !== undefined && forced !== "" && Number.isFinite(Number(forced))) return Number(forced);
  try {
    const f = statfsSync(tmpBase);
    return Number(f.bavail) * Number(f.bsize);
  } catch {
    return null;
  }
}

/** SQLite's generic "disk I/O error" (SQLITE_IOERR and its extended codes) - on its own it may be a bad disk, not a full one. */
export function isSqliteIoError(e: unknown): boolean {
  const code = (e as { code?: unknown } | null)?.code;
  if (typeof code === "string" && code.startsWith("SQLITE_IOERR")) return true;
  return /disk I\/O error/i.test(e instanceof Error ? e.message : String(e));
}

/**
 * An I/O error counts as a full disk only when the temp folder is measurably short of what the rebuild needs
 * (PC 21/11: a rebuild on a nearly full C: died with "disk I/O error", not SQLITE_FULL). Free space unknown or
 * ample ⇒ false: the error is reported as it came, because then it may be a real disk fault.
 */
export function ioErrorIsLowSpace(e: unknown, freeBytes: number | null, needBytes: number): boolean {
  return isSqliteIoError(e) && freeBytes !== null && freeBytes < needBytes;
}

function diskFullMessage(tmpBase: string, segments: string[]): string {
  const gb = (b: number) => (b / 1024 ** 3).toFixed(1);
  const size = segmentBytes(segments);
  const f = tmpFreeBytes(tmpBase);
  // measured AFTER the failed merge removed its own temp files - at the failure itself the disk was at 0 (PC 21/11:
  // the line said 9.9 GB free while C: read 0 GB); say so, or the number reads as "there was room"
  const free = f === null ? "" : `; ${gb(f)} GB free now that this run's temp files are removed`;
  return `not enough space in ${tmpBase}: rebuilding the channel needs about ${gb(size * CATCHUP_TMP_FACTOR)} GB there${free}. ` +
    `Give a folder on a roomier disk with --tmp <dir>. This is a LOCAL disk error - no channel segment was judged unreadable.`;
}

export async function vectorCatchUp(opts: {
  driveDir: string;
  keyFile?: string;
  dbPath?: string;
  /** Only MEASURE and report, without touching the shared store. */
  dryRun?: boolean;
  /** At most this many vectors per appended block (default CATCHUP_MAX_VECTORS). */
  maxVectors?: number;
  /** Called after each block lands (progress for the CLI). */
  onBlock?: (p: { block: number; blocks: number; vectors: number; bytes: number }) => void;
  /** Where the probe store is rebuilt (default the OS temp folder) - it needs room for the whole channel unpacked. */
  tmpDir?: string;
}): Promise<{
  container: string;
  /** How many blocks were appended (0 when nothing was pushed). */
  blocks?: number;
  missing: number;
  /** Messages the shared store lacks altogether (by the stable key), outside the scope's excluded sessions. */
  messagesMissing: number;
  shipped: number;
  messagesShipped: number;
  bytes: number;
  pushed: boolean;
  /** Sessions/messages COUNTED in the store rebuilt FROM THE CHANNEL — the "is the channel short" clause. */
  probeSessions: number;
  probeMessages: number;
  /** The same two numbers in this machine's REAL store, for comparison. */
  localSessions: number;
  localMessages: number;
  /** Channel segments that could NOT be decrypted (file name + reason). The HEAVIEST alarm tier — heavier than
   *  "messages missing", because a new machine rebuilding will die right there rather than just receive less. */
  unreadable: { file: string; error: string }[];
  /** Segments whose VECTOR layer did not go into the rebuilt store (reason given): every vector of such a segment would
   *  count as missing, so nothing is appended while one is listed. */
  vectorsSkipped: { file: string; reason: string }[];
}> {
  const dir = opts.driveDir.trim();
  if (!dir) throw new Error("No Drive folder linked.");
  // Segmented store (§8e): BUILD the probe from EVERY segment, but the catch-up block is APPENDED to the OPEN segment —
  // appending to a sealed segment 1 would make Drive re-upload the whole large segment, exactly the load that is killing it.
  const segsAll = listSegments(dir);
  if (segsAll.length === 0) throw new Error(`There is no shared store yet: ${join(dir, MAIN_BUNDLE)}`);
  let container = activeSegment(dir).path;
  const dbPath = opts.dbPath ?? currentMemoryDb();

  const tmpBase = opts.tmpDir?.trim() || tmpdir();
  // a run killed mid-way (timeout) leaves its probe and merge folders behind - 11 GB on the PC, 21/11. The daemon sweeps
  // the OS temp folder; a --tmp folder it never sees, so the catch-up sweeps its own base (only folders over 6 hours old).
  if (opts.tmpDir?.trim()) sweepStaleTemps({ base: tmpBase });
  const tmp = mkdtempSync(join(tmpBase, "zemory-catchup-"));
  const probe = join(tmp, "probe.db");
  try {
    // ① Rebuild the shared store exactly as a new machine would receive it — EVERY segment, not just the open one
    //    (a new machine merges the whole sequence; measuring gaps on one segment measures gaps wrongly).
    // 🔴 ONE BROKEN SEGMENT MUST NOT KILL THE WHOLE MEASUREMENT (fix of 2026-09-03, after running it for real on a
    // broken channel). The previous version called `mergeMemoryBundle` directly in the loop, so segment 1, left at 0 bytes
    // by a slipped merge round, made the command THROW right here — and die BEFORE even the "is the channel
    // short" count below. I.e. exactly when the channel is most broken, the diagnostic tool goes mute.
    // Now: a broken segment gets its NAME RECORDED and we move on; the readable part is still built and still counted.
    // This is NOT swallowing errors — `unreadable` is the heaviest alarm tier, which the caller must print.
    const unreadable: { file: string; error: string }[] = [];
    const vectorsSkipped: { file: string; reason: string }[] = [];
    const needBytes = segmentBytes(segsAll.map((x) => x.path)) * CATCHUP_TMP_FACTOR;
    // a full disk by its code, or an I/O error while the temp folder is measurably short of the rebuild's need
    const localFull = (e: unknown): boolean => isLocalDiskFull(e) || ioErrorIsLowSpace(e, tmpFreeBytes(tmpBase), needBytes);
    for (const s of segsAll) {
      // a read that fails once often passes the next time (29/10: ENOMEM on one 271 MB segment while a gate ran beside
      // it, clean on the retry) - three tries before a segment counts as unreadable
      let last: unknown = null;
      for (let attempt = 0; attempt < 3; attempt++) {
        try {
          if (process.env.ZEMORY_CATCHUP_FAULT === "enospc") throw Object.assign(new Error("ENOSPC: no space left on device, write (fault injected for the gate)"), { code: "ENOSPC" });
          if (process.env.ZEMORY_CATCHUP_FAULT === "ioerr") throw Object.assign(new Error("disk I/O error (fault injected for the gate)"), { code: "SQLITE_IOERR_WRITE" });
          const m = await mergeMemoryBundle({ bundlePath: s.path, dbPath: probe, keyFile: opts.keyFile, tmpDir: tmpBase });
          const fault = process.env.ZEMORY_CATCHUP_FAULT;
          const why = fault === "vec-full" ? "database or disk is full" : fault === "vec-ioerr" ? "disk I/O error" : fault === "vec-other" ? "embedding profile differs (fault injected for the gate)" : m.vectorsSkippedReason;
          if (why) {
            // the vector layer is fail-open in a merge; here a full disk must be named as one, not counted as missing
            // vectors - thrown with its code so the catch below reports the disk, never the segment
            if (localFull(new Error(why))) throw Object.assign(new Error(why), { code: "ENOSPC" });
            vectorsSkipped.push({ file: basename(s.path), reason: why });
          }
          last = null;
          break;
        } catch (e) {
          // the local disk filled while WRITING the probe: the segment was never judged, so naming it unreadable is a
          // false alarm (measured 20/11 on the PC: "UNREADABLE SEGMENT" + "CHANNEL SHORT by 884,432" on a sound channel)
          if (localFull(e)) throw new Error(diskFullMessage(tmpBase, segsAll.map((x) => x.path)), { cause: e });
          last = e;
        }
      }
      if (last) unreadable.push({ file: basename(s.path), error: last instanceof Error ? last.message : String(last) });
    }

    // ② Compare by the DURABLE key. `vec_chunks` is a vec0 virtual table, so read through the shadow table `..._rowids`
    //    (a normal table) — the same way `vectorCoverage` avoids scanning the virtual table for each row.
    // The vec0 shadow table MAY NOT EXIST: if the shared store has never carried any vector, the rebuilt store
    // has no table either — exactly the case to be cured. Ask first, do not let SQLITE_ERROR happen (my first version
    // forgot, and the test caught it at once).
    const hasVecTable = (d: Database.Database): boolean =>
      !!d.prepare(Q.hasVecRowidsTable).get();

    const missingKeys = new Set<string>();
    const probeKeys = new Set<string>();
    // 🔴 COUNT THE CHANNEL'S MESSAGES/SESSIONS — the "IS IT SHORT" clause, quite different from the "missing vectors" clause below.
    //
    // Why it must exist: `missing` below only examines *"among the messages CURRENTLY on the channel, which
    // lack vectors"*. So the more TRUNCATED the channel, the fewer messages in the temp store ⇒ the SMALLER that number. A real price paid
    // 2026-09-03: the channel lost segment 1 entirely (2.22 GB / 48 blocks) yet this command still reported *"6,551 missing"* —
    // sounding healthy, while a new machine receiving the channel would lack almost the whole store. A small number
    // here must NEVER be read as "the channel is complete".
    // This count is nearly free: the temp store was already built in step ①, it only adds two COUNT queries.
    let probeSessions = 0;
    let probeMessages = 0;
    // no segment rebuilt (a one-segment channel whose segment is unreadable) leaves no probe file: the channel then counts
    // 0, which is what it holds - opening it threw SQLITE_CANTOPEN and hid the UNREADABLE verdict (measured 20/11)
    const p = existsSync(probe) ? new Database(probe, { readonly: true }) : null;
    if (p) try {
      probeSessions = (p.prepare(Q.countSessions).get() as { c: number }).c;
      probeMessages = (p.prepare(Q.countMessages).get() as { c: number }).c;
      const none = !hasVecTable(p);
      // DURABLE key = `messageKey` (uuid, or timestamp+content when uuid is NULL) — the SAME key
      // `vector_ship` uses. The first version filtered `uuid IS NOT NULL` here ⇒ 10,271 vectors of
      // uuid-less messages (measured in the 2026-08-27 drill) were never caught up, even though `shipVectorsInto` could carry them.
      for (const r of p
        .prepare(
          `SELECT m.session_id s, m.uuid u, m.timestamp ts, m.content c FROM messages m
            WHERE 1=1` +
            (none ? "" : " AND NOT EXISTS (SELECT 1 FROM vec_chunks_rowids v WHERE v.rowid = m.id)"),
        )
        .iterate() as Iterable<{ s: string; u: string | null; ts: string | null; c: string | null }>) {
        missingKeys.add(`${r.s}|${messageKey(r.u, r.ts, r.c)}`);
      }
      // every message the shared store holds, by the stable key: what a local message must match to count as shipped
      for (const r of p.prepare(Q.catchUpProbeKeys).iterate() as Iterable<{ s: string; u: string | null; ts: string | null; c: string | null }>) {
        probeKeys.add(`${r.s}|${messageKey(r.u, r.ts, r.c)}`);
      }
    } finally {
      p.close();
    }

    const ids: number[] = [];
    // messages the shared store lacks altogether (not only their vector) - the scope's excluded sessions never travel
    const msgIds: number[] = [];
    const lanes = getScopeExclude();
    let localSessions = 0;
    let localMessages = 0;
    const src = new Database(dbPath, { readonly: true });
    try {
      // The comparison baseline for the "is it short" clause — read here because `src` is already open, costing no extra store open.
      localSessions = (src.prepare(Q.countSessions).get() as { c: number }).c;
      localMessages = (src.prepare(Q.countMessages).get() as { c: number }).c;
      // This machine has embedded nothing ⇒ nothing to catch up (fail-open, article 9).
      if (hasVecTable(src)) {
        for (const r of src
          .prepare(
            `SELECT m.id i, m.session_id s, m.uuid u, m.timestamp ts, m.content c FROM messages m
              WHERE EXISTS (SELECT 1 FROM vec_chunks_rowids v WHERE v.rowid = m.id)`,
          )
          .iterate() as Iterable<{ i: number; s: string; u: string | null; ts: string | null; c: string | null }>) {
          if (missingKeys.has(`${r.s}|${messageKey(r.u, r.ts, r.c)}`)) ids.push(r.i);
        }
      }
      // A segment that could not be read says nothing about what is missing: shipping "everything it lacks" then would
      // re-ship whole segments. Only a fully read store is compared.
      if (!unreadable.length) {
        for (const r of src.prepare(Q.catchUpLocalMessages).iterate() as Iterable<{
          i: number; s: string; u: string | null; ts: string | null; c: string | null;
          origin: string | null; host: string | null; source: string; account: string | null;
        }>) {
          if (probeKeys.has(`${r.s}|${messageKey(r.u, r.ts, r.c)}`)) continue;
          // origin NULL reads as 'local', as laneSqlClause has it (COALESCE(origin,'local'))
          if (isExcluded({ origin: r.origin ?? "local", host: r.host, source: r.source, account: r.account }, lanes)) continue;
          msgIds.push(r.i);
        }
      }
    } finally {
      src.close();
    }

    // A store rebuilt without one of its segments makes every vector of that segment look missing: 29/10 such a run
    // appended 71,617 vectors (320 MB) the channel already had. With an unreadable segment nothing is appended at all.
    if ((!ids.length && !msgIds.length) || opts.dryRun || unreadable.length || vectorsSkipped.length) {
      return { container, missing: ids.length, messagesMissing: msgIds.length, shipped: 0, messagesShipped: 0, bytes: 0, pushed: false, probeSessions, probeMessages, localSessions, localMessages, unreadable, vectorsSkipped };
    }

    // ③ A VECTOR-ONLY package: `sinceMessageId` set past the top of the store ⇒ 0 messages, but the catch-up list is still
    //    carried. The receiving machine looks up ITS OWN ids by (session_id, uuid) so attaching cannot go wrong.
    const top = (() => {
      const d = openMemory(dbPath);
      try {
        return (d.prepare(Q.maxMessageId).get() as { m: number }).m;
      } finally {
        d.close();
      }
    })();

    // Several blocks of at most `maxVectors`, never one block for everything (2026-11-18): the home PC's catch-up after
    // its Gemma 2 swap carried ~780k fp32 vectors (~3 KB each, ~2.3 GB) in ONE block - a single 2.3 GB Drive upload, and
    // more than the laptop's 2 GB WSL VM could read before vecship streamed. Each block is exported, appended under the
    // channel lock and recorded on its own, so a run cut short keeps every block it finished; the next run measures again
    // and ships only what is still missing. The messages the shared store lacks travel in the first block with their vectors.
    const maxVectors = Math.max(1, Math.floor(opts.maxVectors ?? CATCHUP_MAX_VECTORS));
    const slices: number[][] = [];
    for (let i = 0; i < ids.length; i += maxVectors) slices.push(ids.slice(i, i + maxVectors));
    if (!slices.length) slices.push([]); // only messages missing: one block carries them

    // LOCK THE CHANNEL like every other write round. My first version appended directly — two machines appending at once means a
    // torn container, exactly what `acquireDriveLock` was born to narrow.
    const host = hostname();
    let bytes = 0;
    let shipped = 0;
    let messagesShipped = 0;
    for (const [n, slice] of slices.entries()) {
      const first = n === 0;
      const part = join(tmp, "catchup.enc");
      const r = await exportMemoryBundle({
        outPath: part,
        dbPath,
        keyFile: opts.keyFile,
        force: true,
        sinceMessageId: top,
        // the caught-up messages carry their vectors too (the receiver keys them by its own ids, as for any catch-up)
        vectorCatchUpIds: first ? [...slice, ...msgIds] : slice,
        messageCatchUpIds: first ? msgIds : [],
      });
      const release = await acquireChannelWriteLock(dir, {
        host,
        onWait: (holder, waited) => {
          if (waited < 2_000 || Math.floor(waited / 30_000) !== Math.floor((waited - 1) / 30_000)) return;
          console.log(`  ⏳ waiting for the machine "${holder}" to finish writing the shared store (${Math.round(waited / 1000)}s)…`);
        },
      });
      try {
        // Re-read the open segment UNDER the lock: another writer may have filled it while we waited.
        container = activeSegment(dir).path;
        // The open segment may be a FRESH segment that does not exist yet (the previous one just filled up) — build the magic shell first.
        if (!existsSync(container)) writeFileSync(container, CHUNKS_MAGIC);
        bytes += appendChunk(container, part);
        markVectorsShipped(dbPath, r.vectorShippedIds ?? []); // v23 ledger — the catch-up command is also a carrying trip
        // MARK OUR OWN BLOCK AS MERGED (same reason as `pushAppend`): the content was taken from the
        // local store, merging it back into itself is 100% redundant — and without the mark the next sync round
        // would have to DECRYPT the whole 66 MB block again just to discover "0 new rows".
        const after = listChunks(container);
        const mine = after[after.length - 1];
        if (mine) {
          const copy = join(tmp, "mine.enc");
          await extractChunk(container, mine, copy);
          markBundleMerged(ledgerKey(container, mine), bundleSignature(copy), dbPath);
          rmSync(copy, { force: true });
        }
      } finally {
        release();
        rmSync(part, { force: true });
      }
      shipped += r.vectorsShipped ?? 0;
      messagesShipped += r.rows?.messages ?? 0;
      opts.onBlock?.({ block: n + 1, blocks: slices.length, vectors: r.vectorsShipped ?? 0, bytes });
    }
    return { container, missing: ids.length, messagesMissing: msgIds.length, shipped, messagesShipped, bytes, blocks: slices.length, pushed: true, probeSessions, probeMessages, localSessions, localMessages, unreadable, vectorsSkipped };
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }
}
