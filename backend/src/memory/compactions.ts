// The compactions of a transcript, scanned INCREMENTALLY from `fromByte` (moved here from context-guard.ts, which had grown past
// the size cap of Rule_Gate_101; context-guard re-exports it).
//
// Number of times the session HAS BEEN COMPACTED + total tokens spent before each compaction.
// 🔴 Why it is needed (user settled 2026-09-02): *"you have to add it up if it ever ran compact, because compact squeezes it once
// and then it won't be accurate any more"*. `readContextUsage` returns the CURRENT level, and after compaction the context drops
// to ~30% — so a session compacted 3 times still shows "45%" and that number lies about the real size of the session.
// 🔴 Why INCREMENTAL rather than rescanning from the start: `compact_boundary` records are SCATTERED throughout the file so the
// tail cannot be read as in `readContextUsage`. Measured on the 40 newest transcripts: 220 MB, 2,630 ms to read them all
// (66 ms/file) — too costly to pay every turn. The caller keeps `scannedTo` and the next turn only reads the NEW part.
// `fromByte` larger than the file size (transcript replaced/truncated) ⇒ rescan from 0.
//
// 23/12 (the close point, docs/close-point.ts): the scan also gives the model that answered before each AUTOMATIC compaction
// with its size (the machine learns where each model really compacts), and whether harness-session-close ran after the last
// compaction it met (a session closed since its compaction is spent; one not closed is pushed to close at its close point).
import { closeSync, fstatSync, openSync, readSync } from "node:fs";

export interface CompactionScan {
  /** Number of compactions COUNTED in the scanned range. */
  count: number;
  /** Total `preTokens` of those compactions — tokens spent and then compacted away. */
  preTokensSum: number;
  /** Which byte the scan reached; pass it back next turn to read only the new part. */
  scannedTo: number;
  /** The automatic compactions of the range, each with the model that answered last before it ("" when unknown). */
  autos: Array<{ model: string; pre: number }>;
  /** A compaction was met in the range; `closedAfter`: harness-session-close ran after the last one of the range. */
  compacted: boolean;
  closedAfter: boolean;
  /** harness-session-close ran anywhere in the range. */
  closedAny: boolean;
  /** The last model that answered in the range ("" when none did). */
  model: string;
}

const CLOSE_SKILL = /"skill"\s*:\s*"harness-session-close"/;

export function scanCompactions(transcriptPath: string, fromByte = 0): CompactionScan | null {
  let fd: number;
  try {
    fd = openSync(transcriptPath, "r");
  } catch {
    return null;
  }
  const none = (scannedTo: number): CompactionScan => ({ count: 0, preTokensSum: 0, scannedTo, autos: [], compacted: false, closedAfter: false, closedAny: false, model: "" });
  try {
    const size = fstatSync(fd).size;
    // File got smaller / was replaced ⇒ the old mark is meaningless, rescan from the start.
    let start = fromByte > size ? 0 : Math.max(0, fromByte);
    if (start >= size) return none(size);
    // The caller puts `scannedTo` on a line boundary. A mark that is not steps back to the start of its line and never further:
    // the old 64 KB step back read whole lines before the mark again, counting a compaction twice and finding a close already
    // scanned (23/12: that close cancelled the close owed after the session crossed its close point).
    const OVERLAP = 64 * 1024;
    let cut = false;
    if (start > 0) {
      const back = Buffer.alloc(Math.min(OVERLAP, start));
      readSync(fd, back, 0, back.length, start - back.length);
      if (back[back.length - 1] !== 0x0a) {
        const nl = back.lastIndexOf(0x0a);
        cut = nl < 0; // a line longer than the window: its cut head is dropped below
        start = start - back.length + (nl < 0 ? 0 : nl + 1);
      }
    }
    const span = size - start;
    const buf = Buffer.alloc(span);
    readSync(fd, buf, 0, span, start);
    const lines = buf.toString("utf8").split("\n");
    if (cut) lines.shift();
    const out = none(0);
    for (const line of lines) {
      if (line.includes('"type":"assistant"')) {
        const m = /"model":"([^"]+)"/.exec(line);
        if (m && m[1].startsWith("claude")) out.model = m[1];
      }
      if (line.includes("harness-session-close") && CLOSE_SKILL.test(line)) {
        out.closedAny = true;
        out.closedAfter = true;
      }
      if (!line.includes("compact_boundary")) continue;
      try {
        const rec = JSON.parse(line.trim()) as { subtype?: string; compactMetadata?: { preTokens?: unknown; trigger?: unknown } };
        if (rec?.subtype !== "compact_boundary") continue;
        out.count++;
        out.compacted = true;
        out.closedAfter = false;
        const pre = rec?.compactMetadata?.preTokens;
        if (typeof pre === "number" && Number.isFinite(pre) && pre > 0) {
          out.preTokensSum += pre;
          if (rec?.compactMetadata?.trigger === "auto") out.autos.push({ model: out.model, pre });
        }
      } catch {
        /* half-written line (being written) ⇒ drop; next turn `scannedTo` has not passed it so nothing is lost */
      }
    }
    // `scannedTo` sits at the last complete LINE boundary, not EOF: the last line may still be half written.
    const lastNl = buf.lastIndexOf(0x0a);
    out.scannedTo = lastNl >= 0 ? start + lastNl + 1 : start;
    return out;
  } catch {
    return null;
  } finally {
    closeSync(fd);
  }
}
