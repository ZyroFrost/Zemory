// Privacy and retention operations for the local memory DB.
// Destructive actions default to dry-run at the CLI layer and create a backup
// unless explicitly skipped by internal/test callers.

import Database from "better-sqlite3";
import { existsSync, mkdirSync, readdirSync, renameSync, rmSync, statSync } from "node:fs";
import { basename, dirname, join, resolve } from "node:path";
import { currentMemoryDb, currentMemoryDir, openMemory, type MemoryDB } from "./db.js";
import { redact, redactHits } from "./redact.js";
import { countForgetVectors, forgetVectors, vecConnect } from "./vectors.js";
import { reshipSession } from "./replace.js";
import { Q } from "./store/queries.js";

function timestamp(): string {
  return new Date().toISOString().replace(/[:.]/g, "-");
}

function defaultBackupPath(dbPath: string): string {
  // The same reasoning as `backupDir()`: a backup belongs to THIS MACHINE, it does not follow the store root
  // to another machine (plan/25 §1). A store other than the default still keeps it beside itself.
  const dir = resolve(dbPath) === resolve(currentMemoryDb()) ? join(currentMemoryDir(), "backups") : join(dirname(resolve(dbPath)), "backups");
  const base = basename(dbPath).replace(/\.db$/i, "");
  return join(dir, `${base}-${timestamp()}.db`);
}

function ensureMissingOrForced(path: string, force?: boolean): void {
  if (existsSync(path) && !force) throw new Error(`Refusing to overwrite existing file: ${path}. Re-run with --force.`);
}

async function sqliteBackup(sourcePath: string, outPath: string, force?: boolean): Promise<number> {
  if (!existsSync(sourcePath)) throw new Error(`Memory DB not found: ${sourcePath}`);
  ensureMissingOrForced(outPath, force);
  mkdirSync(dirname(resolve(outPath)), { recursive: true });
  const db = new Database(sourcePath, { readonly: true, fileMustExist: true });
  try {
    await db.backup(outPath);
  } catch (error) {
    rmSync(outPath, { force: true });
    throw error;
  } finally {
    db.close();
  }
  return statSync(outPath).size;
}

export interface BackupMemoryOptions {
  dbPath?: string;
  outPath?: string;
  force?: boolean;
}

export interface BackupMemoryResult {
  dbPath: string;
  outPath: string;
  bytes: number;
}

/** Automatic backups kept per store (HP 19: nothing temporary grows without bound). Measured 2026-10-26: forget + redact
 *  left three 7 GB copies in one day inside the Docker disk, which never shrinks on its own. ZEMORY_BACKUP_KEEP overrides. */
export const BACKUP_KEEP = 2;

/** Delete the oldest automatic backups of `base` in `dir` beyond `keep`; returns the paths removed. */
export function pruneBackups(dir: string, base: string, keep = Number(process.env.ZEMORY_BACKUP_KEEP) || BACKUP_KEEP): string[] {
  if (!existsSync(dir)) return [];
  const mine = readdirSync(dir)
    .filter((n) => n.startsWith(`${base}-`) && n.endsWith(".db"))
    .sort(); // the name carries an ISO timestamp, so name order is age order
  const drop = mine.slice(0, Math.max(0, mine.length - keep)).map((n) => join(dir, n));
  for (const p of drop) rmSync(p, { force: true });
  return drop;
}

export interface BackupFile {
  path: string;
  bytes: number;
  /** The capture time read from the name (ISO), or the file time when the name carries none. */
  at: string;
}

/** Every backup of a GM: the automatic copies in `backups/` and the `.relocated-*.bak` a relocation leaves beside the store. */
export function listBackups(dbPath: string = currentMemoryDb()): BackupFile[] {
  const base = basename(dbPath).replace(/\.db$/i, "");
  const dirs = new Set([dirname(defaultBackupPath(dbPath)), currentMemoryDir(), dirname(resolve(dbPath))]);
  const out: BackupFile[] = [];
  for (const dir of dirs) {
    if (!existsSync(dir)) continue;
    for (const n of readdirSync(dir)) {
      const auto = n.startsWith(`${base}-`) && n.endsWith(".db");
      const moved = n.startsWith(`${base}.db.relocated-`) && n.endsWith(".bak");
      if (!auto && !moved) continue;
      const p = join(dir, n);
      const m = n.match(/(\d{4}-\d{2}-\d{2})T(\d{2})-(\d{2})-(\d{2})-(\d{3})Z/);
      const at = m ? `${m[1]}T${m[2]}:${m[3]}:${m[4]}.${m[5]}Z` : statSync(p).mtime.toISOString();
      out.push({ path: p, bytes: statSync(p).size, at });
    }
  }
  return out.sort((a, b) => a.at.localeCompare(b.at));
}

