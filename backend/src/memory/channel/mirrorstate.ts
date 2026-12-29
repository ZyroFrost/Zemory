/**
 * The `base` MARK, the CLASSIFICATION and the APPROVAL QUEUE of the mirror layer (plan/24 §9.3–§9.5).
 *
 * ── WHY A MARK IS NEEDED ────────────────────────────────────────────────────────────────
 *
 * For each (machine, entry, path) we keep three values: hash of OUR version · hash of the version the OTHER SIDE declared ·
 * `base` = hash at **the last time the two sides matched**. Without `base`, *"the other side edited"*
 * and *"we deleted"* read exactly the same — that is why every serious sync system stores
 * a mark, it is not an optimisation.
 *
 * ── TWO THINGS DELIBERATELY NOT DONE, and both are decisions, not omissions ──────────
 *
 * ① **MIRROR NEVER DELETES A FILE.** Deleting is the only irreversible operation here
 *    (`§9.2` settled ②, `§9.7` case 4). So: the other side lacks a file ⇒ we PROPOSE adding it, we
 *    never delete ours by ourselves; we deleted a file after the last meeting (`base` still there, our version
 *    gone, theirs exactly equal to `base`) ⇒ we **DO NOT resurrect** it. So a delete does not spread to
 *    the other machine, and is not reversed by the other machine either. The consequence said plainly: to delete on both machines
 *    you must delete on both — the machine does not guess for you.
 * ② **No change to a TEXT entry is applied automatically.** this side has to confirm accepting that edit, then it goes in automatically. Where it
 * DIFFERS from Syncthing (which applies directly) and is like git.
 *    Exactly two exceptions, both settled: the `files/` entry (content-addressed ⇒ cannot
 *    conflict, `§9.1` item 4) and a `one-way` pair on the TARGET machine side (`§9.2`).
 *
 * ── REUSE THE EXISTING MERGER, DO NOT WRITE A SECOND ONE ────────────────────────────────
 *
 * `merge3`/`hunks` of `docs/standard.ts` (plan/26) **is exactly** rule `§9.4`: its comment
 * says plainly *"plan/24 §9.4 already settled this rule for the file layer and it is reused here
 * verbatim"*. Writing a second one here builds two implementations of the same job (constitution article 1 and
 * article 17) — and two three-way mergers drifting apart drift exactly where it is decided whether to lose
 * or keep someone's work.
 */
import { existsSync, mkdirSync, readFileSync, statSync } from "node:fs";
import { hostname } from "node:os";
import { dirname, join } from "node:path";
import { currentMemoryDb, currentMemoryDir, openMemory, type MemoryDB } from "../db.js";
import { getMirrorAuto, getPeerSync, setPeerSync, type MirrorAuto } from "../../config/settings.js";
import { channelIdentity } from "./index.js";
import { writeFileAtomic } from "../../util/fs-atomic.js";
import { merge3 } from "../../docs/standard.js";
import {
  hashBytes,
  MAX_TEXT_MERGE_BYTES,
  MIRROR_AREAS,
  mirrorRootFor,
  resolveMirrorPath,
  scanMirror,
  stayReason,
  type MirrorArea,
  type MirrorEntry,
} from "./mirror.js";
import { isRepoArea, REPO_MARKER, repoPlace, takesRepos, type MirrorOpts } from "./mirror-repos.js";
import { registerNewRepo } from "../../repo-list.js";
import { Q } from "../store/queries.js";
import { mirrorInventoryCached } from "./mirror-scan.js";
import { mergedText, splitLines } from "./mirror-merge.js";

/**
 * The verdict for ONE path, seen from the RECEIVING machine.
 *
 * `push` is the verdict of the SENDING side in the same situation (`§9.3` row 2) — kept in
 * the same type so both directions read from one table, instead of two tables one must remember are symmetric.
 */
export type MirrorVerdict =
  | "same" // both sides identical ⇒ do nothing
  | "none" // nothing to do (the other side has no file, or we deleted it on purpose)
  | "take" // only the other side edited (or a new file) ⇒ into the queue
  | "push" // only we edited ⇒ push, no asking
  | "merge" // both sides edited, NOT overlapping ⇒ merge but still ask
  | "block"; // both sides edited and OVERLAPPING, or no mark ⇒ block, ask which side

/**
 * Classify by HASH — a PURE function, and that is on purpose.
 *
 * The method here decides *whether anyone's work is lost*, so it must be inspectable by a gate
 * without two machines, without disk, without network (lesson `plan/24 §6f`: an end-to-end gate
 * proves "it runs", it does not prove "it runs for this reason").
 *
 * Returning `merge` means *"worth trying to merge"*; whether it overlaps only `merge3` knows, and
 * that is the later step — here we have no content in hand yet.
 */
export function classify(baseHash: string | null, mineHash: string | null, theirHash: string | null): MirrorVerdict {
  if (!theirHash) return "none"; // the other side does not have it ⇒ nothing to receive (we do NOT delete to follow)
  if (!mineHash) {
    if (!baseHash) return "take"; // never met, we do not have it ⇒ new file
    if (baseHash === theirHash) return "none"; // we deleted after the last meeting ⇒ DO NOT resurrect
    return "block"; // we deleted, they edited — a delete cannot be undone, do not let either side win silently
  }
  if (mineHash === theirHash) return "same";
  if (!baseHash) return "block"; // §9.4 item 4: no mark ⇒ treat as overlapping ⇒ block and ask
  if (baseHash === mineHash) return "take";
  if (baseHash === theirHash) return "push";
  return "merge";
}

// ── The `base` mark ────────────────────────────────────────────────────────────────────────

export interface BaseRow {
  hash: string | null;
  body: Buffer | null;
  /** When the mark was written: a waiting row older than it is a version the other machine has left. */
  updatedAt: string | null;
}

export function readBase(db: MemoryDB, peerId: string, area: MirrorArea, rel: string): BaseRow | null {
  const r = db
    .prepare("SELECT base_hash AS hash, base_body AS body, updated_at AS updatedAt FROM peer_file_state WHERE peer_id=? AND area=? AND rel=?")
    .get(peerId, area, rel) as { hash: string | null; body: Buffer | null; updatedAt: string | null } | undefined;
  return r ? { hash: r.hash ?? null, body: r.body ?? null, updatedAt: r.updatedAt ?? null } : null;
}

/**
 * Write the mark. `body` is only kept for TEXT files under the threshold (`§9.3`) — binary or over the threshold
 * and the mark holds only the HASH, and that case falls back to whole-file choice (`§9.5`) instead of merging by hunk.
 */
export function writeBase(db: MemoryDB, peerId: string, area: MirrorArea, rel: string, hash: string, body: Buffer | null): void {
  db.prepare(
    "INSERT INTO peer_file_state (peer_id, area, rel, base_hash, base_body, updated_at) VALUES (?,?,?,?,?,?) " +
      "ON CONFLICT(peer_id, area, rel) DO UPDATE SET base_hash=excluded.base_hash, base_body=excluded.base_body, updated_at=excluded.updated_at",
  ).run(peerId, area, rel, hash, body, new Date().toISOString());
  knownBase.delete(memKey(peerId, area, rel)); // the remembered mark is no longer the stored one: the next match writes it again
}

