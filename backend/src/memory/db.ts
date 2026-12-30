// Global memory store — one SQLite DB at <repo>/data/global_memory.db holding session
// transcripts from every agent across every project. The DB is a DERIVED lens:
// it is rebuilt from the agents' own transcript files and is safe to delete.
//
// Storage tiers (see docs/plan): canonical docs stay as per-project markdown;
// THIS store holds the episodic/session tier, machine-wide. Nothing here is
// transmitted anywhere — local-only by construction.

import Database from "better-sqlite3";
import { existsSync, mkdirSync, readFileSync, statSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join } from "node:path";
import { Q } from "./store/queries.js";

// Memory DB location — resolved in priority order so the DB can live OFF C:\
// (it grows without bound) while a tiny FIXED pointer stays in the home dir:
//   1. GLOBAL_MEMORY_DB env — explicit override (A.I Center / tests), wins always.
//   2. ~/.zemory/location.json — the "move my storage" pointer, carrying TWO paths.
//   3. ~/.zemory — the historical default.
// The pointer MUST live at a fixed home path (not next to the DB) or moving the
// DB would move the very file that says where the DB is (chicken-and-egg).
//
// TWO ROOTS (plan/25 §1) — they differ only in WHERE THEY GO, not in what they hold:
//   · memoryRoot = the Global Memory STORE: global_memory.db + channel/ + files/.
//     This is the folder a second machine receives a copy of.
//   · dataDir    = THIS MACHINE's folder: share.key, secrets/, browser/ (signed-in
//     sessions), models/, backups/, logs/, config.json. It NEVER travels — article 14.
// `memoryRoot` absent ⇒ both resolve to `dataDir`, i.e. the historical single folder,
// so an existing install keeps working untouched.
const ENV_DB = process.env.GLOBAL_MEMORY_DB?.trim();
export const HOME_ZEMORY_DIR = join(homedir(), ".zemory");
export const LOCATION_POINTER = join(HOME_ZEMORY_DIR, "location.json");

let warnedDanglingPointer = false;
let warnedNestedRoot = false;

/** The pointer file, parsed. Both keys are optional; a missing/unreadable file
 *  yields `{}` so every caller falls back to the historical default. */
export interface StoragePointer {
  /** THIS MACHINE's folder: key, secrets, browser profiles, models, backups, logs. Never travels. */
  dataDir?: string;
  /** The Global Memory store root: global_memory.db + channel/ + files/. This is what a
   *  second machine gets a copy of (plan/25 §1). Absent = old layout, store lives in `dataDir`. */
  memoryRoot?: string;
}

// Re-read only when the file changed (size + mtime): the daemon resolves the data dir on every tick of every job, and
// reading + parsing the pointer each time added up to 2.1 s of a 60 s profile on the event loop (2026-10-23). A stat
// stays per call, so a relocate made by ANOTHER process is still followed at once (store-root.test, 2026-09-14).
let pointerCache: { key: string; v: StoragePointer } | null = null;
export function clearStoragePointerCache(): void {
  pointerCache = null;
}

export function readStoragePointer(): StoragePointer {
  let key = "none";
  try {
    const st = statSync(LOCATION_POINTER);
    key = `${st.size}:${st.mtimeMs}`;
  } catch {
    /* no pointer: key "none" */
  }
  if (pointerCache && pointerCache.key === key) return { ...pointerCache.v };
  let out: StoragePointer = {};
  try {
    const parsed = JSON.parse(readFileSync(LOCATION_POINTER, "utf8")) as Record<string, unknown>;
    for (const k of ["dataDir", "memoryRoot"] as const) {
      const v = parsed[k];
      if (typeof v === "string" && v.trim()) out[k] = v.trim();
    }
  } catch {
    out = {}; // no pointer (or unreadable) → caller falls back to the home default
  }
  pointerCache = { key, v: out };
  return { ...out };
}

/** True when one path sits inside the other (or they are equal). Case-insensitive
 *  because Windows paths are, and the separator is normalised so `a/b` == `a\b`. */
export function pathsOverlap(a: string, b: string): boolean {
  const norm = (p: string) => p.replace(/[\\/]+$/, "").replace(/\\/g, "/").toLowerCase();
  const x = norm(a);
  const y = norm(b);
  return x === y || x.startsWith(`${y}/`) || y.startsWith(`${x}/`);
}

/** THIS MACHINE's folder — key, browser profiles, models, backups. Unchanged meaning:
 *  before the split this pointer already resolved here, so no call site shifts under it. */
function resolveMemoryDir(): string {
  if (ENV_DB) return dirname(ENV_DB);
  const dir = readStoragePointer().dataDir;
  return dir ?? HOME_ZEMORY_DIR;
}

/** The STORE root (global_memory.db + channel/). Falls back to the machine dir when the
 *  pointer carries no `memoryRoot` — i.e. the old single-folder layout keeps working. */
function resolveStoreRoot(): string {
  if (ENV_DB) return dirname(ENV_DB);
  const machineDir = resolveMemoryDir();
  const declared = readStoragePointer().memoryRoot;
  let root = machineDir;
  if (declared) {
    // Nested roots make "what travels" ambiguous: a store root inside the machine folder
    // would drag browser/ and models/ along, and the reverse would park secrets inside the
    // folder that goes to the other machine. Refuse the split, keep the old layout (fail-open).
    if (pathsOverlap(declared, machineDir)) {
      if (!warnedNestedRoot) {
        warnedNestedRoot = true;
        console.error(
          `zemory: WARNING — memoryRoot (${declared}) overlaps dataDir (${machineDir}) in ${LOCATION_POINTER}. ` +
            `Ignoring memoryRoot and using the single-folder layout. Pick a store folder that is NOT inside the machine folder.`,
        );
      }
    } else {
      root = declared;
    }
  }
  // Dangling pointer (target folder wiped, e.g. repo re-cloned without the store)
  // would silently spawn a fresh EMPTY memory there while an old DB still sits
  // in the home dir — warn loudly ONCE instead of "losing" the memory.
  if (
    !warnedDanglingPointer &&
    root !== HOME_ZEMORY_DIR &&
    !existsSync(join(root, "global_memory.db")) &&
    existsSync(join(HOME_ZEMORY_DIR, "global_memory.db"))
  ) {
    warnedDanglingPointer = true;
    console.error(
      `zemory: WARNING — ${LOCATION_POINTER} points to ${root} but no memory DB is there, ` +
        `while ${join(HOME_ZEMORY_DIR, "global_memory.db")} exists. A new EMPTY memory will be created at the pointer target. ` +
        `If this is wrong: delete location.json (falls back to the home DB) or run \`zemory memory relocate\` again.`,
    );
  }
  return root;
}

/** True while an env override is pinning the DB location (pointer is ignored). */
export const MEMORY_DB_PINNED_BY_ENV = Boolean(ENV_DB);
export const MEMORY_DB = ENV_DB || join(resolveStoreRoot(), "global_memory.db");

const SCHEMA_VERSION = 30;

