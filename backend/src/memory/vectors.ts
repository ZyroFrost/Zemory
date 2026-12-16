// Vector lane for hybrid recall (docs/plan/05_rag.md, Phase B). Stores
// embeddings in a sqlite-vec `vec0` table INSIDE global_memory.db — same file,
// derived index (rebuildable). FTS stays the baseline; this only adds a
// semantic stream that the RRF fuser in search.ts blends in.
//
// Notes from probing sqlite-vec 0.1.9: rowid MUST be bound as BigInt (a plain JS
// number binds as REAL and is rejected); embedding binds as a Float32 BLOB; KNN
// is `... WHERE embedding MATCH ? ORDER BY distance LIMIT ?`.
//
// Embedding is a SEPARATE incremental pass (`embedPending` / `zemory memory
// embed`), NOT part of the Stop-hook capture — capture stays fast and offline.
//
// LONG MESSAGES are split into overlapping windows so their tail is visible to
// semantic search (it always was to FTS). Chunk 0 keeps rowid = message id (all
// existing invariants and vectors stay valid); chunks 1+ get synthetic rowids
// (>= SYNTH_BASE, far above any message id) recorded in `vec_map` so KNN hits
// resolve back to their message.
//
// The index records the EMBED DTYPE it was built with too (vec_config.dtype): q8 and
// fp32 vectors of the same model are close but NOT identical, so an index built with
// one must keep being fed by that one. Pre-column indexes read as q8 (the old default).
//
// The index also records the EMBED PROFILE it was built with (vec_config.profile,
// see embed.ts): prefixed and bare vectors live in different spaces, so both the
// document and the query side always follow the STORED profile. Pre-profile
// indexes read as "raw" and keep working unchanged; switching profiles is
// `zemory memory embed --rebuild`.

import { createHash } from "node:crypto";
import { resolve as resolvePath } from "node:path";
import Database from "better-sqlite3";
import * as sqliteVec from "sqlite-vec";
import { currentMemoryDb } from "./db.js";
import { getEmbedPaused, getEmbedTools, getScopeExclude } from "../config/settings.js";
import { laneSqlClause } from "./scope.js";

/**
 * Message kinds of UNTICKED lanes are excluded from the embed queue — the same selector as scan (ingest) · recall · sync.
 * User settled 2026-08-29: *"whichever is checked means that source may go up to GM and be embedded"* — before,
 * unticking only prevented INGEST; messages already in the store for that lane were still vector-embedded (spending machine hours on what
 * the user had said not to take). Returns `""` when nothing is excluded. Used in BOTH pick-to-embed and count-remaining,
 * otherwise the "N left" counter never reaches 0 and the embed loop runs forever.
 */
function SCOPE_EXCLUDE_SQL(): { sql: string; params: unknown[] } {
  const lanes = getScopeExclude();
  if (!lanes.length) return { sql: "", params: [] };
  const c = laneSqlClause("s", lanes);
  if (!c.match) return { sql: "", params: [] };
  return { sql: ` AND NOT EXISTS (SELECT 1 FROM sessions s WHERE s.id = messages.session_id AND (${c.match}))`, params: c.params };
}
import {
  currentEmbedProfile,
  embedConfig,
  embedDocBatch,
  embedQuery,
  sliceNormalize,
  targetEmbedDims,
  useEmbedDtype,
  type EmbedProfile,
} from "./embed.js";
import { Q } from "./store/queries.js";
import { dropFound } from "./store/prune.js";
import { activePost, applyPost, POST_CANDIDATES, type VecPost } from "./vecpost.js";
type Conn = Database.Database;

const CHUNK_CHARS = 6000; // window size — same value as the old hard cap
const CHUNK_STEP = 5500; // 500-char overlap between consecutive windows
const MAX_CHUNKS = 8; // cap pathological mega-messages (~44.5k chars covered)
const SYNTH_BASE = 2 ** 40; // synthetic rowids for chunks 1+ (message ids never get near this)

/** A memory connection with the sqlite-vec extension loaded. Exported so callers
 *  elsewhere (e.g. VACUUM, which must resolve the vec0 module to recreate the
 *  virtual table's shadow tables in the rebuilt file) don't reimplement this. */
export function vecConnect(dbPath: string): Conn {
  const db = new Database(dbPath);
  db.pragma("busy_timeout = 5000");
  sqliteVec.load(db);
  return db;
}

function tableExists(db: Conn, name = "vec_chunks"): boolean {
  return !!db.prepare(Q.tableExists).get(name);
}

/**
 * "This message has no vector yet" — as a WHERE fragment that is CHEAP per row.
 *
 * Never ask the vec0 virtual table itself whether a rowid exists. vec0 answers a point lookup by
 * loading the whole vector chunk (~1,024 vectors × 768 × 4 B ≈ 3 MB) that holds the rowid, even
 * for `SELECT 1`. Measured 2026-09-07 on the live store (347k messages): the correlated
 * `NOT EXISTS (… FROM vec_chunks WHERE rowid = messages.id)` read **456 GB** and took **346 s**
 * for ONE pending-selection pass; the embed child had read 292 GB before loading the model, and
 * `embed --all` runs that query twice per pass. When the page cache holds the vectors this is the
 * "15.7 s vectorRemaining()" plan/14 §8 recorded; under memory pressure it became disk reads at
 * 420 MB/s — 18 minutes per pass. Same lesson as `coverage()` learned 2026-07-27 (23 s → 0.5 s),
 * applied to the two queries that had been left out.
 *
 * `vec_chunks_rowids` is vec0's shadow table (`rowid INTEGER PRIMARY KEY`): one indexed lookup
 * per row — same query, 13.3 s. Same set by construction (462 = 462 on the live store). The shadow
 * table can be absent on a store that never embedded (plan/08 §8b trap), so fall back to the
 * virtual table rather than throw (article 9).
 */
export function hasVectorSql(db: Conn, idExpr = "messages.id"): string {
  return tableExists(db, "vec_chunks_rowids")
    ? `EXISTS (SELECT 1 FROM vec_chunks_rowids r WHERE r.rowid = ${idExpr})`
    : `EXISTS (SELECT 1 FROM vec_chunks WHERE vec_chunks.rowid = ${idExpr})`;
}

/** Negation of `hasVectorSql`, as a joinable `WHERE` FRAGMENT (keeps the old signature — many callers). */
export function noVectorYetSql(db: Conn, idExpr = "messages.id"): string {
  return ` AND NOT ${hasVectorSql(db, idExpr)}`;
}

