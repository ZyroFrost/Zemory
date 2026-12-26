/**
 * DOWNLOADS BYTES for `kind='ref'` rows (plan/23 §2 · plan/25 ④).
 *
 * A `ref` is an unpaid promise: at load, the platform only hands over a POINTER (`sediment://file_…`), not
 * the content, so the store records "there was a file here once" and that is all. Measured 2026-09-15: **3,223 rows**,
 * 100% from `chatgpt-web`. The user settled the same day that bytes downloaded from a web platform are a **SECOND-TIER SOURCE**
 * (`plan/23 §1`) — if the platform deletes the conversation, the copy in the store is the only copy ⇒ every row not downloaded is
 * a DEBT, not a fine state.
 *
 * FOUR FACTS MEASURED on 2026-09-15, each one constrains a spot in this file:
 *  ① `GET /backend-api/files/<id>/download` (with `Bearer`) returns a `{download_url}` with a `sig` signature;
 *     no token ⇒ **403**.
 *  ② Node can **NOT** download `download_url` directly — 403 on all three samples, even though the URL is signed. The bytes must
 *     go through the signed-in PAGE (exactly `plan/07 §5(c)`: fetch from plain Node is blocked). So
 *     the byte-fetching path sits behind an INJECTABLE function rather than calling `fetch` directly here.
 *  ③ The window can carry **4.76 MB** through one `Runtime.evaluate` call (base64) in 3.17 s, bytes
 *     intact — the page hashes them itself and Node hashes them again, they match. No ceiling hit at that size.
 *  ④ The stored `bytes` is **not reliable**: the largest row declares 7,900,654 B, the platform returns 4,758,216 B.
 *     So every size number here comes from the REAL BYTES, and the DB row is corrected to match.
 *
 * The bytes go into the row itself (HP 18: the GM is one db file): the `ref` row becomes a `blob` row holding them, in one
 * statement, after the bytes' `sha256` is checked - no half state where a row claims bytes it does not have.
 */
import { createHash } from "node:crypto";
import { currentMemoryDb, openMemory, type MemoryDB } from "./db.js";
import { Q } from "./store/queries.js";

/** ChatGPT's pointer. Two schemes measured: `sediment://` 3,208 · `file-service://` 15. */
const POINTER_RE = /^(?:sediment|file-service):\/\/(.+)$/;

/**
 * How many errors IN A ROW before concluding the *path* is broken rather than a *file*.
 *
 * 20 is wide enough that a cluster of files deleted on the platform does not stop the run, and tight enough that a window
 * closed midway does not drag along 2,000 useless error lines hiding the point where it started to fail.
 */
const FAIL_STREAK_STOP = 20;

/**
 * Does this error say the PATH is broken, or only that THIS FILE is broken?
 *
 * 🔴 This distinction is mandatory, not fine-tuning. The first version counted EVERY error into the streak, and the consequence
 * was measured on the very next run: failed rows **pile up at the START of the list** (every run starts from the smallest
 * id, rows that download leave the list while broken rows stay), so a cluster of ~20
 * *"duplicate content"* errors — something entirely harmless — made every later run **stop right as it started**.
 * A safety latch that is too wide protects nothing, it just locks the door (`plan/14`: *"A safety latch
 * that is TOO WIDE is also a bug"*).
 *
 * Only the signs below mean the PATH: a lost session, a dead socket, a timeout, a platform 5xx error, and bytes
 * arriving broken. `403`/`404`/duplicate content/an unknown pointer are all the business of THAT file ALONE.
 */
function isTransportFailure(reason: string): boolean {
  return /not signed in|CDP socket|timed out|HTTP 5\d\d|bytes damaged on the way/i.test(reason);
}

/** The bytes of one file that could be fetched, plus what the platform knows and the store does not have yet (original name · real mime). */
export interface FetchedFile {
  bytes: Buffer;
  /** The original name the platform returns; the store holds `null` for all 3,223 rows, so this is the added part. */
  name: string | null;
  /** The real mime (`image/png`); the store holds `image/*` — a class label, not a mime. */
  mime: string | null;
}

/**
 * How to fetch the bytes of ONE file. Injectable on purpose: the real path needs a signed-in browser
 * window (fact ②), which cannot be built in the test gate. The gate injects a fake function and still inspects
 * exactly the part worth inspecting — writing the file, checking the sha, fixing the row, the beat, resuming after a break.
 */
export type RefFetcher = (fileId: string, row: RefRow) => Promise<FetchedFile>;

export interface RefRow {
  id: number;
  sha256: string;
  mime: string | null;
  name: string | null;
  bytes: number | null;
  src_path: string;
  created_at: string | null;
  /** The session carrying this file — `chatgpt-<conversation id>`. Needed for the gizmo group (see `chatgptRefFetcher`). */
  session_id: string | null;
}

