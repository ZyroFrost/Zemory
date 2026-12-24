/**
 * plan/45 §3 - does an open session at rest wait for the person's answer? Claude Code says "waiting" only for a permission prompt;
 * an agent that ended its turn with a question reads as idle (24/12, this machine: 3 of the 5 idle sessions had asked something).
 * Asking = since the person's last word, a turn ended with a question to them. A letter that wakes the agent afterwards does not
 * answer it; a line the person typed, or wrote on the Chat page or a phone (a letter from `<host>/user`), does.
 */
import { statSync } from "node:fs";
import { LOG_LINE, transcriptOf, typedBy, wordsOf, type Row } from "../../docs/person-word.js";
import { prose, WAITS } from "../../docs/reply-claims.js";
import { tailOf } from "../../docs/session-closed.js";

const FIRST_READ = 256 * 1024, MAX_READ = 4 * 1024 * 1024;
/** A letter of the person as the mailbox prints it, read on the raw line, where a newline is \n written out. */
const FROM_PERSON = /── mail [0-9a-f-]{36}(?:\\n|\s)+from (?:[^\s\\]+\/user|phone-[^\s\\]+)(?=[\s/\\])/i;

/** The question to the person at the end of a reply, or the line saying it waits for them; "" = nothing is asked. What is quoted
 *  or in code is not asked. The Chat page shows it beside the agent (plan/45 §3), so it is one plain line. */
export function questionOf(reply: string): string {
  const own = (l: string): string => l.replace(/"[^"\n]*"|“[^”\n]*”|`[^`\n]*`/g, "");
  const tail = prose(reply).filter((l) => l.trim()).slice(-6);
  const asks = tail.filter((l) => /\?(?=[\s)*_]|$)/.test(own(l))), line = asks.length ? asks[asks.length - 1] : tail.filter((l) => WAITS.test(own(l))).pop();
  if (!line) return "";
  const plain = line.replace(/[*_`#>]+/g, "").replace(/^\s*(?:\d+[.)]|[-•])\s+/, "").trim();
  const said = plain.split(/(?<=[.!?])\s+/).filter((x) => x.endsWith("?")).pop() ?? plain; // the asking sentence, without what stands around it
  return said.length > 200 ? said.slice(0, 199) + "…" : said || "?";
}

/** The question still open · "" = the person has spoken since · null = these lines reach neither, read further back. */
export function openQuestion(lines: string[]): string | null {
  let ended = true; // read from the end: the next words of the agent are the last ones of a turn
  for (let i = lines.length - 1; i >= 0; i--) {
    const line = lines[i];
    if (!line || LOG_LINE.test(line)) continue;
    if (FROM_PERSON.test(line)) return "";
    let o: Row;
    try { o = JSON.parse(line); } catch { continue; }
    if (o.isSidechain) continue;
    if (o.type === "system" && o.subtype === "turn_duration") ended = true;
    else if (o.type === "assistant") {
      const said = ended ? wordsOf(o.message?.content).trim() : "";
      if (!said) continue;
      ended = false;
      const q = questionOf(said);
      if (q) return q;
    } else if (typedBy(o)) return "";
  }
  return null;
}

const files = new Map<string, string>(), seen = new Map<string, { size: number; at: number; ask: string }>();

/** What this session asks the person and still waits for; "" = nothing. Its record is read again only after it grew. */
export function askOf(session: string): string {
  try {
    const file = files.get(session) || transcriptOf(session);
    if (!file) return "";
    files.set(session, file);
    const { size, mtimeMs: at } = statSync(file), old = seen.get(session);
    if (old && old.size === size && old.at === at) return old.ask;
    let found: string | null = null;
    for (let n = FIRST_READ; found === null && n <= MAX_READ; n *= 4) {
      const lines = tailOf(file, size, Math.min(n, size)).split("\n");
      found = openQuestion(n < size ? lines.slice(1) : lines); // the first line of a part is cut
      if (n >= size) break;
    }
    seen.set(session, { size, at, ask: found ?? "" });
    return found ?? "";
  } catch {
    return ""; // the record cannot be read now: the host's own word stands
  }
}