// Tool CALLS (tool_name set — a command + its args) carry almost no semantic
// value but are long and numerous (~1/3 of daily volume), so by default they are
// NOT embedded — FTS keyword search still covers them fully, and skipping them
// cuts the daily embed workload by a third. ZEMORY_EMBED_TOOLS=1 re-includes.
//
// 🔴 BUT "almost no semantic value" only holds for MOST of it, not all —
// composition of this layer measured 2026-08-09 (62,284 messages): `Read` 10,863 messages averaging **117
// characters** (a path — embedding it into 768 dimensions is meaningless, FTS word matches better) · `Bash`
// 17,162 + `PowerShell` 7,652 are shell commands (literal tokens) · **29% of the whole layer under 200 characters**.
// But `Edit` 16,215 (avg 1,233, carrying both `old_string`/`new_string`) and `Write` 3,350 (avg
// 3,201, carrying the WHOLE file content) are **real code** — semantic material in the true sense.
//
// An in-RAM test (dims-test mould, pool of 326 messages of which 218 are tool messages adding noise of the SAME
// RANK): embedding `Edit`+`Write` takes the `tool_use` layer from **an absolute 0%** to `@1` 57% · `@10`
// 100% (MRR 0 → 0.672), and the verbatim-typed query group to `@1` 50% (MRR 0.015 → 0.615).
// ⚠ The pool is small so the absolute numbers are inflated — read it only as an A/B comparison, not against the real store.
//
// So the flag now accepts a LIST of tool names, to embed exactly the 19,565 messages worth embedding (~9–16 hours,
// ~60 MB) instead of all 62,284 messages (~3 times the work for what is mostly paths and commands).
//   ZEMORY_EMBED_TOOLS=1            → every tool message (the old way, unchanged)
//   ZEMORY_EMBED_TOOLS=Edit,Write   → only the named tools
function embedToolNames(): string[] | "all" | null {
  // Order: env (the one-off path) → config (the MAIN path, durable across processes).
  // Before 2026-08-12 there was only env, so the scope died with the terminal window and new tool messages
  // silently went unembedded — see getEmbedTools() for the measured leak rate.
  const raw = process.env.ZEMORY_EMBED_TOOLS?.trim() || getEmbedTools().join(",");
  if (!raw) return null;
  if (raw === "1" || raw.toLowerCase() === "all") return "all";
  const names = raw.split(",").map((s) => s.trim()).filter(Boolean);
  return names.length ? names : null;
}

const EMBEDDABLE = (): string => {
  const want = embedToolNames();
  if (want === "all") return "";
  if (!want) return " AND tool_name IS NULL";
  // Tool names come from env so they are NOT interpolated directly into SQL: filter down to safe characters before joining
  // (the same "SQL one way" discipline of 02_RULES — do not scatter user strings into statements).
  const safe = want.filter((n) => /^[A-Za-z0-9_-]{1,40}$/.test(n)).map((n) => `'${n}'`);
  if (!safe.length) return " AND tool_name IS NULL";
  return ` AND (tool_name IS NULL OR tool_name IN (${safe.join(",")}))`;
};

// DEDUP at the DERIVED layer (~21% of daily messages are exact repeats — injected
// rules/recall cards, re-read files). Identical content ⇒ the model would produce
// the IDENTICAL vector, so instead of re-running the model we COPY the vector from
// the first occurrence. Zero quality change; source messages are never touched.
// `vec_hash` (content-sha1 → canonical rowid) is derived + rebuildable: it fills
// lazily from now on (no heavy backfill), converging within days.
function ensureHashTable(db: Conn): void {
  db.exec("CREATE TABLE IF NOT EXISTS vec_hash (hash TEXT PRIMARY KEY, rowid INTEGER NOT NULL)");
}

// Chunk map for long messages: vec_chunks rowid (synthetic) → owning message.
function ensureMapTable(db: Conn): void {
  db.exec("CREATE TABLE IF NOT EXISTS vec_map (rowid INTEGER PRIMARY KEY, message_id INTEGER NOT NULL, seq INTEGER NOT NULL)");
  db.exec("CREATE INDEX IF NOT EXISTS idx_vec_map_message ON vec_map(message_id)");
}

const contentKey = (text: string): string => createHash("sha1").update(text).digest("hex");

/** Overlapping windows over a long message; a short message is its own single chunk. */
function chunksOf(content: string): string[] {
  if (content.length <= CHUNK_CHARS) return [content];
  const out: string[] = [];
  for (let off = 0; off < content.length && out.length < MAX_CHUNKS; off += CHUNK_STEP) {
    out.push(content.slice(off, off + CHUNK_CHARS));
  }
  return out;
}

/** The stored vector at a rowid, or null (e.g. canonical row was forgotten). */
function vectorOf(db: Conn, id: number): Buffer | null {
  try {
    const row = db.prepare(Q.vecEmbedding).get(BigInt(id)) as
      | { embedding: Buffer }
      | undefined;
    return row?.embedding ?? null;
  } catch {
    return null;
  }
}

// Every profile the reader accepts. An unknown string reads as "raw" ON PURPOSE — that is what
// pre-profile indexes are — but a profile we DO ship must be listed here, or its index would
// read as raw and get mean-pooled by a model that needs CLS: right shape, wrong space, no error.
const KNOWN_PROFILES: readonly EmbedProfile[] = ["gemma-prompt-v1", "gemma2-prompt-v1", "bge-m3-v1"];

/** Profile the existing index was built with; pre-profile indexes are "raw". */
function storedProfile(db: Conn): EmbedProfile {
  try {
    const row = db.prepare(Q.vecConfig).get() as { profile?: unknown } | undefined;
    if (!row) return currentEmbedProfile();
    const found = KNOWN_PROFILES.find((p) => p === row.profile);
    return found ?? "raw";
  } catch {
    return currentEmbedProfile(); // no vec_config yet — a new index gets the current profile
  }
}

// Indexes built before vec_config had a `dtype` column were built under the OLD
// default, q8. Reading NULL as "whatever is configured today" would silently feed
// fp32 vectors into a q8-built index — the exact mixing this column exists to stop.
const LEGACY_DTYPE = "q8";

/** Dtype the existing index was built with; null when there is no index yet. */
function storedDtype(db: Conn): string | null {
  try {
    const row = db.prepare(Q.vecConfig).get() as { dtype?: unknown } | undefined;
    if (!row) return null;
    return typeof row.dtype === "string" && row.dtype ? row.dtype : LEGACY_DTYPE;
  } catch {
    return null; // no vec_config yet — a new index adopts the current config
  }
}

/** Dims the existing index was built with (Matryoshka-sliced); else the target for ITS profile. */
function storedDims(db: Conn): number {
  try {
    const row = db.prepare(Q.vecDims).get() as { dims: number } | undefined;
    // A brand-new index must be sized for the profile it is about to be built under (BGE 1024,
    // Gemma 768) — passing no profile here would size every new index the Gemma way.
    return row?.dims ?? targetEmbedDims(storedProfile(db));
  } catch {
    return targetEmbedDims(currentEmbedProfile()); // no vec_config yet
  }
}

/** The profile of the vector index at dbPath (observability + tests). */
export function vectorIndexProfile(dbPath: string = currentMemoryDb()): EmbedProfile {
  const db = vecConnect(dbPath);
  try {
    return storedProfile(db);
  } finally {
    db.close();
  }
}

/** Profile + dims of the vector index at dbPath (observability + tests). */
export function vectorIndexInfo(dbPath: string = currentMemoryDb()): { profile: EmbedProfile; dims: number; dtype: string } {
  const db = vecConnect(dbPath);
  try {
    return { profile: storedProfile(db), dims: storedDims(db), dtype: storedDtype(db) ?? embedConfig().dtype };
  } finally {
    db.close();
  }
}