/** Is the content TEXT that can be merged by hunk. Byte 0 is a sure and cheap enough binary sign. */
export function isMergeableText(body: Buffer): boolean {
  if (body.length > MAX_TEXT_MERGE_BYTES) return false;
  return !body.includes(0);
}

// ── Approval queue ────────────────────────────────────────────────────────────────────

export interface QueueRow {
  id: number;
  peerId: string;
  area: MirrorArea;
  rel: string;
  verdict: "take" | "merge" | "block";
  theirHash: string | null;
  mineHash: string | null;
  size: number;
  createdAt: string;
  /** "Later" — still in the queue (the other machine stops resending), just hidden from the front. */
  dismissedAt: string | null;
}

/**
 * Put an item into the queue. ONE row per (machine, entry, path) — the next round overwrites.
 *
 * Why overwrite and not stack: the thing worth approving is always the NEWEST version the other side has.
 * Keeping history makes the user approve a chain of dead versions to reach the live one, and
 * every row approved by mistake is an overwrite with old content.
 */
export function enqueue(
  db: MemoryDB,
  row: {
    peerId: string;
    area: MirrorArea;
    rel: string;
    verdict: "take" | "merge" | "block";
    theirBody: Buffer;
    theirHash: string;
    mineHash: string | null;
    mergedBody: Buffer | null;
  },
): void {
  db.prepare(
    "INSERT INTO peer_file_queue (peer_id, area, rel, verdict, their_hash, their_body, mine_hash, merged_body, created_at) " +
      "VALUES (?,?,?,?,?,?,?,?,?) " +
      "ON CONFLICT(peer_id, area, rel) DO UPDATE SET verdict=excluded.verdict, their_hash=excluded.their_hash, " +
      // NEW content from the other machine ⇒ the old "later" decision expires ⇒ ask again. Exactly what "later" means.
      "their_body=excluded.their_body, mine_hash=excluded.mine_hash, merged_body=excluded.merged_body, created_at=excluded.created_at, dismissed_at=NULL",
  ).run(
    row.peerId,
    row.area,
    row.rel,
    row.verdict,
    row.theirHash,
    row.theirBody,
    row.mineHash,
    row.mergedBody,
    new Date().toISOString(),
  );
}

export function listQueue(
  db: MemoryDB,
  peerId?: string,
  opts: MirrorOpts & { freshen?: boolean } = {},
): QueueRow[] {
  const sql =
    "SELECT id, peer_id, area, rel, verdict, their_hash, mine_hash, LENGTH(their_body) AS size, created_at, dismissed_at FROM peer_file_queue" +
    (peerId ? " WHERE peer_id=?" : "") +
    " ORDER BY area, rel";
  const rows = (peerId ? db.prepare(sql).all(peerId) : db.prepare(sql).all()) as Array<{
    id: number;
    peer_id: string;
    area: string;
    rel: string;
    verdict: string;
    their_hash: string | null;
    mine_hash: string | null;
    size: number | null;
    created_at: string;
    dismissed_at: string | null;
  }>;
  const out = rows.map((r) => ({
    id: r.id,
    peerId: r.peer_id,
    area: r.area as MirrorArea,
    rel: r.rel,
    verdict: r.verdict as QueueRow["verdict"],
    theirHash: r.their_hash,
    mineHash: r.mine_hash,
    size: r.size ?? 0,
    createdAt: r.created_at,
    dismissedAt: r.dismissed_at,
  }));
  if (!opts.freshen) return out;
  return out.map((r) => freshenRow(db, r, opts)).filter((r): r is QueueRow => r !== null);
}

/**
 * RE-compute the verdict of a waiting row against the file CURRENTLY on disk. Returns `null` if the row no longer has a reason.
 *
 * 🔴 The verdict was computed at RECEIVE time and then frozen, while the file on disk does not stand still — agents edit
 * docs all day. Measured on the spot 2026-09-25: the `plan/24` row received at 13:06 with verdict `take` (*"they
 * changed, I did not"*); by 14:00 this machine had added §9.10, the right verdict should be `block`. The *Take* button
 * still showed, clicking it made §9.10 **vanish silently** — exactly how item 3.5.10 of `06_CHANGES` was really lost.
 *
 * So the verdict is only a cache; the truth is `classify(base, disk-now, theirs)`. Every READ door (the front)
 * and every WRITE door (`applyQueued`) goes through here first — two doors, one rule.
 */
export function freshenRow(db: MemoryDB, row: QueueRow, opts: MirrorOpts = {}): QueueRow | null {
  if (!row.theirHash) return row;
  const root = mirrorRootFor(row.area, opts);
  if (!root) return row;
  const abs = resolveMirrorPath(root, row.rel);
  if (!abs) return row;
  // The two machines met on ANOTHER version after this row came in ⇒ the other machine has left the version waiting here. Judged
  // against the newer mark it reads as "only they changed it" and an old copy replaces today's file (24/12: a version of the evening
  // before waited a day, then the arrival of an unrelated file settled it and 15 entries left 05_CHANGES). Dropping it loses nothing:
  // a version the other machine still holds is carried again in the next round.
  const base = readBase(db, row.peerId, row.area, row.rel);
  if (base?.hash && base.updatedAt && base.hash !== row.theirHash && base.updatedAt > row.createdAt) {
    db.prepare(Q.deletePeerFileQueued).run(row.id);
    return null;
  }
  const mine = safeRead(abs);
  const mineHash = mine ? hashBytes(mine) : null;
  if (mineHash === row.mineHash) return row; // disk unchanged ⇒ the old verdict still holds, do not recompute for nothing

  const { theirs } = queueBodies(db, row.id);
  const v = classify(base?.hash ?? null, mineHash, row.theirHash);
  if (v === "same") {
    // The user copied by hand to match ⇒ the two sides meet ⇒ close the mark, the row has no reason left.
    writeBase(db, row.peerId, row.area, row.rel, row.theirHash, theirs && isMergeableText(theirs) ? theirs : null);
    db.prepare(Q.deletePeerFileQueued).run(row.id);
    return null;
  }
  if (v === "push" || v === "none") {
    // This machine's version is newer (they have not changed since the mark) ⇒ next round we PUSH, nothing to receive.
    db.prepare(Q.deletePeerFileQueued).run(row.id);
    return null;
  }
  let final: QueueRow["verdict"] = v === "take" ? "take" : "block";
  let merged: Buffer | null = null;
  if (v === "merge" && base?.body && mine && theirs && isMergeableText(theirs) && isMergeableText(mine)) {
    const r = merge3(splitLines(base.body), splitLines(mine), splitLines(theirs));
    if (r.ok) {
      final = "merge";
      merged = mergedText(r.lines, mine);
    }
  }
  db.prepare("UPDATE peer_file_queue SET verdict=?, mine_hash=?, merged_body=? WHERE id=?").run(final, mineHash, merged, row.id);
  return { ...row, verdict: final, mineHash };
}

