// CARRYING VECTORS IN THE BUNDLE — so the receiving machine can use hybrid AT ONCE, without re-embedding for tens of hours.
//
// Why vectors did not travel before: they are keyed by `messages.id`, and that id is a LOCAL
// AUTOINCREMENT — the same message is #2,955,631 on machine A and another number on machine B. Carrying the id across points at
// someone else's message. The solution already existed in the repo (the `attachment_ship` table for images): flatten,
// carry `session_id` + `msg_uuid`, and the receiver looks up ITS OWN id before linking.
//
// The price, per message: 768 dimensions × 4 bytes = **3 KB/message**. A sync round of ~100 new messages
// costs an extra ~300 KB — negligible. The ~700 MB figure only appears when pushing the entire
// history store (226k vectors), and that is a ONE-TIME job at machine handover, not a daily one.
//
// SCOPE: EVERYTHING — the main vector of each message, AND the secondary windows of long messages (`vec_map`).
//
// 🔄 The first version deliberately dropped the secondary windows ("only 2.6%, not worth the complexity"). The user rejected it, and the user's
// reasoning was better: once the whole package is already encrypted with the share key, holding any part back only impoverishes
// the receiving machine. Worse, that group does NOT show up in "still to embed", so it is lost without anyone knowing —
// the hardest kind of breakage to detect. Now everything is carried (constitution article 16).

import { createHash } from "node:crypto";
import Database from "better-sqlite3";
import * as sqliteVec from "sqlite-vec";
import { Q } from "./store/queries.js";
import { isVecPrimaryKeyConflict } from "./vectors.js";
import { currentEmbedProfile } from "./embed.js";

export interface ShipResult {
  /** Number of vectors put into the package. */
  shipped: number;
  /** Number of rows SQLite itself rejected. Returned OUTWARD, not swallowed: a counter nobody
   *  reads is the same as not counting — that is how a 75% leak once survived a whole session. */
  rejected: number;
  /** Message ids (SOURCE store) whose MAIN vector went into the package — so the caller can record `vec_shipped`. */
  shippedIds: number[];
}

export interface VecMeta {
  dims: number;
  profile: string;
  dtype: string;
}

const SHIP_DDL = `
CREATE TABLE IF NOT EXISTS vector_ship (
  session_id TEXT NOT NULL,
  mkey       TEXT NOT NULL,
  embedding  BLOB NOT NULL,
  PRIMARY KEY (session_id, mkey)
) WITHOUT ROWID;
CREATE TABLE IF NOT EXISTS vector_ship_meta (dims INTEGER, profile TEXT, dtype TEXT);
-- The EXTRA WINDOWS of a long message (over 6,000 characters it is cut into several overlapping windows).
-- They stand at a SYNTHETIC rowid (base 2^40), not at the id of the message, so seq travels with them and the receiver gives
-- them a rowid of ITS OWN: the original rowid would point into the number range of another machine.
-- This group (7,381 rows) was left out on purpose at first, as "only 2.6%, not worth the complexity"; but it does NOT show in
-- "still to embed", so the receiving machine lost the TAIL of long messages in silence, the hardest kind to notice. Settled by
-- the user: the bundle is encrypted, so it carries the whole RAG and leaves no part out.
CREATE TABLE IF NOT EXISTS vector_ship_chunk (
  session_id TEXT NOT NULL,
  mkey       TEXT NOT NULL,
  seq        INTEGER NOT NULL,
  embedding  BLOB NOT NULL,
  PRIMARY KEY (session_id, mkey, seq)
) WITHOUT ROWID;
`;