/** Create the vec0 table sized to `dims` (once). Records dims + profile for mismatch checks. */
function ensureVecTable(db: Conn, dims: number, profile: EmbedProfile): void {
  db.exec(`CREATE VIRTUAL TABLE IF NOT EXISTS vec_chunks USING vec0(embedding float[${dims}])`);
  db.exec("CREATE TABLE IF NOT EXISTS vec_config (dims INTEGER NOT NULL)");
  for (const col of ["profile TEXT", "dtype TEXT"]) {
    try {
      db.exec(`ALTER TABLE vec_config ADD COLUMN ${col}`);
    } catch {
      /* column already there */
    }
  }
  if (!db.prepare(Q.vecDims).get()) {
    db.prepare("INSERT INTO vec_config(dims, profile, dtype) VALUES (?, ?, ?)").run(dims, profile, embedConfig().dtype);
  }
}

const toBlob = (v: number[]): Buffer => Buffer.from(new Float32Array(v).buffer);

/**
 * Second stage of a transformed search (vecpost.ts): the KNN ranked raw documents against the transformed query, which
 * gets the direction right but skips each document's own re-normalization. Re-score the candidates with the full
 * transform and return them nearest first, `distance` as the L2 distance between the two unit vectors (the same scale
 * the KNN reports, so the abstain gate keeps reading one kind of number).
 */
function rescoreWithPost(db: Conn, rows: { rowid: number; distance: number }[], qv: number[], post: VecPost): { rowid: number; distance: number }[] {
  const get = db.prepare(Q.vecEmbedding);
  const dims = post.dims;
  const out = rows.map((r) => {
    const row = get.get(BigInt(r.rowid)) as { embedding: Buffer } | undefined;
    if (!row?.embedding || row.embedding.byteLength < dims * 4) return { rowid: r.rowid, distance: 2 };
    const d = applyPost(new Float32Array(row.embedding.buffer, row.embedding.byteOffset, dims), post);
    let s = 0;
    for (let j = 0; j < dims; j++) s += d[j] * qv[j];
    return { rowid: r.rowid, distance: Math.sqrt(Math.max(0, 2 - 2 * s)) };
  });
  return out.sort((a, b) => a.distance - b.distance);
}

export function isVecPrimaryKeyConflict(error: unknown): boolean {
  return (
    error instanceof Error &&
    error.name === "SqliteError" &&
    error.message.includes("UNIQUE constraint failed on vec_chunks primary key")
  );
}

function writeVectorRaw(db: Conn, id: number, embedding: Buffer): void {
  const rowid = BigInt(id);
  try {
    db.prepare("INSERT INTO vec_chunks(rowid, embedding) VALUES (?, ?)").run(rowid, embedding);
  } catch (error) {
    if (!isVecPrimaryKeyConflict(error)) throw error;
    // vec0 does not support a conflict-aware REPLACE path here; repair by updating
    // the existing row so backfill can resume if another writer already filled it.
    db.prepare("UPDATE vec_chunks SET embedding = ? WHERE rowid = ?").run(embedding, rowid);
  }
}

export interface EmbedPendingResult {
  embedded: number; // vectors written this pass (a long message counts once per chunk)
  /** Of `embedded`, how many were COPIED from identical earlier content (no model call). */
  deduped: number;
  remaining: number; // messages still without a vector; -1 = not counted (`countRemaining: false`)
  dims: number | null;
  /** `deadline` passed before every selected message was embedded — the caller should come back for the rest. */
  stoppedEarly?: boolean;
  /** Embedding is paused on this machine (`memory embed --pause`): nothing was read or written. The reason given. */
  paused?: string;
}

export interface EmbedProgress {
  done: number;
  total: number;
  embedded: number;
  currentId: number;
}

/**
 * Which pending messages `embedPending` takes first: shortest-first for the backfill, id order from `fromId` on, newest
 * first for a whole-corpus run (`embed --all`: a rebuild that takes days gives back the recent weeks in its first hours).
 */
export function pendingOrderSql(fromId?: number, newestFirst = false): { where: string; orderBy: string } {
  const from = fromId !== undefined && Number.isFinite(fromId) ? Math.trunc(fromId) : null;
  if (from !== null) return { where: ` AND id >= ${from}`, orderBy: "id ASC" };
  return { where: "", orderBy: newestFirst ? "id DESC" : "length(content) ASC, id ASC" };
}

/**
 * Embed messages that have no vector yet (incremental backfill). Run repeatedly
 * to catch up the whole corpus; cheap once caught up (only new messages).
 * Fail-open: a message whose embedding fails is skipped, not fatal.
 */