export interface FetchRefsResult {
  /** Rows that now hold their bytes. */
  fetched: number;
  /** REAL bytes written (not the `bytes` number declared in the store — see fact ④). */
  bytes: number;
  /** Rows that could not be fetched, with the reason — spoken out, not swallowed. */
  failed: Array<{ id: number; reason: string }>;
  /** How many `ref` rows remain after this run (0 = debt cleared). */
  remaining: number;
  dryRun: boolean;
  /** Reason for stopping BEFORE the end of the list — `undefined` means it went all the way. */
  stoppedEarly?: string;
}

export interface FetchRefsOptions {
  db?: MemoryDB;
  dbPath?: string;
  /** Fetches the bytes. Missing ⇒ the function only COUNTS (forced dry-run), does not invent a download path. */
  fetcher?: RefFetcher;
  limit?: number;
  /** Beat between two files. Default 1.5 s per `plan/07 §11` (the 429 wall at ~200 continuous requests). */
  delayMs?: number;
  dryRun?: boolean;
  log?: (msg: string) => void;
  /** Lets the test gate use a fake clock; defaults to the real `setTimeout`. */
  sleep?: (ms: number) => Promise<void>;
}

/**
 * The spacing beat between two files.
 *
 * 🔴 **NO `unref()`** — the first version had it, and it killed the run at file 1,100/3,119 with exit code
 * **13** (*unsettled top-level await*): `unref` tells Node *"this timer need not keep the process
 * alive"*, so when the idle CDP WebSocket was closed there was no handle left holding it, and Node exited
 * right in the middle of the run. `unref()` is right for a WATCHDOG clock (it must not extend the process's
 * life), wrong for a beat the work is WAITING on.
 */
const wait = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms));

/** Splits `file_…` out of the pointer. Not a known scheme ⇒ `null`, NO guessing. */
export function fileIdOf(srcPath: string | null): string | null {
  if (!srcPath) return null;
  const m = POINTER_RE.exec(srcPath.trim());
  return m ? m[1] : null;
}

/**
 * Pulls bytes for the `ref` rows.
 *
 * The beat and how to resume after a break both follow `plan/07 §11`: slow and steady, and **a row already downloaded
 * is no longer a `ref`**, so the next run skips it by itself — no need for a second ledger to remember how far it got
 * (a separate ledger is something that can drift from the truth; state sitting right on the row cannot).
 */