/** Content of both versions of a waiting row — so the surface can view the difference before approving (`§9.6`). */
export function queueBodies(db: MemoryDB, id: number): { theirs: Buffer | null; merged: Buffer | null; row: QueueRow | null } {
  const r = db
    .prepare(
      "SELECT id, peer_id, area, rel, verdict, their_hash, mine_hash, their_body, merged_body, LENGTH(their_body) AS size, created_at, dismissed_at " +
        "FROM peer_file_queue WHERE id=?",
    )
    .get(id) as
    | {
        id: number;
        peer_id: string;
        area: string;
        rel: string;
        verdict: string;
        their_hash: string | null;
        mine_hash: string | null;
        their_body: Buffer | null;
        merged_body: Buffer | null;
        size: number | null;
        created_at: string;
        dismissed_at: string | null;
      }
    | undefined;
  if (!r) return { theirs: null, merged: null, row: null };
  return {
    theirs: r.their_body ?? null,
    merged: r.merged_body ?? null,
    row: {
      id: r.id,
      peerId: r.peer_id,
      area: r.area as MirrorArea,
      rel: r.rel,
      verdict: r.verdict as QueueRow["verdict"],
      theirHash: r.their_hash,
      mineHash: r.mine_hash,
      size: r.size ?? 0,
      createdAt: r.created_at,
      dismissedAt: r.dismissed_at,
    },
  };
}

export type ApplyChoice = "theirs" | "merged" | "mine";

/**
 * Approve ONE row. `mine` = keep our version ⇒ write no byte, only **close the mark**.
 *
 * 🔴 Closing the mark even when choosing `mine` is the easiest part to miss and without it the queue
 * becomes a loop: no new mark, the next round again sees *"the two sides differ, no
 * base"* ⇒ BLOCKS again the very file just decided. The user reads it as *"I click and nothing happens"*.
 * Choosing `mine` means **having looked at both versions and settled** — that is exactly a time the two machines meet,
 * only the verdict leans towards our version.
 */
export function applyQueued(
  db: MemoryDB,
  id: number,
  choice: ApplyChoice,
  opts: MirrorOpts = {},
  /** The verdict the clicker HAS SEEN on screen — differs from the disk now ⇒ refuse. Absent ⇒ compare with the stored verdict. */
  seen?: string,
):
  | { ok: true; wrote: boolean; path?: string }
  | { ok: false; error: string; verdict?: string } {
  let { theirs, merged, row } = queueBodies(db, id);
  if (!row) return { ok: false, error: "dòng chờ không còn" };
  // 🔴 An OVERWRITE must ask the disk FIRST: the verdict in the row is a snapshot at receive time, while the file does not
  // stand still. Clicking *Take* on a stale `take` overwrites what this machine just edited — lost silently, and
  // it really was lost once (see `freshenRow`). Choosing `mine` writes no byte so no check is needed.
  if (choice !== "mine") {
    const fresh = freshenRow(db, row, opts);
    if (!fresh) return { ok: false, error: "tệp đã hội tụ hoặc bản máy này mới hơn — không còn gì để nhận", verdict: "gone" };
    // Compare with the verdict the clicker HAS SEEN (`seen`), not only with the stored verdict: the READ door just refreshed
    // the row so "stored" already equals "disk", while the clicker's screen may still be the earlier snapshot.
    // The gate caught exactly this case: after a read, the write door had nothing to compare and still overwrote. No `seen`
    // (CLI, script) ⇒ compare with the stored verdict — still blocks the case where the disk changed after the row was read.
    const expect = seen ?? row.verdict;
    if (fresh.verdict !== expect) {
      return { ok: false, error: `tệp đã đổi từ lúc nhận — giờ là "${fresh.verdict}", xem lại khác biệt trước khi chọn`, verdict: fresh.verdict };
    }
    if (fresh !== row) ({ theirs, merged, row } = queueBodies(db, id));
    if (!row) return { ok: false, error: "dòng chờ không còn" };
  }
  // WRITE ⇒ the root "WHERE IT WILL LIVE", not the root "that exists". Approving an entry of a blank machine must be able to create
  // the folder; using `mirrorRoots()` here recreates exactly the vicious circle already paid for.
  const root = mirrorRootFor(row.area, opts);
  if (!root) return { ok: false, error: `không xác định được chỗ đặt mục ${row.area} trên máy này` };
  const abs = resolveMirrorPath(root, row.rel);
  if (!abs) return { ok: false, error: "đường dẫn bị từ chối" };

  let body: Buffer | null = null;
  if (choice === "theirs") body = theirs;
  // `merged` does NOT fall back to `theirs`: a clicker who "takes the merged version" yet receives the other machine's whole version loses
  // their part exactly where they thought it was kept. No merged version ⇒ refuse, say so clearly.
  else if (choice === "merged") body = merged;
  if (choice !== "mine" && !body) {
    return { ok: false, error: choice === "merged" ? "không có bản gộp — tệp đã đổi, xem lại khác biệt" : "không còn nội dung để áp" };
  }

  try {
    if (body) writeFileAtomic(abs, body);
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : "ghi file thất bại" };
  }
  // 🔴 The mark is THEIR version, whatever was chosen: *"I have seen this version and settled it"*.
  //
  // Keeping ours with the mark = our version: they still differ from the mark, we equal it ⇒ `take` ⇒ asked again every 30 seconds
  // (it came back a while after the click). A MERGED version with the mark = the merge is worse: until they take
  // it they still send theirs, which then reads as "only they changed it" ⇒ taken ⇒ our half of the merge is gone (simulated 24/12:
  // 3 of 24 runs with both machines editing). Mark = theirs ⇒ next round we differ and they do not ⇒ `push` ⇒ ours goes to them.
  if (row.theirHash) writeBase(db, row.peerId, row.area, row.rel, row.theirHash, theirs && isMergeableText(theirs) ? theirs : null);
  db.prepare(Q.deletePeerFileQueued).run(id);
  if (body) repoArrived(row.area, row.rel, root.path);
  return { ok: true, wrote: Boolean(body), path: abs };
}

/**
 * The marker of a carried repo was just written here. It travels last, so the whole repo is on this disk: enter it in this machine's
 * repo list, as `zemory init` does for a new one. From there the daemon treats it as any repo of the machine - it measures it behind
 * HS and runs `zemory sync`, which builds the harness copies that do not travel (jobs/repo-autoupdate.ts).
 */
function repoArrived(area: MirrorArea, rel: string, root: string): void {
  if (!isRepoArea(area) || rel !== REPO_MARKER) return;
  try {
    registerNewRepo(root);
  } catch {
    /* the files are here; opening a session in the repo registers it too */
  }
}

/**
 * "Later" KEEPS the row, does not delete it.
 *
 * 🔄 Supersedes the previous version (*delete the row, ask again next round*). The `pending` declaration of `mfiles` reads from
 * this very table so the other machine stops resending; deleting the row makes the other machine see us as "still missing" and carry it again right
 * the next round — with a permanent link that is **30 seconds**. The card came back a while after the click.
 * "Later" must mean *ask again when there is something NEW*: the other machine changes the content ⇒ the `enqueue` upsert clears
 * this flag ⇒ the row shows again. No change ⇒ silence.
 */
export function dismissQueued(db: MemoryDB, id: number): boolean {
  return db.prepare("UPDATE peer_file_queue SET dismissed_at=? WHERE id=?").run(new Date().toISOString(), id).changes > 0;
}

function safeRead(abs: string): Buffer | null {
  try {
    return readFileSync(abs);
  } catch {
    return null;
  }
}

// ── Receiving a file from the other machine ──────────────────────────────────────────────────────────