export async function embedPending(
  opts: {
    dbPath?: string;
    limit?: number;
    batchSize?: number;
    onProgress?: (progress: EmbedProgress) => void;
    /**
     * Embed in ID order starting at this id, not shortest-first. The p2p fast lane (plan/24 §12) passes the export
     * frontier: the export stops at the first recent message without a vector, and shortest-first never reached a long
     * one there — measured 12/10: a 2,130-char tool result blocked 199 waiting messages while each round embedded 64
     * shorter ones elsewhere and sealed blocks with 0 messages.
     */
    fromId?: number;
    /** Newest messages first instead of shortest first (ignored with `fromId`): the order of an `embed --all` run. */
    newestFirst?: boolean;
    /**
     * Epoch ms. Checked before every model batch except the first (each pass still makes progress): past it ⇒ stop and
     * report `stoppedEarly`. The p2p fast lane holds the daemon's one job slot while it embeds, and on a slow machine
     * (measured 12/10 on HOST-B: 50 vectors in 411 s, ~8 s each) a whole pass kept received messages, deferred
     * capture and new blocks waiting for minutes. Stopping between batches is safe: chunk 0 is written last, so a
     * message cut mid-way stays pending and is redone whole next pass.
     */
    deadline?: number;
    /**
     * `false` ⇒ skip the store-wide "still waiting" count and report `remaining: -1`. That count scans every message
     * (~13 s on a large store, plan/14 §8) and the p2p vector round never reads it — it only needs `stoppedEarly`.
     */
    countRemaining?: boolean;
    /**
     * The store's write queue (plan/24 §12.7, `jobs/writeturn.ts`). Given ⇒ every WRITE of this pass happens inside a
     * turn, and the model runs OUTSIDE any turn — so an embedder that runs in parallel never holds up a merge or a send
     * for longer than one batch write (ms). Omitted ⇒ the caller already owns the store (the daemon's job slot).
     */
    writeTurn?: () => Promise<() => void>;
  } = {},
): Promise<EmbedPendingResult> {
  // The one gate every embedding path goes through (fast lane · maintain chain · `memory embed` · Drive sync): paused ⇒
  // no model load, no store read. The default store only - a named store (`--db`, a bench copy) is the caller's choice.
  // Callers often pass the default store's path explicitly (the fast lane does), so compare paths, not presence.
  const paused = !opts.dbPath || resolvePath(opts.dbPath) === resolvePath(currentMemoryDb()) ? getEmbedPaused() : null;
  if (paused) return { embedded: 0, deduped: 0, remaining: -1, dims: null, paused: paused.reason };
  const dbPath = opts.dbPath ?? currentMemoryDb();
  const limit = opts.limit ?? 500;
  const batchSize = Math.max(1, opts.batchSize ?? 16);
  const db = vecConnect(dbPath);
  let releaseTurn: (() => void) | null = null;
  const takeTurn = async (): Promise<void> => {
    if (opts.writeTurn && !releaseTurn) releaseTurn = await opts.writeTurn();
  };
  const giveTurn = (): void => {
    releaseTurn?.();
    releaseTurn = null;
  };
  try {
    const has = tableExists(db);
    // "Pending" is keyed on the chunk-0 row (rowid = message id) — the invariant
    // every count/query in this file shares.
    const ex = SCOPE_EXCLUDE_SQL();
    const order = pendingOrderSql(opts.fromId, opts.newestFirst);
    const rows = db
      .prepare(
        `SELECT id, content FROM messages
         WHERE content IS NOT NULL AND content != ''${EMBEDDABLE()}${ex.sql}
           ${has ? noVectorYetSql(db) : ""}${order.where}
         ORDER BY ${order.orderBy} LIMIT ?`,
      )
      .all(...ex.params, limit) as { id: number; content: string }[];

    // Documents are embedded under the profile AND dims the index was BUILT with — never mix
    // spaces. The contract lives in vec_config, so ASK vec_config: the three stored* readers
    // already fall back to the current config when there is no contract yet.
    //
    // These used to be gated on `has` (does the vec_chunks TABLE exist), which quietly ignored
    // a vec_config that was stamped BEFORE the first embed — exactly how a store is prepared
    // when switching models (plan 19 §3: drop index → stamp contract → embed). Measured
    // 2026-08-19 on the parallel BGE store: contract said {1024, bge-m3-v1, int8} while the
    // run reported dims 768 and used Gemma. A 20-message smoke test caught it; the same bug
    // in the 44-hour full run would have produced a completely wrong index, silently.
    const profile = storedProfile(db);
    const dimsTarget = storedDims(db);
    useEmbedDtype(storedDtype(db));

    let dims: number | null = null;
    let embedded = 0;
    let deduped = 0;

    // Turn ①: the table setup + the copy pass (dedup writes, no model call — fast).
    await takeTurn();
    ensureHashTable(db);
    ensureMapTable(db);
    const hashGet = db.prepare("SELECT rowid FROM vec_hash WHERE hash = ?");
    const hashPut = db.prepare("INSERT OR REPLACE INTO vec_hash(hash, rowid) VALUES (?, ?)");
    const mapPut = db.prepare(Q.putVecMap);
    let nextSynth = Math.max(
      SYNTH_BASE,
      (((db.prepare("SELECT max(rowid) m FROM vec_map").get() as { m: number | null }).m ?? 0) as number) + 1,
    );
    /** Rowid a chunk's vector is stored at; chunks 1+ claim a synthetic id + vec_map row. */
    const targetRowid = (messageId: number, seq: number): number => {
      if (seq === 0) return messageId;
      const rowid = nextSynth++;
      mapPut.run(rowid, messageId, seq);
      return rowid;
    };

    // ONE transaction for the whole trio `vec_map` → `vec_chunks` → `vec_hash`.
    //
    // Why: these three statements used to be three SEPARATE autocommits, and `vec_map` was written BEFORE the vector.
    // The gap between them (another process writing in between, or a kill) left a `vec_map` pointing at a vector
    // that did not exist yet. Wrapped together, either all three exist or none.
    //
    // ⚠ CORRECTION (2026-08-03e): I once wrote here that the DB breakage was EVIDENCE of this bug,
    // citing "vec_hash 119,784 vs vec_chunks 142,840". WRONG — `vec_hash` **fills in gradually**
    // by design (see `ensureHashTable`), that difference is normal. The evidence shows
    // **all the vector tables were still HEALTHY**; the breakage was in the FTS5 shadow tree. This fix is right in principle
    // (SQLite: several tables changed together must be one transaction) but it is NOT proven by that incident.
    // Do not use it as an argument.
    const insTx = db.transaction((messageId: number, seq: number, blob: Buffer, key: string | null): number => {
      const rowid = targetRowid(messageId, seq);
      writeVectorRaw(db, rowid, blob);
      if (key !== null) hashPut.run(key, rowid);
      return rowid;
    });

    /** The COPY path (dedup): no model call, but it still writes map + vector ⇒ it must still be wrapped. */
    const copyTx = db.transaction((messageId: number, seq: number, blob: Buffer): void => {
      writeVectorRaw(db, targetRowid(messageId, seq), blob);
    });

    const ins = (messageId: number, seq: number, vec: number[], key: string | null = null): number => {
      if (dims === null) {
        dims = vec.length;
        ensureVecTable(db, dims, profile); // DDL: must be OUTSIDE the write transaction
      }
      const rowid = insTx(messageId, seq, toBlob(vec), key);
      embedded++;
      return rowid;
    };
    let done = 0;
    const tick = (id: number): void => {
      done++;
      opts.onProgress?.({ done, total: rows.length, embedded, currentId: id });
    };

    // Split candidates: content already embedded before (or earlier in this run)
    // gets its vector COPIED (identical text ⇒ identical vector, no model call);
    // only genuinely novel content goes through the model. Dedup applies PER
    // CHUNK, so repeated long messages copy every window.
    const seenThisRun = new Map<string, number>(); // hash → canonical rowid written this run
    const queued = new Set<string>();
    const pending: { messageId: number; seq: number; text: string; key: string }[] = [];
    const dupsOfQueued: { messageId: number; seq: number; key: string }[] = [];
    const clearOldChunks = db.prepare("DELETE FROM vec_map WHERE message_id = ?");
    for (const r of rows) {
      const chunks = chunksOf(r.content);
      if (chunks.length > 1) {
        // A crashed earlier run may have left chunk rows without chunk 0; drop
        // their map entries so this pass re-allocates cleanly (old vec rows are
        // orphans — harmless, pruned by pruneOrphanVectors / --rebuild).
        clearOldChunks.run(r.id);
      }
      // Chunks 1+ FIRST, chunk 0 LAST: the chunk-0 row marks the message done,
      // so a crash mid-message never silently skips the tail.
      for (let seq = chunks.length - 1; seq >= 0; seq--) {
        const text = chunks[seq];
        const key = contentKey(text);
        const canonical = (hashGet.get(key) as { rowid: number } | undefined)?.rowid;
        const blob = canonical != null && tableExists(db) ? vectorOf(db, canonical) : null;
        if (blob) {
          copyTx(r.id, seq, blob); // the same transaction: map + vector go together
          embedded++;
          deduped++;
          if (seq === 0) tick(r.id);
        } else if (queued.has(key)) {
          dupsOfQueued.push({ messageId: r.id, seq, key }); // twin is in this run's model queue
        } else {
          queued.add(key);
          pending.push({ messageId: r.id, seq, text, key });
        }
      }
    }
    giveTurn();
    let stoppedEarly = false;
    // With a deadline the FIRST batch is one window: the deadline is only checked between batches (a model call cannot be
    // cut), so a whole first batch was the overshoot — measured 13/10 on the home machine: 4 windows in 383 s against a
    // 30 s budget. One window still guarantees progress; a message cut mid-way is not lost — its finished windows are in
    // `vec_hash`, so the next pass copies them instead of embedding them again.
    for (let i = 0, step = opts.deadline !== undefined ? 1 : batchSize; i < pending.length; i += step, step = batchSize) {
      if (opts.deadline !== undefined && i > 0 && Date.now() >= opts.deadline) {
        stoppedEarly = true;
        break;
      }
      const batch = pending.slice(i, i + step);
      // The model runs OUTSIDE the turn — this is the slow part, and it touches nothing shared.
      const vectors = await embedDocBatch(
        batch.map((r) => r.text),
        profile,
      );
      await takeTurn(); // …then one short turn for the batch's writes
      for (let j = 0; j < batch.length; j++) {
        const r = batch[j];
        const v = vectors[j] ? sliceNormalize(vectors[j] as number[], dimsTarget) : null;
        if (v) {
          // `key` goes in the SAME transaction — before, `hashPut` ran afterwards, separately, so a
          // kill exactly in that gap left a vector without a hash (or the reverse).
          seenThisRun.set(r.key, ins(r.messageId, r.seq, v, r.key));
        }
        if (r.seq === 0) tick(r.messageId);
      }
      giveTurn();
    }
    // In-run twins of the rows above: copy now that their canonical is embedded.
    if (dupsOfQueued.length) await takeTurn();
    for (const d of dupsOfQueued) {
      const cid = seenThisRun.get(d.key);
      const blob = cid != null ? vectorOf(db, cid) : null;
      if (blob) {
        copyTx(d.messageId, d.seq, blob);
        embedded++;
        deduped++;
      } // else: canonical failed (fail-open) — the twin stays pending for the next pass
      if (d.seq === 0) tick(d.messageId);
    }
    giveTurn();

    // SAME filter as the SELECT above (incl. the scope exclude): this count and `vectorRemaining()`
    // both answer "how many are still waiting", and until 2026-09-07 this one alone ignored
    // `ex.sql` — so with an excluded lane the CLI would print a remaining that the selection can
    // never drain (one truth, two numbers; caught by the audit's duplicate-source pass).
    let remaining = 0;
    if (opts.countRemaining === false) {
      remaining = -1;
    } else if (tableExists(db)) {
      remaining = (
        db
          .prepare(
            `SELECT count(*) c FROM messages WHERE content IS NOT NULL AND content!=''${EMBEDDABLE()}${ex.sql}${noVectorYetSql(db)}`,
          )
          .get(...ex.params) as { c: number }
      ).c;
    } else {
      remaining = (db.prepare(`SELECT count(*) c FROM messages WHERE content IS NOT NULL AND content!=''${EMBEDDABLE()}${ex.sql}`).get(...ex.params) as { c: number }).c;
    }
    return { embedded, deduped, remaining, dims, ...(stoppedEarly ? { stoppedEarly } : {}) };
  } finally {
    giveTurn();
    db.close();
  }
}

