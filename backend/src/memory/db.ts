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
-- v23 (2026-08-27): SỔ vector ĐÃ CHỞ lên kho chung — per-máy, KHÔNG đi theo bundle (như sync_state).
-- Vì sao: delta chỉ chở vector của tin id > watermark; tin đã lên kênh rồi mới được nhúng thì
-- không còn chuyến nào chở nó ⇒ diễn tập phục hồi 27/08 đo thiếu 16.405 vector (HP điều 16).
-- Mỗi lượt đẩy: vector có ở kho mà CHƯA có trong sổ ⇒ chở kèm (đường vectorCatchUpIds sẵn có).
CREATE TABLE IF NOT EXISTS vec_shipped (message_id INTEGER PRIMARY KEY);

-- v26 (2026-09-23): MIRROR THƯ MỤC qua kênh máy-tới-máy (plan/24 §9).
-- Bảng peer_file_state giữ MỐC "base" = bản hai máy gặp nhau lần gần nhất. Không có mốc thì
-- không phân biệt được "bên kia sửa" với "mình xoá" (§9.3) — mọi hệ đồng bộ nghiêm túc đều
-- lưu nó. Lưu HASH cho mọi file; lưu thêm NỘI DUNG chỉ cho file CHỮ dưới ngưỡng, vì hợp nhất
-- theo đoạn (§9.4) cần bản base thật chứ không chỉ chữ ký.
-- (Không dùng dấu backtick trong khối này: SCHEMA là một template literal, backtick đóng chuỗi.)
CREATE TABLE IF NOT EXISTS peer_file_state (
  peer_id    TEXT NOT NULL,
  area       TEXT NOT NULL,
  rel        TEXT NOT NULL,
  base_hash  TEXT,
  base_body  BLOB,              -- NULL = nhị phân hoặc quá ngưỡng ⇒ rơi về chọn-cả-file (§9.5)
  updated_at TEXT,
  PRIMARY KEY (peer_id, area, rel)
);
-- Hàng đợi DUYỆT. User chốt: thay đổi từ máy kia KHÔNG tự áp, phải confirm (§9.3).
-- Một (máy, mục, đường) chỉ có MỘT dòng chờ — lượt sau ghi đè dòng cũ, vì thứ đáng duyệt
-- luôn là bản MỚI NHẤT bên kia đang có, không phải một chồng lịch sử.
CREATE TABLE IF NOT EXISTS peer_file_queue (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  peer_id     TEXT NOT NULL,
  area        TEXT NOT NULL,
  rel         TEXT NOT NULL,
  verdict     TEXT NOT NULL,    -- 'take' (chỉ bên kia sửa) | 'merge' (gộp được) | 'block' (trùng đoạn)
  their_hash  TEXT,
  their_body  BLOB,
  mine_hash   TEXT,
  merged_body BLOB,             -- kết quả hợp nhất, chỉ có khi verdict='merge'
  created_at  TEXT,
  dismissed_at TEXT,            -- v27 "để sau": GIỮ dòng để máy kia thôi gửi lại, chỉ ẩn khỏi mặt trước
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
  account       TEXT,               -- v24: KHE TÀI KHOẢN của nguồn web ('main','2',…). NULL = phiên cũ hoặc nguồn local; bề mặt đọc là "(không rõ)", KHÔNG đoán thành 'main'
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

-- Lịch sử fitness của code-graph, một hàng mỗi lần graph được DỰNG LẠI THẬT (chữ ký
-- nguồn đổi) — không phải mỗi lần đọc. Vì sao cần: graphFitness vốn chỉ là ảnh chụp
-- đạt/không-đạt, mà thứ báo hiệu thoái hoá là XU HƯỚNG chứ không phải một điểm số lẻ
-- (đọc "Graph Engineering" §VII.D 2026-07-27: "một cú tăng đột ngột số node cô lập
-- báo hiệu hồi quy"). Đây là trạng thái BỀN VỮNG thật, KHÔNG phải lớp dẫn xuất: không
-- thể dựng lại fitness của hôm qua từ code hôm nay, nên nó không rơi vào điều 3.
-- Tất cả đo tất định từ graph, 0 LLM (điều 6 · 12).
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

-- FILE ĐÍNH KÈM của một message. Tách khỏi messages vì ba lý do đo được:
--   ① Nội dung nhị phân KHÔNG được vào messages.content — cột đó nuôi FTS5, nhét blob
--      vào là thổi index lên mà không tìm được gì (bài học v16/v17: trigram nuốt tool-dump
--      làm DB phình 435 MB).
--   ② Một file bị đọc lại nhiều lần trong cùng phiên = MỘT nội dung. Dedup theo sha256
--      để không lưu 20 bản của cùng một file.
--   ③ Đính kèm là dữ liệu NGUỒN (đến từ transcript), không phải lớp dẫn xuất — nên nó
--      không rơi vào điều 3 "vứt đi dựng lại được".
--
-- BA HẠNG kind, có chủ ý — quyết định lưu-hay-không phải TƯỜNG MINH, không lặng lẽ:
--   · 'text' — file văn bản, nội dung nằm ở content (đã redact secret, điều 7).
--   · 'blob' — nhị phân, nằm ở blob.
--   · 'ref'  — CHỈ ghi nhận "từng có file này, ở đường dẫn này", KHÔNG lưu nội dung.
--              Dùng khi file vượt ngưỡng. Thà biết nó từng tồn tại còn hơn im lặng bỏ qua.
--
-- Đo trên corpus thật 2026-07-28 (105 transcript, 5.456 attachment): p99 = 1,6 KB,
-- max 12 KB, tổng 0,2 MB, **0 file nhị phân**. Tức hôm nay mọi thứ rơi vào 'text'.
-- Đường 'blob'/'ref' dựng sẵn cho ảnh dán từ claude.ai/Desktop — CHƯA có dữ liệu thật
-- để kiểm, nên chưa nối vào bundle sync (xem 05_TODO: L3 chờ user chốt chính sách).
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
-- Dedup NỘI DUNG: cùng sha256 thì chỉ giữ một bản; các message khác trỏ tới qua
-- attachment_link. Không đặt UNIQUE trên chính bảng vì một nội dung có thể xuất hiện
-- ở nhiều phiên với tên khác nhau.
CREATE UNIQUE INDEX IF NOT EXISTS attachment_sha ON attachment(sha256);

-- Nối nhiều-nhiều: message ↔ attachment. Một file đọc lại 20 lần = 1 hàng attachment
-- + 20 hàng ở đây, thay vì 20 bản sao nội dung.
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

-- LANE TRIGRAM INDEX CẢ tool_use, CHỈ LOẠI tool_result (v21, 2026-08-12).
--
-- ĐẢO vế "không index tool-dump" của v16/v17. Vế đó chọn bằng số DUNG LƯỢNG mà KHÔNG ai đo
-- phần chất lượng mất — đúng lỗi HP điều 15 sinh ra để chặn. Đo A/B/C trên bản sao kho thật
-- (68 nhãn, cùng lệnh, chỉ khác trigram của tool_use):
--   trigram 0%   → tool_use @10 14% · MRR 0,046 | keyword @10 42% | hybrid MRR 0,263
--   trigram 78%  → tool_use @10 21% · MRR 0,116 | keyword @10 50% | hybrid MRR 0,290
--   trigram 100% → tool_use @10 21% · MRR 0,080 | keyword @10 50% | hybrid MRR 0,276
-- Gỡ lane này đi thì tool_use mất 60% MRR, và lớp keyword — không ai ngờ — sập 8 điểm@10.
-- Tức tool-dump trong trigram ĐANG trả tiền nuôi thân. Giá: +167 MB trên kho 1,9 GB.
--
-- Lớp tool_result GIỮ NGUYÊN loại trừ: nó là phần dump TO NHẤT (46,9 MB hồi v17) và đã có sẵn
-- HAI luồng (word + vector 99,8%), nên thêm luồng thứ ba là trả đĩa cho thứ chưa đo là thiếu.
--
-- Vẫn đúng mô hình "1 lớp đầy + 1 lớp lọc": messages giữ NGUYÊN VẸN (nguồn, plan/06 §6),
-- chỉ lớp DẪN XUẤT lọc bớt. Tiêu chí vẫn là NGỮ NGHĨA (tiền tố '[tool_result]'), không phải
-- ngưỡng số ma.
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
-- UPDATE: MỘT trigger, hai câu lệnh CÓ ĐIỀU KIỆN — gỡ theo giá trị CŨ rồi thêm theo giá trị MỚI.
--
-- 🔴 SỬA LỖI THẬT (2026-08-12). Bản cũ tách thành hai trigger (_del + _ins) với lý do
-- "hàng có thể ĐỔI PHÍA". Lý do đúng, cách làm SAI: SQLite KHÔNG bảo đảm thứ tự nổ giữa
-- nhiều trigger cùng loại trên cùng bảng. Khi CẢ HAI điều kiện cùng đúng — tin văn xuôi bị
-- sửa nội dung, ca xảy ra mỗi lần redact() chạy — thì _ins có thể nổ TRƯỚC _del, thành
-- "thêm rồi xoá" ⇒ posting biến mất hoàn toàn. Đo được: UPDATE một hàng prose xong thì
-- bảng _docsize RỖNG, tin đó rơi khỏi trigram vĩnh viễn mà không lệnh nào báo.
-- Bộ test cũ mù ca này vì mọi ca của nó đều ĐỔI PHÍA (chỉ một trigger nổ, thứ tự vô nghĩa).
--
-- Thứ tự các câu lệnh TRONG một thân trigger thì SQLite bảo đảm, nên gộp lại là cách đúng.
-- Dùng INSERT … SELECT … WHERE để mỗi câu tự mang điều kiện riêng (thân trigger không có IF).
-- Lane word ở trên vốn đã là một trigger hai câu — nay hai lane cùng một khuôn.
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
    // into another project (UI "Gộp"), project_root is repointed and pinned so the
    // next scan's COALESCE upsert can't revert it to cwd. Existing rows = 0 (not
    // user-merged); the NOT NULL DEFAULT 0 backfills them.
    if (!hasColumn(db, "sessions", "project_pinned")) {
      db.exec("ALTER TABLE sessions ADD COLUMN project_pinned INTEGER NOT NULL DEFAULT 0");
    }
    version = 15;
  }
  if (version < 16) {
    // v16: lane TRIGRAM thôi index tool-dump. `messages_fts_tri_data` đo được **435,4 MB
    // = 42% cả DB**, gấp đôi text gốc — trigram trên JSON/code dump gần như vô dụng cho
    // tìm kiếm mà cực tốn. Lane word (`messages_fts`) GIỮ NGUYÊN index tất cả nên tool-dump
    // vẫn tìm được bằng từ khoá; `messages` KHÔNG đụng tới (nguồn phải đầy — plan/06 §6).
    //
    // Trigger cũ gộp 2 lane trong một BEGIN…END ⇒ phải thay hẳn bộ trigger, rồi dựng lại
    // postings CHỈ cho hàng `tool_name IS NULL`. Dùng 'delete-all' (hợp lệ với external
    // content) thay vì 'rebuild' — 'rebuild' sẽ nạp lại TOÀN BỘ, đúng thứ đang muốn tránh.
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
    // v17 VÁ LỖI CỦA v16: điều kiện "tool_name IS NULL" KHÔNG bắt được `tool_result`.
    // Adapter chỉ set `tool_name` cho `tool_use` (firstTool đọc tên tool của assistant);
    // còn `[tool_result]` nằm trong LƯỢT USER và `tool_name = NULL` (đo: 0/44.102 hàng có
    // tool_name) ⇒ đúng phần dump TO NHẤT vẫn lọt vào trigram. Đo sau v16: trigram mới giảm
    // 435→309 MB, còn 46,9 MB tool_result nằm trong đó.
    // Dùng CÙNG dấu hiệu tất định mà `search.ts roleMatches()` đang dùng: tiền tố
    // '[tool_result]' (mọi tin chứa nó đều BẮT ĐẦU bằng nó — đo 44.102 = 44.102).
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
    // v18 thêm bảng graph_fitness (lịch sử fitness code-graph). Bảng do khối SCHEMA
    // ở trên tạo bằng CREATE TABLE IF NOT EXISTS, và lịch sử quá khứ thì KHÔNG dựng
    // lại được từ code hiện tại — nên cố tình không backfill: chuỗi thời gian bắt
    // đầu từ lần dựng graph kế tiếp. Bịa số cho quá khứ là vi phạm điều 12.
    version = 18;
  }
  if (version < 19) {
    // v19 thêm `attachment` + `attachment_link` (file đính kèm của message). Cả hai do
    // khối SCHEMA ở trên tạo bằng CREATE TABLE IF NOT EXISTS.
    // KHÔNG backfill: 52 tin đính kèm đã ingest đang nằm ở messages.content dạng
    // "[file:<đường dẫn>]" + nội dung, và VẪN ĐÚNG — chúng là lớp full, tìm được, đọc
    // được. Chuyển chúng sang bảng mới là viết lại dữ liệu NGUỒN chỉ để gọn gàng hơn,
    // không đáng (điều 3). Bảng mới nhận đính kèm TỪ ĐÂY VỀ SAU.
    version = 19;
  }
  if (version < 20) {
    // v20 thêm `sessions.pinned` — ghim MỘT PHIÊN để nó nổi lên đầu `memory_context`.
    // CỘT RIÊNG, cố ý không mượn `project_pinned`: cột đó đang gánh nghĩa khác và chịu
    // lực ("project_root do user gộp tay ⇒ scan sau CẤM ghi đè", dùng trong upsert của
    // ingest). Mượn nó thì ghim một phiên = khoá luôn đường cập nhật project_root của
    // phiên đó — một lỗi âm thầm, không ai thấy cho tới lúc scan không cập nhật nữa.
    if (!hasColumn(db, "sessions", "pinned")) {
      db.exec("ALTER TABLE sessions ADD COLUMN pinned INTEGER NOT NULL DEFAULT 0");
    }
    version = 20;
  }
  if (version < 21) {
    // v21 ĐẢO v16/v17 cho lớp `tool_use`: nay CÓ trigram (lý do + số đo ở MESSAGES_FTS_SQL).
    //
    // DELETE-ALL rồi nạp lại TOÀN BỘ theo chính sách mới, thay vì "chỉ thêm phần thiếu".
    // Hai lý do, cái thứ hai mới là cái quyết định:
    //  ① không có cách RẺ và CHẮC nào để biết một hàng đã có posting hay chưa — bảng
    //    `_docsize` là bảng bóng nội bộ của FTS5, dựa vào nó là dựa vào chi tiết cài đặt;
    //  ② kho thật đang ở trạng thái NỬA VỜI mà không ai cố ý tạo ra: `salvage.ts` chạy
    //    'rebuild' (nạp TẤT CẢ, bỏ qua điều kiện trigger) nên tin có trước lần cứu hộ
    //    cuối thì có posting, tin sau thì không — đo 2026-08-12: tháng 5–7 phủ 98–100%,
    //    tháng 8 chỉ 8%. Nạp-phần-thiếu sẽ GIỮ NGUYÊN mọi lệch lạc khác đang có; nạp lại
    //    tất cả đưa chỉ mục về đúng một trạng thái suy ra được từ nguồn (điều 3).
    // Giá đo trên bản sao 1,9 GB: ~40 s nạp + ~20 s optimize, 0 lời gọi model.
    //
    // Migration này KIÊM luôn bản vá lỗi thứ tự trigger UPDATE (xem MESSAGES_FTS_SQL): hai
    // trigger `_del`/`_ins` bị thay bằng MỘT `messages_au_tri`. Dựng lại toàn bộ postings ở
    // đây cũng chính là thứ dọn sạch những hàng đã rơi khỏi trigram vì lỗi đó — chúng không
    // đếm được bằng cách nào rẻ hơn, vì index không lưu dấu vết của thứ nó đã đánh mất.
    for (const t of ["messages_ai_tri", "messages_ad_tri", "messages_au_tri_del", "messages_au_tri_ins", "messages_au_tri"]) {
      db.exec(`DROP TRIGGER IF EXISTS ${t}`);
    }
    db.exec(MESSAGES_FTS_SQL);
    db.exec("INSERT INTO messages_fts_tri(messages_fts_tri) VALUES('delete-all')");
    db.exec(
      "INSERT INTO messages_fts_tri(rowid, content) SELECT id, COALESCE(content, '') FROM messages " +
        "WHERE COALESCE(content, '') NOT LIKE '[tool_result]%'",
    );
    // Gộp segment ngay: bỏ qua bước này thì truy vấn đầu tiên sau migration phải đọc rất
    // nhiều segment rời — người dùng gặp một lượt tìm chậm bất thường mà không hiểu vì sao.
    db.exec("INSERT INTO messages_fts_tri(messages_fts_tri) VALUES('optimize')");
    version = 21;
  }
  if (version < 22) {
    // v22 ĐẢO v17: lane trigram nhận LẠI `tool_result`.
    //
    // v17 cắt nó để tiết kiệm đĩa (trigram 435 -> 309 MB). Nhưng lớp đó hoá ra là lớp YẾU
    // NHẤT của recall trong khi chiếm ~31% kho, và nó chỉ còn HAI luồng (word + vector) —
    // mà quan hệ "số luồng -> recall" là đơn điệu và đã đo nhiều lần (plan/17 §3c).
    //
    // Đo A/B trên BẢN SAO trước khi làm (HP điều 15), corpus 108 nhãn, hybrid, --no-rerank:
    //   tool_result  @1 0% -> 12% · @10 20% -> 28% · MRR 0,060 -> 0,167  (+178%)
    //   prose        y NGUYÊN (26/41/47/59 · 0,349 -> 0,350)
    //   tool_use     MRR 0,152 -> 0,171
    //   keyword      MRR 0,250 -> 0,201  <- TỤT, nằm đúng ngưỡng nhiễu của n=23
    //   tổng nghiêm  MRR 0,214 -> 0,233 · tương đương 0,435 -> 0,451  (cả hai thước LÊN)
    // Giá: kho 2.042 -> 2.304 MB (+262 MB) · truy vấn 1.333 -> 1.645 ms (+23%).
    // Cổng "không lớp nào tụt" TRƯỢT ở keyword ⇒ **user chốt** đánh đổi này (điều 12), vì
    // phần được ở lớp yếu nhất vượt xa nhiễu còn phần mất thì không.
    //
    // Chỉ NẠP BÙ phần thiếu, KHÔNG 'rebuild': rebuild nạp lại toàn bộ (~200 MB công vô ích).
    for (const t of ["messages_ai_tri", "messages_ad_tri", "messages_au_tri"]) {
      db.exec(`DROP TRIGGER IF EXISTS ${t}`);
    }
    db.exec(MESSAGES_FTS_SQL);
    db.exec(
      "INSERT INTO messages_fts_tri(rowid, content) SELECT id, COALESCE(content, '') FROM messages " +
        "WHERE COALESCE(content, '') LIKE '[tool_result]%'",
    );
    // Gộp segment ngay: nạp một phát 89k hàng đẻ rất nhiều segment rời, để nguyên thì lượt
    // tìm đầu tiên chậm bất thường mà không ai hiểu vì sao (cùng bài học v21).
    db.exec("INSERT INTO messages_fts_tri(messages_fts_tri) VALUES('optimize')");
    version = 22;
  }
  if (version < 23) {
    // v23: sổ `vec_shipped`. GIEO bằng mọi vector ĐANG CÓ (chỉ hàng chính, rowid < 2^40 — cửa sổ
    // phụ đi theo tin của nó): giả định kho chung đã đủ tới hôm nâng cấp. Giả định đó SAI cho
    // phần đã rò trước đó — vì thế lượt `memory vectors-catchup` đầu tiên sau nâng cấp là bước
    // nghiệm thu bắt buộc (nó dò thiếu bằng cách dựng lại kênh, không tin sổ). Không gieo thì lượt
    // sync đầu chở lại TOÀN BỘ ~290k vector (~900 MB) — một khối rác đúng nghĩa.
    db.exec("CREATE TABLE IF NOT EXISTS vec_shipped (message_id INTEGER PRIMARY KEY)");
    const hasVec = db.prepare(Q.hasVecRowidsTable).get();
    if (hasVec) {
      db.exec("INSERT OR IGNORE INTO vec_shipped (message_id) SELECT rowid FROM vec_chunks_rowids WHERE rowid < 1099511627776");
    }
    version = 23;
  }
  if (version < 24) {
    // v24 (2026-08-28): TÀI KHOẢN của phiên web.
    //
    // Vì sao cần một CỘT chứ không suy từ chỗ khác: hội thoại nằm theo TÀI KHOẢN, nhưng mọi
    // tài khoản của cùng một nền đổ chung vào một `source` (`claude-web`). Trước v24 kho
    // KHÔNG có chiều nào phân biệt chúng ⇒ bày ô tick theo tài khoản là bày một ô không lọc
    // được gì — đúng thứ "ô tick nói sai về chính nó" mà user bắt 2026-08-28.
    //
    // **CỐ Ý để NULL cho phiên cũ, KHÔNG đoán.** Suy "chắc là main" thì gán sai cho mọi hội
    // thoại đã kéo từ tài khoản phụ, mà sai kiểu đó thì không ai phát hiện được nữa (điều 12).
    // Bề mặt hiển thị NULL là "(không rõ)" — một sự thật đọc được, hơn một phỏng đoán im lặng.
    // Idempotent: kho dựng MỚI đã có cột từ DDL; ép version lùi rồi migrate lại (cổng
    // `db-migrate-vecshipped` làm đúng thế) mà ALTER mù là `SQLITE_ERROR duplicate column`
    // — bắt được 2026-08-28 ngay lượt đầu, nhờ cổng cũ chạy QUA v24 chứ không dừng ở v23.
    const hasAccount = (db.prepare("PRAGMA table_info(sessions)").all() as { name: string }[]).some((c) => c.name === "account");
    if (!hasAccount) db.exec("ALTER TABLE sessions ADD COLUMN account TEXT");
    db.exec("CREATE INDEX IF NOT EXISTS idx_sessions_account ON sessions(account)");
    version = 24;
  }
  if (version < 25) {
    // v25 (2026-08-28, cùng ngày): phiên WEB cũ (account NULL) ⇒ 'main'.
    //
    // v24 cố ý để NULL "không đoán". Đo lại trên sổ thì đây KHÔNG phải đoán: trước v24 khe
    // duy nhất từng đăng nhập ĐƯỢC là `main` — mọi khe phụ có bản ghi đều `ok:false`
    // (`claude#2`), và khe phụ đầu tiên đăng nhập được (`claude#3`) xuất hiện SAU khi v24 đã
    // đóng dấu mọi lượt nạp mới. Tin NULL vì thế chỉ có thể do `main` kéo về. Còn để NULL thì
    // cây đẻ một hàng "(không rõ)" lặp lại số của cha — user: *"tự nhiên có ko rõ… là vớ vẩn"*.
    // Nguồn LOCAL không đụng: chúng không có khái niệm tài khoản, NULL là đúng.
    db.exec("UPDATE sessions SET account='main' WHERE COALESCE(origin,'local')='web' AND account IS NULL");
    version = 25;
  }
  if (version < 26) {
    // v26 (2026-09-23): mirror thư mục (plan/24 §9). Hai bảng MỚI, không đụng bảng nào sẵn có.
    //
    // **Cố ý KHÔNG gieo gì.** Sổ `vec_shipped` ở v23 phải gieo vì không gieo thì lượt sync đầu
    // chở lại ~290k vector; ở đây ngược lại — gieo `base` bằng trạng thái hôm nay là khai rằng
    // hai máy ĐÃ từng khớp ở mọi file, mà điều đó chưa bao giờ đúng (lớp này chưa từng chạy).
    // Khai bừa một mốc gặp-nhau làm phép phân loại §9.3 đọc mọi khác biệt thật thành "bên kia
    // sửa" và tự áp — đúng thứ hàng đợi duyệt sinh ra để chặn. Không có `base` ⇒ `§9.4` mục 4
    // xử là CHẶN-và-hỏi, tức lượt gặp đầu tiên đi qua mắt người. Đó là kết cục ĐÚNG.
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
    // v27 (2026-09-25): "Để sau" là một quyết định phải GIỮ, không phải một dòng để xoá.
    //
    // Bản trước `dismiss` = DELETE. Phần khai `pending` của `mfiles` (3.5.8) đọc từ chính bảng
    // này, nên xoá dòng là máy kia thôi thấy ta "đang cầm" và gửi lại ngay lượt sau — với liên
    // kết thường trực là 30 giây. User: *"t bấm xong 1 hồi nó hiện lại"*. Cột này giữ dòng ở lại
    // (máy kia thôi gửi) nhưng ẩn nó khỏi mặt trước; máy kia đổi nội dung ⇒ upsert xoá dấu này
    // ⇒ hỏi lại — đúng nghĩa "để sau": hỏi lại khi CÓ CÁI MỚI, không phải mỗi nửa phút.
    //
    // ALTER có kiểm: kho dựng MỚI đã có cột từ `SCHEMA`, thêm lần nữa là "duplicate column".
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
  // FULL, không phải NORMAL — đổi sau sự cố hỏng DB 2026-08-03, và ĐÃ ĐO chứ không đoán.
  //
  // Vật chứng của lần hỏng đó: cây bóng FTS5 trỏ tới trang VƯỢT `page_count` — tức trang được
  // tham chiếu nhưng **chưa bao giờ xuống đĩa**. Đó là chữ ký của MẤT GHI, không phải tranh
  // chấp ghi (tranh chấp cho ra lệch logic, không tạo được con trỏ vượt cuối file). Đã dựng
  // phép tái hiện giết cứng tiến trình giữa lúc FTS5 đang trộn: **0/8 lượt hỏng** — nên kill
  // KHÔNG phải nguyên nhân. Nghi can còn lại là mất ghi ở tầng HĐH/đĩa; máy này là laptop và
  // nhật ký Windows có "entering sleep — Sleep Reason: Battery".
  //
  // Với WAL, `NORMAL` không fsync ở mỗi commit; `FULL` thì có. Chi phí ĐO ĐƯỢC trên chính tải
  // per-message của repo (200 giao dịch × 20 tin, có trigger FTS): **12,3ms → 13,0ms mỗi lượt,
  // đắt hơn 5%**. Đổi lấy việc không mất ghi khi máy ngủ/hết pin thì quá rẻ.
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
