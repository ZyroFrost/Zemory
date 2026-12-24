// Rule_Gate_79_HarnessEdit Do 1 with Rule_Gate_61_HookSafetyNet Do 6: the person's words typed in another session count here when they reach
// this one quoted verbatim with the name of that session - in a letter, a message, or the newest handover block of this repo's own ledger,
// left by the session before - and that session's own transcript, the source Global Memory is built from, holds them as a line the person typed.
// Such a line is judged where it was typed: it answers what the agent had said before it THERE, never what the quoting text puts beside it
// (24/12: an "ok" typed for another table opened law 27 when a letter about law 27 quoted it). A paraphrase, a quote no transcript holds
// and the agent's own words count for nothing. guard.cjs and precommit-guard.cjs hold these functions after person-word.ts.
import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import { LOG_LINE, OPENED, decidedPart, partOf, scriptOf, talkOf, wordsOf, type HsPart, type Row, type Talk } from "./person-word.js";

/** A session title as zemory gives it: <Repo>_<Brand>_<d-m-yyyy>, with the day's counter. */
export const SESSION_NAME = /(?<![\w-])[A-Za-z][\w-]*_(?:Claude|Codex)_\d{1,2}-\d{1,2}-\d{4}(?:_\d+)?(?![\w-])/g;
export const flatOf = (t: string): string => t.normalize("NFC").toLowerCase().replace(/\s+/g, " ").trim();
/** a message with nothing but these words, whatever closes it: "duyệt.", "ok!" */
export const bareOf = (t: string): string => flatOf(t).replace(/[\s\p{P}]+$/u, "");