export interface IncomingResult {
  verdict: MirrorVerdict;
  /** Written directly to disk (a content-addressed entry, or a one-way pair on the target side). */
  applied: boolean;
  /** Put into the queue waiting for a person to approve. */
  queued: boolean;
  /** A rule keeps this file out of this machine, whatever its content: the sender is told to stop offering it. */
  refused?: boolean;
  error?: string;
}

/**
 * A file only its own machine writes: `docs/.harness-state/repo-gates/<host>.json` names the host that measured it
 * (docs/machine-gates.ts). One writer, nothing to merge, no person to ask - queueing it meant the gates chip never saw
 * the other machine (26/11: the PC's file sat in this machine's approval queue with 90 others). This machine's own file
 * is never taken from the other side.
 */
export function isOtherMachineState(area: MirrorArea, rel: string, self = hostname()): boolean {
  const m = area === "docs" ? /^\.harness-state\/repo-gates\/([^/]+)\.json$/.exec(rel.replace(/\\/g, "/")) : null;
  return Boolean(m && m[1].toLowerCase() !== self.toLowerCase());
}

/**
 * Handle a file just received. This is the ONLY DOOR of the receiving direction — every apply-or-ask decision
 * lives here, so no path can slip past the queue.
 *
 * `autoApply` is on for exactly the two settled cases: the `files/` entry and the TARGET side of a one-way pair.
 */
export function receiveFile(
  db: MemoryDB,
  peerId: string,
  area: MirrorArea,
  rel: string,
  body: Buffer,
  opts: MirrorOpts & { autoApply?: boolean } = {},
): IncomingResult {
  // RECEIVE ⇒ the root "WHERE IT WILL LIVE". This IS EXACTLY where it broke: a machine without `docs_visual/` refused every
  // file of that entry, so the folder was never born (see `mirrorRootFor`).
  const root = mirrorRootFor(area, opts);
  const none = { verdict: "none" as const, applied: false, queued: false };
  if (!root) {
    const place = isRepoArea(area) ? repoPlace(area, opts) : null;
    if (place && "refused" in place) return { ...none, refused: true, error: `refused: ${place.refused}` };
    return { ...none, error: `không xác định được chỗ đặt mục ${area} trên máy này` };
  }
  // the scan's rules hold on the way in too: a peer on an old build still sends what they keep out (13/12)
  const why = stayReason(root, rel, body.length);
  if (why) return { ...none, refused: true, error: `refused: ${why}` };
  const abs = resolveMirrorPath(root, rel);
  if (!abs) return { ...none, refused: true, error: "đường dẫn bị từ chối" };

  const theirHash = hashBytes(body);
  const mine = safeRead(abs);
  const mineHash = mine ? hashBytes(mine) : null;

  const base = readBase(db, peerId, area, rel);
  const verdict = classify(base?.hash ?? null, mineHash, theirHash);
  if (verdict === "same") {
    // Both sides match ⇒ this IS a meeting. Close the mark, otherwise the next round again has "no base".
    writeBase(db, peerId, area, rel, theirHash, isMergeableText(body) ? body : null);
    return { verdict, applied: false, queued: false };
  }
  if (verdict === "none" || verdict === "push") return { verdict, applied: false, queued: false };

  // A file of a carried repo this machine never had replaces nothing, so it is taken without a click whatever the machine's setting: a repo
  // arrives as dozens of files, and its marker must land after the rest (§9.12). An edit of a file already here still follows the setting.
  const fresh = verdict === "take" && !mine && isRepoArea(area);
  if (opts.autoApply || fresh) {
    // ONE-WAY pair, target side: the source wins, no asking. `§9.7` case 5 requires the UI to say BEFOREHAND it will be overwritten —
    // that is the surface's job when setting the direction, not a reason for this place to silently write nothing.
    try {
      writeFileAtomic(abs, body);
    } catch (e) {
      return { verdict, applied: false, queued: false, error: e instanceof Error ? e.message : "ghi thất bại" };
    }
    writeBase(db, peerId, area, rel, theirHash, isMergeableText(body) ? body : null);
    repoArrived(area, rel, root.path);
    return { verdict, applied: true, queued: false };
  }

  let finalVerdict: "take" | "merge" | "block" = verdict === "take" ? "take" : "block";
  let mergedBody: Buffer | null = null;
  if (verdict === "merge" && base?.body && mine && isMergeableText(body) && isMergeableText(mine)) {
    const r = merge3(splitLines(base.body), splitLines(mine), splitLines(body));
    if (r.ok) {
      finalVerdict = "merge";
      mergedBody = mergedText(r.lines, mine);
    }
  }
  enqueue(db, { peerId, area, rel, verdict: finalVerdict, theirBody: body, theirHash, mineHash, mergedBody });
  return { verdict: finalVerdict, applied: false, queued: true };
}

// splitLines · eolOf · mergedText: mirror-merge.ts

// ── Doors for the surface ────────────────────────────────────────────────────────────────────

/**
 * A REUSED connection for the mirror layer.
 *
 * 🔴 Why not open-then-close every round: `openMemory()` runs the whole `SCHEMA` + `FTS` + migration
 * check on EVERY open. The first mirror round handled **5,446 files** (measured 2026-09-23), so opening
 * per file pays that cost five thousand times for a job that needs it only once.
 *
 * Keyed by STORE PATH, not an on/off flag: `memory relocate` changes the path while the
 * daemon is alive, and a hard-cached handle would keep writing into the OLD store — exactly the bug family of the constant `MEMORY_DB`
 * frozen at module load, paid for on 2026-09-15.
 */
let mirrorDbCache: { path: string; db: MemoryDB } | null = null;
export function mirrorDb(): MemoryDB {
  const path = currentMemoryDb();
  if (mirrorDbCache && mirrorDbCache.path === path) return mirrorDbCache.db;
  try {
    mirrorDbCache?.db.close();
  } catch {
    /* closing works, fine */
  }
  mirrorDbCache = { path, db: openMemory(path) };
  return mirrorDbCache.db;
}

/**
 * The hook set for the session layer (`peer.ts`) — the ONLY DOOR wiring the wire to the state.
 *
 * The four places in `index.ts` that build sessions (listen · direct call · via relay · via hole punching) all take
 * from here. Building separately at each place is how four versions drift apart, and drifting at this layer means some
 * path **applies directly instead of asking** — exactly what the approval queue was born to stop.
 *
 * Fail-open on every branch (constitution article 9): scan failed ⇒ empty inventory; store cannot open ⇒ treat as
 * receiving nothing. A broken mirror layer must NEVER drag the block layer down.
 */
/**
 * Versions of the other machine that we HAVE CONSIDERED and DELIBERATELY not taken — by machine · path · THEIR hash.
 *
 * 🔴 Measured 2026-09-25: the other machine carried exactly the same 4 docs files again EVERY ROUND (527 rounds in a row). We had edited them
 * after the last meeting ⇒ classified as `push` (our version newer) ⇒ not written, not queued, and NOTHING
 * DECLARED — so the sender still saw a hash mismatch and carried them again forever. The same illness as the queue before `pending` existed.
 * Declared along with `pending` ⇒ the sender skips exactly that version; once that version changes hash it is carried again and RE-CONSIDERED.
 * Kept in process memory: a restart costs exactly one round of re-carrying and then it declares again by itself.
 */
const declined = new Map<string, Map<string, { area: string; rel: string; hash: string }>>();