export interface PruneBackupsOptions {
  dbPath?: string;
  /** keep the newest N (default BACKUP_KEEP) */
  keep?: number;
  /** drop every backup captured before this ISO time (the newest N are still kept) */
  before?: string;
  force?: boolean;
}

/** `memory backups --prune`: the dry run lists what would go; --force deletes it (with its -wal / -shm). */
export function pruneBackupFiles(opts: PruneBackupsOptions = {}): { dryRun: boolean; drop: BackupFile[]; keep: BackupFile[] } {
  const all = listBackups(opts.dbPath ?? currentMemoryDb());
  const keepN = opts.keep ?? BACKUP_KEEP;
  const newest = new Set(all.slice(Math.max(0, all.length - keepN)).map((b) => b.path));
  const drop = all.filter((b) => !newest.has(b.path) && (!opts.before || b.at < opts.before));
  if (opts.force) for (const b of drop) for (const suffix of ["", "-wal", "-shm"]) rmSync(b.path + suffix, { force: true });
  return { dryRun: !opts.force, drop, keep: all.filter((b) => !drop.includes(b)) };
}

export async function backupMemory(opts: BackupMemoryOptions = {}): Promise<BackupMemoryResult> {
  const dbPath = opts.dbPath ?? currentMemoryDb();
  const outPath = opts.outPath ?? defaultBackupPath(dbPath);
  const bytes = await sqliteBackup(dbPath, outPath, opts.force);
  // only the automatic ones: a backup the person named a path for is theirs to keep
  if (!opts.outPath) pruneBackups(dirname(outPath), basename(dbPath).replace(/\.db$/i, ""));
  return { dbPath, outPath, bytes };
}

export interface VacuumMemoryResult {
  dbPath: string;
  bytesBefore: number;
  bytesAfter: number;
}

/**
 * Reclaim pages freed by prior structural surgery (plan 12: dims cut, FTS
 * external-content migration, dropped tables). VACUUM rebuilds the whole file,
 * which means SQLite must resolve every virtual table declaration in
 * sqlite_master (incl. `vec_chunks USING vec0(...)`) to recreate its shadow
 * tables — the vec0 module has to be loaded first, same as vecConnect()
 * elsewhere, or VACUUM fails with "no such module: vec0".
 */
export function vacuumMemory(dbPath: string = currentMemoryDb()): VacuumMemoryResult {
  const bytesBefore = existsSync(dbPath) ? statSync(dbPath).size : 0;
  const db = vecConnect(dbPath);
  try {
    db.exec("VACUUM");
  } finally {
    db.close();
  }
  const bytesAfter = statSync(dbPath).size;
  return { dbPath, bytesBefore, bytesAfter };
}

export interface RestoreMemoryBackupOptions {
  backupPath: string;
  dbPath?: string;
  force?: boolean;
}

export interface RestoreMemoryBackupResult {
  dbPath: string;
  backupPath: string;
  bytes: number;
  previousBackupPath: string | null;
}

