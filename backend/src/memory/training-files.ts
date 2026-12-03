// plan/38 §5 — the reviewed labels of a training corpus (`data/training/<corpus>/01_raw/`) live in the GM db too, so they
// reach every machine inside the encrypted bundle like every other layer of the RAG (constitution article 18). `data/`
// never leaves the machine: before 2026-12-03 losing the drive lost the labels, the work of a person or a paid grader.
//
// Grain of `training_file`: one version of one file of 01_raw (a file is read-only once written, so a new content is a new
// file - a second row of the same name is only kept, never applied over a file on disk). The pulls (`pull-*`) stay out:
// they are read again from the GM itself.
//
// Travel, the way vectors do (vec_shipped): a Drive delta carries the rows not yet proved on the shared store
// (`shipped_at` NULL), and once its block is proved present they are marked shipped; a baseline carries every row. A row
// received from another machine is stored as 'received': it never ships again from here (no echo between machines). Not tied to
// the message window: that window stops at the embed frontier, and labels have no vector to wait for (measured 2026-12-03: a
// mark in the window never shipped, 4,575 messages unembedded). The p2p fast lane carries none - Drive is the shared store.
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { hostname } from "node:os";
import { basename, dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { gunzipSync, gzipSync } from "node:zlib";
import type Database from "better-sqlite3";
import { Q } from "./store/queries.js";
import { trainingFileShipIdsSql, trainingFileShipSql } from "./store/training.js";

type Db = Database.Database;

/** `data/training/` of zemory's own clone (the container sees the clone at ZEMORY_SELF). */
export function trainingRoot(): string {
  const self = process.env.ZEMORY_SELF?.trim() || join(dirname(fileURLToPath(import.meta.url)), "..", "..");
  return join(self, "data", "training");
}

/** A file of 01_raw worth keeping: everything but a pull (the GM holds what a pull read). */
export function isKeptTrainingFile(name: string): boolean {
  return !name.startsWith("pull-") && !name.startsWith(".");
}

const sha = (b: Buffer): string => createHash("sha256").update(b).digest("hex");
const safe = (s: string): boolean => Boolean(s) && s === basename(s) && s !== "." && s !== "..";

/** Each corpus folder of `root` with its 01_raw files kept (corpus, name, absolute path). */
function rawFiles(root: string): { corpus: string; name: string; path: string }[] {
  const out: { corpus: string; name: string; path: string }[] = [];
  if (!existsSync(root)) return out;
  for (const corpus of readdirSync(root)) {
    const raw = join(root, corpus, "01_raw");
    if (!existsSync(raw) || !statSync(raw).isDirectory()) continue;
    for (const name of readdirSync(raw)) {
      const path = join(raw, name);
      if (isKeptTrainingFile(name) && statSync(path).isFile()) out.push({ corpus, name, path });
    }
  }
  return out;
}

/** Store every kept 01_raw file the db does not hold yet (by content); returns the names stored. */
export function storeTrainingFiles(db: Db, root = trainingRoot(), host = hostname() || "unknown"): string[] {
  const have = db.prepare(Q.trainingFileHas);
  const put = db.prepare(Q.trainingFilePut);
  const stored: string[] = [];
  for (const f of rawFiles(root)) {
    const body = readFileSync(f.path);
    const h = sha(body);
    if (have.get(h)) continue;
    put.run(f.corpus, f.name, h, body.length, gzipSync(body, { level: 9 }), host, new Date().toISOString());
    stored.push(`${f.corpus}/${f.name}`);
  }
  return stored;
}

/**
 * Export side, inside the rows snapshot (`src` = the live store, `main` = the bundle). A baseline carries every row; a delta
 * the rows of this machine (`own`, null = cannot tell) not yet shipped. Returns their local ids, for `markTrainingShipped`.
 */
export function shipTrainingFiles(db: Db, baseline: boolean, own: string | null): number[] {
  if (!db.prepare(Q.srcTableExists).get("training_file")) return [];
  db.exec(Q.trainingFileShipDdl);
  const withOwn = !baseline && own !== null;
  const args = withOwn ? [own] : [];
  const ids = (db.prepare(trainingFileShipIdsSql(baseline, withOwn)).all(...args) as { id: number }[]).map((r) => r.id);
  if (ids.length) db.prepare(trainingFileShipSql(baseline, withOwn)).run(...args);
  return ids;
}

/** The rows a block carried, once the block is proved present on the shared store. */
export function markTrainingShipped(db: Db, ids: number[], at = new Date().toISOString()): number {
  const mark = db.prepare(Q.trainingFileMarkShipped);
  let n = 0;
  for (const id of ids) n += mark.run(at, id).changes;
  return n;
}

/** Merge side (`src` = the bundle): its rows, by content, as received (never shipped on from here). */
export function mergeTrainingFiles(db: Db): number {
  if (!db.prepare(Q.srcTableExists).get("training_file_ship")) return 0;
  return db.prepare(Q.trainingFileMerge).run().changes;
}

export interface TrainingRestore {
  /** files written back into 01_raw (absent on disk, held by the db) */
  restored: string[];
  /** files on disk whose content differs from the newest row of the same name: left as they are */
  differs: string[];
}

/** Write back every file the db holds and 01_raw lacks (the newest row of each name); a file on disk is never overwritten. */
export function restoreTrainingFiles(db: Db, root = trainingRoot()): TrainingRestore {
  const out: TrainingRestore = { restored: [], differs: [] };
  const rows = db.prepare(Q.trainingFileNewest).all() as { corpus: string; name: string; sha256: string; gz: Buffer }[];
  for (const r of rows) {
    if (!safe(r.corpus) || !safe(r.name) || !isKeptTrainingFile(r.name)) continue;
    const path = join(root, r.corpus, "01_raw", r.name);
    if (existsSync(path)) {
      if (sha(readFileSync(path)) !== r.sha256) out.differs.push(`${r.corpus}/${r.name}`);
      continue;
    }
    const body = gunzipSync(r.gz);
    if (sha(body) !== r.sha256) continue; // a damaged row writes nothing
    mkdirSync(dirname(path), { recursive: true });
    writeFileSync(path, body, { flag: "wx" });
    out.restored.push(`${r.corpus}/${r.name}`);
  }
  return out;
}