/**
 * Two memories against "asking again about our own version" (user 25/09 — once the other machine approved, this machine was
 * asked about exactly the content it had sent out):
 *   · `knownBase` — the marks written, so a matching round does not have to ask the store for each file every round;
 *   · `sentHashes` — hashes this machine has CARRIED out, by machine · path (keeping the last few versions).
 * Kept in process memory; after a restart the first matching round rebuilds `knownBase` by itself.
 */
const knownBase = new Map<string, string>();
const sentHashes = new Map<string, string[]>();
const SENT_KEEP = 32;
// `sentHashes` is PERSISTED (2026-10-14): in memory only, a daemon restart forgot what this machine had sent, and an old
// copy of its own file coming back from the peer read as "both edited" — twice in one day the auto-settle then took it
// over the newer local version (stashed, restored). Loaded once per file, rewritten on every send. Fail-open both ways.
const sentLoaded = new Set<string>();
function loadSent(file: string): void {
  if (sentLoaded.has(file)) return;
  sentLoaded.add(file);
  try {
    const j = JSON.parse(readFileSync(file, "utf8")) as Record<string, string[]>;
    for (const [k, v] of Object.entries(j ?? {})) if (Array.isArray(v)) sentHashes.set(k, [...new Set([...(sentHashes.get(k) ?? []), ...v])].slice(-SENT_KEEP));
  } catch {
    /* no file yet / unreadable: start empty */
  }
}
function saveSent(file: string): void {
  try {
    writeFileAtomic(file, JSON.stringify(Object.fromEntries(sentHashes)));
  } catch {
    /* derived memory: the next send writes it again */
  }
}
const memKey = (peerId: string, area: string, rel: string): string => `${peerId}\u0000${area}/${rel}`;
function noteDeclined(peerId: string, area: string, rel: string, theirHash: string | null): void {
  const k = `${area}/${rel}`;
  let m = declined.get(peerId);
  if (!theirHash) {
    m?.delete(k);
    return;
  }
  if (!m) declined.set(peerId, (m = new Map()));
  m.set(k, { area, rel, hash: theirHash }); // the pair itself: the area of a carried repo has slashes, the key cannot be cut back into two
}

export function mirrorHooks(opts: MirrorOpts & {
  db?: MemoryDB; peerSync?: PeerSyncLookup;
  /** Injected by gates (two fake machines in one process); production reads the machine's own setting and identity. */
  mirrorAuto?: () => MirrorAuto; selfId?: () => string;
} = {}): {
  inventory: () => MirrorEntry[];
  declared: (peerId: string, entries: MirrorEntry[]) => void;
  read: (area: MirrorArea, rel: string) => Buffer | null;
  receive: (peerId: string, area: MirrorArea, rel: string, body: Buffer) => { applied: boolean; queued: boolean; error?: string; verdict?: string };
  mayPush: (peerId: string) => boolean;
  pending: (peerId: string) => Array<{ area: string; rel: string; hash: string }>;
  converged: (peerId: string, area: MirrorArea, rel: string, hash: string) => void;
  sent: (peerId: string, area: MirrorArea, rel: string, hash: string) => void;
  repos: () => boolean;
} {
  // Look up the sync direction. Injectable because the gate builds TWO "machines" in ONE process, while the config
  // is only one — without injection both fake machines read the same direction and the `one-way` case
  // cannot be reproduced. The default is still the real config, so the production path is unchanged.
  const lookup: PeerSyncLookup = opts.peerSync ?? getPeerSync;
  // Injected roots (gates build two fake machines) ⇒ keep the inventory file inside them, so a test
  // can never write into the real machine dir. Production (no roots) ⇒ the machine dir.
  const invFile = opts.storeRoot ?? opts.repoRoot ? join((opts.storeRoot ?? opts.repoRoot) as string, "peer-inventory.json") : inventoryPath();
  const sentFile = opts.storeRoot ?? opts.repoRoot ? join((opts.storeRoot ?? opts.repoRoot) as string, "mirror-sent.json") : join(currentMemoryDir(), "mirror-sent.json");
  loadSent(sentFile);
  const inventory = (): MirrorEntry[] => {
    // Production (no injected roots): the inventory a worker keeps fresh (mirror-scan.ts) - a scan on the event loop
    // froze the daemon for seconds per round. Not ready yet ⇒ throw: the session skips the mirror phase this round
    // (an empty list would tell the peer we hold nothing, and it would ship everything again).
    if (!opts.repoRoot && !opts.storeRoot) {
      const cached = mirrorInventoryCached();
      if (!cached) throw new Error("the mirror inventory is still being built - mirror skipped this round");
      return cached;
    }
    try {
      return scanMirror(opts).entries;
    } catch {
      return [];
    }
  };
  /**
   * What already landed of a repo still on its way (§9.12): this machine lists a repo once its marker is here, and the marker comes last.
   * Undeclared, a repo larger than one round's budget was sent from its first file again every round, and its marker never came.
   */
  const landed = (db: MemoryDB, peerId: string): Array<{ area: string; rel: string; hash: string }> => {
    const marks = db.prepare(Q.carriedRepoMarks).all(peerId) as Array<{ area: string; rel: string; hash: string }>;
    if (!marks.length) return marks;
    const listed = new Set<string>(inventory().map((e) => e.area));
    return marks.filter((m) => !listed.has(m.area));
  };
  return {
    inventory,
    declared: (peerId, entries) => rememberPeerInventory(peerId, entries, invFile),
    repos: () => takesRepos(opts),
    // The SAME `opts` as `inventory` — that is the whole point of the read living here and not in
    // the wire layer: one root, one answer to *"where does this file live"*.
    read: (area, rel) => {
      // READ: root missing ⇒ `safeRead` returns `null` — same outcome, one path.
      const root = mirrorRootFor(area, opts);
      if (!root) return null;
      const abs = resolveMirrorPath(root, rel);
      return abs ? safeRead(abs) : null;
    },
    receive: (peerId, area, rel, body) => {
      try {
        // ONE-WAY pair whose SOURCE is the other machine ⇒ we are the target ⇒ apply directly, no queue (§9.2).
        const cfg = lookup(peerId);
        const autoApply = (cfg.direction === "one-way" && isSourcePeer(cfg.source, peerId)) || isOtherMachineState(area, rel);
        // The version coming back is exactly what this machine carried out ⇒ the two sides matched there: move the mark BEFORE
        // classifying, so it comes out "push" (our version newer) instead of "both sides edited" — no asking again.
        const incoming = hashBytes(body);
        if ((sentHashes.get(memKey(peerId, area, rel)) ?? []).includes(incoming)) {
          writeBase(opts.db ?? mirrorDb(), peerId, area, rel, incoming, isMergeableText(body) ? body : null);
          knownBase.set(memKey(peerId, area, rel), incoming);
        }
        const r = receiveFile(opts.db ?? mirrorDb(), peerId, area, rel, body, { ...opts, autoApply });
        // §9.6b: a row that just entered the queue is settled at once when the machine's policy says so.
        if (r.queued) {
          // Injected roots (gates) never read the machine's REAL setting — caught when this machine was switched to "author"
          // and eight mirror tests that expect the queue started settling it. Same rule as `invFile` above.
          const policy = opts.mirrorAuto ? opts.mirrorAuto() : opts.storeRoot ?? opts.repoRoot ? { mode: "ask" as const } : getMirrorAuto();
          if (policy.mode !== "ask") {
            try {
              const box = opts.storeRoot ?? opts.repoRoot; // injected roots (gates) ⇒ log + stash stay inside them
              autoResolve(opts.db ?? mirrorDb(), policy, opts.selfId ? opts.selfId() : selfDeviceId(), {
                ...opts, peerId, inventoryFile: invFile, peerSync: lookup,
                ...(box ? { logFile: join(box, "mirror-auto-log.json"), stashRoot: join(box, "mirror-stash") } : {}),
              });
            } catch {
              /* fail-open: the row stays in the queue for a click */
            }
          }
        }
        // Deliberately not taken (our version newer · we deleted it · a rule keeps it out) ⇒ remember to declare it; every other outcome ⇒ forget.
        const skip = !r.applied && !r.queued && (r.refused || (!r.error && (r.verdict === "push" || r.verdict === "none")));
        noteDeclined(peerId, area, rel, skip ? hashBytes(body) : null);
        return { applied: r.applied, queued: r.queued, error: r.error, verdict: r.verdict };
      } catch (e) {
        return { applied: false, queued: false, error: e instanceof Error ? e.message : "lỗi khi nhận file" };
      }
    },
    /**
     * What we HAVE TAKEN from that machine but is still waiting for a person to approve — declared so it stops resending.
     *
     * 🔴 Without this declaration an item in the queue is carried again EVERY ROUND, forever: a file waiting
     * for approval never sits on disk so the inventory does not see it, and the other side reads *"this machine still
     * lacks it"*. With a permanent link (rounds 30 seconds apart) a queue of 114 items is 114
     * files running again all day — really measured 24/09 right as the link became permanent.
     *
     * Fail-open: store broken ⇒ declare empty ⇒ at worst carry extra, must not kill the mirror phase.
     */
    pending: (peerId) => {
      try {
        const db = opts.db ?? mirrorDb();
        const queued = listQueue(db, peerId)
          .filter((r) => r.theirHash)
          .map((r) => ({ area: r.area, rel: r.rel, hash: r.theirHash as string }));
        return [...queued, ...(declined.get(peerId)?.values() ?? []), ...landed(db, peerId)];
      } catch {
        return [];
      }
    },
    converged: (peerId, area, rel, hash) => {
      try {
        const k = memKey(peerId, area, rel);
        if (knownBase.get(k) === hash) return;
        const db = opts.db ?? mirrorDb();
        if (readBase(db, peerId, area, rel)?.hash !== hash) {
          const root = mirrorRootFor(area, opts);
          const abs = root ? resolveMirrorPath(root, rel) : null;
          const body = abs ? safeRead(abs) : null;
          // Only write when the bytes on disk ARE exactly that hash — the inventory may be one beat stale.
          if (!body || hashBytes(body) !== hash) return;
          writeBase(db, peerId, area, rel, hash, isMergeableText(body) ? body : null);
        }
        knownBase.set(k, hash);
      } catch {
        /* fail-open: a missing mark at worst means asking once too many, it does not kill the mirror phase */
      }
    },
    sent: (peerId, area, rel, hash) => {
      const k = memKey(peerId, area, rel);
      const list = (sentHashes.get(k) ?? []).filter((h) => h !== hash);
      list.push(hash);
      sentHashes.set(k, list.slice(-SENT_KEEP));
      saveSent(sentFile);
    },
    mayPush: (peerId) => {
      try {
        const cfg = lookup(peerId);
        // One-way: only the SOURCE machine may push. Source not declared ⇒ DO NOT push — better not to sync
        // than to guess who the owner is and overwrite someone's version.
        if (cfg.direction === "one-way") return !isSourcePeer(cfg.source, peerId);
        return true;
      } catch {
        return false;
      }
    },
  };
}