const SCHEMA = `
CREATE TABLE IF NOT EXISTS schema_version (version INTEGER NOT NULL);
-- v23 (2026-08-27): the LEDGER of the vectors already carried to the shared folder - per machine, NEVER in a bundle (as sync_state).
-- Why: a delta carries only the vectors of messages whose id is above the watermark; a message that reached the channel first
-- and was embedded later has no trip left to carry its vector (the recovery drill of 27/08 counted 16,405 missing, article 16).
-- Each round: a vector in the store that is NOT in this ledger is carried along (the path vectorCatchUpIds already there).
CREATE TABLE IF NOT EXISTS vec_shipped (message_id INTEGER PRIMARY KEY);

-- v26 (2026-09-23): FOLDER MIRROR over the machine-to-machine channel (plan/24 §9).
-- peer_file_state keeps the BASE = the copy the two machines last agreed on. Without a base nobody can tell "they edited it" from
-- "we took it away" (§9.3); every serious sync system keeps one. The HASH is kept for every file, the CONTENT only for a TEXT file
-- under the size limit, because merging by paragraph (§9.4) needs the real base, not only its signature.
-- (No backtick in this block: SCHEMA is a template literal, and a backtick closes the string.)
CREATE TABLE IF NOT EXISTS peer_file_state (
  peer_id    TEXT NOT NULL,
  area       TEXT NOT NULL,
  rel        TEXT NOT NULL,
  base_hash  TEXT,
  base_body  BLOB,              -- NULL = binary or over the limit: falls back to choosing the whole file (§9.5)
  updated_at TEXT,
  PRIMARY KEY (peer_id, area, rel)
);
-- The queue that waits for a YES. A change from the other machine is never applied by itself, the person confirms it (§9.3).
-- One (machine, area, path) has ONE waiting row: the next round overwrites the old one, because what is worth approving is
-- always the NEWEST copy the other side holds, not a pile of history.
CREATE TABLE IF NOT EXISTS peer_file_queue (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  peer_id     TEXT NOT NULL,
  area        TEXT NOT NULL,
  rel         TEXT NOT NULL,
  verdict     TEXT NOT NULL,    -- 'take' (only they edited) | 'merge' (can be merged) | 'block' (both edited the same paragraph)
  their_hash  TEXT,
  their_body  BLOB,
  mine_hash   TEXT,
  merged_body BLOB,             -- the merged result, only when verdict='merge'
  created_at  TEXT,
  dismissed_at TEXT,            -- v27 "later": the row is KEPT so the other machine stops sending it again, only hidden from the surface
  UNIQUE (peer_id, area, rel)
);

-- One row per agent session (a single conversation/transcript file).
CREATE TABLE IF NOT EXISTS sessions (
  id            TEXT PRIMARY KEY,   -- session id (transcript file stem)
  source        TEXT NOT NULL,      -- agent name, e.g. 'claude-code'
  project_root  TEXT,               -- grouping folder (defaults to cwd; user 'merge' may repoint it)
  project_pinned INTEGER NOT NULL DEFAULT 0, -- 1 = project_root set by a user merge → re-scan must NOT overwrite it (cwd still holds the original folder)
  pinned        INTEGER NOT NULL DEFAULT 0, -- 1 = user pinned THIS session: float it to the top of memory_context. Deliberately NOT project_pinned, which is load-bearing for re-scan (v20)
  cwd           TEXT,
  title         TEXT,
  host          TEXT,               -- machine that ingested it (os.hostname()); null/'unknown' = pre-v4
  origin        TEXT NOT NULL DEFAULT 'local', -- 'local' = agent transcript on disk; 'web' = web-chat (chatgpt-web/…)
  account       TEXT,               -- v24: the ACCOUNT SLOT of a web source ('main','2',…). NULL = an old session or a local source; the surface says it is unknown, it is NEVER guessed to be 'main'
  started_at    TEXT,               -- ISO timestamp of first message
  ended_at      TEXT,               -- ISO timestamp of last message
  message_count INTEGER NOT NULL DEFAULT 0
);

-- One row per stored message. uuid is the agent's own message id, used to
-- dedupe so re-scanning never double-inserts (UNIQUE + INSERT OR IGNORE).
CREATE TABLE IF NOT EXISTS messages (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  session_id  TEXT NOT NULL,
  uuid        TEXT,
  role        TEXT,
  content     TEXT,
  tool_name   TEXT,
  timestamp   TEXT,
  UNIQUE(session_id, uuid)
);

-- Per-MACHINE export watermark (v13): the highest local messages.id already
-- shipped in a given bundle, so the next export can carry only what is new.
-- Local state like ingest_state — it must NEVER travel inside a bundle.
CREATE TABLE IF NOT EXISTS sync_state (
  bundle          TEXT PRIMARY KEY,   -- bundle file name, e.g. 'global_memory.MAY-C.zemory.enc'
  last_message_id INTEGER NOT NULL DEFAULT 0,
  updated_at      TEXT
);

-- Every setting of this machine, one row each (config/settings-store.ts): whose it is, which one, its value as JSON.
-- Local state like sync_state: it never travels inside a bundle.
CREATE TABLE IF NOT EXISTS settings (
  scope TEXT NOT NULL,
  key   TEXT NOT NULL,
  value TEXT NOT NULL,
  at    TEXT NOT NULL,
  PRIMARY KEY (scope, key)
);

-- RECEIVER side of delta Drive sync: remembers which OTHER-machine bundle files
-- this machine has already merged, so a sync only pulls files that are new or
-- changed. Keyed by file name; sig = size + header createdAt (read from the
-- plaintext header, no decrypt). Per-machine, like sync_state — NEVER travels.
CREATE TABLE IF NOT EXISTS merged_bundles (
  file      TEXT PRIMARY KEY,   -- bundle file name in the Drive folder
  sig       TEXT NOT NULL,      -- '<bytes>:<createdAt>' — changes when the file is rewritten
  merged_at TEXT,
  unread    TEXT                -- tables holding rows in the block that the merging build did not read (comma list, v30)
);

CREATE INDEX IF NOT EXISTS idx_sessions_source  ON sessions(source);
CREATE INDEX IF NOT EXISTS idx_sessions_project ON sessions(project_root);
CREATE INDEX IF NOT EXISTS idx_messages_session ON messages(session_id, timestamp);

-- DOC / PLAN (DB is the SOURCE for plan; .md is a derived render). A doc is a
-- markdown file split at heading boundaries into sections. body is stored
-- VERBATIM (raw markdown) so render(db) reproduces the file faithfully.
CREATE TABLE IF NOT EXISTS doc (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  project_root  TEXT,
  path          TEXT NOT NULL,        -- e.g. "docs/plan/00_overview.md"
  kind          TEXT NOT NULL DEFAULT 'plan',
  rendered_at   TEXT,
  rendered_hash TEXT,                  -- sha1 of the last render → detect hand-edits before overwriting
  UNIQUE(project_root, path)
);

CREATE TABLE IF NOT EXISTS section (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  doc_id     INTEGER NOT NULL,
  ordinal    INTEGER NOT NULL,        -- order within doc (0 = preamble)
  level      INTEGER NOT NULL,        -- heading depth; 0 = preamble (no heading)
  parent_id  INTEGER,                 -- nearest ancestor section (TOC tree)
  heading    TEXT,                    -- trimmed heading text (null for preamble)
  anchor     TEXT,
  body        TEXT                    -- VERBATIM markdown between this heading and next
);
CREATE INDEX IF NOT EXISTS idx_section_doc ON section(doc_id, ordinal);

-- CHANGELOG (DB is the source; .md is a render). Each row = one dated entry.
-- supersedes_id links an entry that reverses an older decision (🔄). archived
-- flags old entries kept out of the rendered active changelog (archive = query,
-- not file-cutting) — full history stays queryable.
CREATE TABLE IF NOT EXISTS changelog (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  project_root  TEXT,
  date          TEXT,
  title         TEXT,
  body          TEXT,
  supersedes_id INTEGER,
  archived      INTEGER NOT NULL DEFAULT 0,
  created_at    TEXT
);
CREATE INDEX IF NOT EXISTS idx_changelog_proj ON changelog(project_root, date DESC);

-- Store locations a deep scan has discovered (agent transcript dirs found
-- ANYWHERE on the machine). A normal scan re-enumerates these directly so it
-- never has to walk the whole disk again.
CREATE TABLE IF NOT EXISTS known_stores (
  store_root TEXT PRIMARY KEY,
  source     TEXT NOT NULL,
  found_at   TEXT
);

-- Incremental scan bookkeeping: how far we have already ingested each file.
CREATE TABLE IF NOT EXISTS ingest_state (
  file_path   TEXT PRIMARY KEY,
  source      TEXT,
  session_id  TEXT,
  size        INTEGER,    -- file size at last ingest (shrink => re-ingest)
  mtime_ms    INTEGER,    -- file mtime at last ingest
  last_line   INTEGER,    -- number of lines already processed (append offset)
  updated_at  TEXT,
  parser_version INTEGER NOT NULL DEFAULT 2
);

-- A session id this machine computes now (a moved folder re-encodes a curated-memory note's id) → the id the store already
-- keeps for it. \`project move\` writes a row instead of renaming the session: a renamed id reached the other machine as a NEW
-- session while it kept the old one (25/10: 825 notes there for 568 here). Local only — never shipped: the other machine
-- never sees the new id, so it needs no alias.
CREATE TABLE IF NOT EXISTS session_alias (
  alias_id   TEXT PRIMARY KEY,
  session_id TEXT NOT NULL
);

-- A session this machine replaced WHOLE at ingest (a new parser re-read its transcript): the content keys of every message it
-- now holds. Shipped with the delta so a machine that is not the origin drops the older copies it keeps (2026-10-26: 272
-- stale codex lines on the second machine). \`max_ts\` bounds what may be dropped: a line appended after the replace stays.
CREATE TABLE IF NOT EXISTS session_replaced (
  session_id TEXT PRIMARY KEY,
  keys       TEXT NOT NULL,
  max_ts     TEXT,
  at         TEXT NOT NULL
);
-- A display title the user gave a session (\`memory retitle\`, PC 2026-11-22). \`sessions.title\` is what the source said and is
-- never edited (constitution article 3): readers show COALESCE(session_title.title, sessions.title). \`title\` NULL = cleared, kept as a row
-- so the clearing travels too. Shipped whole with every delta; the newer \`set_at\` wins on merge.
CREATE TABLE IF NOT EXISTS session_title (
  session_id TEXT PRIMARY KEY,
  title      TEXT,
  set_at     TEXT NOT NULL
);

-- One version of one reviewed-label file of a training corpus (\`data/training/<corpus>/01_raw/\`, plan/38 §5): \`data/\` never
-- leaves the machine, so the labels travel here, in the bundle (memory/training-files.ts). \`gz\` = the file gzipped; \`shipped_at\` =
-- when a Drive block carrying the row was proved present (NULL: not yet), 'received' for a row that came from another machine.
CREATE TABLE IF NOT EXISTS training_file (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  corpus     TEXT NOT NULL,
  name       TEXT NOT NULL,
  sha256     TEXT NOT NULL UNIQUE,
  bytes      INTEGER NOT NULL,
  gz         BLOB NOT NULL,
  host       TEXT,
  created_at TEXT NOT NULL,
  shipped_at TEXT
);

-- A replace received from the origin, applied once every listed message has arrived (a large delta comes in blocks).
CREATE TABLE IF NOT EXISTS session_replace_pending (
  session_id TEXT PRIMARY KEY,
  keys       TEXT NOT NULL,
  max_ts     TEXT,
  at         TEXT NOT NULL
);

-- ARTIFACT STORE (phase B). Raw tool output is kept as a content-addressed file
-- on disk (named by sha256, restricted perms); THIS table is metadata only — no
-- raw bytes in SQLite. artifact_index is a REDACTED per-line index for search so
-- a search hit never leaks a secret. compression_event is the per-decision audit.
CREATE TABLE IF NOT EXISTS artifact (
  id               TEXT PRIMARY KEY,        -- handle, e.g. 'zmo_...'
  sha256           TEXT NOT NULL,           -- content hash of raw output
  project_root     TEXT,
  session_id       TEXT,
  source           TEXT,
  tool_name        TEXT,
  command_redacted TEXT,
  exit_code        INTEGER,
  media_type       TEXT,
  raw_bytes        INTEGER NOT NULL DEFAULT 0,
  admitted_bytes   INTEGER NOT NULL DEFAULT 0,
  storage_path     TEXT,                    -- null = no-store (metadata only)
  retention_class  TEXT NOT NULL DEFAULT 'default',
  has_secret       INTEGER NOT NULL DEFAULT 0,
  created_at       TEXT,
  accessed_at      TEXT,                    -- bumped on show/search (LRU)
  expires_at       TEXT                     -- null = never (pinned)
);
CREATE INDEX IF NOT EXISTS idx_artifact_sha  ON artifact(sha256);
CREATE INDEX IF NOT EXISTS idx_artifact_exp  ON artifact(expires_at);
CREATE INDEX IF NOT EXISTS idx_artifact_proj ON artifact(project_root, created_at DESC);

CREATE TABLE IF NOT EXISTS artifact_index (
  artifact_id   TEXT NOT NULL,
  ordinal       INTEGER NOT NULL,           -- 1-based line number
  text_redacted TEXT
);
CREATE INDEX IF NOT EXISTS idx_artifact_index ON artifact_index(artifact_id, ordinal);

-- SESSION DIGEST (plan 06). A DERIVED, per-session summary lens for cheap-token
-- recall: read the digest first, drill down to real messages via anchors only
-- when needed. Rebuildable (safe to delete); keyed 1:1 to a session so it can
-- never mix sessions; NO LLM in this layer (extractive, deterministic).
CREATE TABLE IF NOT EXISTS session_digest (
  id           INTEGER PRIMARY KEY AUTOINCREMENT,
  session_id   TEXT NOT NULL UNIQUE,
  kind         TEXT NOT NULL DEFAULT 'extractive', -- 'extractive' | 'agent'
  tasks        TEXT,        -- JSON [{text, id}] — things done, each anchored to a message id
  paths        TEXT,        -- JSON [string] — folders/repos the session touched
  decisions    TEXT,        -- JSON [{text, id}]
  errors       TEXT,        -- JSON [{text, id}]
  outcome      TEXT,        -- last non-tool lines
  meta         TEXT,        -- JSON {source, host, project_root, messages, from, to}
  source_sig   TEXT,        -- staleness signature (count:maxId:lastTs) → regen on change
  digest_text  TEXT,        -- flattened text, indexed by FTS for the recall digest lane
  updated_at   TEXT
);
CREATE INDEX IF NOT EXISTS idx_session_digest_sid ON session_digest(session_id);

CREATE TABLE IF NOT EXISTS compression_event (
  id                      INTEGER PRIMARY KEY AUTOINCREMENT,
  artifact_id             TEXT,
  engine                  TEXT,
  handler                 TEXT,
  policy                  TEXT,
  before_chars            INTEGER,
  after_chars             INTEGER,
  before_lines            INTEGER,
  after_lines             INTEGER,
  estimated_tokens_before INTEGER,
  estimated_tokens_after  INTEGER,
  passthrough_reason      TEXT,
  recovery_count          INTEGER NOT NULL DEFAULT 0,
  created_at              TEXT
);

-- The fitness history of the code graph, one row each time the graph is REALLY REBUILT (the signature of its sources changed),
-- not each time it is read. Why it is kept: graphFitness is only a pass / fail snapshot, while what announces decay is the TREND,
-- not one single figure ("Graph Engineering" §VII.D, read 2026-07-27: a sudden jump in the number of isolated nodes announces a
-- regression). This is really LASTING state, NOT a derived layer: yesterday's fitness cannot be rebuilt from today's code, so
-- article 3 does not cover it. All of it is measured deterministically from the graph, 0 LLM (articles 6 and 12).
CREATE TABLE IF NOT EXISTS graph_fitness (
  id        INTEGER PRIMARY KEY AUTOINCREMENT,
  project   TEXT NOT NULL,
  built_at  TEXT NOT NULL,
  sig       TEXT,
  passed    INTEGER NOT NULL,
  files     INTEGER NOT NULL,
  edges     INTEGER NOT NULL,
  metrics   TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS graph_fitness_proj ON graph_fitness(project, built_at);

-- The FILES ATTACHED to a message. Apart from messages for three measured reasons:
--   ① Binary content must NOT enter messages.content: that column feeds FTS5, and a blob in it swells the index while nothing
--      can be found in it (the lesson of v16/v17: the trigram index swallowed tool dumps and the DB grew by 435 MB).
--   ② One file read again and again in one session = ONE content. Dedup by sha256, so 20 copies of a file are never kept.
--   ③ An attachment is SOURCE data (it comes from the transcript), not a derived layer, so article 3 ("throw it away and
--      rebuild it") does not cover it.
--
-- THREE KINDS, on purpose: whether the content is kept is said OPENLY, never in silence:
--   · 'text' - a text file, its content stands in content (secrets redacted, article 7).
--   · 'blob' - binary, stands in blob.
--   · 'ref'  - ONLY records "this file existed, at this path", the content is NOT kept. For a file over the limit: better to
--              know it existed than to skip it in silence.
--
-- Measured on the real corpus 2026-07-28 (105 transcripts, 5,456 attachments): p99 = 1.6 KB, max 12 KB, 0.2 MB in all,
-- 0 binary files. So today everything falls into 'text'. The 'blob'/'ref' paths stand ready for images pasted from
-- claude.ai/Desktop: there is NO real data to check them with yet, so they are not wired into the sync bundle (L3 waits for
-- the user's policy).
CREATE TABLE IF NOT EXISTS attachment (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  message_id INTEGER NOT NULL,
  session_id TEXT    NOT NULL,
  name       TEXT,
  mime       TEXT,
  bytes      INTEGER NOT NULL DEFAULT 0,
  sha256     TEXT    NOT NULL,
  kind       TEXT    NOT NULL DEFAULT 'text',
  content    TEXT,
  blob       BLOB,
  src_path   TEXT,
  created_at TEXT
);
CREATE INDEX IF NOT EXISTS attachment_msg  ON attachment(message_id);
CREATE INDEX IF NOT EXISTS attachment_sess ON attachment(session_id);
-- Dedup by CONTENT: one sha256 keeps one copy only; the other messages point at it through attachment_link. UNIQUE is not
-- set on the table itself, because one content may appear in many sessions under different names.
CREATE UNIQUE INDEX IF NOT EXISTS attachment_sha ON attachment(sha256);

-- Many to many: message ↔ attachment. A file read 20 times = 1 attachment row + 20 rows here, instead of 20 copies.
CREATE TABLE IF NOT EXISTS attachment_link (
  message_id    INTEGER NOT NULL,
  attachment_id INTEGER NOT NULL,
  name          TEXT,
  PRIMARY KEY (message_id, attachment_id)
);
CREATE INDEX IF NOT EXISTS attachment_link_att ON attachment_link(attachment_id);
CREATE INDEX IF NOT EXISTS idx_compression_event_art ON compression_event(artifact_id);
`;