export interface VecRank {
  rowid: number;
  rank: number;
  /**
   * Cosine distance to the query (0 = exact match, larger = further). Only present when the vector
   * index can return it — needed for the "don't know" gate (plan 17 §1.3): rank says *which one is closest*,
   * while distance says *whether any is close enough at all*. Two different questions, and
   * only the second tells "the store has the answer" from "the store has nothing yet still ranks".
   */
  dist?: number;
}

/**
 * KNN over the vector index → message ids ranked by similarity, shaped for RRF
 * fusion (same {rowid, rank} contract as the FTS streams). Chunk hits resolve
 * to their owning message and duplicates collapse to the best rank. Returns []
 * when the query can't be embedded or no vectors exist (fail-open → FTS-only).
 */
export interface VectorProbe {
  ranks: VecRank[];
  /** The QUERY's vector, already cut to the index's dims — so the caller can re-score candidates
   *  WITHOUT embedding a second time (the cosine blending layer in `search.ts` uses it). */
  qv?: Float32Array;
}

/** Like `vectorRanks` but also returns the query vector (avoids embedding the same sentence twice). */
export async function vectorProbe(query: string, opts: { dbPath?: string; pool?: number } = {}): Promise<VectorProbe> {
  const ranks = await vectorRanks(query, opts, lastQueryVector);
  return { ranks, qv: lastQueryVector.v };
}

/** A single-slot cell so `vectorRanks` can hand the query vector out without changing its public signature. */
const lastQueryVector: { v?: Float32Array } = {};

export async function vectorRanks(
  query: string,
  opts: { dbPath?: string; pool?: number } = {},
  out?: { v?: Float32Array },
): Promise<VecRank[]> {
  // Fully fail-open: embed failure, missing sqlite-vec, or no table → [] (FTS-only).
  try {
    const dbPath = opts.dbPath ?? currentMemoryDb();
    let profile: EmbedProfile;
    let dims: number;
    let post: VecPost | null;
    {
      const probe = vecConnect(dbPath);
      try {
        if (!tableExists(probe)) return [];
        // The query MUST live in the index's space: same prompt profile, same dims, same post-transform.
        profile = storedProfile(probe);
        dims = storedDims(probe);
        useEmbedDtype(storedDtype(probe));
        post = activePost(probe);
      } finally {
        probe.close();
      }
    }
    const raw = await embedQuery(query, profile);
    if (!raw) return [];
    const sliced = sliceNormalize(raw, dims);
    // With a search-time transform (vecpost.ts) the query moves into the transformed space; the stored vectors stay raw.
    const qv = post ? applyPost(sliced, post) : sliced;
    if (out) out.v = Float32Array.from(qv);
    const db = vecConnect(dbPath);
    try {
      if (!tableExists(db)) return [];
      const pool = opts.pool ?? 60;
      // Over-fetch: several chunks of one long message can occupy KNN slots
      // before collapsing to a single message below.
      let rows = db
        .prepare("SELECT rowid, distance FROM vec_chunks WHERE embedding MATCH ? ORDER BY distance LIMIT ?")
        .all(toBlob(qv), post ? Math.max(pool * 2, POST_CANDIDATES) : pool * 2) as { rowid: number; distance: number }[];
      if (post) rows = rescoreWithPost(db, rows, qv, post);
      const hasMap = tableExists(db, "vec_map");
      const mapGet = hasMap ? db.prepare("SELECT message_id FROM vec_map WHERE rowid = ?") : null;
      const seen = new Set<number>();
      const out: VecRank[] = [];
      for (const r of rows) {
        let id = r.rowid;
        if (id >= SYNTH_BASE) {
          const m = mapGet?.get(id) as { message_id: number } | undefined;
          if (!m) continue; // orphan chunk (message forgotten) — skip
          id = m.message_id;
        }
        if (seen.has(id)) continue;
        seen.add(id);
        out.push({ rowid: id, rank: out.length, dist: r.distance });
        if (out.length >= pool) break;
      }
      return out;
    } finally {
      db.close();
    }
  } catch {
    return [];
  }
}

/**
 * Vectors of a group of messages, for message-to-message comparison (merging near-duplicates — plan 17 §1.2).
 *
 * Reads only the MAIN row of each message (`rowid = messages.id`), NOT through `vec_map`: the overlapping
 * windows of a long message are not "another message"; including them only adds noise to the comparison. A message
 * without a vector is NOT present in the Map — the caller must treat it as "standing alone"
 * (fail-open, article 9), and must never infer "they are the same".
 */