export type PeerSyncLookup = (peerId: string) => { direction: "two-way" | "one-way"; source?: string; origin?: string };

/** Is the other machine the SOURCE of a one-way pair. Compared with dashes removed, case-insensitive. */
function isSourcePeer(source: string | undefined, peerId: string): boolean {
  if (!source) return false;
  const n = (s: string): string => s.replace(/-/g, "").toUpperCase();
  return n(source) === n(peerId);
}

/**
 * UNPAIR A MACHINE ⇒ forget the whole mirror state of that machine: approval queue · `base` marks · the refused part.
 *
 * 🔴 The predecessor function (`clearPeerQueue`) existed since mirror was built but NO ONE CALLED IT (audit 25/09): after unpairing
 * a machine, its files waiting for approval still sat in *Machine cluster* and the Take button could still write them to disk. Old
 * `base` marks left behind meant the next re-pairing would classify by a meeting that no longer meant anything.
 * Fingerprints are compared in NORMALISED form (dashes removed, case-insensitive) — the ledger and the session may write them differently.
 */
export function forgetPeerMirror(db: MemoryDB, peerId: string): { queue: number; bases: number } {
  const norm = (s: string): string => s.replace(/[^A-Za-z0-9]/g, "").toUpperCase();
  const want = norm(peerId);
  const ids = new Set<string>();
  for (const tbl of ["peer_file_queue", "peer_file_state"]) {
    for (const id of db.prepare(`SELECT DISTINCT peer_id FROM ${tbl}`).pluck().all() as string[]) if (norm(id) === want) ids.add(id);
  }
  let queue = 0;
  let bases = 0;
  for (const id of ids) {
    queue += db.prepare("DELETE FROM peer_file_queue WHERE peer_id=?").run(id).changes;
    bases += db.prepare("DELETE FROM peer_file_state WHERE peer_id=?").run(id).changes;
    declined.delete(id);
  }
  for (const k of [...declined.keys()]) if (norm(k) === want) declined.delete(k);
  for (const m of [knownBase, sentHashes]) for (const k of [...m.keys()]) if (norm(k.split("\u0000")[0]) === want) m.delete(k);
  return { queue, bases };
}

/**
 * Have both sides CONVERGED — check ① of `§9.2`, the condition for flipping the source.
 * Wired 2026-10-05 through `setPeerDirection` (the full check; the queue count is the quick one).
 *
 * Returns the number of files that still differ. Flipping before convergence makes the new
 * source's first push carry the INCOMPLETE copy over the complete one, and nothing errors.
 */
export function divergentCount(mine: MirrorEntry[], theirs: MirrorEntry[]): number {
  // Only the areas this version mirrors: an older peer's inventory may still list `files/` (HP 18 took it out). A carried repo counts
  // once both machines have it: on a peer that takes no repo it is not a file still to come.
  return tallyAreas(mine, theirs)
    .filter((a) => MIRROR_AREAS.includes(a.area) || (isRepoArea(a.area) && a.mine > 0 && a.theirs > 0))
    .reduce((n, a) => n + a.differ, 0);
}

export interface AreaTally {
  area: MirrorArea;
  mine: number;
  theirs: number;
  /** Files with another content on the other side, or on one side only. */
  differ: number;
  /** One hash over every path and content of a side: equal hashes = the same files. */
  mineHash: string;
  theirsHash: string;
}