// FTS5 index over messages.content. EXTERNAL CONTENT (content='messages',
// content_rowid='id'): the index stores only the inverted-index postings, not
// a second copy of the text — messages.content (already on disk) is read on
// demand for snippet()/highlight(). This is what plan 12 step 4 trades a
// second (and third) verbatim copy of every message for. The default
// (unicode61) table powers word search; the trigram table powers substring /
// CJK / Vietnamese-with-diacritics matching. External-content triggers differ
// from a standalone FTS table: DELETE/UPDATE must pass the OLD content back in
// via the special 'delete' command (the index has no copy of its own to look
// up) — see https://sqlite.org/fts5.html#external_content_tables.
const MESSAGES_FTS_SQL = `
CREATE VIRTUAL TABLE IF NOT EXISTS messages_fts USING fts5(content, content='messages', content_rowid='id');
CREATE VIRTUAL TABLE IF NOT EXISTS messages_fts_tri USING fts5(content, content='messages', content_rowid='id', tokenize='trigram');

-- THE TRIGRAM LANE INDEXES tool_use TOO, ONLY tool_result IS LEFT OUT (v21, 2026-08-12).
--
-- This REVERSES the part "no tool dump in the index" of v16/v17. That part was chosen by a SIZE figure while NOBODY measured the
-- quality it lost: exactly the mistake article 15 exists to stop. Measured A/B/C on a copy of the real store (68 labels, the
-- same command, only the trigram share of tool_use differs):
--   trigram 0%   → tool_use @10 14% · MRR 0.046 | keyword @10 42% | hybrid MRR 0.263
--   trigram 78%  → tool_use @10 21% · MRR 0.116 | keyword @10 50% | hybrid MRR 0.290
--   trigram 100% → tool_use @10 21% · MRR 0.080 | keyword @10 50% | hybrid MRR 0.276
-- Without this lane tool_use loses 60% of its MRR, and the keyword layer, which nobody expected, drops 8 points @10. So the tool
-- dumps in the trigram index DO earn their place. The price: +167 MB on a 1.9 GB store.
--
-- tool_result STAYS left out: it is the LARGEST part of the dumps (46.9 MB at v17) and already has TWO lanes (word + vector,
-- 99.8%), so a third lane would pay disk for something never measured to be missing.
--
-- The model "1 full layer + 1 filtered layer" still holds: messages stays WHOLE (the source, plan/06 §6), only the DERIVED
-- layer is filtered. The criterion is still the MEANING (the prefix '[tool_result]'), not a magic number.
CREATE TRIGGER IF NOT EXISTS messages_ai AFTER INSERT ON messages BEGIN
  INSERT INTO messages_fts(rowid, content)     VALUES (new.id, COALESCE(new.content, ''));
END;
CREATE TRIGGER IF NOT EXISTS messages_ai_tri AFTER INSERT ON messages BEGIN
  INSERT INTO messages_fts_tri(rowid, content) VALUES (new.id, COALESCE(new.content, ''));
END;
CREATE TRIGGER IF NOT EXISTS messages_ad AFTER DELETE ON messages BEGIN
  INSERT INTO messages_fts(messages_fts, rowid, content)     VALUES('delete', old.id, COALESCE(old.content, ''));
END;
CREATE TRIGGER IF NOT EXISTS messages_ad_tri AFTER DELETE ON messages BEGIN
  INSERT INTO messages_fts_tri(messages_fts_tri, rowid, content) VALUES('delete', old.id, COALESCE(old.content, ''));
END;
CREATE TRIGGER IF NOT EXISTS messages_au AFTER UPDATE ON messages BEGIN
  INSERT INTO messages_fts(messages_fts, rowid, content)     VALUES('delete', old.id, COALESCE(old.content, ''));
  INSERT INTO messages_fts(rowid, content)     VALUES (new.id, COALESCE(new.content, ''));
END;
-- UPDATE: ONE trigger, two CONDITIONAL statements: take out by the OLD value, then add by the NEW one.
--
-- 🔴 A REAL BUG FIXED (2026-08-12). The old build split this into two triggers (_del + _ins) because "a row may CHANGE SIDES".
-- The reason was right, the way was WRONG: SQLite does NOT guarantee the firing order of several triggers of one kind on one
-- table. When BOTH conditions hold (a prose message whose content is edited, which happens at every redact()), _ins can fire
-- BEFORE _del, and "add, then take out" makes the posting vanish altogether. Measured: after an UPDATE of one prose row the
-- _docsize table is EMPTY: that message has left the trigram index for good and no command says so.
-- The old tests were blind to it, because every case of theirs CHANGED SIDES (only one trigger fired, so the order meant nothing).
--
-- The order of the statements INSIDE one trigger body is guaranteed by SQLite, so one trigger is the right way.
-- INSERT … SELECT … WHERE lets each statement carry its own condition (a trigger body has no IF).
-- The word lane above was one trigger of two statements already; now both lanes have one shape.
CREATE TRIGGER IF NOT EXISTS messages_au_tri AFTER UPDATE ON messages BEGIN
  INSERT INTO messages_fts_tri(messages_fts_tri, rowid, content) VALUES('delete', old.id, COALESCE(old.content, ''));
  INSERT INTO messages_fts_tri(rowid, content) VALUES (new.id, COALESCE(new.content, ''));
END;
`;

