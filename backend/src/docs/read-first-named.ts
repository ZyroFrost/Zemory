// THE LAWS NAMED TO A SESSION, and the mark every printed law carries (Rule_Gate_59 Do 6). A reminder that names a law used to be a note: one
// session saw "Not read whole in this session yet" more than ten times in forty minutes and wrote a constitution article all the same, with none of
// those laws read. Whoever names a law now puts it on the session's own list, and the read-first latch (read-first-laws-src.ts) holds a call that
// changes something until each law on the list was read whole.
//
// The list is one line a law, "<ms> <file>", only ever added to, so two hooks that run at once lose nothing. It lies in the temp folder beside the
// list of the laws a block pointed at (act-door-src.ts). Fail-open (HP article 9): a list that cannot be written or read names nothing.
import { appendFileSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";

/** The mark on every text that prints a law: in Vietnamese for the person who reads the terminal, in English for the agent. */
export const VITAL_MARK = "⛔ SỐNG CÒN CỦA CẢ HỆ THỐNG, CỰC KỲ QUAN TRỌNG · VITAL TO THE WHOLE SYSTEM";
/** The mark with its order, for a law not read yet. */
export const VITAL = VITAL_MARK + ": đọc trọn ngay, cấm lướt qua, cấm tự ý làm sai (read it whole now, with Read; no agent passes over it or acts against it).";

const listOf = (sid: string, ext: string): string => (/^[\w-]+$/.test(sid) ? join(tmpdir(), "zemory-law-read", sid + ext) : "");

/** Puts laws on the list of this session, each with the time: one named before the last context compaction is asked for no more, unless named again. */
export function nameLaws(sid: string, files: string[]): void {
  const f = listOf(sid, ".named");
  if (!f || !files.length) return;
  try { mkdirSync(dirname(f), { recursive: true }); appendFileSync(f, files.map((x) => `${Date.now()} ${x}\n`).join("")); } catch { /* fail-open */ }
}

/** After a context compaction a law read before it is not read any more: its words are gone from the context. Empties the guard's list of laws
 *  read (act-door-src.ts lawState); the laws it still waits for stay. */
export function forgetReads(sid: string): void {
  const f = listOf(sid, ".json");
  if (!f) return;
  try { writeFileSync(f, JSON.stringify({ pending: JSON.parse(readFileSync(f, "utf8")).pending ?? [], read: [] })); } catch { /* nothing read yet */ }
}