export async function fetchRefs(opts: FetchRefsOptions = {}): Promise<FetchRefsResult> {
  const db = opts.db ?? openMemory(opts.dbPath ?? currentMemoryDb());
  const log = opts.log ?? (() => {});
  const sleep = opts.sleep ?? wait;
  const delayMs = opts.delayMs ?? 1500;
  const dryRun = Boolean(opts.dryRun) || !opts.fetcher;
  const out: FetchRefsResult = { fetched: 0, bytes: 0, failed: [], remaining: 0, dryRun };

  const countRefs = (): number =>
    (db.prepare("SELECT COUNT(*) n FROM attachment WHERE kind = 'ref'").get() as { n: number }).n;

  // The session is taken via `attachment_link`, NOT via `attachment.session_id`: that column only holds the FIRST
  // message carrying that content (dedup by sha256), measured 2026-07-28 as missing 22% of messages. Here it is
  // truly load-bearing — the wrong session means the wrong `gizmo_id`, i.e. gizmo-group files cannot be downloaded.
  const rows = db
    .prepare(
      `SELECT a.id, a.sha256, a.mime, a.name, a.bytes, a.src_path, a.created_at,
              COALESCE(MIN(m.session_id), a.session_id) AS session_id
         FROM attachment a
         LEFT JOIN attachment_link l ON l.attachment_id = a.id
         LEFT JOIN messages m ON m.id = l.message_id
        WHERE a.kind = 'ref' AND a.src_path IS NOT NULL
        GROUP BY a.id
        ORDER BY a.id${opts.limit ? " LIMIT " + Math.max(1, Math.floor(opts.limit)) : ""}`,
    )
    .all() as RefRow[];

  // Another blob row already holds the SAME content ⇒ `sha256` is UNIQUE so this row cannot be fixed.
  // Checked BEFORE writing the file: finding out after writing would leave an orphan file for `files gc`.
  const dupe = db.prepare("SELECT id FROM attachment WHERE sha256 = ? AND id <> ?");
  const upd = db.prepare(Q.attachmentRefFetched);

  if (dryRun) {
    out.remaining = countRefs();
    const n = rows.length;
    const est = rows.reduce((s, r) => s + (r.bytes ?? 0), 0);
    log(
      `dry-run: ${n} rows would be downloaded · ~${(est / 1048576).toFixed(1)} MB by the DECLARED sizes ` +
        `(the real size may differ: one row declared 7.9 MB and the platform returned 4.76 MB)`,
    );
    if (!opts.fetcher) log("  (no way to fetch bytes yet => counted only; open the slot's window and run again to download)");
    if (!opts.db) db.close();
    return out;
  }

  let streak = 0;
  for (let i = 0; i < rows.length; i++) {
    const r = rows[i];
    const fileId = fileIdOf(r.src_path);
    if (!fileId) {
      out.failed.push({ id: r.id, reason: `unknown pointer scheme: ${String(r.src_path).slice(0, 40)}` });
      continue;
    }
    try {
      const got = await opts.fetcher!(fileId, r);
      if (!got?.bytes?.length) {
        out.failed.push({ id: r.id, reason: "the platform returned 0 bytes" });
        continue;
      }
      const sha = createHash("sha256").update(got.bytes).digest("hex");
      const clash = dupe.get(sha, r.id) as { id: number } | undefined;
      if (clash) {
        // Does NOT merge on its own and does NOT delete on its own: merging two rows touches someone else's `attachment_link`,
        // deleting is irreversible (`Rule_Gate_10_DestructiveOps`). Say it so a person decides.
        out.failed.push({ id: r.id, reason: `same content as row #${clash.id} - there is no merge policy yet` });
        continue;
      }
      const mime = got.mime ?? r.mime;
      const name = got.name ?? r.name;
      upd.run(got.bytes, sha, got.bytes.length, mime, name, r.id);
      out.fetched++;
      out.bytes += got.bytes.length;
    } catch (error) {
      out.failed.push({ id: r.id, reason: error instanceof Error ? error.message.slice(0, 160) : "unknown error" });
    }
    // SCATTERED errors are normal (files deleted on the platform, a group not explained yet).
    // Errors IN A ROW are not: they mean the PATH is broken — the window was closed, the session expired,
    // the platform is blocking. Banging through the remaining 2,000 files would only turn one incident into two thousand error lines
    // and lose the trace of where it started to fail.
    const last = out.failed[out.failed.length - 1];
    const brokeHere = last?.id === r.id && isTransportFailure(last.reason);
    streak = brokeHere ? streak + 1 : 0;
    if (streak >= FAIL_STREAK_STOP) {
      out.stoppedEarly = `${streak} errors in a row - the way to fetch bytes is broken (is the slot's window still open?); the rest stays \`ref\`, run again to go on`;
      log(`  ⛔ ${out.stoppedEarly}`);
      break;
    }
    if (i % 50 === 49) log(`  … ${i + 1}/${rows.length} · downloaded ${out.fetched} · failed ${out.failed.length}`);
    if (delayMs > 0 && i < rows.length - 1) await sleep(delayMs);
  }

  out.remaining = countRefs();
  if (!opts.db) db.close();
  return out;
}

/**
 * The minimal surface of a signed-in page: can run an expression and return a value.
 *
 * Declared narrow on purpose — this module does NOT import `scanweb.ts` (which holds the whole window-opening,
 * authentication and tab-probing flow). The caller connects CDP and hands it in; here only exactly one operation is needed.
 */
export interface PageEvaluator {
  evaluate<T = unknown>(expression: string, timeoutMs?: number): Promise<T>;
}

/** What the page returns after one download — both ends hash, to catch a broken transfer. */
interface InPageResult {
  b64: string;
  sha: string;
  bytes: number;
  name: string | null;
  mime: string | null;
  err?: string;
  /** HTTP code on failure — 403 is the signal to SWITCH PATHS (gizmo group), not a final error. */
  status?: number;
}

/** The conversation of a `chatgpt-<uuid>` session; any other shape ⇒ `null` (no guessing). */
export function conversationIdOf(sessionId: string | null): string | null {
  if (!sessionId) return null;
  const m = /^chatgpt-([0-9a-f-]{16,})$/i.exec(sessionId.trim());
  return m ? m[1] : null;
}

/**
 * Fetches bytes THROUGH the signed-in ChatGPT page (facts ① ② ③ at the top of the file).
 *
 * 🔴 **TWO GROUPS OF FILES, TWO PATHS — measured 2026-09-15 after a real run failed 27/50 (54%).**
 * Files of ordinary conversations (`use_case:"multimodal"`) can be fetched at `/files/<id>/download`. Files that sit
 * in a **Project/GPT** (`use_case:"gizmo"`, `direct_get_only:true`) return **403 at that very endpoint**
 * even though `/files/<id>` still returns 200 `state:"ready"` — i.e. the file is intact, that path just does not
 * issue a URL for it. Eight endpoint variants guessed by hand all missed; the real path was found by **opening
 * the conversation and watching what the page itself calls**: it adds exactly one `gizmo_id` parameter.
 *
 * `gizmo_id` is NOT in the store (`sessions.project_root` holds the project NAME — "RAG" — not the
 * id), so the platform must be asked once per conversation and the answer **remembered for the run**: measured 3,106
 * /3,152 `ref` rows belong to conversations with a project, and one conversation usually carries many images.
 *
 * Order: try the ORDINARY path first (cheap, covers the large group), only a 403 goes to ask for `gizmo_id`. The reverse would make
 * every file pay for a call most of them do not need.
 *
 * The page hashes the `sha256` of the bytes it just downloaded and sends it along with the base64; Node hashes again and compares. Two
 * independent hashes, so a mismatch = the conversion broke something, a match = a clean pipe (`Rule_Gate_11_VerifyClaims` — check with
 * a second path of a different mechanism). Comparing lengths is NOT enough: base64 broken by one character still gives the right byte count.
 */