const FTS = `
${MESSAGES_FTS_SQL}
-- Section FTS: heading + body, two tokenizers (word + trigram for Vietnamese).
-- bm25 can weight heading above body at query time.
CREATE VIRTUAL TABLE IF NOT EXISTS section_fts     USING fts5(heading, body);
CREATE VIRTUAL TABLE IF NOT EXISTS section_fts_tri USING fts5(heading, body, tokenize='trigram');

CREATE TRIGGER IF NOT EXISTS section_ai AFTER INSERT ON section BEGIN
  INSERT INTO section_fts(rowid, heading, body)     VALUES (new.id, COALESCE(new.heading,''), COALESCE(new.body,''));
  INSERT INTO section_fts_tri(rowid, heading, body) VALUES (new.id, COALESCE(new.heading,''), COALESCE(new.body,''));
END;
CREATE TRIGGER IF NOT EXISTS section_ad AFTER DELETE ON section BEGIN
  DELETE FROM section_fts     WHERE rowid = old.id;
  DELETE FROM section_fts_tri WHERE rowid = old.id;
END;
CREATE TRIGGER IF NOT EXISTS section_au AFTER UPDATE ON section BEGIN
  DELETE FROM section_fts     WHERE rowid = old.id;
  DELETE FROM section_fts_tri WHERE rowid = old.id;
  INSERT INTO section_fts(rowid, heading, body)     VALUES (new.id, COALESCE(new.heading,''), COALESCE(new.body,''));
  INSERT INTO section_fts_tri(rowid, heading, body) VALUES (new.id, COALESCE(new.heading,''), COALESCE(new.body,''));
END;

-- Session-digest FTS: the "digest lane" for recall (word + Vietnamese trigram).
-- rowid = session_digest.id; triggers keep both in sync on insert/delete/update.
CREATE VIRTUAL TABLE IF NOT EXISTS session_digest_fts USING fts5(digest_text);
CREATE VIRTUAL TABLE IF NOT EXISTS session_digest_fts_tri USING fts5(digest_text, tokenize='trigram');

CREATE TRIGGER IF NOT EXISTS session_digest_ai AFTER INSERT ON session_digest BEGIN
  INSERT INTO session_digest_fts(rowid, digest_text)     VALUES (new.id, COALESCE(new.digest_text, ''));
  INSERT INTO session_digest_fts_tri(rowid, digest_text) VALUES (new.id, COALESCE(new.digest_text, ''));
END;
CREATE TRIGGER IF NOT EXISTS session_digest_ad AFTER DELETE ON session_digest BEGIN
  DELETE FROM session_digest_fts     WHERE rowid = old.id;
  DELETE FROM session_digest_fts_tri WHERE rowid = old.id;
END;
CREATE TRIGGER IF NOT EXISTS session_digest_au AFTER UPDATE ON session_digest BEGIN
  DELETE FROM session_digest_fts     WHERE rowid = old.id;
  DELETE FROM session_digest_fts_tri WHERE rowid = old.id;
  INSERT INTO session_digest_fts(rowid, digest_text)     VALUES (new.id, COALESCE(new.digest_text, ''));
  INSERT INTO session_digest_fts_tri(rowid, digest_text) VALUES (new.id, COALESCE(new.digest_text, ''));
END;

CREATE VIRTUAL TABLE IF NOT EXISTS changelog_fts USING fts5(title, body);
CREATE TRIGGER IF NOT EXISTS changelog_ai AFTER INSERT ON changelog BEGIN
  INSERT INTO changelog_fts(rowid, title, body) VALUES (new.id, COALESCE(new.title,''), COALESCE(new.body,''));
END;
CREATE TRIGGER IF NOT EXISTS changelog_ad AFTER DELETE ON changelog BEGIN
  DELETE FROM changelog_fts WHERE rowid = old.id;
END;
CREATE TRIGGER IF NOT EXISTS changelog_au AFTER UPDATE ON changelog BEGIN
  DELETE FROM changelog_fts WHERE rowid = old.id;
  INSERT INTO changelog_fts(rowid, title, body) VALUES (new.id, COALESCE(new.title,''), COALESCE(new.body,''));
END;
`;