/** The two inventories side by side, area by area. */
export function tallyAreas(mine: Array<Pick<MirrorEntry, "area" | "rel" | "hash">>, theirs: Array<Pick<MirrorEntry, "area" | "rel" | "hash">>): AreaTally[] {
  const files = (l: typeof mine, area: MirrorArea): Map<string, string> => new Map(l.filter((e) => e.area === area).map((e) => [e.rel, e.hash ?? ""]));
  const one = (m: Map<string, string>): string => hashBytes(Buffer.from([...m].map(([rel, h]) => `${rel}\u0000${h}\n`).sort().join("")));
  return [...new Set([...mine, ...theirs].map((e) => e.area))].sort().map((area) => {
    const m = files(mine, area);
    const t = files(theirs, area);
    let differ = 0;
    for (const [rel, h] of m) if (t.get(rel) !== h) differ++;
    for (const rel of t.keys()) if (!m.has(rel)) differ++;
    return { area, mine: m.size, theirs: t.size, differ, mineHash: one(m), theirsHash: one(t) };
  });
}

// ── PEER INVENTORY + DIRECTION CHANGE (plan/24 §9.2 check ①) ─────────────────────────────
//
// The full convergence check needs the OTHER machine's inventory, which only exists inside a live
// session (`mfiles`). With the persistent link (§9.10) a session is nearly always open, so the last
// declared inventory is kept on disk — a derived file (rebuilt by the next round), not a second store.
// Only areas that CAN conflict are kept: `files/` is content-addressed and never diverges (§9.1).

export interface PeerInventory {
  at: string;
  /** `mtimeMs` = when the peer last changed the file (its own clock) — the "which edit came first" of §9.6b. */
  entries: Array<{ area: MirrorArea; rel: string; hash?: string; mtimeMs?: number }>;
}

function inventoryPath(machineDir = currentMemoryDir()): string {
  return join(machineDir, "peer-inventory.json");
}

function readInventories(file = inventoryPath()): Record<string, PeerInventory> {
  if (!existsSync(file)) return {};
  try {
    const j = JSON.parse(readFileSync(file, "utf8")) as Record<string, PeerInventory>;
    return j && typeof j === "object" ? j : {};
  } catch {
    return {}; // unreadable ⇒ "no inventory known", which blocks a flip — the safe side
  }
}

const normPeer = (id: string): string => id.replace(/-/g, "").toUpperCase();

/** Called by the session each time the peer declares its files. Failure never breaks the session. */
export function rememberPeerInventory(peerId: string, entries: MirrorEntry[], file = inventoryPath(), now = new Date()): void {
  try {
    const all = readInventories(file);
    all[normPeer(peerId)] = {
      at: now.toISOString(),
      entries: entries.map((e) => ({ area: e.area, rel: e.rel, hash: e.hash, mtimeMs: e.mtimeMs })),
    };
    writeFileAtomic(file, JSON.stringify(all));
  } catch {
    /* derived state: next round writes it again */
  }
}

export function peerInventory(peerId: string, file = inventoryPath()): PeerInventory | null {
  return readInventories(file)[normPeer(peerId)] ?? null;
}

export type DirectionResult =
  | { ok: true; direction: "two-way" | "one-way"; source?: string; origin?: string }
  | { ok: false; reason: "pending" | "no-inventory" | "diverged"; count?: number; at?: string };

/**
 * THE one place that changes a pair's sync direction (constitution article 17: CLI and HTTP both call this).
 *
 * Going to one-way, or changing the source, is allowed only when both sides have converged:
 *   ① quick: no item of that peer is still waiting for review in the queue;
 *   ② full: this machine's files == the peer's last declared inventory (`divergentCount` = 0).
 * No inventory known ⇒ refuse: convergence cannot be proven, and an unproven flip is the silent
 * overwrite this check exists to stop. Back to two-way is always allowed (nothing gets overwritten).
 */
export function setPeerDirection(
  peerId: string,
  want: { direction: "two-way" | "one-way"; source?: string; origin?: string },
  opts: { db?: MemoryDB; mine?: MirrorEntry[]; inventoryFile?: string; repoRoot?: string; storeRoot?: string } = {},
): DirectionResult {
  if (want.direction === "one-way") {
    const cur = getPeerSync(peerId);
    const same = cur.direction === "one-way" && cur.source && want.source && normPeer(cur.source) === normPeer(want.source);
    if (!same) {
      const db = opts.db ?? mirrorDb();
      const pending = listQueue(db, peerId).length;
      if (pending > 0) return { ok: false, reason: "pending", count: pending };
      const inv = peerInventory(peerId, opts.inventoryFile);
      if (!inv) return { ok: false, reason: "no-inventory" };
      // production: the worker's inventory when it has one (a fresh scan on the event loop is seconds through a mount)
      const cached = !opts.repoRoot && !opts.storeRoot ? mirrorInventoryCached() : null;
      const mine = opts.mine ?? cached ?? scanMirror({ repoRoot: opts.repoRoot, storeRoot: opts.storeRoot }).entries;
      const diff = divergentCount(mine, inv.entries as MirrorEntry[]);
      if (diff > 0) return { ok: false, reason: "diverged", count: diff, at: inv.at };
    }
  }
  // Changing the origin of a two-way pair overwrites nothing by itself (no convergence check). Under the author policy the
  // caller then settles the waiting "same lines" rows by it (§9.6b), the replaced copy stashed first.
  setPeerSync(peerId, want.direction === "one-way" ? { direction: "one-way", source: want.source } : { direction: "two-way", origin: want.origin });
  const c = getPeerSync(peerId);
  return { ok: true, direction: c.direction, ...(c.source ? { source: c.source } : {}), ...(c.origin ? { origin: c.origin } : {}) };
}

// ── AUTO-APPROVE the two-way queue (plan/24 §9.6b) ──────────────────────────────────────────
//
// The queue is still the only door; the `mirrorAuto` setting only decides in place of the clicker. Every decision goes through
// `applyQueued` — so the lock "disk changed after receiving ⇒ do not overwrite" stays as is.
//   · `author`: the other side edited (we did not) ⇒ take · different hunks ⇒ merge · same hunk ⇒ the version EDITED FIRST wins: if we edited later then
//     our version is STASHED into `mirror-stash/` (a machine folder, not synced) to keep working on top of the new version; unknown which side
//     came first (missing edit time, or same time) ⇒ ask. Both machines compute the same winner so they converge by themselves.
//   · `fixed`: the chosen machine's version wins (this machine ⇒ keep this machine's version; the other machine ⇒ take, different hunks ⇒ merge); items from
//     a third machine when we are not the chosen machine ⇒ ask.
// "Later" items are not touched: the user already said to ask again when there is something new.

export interface AutoAction {
  at: string;
  peerId: string;
  area: string;
  rel: string;
  choice: ApplyChoice;
  why: string;
  stash?: string;
}
export interface AutoResult {
  applied: AutoAction[];
  left: number;
  errors: number;
}

const normId = (s: string): string => s.replace(/-/g, "").toUpperCase();
/** Does one text only ADD lines to the other (the other's lines appear in it, in order)? "mine" · "theirs" · null. */
export function growth(mine: Buffer | null, theirs: Buffer | null): "mine" | "theirs" | null {
  if (!mine || !theirs) return null;
  const a = splitLines(mine), b = splitLines(theirs);
  const within = (small: string[], big: string[]): boolean => {
    let i = 0;
    for (const l of big) if (i < small.length && l === small[i]) i++;
    return i === small.length;
  };
  if (a.length > b.length && within(b, a)) return "mine";
  if (b.length > a.length && within(a, b)) return "theirs";
  return null;
}
/** This machine's device ID. index.ts imports this module; the call happens at run time, so the cycle is harmless. */
function selfDeviceId(): string {
  return channelIdentity().deviceId;
}

