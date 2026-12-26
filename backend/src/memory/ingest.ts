// Scan engine: for every known agent adapter, discover its transcripts and
// ingest new messages into the global memory, returning a detailed report.
// Incremental + idempotent: append-mode files resume from a line offset;
// whole-mode files re-parse only when changed. Local-only: no network anywhere.

import { closeSync, fstatSync, openSync, readSync, statSync } from "node:fs";
import { dirname, join } from "node:path";
import { canonProjectRoot } from "../core/config.js";
import { homedir, hostname } from "node:os";
import { type MemoryDB, currentMemoryDb, currentMemoryDir, openMemory } from "./db.js";
import { type Adapter, allAdapters } from "./adapters/index.js";
import type { ParsedAttachment, TranscriptFile } from "./adapters/types.js";
import { type StoreRef, type UnknownStore, discover } from "./discovery.js";
import { buildDigest } from "./digest.js";
import { redact } from "./redact.js";
import { pruneOrphanVectors } from "./vectors.js";
import { pruneOrphanAttachments } from "./attachments.js";
import { isExcluded } from "./scope.js";
import { getScopeExclude, type ScopeLane } from "../config/settings.js";
import { Q } from "./store/queries.js";
import { recordReplace } from "./replace.js";
import { toHostPath, toLocalPath } from "../util/hostpath.js";

// v4 (2026-07-26): REMOVED the 4,000-character `clip()` from every adapter (the `messages` layer must be FULL per
// `plan/06 §6`; 16.8% of the volume was being lost) + loads `attachment.type="file"` (files the user
// drags into the chat). Bump ⇒ `needsRebuild` turns on ⇒ the next scan rereads from line 0 and
// whole-replaces, so OLD sessions fill up again too. The original transcript remains ⇒ rebuildable (constitution article 3).
// v5: the new `image` branch in adapters/claude.ts — 1,245 image blocks (93 MB) were
// silently dropped at load before. Bump so every transcript reloads and images go into the attachment table.
const PARSER_VERSION = 6;

// The machine doing the ingest. Transcript files are local to the machine that
// ran the agent, so the ingesting host IS the producing host. Stamped onto each
// session for per-PC provenance (PC → source → project rollups).
const HOST = hostname() || "unknown";
/** The host a session is stamped with. Web chat has no machine of origin - the web is the origin - so every machine stamps
 *  it "web" (owner 2026-10-26; before, the machine that read an export stamped its own name and two stores disagreed on 102
 *  chatgpt-web sessions). */
const hostFor = (origin: string | undefined | null): string => (origin === "web" ? "web" : HOST);

export interface SessionReport {
  id: string;
  source: string;
  project: string;
  from: string | null;
  to: string | null;
  messages: number; // total messages in DB for this session
  newMessages: number; // messages added in THIS scan
}

export interface AgentReport {
  source: string;
  sessions: number;
  messages: number;
  from: string | null;
  to: string | null;
}

export interface ScanReport {
  dbPath: string;
  deep: boolean;
  roots: string[];
  /** Agent transcript store folders enumerated in this scan. */
  stores: StoreRef[];
  scannedFiles: number;
  changedFiles: number;
  agents: AgentReport[];
  sessions: SessionReport[];
  /** Transcript-shaped stores found in a deep scan that no adapter can read. */
  unknown: UnknownStore[];
  /** Lanes excluded at load → number of files skipped. Shown so it is NOT cut silently. */
  skippedLanes: { lane: string; files: number }[];
  totals: {
    agents: number;
    sessions: number;
    messages: number;
    newMessages: number;
    from: string | null;
    to: string | null;
  };
}

export interface ScanOptions {
  dbPath?: string;
  home?: string;
  adapters?: Adapter[];
  /** Walk the machine to find agents anywhere (heavier; first run only). */
  deep?: boolean;
  /** Extra roots to walk in deep mode (e.g. other drives). */
  roots?: string[];
  /** Lanes excluded RIGHT AT LOAD. Left empty ⇒ takes the saved list (`getScopeExclude`). */
  excludeLanes?: ScopeLane[];
}

/**
 * Stamps the ACCOUNT SLOT on the sessions just loaded (v24).
 *
 * Why a SEPARATE step after `scan()` rather than threading it through the adapter: the web path writes conversations
 * to a file and only then calls `scan()`, so the account would have to pass through **file format + adapter + parser**
 * to reach `writeSession` — three layers changed for one column. Here `scanWeb` already knows BOTH
 * (which slot, and `ScanReport` returns exactly the ids of the sessions just loaded), so one `UPDATE` by id is the
 * shortest path that is still exact — no guessing, no adapter touched.
 *
 * Writes only when the cell is empty: a re-pull of an old session must not change its account stamp.
 */
export function stampAccount(dbPath: string, sessionIds: string[], account: string): number {
  if (!sessionIds.length) return 0;
  const db = openMemory(dbPath);
  try {
    const st = db.prepare("UPDATE sessions SET account=? WHERE id=? AND account IS NULL");
    let n = 0;
    db.transaction((ids: string[]) => {
      for (const id of ids) n += st.run(account, id).changes;
    })(sessionIds);
    return n;
  } catch {
    return 0; // fail-open (constitution article 9): a missing account stamp must not break the pull
  } finally {
    db.close();
  }
}