export function vectorsByRowid(ids: number[], dbPath: string = currentMemoryDb()): Map<number, Float32Array> {
  const out = new Map<number, Float32Array>();
  if (!ids.length) return out;
  try {
    const db = vecConnect(dbPath);
    try {
      if (!tableExists(db)) return out;
      const dims = storedDims(db);
      const get = db.prepare(Q.vecEmbedding);
      // Callers compare these with the query vector and with each other, so they come back in the space the search uses.
      const post = activePost(db);
      for (const id of ids) {
        const row = get.get(id) as { embedding: Buffer } | undefined;
        if (row?.embedding && row.embedding.byteLength >= dims * 4) {
          const v = new Float32Array(row.embedding.buffer, row.embedding.byteOffset, dims);
          out.set(id, post ? Float32Array.from(applyPost(v, post)) : v);
        }
      }
    } finally {
      db.close();
    }
  } catch {
    /* missing sqlite-vec / table not there yet ⇒ empty Map: every message stands alone, recall does not break */
  }
  return out;
}

/** How many vectors are stored (chunks count individually). */
export function vectorCount(dbPath: string = currentMemoryDb()): number {
  const db = vecConnect(dbPath);
  try {
    if (!tableExists(db)) return 0;
    return (db.prepare("SELECT count(*) c FROM vec_chunks").get() as { c: number }).c;
  } finally {
    db.close();
  }
}

/** How many non-empty EMBEDDABLE messages still need an embedding. */
/**
 * Coverage MEASURING THE RIGHT CONCEPT: how many embeddable MESSAGES actually have a vector.
 *
 * Why a separate function instead of dividing two existing numbers (article 12 — do not display absurd numbers):
 *  · `vectorCount()` counts ROWS in `vec_chunks`, and a long message is chunked into several
 *    vectors (synthetic rowid ≥ 2^40, mapped through `vec_map`) ⇒ using it as the numerator exceeds 100%
 *    (the UI once showed **114.6%**).
 *  · The denominator is not "every message" either: when `embedToolCalls()` is off, tool messages
 *    are NOT in embed scope; counting them in the denominator blackens coverage for nothing.
 * So: numerator = embeddable messages WITH a vector (directly or through `vec_map`); denominator = embeddable
 * messages. Never exceeds 100%, and 100% means "no work left", exactly as the UI label says.
 */
export function vectorCoverage(dbPath: string = currentMemoryDb()): { covered: number; embeddable: number } {
  const db = vecConnect(dbPath);
  try {
    const base = `FROM messages WHERE content IS NOT NULL AND content!=''${EMBEDDABLE()}`;
    const embeddable = (db.prepare(`SELECT count(*) c ${base}`).get() as { c: number }).c;
    if (!tableExists(db)) return { covered: 0, embeddable };
    // Uses `IN (…UNION…)` and NOT two correlated `EXISTS`. Two EXISTS make SQLite
    // probe `vec_chunks` (a vec0 virtual table — no rowid index like a normal table) ONCE FOR
    // EVERY messages ROW; measured on the real DB 2026-07-27: **23.0 s**. The IN form lets it build the id
    // set once and then look up: **0.5 s — 46× faster, THE SAME ANSWER** (80,936 = 80,936, cross-checked).
    // This is a hot path: the dashboard calls it on every `fresh=1` refresh, so 23 s turned into
    // ~69 s of waiting before the Drive/Sources numbers updated after a scan (user reported "stuck for a very long time").
    const covered = (
      db
        .prepare(
          `SELECT count(*) c ${base} AND messages.id IN (` +
            `SELECT rowid FROM vec_chunks WHERE rowid < ${SYNTH_BASE} UNION SELECT message_id FROM vec_map)`,
        )
        .get() as { c: number }
    ).c;
    return { covered, embeddable };
  } finally {
    db.close();
  }
}

/**
 * THE EMBEDDED BOUNDARY — the smallest id of a message WORTH EMBEDDING that has no vector yet, counted within the
 * RECENT window. `null` = nothing to wait for.
 *
 * 🔴 Why it is needed: the sync package carries vectors ALONG WITH the batch of new messages (`shipVectorsInto` filters by the same range
 * `messages.id > watermark`). But embedding runs ~30 minutes AFTER the message (scheduler), so when the package leaves
 * the message has no vector yet; once the vector exists the message id is already below the watermark and **no round
 * comes back to carry it**. Measured 2026-08-25 in a recovery drill: a store rebuilt from the shared channel lacked
 * **~22,000 vectors** versus the original store ⇒ the receiving machine had to re-embed 27,035 messages (~12 hours), against
 * constitution article 16 (*"a message going up to the shared store carries its own COMPLETE RAG set"*). This illness has
 * bitten for real: on 13/08 the other machine finished merging with **137,063 messages to embed**, saved only because someone
 * pushed a full package by hand.
 *
 * The block: the package export STOPS right before this message — the message and its vector go TOGETHER on the next trip.
 *
 * Two fail-open constraints (article 9), because this gate stands across the sync path:
 * · **A store with no vectors at all ⇒ `null`.** A machine that does not run embedding (missing model, deliberately off)
 *   gains nothing by waiting — blocking here would make it NEVER able to send anything.
 * · **Only messages within `recentWindowMs` may block.** An old message that cannot be embedded (broken
 *   content, a past model error) blocking forever would stall the whole sync path — exactly the "adding a layer
 *   adds a place to break" kind. Past the window ⇒ let it go; that gap is filled at the next container merge round.
 */
export function embedFrontierId(
  dbPath: string = currentMemoryDb(),
  recentWindowMs = 24 * 60 * 60 * 1000,
): number | null {
  const db = vecConnect(dbPath);
  try {
    if (!tableExists(db)) return null; // the store has never been embedded — nothing to wait for
    // Ask the SHADOW TABLE, not vec0 (see `hasVectorSql`): `count(*)` and `NOT IN (SELECT rowid FROM vec_chunks …)` on the
    // virtual table scan the whole vector store — measured 12/10: 1.1–2.2 s PER call, and the p2p fast path calls it twice per block.
    const any = tableExists(db, "vec_chunks_rowids") ? "SELECT 1 FROM vec_chunks_rowids LIMIT 1" : "SELECT 1 FROM vec_chunks LIMIT 1";
    if (!db.prepare(any).get()) return null;
    const cutoff = new Date(Date.now() - recentWindowMs).toISOString();
    // The id lower bound = the FIRST message in the window, taken through the covering index `(session_id, timestamp)` (`ORDER BY session_id`
    // makes the planner walk that index instead of reading row by row by rowid). It does not change the result — every message in the window has
    // id ≥ that bound — but the main scan avoids reading the content of the whole store: measured 12/10 for a 24 h window 505 ms → 52 ms.
    const row = db
      .prepare(
        `SELECT MIN(id) m FROM messages
          WHERE id >= coalesce((SELECT MIN(id) FROM (SELECT id FROM messages WHERE timestamp >= ? ORDER BY session_id)), 9e18)
            AND timestamp >= ? AND content IS NOT NULL AND content != ''${EMBEDDABLE()}${noVectorYetSql(db)}`,
      )
      .get(cutoff, cutoff) as { m: number | null };
    return row?.m ?? null;
  } catch {
    return null; // any hiccup ⇒ do NOT block the sync path
  } finally {
    db.close();
  }
}