export async function restoreMemoryBackup(opts: RestoreMemoryBackupOptions): Promise<RestoreMemoryBackupResult> {
  const targetPath = opts.dbPath ?? currentMemoryDb();
  if (!existsSync(opts.backupPath)) throw new Error(`Backup DB not found: ${opts.backupPath}`);
  if (existsSync(targetPath) && !opts.force) {
    throw new Error(`Refusing to overwrite existing memory DB: ${targetPath}. Re-run with --force to replace it.`);
  }
  mkdirSync(dirname(resolve(targetPath)), { recursive: true });
  const tmpPath = join(dirname(resolve(targetPath)), `.zemory-restore-${process.pid}-${Date.now()}.tmp`);
  let previousBackupPath: string | null = null;
  try {
    await sqliteBackup(opts.backupPath, tmpPath, true);
    if (existsSync(targetPath)) {
      previousBackupPath = `${targetPath}.bak-${timestamp()}`;
      renameSync(targetPath, previousBackupPath);
    }
    renameSync(tmpPath, targetPath);
  } catch (error) {
    rmSync(tmpPath, { force: true });
    if (previousBackupPath && !existsSync(targetPath) && existsSync(previousBackupPath)) {
      renameSync(previousBackupPath, targetPath);
    }
    throw error;
  }
  return { dbPath: targetPath, backupPath: opts.backupPath, bytes: statSync(targetPath).size, previousBackupPath };
}

export interface ForgetMemoryOptions {
  dbPath?: string;
  session?: string;
  project?: string;
  source?: string;
  before?: string;
  message?: number;
  /** Only the COPIES of a uuid-less message: same session, role, timestamp and content as a row with a smaller id (the first
   *  one is kept). The key the bundle merge and the ingest use, so what is removed is exactly what they would never insert. */
  duplicates?: boolean;
  force?: boolean;
  skipBackup?: boolean;
  backupPath?: string;
}

export interface ForgetMemoryResult {
  dbPath: string;
  dryRun: boolean;
  backupPath: string | null;
  sessions: number;
  messages: number;
  vectors: number;
  /** Derived session_digest rows dropped alongside (they quote message text). */
  digests: number;
  selectors: string[];
  sampleSessions: string[];
}

function hasTable(db: MemoryDB, table: string): boolean {
  return !!db.prepare(Q.tableExists).get(table);
}

function normalizeBefore(before?: string): string | undefined {
  if (!before) return undefined;
  const ms = Date.parse(before);
  if (Number.isNaN(ms)) throw new Error(`Invalid --before value: ${before}`);
  return new Date(ms).toISOString();
}

function buildForgetWhere(opts: ForgetMemoryOptions): { where: string; params: Record<string, string | number>; selectors: string[] } {
  const clauses: string[] = [];
  const selectors: string[] = [];
  const params: Record<string, string | number> = {};
  if (opts.session) {
    clauses.push("s.id = @session");
    params.session = opts.session;
    selectors.push(`session=${opts.session}`);
  }
  if (opts.project) {
    clauses.push("s.project_root = @project");
    params.project = opts.project;
    selectors.push(`project=${opts.project}`);
  }
  if (opts.source) {
    clauses.push("s.source = @source");
    params.source = opts.source;
    selectors.push(`source=${opts.source}`);
  }
  const before = normalizeBefore(opts.before);
  if (before) {
    clauses.push("COALESCE(m.timestamp, s.ended_at, s.started_at, '') < @before");
    params.before = before;
    selectors.push(`before=${before}`);
  }
  if (opts.message != null) {
    if (!Number.isInteger(opts.message) || opts.message <= 0) throw new Error(`Invalid --message value: ${opts.message}`);
    clauses.push("m.id = @message");
    params.message = opts.message;
    selectors.push(`message=${opts.message}`);
  }
  if (opts.duplicates) {
    clauses.push(
      `m.uuid IS NULL AND EXISTS (SELECT 1 FROM messages d WHERE d.session_id = m.session_id AND d.uuid IS NULL
         AND d.role IS m.role AND d.timestamp IS m.timestamp AND d.content IS m.content AND d.id < m.id)`,
    );
    selectors.push("duplicates");
  }
  if (!clauses.length) throw new Error("Refusing to forget without a selector. Use --session, --project, --source, --before, --message or --duplicates.");
  return { where: clauses.join(" AND "), params, selectors };
}