export type MemoryDB = Database.Database;

function hasColumn(db: MemoryDB, table: string, column: string): boolean {
  const rows = db.prepare(`PRAGMA table_info(${table})`).all() as { name: string }[];
  return rows.some((row) => row.name === column);
}

function hasTable(db: MemoryDB, table: string): boolean {
  return !!db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name=?").get(table);
}

function migrate(db: MemoryDB, fromVersion: number): void {
  let version = fromVersion;
  if (version < 2) {
    if (!hasColumn(db, "ingest_state", "parser_version")) {
      // Version 1 counted the trailing empty JSONL segment as a consumed line.
      // Mark old rows for one full, self-healing re-ingest under parser v2.
      db.exec("ALTER TABLE ingest_state ADD COLUMN parser_version INTEGER NOT NULL DEFAULT 1");
    }
    version = 2;
  }
  if (version < 3) {
    // v3 adds the artifact store tables. They are created by the SCHEMA exec
    // above (CREATE TABLE IF NOT EXISTS), so there is nothing to backfill.
    version = 3;
  }
  if (version < 4) {
    // v4 adds sessions.host (the machine that ingested the transcript) for
    // per-PC provenance. Existing rows predate host capture → mark 'unknown'
    // (we cannot reliably reconstruct which machine produced an old session).
    if (!hasColumn(db, "sessions", "host")) {
      db.exec("ALTER TABLE sessions ADD COLUMN host TEXT");
    }
    db.exec("UPDATE sessions SET host = 'unknown' WHERE host IS NULL");
    version = 4;
  }
  if (version < 5) {
    // v5 adds the session_digest table + its FTS lane. Both are created by the
    // SCHEMA/FTS exec above (CREATE ... IF NOT EXISTS); digests are built lazily
    // by scan + `memory digest --all`, so there is nothing to backfill here.
    version = 5;
  }
  if (version < 6) {
    // v6 adds sessions.origin ('local' | 'web') so recall can separate local
    // agent transcripts from captured web-chat. Every existing row is a local
    // agent session → the NOT NULL DEFAULT 'local' backfills them automatically.
    if (!hasColumn(db, "sessions", "origin")) {
      db.exec("ALTER TABLE sessions ADD COLUMN origin TEXT NOT NULL DEFAULT 'local'");
    }
    version = 6;
  }
  // v7–v9 only reshaped recall_savings, a table v11 removes entirely. They now
  // no-op unless a real old DB still carries the table (guarded), since v11 drops
  // it anyway — a fresh/synthetic DB never had it (it's no longer in SCHEMA).
  if (version < 7) {
    if (hasTable(db, "recall_savings")) {
      if (!hasColumn(db, "recall_savings", "query")) db.exec("ALTER TABLE recall_savings ADD COLUMN query TEXT");
      if (!hasColumn(db, "recall_savings", "hits")) db.exec("ALTER TABLE recall_savings ADD COLUMN hits INTEGER");
    }
    version = 7;
  }
  if (version < 8) {
    if (hasTable(db, "recall_savings") && !hasColumn(db, "recall_savings", "feature")) {
      db.exec("ALTER TABLE recall_savings ADD COLUMN feature TEXT NOT NULL DEFAULT 'recall'");
    }
    version = 8;
  }
  if (version < 9) {
    if (hasTable(db, "recall_savings")) {
      db.exec("UPDATE recall_savings SET feature='recall' WHERE feature IN ('search','show')");
    }
    version = 9;
  }
  if (version < 10) {
    // v10 added doc.rendered_hash (sha1 of the last render). VESTIGIAL since
    // 2026-07-17 — render (db → md) was removed under FILE WINS (the .md is the
    // source; the DB is a read-only search index). Kept for schema-version
    // continuity; no longer written or read.
    if (!hasColumn(db, "doc", "rendered_hash")) {
      db.exec("ALTER TABLE doc ADD COLUMN rendered_hash TEXT");
    }
    version = 10;
  }
  if (version < 11) {
    // v11 drops the recall_savings ledger — the "% token saved" it fed was a
    // counterfactual (baseline = whole matched sessions) that always read ~99.99%,
    // never a real saving. Recall/Digest themselves stay; only the fake meter goes.
    db.exec("DROP TABLE IF EXISTS recall_savings");
    version = 11;
  }
  if (version < 12) {
    // v12 (plan 12 step 4): messages_fts/_tri were STANDALONE fts5 tables, so
    // each kept its own verbatim copy of messages.content — two extra copies of
    // every message's text (~246MB measured, see plan 11 §1/plan 12 §0). Convert
    // to EXTERNAL CONTENT (content='messages', content_rowid='id'): the index
    // reads content from `messages` on demand instead of duplicating it. Drop +
    // recreate is required — `db.exec(FTS)` above already ran with the OLD
    // tables present (IF NOT EXISTS skipped it), so this migration explicitly
    // replaces them, then 'rebuild' repopulates the postings from `messages`.
    db.exec("DROP TRIGGER IF EXISTS messages_ai");
    db.exec("DROP TRIGGER IF EXISTS messages_ad");
    db.exec("DROP TRIGGER IF EXISTS messages_au");
    db.exec("DROP TABLE IF EXISTS messages_fts");
    db.exec("DROP TABLE IF EXISTS messages_fts_tri");
    db.exec(MESSAGES_FTS_SQL);
    db.exec("INSERT INTO messages_fts(messages_fts) VALUES('rebuild')");
    db.exec("INSERT INTO messages_fts_tri(messages_fts_tri) VALUES('rebuild')");
    version = 12;
  }
  if (version < 13) {
    // v13 adds sync_state (per-machine export watermark for delta bundles).
    // Created by the SCHEMA exec above (CREATE TABLE IF NOT EXISTS); an empty
    // table means "never exported" → the first delta export ships everything.
    version = 13;
  }
  if (version < 14) {
    // v14 adds merged_bundles (receiver-side dedup for delta Drive sync). Created
    // by the SCHEMA exec above (CREATE TABLE IF NOT EXISTS); empty = "merged
    // nothing yet" → the first sync merges every remote bundle it finds.
    version = 14;
  }
  if (version < 15) {
    // v15 adds sessions.project_pinned: when the user MERGES a discovered folder
    // into another project (UI "Merge"), project_root is repointed and pinned so the
    // next scan's COALESCE upsert can't revert it to cwd. Existing rows = 0 (not
    // user-merged); the NOT NULL DEFAULT 0 backfills them.
    if (!hasColumn(db, "sessions", "project_pinned")) {
      db.exec("ALTER TABLE sessions ADD COLUMN project_pinned INTEGER NOT NULL DEFAULT 0");
    }
    version = 15;
  }
  if (version < 16) {
    // v16: the TRIGRAM lane stops indexing tool dumps. `messages_fts_tri_data` measured **435.4 MB
    // = 42% of the whole DB**, double the original text — trigram over JSON/code dumps is nearly useless for
    // search yet extremely costly. The word lane (`messages_fts`) KEEPS indexing everything, so tool dumps
    // are still findable by keyword; `messages` is NOT touched (the source must be complete — plan/06 §6).
    //
    // The old trigger merged the 2 lanes in one BEGIN…END ⇒ the trigger set must be replaced outright, then the
    // postings rebuilt ONLY for rows with `tool_name IS NULL`. Uses 'delete-all' (valid with external
    // content) instead of 'rebuild' — 'rebuild' would reload EVERYTHING, exactly what we want to avoid.
    for (const t of ["messages_ai", "messages_ad", "messages_au", "messages_ai_tri", "messages_ad_tri", "messages_au_tri_del", "messages_au_tri_ins"]) {
      db.exec(`DROP TRIGGER IF EXISTS ${t}`);
    }
    db.exec(MESSAGES_FTS_SQL);
    db.exec("INSERT INTO messages_fts_tri(messages_fts_tri) VALUES('delete-all')");
    db.exec(
      "INSERT INTO messages_fts_tri(rowid, content) SELECT id, COALESCE(content, '') FROM messages WHERE tool_name IS NULL",
    );
    version = 16;
  }
  if (version < 17) {
    // v17 FIXES A BUG OF v16: the condition "tool_name IS NULL" does NOT catch `tool_result`.
    // The adapter only sets `tool_name` for `tool_use` (firstTool reads the assistant's tool name);
    // `[tool_result]` sits in the USER turn with `tool_name = NULL` (measured: 0/44,102 rows have
    // tool_name) ⇒ exactly the BIGGEST dumps still slipped into trigram. Measured after v16: trigram only dropped
    // 435→309 MB, with 46.9 MB of tool_result still inside.
    // Uses the SAME deterministic signal that `search.ts roleMatches()` uses: the prefix
    // '[tool_result]' (every message containing it STARTS with it — measured 44,102 = 44,102).
    for (const t of ["messages_ai_tri", "messages_ad_tri", "messages_au_tri_del", "messages_au_tri_ins"]) {
      db.exec(`DROP TRIGGER IF EXISTS ${t}`);
    }
    db.exec(MESSAGES_FTS_SQL);
    db.exec("INSERT INTO messages_fts_tri(messages_fts_tri) VALUES('delete-all')");
    db.exec(
      "INSERT INTO messages_fts_tri(rowid, content) SELECT id, COALESCE(content, '') FROM messages " +
        "WHERE tool_name IS NULL AND COALESCE(content, '') NOT LIKE '[tool_result]%'",
    );
    version = 17;
  }
  if (version < 18) {
    // v18 adds the graph_fitness table (code-graph fitness history). The table is created by the SCHEMA block
    // above with CREATE TABLE IF NOT EXISTS, and past history CANNOT be rebuilt
    // from the current code — so it deliberately does not backfill: the time series starts
    // from the next graph build. Inventing numbers for the past violates article 12.
    version = 18;
  }
  if (version < 19) {
    // v19 adds `attachment` + `attachment_link` (a message's attached files). Both are created by the
    // SCHEMA block above with CREATE TABLE IF NOT EXISTS.
    // NO backfill: the 52 attachment messages already ingested sit in messages.content in the form
    // "[file:<path>]" + content, and are STILL CORRECT — they are the full layer, searchable, readable.
    // Moving them to the new table would rewrite SOURCE data just to be tidier,
    // not worth it (article 3). The new table takes attachments FROM HERE ON.
    version = 19;
  }
  if (version < 20) {
    // v20 adds `sessions.pinned` — pin ONE SESSION so it floats to the top of `memory_context`.
    // A SEPARATE COLUMN, deliberately not borrowing `project_pinned`: that column carries another meaning and bears
    // load ("project_root merged by hand by the user ⇒ a later scan is FORBIDDEN to overwrite it", used in the ingest
    // upsert). Borrowing it would make pinning a session = also locking the project_root update path of
    // that session — a silent bug nobody sees until the scan stops updating.
    if (!hasColumn(db, "sessions", "pinned")) {
      db.exec("ALTER TABLE sessions ADD COLUMN pinned INTEGER NOT NULL DEFAULT 0");
    }
    version = 20;
  }
  if (version < 21) {
    // v21 REVERSES v16/v17 for the `tool_use` layer: it now HAS trigram (reason + measurements at MESSAGES_FTS_SQL).
    //
    // DELETE-ALL then reload EVERYTHING under the new policy, instead of "only adding the missing part".
    // Two reasons, the second is the decisive one:
    //  ① there is no CHEAP and SURE way to know whether a row already has postings — the
    //    `_docsize` table is an internal shadow table of FTS5, relying on it relies on an implementation detail;
    //  ② the real store is in a HALF-AND-HALF state nobody intended: `salvage.ts` ran
    //    'rebuild' (loads EVERYTHING, ignoring the trigger condition), so messages from before the last
    //    rescue have postings and later ones do not — measured 2026-08-12: months 5–7 covered 98–100%,
    //    month 8 only 8%. Loading-the-missing-part would KEEP every other existing skew; reloading
    //    everything brings the index to exactly one state derivable from the source (article 3).
    // Cost measured on a 1.9 GB copy: ~40 s load + ~20 s optimize, 0 model calls.
    //
    // This migration DOUBLES as the fix for the UPDATE trigger ordering bug (see MESSAGES_FTS_SQL): the two
    // triggers `_del`/`_ins` are replaced by ONE `messages_au_tri`. Rebuilding all postings
    // here is also exactly what cleans up the rows that fell out of trigram because of that bug — they cannot
    // be counted any cheaper, because an index keeps no trace of what it has lost.
    for (const t of ["messages_ai_tri", "messages_ad_tri", "messages_au_tri_del", "messages_au_tri_ins", "messages_au_tri"]) {
      db.exec(`DROP TRIGGER IF EXISTS ${t}`);
    }
    db.exec(MESSAGES_FTS_SQL);
    db.exec("INSERT INTO messages_fts_tri(messages_fts_tri) VALUES('delete-all')");
    db.exec(
      "INSERT INTO messages_fts_tri(rowid, content) SELECT id, COALESCE(content, '') FROM messages " +
        "WHERE COALESCE(content, '') NOT LIKE '[tool_result]%'",
    );
    // Merge segments now: skip this step and the first query after the migration must read very
    // many loose segments — the user meets an unusually slow search without understanding why.
    db.exec("INSERT INTO messages_fts_tri(messages_fts_tri) VALUES('optimize')");
    version = 21;
  }
  if (version < 22) {
    // v22 REVERSES v17: the trigram lane takes `tool_result` BACK.
    //
    // v17 cut it to save disk (trigram 435 -> 309 MB). But that layer turned out to be the WEAKEST
    // layer of recall while taking ~31% of the store, and it had only TWO streams left (word + vector) —
    // and the "number of streams -> recall" relation is monotonic and has been measured many times (plan/17 §3c).
    //
    // A/B measured on a COPY before doing it (constitution article 15), 108-label corpus, hybrid, --no-rerank:
    //   tool_result  @1 0% -> 12% · @10 20% -> 28% · MRR 0.060 -> 0.167  (+178%)
    //   prose        UNCHANGED (26/41/47/59 · 0.349 -> 0.350)
    //   tool_use     MRR 0.152 -> 0.171
    //   keyword      MRR 0.250 -> 0.201  <- DROPPED, right at the noise threshold of n=23
    //   strict total MRR 0.214 -> 0.233 · equivalent 0.435 -> 0.451  (both measures UP)
    // Cost: store 2,042 -> 2,304 MB (+262 MB) · query 1,333 -> 1,645 ms (+23%).
    // The "no layer drops" gate FAILED on keyword ⇒ **user settled** this trade-off (article 12), because
    // the gain on the weakest layer far exceeds noise while the loss does not.
    //
    // Only LOAD the missing part, NOT 'rebuild': rebuild reloads everything (~200 MB of wasted work).
    for (const t of ["messages_ai_tri", "messages_ad_tri", "messages_au_tri"]) {
      db.exec(`DROP TRIGGER IF EXISTS ${t}`);
    }
    db.exec(MESSAGES_FTS_SQL);
    db.exec(
      "INSERT INTO messages_fts_tri(rowid, content) SELECT id, COALESCE(content, '') FROM messages " +
        "WHERE COALESCE(content, '') LIKE '[tool_result]%'",
    );
    // Merge segments now: loading 89k rows in one go spawns very many loose segments; left alone, the
    // first search is unusually slow without anyone understanding why (same lesson as v21).
    db.exec("INSERT INTO messages_fts_tri(messages_fts_tri) VALUES('optimize')");
    version = 22;
  }
  if (version < 23) {
    // v23: the `vec_shipped` register. SEEDED with every vector CURRENTLY present (main rows only, rowid < 2^40 — secondary
    // windows go with their message): assumes the shared store was complete up to the upgrade day. That assumption is WRONG for
    // the part that had leaked before — so the first `memory vectors-catchup` round after the upgrade is a mandatory
    // acceptance step (it detects gaps by rebuilding the channel, not trusting the register). Without seeding, the first
    // sync round would carry ALL ~290k vectors again (~900 MB) — a block of junk in the true sense.
    db.exec("CREATE TABLE IF NOT EXISTS vec_shipped (message_id INTEGER PRIMARY KEY)");
    const hasVec = db.prepare(Q.hasVecRowidsTable).get();
    if (hasVec) {
      db.exec("INSERT OR IGNORE INTO vec_shipped (message_id) SELECT rowid FROM vec_chunks_rowids WHERE rowid < 1099511627776");
    }
    version = 23;
  }
  if (version < 24) {
    // v24 (2026-08-28): the ACCOUNT of a web session.
    //
    // Why a COLUMN is needed rather than inferring from elsewhere: conversations live per ACCOUNT, but all
    // accounts of the same platform pour into one `source` (`claude-web`). Before v24 the store
    // had NO dimension telling them apart ⇒ showing a checkbox per account showed a box that filters
    // nothing — exactly the "checkbox lying about itself" the user caught on 2026-08-28.
    //
    // **DELIBERATELY left NULL for old sessions, NO guessing.** Inferring "probably main" would mislabel every
    // conversation pulled from a secondary account, and that kind of error can never be detected again (article 12).
    // The display surface shows NULL as "(unknown)" — a readable truth, better than a silent guess.
    // Idempotent: a FRESHLY built store already has the column from the DDL; forcing the version back and migrating again (the
    // `db-migrate-vecshipped` gate does exactly that) with a blind ALTER gives `SQLITE_ERROR duplicate column`
    // — caught on 2026-08-28 on the very first round, thanks to the old gate running PAST v24 instead of stopping at v23.
    const hasAccount = (db.prepare("PRAGMA table_info(sessions)").all() as { name: string }[]).some((c) => c.name === "account");
    if (!hasAccount) db.exec("ALTER TABLE sessions ADD COLUMN account TEXT");
    db.exec("CREATE INDEX IF NOT EXISTS idx_sessions_account ON sessions(account)");
    version = 24;
  }
  if (version < 25) {
    // v25 (2026-08-28, the same day): old WEB sessions (account NULL) ⇒ 'main'.
    //
    // v24 deliberately left NULL "no guessing". Re-measured against the register, this is NOT a guess: before v24 the only
    // slot that EVER logged in successfully was `main` — every secondary slot with a record is `ok:false`
    // (`claude#2`), and the first secondary slot that logged in (`claude#3`) appeared AFTER v24 had already
    // stamped every new ingest. NULL messages can therefore only have been pulled by `main`. Leaving NULL would make
    // the tree spawn an "(unknown)" row repeating its parent's number — a row that names nobody says nothing.
    // LOCAL sources are not touched: they have no notion of an account, NULL is correct.
    db.exec("UPDATE sessions SET account='main' WHERE COALESCE(origin,'local')='web' AND account IS NULL");
    version = 25;
  }
  if (version < 26) {
    // v26 (2026-09-23): folder mirror (plan/24 §9). Two NEW tables, no existing table touched.
    //
    // **Deliberately seeds NOTHING.** The `vec_shipped` register in v23 had to be seeded because without it the first sync round
    // would carry ~290k vectors again; here it is the opposite — seeding `base` with today's state would declare that
    // the two machines HAD matched on every file, which has never been true (this layer has never run).
    // Declaring a meeting point at random would make the §9.3 classification read every real difference as "the other side
    // edited" and apply it on its own — exactly what the review queue was born to block. No `base` ⇒ `§9.4` item 4
    // treats it as BLOCK-and-ask, i.e. the first meeting passes before human eyes. That is the CORRECT outcome.
    db.exec(
      "CREATE TABLE IF NOT EXISTS peer_file_state (" +
        "peer_id TEXT NOT NULL, area TEXT NOT NULL, rel TEXT NOT NULL, " +
        "base_hash TEXT, base_body BLOB, updated_at TEXT, PRIMARY KEY (peer_id, area, rel))",
    );
    db.exec(
      "CREATE TABLE IF NOT EXISTS peer_file_queue (" +
        "id INTEGER PRIMARY KEY AUTOINCREMENT, peer_id TEXT NOT NULL, area TEXT NOT NULL, rel TEXT NOT NULL, " +
        "verdict TEXT NOT NULL, their_hash TEXT, their_body BLOB, mine_hash TEXT, merged_body BLOB, " +
        "created_at TEXT, UNIQUE (peer_id, area, rel))",
    );
    version = 26;
  }
  if (version < 27) {
    // v27 (2026-09-25): "Later" is a decision to KEEP, not a row to delete.
    //
    // Before, `dismiss` = DELETE. The `pending` declaration of `mfiles` (3.5.8) reads from this very table,
    // so deleting the row makes the other machine stop seeing us as "holding" it and resend it on the next round — with a standing
    // link that is 30 seconds, so the card came back a while after the click. This column keeps the row
    // (the other machine stops sending) but hides it from the front; the other machine changes the content ⇒ the upsert clears this mark
    // ⇒ asks again — exactly what "later" means: ask again when there is SOMETHING NEW, not every half minute.
    //
    // ALTER with a check: a FRESHLY built store already has the column from `SCHEMA`; adding it again gives "duplicate column".
    const cols = db.prepare("PRAGMA table_info(peer_file_queue)").all() as Array<{ name: string }>;
    if (!cols.some((c) => c.name === "dismissed_at")) {
      db.exec("ALTER TABLE peer_file_queue ADD COLUMN dismissed_at TEXT");
    }
    version = 27;
  }
  if (version < 28) {
    // v28 (2026-10-26): a web session's host is "web" - the web is its origin, no machine is (plan/24 §14). Measured that day:
    // the machine that read an export or ran scan-web stamped its own name, the merge never updates a host, and two stores
    // disagreed on 102 chatgpt-web sessions.
    db.exec("UPDATE sessions SET host = 'web' WHERE origin = 'web' AND (host IS NULL OR host <> 'web')");
    version = 28;
  }
  if (version < 29) {
    // v29 (2026-12-03): training_file first shipped by a message-window mark, which waits behind the embed frontier (measured
    // that day: 4,575 messages unembedded, so a delta never reached the labels). Its rows are copies of the files still on disk
    // and the table lived on one machine for one sync: the old shape goes, the next sync stores the files again.
    if (hasColumn(db, "training_file", "msg_mark")) {
      db.exec("DROP TABLE training_file");
      db.exec(SCHEMA);
    }
    version = 29;
  }
  if (version < 30) {
    // v30 (2026-12-03): the merged ledger remembers what a block held that the merging build could not read. Measured that day:
    // a 4.23.0 daemon merged a block carrying training_file_ship, dropped it, recorded the block merged - after the upgrade
    // 4.24.0 never read it again and the labels never arrived. A build that reads one of those tables merges the block again.
    if (!hasColumn(db, "merged_bundles", "unread")) db.exec("ALTER TABLE merged_bundles ADD COLUMN unread TEXT");
    version = 30;
  }
  db.prepare("UPDATE schema_version SET version=?").run(version);
}

