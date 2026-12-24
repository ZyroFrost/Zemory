// Rule_Gate_79_HarnessEdit at the end of a turn. The guard lets a part of HS change when the agent quotes words the person typed (relayed-word.ts
// standsOn). The machine checks that the words are theirs, answer this part and were not taken back; that they mean yes is the agent's reading, and the
// person may be away when it happens (25/12: "lỡ có con nào nhắc xong vẫn sai thì sao", "lúc t treo máy thì sao"). So the closing reply, the text they
// read when they are back, names each such part with the words it was changed on: a wrong reading is seen at once and one git revert undoes it.
import { resolve } from "node:path";
import { decidedPart, marksOf, namer, partOf, talkOf, type HsPart } from "./person-word.js";
import { quotesOf, relayedTalk, standsOn } from "./relayed-word.js";
import type { Call } from "./turn-evidence.js";

const STORE_PATH = /(?:[A-Za-z]:|\/)?[\w./\\-]*docs_template[\\/]_Store[\\/][\w./\\-]+/g;
/** a shell command that writes; one that only reads a part changes nothing */
const WRITES = /\bsed\s+(?:-\S+\s+)*-i|\bperl\s+-\S*i|[^\d&<>-]>{1,2}\s*[^&\s]|(?:^|[\s;&|(])(?:cp|mv|rm|tee|touch|mkdir)(?=\s)|\bgit\s(?:\S+\s+)*?(?:mv|rm|commit|apply|merge|revert|cherry-pick)\b|write|(?:set|add|clear)-content|out-file|(?:copy|move|remove|rename|new)-item|open\([^)\n]*,\s*["'][wax]/i;

/** The parts of HS the calls of this turn wrote into. */
export function hsWritten(calls: Call[], root: string): HsPart[] {
  const parts = new Map<string, HsPart>();
  for (const c of calls) {
    if (c.error) continue;
    const cmd = typeof c.input.command === "string" ? c.input.command : "", file = String(c.input.file_path ?? "");
    const paths = /^(?:Write|Edit|MultiEdit)$/.test(c.name) ? [file] : cmd && WRITES.test(cmd) ? [...cmd.matchAll(STORE_PATH)].map((m) => m[0].replace(/^\/([a-z])\//i, "$1:/")) : [];
    for (const p of paths) { const part = p ? partOf(resolve(root || ".", p)) : null; if (part && part.name !== "HS") parts.set(part.name, part); }
  }
  return [...parts.values()];
}

/** null = every part of HS changed this turn was decided by words the machine reads itself, or the reply names it with the words it was changed on. */
export function replyReading(file: string, calls: Call[], reply: string, root = ""): string | null {
  const parts = hsWritten(calls, root);
  if (!parts.length) return null;
  const tail: string[] = [], talk = talkOf(file, tail), relayed = relayedTalk(file), lines = reply.normalize("NFC").split("\n");
  const silent = parts.filter((p) => {
    if (decidedPart(p, talk) || decidedPart(p, relayed) || !standsOn(file, talk, tail, p)) return false;
    const named = namer(p), marks = marksOf(p);
    return !lines.some((l) => (named(l) || (marks !== null && marks.test(l))) && quotesOf(l).length > 0);
  });
  return silent.length ? "Rule_Gate_79_HarnessEdit: " + silent.map((p) => p.name).join(", ") + " changed on your own reading of the person's words, and this reply does not say so. They may have been away: " +
    "name each part in the closing reply, one line with what changed and the words you went by in double quotes (Do 5), so a wrong reading is seen and taken back." : null;
}