export async function forgetMemory(opts: ForgetMemoryOptions = {}): Promise<ForgetMemoryResult> {
  const dbPath = opts.dbPath ?? currentMemoryDb();
  const { where, params, selectors } = buildForgetWhere(opts);
  const db = openMemory(dbPath);
  try {
    const rows = db
      .prepare(
        `SELECT m.id AS message_id, s.id AS session_id
         FROM messages m JOIN sessions s ON s.id = m.session_id
         WHERE ${where}`,
      )
      .all(params) as { message_id: number; session_id: string }[];
    const messageIds = rows.map((row) => row.message_id);
    const sessionIds = [...new Set(rows.map((row) => row.session_id))];
    // Derived digests QUOTE message text (tasks/errors/digest_text) and feed the
    // FTS digest lane — forgetting a message must also drop its session's digest
    // or the "forgotten" content stays searchable. Rebuildable from what remains.
    const countDigests = (): number => {
      if (!sessionIds.length || !hasTable(db, "session_digest")) return 0;
      const ph = sessionIds.map(() => "?").join(",");
      return (db.prepare(`SELECT COUNT(*) c FROM session_digest WHERE session_id IN (${ph})`).get(...sessionIds) as { c: number }).c;
    };
    const dryRun = !opts.force;
    if (dryRun || messageIds.length === 0) {
      return {
        dbPath,
        dryRun,
        backupPath: null,
        sessions: sessionIds.length,
        messages: messageIds.length,
        // the same rows the real run deletes, counted on a vector-loaded connection (a plain one cannot read vec0)
        vectors: dryRun ? countForgetVectors(dbPath, messageIds) : 0,
        digests: countDigests(),
        selectors,
        sampleSessions: sessionIds.slice(0, 8),
      };
    }

    const backup = opts.skipBackup ? null : await backupMemory({ dbPath, outPath: opts.backupPath, force: opts.backupPath ? false : true });
    let vectors = 0;
    let digests = 0;
    const tx = db.transaction(() => {
      db.exec("DROP TABLE IF EXISTS temp.zemory_forget_message_ids");
      db.exec("CREATE TEMP TABLE zemory_forget_message_ids(id INTEGER PRIMARY KEY)");
      const insert = db.prepare("INSERT INTO zemory_forget_message_ids(id) VALUES (?)");
      for (const id of messageIds) insert.run(id);
      db.prepare("DELETE FROM messages WHERE id IN (SELECT id FROM zemory_forget_message_ids)").run();
      if (hasTable(db, "session_digest")) {
        // AFTER DELETE trigger clears both digest FTS tables; the digest builder
        // regenerates from the surviving messages on its next run.
        const delDigest = db.prepare(Q.deleteSessionDigest);
        for (const id of sessionIds) digests += delDigest.run(id).changes;
      }
      const updateSession = db.prepare(
        `UPDATE sessions SET
           message_count = (SELECT COUNT(*) FROM messages WHERE session_id = sessions.id),
           started_at = (SELECT MIN(timestamp) FROM messages WHERE session_id = sessions.id),
           ended_at = (SELECT MAX(timestamp) FROM messages WHERE session_id = sessions.id)
         WHERE id = ?`,
      );
      for (const id of sessionIds) updateSession.run(id);
      const deleteEmptySession = db.prepare("DELETE FROM sessions WHERE id = ? AND message_count = 0");
      for (const id of sessionIds) deleteEmptySession.run(id);
      db.exec("DROP TABLE IF EXISTS temp.zemory_forget_message_ids");
    });
    tx();
    // Vector rows (incl. long-message chunks) need a sqlite-vec-loaded
    // connection — this plain one cannot even prepare a vec0 statement.
    vectors = forgetVectors(dbPath, messageIds);
    return {
      dbPath,
      dryRun: false,
      backupPath: backup?.outPath ?? null,
      sessions: sessionIds.length,
      messages: messageIds.length,
      vectors,
      digests,
      selectors,
      sampleSessions: sessionIds.slice(0, 8),
    };
  } finally {
    db.close();
  }
}

export interface ReRedactMemoryOptions {
  dbPath?: string;
  force?: boolean;
  skipBackup?: boolean;
  backupPath?: string;
  /** Exact strings to redact besides the patterns: a secret that leaked in a shape no pattern knows (02/11: a bare
   *  password printed beside its account name). Never printed; counted under `literal`. */
  literals?: string[];
}