/** The choice the policy makes for one queued row, or null (ask). Pure — the tests drive it directly. */
export function autoChoice(
  row: Pick<QueueRow, "peerId" | "verdict">,
  policy: MirrorAuto,
  selfId: string,
  when: { mine: number | null; theirs: number | null; grown?: "mine" | "theirs" | null; drops?: boolean; origin?: string | null },
): { choice: ApplyChoice; why: string; stashMine?: boolean } | null {
  if (policy.mode === "fixed" && policy.machine) {
    const fixed = normId(policy.machine);
    if (fixed === normId(row.peerId)) {
      return row.verdict === "merge" ? { choice: "merged", why: "fixed: merged both" }
        : { choice: "theirs", why: "fixed: the chosen machine's version", stashMine: row.verdict === "block" };
    }
    if (fixed === normId(selfId)) {
      return row.verdict === "merge" ? { choice: "merged", why: "fixed: merged both" } : { choice: "mine", why: "fixed: this machine's version" };
    }
    return null;
  }
  if (policy.mode === "author") {
    if (when.drops) return null; // the change log would lose entries: a person decides
    if (row.verdict === "take") return { choice: "theirs", why: "author: only the other machine changed it" };
    if (row.verdict === "merge") return { choice: "merged", why: "author: different lines, merged both" };
    // One side only ADDS to the other ⇒ it carried on from it: the longer one wins. (An old copy of this machine's own file
    // coming back is caught earlier still, at the receive door, by the persisted sent memory.)
    if (when.grown === "mine") return { choice: "mine", why: "author: this machine's version only adds to the other's" };
    if (when.grown === "theirs") return { choice: "theirs", why: "author: the other version only adds to this machine's" };
    // Both machines really edited the same lines. File times cannot say who edited first: a machine that RECEIVED a copy
    // stamps it with the time of receipt (2026-10-14: an old copy read as "earlier" and won, twice). The pair's ORIGIN
    // machine (§9.2) is the answer the user already gave to "which machine's copy" - asking again after choosing automatic
    // settling AND an origin is the bug the PC user reported 2026-11-22 (05_TODO, 06_CHANGES, .seen.json kept asking).
    // No origin on the pair ⇒ ASK.
    if (when.origin && normId(when.origin) === normId(row.peerId)) {
      return { choice: "theirs", why: "author: same lines, the pair's origin machine wins", stashMine: true };
    }
    if (when.origin && normId(when.origin) === normId(selfId)) {
      return { choice: "mine", why: "author: same lines, this machine is the pair's origin" };
    }
    return null;
  }
  return null;
}

function stashDir(): string {
  return join(currentMemoryDir(), "mirror-stash");
}
const AUTO_LOG = (): string => join(currentMemoryDir(), "mirror-auto-log.json");

export function autoLog(file = AUTO_LOG()): AutoAction[] {
  try {
    const j = JSON.parse(readFileSync(file, "utf8")) as AutoAction[];
    return Array.isArray(j) ? j : [];
  } catch {
    return [];
  }
}
function appendAutoLog(acts: AutoAction[], file = AUTO_LOG()): void {
  if (!acts.length) return;
  try {
    writeFileAtomic(file, JSON.stringify([...acts.reverse(), ...autoLog(file)].slice(0, 50)));
  } catch {
    /* the log is a convenience; the decision itself is already on disk */
  }
}

/** The change log of a repo only grows, so a version without an entry this machine has is never taken by the machine alone (13/12 and 24/12: an old
 *  copy was, as "only they changed it"; the causes are closed in `freshenRow` and in the `sent` memory, this is the net under them). */
const CHANGE_LOG = /(?:^|\/)\d\d_CHANGES\.md$/;
/** Is an entry heading of this machine's log missing from the other version? */
export function dropsEntries(mine: Buffer, theirs: Buffer | null): boolean {
  if (!theirs) return false;
  const heads = (b: Buffer): string[] => b.toString("utf8").split(/\r?\n/).filter((l) => l.startsWith("## "));
  const there = new Set(heads(theirs));
  return heads(mine).some((h) => !there.has(h));
}

/** Settle the waiting rows (of one peer, or all) by the policy. Fail-open per row: an error leaves the row waiting. */
export function autoResolve(
  db: MemoryDB,
  policy: MirrorAuto,
  selfId: string,
  opts: MirrorOpts & { peerId?: string; inventoryFile?: string; logFile?: string; stashRoot?: string; peerSync?: PeerSyncLookup } = {},
): AutoResult {
  const out: AutoResult = { applied: [], left: 0, errors: 0 };
  if (policy.mode === "ask") {
    out.left = listQueue(db, opts.peerId).filter((r) => !r.dismissedAt).length;
    return out;
  }
  for (const row of listQueue(db, opts.peerId, { ...opts, freshen: true })) {
    if (row.dismissedAt) continue;
    const pair = (opts.peerSync ?? getPeerSync)(row.peerId);
    if (pair.direction !== "two-way") { out.left++; continue; }
    const root = mirrorRootFor(row.area, opts);
    const abs = root ? resolveMirrorPath(root, row.rel) : null;
    const mine = ((): number | null => {
      try { return abs && existsSync(abs) ? statSync(abs).mtimeMs : null; } catch { return null; }
    })();
    const inv = peerInventory(row.peerId, opts.inventoryFile);
    const theirs = inv?.entries.find((e) => e.area === row.area && e.rel === row.rel)?.mtimeMs ?? null;
    const grown = row.verdict === "block" && abs && existsSync(abs) ? growth(readFileSync(abs), queueBodies(db, row.id).theirs) : null;
    const drops = row.verdict === "take" && CHANGE_LOG.test(row.rel) && abs !== null && existsSync(abs) && dropsEntries(readFileSync(abs), queueBodies(db, row.id).theirs);
    const pick = autoChoice(row, policy, selfId, { mine, theirs, grown, drops, origin: pair.origin ?? null });
    if (!pick) { out.left++; continue; }
    let stash: string | undefined;
    if ((pick.stashMine || pick.choice !== "mine") && abs && existsSync(abs)) { // any automatic overwrite keeps the replaced bytes (13/12: two ledgers lost on a "take")
      const stamp = new Date().toISOString().replace(/[:.]/g, "-");
      stash = join(opts.stashRoot ?? stashDir(), row.area, `${row.rel}.${stamp}`);
      try {
        mkdirSync(dirname(stash), { recursive: true });
        writeFileAtomic(stash, readFileSync(abs));
      } catch {
        out.errors++; out.left++; continue; // no stash, no overwrite: the later edit must never be lost
      }
    }
    const r = applyQueued(db, row.id, pick.choice, opts, row.verdict);
    if (!r.ok) { out.errors++; out.left++; continue; }
    out.applied.push({ at: new Date().toISOString(), peerId: row.peerId, area: row.area, rel: row.rel, choice: pick.choice, why: pick.why, ...(stash ? { stash } : {}) });
  }
  appendAutoLog([...out.applied], opts.logFile);
  return out;
}
