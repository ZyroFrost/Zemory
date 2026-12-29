/**
 * Named SQL for the memory domain — ONE place per query (02_RULES §Rules when WRITING "SQL — 1 WAY", plan/27 §2g).
 *
 * Before writing a query, look here: if it exists, call it by name; if not, add ONE named entry here instead of writing
 * the string at the call site. The guard hook and the ratchet gate read this file to recognise a query that already has
 * a name (comparison is case- and whitespace-insensitive), so keep every value a plain string literal.
 *
 * Measured 2026-10-14 before this file existed: 327 inline SQL strings, 25 groups written more than once (62 copies) —
 * e.g. "count messages" 10 times in 6 files, in two spellings (`count(*)` / `COUNT(*)`).
 */
export const Q = {
  // ── messages ──────────────────────────────────────────────────────────────
  countMessages: "SELECT COUNT(*) c FROM messages",
  maxMessageId: "SELECT COALESCE(MAX(id),0) m FROM messages",
  // the highest id in (from, to] THIS machine originated (host = ?, NULL / 'unknown' pre-v4); Recent: CROSS JOIN walks the key down
  ownMaxMessageRecent: "SELECT m.id AS m FROM messages m CROSS JOIN sessions s ON s.id = m.session_id WHERE m.id > ? AND m.id <= ? AND (s.host = ? OR s.host IS NULL OR s.host = 'unknown') ORDER BY m.id DESC LIMIT 1",
  ownMaxMessageBetween:
    "SELECT m.id AS m FROM messages m JOIN sessions s ON s.id = m.session_id WHERE m.id > ? AND m.id <= ? AND (s.host = ? OR s.host IS NULL OR s.host = 'unknown') ORDER BY m.id DESC LIMIT 1",
  // the id of the (N+1)-th message above ? that THIS machine originated: where a block of N+1 own messages ends
  ownNthMessageAbove:
    "SELECT m.id AS m FROM messages m JOIN sessions s ON s.id = m.session_id WHERE m.id > ? AND (s.host = ? OR s.host IS NULL OR s.host = 'unknown') ORDER BY m.id ASC LIMIT 1 OFFSET ?",
  // the lowest id above ? that THIS machine originated (same rule as above), walked up the primary key
  ownMinMessageAbove:
    "SELECT m.id AS m FROM messages m JOIN sessions s ON s.id = m.session_id WHERE m.id > ? AND (s.host = ? OR s.host IS NULL OR s.host = 'unknown') ORDER BY m.id ASC LIMIT 1",
  countSessionMessages: "SELECT COUNT(*) c FROM messages WHERE session_id = ?",
  // what people typed to their agents (no tool output, no web chat): the source of the prompt-gates training corpus (plan/38 §4 ①)
  trainingUserMessages:
    "SELECT m.id, m.session_id AS session, m.uuid, m.content AS text, m.timestamp AS ts, s.project_root AS project FROM messages m JOIN sessions s ON s.id = m.session_id WHERE m.role = 'user' AND m.tool_name IS NULL AND s.origin = 'local' ORDER BY m.id",
  sessionAliasOf: "SELECT session_id AS id FROM session_alias WHERE alias_id = ?",
  // every session with its message count, ordered so two machines hash the same list the same way (`memory hosts --sets`)
  sessionSetRows: "SELECT source, id, message_count AS n FROM sessions ORDER BY source, id",
  // message catch-up (`memory vectors-catchup`): every local message with its session's scope columns, the list of ids the
  // shared store lacks (a TEMP table: the list never travels), and the rows those ids carry into the bundle
  catchUpLocalMessages:
    "SELECT m.id AS i, m.session_id AS s, m.uuid AS u, m.timestamp AS ts, m.content AS c, se.origin, se.host, se.source, se.account FROM messages m JOIN sessions se ON se.id = m.session_id",
  catchUpProbeKeys: "SELECT session_id AS s, uuid AS u, timestamp AS ts, content AS c FROM messages",
  catchUpIdsTable: "CREATE TEMP TABLE IF NOT EXISTS catchup_ids (id INTEGER PRIMARY KEY)",
  catchUpIdPut: "INSERT OR IGNORE INTO temp.catchup_ids (id) VALUES (?)",
  catchUpSessions:
    "INSERT OR IGNORE INTO main.sessions SELECT * FROM src.sessions WHERE id IN (SELECT session_id FROM src.messages WHERE id IN (SELECT id FROM temp.catchup_ids))",
  catchUpMessages:
    "INSERT INTO main.messages (session_id, uuid, role, content, tool_name, timestamp) SELECT session_id, uuid, role, content, tool_name, timestamp FROM src.messages WHERE id IN (SELECT id FROM temp.catchup_ids)",
  // the totals two machines compare to know their memories match (`memory where`)
  sessionTotals: "SELECT COUNT(*) AS n, COALESCE(SUM(message_count), 0) AS m, MAX(ended_at) AS last FROM sessions",
  // the encoded folder name is spelt with the drive letter's case of the cwd Claude Code saw: compare without case
  sessionAliasOfAnyCase: "SELECT session_id AS id FROM session_alias WHERE lower(alias_id) = lower(?)",
  // aliases whose id starts with a prefix, any case (args: prefix length, prefix) - the notes a project move must carry on
  sessionAliasesByPrefix: "SELECT alias_id, session_id FROM session_alias WHERE substr(lower(alias_id), 1, ?) = lower(?)",
  upsertSessionAlias: "INSERT INTO session_alias (alias_id, session_id) VALUES (?, ?) ON CONFLICT(alias_id) DO UPDATE SET session_id = excluded.session_id",
  messageIdByUuid: "SELECT id FROM messages WHERE session_id = ? AND uuid = ?",
  // the uuid-less messages of ONE session (the (session_id, uuid) index): the receiving side keys their vectors by a hash
  nullUuidMessagesOfSession: "SELECT id, timestamp, content FROM messages WHERE session_id = ? AND uuid IS NULL",
  // the vectors a block ships: its messages in (from, to], and one message by id (a catch-up id)
  shipMessagesBetween: "SELECT id, session_id, uuid, timestamp, content FROM messages WHERE id > ? AND id <= ? ORDER BY id",
  shipMessageById: "SELECT id, session_id, uuid, timestamp, content FROM messages WHERE id = ?",
  // A message with a uuid is deduplicated by UNIQUE(session_id, uuid). One without (codex, tool lines) is matched on content
  // identity, the same key the bundle merge uses: a re-read of a transcript whose ingest mark was lost re-inserted every
  // uuid-less line (2026-10-26: 5,658 copies in the second machine's codex sessions).
  insertMessage: `INSERT OR IGNORE INTO messages (session_id, uuid, role, content, tool_name, timestamp)
     SELECT @session, @uuid, @role, @content, @tool, @ts
      WHERE @uuid IS NOT NULL OR NOT EXISTS (
        SELECT 1 FROM messages WHERE session_id = @session AND uuid IS NULL
           AND role IS @role AND timestamp IS @ts AND content IS @content)`,
  // Whole-replace re-ingest of ONE session from its source transcript (constitution article 3: the transcript is the source).
  deleteSessionMessages: "DELETE FROM messages WHERE session_id = ?",

  // a delta mark (`sync_state`): the highest message id a channel / a receiving machine already has
  syncStateMark: "SELECT last_message_id AS v FROM sync_state WHERE bundle = ?",
  // a block this machine appended to the Drive channel, `<wm>#own:<sig>:<from>` (memory/drive-lost.ts, plan/08 §8c ⑤)
  ownBlockNote: "INSERT OR REPLACE INTO sync_state (bundle, last_message_id, updated_at) VALUES (?, ?, ?)",
  ownBlockPrune: "DELETE FROM sync_state WHERE bundle LIKE ? AND updated_at < ?",
  ownBlockList: "SELECT bundle, updated_at FROM sync_state WHERE bundle LIKE ? AND updated_at >= ?",
  ownBlockDrop: "DELETE FROM sync_state WHERE bundle = ?",

  // ── sessions ──────────────────────────────────────────────────────────────
  countSessions: "SELECT COUNT(*) c FROM sessions",
  // the recall card (recall.ts): one project's sessions, matched through zemory_pkey() - projectKey registered as a SQL
  // function by the caller - so the filter runs over the whole store, not over a window of the newest sessions
  recallProjectTotals:
    "SELECT COUNT(*) AS n, COALESCE(SUM(message_count), 0) AS m FROM sessions WHERE project_root IS NOT NULL AND zemory_pkey(project_root) = ?",
  recallProjectRecent:
    "SELECT id, COALESCE((SELECT t.title FROM session_title t WHERE t.session_id = sessions.id), title) AS title, started_at, ended_at, message_count, source, project_root, pinned FROM sessions WHERE project_root IS NOT NULL AND zemory_pkey(project_root) = ? ORDER BY pinned DESC, ended_at DESC LIMIT 5",
  // display titles (memory/retitle.ts): a session's title as the user set it, over what the source said
  sessionTitleOf: "SELECT title FROM session_title WHERE session_id = ? AND title IS NOT NULL",
  sessionTitleAll: "SELECT session_id AS id, title FROM session_title WHERE title IS NOT NULL",
  sessionTitleUpsert:
    "INSERT INTO session_title (session_id, title, set_at) VALUES (?, ?, ?) ON CONFLICT(session_id) DO UPDATE SET title = excluded.title, set_at = excluded.set_at",
  retitleProjectSessions:
    "SELECT s.id, s.source, s.title AS raw, t.title AS shown, s.started_at, s.ended_at, s.project_root FROM sessions s LEFT JOIN session_title t ON t.session_id = s.id WHERE s.project_root IS NOT NULL AND zemory_pkey(s.project_root) = ? ORDER BY COALESCE(s.started_at, s.ended_at, ''), s.id",
  retitleOneSession:
    "SELECT s.id, s.source, s.title AS raw, t.title AS shown, s.started_at, s.ended_at, s.project_root FROM sessions s LEFT JOIN session_title t ON t.session_id = s.id WHERE s.id = ?",
  // the channel: every display title rides each bundle (`src` = live store, `main` = bundle); on merge the newer set_at wins
  sessionTitleShipDdl: "CREATE TABLE IF NOT EXISTS main.session_title (session_id TEXT PRIMARY KEY, title TEXT, set_at TEXT NOT NULL)",
  sessionTitleShip: "INSERT OR REPLACE INTO main.session_title SELECT session_id, title, set_at FROM src.session_title",
  sessionTitleMerge:
    "INSERT INTO session_title (session_id, title, set_at) SELECT session_id, title, set_at FROM src.session_title WHERE true ON CONFLICT(session_id) DO UPDATE SET title = excluded.title, set_at = excluded.set_at WHERE excluded.set_at > session_title.set_at",
  sessionsBySource: "SELECT id, ended_at FROM sessions WHERE source = ?",
  refreshSessionStats: `UPDATE sessions SET
       message_count = (SELECT COUNT(*) FROM messages WHERE session_id = @id),
       started_at    = (SELECT MIN(timestamp) FROM messages WHERE session_id = @id),
       ended_at      = (SELECT MAX(timestamp) FROM messages WHERE session_id = @id)
     WHERE id = @id`,
  // A session with zero chat lines is junk (failed/empty transcript) — not a source row worth keeping.
  deleteEmptySession: "DELETE FROM sessions WHERE id = @id AND message_count = 0",

  // ── stores · attachments · mirror queue ───────────────────────────────────
  knownStores: "SELECT store_root AS root, source FROM known_stores",
  attachmentIdBySha: "SELECT id FROM attachment WHERE sha256 = ?",
  deletePeerFileQueued: "DELETE FROM peer_file_queue WHERE id=?",
  // the files of carried repos (plan/24 §9.12) a machine and this one matched on
  carriedRepoMarks: "SELECT area, rel, base_hash AS hash FROM peer_file_state WHERE peer_id = ? AND area LIKE 'repo/%' AND base_hash IS NOT NULL",
  // HP 18: an attachment's bytes live in the db (`blob`). A row whose bytes still sit in the legacy files/ folder has
  // `blob` NULL and `src_path` = its path there; `ref` rows keep the source URL in `src_path` and no bytes.
  attachmentsOnLegacyDisk:
    "SELECT id, sha256, src_path FROM attachment WHERE kind = 'blob' AND blob IS NULL AND src_path IS NOT NULL ORDER BY id",
  attachmentSetBlob: "UPDATE attachment SET blob = ?, src_path = NULL WHERE id = ?",
  insertAttachmentForMessage: `INSERT INTO attachment (message_id, session_id, name, mime, bytes, sha256, kind, blob, created_at)
     VALUES (?, (SELECT session_id FROM messages WHERE id = ?), ?, ?, ?, ?, 'blob', ?, ?)`,
  insertPickedAttachment: `INSERT INTO attachment (message_id, session_id, name, mime, bytes, sha256, kind, blob, created_at)
     VALUES (0, ?, ?, ?, ?, ?, 'blob', ?, ?)`,
  insertAttachmentLink: "INSERT OR IGNORE INTO attachment_link (message_id, attachment_id) VALUES (?, ?)",
  // the table a bundle carries its attachments in (memory/attachment-ship.ts) - only in a bundle, never in a live store
  attachmentShipTable: `CREATE TABLE attachment_ship (
    sha256 TEXT NOT NULL, name TEXT, mime TEXT, bytes INTEGER NOT NULL DEFAULT 0,
    kind TEXT NOT NULL, content TEXT, blob BLOB, src_path TEXT, created_at TEXT,
    session_id TEXT NOT NULL, msg_uuid TEXT
  )`,
  countAttachmentShip: "SELECT COUNT(*) c FROM main.attachment_ship",
  // merge (memory/attachment-ship.ts): the attachments a bundle carries, on this machine's own message ids
  attachmentReceive: `INSERT OR IGNORE INTO attachment (message_id, session_id, name, mime, bytes, sha256, kind, content, blob, src_path, created_at)
    SELECT COALESCE(m.id, 0), sp.session_id, sp.name, sp.mime, sp.bytes, sp.sha256, sp.kind, sp.content, sp.blob, sp.src_path, sp.created_at
      FROM src.attachment_ship sp
      LEFT JOIN messages m ON m.session_id = sp.session_id AND m.uuid IS sp.msg_uuid`,
  attachmentLinkReceive: `INSERT OR IGNORE INTO attachment_link (message_id, attachment_id, name)
    SELECT m.id, a.id, sp.name
      FROM src.attachment_ship sp
      JOIN messages m   ON m.session_id = sp.session_id AND m.uuid IS sp.msg_uuid
      JOIN attachment a ON a.sha256 = sp.sha256`,
  // a bundle of attachments only (share.ts `attachmentsOnly`): one row per link of an attachment created in [@from, @to) whose
  // message's session has a host of @hosts (a JSON array, '[]' = every host). A message with no uuid is left out: the receiver
  // matches it by its session alone and would link the attachment to every such message there.
  attachmentShipOnly: `INSERT INTO main.attachment_ship (sha256, name, mime, bytes, kind, content, blob, src_path, created_at, session_id, msg_uuid)
    SELECT a.sha256, COALESCE(al.name, a.name), a.mime, a.bytes, a.kind, a.content, a.blob, a.src_path, a.created_at, m.session_id, m.uuid
      FROM src.attachment_link al
      JOIN src.attachment a ON a.id = al.attachment_id
      JOIN src.messages m   ON m.id = al.message_id
      JOIN src.sessions s   ON s.id = m.session_id
     WHERE m.uuid IS NOT NULL AND COALESCE(a.created_at, '') >= @from AND COALESCE(a.created_at, '') < @to
       AND (@hosts = '[]' OR s.host IN (SELECT value FROM json_each(@hosts)))`,
  attachmentBlobBySha: "SELECT blob FROM attachment WHERE sha256 = ? AND blob IS NOT NULL",
  // a `ref` whose bytes were just downloaded becomes a `blob` row holding them (the real size, name and mime with it)
  attachmentRefFetched: `UPDATE attachment
        SET kind = 'blob', blob = ?, src_path = NULL, sha256 = ?, bytes = ?,
            mime = COALESCE(?, mime), name = COALESCE(?, name)
      WHERE id = ?`,

  // ── vectors ───────────────────────────────────────────────────────────────
  // the p2p channel (HP 18): which of THIS machine's vectors each receiving machine has confirmed
  // the origin's whole replace of a session, shipped so the other machine follows it (memory/replace.ts)
  sessionContentRows: "SELECT id, role, timestamp, content FROM messages WHERE session_id = ?",
  sessionReplacedUpsert:
    "INSERT INTO session_replaced (session_id, keys, max_ts, at) VALUES (?, ?, ?, ?) ON CONFLICT(session_id) DO UPDATE SET keys = excluded.keys, max_ts = excluded.max_ts, at = excluded.at",
  replacePendingUpsert:
    "INSERT INTO session_replace_pending (session_id, keys, max_ts, at) VALUES (?, ?, ?, ?) ON CONFLICT(session_id) DO UPDATE SET keys = excluded.keys, max_ts = excluded.max_ts, at = excluded.at WHERE excluded.at >= session_replace_pending.at",
  replacePendingAll: "SELECT session_id, keys, max_ts FROM session_replace_pending",
  replacePendingDelete: "DELETE FROM session_replace_pending WHERE session_id = ?",
  replaceIncoming: "SELECT r.session_id, r.keys, r.max_ts, r.at, s.host, s.origin FROM src.session_replaced r JOIN sessions s ON s.id = r.session_id",
  // the merge, web sessions: the bigger copy wins - an incoming line under a uuid this store holds shorter takes the longer text
  webLongerWins: `UPDATE messages SET content = (SELECT s.content FROM src.messages s WHERE s.session_id = messages.session_id AND s.uuid = messages.uuid)
    WHERE uuid IS NOT NULL
      AND session_id IN (SELECT id FROM sessions WHERE origin = 'web')
      AND (session_id, uuid) IN (SELECT session_id, uuid FROM src.messages WHERE uuid IS NOT NULL)
      AND length(COALESCE((SELECT s.content FROM src.messages s WHERE s.session_id = messages.session_id AND s.uuid = messages.uuid), '')) > length(COALESCE(content, ''))
    RETURNING id, session_id`,
  replaceShipDdl: "CREATE TABLE IF NOT EXISTS main.session_replaced (session_id TEXT PRIMARY KEY, keys TEXT NOT NULL, max_ts TEXT, at TEXT NOT NULL)",
  replaceShip: "INSERT OR REPLACE INTO main.session_replaced SELECT session_id, keys, max_ts, at FROM src.session_replaced WHERE session_id IN (SELECT id FROM main.sessions)",
  deleteMessageById: "DELETE FROM messages WHERE id = ?",
  // the receiver of a replace: an incoming line under a uuid it already holds (INSERT OR IGNORE kept the old text)
  replaceIncomingUuidRows:
    "SELECT uuid, role, content, tool_name, timestamp FROM src.messages WHERE session_id = ? AND uuid IS NOT NULL",
  messageBySessionUuid: "SELECT id, role, timestamp, content FROM messages WHERE session_id = ? AND uuid = ?",
  messageTextUpdate: "UPDATE messages SET role = ?, content = ?, tool_name = ?, timestamp = ? WHERE id = ?",
  // `memory reship`: the rows of a session written again under new ids, its attachments moved along
  reshipSessionRows: "SELECT id, uuid, role, content, tool_name, timestamp FROM messages WHERE session_id = ? ORDER BY id",
  reshipInsertRow: "INSERT INTO messages (session_id, uuid, role, content, tool_name, timestamp) VALUES (?, ?, ?, ?, ?, ?)",
  reshipLinkRows:
    "SELECT l.message_id, l.attachment_id, l.name FROM attachment_link l JOIN messages m ON m.id = l.message_id WHERE m.session_id = ?",
  reshipLinkDelete: "DELETE FROM attachment_link WHERE message_id = ?",
  reshipLinkInsert: "INSERT OR IGNORE INTO attachment_link (message_id, attachment_id, name) VALUES (?, ?, ?)",
  reshipAttachmentMove: "UPDATE attachment SET message_id = ? WHERE message_id = ?",
  sessionHost: "SELECT id, source, host FROM sessions WHERE id = ?",
  deleteSessionDigest: "DELETE FROM session_digest WHERE session_id = ?",
  // `memory redact`: every message with its session's source, so the dry run counts per source
  redactScanMessages:
    "SELECT m.id, m.content AS value, s.source FROM messages m LEFT JOIN sessions s ON s.id = m.session_id WHERE m.content IS NOT NULL AND m.content != ''",
  // the dry run of `memory forget`: the vector rows `forgetVectors` would delete (direct rowid + long-message chunks)
  vecCountTemp: "CREATE TEMP TABLE IF NOT EXISTS zemory_vec_count(id INTEGER PRIMARY KEY)",
  vecCountPut: "INSERT OR IGNORE INTO zemory_vec_count(id) VALUES (?)",
  vecCountForget:
    "SELECT (SELECT COUNT(*) FROM vec_chunks WHERE rowid IN (SELECT rowid FROM vec_map WHERE message_id IN (SELECT id FROM zemory_vec_count)))" +
    " + (SELECT COUNT(*) FROM vec_chunks WHERE rowid IN (SELECT id FROM zemory_vec_count)) AS c",
  // the orphan prunes of every scan (`dropFound`, store/prune.ts): each pair is a READ that finds the ids and a delete of
  // one `@id` that checks it again; `+id` builds the id list once from an index instead of seeking messages per row
  vecMapOrphans: "SELECT rowid FROM vec_map WHERE message_id NOT IN (SELECT +id FROM messages)",
  vecMapDropOrphan: "DELETE FROM vec_map WHERE rowid = @id AND NOT EXISTS (SELECT 1 FROM messages WHERE id = vec_map.message_id)",
  vecChunkOrphans:
    "SELECT rowid FROM vec_chunks WHERE rowid NOT IN (SELECT +id FROM messages) AND rowid NOT IN (SELECT rowid FROM vec_map)",
  vecChunkDropOrphan:
    "DELETE FROM vec_chunks WHERE rowid = @id AND NOT EXISTS (SELECT 1 FROM messages WHERE id = @id) AND NOT EXISTS (SELECT 1 FROM vec_map WHERE rowid = @id)",
  vecHashOrphans: "SELECT DISTINCT rowid FROM vec_hash WHERE rowid NOT IN (SELECT rowid FROM vec_chunks)",
  vecHashDropOrphan: "DELETE FROM vec_hash WHERE rowid = @id AND NOT EXISTS (SELECT 1 FROM vec_chunks WHERE rowid = @id)",
  attachmentLinkOrphans: "SELECT DISTINCT message_id FROM attachment_link WHERE message_id NOT IN (SELECT +id FROM messages)",
  attachmentLinkDropOrphan:
    "DELETE FROM attachment_link WHERE message_id = @id AND NOT EXISTS (SELECT 1 FROM messages WHERE id = @id)",
  peerVecSentDdl: "CREATE TABLE IF NOT EXISTS peer_vec_sent (peer TEXT NOT NULL, message_id INTEGER NOT NULL, PRIMARY KEY (peer, message_id)) WITHOUT ROWID",
  peerVecSentClear: "DELETE FROM peer_vec_sent WHERE peer = ?",
  peerVecSentAdd: "INSERT OR IGNORE INTO peer_vec_sent (peer, message_id) VALUES (?, ?)",
  vecShippedExists: "SELECT name FROM sqlite_master WHERE type='table' AND name='vec_shipped'",
  // own vectors (host = ?, or a pre-v4 row) of messages up to ? that peer ? has not confirmed - main rows only
  peerVecUnsent: `SELECT v.rowid AS id FROM vec_chunks_rowids v
       JOIN messages m ON m.id = v.rowid JOIN sessions s ON s.id = m.session_id
      WHERE v.rowid < 1099511627776 AND v.rowid <= ? AND (s.host = ? OR s.host IS NULL OR s.host = 'unknown')
        AND NOT EXISTS (SELECT 1 FROM peer_vec_sent p WHERE p.peer = ? AND p.message_id = v.rowid)
      ORDER BY v.rowid LIMIT ?`,
  vecConfig: "SELECT * FROM vec_config LIMIT 1",
  vecDims: "SELECT dims FROM vec_config LIMIT 1",
  vecEmbedding: "SELECT embedding FROM vec_chunks WHERE rowid = ?",
  putVecChunk: "INSERT OR REPLACE INTO vec_chunks(rowid, embedding) VALUES (?, ?)",
  putVecMap: "INSERT OR REPLACE INTO vec_map(rowid, message_id, seq) VALUES (?, ?, ?)",
  // the search-time transform of an index (memory/vecpost.ts): parameters fitted on its own vectors, one row. The stored
  // vectors are never rewritten - dropping this table is the whole way back.
  vecPostDdl:
    "CREATE TABLE IF NOT EXISTS vec_post (id INTEGER PRIMARY KEY CHECK (id = 1), method TEXT NOT NULL, k INTEGER NOT NULL, dims INTEGER NOT NULL, mu BLOB NOT NULL, pcs BLOB NOT NULL, hash TEXT NOT NULL, fitted_at TEXT NOT NULL)",
  vecPostGet: "SELECT method, k, dims, mu, pcs, hash, fitted_at FROM vec_post WHERE id = 1",
  vecPostPut: "INSERT OR REPLACE INTO vec_post (id, method, k, dims, mu, pcs, hash, fitted_at) VALUES (1, ?, ?, ?, ?, ?, ?, ?)",
  vecPostDrop: "DROP TABLE IF EXISTS vec_post",
  vecAllEmbeddings: "SELECT rowid, embedding FROM vec_chunks",
  vecRowCount: "SELECT COUNT(*) c FROM vec_chunks_rowids",

  // ── schema probes · attach ────────────────────────────────────────────────
  tableExists: "SELECT name FROM sqlite_master WHERE type='table' AND name=?",
  srcTableExists: "SELECT name FROM src.sqlite_master WHERE type='table' AND name=?",
  srcUserTables: "SELECT name FROM src.sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%' ORDER BY name",

  // ── merged ledger (receiver side of Drive sync; `unread` v30) ────────────
  mergedLedgerGet: "SELECT sig, unread FROM merged_bundles WHERE file = ?",
  mergedLedgerPut: `INSERT INTO merged_bundles (file, sig, merged_at, unread) VALUES (?, ?, ?, ?)
         ON CONFLICT(file) DO UPDATE SET sig = excluded.sig, merged_at = excluded.merged_at, unread = excluded.unread`,
  hasVecRowidsTable: "SELECT name FROM sqlite_master WHERE type='table' AND name='vec_chunks_rowids'",
  attachSrc: "ATTACH DATABASE ? AS src",
  detachSrc: "DETACH DATABASE src",

  // ── a borrowed browser cookie store (not the memory DB) ───────────────────
  countCookies: "SELECT COUNT(1) n FROM cookies",

  // ── the agent mailbox between machines (data/mail/mail.db, plan/40 - not the memory DB) ─────────────
  mailDdl: `CREATE TABLE IF NOT EXISTS outbox (id TEXT PRIMARY KEY, to_host TEXT NOT NULL, json TEXT NOT NULL, queued_at TEXT NOT NULL, acked_at TEXT);
    CREATE TABLE IF NOT EXISTS inbox (id TEXT PRIMARY KEY, from_host TEXT NOT NULL, to_repo TEXT NOT NULL, json TEXT NOT NULL, received_at TEXT NOT NULL, read_at TEXT);
    CREATE INDEX IF NOT EXISTS inbox_unread ON inbox(to_repo) WHERE read_at IS NULL;
    CREATE INDEX IF NOT EXISTS outbox_open ON outbox(to_host) WHERE acked_at IS NULL;`,
  mailQueue: "INSERT OR IGNORE INTO outbox (id, to_host, json, queued_at) VALUES (?,?,?,?)",
  mailOwed: "SELECT json, to_host FROM outbox WHERE acked_at IS NULL ORDER BY queued_at LIMIT ?",
  mailAck: "UPDATE outbox SET acked_at = ? WHERE id = ? AND acked_at IS NULL",
  mailReceive: "INSERT OR IGNORE INTO inbox (id, from_host, to_repo, json, received_at) VALUES (?,?,?,?,?)",
  mailUnreadRepo: "SELECT json, received_at, read_at FROM inbox WHERE read_at IS NULL AND to_repo = ? ORDER BY received_at",
  mailUnreadAll: "SELECT json, received_at, read_at FROM inbox WHERE read_at IS NULL ORDER BY received_at",
  // a waiter wakes on every letter that LANDED after it started, read or not: another reader must not starve it
  mailLandedSinceRepo: "SELECT json, received_at, read_at FROM inbox WHERE received_at > ? AND to_repo = ? ORDER BY received_at",
  mailLandedSinceAll: "SELECT json, received_at, read_at FROM inbox WHERE received_at > ? ORDER BY received_at",
  // every letter this machine holds, sent and received, for the GM backfill (mail-gm.ts)
  mailAllInbox: "SELECT json FROM inbox ORDER BY received_at",
  mailAllOutbox: "SELECT json FROM outbox ORDER BY queued_at",
  // the project folders whose name ends like a repo, newest first: a mail thread files under the repo's own project
  projectRootsLike: "SELECT project_root AS root FROM sessions WHERE project_root IS NOT NULL AND lower(project_root) LIKE ? GROUP BY project_root ORDER BY MAX(ended_at) DESC LIMIT 20",
  mailLetter: "SELECT json, received_at, read_at FROM inbox WHERE id = ? OR id LIKE ? ORDER BY received_at LIMIT 1",
  mailMarkRead: "UPDATE inbox SET read_at = ? WHERE id = ? AND read_at IS NULL",
  mailInbox: "SELECT json, received_at, read_at FROM inbox ORDER BY received_at DESC LIMIT ?",
  mailOutbox: "SELECT json, queued_at, acked_at FROM outbox ORDER BY queued_at DESC LIMIT ?",
  // training_file (memory/training-files.ts, plan/38 §5): the reviewed labels of 01_raw, carried in the bundle
  trainingFileHas: "SELECT 1 FROM training_file WHERE sha256 = ?",
  trainingFilePut: "INSERT INTO training_file (corpus, name, sha256, bytes, gz, host, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)",
  trainingFileMarkShipped: "UPDATE training_file SET shipped_at = ? WHERE id = ? AND shipped_at IS NULL",
  trainingFileShipDdl: `CREATE TABLE IF NOT EXISTS main.training_file_ship (
     corpus TEXT NOT NULL, name TEXT NOT NULL, sha256 TEXT NOT NULL, bytes INTEGER NOT NULL, gz BLOB NOT NULL,
     host TEXT, created_at TEXT NOT NULL)`,
  trainingFileMerge: `INSERT OR IGNORE INTO training_file (corpus, name, sha256, bytes, gz, host, created_at, shipped_at)
     SELECT corpus, name, sha256, bytes, gz, host, created_at, 'received' FROM src.training_file_ship`,
  trainingFileNewest: `SELECT corpus, name, sha256, gz FROM training_file t
     WHERE id = (SELECT MAX(id) FROM training_file u WHERE u.corpus = t.corpus AND u.name = t.name)`,
  // ── gates misses (docs/gate-misses.ts): the person's own words since a time, and the agent text right before one ──
  personWordsSince: `SELECT m.id, m.session_id, m.content, m.timestamp, s.project_root FROM messages m
     JOIN sessions s ON s.id = m.session_id WHERE m.role = 'user' AND m.tool_name IS NULL AND m.timestamp >= ?
     AND length(m.content) < 1500 ORDER BY m.timestamp`,
  agentTextBefore: `SELECT content FROM messages WHERE session_id = ? AND id < ? AND role = 'assistant'
     AND tool_name IS NULL ORDER BY id DESC LIMIT 1`,
  /** web-owner.ts: the sessions of one web source with no owner stamped, newest first. */
  unownedWebSessions: "SELECT id FROM sessions WHERE source = ? AND COALESCE(account, '') = '' ORDER BY started_at DESC",
  unownedWebTitles: "SELECT title FROM sessions WHERE source = ? AND COALESCE(account, '') = '' AND COALESCE(title, '') <> '' ORDER BY started_at DESC LIMIT 6",
  accountUsageDdl: "CREATE TABLE IF NOT EXISTS account_usage (uuid TEXT PRIMARY KEY, windows TEXT NOT NULL, read_at TEXT NOT NULL) WITHOUT ROWID", // accounts/usage-store.ts: a Claude account's last usage reading (windows JSON, ISO time), this machine only
  accountUsageAll: "SELECT uuid, windows, read_at FROM account_usage",
  accountUsagePut: "INSERT INTO account_usage (uuid, windows, read_at) VALUES (?, ?, ?) ON CONFLICT(uuid) DO UPDATE SET windows = excluded.windows, read_at = excluded.read_at",
} as const;