/** The newest handover block of a ledger as a Read shows it, one line per bullet: the first heading with an arrow, to the next of its level. */
export function handoverOf(read: string): string {
  const lines = read.split("\n").map((l) => l.replace(/^\s*\d+[\t→]/, "")), at = lines.findIndex((l) => /^#{1,4} .*▶/.test(l));
  if (at < 0) return "";
  const depth = (/^#+/.exec(lines[at]) || [""])[0].length, next = new RegExp("^#{1," + depth + "} "), end = lines.findIndex((l, i) => i > at && next.test(l));
  return lines.slice(at, end < 0 ? lines.length : end).join("\n").replace(/\n\s+(?![-*•]\s|\d+\.\s)/g, " ");
}

/** The texts other sessions left for this one, in its transcript: letters, messages, the task it was opened with, the handover block it read.
 *  Never the agent's own words. */
export function relaysOf(file: string): string[] {
  const out: string[] = [], ledger: string[] = [];
  for (const line of fs.readFileSync(file, "utf8").split("\n")) {
    const agent = line.includes('"type":"assistant"');
    if (LOG_LINE.test(line) || !(agent ? line.includes('"name":"Read"') && line.includes("04_TODO.md") : /── mail |cross-session-message|bằng zemory next|(?:Cần|Need) [_A-Za-z][\w.-]*\s*:|[\w.-] nhờ\s*:/.test(line) || ledger.some((id) => line.includes(id)))) continue;
    let o: Row;
    try { o = JSON.parse(line); } catch { continue; }
    if (o.isSidechain) continue;
    const c = o.type === "attachment" ? o.attachment && (o.attachment.prompt || o.attachment.content) : o.message && o.message.content;
    for (const x of Array.isArray(c) ? c : [{ type: "text", text: typeof c === "string" ? c : "" }]) {
      if (agent) { if (x && x.type === "tool_use" && x.name === "Read" && /docs[\\/]agent[\\/]04_TODO\.md$/.test((x.input && x.input.file_path) || "")) ledger.push(x.id); continue; }
      const t = (x && x.type === "tool_result" ? wordsOf(x.content) : x && x.type === "text" ? x.text || "" : "").normalize("NFC");
      if (/── mail |<cross-session-message/.test(t) || (x && x.type === "text" && OPENED.test(t))) out.push(t);
      else if (x && x.type === "tool_result" && !x.is_error && ledger.includes(x.tool_use_id)) out.push(handoverOf(t));
    }
  }
  return out.filter(Boolean);
}

/** The quotes of a text: «…», “…”, "…". */
export function quotesOf(text: string): string[] {
  return [...text.matchAll(/«([^»\n]{2,})»|“([^”\n]{2,})”|"([^"\n]{2,})"/g)].map((m) => (m[1] || m[2] || m[3]).trim());
}

/** The transcripts that carry this title. The folder of a repo's transcripts ends with the repo's name; a title no such folder holds is looked for in all. */
export function transcriptsOf(title: string): string[] {
  const base = path.join(process.env.CLAUDE_CONFIG_DIR || path.join(os.homedir(), ".claude"), "projects"), mark = '"customTitle":"' + title + '"', repo = title.split("_")[0].toLowerCase();
  if (!fs.existsSync(base)) return [];
  const since = Date.now() - 60 * 864e5, dirs = fs.readdirSync(base), own = dirs.filter((d) => d.toLowerCase() === repo || d.toLowerCase().endsWith("-" + repo));
  const carries = (f: string): boolean => {
    try {
      const st = fs.statSync(f);
      if (st.mtimeMs < since) return false;
      const fd = fs.openSync(f, "r"), len = Math.min(st.size, 1 << 19), head = Buffer.alloc(len), tail = Buffer.alloc(len);
      fs.readSync(fd, head, 0, len, 0); fs.readSync(fd, tail, 0, len, st.size - len); fs.closeSync(fd);
      return head.includes(mark) || tail.includes(mark);
    } catch { return false; }
  };
  const titled = (among: string[]): string[] => among.flatMap((d) => {
    try { return fs.readdirSync(path.join(base, d)).filter((n) => n.endsWith(".jsonl")).map((n) => path.join(base, d, n)).filter(carries); } catch { return []; }
  });
  const found = titled(own);
  return found.length ? found : titled(dirs.filter((d) => !own.includes(d)));
}

/** Does a line the person typed hold one of these quotes? A quote cut with "…" stands when its pieces come in order in one line; one under
 *  eight letters only when it is the whole line. */
export function holdsQuote(quotes: string[]): (typed: string) => boolean {
  const cut = quotes.map((q) => flatOf(q).split(/\s*(?:…|\.{3})\s*/).filter(Boolean)).filter((p) => p.length);
  return (line) => { const typed = flatOf(line); return cut.some((p) => {
    if (!p.some((x) => x.length > 7)) return p.length === 1 && bareOf(p[0]).length > 1 && bareOf(typed) === bareOf(p[0]);
    let at = 0;
    return p.every((x) => { const i = typed.indexOf(x, at); at = i + x.length; return i >= 0; });
  }); };
}

/** What the person typed in the session of this title that holds one of these quotes, each line with what the agent had said before it there.
 *  `here` is the transcript asking: what was typed in it is read already. */
export function typedAt(title: string, quotes: string[], here = ""): Talk[] {
  const holds = holdsQuote(quotes);
  return transcriptsOf(title).filter((f) => path.basename(f) !== path.basename(here)).flatMap((f) => talkOf(f).filter((t) => holds(t.typed)));
}

/** The person's lines relayed into this transcript that their own session holds, each as it stood there. */
export function relayedTalk(file: string): Talk[] {
  const asked = new Map<string, Set<string>>();
  for (const r of relaysOf(file)) for (const t of r.match(SESSION_NAME) || []) { const set = asked.get(t) || new Set<string>(); for (const q of quotesOf(r)) set.add(q); asked.set(t, set); }
  return [...asked].flatMap(([t, q]) => (q.size ? typedAt(t, [...q], file) : []));
}

/** The parts of HS among these paths that the person has not decided, here or in words of theirs relayed verbatim. */
export function undecided(paths: string[], transcript: string): string[] {
  const parts = new Map<string, HsPart>();
  for (const p of paths) { const at = partOf(p); if (at) parts.set(at.name, at); }
  if (!parts.size) return [];
  const talk = talkOf(transcript);
  let left = [...parts.values()].filter((p) => !decidedPart(p, talk));
  if (left.length) { const relayed = relayedTalk(transcript); if (relayed.length) left = left.filter((p) => !decidedPart(p, relayed)); }
  return left.map((p) => p.name);
}

/** All of the above as plain script, after the source of person-word.ts. */
export const relayedWordSource = (): string => scriptOf({ SESSION_NAME }, { flatOf, bareOf }, [handoverOf, relaysOf, quotesOf, transcriptsOf, holdsQuote, typedAt, relayedTalk, undecided]);