export interface ReRedactMemoryResult {
  dbPath: string;
  dryRun: boolean;
  backupPath: string | null;
  scanned: { messages: number; artifactCommands: number; artifactIndex: number; sessionDigests: number };
  changed: { messages: number; artifactCommands: number; artifactIndex: number; sessionDigests: number };
  /** Changed messages per pattern that fired (one message can count under several). */
  byPattern: Record<string, number>;
  /** Changed messages per session source (claude-code, codex, chatgpt-web, ...). */
  bySource: Record<string, number>;
}

/** The patterns, then every literal replaced by the same marker the patterns write. */
function redactWith(literals: string[]): (text: string) => string {
  const lits = literals.filter((l) => l.length >= 6);
  return (text) => lits.reduce((t, l) => t.split(l).join("[REDACTED]"), redact(text));
}

function diffRedactions<T extends { id: string | number; value: string | null }>(rows: T[], red: (t: string) => string = redact): (T & { redacted: string })[] {
  return rows
    .map((row) => ({ ...row, redacted: red(row.value ?? "") }))
    .filter((row) => row.redacted !== (row.value ?? ""));
}

export async function reRedactMemory(opts: ReRedactMemoryOptions = {}): Promise<ReRedactMemoryResult> {
  const dbPath = opts.dbPath ?? currentMemoryDb();
  const literals = opts.literals ?? [];
  const red = redactWith(literals);
  const db = openMemory(dbPath);
  try {
    const messages = db.prepare(Q.redactScanMessages).all() as { id: number; value: string; source: string | null }[];
    const commands = db.prepare("SELECT id, command_redacted AS value FROM artifact WHERE command_redacted IS NOT NULL AND command_redacted != ''").all() as {
      id: string;
      value: string;
    }[];
    const indexRows = db
      .prepare("SELECT rowid AS id, text_redacted AS value FROM artifact_index WHERE text_redacted IS NOT NULL AND text_redacted != ''")
      .all() as { id: number; value: string }[];
    // session_digest QUOTES message text (tasks/decisions/errors/outcome/digest_text)
    // — a secret survives there if we only scrub messages. The JSON columns are safe
    // to redact as raw strings: every pattern matches only [A-Za-z0-9_.-], never a
    // quote or backslash, so the JSON encoding cannot break.
    const digestRows = hasTable(db, "session_digest")
      ? (db
          .prepare("SELECT id, tasks, decisions, errors, outcome, digest_text FROM session_digest")
          .all() as { id: number; tasks: string | null; decisions: string | null; errors: string | null; outcome: string | null; digest_text: string | null }[])
      : [];
    const changedDigests = digestRows
      .map((row) => ({
        id: row.id,
        tasks: red(row.tasks ?? ""),
        decisions: red(row.decisions ?? ""),
        errors: red(row.errors ?? ""),
        outcome: red(row.outcome ?? ""),
        digest_text: red(row.digest_text ?? ""),
        orig: row,
      }))
      .filter(
        (r) =>
          r.tasks !== (r.orig.tasks ?? "") ||
          r.decisions !== (r.orig.decisions ?? "") ||
          r.errors !== (r.orig.errors ?? "") ||
          r.outcome !== (r.orig.outcome ?? "") ||
          r.digest_text !== (r.orig.digest_text ?? ""),
      );
    const changedMessages = diffRedactions(messages, red);
    // per pattern and per source, so two machines can compare their dry runs number for number
    const byPattern: Record<string, number> = {};
    const bySource: Record<string, number> = {};
    for (const row of changedMessages) {
      for (const name of redactHits(row.value)) byPattern[name] = (byPattern[name] ?? 0) + 1;
      if (literals.some((l) => l.length >= 6 && row.value.includes(l))) byPattern.literal = (byPattern.literal ?? 0) + 1;
      const src = row.source ?? "unknown";
      bySource[src] = (bySource[src] ?? 0) + 1;
    }
    const changedCommands = diffRedactions(commands, red);
    const changedIndex = diffRedactions(indexRows, red);
    const dryRun = !opts.force;
    if (dryRun || (!changedMessages.length && !changedCommands.length && !changedIndex.length && !changedDigests.length)) {
      return {
        dbPath,
        dryRun,
        backupPath: null,
        scanned: { messages: messages.length, artifactCommands: commands.length, artifactIndex: indexRows.length, sessionDigests: digestRows.length },
        changed: { messages: changedMessages.length, artifactCommands: changedCommands.length, artifactIndex: changedIndex.length, sessionDigests: changedDigests.length },
        byPattern,
        bySource,
      };
    }
    const backup = opts.skipBackup ? null : await backupMemory({ dbPath, outPath: opts.backupPath, force: opts.backupPath ? false : true });
    const tx = db.transaction(() => {
      const msgUpdate = db.prepare("UPDATE messages SET content = ? WHERE id = ?");
      for (const row of changedMessages) msgUpdate.run(row.redacted, row.id);
      const cmdUpdate = db.prepare("UPDATE artifact SET command_redacted = ? WHERE id = ?");
      for (const row of changedCommands) cmdUpdate.run(row.redacted, row.id);
      const idxUpdate = db.prepare("UPDATE artifact_index SET text_redacted = ? WHERE rowid = ?");
      for (const row of changedIndex) idxUpdate.run(row.redacted, row.id);
      // AFTER UPDATE trigger re-syncs both digest FTS tables from the new text.
      const digUpdate = db.prepare(
        "UPDATE session_digest SET tasks = ?, decisions = ?, errors = ?, outcome = ?, digest_text = ? WHERE id = ?",
      );
      for (const row of changedDigests) digUpdate.run(row.tasks, row.decisions, row.errors, row.outcome, row.digest_text, row.id);
    });
    tx();
    return {
      dbPath,
      dryRun: false,
      backupPath: backup?.outPath ?? null,
      scanned: { messages: messages.length, artifactCommands: commands.length, artifactIndex: indexRows.length, sessionDigests: digestRows.length },
      changed: { messages: changedMessages.length, artifactCommands: changedCommands.length, artifactIndex: changedIndex.length, sessionDigests: changedDigests.length },
      byPattern,
      bySource,
    };
  } finally {
    db.close();
  }
}