/**
 * The key identifying a message, THE SAME on every machine.
 *
 * Normally it is `uuid`. But 11,233/239,423 messages (4.7%) have `uuid = NULL` — a legacy of the
 * first-generation adapters — and ALL of them have vectors. The first version skipped this group with the reasoning "if it cannot
 * be identified, better not to attach than to attach at random". That reasoning is right about safety but **wrong about the
 * goal**: it pushes **~3.9 hours of re-embedding** onto every new machine, exactly what this whole vector-carrying layer
 * was born to eliminate.
 *
 * Solution: hash what TRAVELS WITH THE PACKAGE and does not change between machines — timestamp + content. The same
 * message on two machines gives the same key, so attaching vectors cannot land on the wrong row.
 */
export function messageKey(uuid: string | null, timestamp: string | null, content: string | null): string {
  if (uuid) return uuid;
  return "h:" + createHash("sha256").update(`${timestamp ?? ""}\n${content ?? ""}`, "utf8").digest("hex").slice(0, 32);
}

/** Rows per write transaction when a package lands: bounds both the JS heap and the WAL one commit grows. */
export const SHIP_APPLY_BATCH = 2000;

/** Feed a streamed row source to `apply` SHIP_APPLY_BATCH rows at a time - never the whole package in memory at once. */
export function applyInBatches<T>(rows: Iterable<T>, apply: (batch: T[]) => void, size = SHIP_APPLY_BATCH): void {
  let batch: T[] = [];
  for (const r of rows) {
    batch.push(r);
    if (batch.length >= size) {
      apply(batch);
      batch = [];
    }
  }
  if (batch.length) apply(batch);
}

function readVecMeta(db: Database.Database): VecMeta | null {
  try {
    const r = db.prepare("SELECT dims, profile, dtype FROM vec_config LIMIT 1").get() as VecMeta | undefined;
    return r && r.dims ? r : null;
  } catch {
    return null; // the store has never been embedded
  }
}

/**
 * Put the vectors of the messages that ARE IN the snapshot into that same snapshot.
 * Returns the number of vectors added. Absolutely fail-open: a source store never embedded, a missing extension, a broken
 * page… only lower the number carried, they must NOT break the bundle export round.
 */