export function chatgptRefFetcher(page: PageEvaluator, timeoutMs = 180_000): RefFetcher {
  // Conversation → gizmo_id, remembered within one run. `null` = asked, and the conversation does NOT belong to
  // any project (negative answers remembered too, so the same conversation is not asked 100 times).
  const gizmoOf = new Map<string, string | null>();

  return async (fileId: string, row: RefRow): Promise<FetchedFile> => {
    if (!/^[A-Za-z0-9_-]{6,128}$/.test(fileId)) throw new Error(`unknown file id: ${fileId.slice(0, 40)}`);
    const conv = conversationIdOf(row?.session_id ?? null);

    const run = async (gizmoId: string | null): Promise<InPageResult> => {
      const url = gizmoId
        ? `'/backend-api/files/download/${fileId}?gizmo_id=${gizmoId}&post_id=&inline=false&download_intent=false'`
        : `'/backend-api/files/${fileId}/download'`;
      const expr = `
(async () => {
  try {
    const t = (await (await fetch('/api/auth/session')).json()).accessToken;
    if (!t) return { err: 'not signed in' };
    const h = { Authorization: 'Bearer ' + t };
    const res = await fetch(${url}, { headers: h });
    if (!res.ok) return { err: 'HTTP ' + res.status, status: res.status };
    const d = await res.json();
    if (!d || !d.download_url) return { err: 'no download_url' };
    const r = await fetch(d.download_url);
    if (!r.ok) return { err: 'HTTP ' + r.status + ' while downloading the bytes', status: r.status };
    const buf = new Uint8Array(await r.arrayBuffer());
    const dig = await crypto.subtle.digest('SHA-256', buf);
    const sha = [...new Uint8Array(dig)].map(b => b.toString(16).padStart(2, '0')).join('');
    let s = '';
    for (let i = 0; i < buf.length; i += 0x8000) s += String.fromCharCode.apply(null, buf.subarray(i, i + 0x8000));
    return { b64: btoa(s), sha, bytes: buf.length, name: (d.file_name || null), mime: (d.mime_type || r.headers.get('content-type') || null) };
  } catch (e) { return { err: String(e).slice(0, 160) }; }
})()`;
      return page.evaluate<InPageResult>(expr, timeoutMs);
    };

    /** Asks the platform which project this conversation belongs to. Asks exactly ONCE per conversation. */
    const askGizmo = async (convId: string): Promise<string | null> => {
      if (gizmoOf.has(convId)) return gizmoOf.get(convId) ?? null;
      const expr = `
(async () => {
  try {
    const t = (await (await fetch('/api/auth/session')).json()).accessToken;
    const c = await (await fetch('/backend-api/conversation/${convId}', { headers: { Authorization: 'Bearer ' + t } })).json();
    return { gizmo: c.gizmo_id || c.conversation_template_id || null };
  } catch (e) { return { gizmo: null }; }
})()`;
      let gid: string | null;
      try {
        const r = await page.evaluate<{ gizmo: string | null }>(expr, timeoutMs);
        gid = typeof r?.gizmo === "string" && /^[A-Za-z0-9_-]{6,128}$/.test(r.gizmo) ? r.gizmo : null;
      } catch {
        gid = null; // cannot ask ⇒ treat as none; the next run can still try again
      }
      gizmoOf.set(convId, gid);
      return gid;
    };

    let got = await run(null);
    if (got?.err && got.status === 403 && conv) {
      const gid = await askGizmo(conv);
      if (gid) got = await run(gid);
    }
    if (!got || got.err) throw new Error(got?.err ?? "the page returned nothing");
    const bytes = Buffer.from(got.b64, "base64");
    const sha = createHash("sha256").update(bytes).digest("hex");
    if (bytes.length !== got.bytes || sha !== got.sha) {
      throw new Error(`bytes damaged on the way (${bytes.length}B/${sha.slice(0, 8)} ≠ ${got.bytes}B/${String(got.sha).slice(0, 8)})`);
    }
    return { bytes, name: got.name ?? null, mime: got.mime ?? null };
  };
}
