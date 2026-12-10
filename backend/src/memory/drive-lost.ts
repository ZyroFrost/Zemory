// plan/08 §8c ⑤ - a block this machine appended to the shared channel and that later vanished from it. Google Drive syncs a
// whole file: another machine whose client still held an old copy appends onto it and wins, and this machine's block is gone
// from the channel while its watermark says it went - no later round ever carries those messages again (measured in
// test/drive-conflict.test.mjs case b: a fresh machine never got them). So each block this machine appends is noted (its
// signature and the first message id of its range); the next round looks for it in every `.enc` of the channel folder (a
// Drive conflicted copy counts: the merge reads it), and a block not found anywhere is sent again from the start of its range.
// Only blocks of the last LOOK_BACK_MS are looked for: the overwrite happens within a sync or two, and reading every block of
// a channel of several GB each round would cost more than it saves.
// The notes are rows of `sync_state` keyed `<wm>#own:<signature>|<from>`: this machine's own record, never travels.
import { readdirSync } from "node:fs";
import { join } from "node:path";
import { currentMemoryDb, openMemory } from "./db.js";
import { chunkSignature, listContainerChunks } from "./share.js";
import { Q } from "./store/queries.js";

export const LOOK_BACK_MS = 48 * 3600_000;

const prefix = (wm: string): string => `${wm}#own:`;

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
    db.prepare(Q.ownBlockPrune).run(`${prefix(wm)}%`, new Date(now - LOOK_BACK_MS).toISOString());
  } finally {
    db.close();
  }
}

/** Every block signature in the channel folder, conflicted copies included. null = the folder could not be read. */
function channelSignatures(dir: string): Set<string> | null {
  let names: string[];
  try {
    names = readdirSync(dir).filter((f) => f.endsWith(".enc"));
  } catch {
    return null;
  }
  const sigs = new Set<string>();
  for (const f of names) {
    const path = join(dir, f);
    try {
      for (const c of listContainerChunks(path)) sigs.add(chunkSignature(path, c));
    } catch {
      /* not a container (an old single bundle) or vanished: it holds no block of ours */
    }
  }
  return sigs;
}

/**
 * The message id to export from when a block of this machine vanished from the channel, or null when every noted block is
 * still there (or nothing is noted, or the folder cannot be read - never a guess that resends the whole store).
 */
export function lostOwnSince(dir: string, wm: string, dbPath: string | undefined, now = Date.now()): number | null {
  const db = openMemory(dbPath ?? currentMemoryDb());
  let notes: { sig: string; from: number }[];
  try {
    notes = (db.prepare(Q.ownBlockList).all(`${prefix(wm)}%`, new Date(now - LOOK_BACK_MS).toISOString()) as { bundle: string }[])
      .map(({ bundle }) => {
        const body = bundle.slice(prefix(wm).length), cut = body.lastIndexOf("|");
        return { sig: body.slice(0, cut), from: Number(body.slice(cut + 1)) };
      })
      .filter((n) => n.sig && Number.isFinite(n.from));
  } finally {
    db.close();
  }
  if (!notes.length) return null;
  const present = channelSignatures(dir);
  if (!present) return null;
  const lost = notes.filter((n) => !present.has(n.sig));
  if (!lost.length) return null;
  const from = Math.min(...lost.map((n) => n.from));
  console.error(`[sync] shared channel: ${lost.length} block(s) of this machine vanished (Drive kept an older copy) - sending again from message #${from}.`);
  return from;
}
