// Read side of the attachment layer: what the Recall surface needs to SHOW an image.
// Ingest side lives in `ingest.ts` (writeAttachments); the schema is in `db.ts` (v19).
import { PICKED_SESSION } from "./filestore.js";
import { currentMemoryDb, openMemory } from "./db.js";
import { Q } from "./store/queries.js";
import { dropFound } from "./store/prune.js";

/** One attachment WITHOUT its bytes — safe to embed in a JSON payload. */
export interface AttachmentMeta {
  id: number;
  sha256: string;
  mime: string | null;
  bytes: number;
  /** 'blob' = real binary content · 'text' · 'ref' = only records that it once existed. */
  kind: string;
  name: string | null;
}

/** Content-addressed lookup key. Anything else is rejected before touching SQL. */
const SHA_RE = /^[0-9a-f]{64}$/;

/**
 * Attachments of each message, keyed by message id.
 *
 * The message ↔ attachment mapping is read from **`attachment_link`**, NOT from `attachment.message_id`:
 * that column only keeps the FIRST message carrying that content (dedup by `sha256` so later
 * `INSERT OR IGNORE` writes nothing). Measured on the real DB 2026-07-28: `attachment.message_id`
 * covers 566 messages, while `attachment_link` covers 724 — taking the wrong column loses 22% of the messages with images.
 */
export function attachmentsFor(ids: number[], dbPath: string = currentMemoryDb()): Record<number, AttachmentMeta[]> {
  const out: Record<number, AttachmentMeta[]> = {};
  if (!ids.length) return out;
  const db = openMemory(dbPath);
  try {
    // Split into batches so as not to hit the SQLITE_MAX_VARIABLE_NUMBER ceiling on long threads.
    for (let i = 0; i < ids.length; i += 400) {
      const chunk = ids.slice(i, i + 400).filter((n) => Number.isInteger(n));
      if (!chunk.length) continue;
      const rows = db
        .prepare(
          `SELECT al.message_id AS mid, a.id AS id, a.sha256 AS sha256, a.mime AS mime,
                  a.bytes AS bytes, a.kind AS kind, COALESCE(al.name, a.name) AS name
             FROM attachment_link al JOIN attachment a ON a.id = al.attachment_id
            WHERE al.message_id IN (${chunk.map(() => "?").join(",")})
            ORDER BY al.message_id, a.id`,
        )
        .all(...chunk) as Array<AttachmentMeta & { mid: number }>;
      for (const r of rows) {
        const { mid, ...meta } = r;
        (out[mid] ??= []).push(meta);
      }
    }
    return out;
  } finally {
    db.close();
  }
}

const MIME_EXT: Record<string, string> = {
  "image/png": "png",
  "image/jpeg": "jpg",
  "image/gif": "gif",
  "image/webp": "webp",
  "image/svg+xml": "svg",
  "image/bmp": "bmp",
  "text/plain": "txt",
};

/**
 * File name for downloading.
 *
 * The ORIGINAL NAME almost NEVER exists: measured 378 real transcripts / 889 image blocks — no block
 * carries a name (Claude Code records no name for pasted images/screenshots), 0/678 rows have `name`.
 * The ONLY place with a real name is an image read by the `Read` tool from a file on disk.
 *
 * So: if there is a `name`, use it; if NOT, build OUR OWN name — `zemory-<date>-<sha8>.<ext>` —
 * and call it what it is, a fallback name, NOT pretending it is the original name. The date comes from the FIRST message
 * carrying the attachment (a mark meaningful to the user), not the ingest time.
 */
/** Characters forbidden in a file name (Windows/POSIX) plus every CONTROL character: this name goes straight into
 *  the `Content-Disposition` header, and one control byte slipping in splits the header. Walk by CHARACTER
 *  CODE rather than by regex — writing a control range inside a regex class is both hard to read and easy to get
 *  wrong (the linter caught exactly that). */
const ILLEGAL_NAME_CHARS = new Set([...'\\/:*?"<>|']);

function safeFileName(raw: string): string {
  let out = "";
  for (const ch of raw) {
    const code = ch.codePointAt(0) ?? 0;
    out += code < 0x20 || code === 0x7f || ILLEGAL_NAME_CHARS.has(ch) ? "_" : ch;
  }
  return out.trim();
}

function downloadName(name: string | null, mime: string, sha256: string, day: string | null): string {
  const clean = safeFileName(name ?? "");
  if (clean && clean !== "." && clean !== "..") return clean;
  const ext = MIME_EXT[mime.split(";")[0].trim()] ?? "bin";
  const d = day && /^\d{4}-\d{2}-\d{2}/.test(day) ? day.slice(0, 10) + "-" : "";
  return `zemory-${d}${sha256.slice(0, 8)}.${ext}`;
}

/** The `content-disposition` of a file shown in the page. A header holds Latin-1 only, so a Vietnamese name goes in `filename*`
 *  (RFC 5987) beside a plain ASCII one; put in raw, it threw and the picture never loaded. */