export function shipVectorsInto(
  snapshotPath: string,
  sourcePath: string,
  sinceMessageId?: number,
  /**
   * VECTOR CATCH-UP PACKAGE (`memory vectors-catchup`): ids of OLD messages whose vectors must be carried, even though those messages are NOT
   * in the package. Valid because `vector_ship` is keyed by `(session_id, mkey)` and the receiving machine looks up ITS OWN
   * id — the message is already there from an earlier package. This lets the gap be filled by APPENDING
   * a ~66 MB block, not by overwriting the whole 1.6 GB shared store (constitution article 16: *writing is appending*).
   */
  catchUpIds?: number[],
  /** The block's upper id (the p2p channel cuts a delta into blocks): only messages up to it are looked up. */
  untilMessageId?: number,
): ShipResult {
  let src: Database.Database | null = null;
  let snap: Database.Database | null = null;
  try {
    src = new Database(sourcePath, { readonly: true });
    sqliteVec.load(src);
    const meta = readVecMeta(src);
    if (!meta) return { shipped: 0, rejected: 0, shippedIds: [] };

    snap = new Database(snapshotPath);
    snap.exec(SHIP_DDL);
    snap.prepare("DELETE FROM vector_ship_meta").run();
    snap.prepare("INSERT INTO vector_ship_meta (dims, profile, dtype) VALUES (?,?,?)").run(meta.dims, meta.profile, meta.dtype);

    // 🔴 THE SNAPSHOT'S IDS ARE FAKE IDS — NEVER USE THEM TO LOOK BACK INTO THE SOURCE STORE.
    // `buildRowsSnapshot` deliberately does NOT copy the `id` column (`INSERT INTO main.messages (session_id,
    // uuid, role, …)`) because the id is a local number and must not travel with the bundle. Consequence: messages in the package
    // are renumbered FROM 1. The first version of this function took the snapshot ids and looked them up in the source store's
    // `vec_chunks` ⇒ it only hit messages whose source id was smaller than the snapshot's row count. Measured damage on the real
    // store: carried **51,349/208,612 = 25%**, `rejected=0`, not a single log line — and my independent
    // test HID the bug because its hand-built fixture kept the ids.
    // ⇒ The message list comes from the SOURCE STORE (real ids), then is filtered by the set of (session_id, uuid) actually
    //   in the snapshot — the right ids to look up vectors, and no surplus carried for lanes the scope excluded.
    const inSnapshot = new Set<string>();
    for (const r of snap.prepare("SELECT session_id, uuid, timestamp, content FROM messages").iterate() as Iterable<{
      session_id: string;
      uuid: string | null;
      timestamp: string | null;
      content: string | null;
    }>) {
      inSnapshot.add(`${r.session_id}\u0000${messageKey(r.uuid, r.timestamp, r.content)}`);
    }
    const catchUp = new Set<number>(catchUpIds ?? []);
    if (!inSnapshot.size && !catchUp.size) return { shipped: 0, rejected: 0, shippedIds: [] };

    // Only the rows that can be shipped are read: the block's id range, plus each catch-up id. Reading every message above
    // `since` with its content, per block, took 72 s on an SSD and never finished on a spinning disk (2026-10-25).
    type Row = { id: number; session_id: string; uuid: string | null; timestamp: string | null; content: string | null };
    const rowsRead = src.prepare(Q.shipMessagesBetween).all(Number(sinceMessageId ?? 0), Number(untilMessageId ?? Number.MAX_SAFE_INTEGER)) as Row[];
    const inRange = new Set(rowsRead.map((r) => Number(r.id)));
    const byId = src.prepare(Q.shipMessageById);
    for (const id of catchUp) {
      if (inRange.has(id)) continue;
      const r = byId.get(id) as Row | undefined;
      if (r) rowsRead.push(r);
    }
    const targets = rowsRead
      .map((t) => ({ id: t.id, session_id: t.session_id, mkey: messageKey(t.uuid, t.timestamp, t.content) }))
      // A message IN the package ⇒ carried as usual. A message in the CATCH-UP list ⇒ carried even though it is NOT in the package
      // (the receiving machine already has that message from an earlier block, it only lacks the vector).
      .filter((t) => catchUp.has(t.id) || inSnapshot.has(`${t.session_id}\u0000${t.mkey}`));
    if (!targets.length) return { shipped: 0, rejected: 0, shippedIds: [] };
    const shippedIds: number[] = [];

    src.defaultSafeIntegers(true);
    const ins = snap.prepare("INSERT OR REPLACE INTO vector_ship (session_id, mkey, embedding) VALUES (?,?,?)");
    // ONE BROKEN ROW MUST NOT KILL THE WHOLE BATCH.
    // The first version wrapped a whole batch of 500 in one transaction and swallowed the error in the outer loop ⇒ exactly one bad message
    // lost 500 vectors, silently. Measured damage on the real store: carried 45,837/227,226 = **20%**,
    // and no log line said so. Now each row answers for itself; errors are COUNTED.
    let rejected = 0;
    const put = snap.transaction((rows: { session_id: string; mkey: string; embedding: unknown }[]) => {
      for (const r of rows) {
        try {
          ins.run(r.session_id, r.mkey, r.embedding);
        } catch {
          rejected++;
        }
      }
    });

    let shipped = 0;
    const BATCH = 500;
    for (let i = 0; i < targets.length; i += BATCH) {
      const slice = targets.slice(i, i + BATCH);
      const byId = new Map(slice.map((t) => [String(t.id), t]));
      try {
        // Read in batches with `IN (…)`: vec0 does NOT accept `WHERE rowid > ? ORDER BY rowid`
        // (a trap already paid for in `salvageVectors`; the same route is kept here).
        const rows = src
          .prepare(`SELECT rowid, embedding FROM vec_chunks WHERE rowid IN (${slice.map((t) => t.id).join(",")})`)
          .all() as { rowid: bigint; embedding: unknown }[];
        const out = rows
          .map((r) => {
            const t = byId.get(String(r.rowid));
            return t ? { session_id: t.session_id, mkey: t.mkey, embedding: r.embedding } : null;
          })
          .filter((x): x is { session_id: string; mkey: string; embedding: unknown } => x !== null);
        put(out);
        shipped += out.length;
        const got = new Set(rows.map((r) => String(r.rowid)));
        for (const t of slice) if (got.has(String(t.id))) shippedIds.push(t.id);
      } catch {
        // A batch on a broken page or messages without vectors ⇒ drop the batch, move on.
      }
    }
    // ── SECONDARY WINDOWS of long messages ────────────────────────────────────────────────
    // Runs after the main loop because it looks up `vec_map` rather than the message id directly.
    try {
      const keyById = new Map(targets.map((t) => [t.id, t]));
      const insC = snap.prepare("INSERT OR REPLACE INTO vector_ship_chunk (session_id, mkey, seq, embedding) VALUES (?,?,?,?)");
      const putC = snap.transaction((rows: { session_id: string; mkey: string; seq: number; embedding: unknown }[]) => {
        for (const r of rows) {
          try {
            insC.run(r.session_id, r.mkey, r.seq, r.embedding);
          } catch {
            rejected++;
          }
        }
      });
      const maps = src.prepare("SELECT rowid, message_id, seq FROM vec_map ORDER BY rowid").all() as {
        rowid: bigint;
        message_id: bigint;
        seq: bigint;
      }[];
      const wanted = maps.filter((m) => keyById.has(Number(m.message_id)));
      for (let i = 0; i < wanted.length; i += BATCH) {
        const slice = wanted.slice(i, i + BATCH);
        const byRow = new Map(slice.map((m) => [String(m.rowid), m]));
        try {
          const rows = src
            .prepare(`SELECT rowid, embedding FROM vec_chunks WHERE rowid IN (${slice.map((m) => m.rowid).join(",")})`)
            .all() as { rowid: bigint; embedding: unknown }[];
          const out = rows
            .map((r) => {
              const m = byRow.get(String(r.rowid));
              const t = m ? keyById.get(Number(m.message_id)) : undefined;
              return t && m ? { session_id: t.session_id, mkey: t.mkey, seq: Number(m.seq), embedding: r.embedding } : null;
            })
            .filter((x): x is { session_id: string; mkey: string; seq: number; embedding: unknown } => x !== null);
          putC(out);
          shipped += out.length;
        } catch {
          /* broken batch → drop it, the rest still goes */
        }
      }
    } catch {
      /* no vec_map (the store was never chunked) → skip, fail-open */
    }
    return { shipped, rejected, shippedIds };
  } catch {
    return { shipped: 0, rejected: 0, shippedIds: [] };
  } finally {
    src?.close();
    snap?.close();
  }
}

