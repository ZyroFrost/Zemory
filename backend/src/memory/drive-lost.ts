// plan/08 §8c ⑤ - a block this machine appended to the shared channel and that later vanished from it. Google Drive syncs a
// whole file: another machine whose client still held an old copy appends onto it and wins, and this machine's block is gone
// from the channel while its watermark says it went - no later round ever carries those messages again (measured in
// test/drive-conflict.test.mjs case b: a fresh machine never got them). So each block this machine appends is noted (its
// signature and the first message id of its range); the next round looks for it in every `.enc` of the channel folder (a
// Drive conflicted copy counts: the merge reads it), and a block not found anywhere is sent again from the start of its range.
// Measured 12/12: block #47 of global_memory.009.enc (this laptop's, 892 messages) was still in the channel with its header
// intact, yet neither machine could decrypt it ("unable to authenticate data") - the PC never got those messages, and this
// machine skips its own block. So a block of ours found in the channel is also decrypted once, SETTLE_MS after it was noted;
// unreadable, it is sent again like a vanished one; readable, it is marked and not read again.
// Only blocks of the last LOOK_BACK_MS are looked for: the overwrite happens within a sync or two, and reading every block of
// a channel of several GB each round would cost more than it saves.
// The notes are rows of `sync_state` keyed `<wm>#own:<signature>|<from>`, the checked marks `<wm>#chk:<signature>`: this
// machine's own record, never travels.
import { closeSync, mkdtempSync, openSync, readdirSync, readSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { currentMemoryDb, openMemory } from "./db.js";
import { chunkSignature, decryptBundleToFile, listContainerChunks } from "./share.js";
import { Q } from "./store/queries.js";

export const LOOK_BACK_MS = 48 * 3600_000;
/** How long after a block was noted it is decrypted: Drive has written and re-read it by then. */
export const SETTLE_MS = 10 * 60_000;
/** A block larger than this is not read back (a baseline of hundreds of MB): it is only looked for, as before. */
const CHECK_MAX_BYTES = 64 * 1024 * 1024;

const prefix = (wm: string): string => `${wm}#own:`;
const checked = (wm: string): string => `${wm}#chk:`;

interface BlockAt { path: string; chunk: { index: number; offset: number; len: number } }
interface Note { sig: string; from: number; at: number }

/** After a block was proven in the channel: note it, and forget the notes older than the look-back. */
export function recordOwnBlock(dbPath: string | undefined, wm: string, sig: string, fromId: number, toId: number, now = Date.now()): void {
  if (!sig) return;
  const db = openMemory(dbPath ?? currentMemoryDb());
  try {
    // a block sent from message X carries every message after X: the notes it covers (a lost block sent again) are done
    for (const { bundle } of db.prepare(Q.ownBlockList).all(`${prefix(wm)}%`, "") as { bundle: string }[]) {
      if (Number(bundle.slice(bundle.lastIndexOf("|") + 1)) >= fromId) db.prepare(Q.ownBlockDrop).run(bundle);
    }
    db.prepare(Q.ownBlockNote).run(`${prefix(wm)}${sig}|${fromId}`, toId, new Date(now).toISOString());
    const cutoff = new Date(now - LOOK_BACK_MS).toISOString();
    db.prepare(Q.ownBlockPrune).run(`${prefix(wm)}%`, cutoff);
    db.prepare(Q.ownBlockPrune).run(`${checked(wm)}%`, cutoff);
  } finally {
    db.close();
  }
}

/** Every block in the channel folder by signature, conflicted copies included. null = the folder could not be read. */
function channelBlocks(dir: string): Map<string, BlockAt> | null {
  let names: string[];
  try {
    names = readdirSync(dir).filter((f) => f.endsWith(".enc"));
  } catch {
    return null;
  }
  const blocks = new Map<string, BlockAt>();
  for (const f of names) {
    const path = join(dir, f);
    try {
      for (const c of listContainerChunks(path)) blocks.set(chunkSignature(path, c), { path, chunk: c });
    } catch {
      /* not a container (an old single bundle) or vanished: it holds no block of ours */
    }
  }
  return blocks;
}

/** Does one block decrypt with this machine's key? true · false (it does not authenticate) · null (could not tell). */
export async function blockReadable(at: BlockAt, keyFile: string | undefined): Promise<boolean | null> {
  if (at.chunk.len > CHECK_MAX_BYTES) return null;
  let tmp = "";
  try {
    tmp = mkdtempSync(join(tmpdir(), "_scratch_ownchk-"));
    const buf = Buffer.alloc(at.chunk.len);
    const fd = openSync(at.path, "r");
    try { readSync(fd, buf, 0, at.chunk.len, at.chunk.offset); } finally { closeSync(fd); }
    writeFileSync(join(tmp, "block.enc"), buf);
    await decryptBundleToFile({ bundlePath: join(tmp, "block.enc"), keyFile }, join(tmp, "block.out"));
    return true;
  } catch (e) {
    // a missing key or an I/O error is not this block's fault: only the GCM tag failing marks it garbled
    return /unable to authenticate|unsupported state/i.test(e instanceof Error ? e.message : String(e)) ? false : null;
  } finally {
    if (tmp) rmSync(tmp, { recursive: true, force: true });
  }
}

function readNotes(wm: string, dbPath: string | undefined, now: number): { notes: Note[]; done: Set<string> } {
  const db = openMemory(dbPath ?? currentMemoryDb());
  try {
    const since = new Date(now - LOOK_BACK_MS).toISOString();
    const notes = (db.prepare(Q.ownBlockList).all(`${prefix(wm)}%`, since) as { bundle: string; updated_at: string }[])
      .map(({ bundle, updated_at }) => {
        const body = bundle.slice(prefix(wm).length), cut = body.lastIndexOf("|");
        return { sig: body.slice(0, cut), from: Number(body.slice(cut + 1)), at: Date.parse(updated_at) || 0 };
      })
      .filter((n) => n.sig && Number.isFinite(n.from));
    const marks = db.prepare(Q.ownBlockList).all(`${checked(wm)}%`, since) as { bundle: string }[];
    return { notes, done: new Set(marks.map((r) => r.bundle.slice(checked(wm).length))) };
  } finally {
    db.close();
  }
}

function markChecked(wm: string, dbPath: string | undefined, sigs: string[], now: number): void {
  if (!sigs.length) return;
  const db = openMemory(dbPath ?? currentMemoryDb());
  try {
    for (const sig of sigs) db.prepare(Q.ownBlockNote).run(`${checked(wm)}${sig}`, 0, new Date(now).toISOString());
  } finally {
    db.close();
  }
}

/**
 * The message id to export from when a block of this machine vanished from the channel or stays in it unreadable, or null when
 * every noted block is there and readable (or nothing is noted, or the folder cannot be read - never a guess that resends the
 * whole store).
 */
export async function lostOwnSince(dir: string, wm: string, dbPath: string | undefined, now = Date.now(), keyFile?: string): Promise<number | null> {
  const { notes, done } = readNotes(wm, dbPath, now);
  if (!notes.length) return null;
  const present = channelBlocks(dir);
  if (!present) return null;
  const lost = notes.filter((n) => !present.has(n.sig));
  const garbled: Note[] = [];
  const fine: string[] = [];
  for (const n of notes) {
    const at = present.get(n.sig);
    if (!at || done.has(n.sig) || now - n.at < SETTLE_MS) continue;
    const ok = await blockReadable(at, keyFile);
    if (ok === true) fine.push(n.sig);
    else if (ok === false) garbled.push(n);
  }
  markChecked(wm, dbPath, fine, now);
  if (!lost.length && !garbled.length) return null;
  const from = Math.min(...lost.concat(garbled).map((n) => n.from));
  if (lost.length) console.error(`[sync] shared channel: ${lost.length} block(s) of this machine vanished (Drive kept an older copy) - sending again from message #${from}.`);
  if (garbled.length) console.error(`[sync] shared channel: ${garbled.length} block(s) of this machine are in the channel but cannot be decrypted (Drive garbled them) - sending again from message #${from}.`);
  return from;
}
