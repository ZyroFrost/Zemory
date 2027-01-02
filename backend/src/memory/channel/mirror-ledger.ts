// The two ledgers of a repo in the mirror (plan/24 §9.6b). Both machines write in them all day, each its own items, so neither
// whole copy may replace the other: 02/01 the origin machine's copy took the other machine's handover block out of 04_TODO.
// Also how two versions of a file compare. Pure functions, no state.
import { hunks, type Hunk } from "../../docs/standard.js";
import { mergedText, splitLines } from "./mirror-merge.js";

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

/** The change log of a repo only grows, so a version without an entry this machine has is never taken by the machine alone (13/12 and 24/12: an old
 *  copy was, as "only they changed it"; the causes are closed in `freshenRow` and in the `sent` memory, this is the net under them). */
export const CHANGE_LOG = /(?:^|\/)\d\d_CHANGES\.md$/;
/** Is an entry heading of this machine's log missing from the other version? */
export function dropsEntries(mine: Buffer, theirs: Buffer | null): boolean {
  if (!theirs) return false;
  const heads = (b: Buffer): string[] => b.toString("utf8").split(/\r?\n/).filter((l) => l.startsWith("## "));
  const there = new Set(heads(theirs));
  return heads(mine).some((h) => !there.has(h));
}

/** `docs/agent/NN_TODO.md` and `NN_CHANGES.md`, of this repo or a carried one; their archive is not one. */
export function isLedger(rel: string): boolean {
  return /(?:^|\/)agent\/\d\d_(?:TODO|CHANGES)\.md$/.test(rel.replace(/\\/g, "/"));
}

/** The bytes of both copies merged, in this machine's line endings; null when one of them is missing or is no text. */
export function ledgerMerge(base: Buffer | null, mine: Buffer | null, theirs: Buffer | null, originIsPeer: boolean): Buffer | null {
  if (!mine || !theirs || mine.includes(0) || theirs.includes(0)) return null;
  const m = splitLines(mine), t = splitLines(theirs);
  return mergedText(mergeLedger(base ? splitLines(base) : null, originIsPeer ? t : m, originIsPeer ? m : t), mine);
}

/**
 * Walks the last common version line by line. A line either machine dropped is dropped; where both wrote, the lines of `first`
 * (the pair's origin machine) stand before the lines only `second` wrote. An item both edited stays in both wordings: the
 * session that reads the ledger drops one. Both machines name the same `first`, so both reach the same bytes. No common version
 * known ⇒ the lines both copies share stand in for it, and nothing is dropped.
 */
export function mergeLedger(base: string[] | null, first: string[], second: string[]): string[] {
  const common = base ?? outside(first, hunks(first, second));
  const hf = hunks(common, first), hs = hunks(common, second);
  const atF = new Map(hf.map((h) => [h.start, h.lines])), atS = new Map(hs.map((h) => [h.start, h.lines]));
  const kept = new Set(outside(common.map((_, i) => i), [...hf, ...hs]));
  const inFirst = new Set(first);
  const out: string[] = [];
  for (let i = 0; i <= common.length; i++) {
    out.push(...(atF.get(i) ?? []));
    const s = atS.get(i) ?? [];
    // Alone at this place the second machine's lines go in as written; beside the first's, only the ones it does not have.
    if (hf.some((h) => i >= h.start && i <= h.end)) addNew(out, s, inFirst);
    else out.push(...s);
    if (kept.has(i)) out.push(common[i]);
  }
  return out;
}

/** The items of `list` no hunk covers. */
function outside<T>(list: T[], hs: Hunk[]): T[] {
  return list.filter((_, i) => !hs.some((h) => i >= h.start && i < h.end));
}

/** Append the lines `have` lacks, one blank line where the writer had blank lines. */
function addNew(out: string[], lines: string[], have: ReadonlySet<string>): void {
  let blank = false, any = false;
  const gap = (): void => {
    if (blank && out.at(-1)?.trim()) out.push("");
    blank = false;
  };
  for (const l of lines) {
    if (!l.trim()) { blank = true; continue; }
    if (have.has(l)) continue;
    gap();
    out.push(l);
    any = true;
  }
  if (any) gap();
}