/**
 * Receive vectors from a decrypted bundle into the local store.
 *
 * REFUSES when the embedding configuration DIFFERS — q8 and fp32, or 256 and 768 dimensions, give vectors that are CLOSE
 * but NOT identical; mixing the two spaces breaks recall silently, the worst kind of breakage
 * because nobody sees it. Better to refuse and re-embed locally than to accept garbage.
 */
export function receiveVectorsFrom(
  incomingPath: string,
  targetPath: string,
): { applied: number; skipped: number; kept?: number; reason?: string } {
  let inc: Database.Database | null = null;
  let dst: Database.Database | null = null;
  try {
    inc = new Database(incomingPath, { readonly: true });
    const has = inc.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name='vector_ship'").get();
    if (!has) return { applied: 0, skipped: 0 }; // old-generation bundle / the sending machine has not embedded

    const meta = inc.prepare("SELECT dims, profile, dtype FROM vector_ship_meta LIMIT 1").get() as VecMeta | undefined;
    const total = (inc.prepare("SELECT COUNT(*) c FROM vector_ship").get() as { c: number }).c;
    if (!meta || !total) return { applied: 0, skipped: 0 };

    dst = new Database(targetPath);
    sqliteVec.load(dst);
    const mine = readVecMeta(dst);
    // A target with no index adopts the sender's config - but ONLY when it is the profile a new index here would get.
    // Measured 2026-11-17: the laptop dropped its Gemma 1 index to move to Gemma 2, then an auto-sync merged OLD Drive
    // blocks carrying `gemma-prompt-v1` vectors; the empty store adopted that profile and the fast lane went on embedding
    // with Gemma 1 - the very model the user had retired. An old block must not decide a new index's model.
    if (!mine && meta.profile !== currentEmbedProfile()) {
      return {
        applied: 0,
        skipped: total,
        reason: `no index here yet, and the package's profile ${meta.profile} is not the one a new index gets (${currentEmbedProfile()})`,
      };
    }
    if (!mine) {
      dst.exec(`CREATE VIRTUAL TABLE IF NOT EXISTS vec_chunks USING vec0(embedding float[${meta.dims}])`);
      dst.exec("CREATE TABLE IF NOT EXISTS vec_config (dims INTEGER, profile TEXT, dtype TEXT)");
      dst.prepare("INSERT INTO vec_config (dims, profile, dtype) VALUES (?,?,?)").run(meta.dims, meta.profile, meta.dtype);
    } else if (mine.dims !== meta.dims || mine.profile !== meta.profile || mine.dtype !== meta.dtype) {
      return {
        applied: 0,
        skipped: total,
        reason: `different embedding setup (sent ${meta.dims}d/${meta.profile}/${meta.dtype} · this machine ${mine.dims}d/${mine.profile}/${mine.dtype})`,
      };
    }

    dst.defaultSafeIntegers(true);
    const find = dst.prepare(Q.messageIdByUuid);
    // Look up by the DURABLE KEY: uuid if present, and for messages with uuid=NULL the hash (timestamp + content).
    // The lookup table is built only for the NULL group (measured: 11,233/239,423 = 4.7%), so it is cheap — the whole store is not hashed.
    // Built only for the sessions this bundle names, through the (session_id, uuid) index. Over the whole store it read every
    // uuid-less message's content - a full scan of the messages table per block: about an hour on a 5.5 GB store on a
    // spinning disk (2026-10-25: the second machine never finished merging one channel block).
    const byHash = new Map<string, bigint>();
    const nullRows = dst.prepare(Q.nullUuidMessagesOfSession);
    const hashedSessions = new Set<string>();
    const hashKey = (session: string, mkey: string): string => `${session}\u0000${mkey}`;
    const hashSession = (session: string): void => {
      if (hashedSessions.has(session)) return;
      hashedSessions.add(session);
      for (const m of nullRows.iterate(session) as Iterable<{ id: bigint; timestamp: string | null; content: string | null }>) {
        byHash.set(hashKey(session, messageKey(null, m.timestamp, m.content)), m.id);
      }
    };
    const byHashGet = (session: string, mkey: string): bigint | undefined => {
      hashSession(session);
      return byHash.get(hashKey(session, mkey));
    };
    const ins = dst.prepare(Q.putVecChunk);
    // Streamed, never `.all()`: a catch-up block from the other machine carried ~780k fp32 vectors (~3 KB each, ~2.4 GB),
    // and reading it whole in one array is more than the 2 GB WSL VM the laptop runs in (2026-11-18). Rows are read one by
    // one and written in transactions of SHIP_APPLY_BATCH; a run cut short is safe to repeat - what landed is `kept`.
    const rows = inc.prepare("SELECT session_id, mkey, embedding FROM vector_ship").iterate() as Iterable<{
      session_id: string;
      mkey: string;
      embedding: unknown;
    }>;

    let applied = 0;
    let kept = 0; // already had its vector here - see the insert below
    let skipped = 0;
    const apply = dst.transaction((batch: { session_id: string; mkey: string; embedding: unknown }[]) => {
      for (const r of batch) {
        const hit = (r.mkey.startsWith("h:")
          ? ((id) => (id === undefined ? undefined : { id }))(byHashGet(r.session_id, r.mkey))
          : (find.get(r.session_id, r.mkey) as { id: bigint } | undefined));
        if (!hit) {
          skipped++; // message filtered out by scope, or not merged yet — not an error
          continue;
        }
        // The message already has its vector here (this machine embedded it, or an earlier block brought it). vec0 refuses
        // INSERT OR REPLACE on an existing rowid, and one refusal rolled the WHOLE transaction back: the call returned
        // `applied 0` with a reason, so a bulk package overlapping a single locally embedded message lost every vector it
        // carried, silently (measured 2026-11-17 on sqlite-vec in the container). Same profile is checked above, so the
        // vector kept is equivalent; keeping it makes a re-run of the same package a no-op.
        try {
          ins.run(hit.id, r.embedding);
          applied++;
        } catch (e) {
          if (!isVecPrimaryKeyConflict(e)) throw e;
          kept++;
        }
      }
    });
    applyInBatches(rows, apply);

    // ── SECONDARY WINDOWS: allocate synthetic rowids OF THIS MACHINE ────────────────────────────
    // Base 2^40 so it never collides with the message id range; `vec_map` points back to the local message id.
    // Skip windows that already exist (same message_id + seq) so merging again many times stays idempotent.
    try {
      const hasChunkTable = inc.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name='vector_ship_chunk'").get();
      if (hasChunkTable) {
        dst.exec("CREATE TABLE IF NOT EXISTS vec_map (rowid INTEGER PRIMARY KEY, message_id INTEGER NOT NULL, seq INTEGER NOT NULL)");
        dst.exec("CREATE INDEX IF NOT EXISTS idx_vec_map_message ON vec_map(message_id)");
        const SYNTH_BASE = 1099511627776n; // 2^40
        let next =
          ((dst.prepare("SELECT COALESCE(MAX(rowid), 0) m FROM vec_map").get() as { m: bigint }).m || SYNTH_BASE - 1n) + 1n;
        if (next < SYNTH_BASE) next = SYNTH_BASE;
        const seen = dst.prepare("SELECT rowid FROM vec_map WHERE message_id = ? AND seq = ?");
        const mapPut = dst.prepare(Q.putVecMap);
        type ChunkRow = { session_id: string; mkey: string; seq: number; embedding: unknown };
        const chunkRows = inc.prepare("SELECT session_id, mkey, seq, embedding FROM vector_ship_chunk").iterate() as Iterable<ChunkRow>;
        const applyChunks = dst.transaction((batch: ChunkRow[]) => {
          for (const r of batch) {
            const hit = r.mkey.startsWith("h:")
              ? ((id) => (id === undefined ? undefined : { id }))(byHashGet(r.session_id, r.mkey))
              : (find.get(r.session_id, r.mkey) as { id: bigint } | undefined);
            if (!hit) {
              skipped++;
              continue;
            }
            if (seen.get(hit.id, BigInt(r.seq))) continue; // this window already exists
            const rid = next++;
            ins.run(rid, r.embedding);
            mapPut.run(rid, hit.id, BigInt(r.seq));
            applied++;
          }
        });
        applyInBatches(chunkRows, applyChunks);
      }
    } catch {
      /* fail-open: the tail of a long message is lost, the message and its main vector stay intact */
    }
    return { applied, skipped, kept };
  } catch (error) {
    return { applied: 0, skipped: 0, reason: error instanceof Error ? error.message : "receive failed" };
  } finally {
    inc?.close();
    dst?.close();
  }
}