export function vectorRemaining(dbPath: string = currentMemoryDb()): number {
  const db = vecConnect(dbPath);
  try {
    const ex = SCOPE_EXCLUDE_SQL();
    if (!tableExists(db)) {
      return (db.prepare(`SELECT count(*) c FROM messages WHERE content IS NOT NULL AND content!=''${EMBEDDABLE()}${ex.sql}`).get(...ex.params) as { c: number }).c;
    }
    return (
      db
        .prepare(`SELECT count(*) c FROM messages WHERE content IS NOT NULL AND content!=''${EMBEDDABLE()}${ex.sql} AND id NOT IN (SELECT rowid FROM vec_chunks)`)
        .get(...ex.params) as { c: number }
    ).c;
  } finally {
    db.close();
  }
}

/**
 * How many messages the current scope DELIBERATELY skips (no vector yet and never will have one,
 * as long as the scope does not change).
 *
 * 🔴 Why this function must exist: `vectorRemaining()` counts with **the very filter** used to pick messages,
 * so what lies outside the scope appears in no number at all — `/memory-status` reported
 * `remaining 0 · coverage 100%` while 19,620 messages had no vector and 146 messages had just drifted
 * out (measured 2026-08-12). The gauge measures exactly what it intends to do, and therefore it LIES about what it
 * does not intend to do. Two numbers side by side let "deliberately skipped" be told apart from "not done yet" —
 * exactly the boundary a single number erases.
 */
export function vectorOutOfScope(dbPath: string = currentMemoryDb()): number {
  const db = vecConnect(dbPath);
  try {
    const inScope = EMBEDDABLE();
    if (!inScope) return 0; // scope = everything ⇒ nothing is skipped
    const notInScope = `NOT (1=1${inScope})`;
    const base = `SELECT count(*) c FROM messages WHERE content IS NOT NULL AND content!='' AND ${notInScope}`;
    const sql = tableExists(db) ? `${base} AND id NOT IN (SELECT rowid FROM vec_chunks)` : base;
    return (db.prepare(sql).get() as { c: number }).c;
  } finally {
    db.close();
  }
}

/** The dashboard's five numbers, taken in ONE scan. See `memoryStats()`. */
export interface MemoryStats {
  /** `SUM(LENGTH(content))` over the whole table — the raw material for the Tokens cell (≈ chars/4). */
  chars: number;
  /** Messages worth embedding (the coverage denominator). */
  embeddable: number;
  /** Messages worth embedding that ALREADY have a vector (numerator) — including long messages that only have secondary windows. */
  covered: number;
  /** Messages worth embedding, lane not unticked, with NO vector yet. */
  remaining: number;
  /** Messages DELIBERATELY outside the embedding scope and without a vector. */
  outOfScope: number;
}

/**
 * FIVE NUMBERS, ONE SCAN — replacing four separate walks over the same table.
 *
 * 🔴 Why (measured 2026-09-10, store 3,092 MB · 355,462 vectors): `/memory-status` took **137.3 s**, and
 * the four operations below took **129 s (94%)** — `vectorCoverage` 48.7 · `vectorRemaining` 38.2 ·
 * `SUM(LENGTH(content))` 22.8 · `vectorOutOfScope` 18.8. All four scan the SAME `messages` table, each
 * opening its own connection and rebuilding the vector set from scratch. The user read that cost as
 * *"opening the app freezes for 2–3 minutes"*, and because the toggle flags used to ride along in this package, also as *"settings
 * don't save"*. REAL search was unaffected: measured the same day, hybrid recall **1.8–3.2 s**.
 *
 * **Semantics kept FULLY INTACT, not reshaped while merging.** Two places easy to reshape by mistake:
 * · `covered` counts messages that only have secondary windows (`vec_map`), `remaining`/`outOfScope` do NOT.
 *   The two definitions were measured to differ by **exactly 2 rows** over 6,740 chunked messages — small, but real, so
 *   this function keeps two separate expressions instead of merging them into one for tidiness.
 * · The unticked-lane filter applies only to `remaining` (exactly as the old version), not to the other three numbers.
 *
 * Cheaper thanks to two things, no other trick: one walk instead of four, and the question *"does this row
 * have a vector yet"* asks **the shadow table `vec_chunks_rowids`** (`rowid INTEGER PRIMARY KEY` — an index
 * lookup) instead of the vec0 virtual table, which answers a lookup by loading a whole ~3 MB block.
 * The same lesson `coverage()` learned on 27/07 and `embedPending` learned on 07/09.
 */
export function memoryStats(dbPath: string = currentMemoryDb()): MemoryStats {
  const db = vecConnect(dbPath);
  try {
    const inScope = EMBEDDABLE();
    const ex = SCOPE_EXCLUDE_SQL();
    const nonEmpty = "content IS NOT NULL AND content!=''";
    const scoped = `(1=1${inScope})`;
    const notExcluded = `(1=1${ex.sql})`;
    // A store never embedded ⇒ no table to ask. Falls back to EXACTLY the behaviour of the four original functions:
    // `covered` = 0, while `remaining`/`outOfScope` count without filtering by vector (article 9).
    const has = tableExists(db);
    const hasBase = has ? hasVectorSql(db) : "0";
    // `covered` also adds long messages present only through secondary windows. `vec_map(message_id)` is indexed.
    const hasAny = has ? `(${hasBase} OR EXISTS (SELECT 1 FROM vec_map m WHERE m.message_id = messages.id))` : "0";
    const sum = (cond: string) => `COALESCE(SUM(CASE WHEN ${cond} THEN 1 ELSE 0 END),0)`;
    const row = db
      .prepare(
        `SELECT COALESCE(SUM(LENGTH(content)),0) AS chars,
                ${sum(`${nonEmpty} AND ${scoped}`)} AS embeddable,
                ${sum(`${nonEmpty} AND ${scoped} AND ${hasAny}`)} AS covered,
                ${sum(`${nonEmpty} AND ${scoped} AND ${notExcluded} AND NOT (${hasBase})`)} AS remaining,
                ${sum(`${nonEmpty} AND NOT ${scoped} AND NOT (${hasBase})`)} AS outOfScope
         FROM messages`,
      )
      .get(...ex.params) as MemoryStats;
    // Scope = everything ⇒ nothing is left out (the old version returned 0 early; kept exactly).
    return { ...row, outOfScope: inScope ? row.outOfScope : 0 };
  } finally {
    db.close();
  }
}

/**
 * Drop the whole derived vector index (vectors, chunk map, dedup hashes, config)
 * so the next `embed --all` rebuilds it under the CURRENT embed profile. The
 * only way to switch profiles — mixed-space indexes are never allowed.
 */
export function dropVectorIndex(dbPath: string = currentMemoryDb()): void {
  const db = vecConnect(dbPath);
  try {
    db.exec("DROP TABLE IF EXISTS vec_chunks");
    db.exec("DROP TABLE IF EXISTS vec_map");
    db.exec("DROP TABLE IF EXISTS vec_hash");
    db.exec("DROP TABLE IF EXISTS vec_config");
  } finally {
    db.close();
  }
}

/**
 * Best-effort removal of vectors (incl. long-message chunk rows and dedup-hash
 * entries) for messages being forgotten. Runs on its OWN sqlite-vec-loaded
 * connection — the caller's plain connection cannot touch a vec0 table.
 * Fail-open: vectors are derived; leftovers are orphans, not data loss.
 */