/** Run a full scan over every known agent and ingest into the memory. */
export function scan(opts: ScanOptions = {}): ScanReport {
  const dbPath = opts.dbPath ?? currentMemoryDb();
  const home = opts.home ?? homedir();
  const adapters = opts.adapters ?? allAdapters();
  const bySource = new Map(adapters.map((a) => [a.source, a]));
  const db = openMemory(dbPath);
  try {
    // Re-use store locations a previous deep scan discovered, so a normal scan
    // never has to walk the disk again.
    const knownStores = db
      .prepare(Q.knownStores)
      .all() as { root: string; source: string }[];

    // The imports folder is MACHINE data (`scanweb` writes it under the machine folder), never the GM folder (HP 18). A scan
    // of another db (a temporary one) reads the folder beside THAT db, so it never pulls the real imports in. Measured
    // 2026-10-23 in Docker: the two folders are apart there, and six web platforms sat in data/imports, never ingested.
    const importsRoot = dbPath === currentMemoryDb() ? join(currentMemoryDir(), "imports") : join(dirname(dbPath), "imports");
    const found = discover(adapters, { home, deep: opts.deep, roots: opts.roots, knownStores, importsRoot });

    // Remember every store root seen this run (deep scan discovers new ones).
    const saveStore = db.prepare(
      "INSERT OR IGNORE INTO known_stores (store_root, source, found_at) VALUES (?, ?, ?)",
    );
    const now = new Date().toISOString();
    for (const s of found.stores) saveStore.run(s.root, s.source, now);

    const touched = new Map<string, SessionReport>();
    let changedFiles = 0;
    // Scope applied RIGHT AT LOAD (plan 08 §4 — the third point, left open before). Until now
    // `scan` loaded EVERYTHING and only filtered at recall/sync, so "take the company machine out of private
    // memory" still left that data sitting in the store. Filtering here blocks it at the entrance.
    //
    // Skipped = does NOT write `ingest_state`, so dropping a lane and then taking it back makes the next scan load
    // in full from the start — true to the spirit "exclude is a FILTER, not a delete" (constitution article 11).
    const excludeLanes = opts.excludeLanes ?? getScopeExclude();
    const skippedLanes = new Map<string, number>();

    for (const file of found.files) {
      const adapter = bySource.get(file.source);
      if (!adapter) continue;
      const lane = { origin: adapter.origin ?? "local", host: HOST, source: file.source };
      if (excludeLanes.length && isExcluded(lane, excludeLanes)) {
        const key = `${lane.origin}/${lane.host}/${lane.source}`;
        skippedLanes.set(key, (skippedLanes.get(key) ?? 0) + 1);
        continue;
      }
      const r = ingestFile(db, adapter, file);
      if (r.changed) changedFiles++;
      for (const rs of r.sessions) {
        // Dedupe by session id (a resumed session can appear under two files).
        const ex = touched.get(rs.id);
        if (ex) {
          ex.newMessages += rs.newMessages;
          ex.messages = rs.messages;
          ex.from = minDate(ex.from, rs.from);
          ex.to = maxDate(ex.to, rs.to);
        } else {
          touched.set(rs.id, rs);
        }
      }
    }

    // Sweep any legacy zero-message sessions (e.g. ingested before this rule).
    db.prepare("DELETE FROM sessions WHERE message_count = 0").run();
    const live = [...touched.values()].filter((s) => s.messages > 0);

    // Refresh the per-session digest lens for every session that changed this
    // scan (hash-guarded inside buildDigest → unchanged sessions are a no-op).
    // Fail-open: a digest error must never break ingest.
    for (const s of live) {
      try {
        buildDigest(db, s.id);
      } catch {
        /* ignore — digest is a derived, rebuildable lens */
      }
    }

    // Cleans up ORPHAN vectors after scan. When a file is whole-replaced (PARSER_VERSION bump),
    // `writeSession` DELETEs and then re-INSERTs messages ⇒ NEW message.id, while the old vectors still
    // point at ids that are gone. Measured after the v4 re-ingest: **504 orphan vectors**. `pruneOrphanVectors` already
    // existed but was ONLY called in `share.ts` (at export) — so the junk stayed in the live
    // DB. Fail-open: if the vector module is broken/missing, scan must still succeed (constitution article 9).
    try {
      pruneOrphanVectors(dbPath);
    } catch {
      /* vectors are a derived layer — failing to clean up must not break ingest either */
    }
    // Same reason, for the attachment layer: whole-replace changes message ids so the old LINKS point at nothing.
    // ONLY cleans dead links, does NOT touch content (see the note at pruneOrphanAttachments —
    // the criterion "message_id points at a dead message" would wrongly delete images that are still alive).
    try {
      pruneOrphanAttachments(dbPath);
    } catch {
      /* fail-open: failing to clean up junk must not break ingest either (constitution article 9) */
    }

    const skipped = [...skippedLanes].map(([lane, files]) => ({ lane, files }));
    return buildReport(db, dbPath, found, changedFiles, live, skipped);
  } finally {
    db.close();
  }
}

export interface OneFileResult {
  /** false = no adapter owns this path, or the file is gone. */
  ingested: boolean;
  source?: string;
  sessionId?: string;
  newMessages: number;
  ms: number;
}

/**
 * Ingest exactly ONE transcript file — the realtime capture path (per-message).
 *
 * Why NOT use `scan()`: `scan()` must `discover()` the whole store of every adapter and then
 * touch the `ingest_state` of thousands of files — measured 2026-08-02 on the real store: **1.8s when idle,
 * 7.2s when there are new messages, ~125s while background embedding runs**. Running after EVERY reply turn, that is
 * an unacceptable cost. The host's hook already hands over `transcript_path`, so this path drops
 * the discover step entirely: open exactly that file, ingest the new tail (`ingest_state` is still the same
 * pointer ⇒ just as idempotent), then rebuild the digest of exactly that session.
 *
 * Three things DELIBERATELY not done here (they belong to the catch-up net, which runs on a beat):
 *   · embed  — each ONNX model load takes a few seconds, per-message would mean loading the model constantly;
 *   · pruning orphan vectors/attachments — only meaningful after whole-replace, not on every message;
 *   · scanning other sources — this is the path of ONE live session.
 */