export function inlineDisposition(name: string): string {
  const plain = name.normalize("NFD").replace(/\p{M}/gu, "").replace(/đ/g, "d").replace(/Đ/g, "D").replace(/[^\x20-\x7e]|["\\]/g, "_");
  if (plain === name) return `inline; filename="${name}"`;
  const enc = encodeURIComponent(Buffer.from(name, "utf8").toString("utf8")).replace(/['()*]/g, (c) => "%" + c.charCodeAt(0).toString(16).toUpperCase());
  return `inline; filename="${plain}"; filename*=UTF-8''${enc}`;
}

/** Bytes of ONE attachment, by content hash. `null` when unknown or body-less (`ref`). */
export function attachmentBlob(
  sha256: string,
  dbPath: string = currentMemoryDb(),
): { mime: string; bytes: Buffer; name: string } | null {
  if (!SHA_RE.test(sha256)) return null;
  const db = openMemory(dbPath);
  try {
    const r = db.prepare("SELECT id, name, mime, kind, blob, content, src_path FROM attachment WHERE sha256 = ?").get(sha256) as
      | { id: number; name: string | null; mime: string | null; kind: string; blob: Buffer | null; content: string | null; src_path: string | null }
      | undefined;
    if (!r) return null;
    // Date of the EARLIEST message carrying this attachment (dedup ⇒ several messages may point to it).
    const day = db
      .prepare(
        `SELECT min(m.timestamp) AS ts FROM attachment_link al JOIN messages m ON m.id = al.message_id
          WHERE al.attachment_id = ?`,
      )
      .get(r.id) as { ts: string | null } | undefined;
    if (r.kind === "blob" && r.blob) {
      const mime = r.mime || "application/octet-stream";
      return { mime, bytes: r.blob, name: downloadName(r.name, mime, sha256, day?.ts ?? null) };
    }
    // `text` keeps the content in the text column; `ref` deliberately has NO content (only records that it once existed).
    if (r.kind === "text" && r.content != null) {
      const mime = r.mime || "text/plain; charset=utf-8";
      return {
        mime,
        bytes: Buffer.from(r.content, "utf8"),
        name: downloadName(r.name, mime, sha256, day?.ts ?? null),
      };
    }
    return null;
  } finally {
    db.close();
  }
}

/**
 * Count attachments still ALIVE (the message still exists) and the number of ORPHAN rows.
 *
 * Orphans arise when `scan` runs whole-replace: the old message is deleted then reinserted with a
 * NEW id, while the old `attachment`/`attachment_link` rows pointing at the old id stay behind. Same family as
 * orphan vectors (which already have `pruneOrphanVectors`), but the attachment layer has NO cleaner YET —
 * this function only MEASURES, does not delete: deleting blobs destroys data, the user must decide.
 */
/**
 * Clean up dead LINKS: `attachment_link` pointing at a message that no longer exists (whole-replace deletes
 * the old message then reinserts with a NEW id). Same family as `pruneOrphanVectors`.
 *
 * **Deletes ONLY LINKS, NOT content** — and this is where it nearly went wrong: the criterion "an
 * `attachment` row whose `message_id` points at a dead message" sounds reasonable but is WRONG, because `message_id` only
 * records the FIRST message carrying that content (dedup by sha256). Measured on the real DB 2026-07-28: 87
 * rows "looking orphaned" and **all 87 still had LIVE links** — deleting by that criterion would
 * lose 87 images in use. The number of rows truly pointed at by nobody: **0**.
 *
 * Content is only deleted when NO live link remains, and by default it is NOT done (`dropUnlinked`)
 * — deleting blobs destroys data, the user must decide (`02_RULES` conduct section).
 */
export function pruneOrphanAttachments(
  dbPath: string = currentMemoryDb(),
  opts: { dropUnlinked?: boolean } = {},
): { links: number; rows: number } {
  const db = openMemory(dbPath);
  try {
    // found by a read, deleted by id: no write lock while it looks (07/12, `dropFound`)
    const links = dropFound(db, Q.attachmentLinkOrphans, Q.attachmentLinkDropOrphan);
    let rows = 0;
    if (opts.dropUnlinked) {
      // 🔴 EXEMPT THE `picked` LANE (plan/25 §1b): files the user brings into the store themselves by design do NOT
      // come from any message, so they are forever "not in `attachment_link`" — exactly the definition of
      // orphan here. Without this exclusion clause one `dropUnlinked` wipes out what the user
      // added themselves, and deletion is irreversible. Same family as the 2026-07 case that nearly deleted 87 live images because of a
      // reasonable-sounding orphan criterion.
      rows = db
        .prepare(
          `DELETE FROM attachment
            WHERE id NOT IN (SELECT attachment_id FROM attachment_link)
              AND session_id <> ?`,
        )
        .run(PICKED_SESSION).changes;
    }
    return { links, rows };
  } finally {
    db.close();
  }
}

export function attachmentStats(dbPath: string = currentMemoryDb()): {
  live: number;
  liveBytes: number;
  /** Content rows with NO live link left — these are the true orphans. */
  orphanRows: number;
  orphanLinks: number;
} {
  const db = openMemory(dbPath);
  try {
    const live = db
      .prepare(
        `SELECT count(DISTINCT a.id) AS n, COALESCE(sum(DISTINCT a.bytes), 0) AS b
           FROM attachment a JOIN attachment_link al ON al.attachment_id = a.id
           JOIN messages m ON m.id = al.message_id`,
      )
      .get() as { n: number; b: number };
    // TRUE orphan = no link left to a living message. Do NOT use
    // `a.message_id` as the criterion (see the note on `pruneOrphanAttachments`).
    const orphanRows = db
      .prepare(
        `SELECT count(*) AS n FROM attachment a
          WHERE NOT EXISTS (SELECT 1 FROM attachment_link al JOIN messages m ON m.id = al.message_id
                             WHERE al.attachment_id = a.id)`,
      )
      .get() as { n: number };
    const orphanLinks = db
      .prepare(
        "SELECT count(*) AS n FROM attachment_link al WHERE NOT EXISTS (SELECT 1 FROM messages m WHERE m.id = al.message_id)",
      )
      .get() as { n: number };
    return { live: live.n, liveBytes: live.b, orphanRows: orphanRows.n, orphanLinks: orphanLinks.n };
  } finally {
    db.close();
  }
}