export interface ReshipMemoryOptions {
  dbPath?: string;
  sessions: string[];
  force?: boolean;
  skipBackup?: boolean;
  backupPath?: string;
}

export interface ReshipMemoryResult {
  dbPath: string;
  dryRun: boolean;
  backupPath: string | null;
  /** One line per session asked for: what it holds and where it was born (`missing` = no such session here). */
  sessions: { id: string; source: string | null; host: string | null; messages: number; missing: boolean }[];
  messages: number;
  vectors: number;
}

/**
 * `memory reship`: this machine holds the right copy of a session and every other machine should take it - the case where
 * the origin cannot decide (a session born on a third machine), or where its copy was fixed after it last shipped.
 * Writes the session's rows again under new ids and records the replace (memory/replace.ts), so the next delta carries
 * both; a receiver takes the text under the same uuid and drops the lines the list does not hold.
 */
export async function reshipMemory(opts: ReshipMemoryOptions): Promise<ReshipMemoryResult> {
  const dbPath = opts.dbPath ?? currentMemoryDb();
  const db = openMemory(dbPath);
  try {
    const sessions = opts.sessions.map((id) => {
      const s = db.prepare(Q.sessionHost).get(id) as { id: string; source: string | null; host: string | null } | undefined;
      const n = s ? (db.prepare(Q.sessionContentRows).all(id) as unknown[]).length : 0;
      return { id, source: s?.source ?? null, host: s?.host ?? null, messages: n, missing: !s };
    });
    const messages = sessions.reduce((a, s) => a + s.messages, 0);
    if (!opts.force || !messages) return { dbPath, dryRun: !opts.force, backupPath: null, sessions, messages, vectors: 0 };
    const backup = opts.skipBackup ? null : await backupMemory({ dbPath, outPath: opts.backupPath, force: opts.backupPath ? false : true });
    let oldIds: number[] = [];
    db.transaction(() => {
      for (const s of sessions) if (!s.missing) oldIds = oldIds.concat(reshipSession(db, s.id));
    })();
    db.close();
    const vectors = oldIds.length ? forgetVectors(dbPath, oldIds) : 0;
    return { dbPath, dryRun: false, backupPath: backup?.outPath ?? null, sessions, messages, vectors };
  } finally {
    if (db.open) db.close();
  }
}