export function scanOneFile(filePath: string, opts: ScanOptions = {}): OneFileResult {
  const t0 = Date.now();
  const dbPath = opts.dbPath ?? currentMemoryDb();
  const adapters = opts.adapters ?? allAdapters();
  let st: ReturnType<typeof statSync>;
  try {
    st = statSync(filePath);
  } catch {
    return { ingested: false, newMessages: 0, ms: Date.now() - t0 };
  }
  // Which adapter TAKES this file? Matched by `signature` — the very tail `discovery` uses to
  // recognize that agent's store (e.g. `.claude\projects`). No guessing by file extension: two agents
  // both write `.jsonl`, only the store location tells them apart. No match ⇒ returns "not taken",
  // does NOT fall back to scanning the whole store (silently doing heavy work is the worst way to fail on the per-message path).
  const norm = (p: string) => p.replace(/\//g, "\\").toLowerCase();
  const hay = norm(filePath);
  const adapter = adapters.find((a) => hay.includes(norm(a.signature) + "\\"));
  if (!adapter) return { ingested: false, newMessages: 0, ms: Date.now() - t0 };

  // Same scope filter as `scan()`. Drop this part and the entrance stays open right on the HOTTEST path:
  // the hook runs after EVERY reply turn, so an excluded lane would still flow into the store message by message
  // while the periodic `scan` blocks it — two load paths saying two different things.
  const lanes = opts.excludeLanes ?? getScopeExclude();
  if (lanes.length && isExcluded({ origin: adapter.origin ?? "local", host: HOST, source: adapter.source }, lanes)) {
    return { ingested: false, newMessages: 0, ms: Date.now() - t0 };
  }

  const file: TranscriptFile = { source: adapter.source, path: filePath, size: st.size, mtimeMs: st.mtimeMs };
  const db = openMemory(dbPath);
  try {
    const r = ingestFile(db, adapter, file);
    const live = r.sessions.filter((s) => s.messages > 0);
    for (const s of live) {
      try {
        buildDigest(db, s.id);
      } catch {
        /* the digest is a derived lens — its failure must not break ingest (constitution article 9) */
      }
    }
    return {
      ingested: true,
      source: adapter.source,
      sessionId: live[0]?.id,
      newMessages: live.reduce((n, s) => n + s.newMessages, 0),
      ms: Date.now() - t0,
    };
  } finally {
    db.close();
  }
}

/** Per-table snapshot of the memory DB — a terminal window into the store. */
/**
 * Refresh session TITLES from the tail of each transcript — cheap, metadata only.
 *
 * Renaming a session (Claude Code `/title`) APPENDS a `{"type":"custom-title"}` record at
 * the very end of the .jsonl. Full ingest does pick it up, but only on the next `scan`, so
 * the UI kept showing the old name until then (user reported twice, 2026-07-26). Measured:
 * `ingest_state.size` was exactly ~115 bytes behind the file — one un-ingested line, which
 * was the new title.
 *
 * Why not just run `scan`: a scan re-parses and writes messages (heavy, seconds). A rename
 * only changes one metadata field, so this reads just the LAST few KB of the files whose
 * size moved, and updates `sessions.title`. It deliberately does NOT touch `messages` or
 * `ingest_state` — `scan` still owns those, so nothing here can make ingest skip content.
 *
 * Only `custom-title` (user-set) is applied. An `ai-title` found in the tail is IGNORED on
 * purpose: proving "this file has no custom-title anywhere" would need the whole file, and
 * guessing would let an ai-title overwrite a name the user chose (the `titleLocked` rule).
 */
export function refreshSessionTitles(dbPath: string = currentMemoryDb(), limit = 150): {
  checked: number;
  updated: { sessionId: string; title: string }[];
} {
  // A 16 KB tail is more than enough: the rename record is always the LAST LINE of the file.
  const TAIL_BYTES = 16 * 1024;
  const db = openMemory(dbPath);
  try {
    // Only the N NEWEST sessions of this machine — matches exactly the sessions the UI lists, and caps
    // IO. DELIBERATELY does not filter "files that grew" (size > ingested): after one `scan` every
    // size already matches, so such a filter would make the function inspect none ⇒ a wrong name never heals by itself
    // (hit by this very bug in the first test).
    const rows = db
      .prepare(
        `SELECT i.file_path AS path, i.session_id AS sid, s.title AS title
           FROM ingest_state i JOIN sessions s ON s.id = i.session_id
          WHERE i.session_id IS NOT NULL AND i.session_id <> '' AND s.host = ?
          ORDER BY COALESCE(s.ended_at, s.started_at) DESC
          LIMIT ?`,
      )
      .all(HOST, Math.max(1, Math.min(400, limit))) as { path: string; sid: string; title: string | null }[];

    const updated: { sessionId: string; title: string }[] = [];
    let checked = 0;
    const set = db.prepare("UPDATE sessions SET title = ? WHERE id = ?");

    for (const r of rows) {
      // stored as the host path; opened where this process sees it (util/hostpath.ts)
      const local = toLocalPath(r.path);
      const st = safeStatFile(local);
      if (!st) continue; // file from another machine / already deleted → skip (fail-open)
      checked++;
      const tail = readTail(local, Math.min(TAIL_BYTES, st.size));
      if (!tail) continue;
      // Drop the first chunk (may be cut mid-line because reading starts mid-file), scan from the END upward.
      const lines = tail.split("\n").slice(1);
      let found: string | null = null;
      for (let i = lines.length - 1; i >= 0 && found === null; i--) {
        const ln = lines[i].trim();
        if (!ln || ln.indexOf('"custom-title"') < 0) continue;
        try {
          const o = JSON.parse(ln);
          if (o && o.type === "custom-title" && typeof o.customTitle === "string" && o.customTitle.trim()) {
            found = o.customTitle.trim();
          }
        } catch {
          /* broken/cut line → drop it, the next scan will handle it */
        }
      }
      if (found !== null && found !== r.title) {
        set.run(found, r.sid);
        updated.push({ sessionId: r.sid, title: found });
      }
    }
    return { checked, updated };
  } finally {
    db.close();
  }
}

function safeStatFile(p: string) {
  try {
    const s = statSync(p);
    return s.isFile() ? s : undefined;
  } catch {
    return undefined;
  }
}

/** Read the last `n` bytes of a file as UTF-8 (no whole-file load — these are MBs). */
function readTail(p: string, n: number): string | null {
  let fd: number | undefined;
  try {
    fd = openSync(p, "r");
    const size = fstatSync(fd).size;
    const len = Math.min(n, size);
    const buf = Buffer.allocUnsafe(len);
    readSync(fd, buf, 0, len, size - len);
    return buf.toString("utf8");
  } catch {
    return null;
  } finally {
    if (fd !== undefined) {
      try {
        closeSync(fd);
      } catch {
        /* ignore */
      }
    }
  }
}

export function memoryInfo(dbPath: string = currentMemoryDb()): {
  dbPath: string;
  sizeKB: number;
  tables: { name: string; rows: number; detail?: string }[];
} {
  const db = openMemory(dbPath);
  try {
    const count = (sql: string, ...p: unknown[]) => (db.prepare(sql).get(...p) as { c: number }).c;
    const docKinds = db
      .prepare("SELECT kind, COUNT(*) c FROM doc GROUP BY kind ORDER BY kind")
      .all() as { kind: string; c: number }[];
    const sources = db
      .prepare("SELECT source, COUNT(*) c FROM sessions GROUP BY source ORDER BY c DESC")
      .all() as { source: string; c: number }[];
    let sizeKB = 0;
    try {
      sizeKB = Math.round(statSync(dbPath).size / 1024);
    } catch {
      /* ignore */
    }
    return {
      dbPath,
      sizeKB,
      tables: [
        { name: "sessions", rows: count("SELECT COUNT(*) c FROM sessions"), detail: sources.map((s) => `${s.source}:${s.c}`).join(" ") },
        // The message total comes from SUM(message_count) over `sessions` (3k rows, ~1 ms) instead of COUNT(*) over
        // `messages` (427k rows ⇒ a b-tree/table scan of 3.5GB, MEASURED 2026-09-19: 68.6 s on HDD) — the EXACT same number
        // (this is also the canonical total `memorySummary` uses). That sync COUNT(*) blocked the daemon's event loop
        // ~68 s on every cold dashboard ⇒ /ping + app hang, empty cards. (Bug measured on a 3.5GB DB.)
        { name: "messages", rows: count("SELECT COALESCE(SUM(message_count),0) c FROM sessions") },
        { name: "doc", rows: count("SELECT COUNT(*) c FROM doc"), detail: docKinds.map((d) => `${d.kind}:${d.c}`).join(" ") },
        { name: "section", rows: count("SELECT COUNT(*) c FROM section") },
        { name: "session_digest", rows: count("SELECT COUNT(*) c FROM session_digest") },
        { name: "changelog", rows: count("SELECT COUNT(*) c FROM changelog") },
        { name: "known_stores", rows: count("SELECT COUNT(*) c FROM known_stores") },
      ],
    };
  } finally {
    db.close();
  }
}

/** One row per machine the memory has ingested sessions from. */
export interface HostReport {
  host: string;
  sessions: number;
  messages: number;
  from: string | null;
  to: string | null;
}

export interface MemorySummary {
  dbPath: string;
  agents: AgentReport[];
  hosts: HostReport[];
  totals: { agents: number; hosts: number; sessions: number; messages: number; from: string | null; to: string | null };
}

/** Read current memory state WITHOUT scanning (for the UI's idle view). */
export function memorySummary(dbPath: string = currentMemoryDb()): MemorySummary {
  const db = openMemory(dbPath);
  try {
    const agents = db
      .prepare(
        `SELECT source, COUNT(*) AS sessions, COALESCE(SUM(message_count),0) AS messages,
                MIN(started_at) AS "from", MAX(ended_at) AS "to"
         FROM sessions GROUP BY source ORDER BY sessions DESC`,
      )
      .all() as AgentReport[];
    const hosts = db
      .prepare(
        `SELECT COALESCE(host,'unknown') AS host, COUNT(*) AS sessions,
                COALESCE(SUM(message_count),0) AS messages,
                MIN(started_at) AS "from", MAX(ended_at) AS "to"
         FROM sessions GROUP BY COALESCE(host,'unknown') ORDER BY sessions DESC`,
      )
      .all() as HostReport[];
    const t = db
      .prepare(
        `SELECT COUNT(*) AS sessions, COALESCE(SUM(message_count),0) AS messages,
                COUNT(DISTINCT source) AS agents,
                COUNT(DISTINCT COALESCE(host,'unknown')) AS hosts,
                MIN(started_at) AS "from", MAX(ended_at) AS "to"
         FROM sessions`,
      )
      .get() as MemorySummary["totals"];
    return { dbPath, agents, hosts, totals: t };
  } finally {
    db.close();
  }
}

/** Tree rollup: PC → source(tool) → project, with session/message counts at
 *  each level. Drives the "Sessions by host" dashboard. */
export interface HostTreeNode {
  host: string;
  sessions: number;
  messages: number;
  sources: {
    source: string;
    sessions: number;
    messages: number;
    projects: { project: string; sessions: number; messages: number }[];
  }[];
}

export function memoryHostTree(dbPath: string = currentMemoryDb()): HostTreeNode[] {
  const db = openMemory(dbPath);
  try {
    const rows = db
      .prepare(
        `SELECT COALESCE(host,'unknown')         AS host,
                source,
                COALESCE(project_root,'(unknown)') AS project,
                COUNT(*)                          AS sessions,
                COALESCE(SUM(message_count),0)    AS messages
         FROM sessions
         GROUP BY COALESCE(host,'unknown'), source, COALESCE(project_root,'(unknown)')
         ORDER BY host, sessions DESC, source`,
      )
      .all() as { host: string; source: string; project: string; sessions: number; messages: number }[];

    const tree: HostTreeNode[] = [];
    const hostMap = new Map<string, HostTreeNode>();
    const sourceMap = new Map<string, HostTreeNode["sources"][number]>();
    for (const r of rows) {
      let h = hostMap.get(r.host);
      if (!h) {
        h = { host: r.host, sessions: 0, messages: 0, sources: [] };
        hostMap.set(r.host, h);
        tree.push(h);
      }
      h.sessions += r.sessions;
      h.messages += r.messages;

      const sKey = `${r.host}\u0000${r.source}`;
      let s = sourceMap.get(sKey);
      if (!s) {
        s = { source: r.source, sessions: 0, messages: 0, projects: [] };
        sourceMap.set(sKey, s);
        h.sources.push(s);
      }
      s.sessions += r.sessions;
      s.messages += r.messages;
      s.projects.push({ project: r.project, sessions: r.sessions, messages: r.messages });
    }
    // Largest hosts/sources first for a stable, useful display order.
    tree.sort((a, b) => b.sessions - a.sessions || a.host.localeCompare(b.host));
    for (const h of tree) h.sources.sort((a, b) => b.sessions - a.sessions || a.source.localeCompare(b.source));
    return tree;
  } finally {
    db.close();
  }
}

interface FileResult {
  changed: boolean;
  sessions: SessionReport[];
}

/**
 * Writes a message's attachments + links. Dedup by sha256: an image repeated 20 times = 1
 * content row + 20 links.
 *
 * There are TWO message write paths (whole-replace and append-mode jsonl) — this function is for both
 * to call. My first version patched only one path and attachments silently did not go in: the
 * `[image:…]` label showed in content while the table stayed empty.
 */
function writeAttachments(
  db: MemoryDB,
  sessionId: string,
  msgs: PendingMsg[],
): void {
  if (!msgs.some((m) => m.atts?.length)) return;
  const insAtt = db.prepare(
    "INSERT OR IGNORE INTO attachment (message_id, session_id, name, mime, bytes, sha256, kind, content, blob, src_path, created_at)" +
      " VALUES (?,?,?,?,?,?,?,?,?,?,?)",
  );
  const findAtt = db.prepare(Q.attachmentIdBySha);
  const linkAtt = db.prepare("INSERT OR IGNORE INTO attachment_link (message_id, attachment_id, name) VALUES (?,?,?)");
  const findMsg = db.prepare("SELECT id FROM messages WHERE session_id = ? AND uuid IS ? ORDER BY id DESC LIMIT 1");
  const now = new Date().toISOString();
  for (const m of msgs) {
    if (!m.atts?.length) continue;
    const row = findMsg.get(sessionId, m.uuid) as { id: number } | undefined;
    if (!row) continue; // cannot locate the message ⇒ drop, do NOT build an orphan link
    for (const at of m.atts) {
      insAtt.run(row.id, sessionId, at.name ?? null, at.mime ?? null, at.bytes, at.sha256, at.kind,
        at.content ?? null, at.blob ?? null, at.srcPath ?? null, now);
      const found = findAtt.get(at.sha256) as { id: number } | undefined;
      if (found) linkAtt.run(row.id, found.id, at.name ?? null);
    }
  }
}

export interface PendingMsg {
  uuid: string | null;
  role: string;
  content: string;
  tool: string | null;
  ts: string | null;
  atts?: ParsedAttachment[];
}

export interface WriteSessionArgs {
  sessionId: string;
  source: string;
  origin: string;
  cwd?: string;
  /** Grouping folder → project_root (falls back to cwd when absent). */
  project?: string;
  title?: string;
  /** v24 — the ACCOUNT SLOT of a web source ('main','2',…). Left empty ⇒ keeps the existing stamp,
   *  NO guessing: a load that does not know the account must not erase the stamp of a load that did. */
  account?: string;
  msgs: PendingMsg[];
  wholeReplace: boolean;
}

/**
 * Upsert one session, (re)insert its messages, refresh counts, drop-if-empty.
 * Returns net new messages. Shared by the single- and multi-session ingest
 * paths. Content is redacted here so both paths are covered identically.
 */
/** The id the store keeps for `id`: a moved folder's note is written under the id it already has (`session_alias`). */
function keptSessionId(db: MemoryDB, id: string): string {
  return (db.prepare(Q.sessionAliasOf).get(id) as { id: string } | undefined)?.id ?? id;
}

export function writeSession(db: MemoryDB, args: WriteSessionArgs): number {
  const a = { ...args, sessionId: keptSessionId(db, args.sessionId) };
  db.prepare(
    `INSERT INTO sessions (id, source, origin, project_root, cwd, title, host, account)
     VALUES (@id, @source, @origin, @project, @cwd, @title, @host, @account)
     ON CONFLICT(id) DO UPDATE SET
       origin       = excluded.origin,
       -- a user-merged (pinned) project_root is kept; otherwise track the transcript's cwd
       project_root = CASE WHEN sessions.project_pinned = 1 THEN sessions.project_root
                          ELSE COALESCE(excluded.project_root, sessions.project_root) END,
       cwd          = COALESCE(excluded.cwd, sessions.cwd),
       title        = COALESCE(excluded.title, sessions.title),
       host         = excluded.host,
       -- COALESCE, NEVER an overwrite: an ingest that does not know the account (the local path, a bundle from another
       -- machine) must not wipe the account mark an earlier web pull stamped correctly.
       account      = CASE WHEN sessions.account LIKE '%@%' AND COALESCE(excluded.account, '') NOT LIKE '%@%' THEN sessions.account ELSE COALESCE(excluded.account, sessions.account) END -- an e-mail never gives way to 'main' (20/12)`,
  ).run({ id: a.sessionId, source: a.source, origin: a.origin, project: canonProjectRoot(a.project ?? a.cwd ?? null), cwd: canonProjectRoot(a.cwd ?? null), title: a.title ?? null, host: hostFor(a.origin), account: a.account ?? null });

  const before = a.wholeReplace
    ? (db.prepare(Q.countSessionMessages).get(a.sessionId) as { c: number }).c
    : 0;
  if (a.wholeReplace) db.prepare(Q.deleteSessionMessages).run(a.sessionId);

  const ins = db.prepare(Q.insertMessage);
  let inserted = 0;
  for (const m of a.msgs) inserted += ins.run({ session: a.sessionId, uuid: m.uuid ?? null, role: m.role, content: redact(m.content), tool: m.tool ?? null, ts: m.ts ?? null }).changes;
  writeAttachments(db, a.sessionId, a.msgs);

  db.prepare(Q.refreshSessionStats).run({ id: a.sessionId });
  // a replace of rows already held: the other machines follow it (memory/replace.ts)
  if (a.wholeReplace && before > 0) recordReplace(db, a.sessionId);

  db.prepare(Q.deleteEmptySession).run({ id: a.sessionId });
  return a.wholeReplace ? Math.max(0, inserted - before) : inserted;
}

/** One byte of a file at `at` (-1 when it cannot be read). */
function byteAt(path: string, at: number): number {
  try {
    const fd = openSync(path, "r");
    try {
      const b = Buffer.alloc(1);
      return readSync(fd, b, 0, 1, at) === 1 ? b[0] : -1;
    } finally {
      closeSync(fd);
    }
  } catch {
    return -1;
  }
}

/**
 * Bytes [from, end) of a file as UTF-8. The scan reads up to the size it records, so the size and the line count it stores
 * stay one consistent pair (a line written meanwhile is read next scan). `from` sits right after a "\n"; a cut at `end` is a
 * partial last line, which the caller never consumes.
 */
/** The folder a transcript was opened in: the first cwd in its head (a record's own `cwd`, or a meta line of the
 *  adapter, e.g. a Codex session_meta). Reads at most 256 KB; null when the head names none. */
export function launchCwd(path: string, size: number, parseLine?: (line: string) => { kind: string; cwd?: string }): string | null {
  let head: string;
  try {
    head = readRange(path, 0, Math.min(size, 256 * 1024));
  } catch {
    return null;
  }
  const lines = head.split("\n");
  if (!head.endsWith("\n")) lines.pop(); // a cut last line is not a record
  for (const line of lines) {
    if (!line.trim()) continue;
    try {
      const o = JSON.parse(line) as { cwd?: unknown };
      if (typeof o.cwd === "string" && o.cwd) return o.cwd;
    } catch {
      continue;
    }
    const p = parseLine?.(line);
    if (p && p.kind === "meta" && p.cwd) return p.cwd;
  }
  return null;
}

function readRange(path: string, from: number, end: number): string {
  const fd = openSync(path, "r");
  try {
    const n = Math.max(0, Math.min(end, fstatSync(fd).size) - from);
    const buf = Buffer.alloc(n);
    let got = 0;
    while (got < n) {
      const r = readSync(fd, buf, got, n - got, from + got);
      if (r <= 0) break;
      got += r;
    }
    return buf.subarray(0, got).toString("utf8");
  } finally {
    closeSync(fd);
  }
}

function ingestFile(db: MemoryDB, adapter: Adapter, file: TranscriptFile): FileResult {
  const sessionId = adapter.sessionId(file.path);
  // the key is the HOST path (util/hostpath.ts): in the Docker container the file is opened under a mount, but the
  // ingest record must be the one the native install (or `project move`) wrote, or every file is re-read as new
  const stateKey = toHostPath(file.path);
  const prev = db
    .prepare("SELECT size, mtime_ms, last_line, parser_version FROM ingest_state WHERE file_path = ?")
    .get(stateKey) as
    | { size: number; mtime_ms: number; last_line: number; parser_version: number }
    | undefined;

  // Unchanged since last scan → nothing to do (but still report the session).
  if (
    prev &&
    prev.parser_version >= PARSER_VERSION &&
    prev.size === file.size &&
    prev.mtime_ms === file.mtimeMs
  ) {
    return { changed: false, sessions: [] };
  }

  // WHOLE-MULTI: one file holds MANY conversations (e.g. a web-chat export).
  // Fan out to N sessions, each whole-replaced, keyed by its own sessionId.
  if (adapter.mode === "whole" && adapter.parseFileMulti) {
    const parsed = adapter.parseFileMulti(file.path);
    if (!parsed || !parsed.length) return { changed: false, sessions: [] };
    const origin = adapter.origin ?? "local";
    const reports: SessionReport[] = [];
    let total = 0;
    const tx = db.transaction(() => {
      for (const conv of parsed) {
        const pending: PendingMsg[] = conv.messages.map((m) => ({
          uuid: m.uuid, role: m.role, content: m.content, tool: m.toolName, ts: m.timestamp, atts: m.attachments,
        }));
        const added = writeSession(db, {
          sessionId: conv.sessionId, source: file.source, origin,
          cwd: conv.cwd, project: conv.project, title: conv.title, msgs: pending, wholeReplace: true,
        });
        total += added;
        const snap = sessionSnapshot(db, keptSessionId(db, conv.sessionId));
        if (snap) {
          snap.newMessages = added;
          reports.push(snap);
        }
      }
      // One ingest_state row per FILE (drives the size/mtime short-circuit); the
      // session_id column is a sentinel since the file maps to many sessions.
      db.prepare(
        `INSERT INTO ingest_state (file_path, source, session_id, size, mtime_ms, last_line, updated_at, parser_version)
         VALUES (@path, @source, @sid, @size, @mtime, 0, @now, @pv)
         ON CONFLICT(file_path) DO UPDATE SET
           source = @source, session_id = @sid, size = @size, mtime_ms = @mtime,
           last_line = 0, updated_at = @now, parser_version = @pv`,
      ).run({ path: stateKey, source: file.source, sid: `multi:${parsed.length}`, size: file.size, mtime: file.mtimeMs, now: new Date().toISOString(), pv: PARSER_VERSION });
    });
    tx();
    return { changed: total > 0, sessions: reports };
  }

  let cwd: string | undefined;
  let project: string | undefined;
  let title: string | undefined;
  let titleLocked = false;
  const msgs: PendingMsg[] = [];
  let nextLine = 0;
  let wholeReplace = false;

  if (adapter.mode === "append" && adapter.parseLine) {
    const needsRebuild = !prev || prev.parser_version < PARSER_VERSION || file.size < prev.size;
    // Only the appended part when the last scan ended on a whole line (its last byte is "\n"): then prev.last_line lines
    // fill bytes [0, prev.size) exactly. A long session's transcript is tens of MB on the container's 9p mount, and
    // reading it whole on every turn end held the daemon's event loop ~30 s (inspector stack, 2026-11-09). Anything else
    // (a rebuild, a partial last line left unconsumed) reads the whole file, as before.
    const from = !needsRebuild && prev && prev.size > 0 && byteAt(file.path, prev.size - 1) === 0x0a ? prev.size : 0;
    const base = from ? prev!.last_line : 0;
    let text: string;
    let lines: string[];
    try {
      text = readRange(file.path, from, file.size);
      lines = text.split("\n");
    } catch {
      return { changed: false, sessions: [] };
    }

    // Do not consume a partial trailing JSON record. A valid final record is
    // safe even without a newline; an invalid one is retried on the next scan.
    let completeLines = lines.length - (text.endsWith("\n") ? 1 : 0);
    if (!text.endsWith("\n") && lines.length > 0) {
      try {
        JSON.parse(lines[lines.length - 1]);
      } catch {
        completeLines--;
      }
    }
    completeLines = Math.max(0, completeLines);

    // Parser v1 stored lines.length, including the trailing empty segment. A
    // one-time full replacement repairs every line it previously skipped.
    const start = needsRebuild || from ? 0 : Math.min(prev.last_line, completeLines);
    wholeReplace = Boolean(prev && needsRebuild);
    for (let i = start; i < completeLines; i++) {
      const p = adapter.parseLine(lines[i]);
      if (p.kind === "message") {
        msgs.push({ uuid: p.msg.uuid, role: p.msg.role, content: p.msg.content, tool: p.msg.toolName, ts: p.msg.timestamp, atts: p.msg.attachments });
      } else if (p.kind === "title") {
        // A user's custom title wins and locks; an AI title only fills if no
        // custom title has been seen (order in the file is not guaranteed).
        if (p.custom) { title = p.title; titleLocked = true; }
        else if (!titleLocked) title = p.title;
      } else if (p.kind === "meta" && p.cwd) cwd = p.cwd;
    }
    nextLine = base + completeLines;
    // The session's project is the folder it was OPENED in (the first cwd of the file - Claude Code files the transcript
    // under that folder too), not the last one: a `cd` of the agent into a temp folder moved the whole session out of
    // its repo (measured 2026-11-19: 64 lines with cwd = AppData\Local\Temp, and the project chat lost the session).
    // Read from the head on every scan so a session already moved heals on its next turn.
    project = launchCwd(file.path, file.size, adapter.parseLine) ?? undefined;
  } else if (adapter.mode === "whole" && adapter.parseFile) {
    const parsed = adapter.parseFile(file.path);
    if (!parsed) return { changed: false, sessions: [] };
    cwd = parsed.cwd;
    title = parsed.title;
    for (const m of parsed.messages) {
      msgs.push({ uuid: m.uuid, role: m.role, content: m.content, tool: m.toolName, ts: m.timestamp, atts: m.attachments });
    }
    wholeReplace = true; // file is rewritten wholesale → replace this session's rows
  } else {
    return { changed: false, sessions: [] };
  }

  const tx = db.transaction(() => {
    db.prepare(
      `INSERT INTO sessions (id, source, origin, project_root, cwd, title, host)
       VALUES (@id, @source, @origin, @project, @cwd, @title, @host)
       ON CONFLICT(id) DO UPDATE SET
         origin       = excluded.origin,
         -- a user-merged (pinned) project_root is kept, as in writeSession
         project_root = CASE WHEN sessions.project_pinned = 1 THEN sessions.project_root
                            ELSE COALESCE(excluded.project_root, sessions.project_root) END,
         cwd          = COALESCE(excluded.cwd, sessions.cwd),
         title        = COALESCE(excluded.title, sessions.title),
         host         = excluded.host`,
    ).run({ id: sessionId, source: file.source, origin: adapter.origin ?? "local", project: canonProjectRoot(project ?? cwd ?? null), cwd: canonProjectRoot(cwd ?? null), title: title ?? null, host: hostFor(adapter.origin) });

    const before = wholeReplace
      ? (db.prepare(Q.countSessionMessages).get(sessionId) as { c: number }).c
      : 0;
    if (wholeReplace) db.prepare(Q.deleteSessionMessages).run(sessionId);

    const ins = db.prepare(Q.insertMessage);
    let inserted = 0;
    for (const m of msgs) inserted += ins.run({ session: sessionId, uuid: m.uuid ?? null, role: m.role, content: redact(m.content), tool: m.tool ?? null, ts: m.ts ?? null }).changes;
    writeAttachments(db, sessionId, msgs);

    db.prepare(Q.refreshSessionStats).run({ id: sessionId });
    if (wholeReplace && before > 0) recordReplace(db, sessionId);

    // Zero chat lines = junk (failed/empty session) → don't keep the row.
    db.prepare(Q.deleteEmptySession).run({ id: sessionId });

    db.prepare(
      `INSERT INTO ingest_state (file_path, source, session_id, size, mtime_ms, last_line, updated_at, parser_version)
       VALUES (@path, @source, @sid, @size, @mtime, @lastLine, @now, @parserVersion)
       ON CONFLICT(file_path) DO UPDATE SET
         source = @source, session_id = @sid, size = @size, mtime_ms = @mtime,
         last_line = @lastLine, updated_at = @now, parser_version = @parserVersion`,
    ).run({
      path: stateKey,
      source: file.source,
      sid: sessionId,
      size: file.size,
      mtime: file.mtimeMs,
      lastLine: nextLine,
      now: new Date().toISOString(),
      parserVersion: PARSER_VERSION,
    });

    // For whole-replace, "new" = net growth; for append, = rows inserted.
    return wholeReplace ? Math.max(0, inserted - before) : inserted;
  });

  const added = tx();
  const snap = sessionSnapshot(db, sessionId);
  if (snap) snap.newMessages = added;
  return { changed: added > 0, sessions: snap ? [snap] : [] };
}

function sessionSnapshot(db: MemoryDB, sessionId: string): SessionReport | null {
  const s = db
    .prepare(
      "SELECT id, source, project_root, started_at, ended_at, message_count FROM sessions WHERE id = ?",
    )
    .get(sessionId) as
    | { id: string; source: string; project_root: string | null; started_at: string | null; ended_at: string | null; message_count: number }
    | undefined;
  if (!s) return null;
  return {
    id: s.id,
    source: s.source,
    project: s.project_root ?? "(unknown)",
    from: s.started_at,
    to: s.ended_at,
    messages: s.message_count,
    newMessages: 0,
  };
}

function buildReport(
  db: MemoryDB,
  dbPath: string,
  found: { files: TranscriptFile[]; stores: StoreRef[]; unknown: UnknownStore[]; roots: string[]; deep: boolean },
  changedFiles: number,
  sessions: SessionReport[],
  skippedLanes: { lane: string; files: number }[] = [],
): ScanReport {
  const newMessages = sessions.reduce((n, s) => n + s.newMessages, 0);

  const agents = db
    .prepare(
      `SELECT source,
              COUNT(*)                        AS sessions,
              COALESCE(SUM(message_count), 0) AS messages,
              MIN(started_at)                 AS "from",
              MAX(ended_at)                   AS "to"
       FROM sessions GROUP BY source ORDER BY sessions DESC`,
    )
    .all() as AgentReport[];

  const t = db
    .prepare(
      `SELECT COUNT(*)                        AS sessions,
              COALESCE(SUM(message_count), 0) AS messages,
              COUNT(DISTINCT source)          AS agents,
              MIN(started_at)                 AS "from",
              MAX(ended_at)                   AS "to"
       FROM sessions`,
    )
    .get() as { sessions: number; messages: number; agents: number; from: string | null; to: string | null };

  return {
    dbPath,
    deep: found.deep,
    roots: found.roots,
    stores: found.stores,
    scannedFiles: found.files.length,
    changedFiles,
    agents,
    sessions: sessions.sort((a, b) => (b.to ?? "").localeCompare(a.to ?? "")),
    unknown: found.unknown,
    skippedLanes,
    totals: { ...t, newMessages },
  };
}

function minDate(a: string | null, b: string | null): string | null {
  if (!a) return b;
  if (!b) return a;
  return a < b ? a : b;
}
function maxDate(a: string | null, b: string | null): string | null {
  if (!a) return b;
  if (!b) return a;
  return a > b ? a : b;
}

/**
 * Relabels the account from SLOT to IDENTITY for the sessions just LISTED on the platform (including sessions
 * already in the store and skipped during the pull). Only touches rows still carrying a slot/NULL — a row that already has an email
 * belongs to someone else and must not be overwritten. Returns the number of rows changed.
 */
export function restampAccount(dbPath: string, sessionIds: string[], identity: string): number {
  if (!sessionIds.length || !identity.includes("@")) return 0;
  const db = openMemory(dbPath);
  try {
    const st = db.prepare("UPDATE sessions SET account=? WHERE id=? AND (account IS NULL OR account NOT LIKE '%@%')");
    let n = 0;
    db.transaction((ids: string[]) => {
      for (const id of ids) n += st.run(identity, id).changes;
    })(sessionIds);
    return n;
  } catch {
    return 0; // fail-open (constitution article 9)
  } finally {
    db.close();
  }
}