/** Re-resolve the data dir NOW (reads the pointer fresh) so a long-lived process
 *  — e.g. the `zemory ui` server — picks up a `memory relocate` without a restart. */
export function currentMemoryDir(): string {
  return ENV_DB ? dirname(ENV_DB) : resolveMemoryDir();
}

/** The Global Memory STORE root — global_memory.db, channel/, files/ (plan/25 §1).
 *  This is the folder that reaches the second machine; `currentMemoryDir()` is the one
 *  that stays put. They are the SAME folder until a `memoryRoot` pointer says otherwise. */
export function currentStoreRoot(): string {
  return ENV_DB ? dirname(ENV_DB) : resolveStoreRoot();
}

/** Same, for the DB file itself. Prefer this over the `MEMORY_DB` const as a
 *  default everywhere — the const freezes the location at process start. */
export function currentMemoryDb(): string {
  return ENV_DB || join(resolveStoreRoot(), "global_memory.db");
}

/** Open (creating if needed) the global memory DB with schema applied. Defaults to
 *  the freshly-resolved path so relocation is honoured mid-process. */
export function openMemory(dbPath: string = currentMemoryDb()): MemoryDB {
  const dbDir = dirname(dbPath);
  if (!existsSync(dbDir)) mkdirSync(dbDir, { recursive: true });
  const db = new Database(dbPath);
  db.pragma("journal_mode = WAL"); // many readers, single writer
  // FULL, not NORMAL — changed after the DB breakage of 2026-08-03, and MEASURED, not guessed.
  //
  // Evidence of that breakage: the FTS5 shadow tree pointed at pages BEYOND `page_count` — pages that were
  // referenced but **never reached disk**. That is the signature of LOST WRITES, not of write
  // contention (contention gives logical skew, it cannot create a pointer past the end of the file). A
  // reproduction was built that hard-kills the process while FTS5 is merging: **0/8 rounds broken** — so a kill
  // is NOT the cause. The remaining suspect is lost writes at the OS/disk level; this machine is a laptop and
  // the Windows log has "entering sleep — Sleep Reason: Battery".
  //
  // With WAL, `NORMAL` does not fsync at every commit; `FULL` does. The cost MEASURED on the repo's own
  // per-message load (200 transactions × 20 messages, with the FTS trigger): **12.3ms → 13.0ms per round,
  // 5% more expensive**. In exchange for not losing writes when the machine sleeps/runs out of battery, that is very cheap.
  db.pragma("synchronous = FULL");
  db.pragma("foreign_keys = ON");
  db.pragma("busy_timeout = 5000");
  db.exec(SCHEMA);
  db.exec(FTS);
  const row = db.prepare("SELECT version FROM schema_version LIMIT 1").get() as
    | { version: number }
    | undefined;
  if (!row) db.prepare("INSERT INTO schema_version (version) VALUES (?)").run(SCHEMA_VERSION);
  else if (row.version < SCHEMA_VERSION) migrate(db, row.version);
  // The host index lives here, not in SCHEMA, because on a pre-v4 DB the column
  // does not exist yet when SCHEMA runs; by now it does (CREATE TABLE or migrate).
  db.exec("CREATE INDEX IF NOT EXISTS idx_sessions_host ON sessions(host)");
  // origin (v6) may be added by migrate on a pre-v6 DB → build its index once the column exists.
  db.exec("CREATE INDEX IF NOT EXISTS idx_sessions_origin ON sessions(origin)");
  return db;
}
