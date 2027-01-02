// When did the person last type into a session? A letter to a repo goes to the session they are in, titled or not (02/01: one went to the older of two open
// sessions, because the one in use had no title yet). Read from the end of the transcript, which can reach hundreds of MB.
import { closeSync, fstatSync, openSync, readSync } from "node:fs";
import { OPENED, typedBy, wordsOf } from "../docs/person-word.js";
import type { PeerSession } from "./send-guard.js";

const CHUNK = 1 << 20;
/** A turn that wrote more than this since their last line: the session counts as one they did not type into. */
const FAR = 256 << 20;
/** The first line of a conversation that goes on from one they were in: theirs went on here. */
const WENT_ON = /rồi tự \/clear bằng zemory next/;

/** The time of this line (ms) when the person typed it, or 0. */
function typedLine(line: string): number {
  if (!/"type":"user"|"queued_command"/.test(line) || line.includes('"type":"tool_result"')) return 0;
  try {
    const o = JSON.parse(line), typed = typedBy(o);
    if (o.isSidechain || !(WENT_ON.test(wordsOf(o.message?.content)) || (typed && !OPENED.test(typed)))) return 0;
    return Date.parse(o.timestamp ?? o.attachment?.timestamp) || 0;
  } catch {
    return 0; // a torn line
  }
}

/** The time of the last line the person typed into this transcript (ms), or 0. */
export function lastTypedAt(file: string, chunk = CHUNK): number {
  let fd: number;
  try { fd = openSync(file, "r"); } catch { return 0; }
  try {
    const size = fstatSync(fd).size;
    let rest: Buffer[] = []; // the head of the line whose start was not read yet, in order
    for (let end = size; end > 0 && size - end < FAR; ) {
      const at = Math.max(0, end - chunk), buf = Buffer.alloc(end - at);
      readSync(fd, buf, 0, buf.length, at);
      end = at;
      const first = at > 0 ? buf.indexOf(10) : -1;
      if (at > 0 && first < 0) { rest.unshift(buf); continue; }
      const lines = Buffer.concat([buf.subarray(first + 1), ...rest]).toString("utf8").split("\n");
      for (let i = lines.length - 1; i >= 0; i--) {
        const t = typedLine(lines[i]);
        if (t) return t;
      }
      rest = at > 0 ? [buf.subarray(0, first)] : [];
    }
    return 0;
  } catch {
    return 0;
  } finally {
    closeSync(fd);
  }
}

/** Marks the session of each repo a letter goes to: the one the person typed into last, titled or not. Nobody typed into any of them ⇒ the newest date in the
 *  title, a tie to the most recent activity; no dated title either ⇒ none. Returns them by repo, that one first, then the one typed into before it. */
export function choosePeers(peers: PeerSession[], fileOf: (p: PeerSession) => string): PeerSession[] {
  const byRepo = new Map<string, PeerSession[]>();
  for (const p of peers) {
    const k = p.cwd.toLowerCase().replace(/[\\/]+$/, "");
    byRepo.set(k, [...(byRepo.get(k) ?? []), p]);
  }
  for (const group of byRepo.values()) {
    if (group.length > 1) for (const p of group) p.lastTyped = lastTypedAt(fileOf(p));
    group.sort((a, b) => (b.lastTyped ?? 0) - (a.lastTyped ?? 0) || (b.titleDate ?? 0) - (a.titleDate ?? 0) || b.lastActive - a.lastActive);
    const one = group.find((p) => p.lastTyped || p.titleDate !== null);
    if (one) one.chosen = true;
  }
  return peers.sort((a, b) => a.repo.localeCompare(b.repo) || Number(b.chosen) - Number(a.chosen) || (b.lastTyped ?? 0) - (a.lastTyped ?? 0));
}