export function forgetVectors(dbPath: string, messageIds: number[]): number {
  if (!messageIds.length) return 0;
  const db = vecConnect(dbPath);
  try {
    if (!tableExists(db)) return 0;
    ensureHashTable(db);
    ensureMapTable(db);
    let changes = 0;
    db.transaction(() => {
      db.exec("CREATE TEMP TABLE zemory_vec_forget(id INTEGER PRIMARY KEY)");
      const put = db.prepare("INSERT OR IGNORE INTO zemory_vec_forget(id) VALUES (?)");
      for (const id of messageIds) put.run(id);
      db.prepare(
        "DELETE FROM vec_hash WHERE rowid IN (SELECT id FROM zemory_vec_forget) OR rowid IN (SELECT rowid FROM vec_map WHERE message_id IN (SELECT id FROM zemory_vec_forget))",
      ).run();
      changes += db
        .prepare("DELETE FROM vec_chunks WHERE rowid IN (SELECT rowid FROM vec_map WHERE message_id IN (SELECT id FROM zemory_vec_forget))")
        .run().changes;
      db.prepare("DELETE FROM vec_map WHERE message_id IN (SELECT id FROM zemory_vec_forget)").run();
      changes += db.prepare("DELETE FROM vec_chunks WHERE rowid IN (SELECT id FROM zemory_vec_forget)").run().changes;
    })();
    return changes;
  } catch {
    return 0;
  } finally {
    db.close();
  }
}

/** How many vector rows `forgetVectors` would delete for these messages: the dry run of `memory forget` reports the same
 *  number the real run deletes (2026-10-26: the dry run said 0, the real run removed 6,351). */
export function countForgetVectors(dbPath: string, messageIds: number[]): number {
  if (!messageIds.length) return 0;
  const db = vecConnect(dbPath);
  try {
    if (!tableExists(db)) return 0;
    ensureMapTable(db);
    db.exec(Q.vecCountTemp);
    const put = db.prepare(Q.vecCountPut);
    db.transaction(() => {
      for (const id of messageIds) put.run(id);
    })();
    return (db.prepare(Q.vecCountForget).get() as { c: number }).c;
  } catch {
    return 0;
  } finally {
    db.close();
  }
}

/**
 * Drop vector rows whose message no longer exists (every scan, and snapshot filtering before an encrypted export): map rows
 * first, then their chunks, found by a read and deleted by id - no write lock while it looks (07/12, `dropFound`). Fail-open.
 */
export function pruneOrphanVectors(dbPath: string): void {
  const db = vecConnect(dbPath);
  try {
    if (!tableExists(db)) return;
    ensureHashTable(db);
    ensureMapTable(db);
    for (const [find, drop] of [[Q.vecMapOrphans, Q.vecMapDropOrphan], [Q.vecChunkOrphans, Q.vecChunkDropOrphan], [Q.vecHashOrphans, Q.vecHashDropOrphan]]) dropFound(db, find, drop);
  } catch {
    /* derived data — a failed prune only leaves harmless orphans */
  } finally {
    db.close();
  }
}

/**
 * MAIN vectors present in the store but NOT yet recorded in `vec_shipped`, limited to message id ≤ `upTo` (messages already on the
 * channel — newer messages travel with the delta as usual). Returns a list of ids for `exportMemoryBundle`
 * to carry via `vectorCatchUpIds`. CAPPED so a sync round does not grow without limit; the rest goes next round.
 * Fail-open: store not embedded / no register yet ⇒ [].
 */
export function unshippedVectorIds(dbPath: string = currentMemoryDb(), upTo?: number, cap = 20000): number[] {
  const db = vecConnect(dbPath);
  try {
    if (!tableExists(db)) return [];
    const hasLog = db.prepare(Q.vecShippedExists).get();
    if (!hasLog) return [];
    const rows = db
      .prepare(
        `SELECT v.rowid id FROM vec_chunks_rowids v
          WHERE v.rowid < ${SYNTH_BASE}${upTo ? " AND v.rowid <= " + Number(upTo) : ""}
            AND NOT EXISTS (SELECT 1 FROM vec_shipped s WHERE s.message_id = v.rowid)
          ORDER BY v.rowid LIMIT ${Math.max(1, cap)}`,
      )
      .all() as { id: number | bigint }[];
    return rows.map((r) => Number(r.id));
  } catch {
    return [];
  } finally {
    db.close();
  }
}

/** Record: these vectors HAVE reached the shared store (called AFTER the block is proven present). */
export function markVectorsShipped(dbPath: string = currentMemoryDb(), ids: number[]): number {
  if (!ids.length) return 0;
  const db = vecConnect(dbPath);
  try {
    db.exec("CREATE TABLE IF NOT EXISTS vec_shipped (message_id INTEGER PRIMARY KEY)");
    const ins = db.prepare("INSERT OR IGNORE INTO vec_shipped (message_id) VALUES (?)");
    const tx = db.transaction((xs: number[]) => {
      let n = 0;
      for (const x of xs) n += ins.run(x).changes;
      return n;
    });
    return tx(ids);
  } catch {
    return 0; // the register is an optimisation layer: if one write is lost the next round carries it again, the result is not wrong
  } finally {
    db.close();
  }
}

// ── the p2p channel's ledger, per receiving machine (plan/24 §13, HP 18) ──────────────────────────────────────────────
// Each machine keeps, in its own db, which of ITS vectors every peer has confirmed. Only a peer's `ack` writes it: a peer
// seen for the first time starts empty (the shared `vec_shipped` ledger of the older channels was once taken as proof, and
// the two machines measured vectors missing behind it, 2026-10-25).

/** Own vectors (`host` = this machine) of messages up to `upTo` the peer has not confirmed, oldest first. */
export function unsentVectorIdsFor(peer: string, host: string, upTo: number, dbPath: string = currentMemoryDb(), cap = 20000): number[] {
  const db = vecConnect(dbPath);
  try {
    if (!tableExists(db)) return [];
    db.exec(Q.peerVecSentDdl);
    return (db.prepare(Q.peerVecUnsent).all(upTo, host, peer, Math.max(1, cap)) as { id: number | bigint }[]).map((r) => Number(r.id));
  } catch {
    return [];
  } finally {
    db.close();
  }
}

/** Forget every vector `peer` confirmed (`channel resync`): the next rounds ship them again. */
export function forgetVectorsSentTo(peer: string, dbPath: string = currentMemoryDb()): number {
  const db = vecConnect(dbPath);
  try {
    db.exec(Q.peerVecSentDdl);
    return db.prepare(Q.peerVecSentClear).run(peer).changes;
  } catch {
    return 0;
  } finally {
    db.close();
  }
}

/** The peer confirmed these vectors (called on its `ack`, never before). */
export function markVectorsSentTo(peer: string, ids: number[], dbPath: string = currentMemoryDb()): number {
  if (!ids.length) return 0;
  const db = vecConnect(dbPath);
  try {
    db.exec(Q.peerVecSentDdl);
    const ins = db.prepare(Q.peerVecSentAdd);
    return db.transaction((xs: number[]) => xs.reduce((n, x) => n + ins.run(peer, x).changes, 0))(ids);
  } catch {
    return 0; // the ledger only saves work: a lost write ships the vectors again, merge dedups them
  } finally {
    db.close();
  }
}
