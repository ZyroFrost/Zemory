// Rule_Gate_79_HarnessEdit Do 1 with Rule_Gate_61_HookSafetyNet Do 6: the person's words typed in another session count here when they reach
// this one quoted verbatim with the name of that session - in a letter, a message, or the newest handover block of this repo's own ledger,
// left by the session before - and that session's own transcript, the source Global Memory is built from, holds them as a line the person typed;
// for a session that ran on another machine of theirs, Global Memory itself (talk-far.ts). Such a line is judged where it was typed: it answers what the agent had said before it THERE, never what the quoting text puts beside it
// (24/12: an "ok" typed for another table opened law 27 when a letter about law 27 quoted it). A paraphrase, a quote no transcript holds
// and the agent's own words count for nothing. What they wrote on the Chat page or their phone to a session that had closed, and this one took from the mailbox,
// is judged the same way, with no quote needed (person-letter.ts). guard.cjs and precommit-guard.cjs hold these functions after person-word.ts.
import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import { shownLetters } from "./person-letter.js";
import { farSessions, farWordSource, knownSessions, type KnownSession } from "./talk-far.js";
import { ASKS, BARE, BARS, BROAD, BY_LAW, CHANGE, DEMANDS, FILE_IN, HOLDS_BACK, HOLDS_OFF, LAW_WORD, LEAVES, LOG_LINE, OFFERS, OPENED, PRESSES, REFUSES, SAID_YES, YES, YES_IN, clausesOf, decidedPart, isAbout, marksOf, namer, partOf, scriptOf, spokenOf, subjectAsked, takesBack, talkOf, toThem, transcriptOf, wordsOf, type HsPart, type Row, type Talk } from "./person-word.js";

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

/** The transcripts that carry this title. The folder of a repo's transcripts ends with the repo's name; for a title no such folder holds Global Memory says where its sessions lie, and one
 *  it does not know either is looked for in all of them, a second and more on a machine with years of work. */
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
  const found = titled(own), known = found.length ? [] : knownSessions([title]);
  return found.length ? found : known.length ? known.map((s) => s.file).filter(Boolean) : titled(dirs.filter((d) => !own.includes(d)));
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

/** What the person typed in the session of this title that holds one of these quotes, each line with what the agent had said before it there and what they typed after it.
 *  `here` is the transcript asking: what was typed in it is read already. */
export function typedAt(title: string, quotes: string[], here = ""): Talk[] {
  const holds = holdsQuote(quotes);
  return talksAt(title, here).flat().filter((t) => holds(t.typed));
}
/** The talk of each session of this title but the one asking: from its transcript, or, for one that ran on another machine, from Global Memory (talk-far.ts). */
export const talksAt = (title: string, here: string): Talk[][] => [...transcriptsOf(title).filter((f) => path.basename(f) !== path.basename(here)).map((f) => wholeTalk(f)), ...farSessions([title]).map(farTalk)];
export const farTalk = (s: KnownSession): Talk[] => wholeTalk(s.id + ".jsonl", s.text);
/** What the person said in another session, in the terminal or by letter, each line with what they said after it. */
export const wholeTalk = (f: string, text?: string): Talk[] => talkOf(f, undefined, true, text).map((t, i, all) => ({ ...t, later: all.slice(i + 1).map((x) => x.typed) }));

/** The person's lines relayed into this transcript that their own session holds, each as it stood there. */
export function relayedTalk(file: string): Talk[] {
  const asked = new Map<string, Set<string>>();
  for (const r of relaysOf(file)) for (const t of r.match(SESSION_NAME) || []) { const set = asked.get(t) || new Set<string>(); for (const q of quotesOf(r)) set.add(q); asked.set(t, set); }
  farSessions([...asked].filter(([, q]) => q.size).map(([t]) => t)); // one read for all of them, each is then taken from it
  const here = path.basename(file, ".jsonl"), sent = shownLetters(fs.readFileSync(file, "utf8")).filter((l) => l.to.session && l.to.session !== here);
  return [...[...asked].flatMap(([t, q]) => (q.size ? typedAt(t, [...q], file) : [])),
    ...sent.flatMap((l) => { const f = transcriptOf(l.to.session!); return f ? wholeTalk(f).filter((t) => t.letter === l.id) : [{ said: [], typed: l.body.replace(/<pasted_content[\s\S]*?<\/pasted_content[^>]*>/g, " ").trim(), letter: l.id }]; })];
}

/** The messages of the person that the quotes of a line the agent showed stand in, each with the whole talk of the session it was typed in: here, before that
 *  line, or in a session the line or a letter with the same quote names. The clauses a quote stands in are read whole: a yes cut out of a
 *  refusal ("duyệt luật 27" of "không duyệt luật 27") is none, and a question answers nothing. `sent` = a letter or the handover block brought the quote here. */
export function quotedIn(file: string, talk: Talk[], shown: Array<{ s: string; at: number }>, wants: (line: string) => boolean): Array<{ all: Talk[]; i: number; on: string[]; sent: boolean }> {
  const out: Array<{ all: Talk[]; i: number; on: string[]; sent: boolean }> = [];
  let relays: string[] | null = null;
  for (const { s, at } of shown) for (const line of s.split("\n")) {
    const quotes = quotesOf(line), holds = holdsQuote(quotes);
    if (!quotes.length || !wants(line)) continue;
    const good = (typed: string): string[] => {
      const on = holds(typed) ? clausesOf(typed).flatMap((c) => c.split(/(?<=\?)/)).filter((c) => c.trim() && quotes.some((q) => flatOf(q).includes(flatOf(c)) || flatOf(c).includes(flatOf(q)))) : [];
      return on.some((c) => REFUSES.test(c)) ? [] : on.filter((c) => !ASKS.test(c));
    };
    const pick = (all: Talk[], end: number, sent = false): void => all.forEach((t, i) => { const on = i < end ? good(t.typed) : []; if (on.length) out.push({ all, i, on, sent }); });
    if (talk.slice(0, at).some((t) => holds(t.typed))) { pick(talk, at); continue; }
    relays = relays || relaysOf(file);
    const held = relays.filter((r) => quotes.some((q) => flatOf(r).includes(flatOf(q)))), where = [line, ...held].flatMap((t) => t.match(SESSION_NAME) || []);
    for (const n of [...new Set(where)].slice(0, 6)) for (const all of talksAt(n, file)) pick(all, all.length, held.length > 0);
  }
  return out;
}

/** The agent read their yes where the machine did not, and shows it: ONE line names the part and quotes their words. A block is a reminder, not a lock (the
 *  person 25/12), and no hole either (an agent may stay wrong after the reminder). Five ways were measured on 113 real tries, 34 + 4 of them never used to
 *  shape this one: a reminder that lets the second try through, or takes any quote, opens every change nobody approved; the machine's reading alone asks
 *  again for half of what they had approved. A real approval stands 0 to 2 messages back, 6 at most. So the quoted words must be one of four:
 *   - an order that names the part;
 *   - an answer, of their last eight messages, to a text that put it before them or left it to them;
 *   - a yes, as near as that, to a question that gave the change by its subject and named no part: for the one part the agent names under it, which
 *     must be about that subject by its own title and first lines (25/12: such a yes was refused three times running, and they were asked again);
 *   - an order about HS by its subject ("this law", and what it has to say), of their last four messages or of a letter, where the talk is of a law, a skill, a hook:
 *     never an order about all of it, never for more than three parts, never when they forbid changing laws there or later.
 *  Nothing typed later takes them back. What they mean is the agent's to read; the closing reply then names the part with those words (turn-reading.ts). */
export function standsOn(file: string, talk: Talk[], tail: string[], part: HsPart): boolean {
  const named = namer(part), marks = marksOf(part), names = (t: string): boolean => named(t) || (marks !== null && marks.test(t));
  const shown = [...talk.flatMap((t, i) => (t.since || []).map((s) => ({ s, at: i }))), ...tail.map((s) => ({ s, at: talk.length }))];
  const asks = (t: string): boolean => OFFERS.test(t) || LEAVES.test(t), said = (t: Talk): string[] => toThem(t.since || t.said);
  const puts = (t: string): boolean => names(t) && asks(t); // the text puts this part before them
  const about = (t: string): boolean => t.split("\n").some((l) => asks(l) && (names(l) || !(FILE_IN.test(l) || spokenOf(l).length))); // a question about a file or another part is not about this one
  const forbids = (t: Talk): boolean => clausesOf(t.typed).some((c) => BARS.test(c) && LAW_WORD.test(c) && !ASKS.test(c) && !PRESSES.test(c));
  const plain = new RegExp("^[\\s\\p{P}]*(?:\\p{L}+\\s+){0,2}(?:làm|sửa|cứ|ok|duyệt)(?:\\s+(?:tiếp|đi|luôn|liền|hết|má|dm+|nha|nhé|rồi|cho|xong|t))*[\\s\\p{P}]*$", "iu"); // "làm tiếp đi" answers something, it orders nothing by itself
  return quotedIn(file, talk, shown, names).some(({ all, i, on, sent }) => {
    const { typed } = all[i], near = all.slice(Math.max(0, i - 2), i + 1), ask = [...said(all[i])].reverse().find(asks) || "", free = names(typed) || !spokenOf(typed).length;
    const orders = clausesOf(typed).some((c) => named(c) && !ASKS.test(c) && (CHANGE.test(c) || YES_IN.test(c)));
    const answers = free && (all !== talk || i >= talk.length - 8) && (!ask || (about(ask) && said(all[i]).some(puts)) || BARE.test(typed)) && near.some((t) => said(t).some(puts));
    const others = new Set(shown.flatMap(({ s }) => s.split("\n")).filter((l) => holdsQuote(quotesOf(l))(typed)).flatMap(spokenOf));
    const under = shown.filter(({ at }) => all !== talk || at > i).flatMap(({ s, at }) => s.split("\n").filter((l) => { const holds = holdsQuote(quotesOf(l)); return holds(typed) && !(all === talk && talk.slice(i + 1, at).some((t) => holds(t.typed))); }));
    const own = [...spokenOf(part.name), (/_0*(\d+)_/.exec(part.name) || ["", ""])[1]]; // as spokenOf gives a part: its number, or a skill's host name
    const more = under.flatMap((l) => spokenOf(l.slice(0, l.search(/[«“"]/)))).some((n) => !own.includes(n)); // the same yes, shown under another part too
    const cut = typed.split(/->|⇒/), reply = (cut.length > 1 ? cut.slice(1).join("\n") : typed).trim(); // the question copied, their answer after an arrow
    const agrees = free && (all !== talk || i >= talk.length - 8) && !more && isAbout(part, subjectAsked(cut.length > 1 ? cut[0] : ask)) && !ASKS.test(reply) && (YES.test(reply) || clausesOf(reply).some((c) => SAID_YES.test(c))) &&
      !clausesOf(reply).some((c) => HOLDS_BACK.test(c) || REFUSES.test(c));
    const subject = free && !BROAD.test(typed) && others.size <= 3 && (all === talk ? i >= talk.length - 4 : sent) && near.some((t) => LAW_WORD.test(t.typed)) && on.some((c) => DEMANDS.test(c) && !HOLDS_OFF.test(c) && !plain.test(c) && !BY_LAW.test(c)) && !all.slice(i).some(forbids);
    return (orders || answers || agrees || subject) && !all.slice(i + 1).some((t) => takesBack(t.typed, names, true));
  });
}

/** The parts of HS among these paths that the person has not decided: here, in words of theirs relayed verbatim, or in words the agent quotes. */
export function undecided(paths: string[], transcript: string): string[] {
  const parts = new Map<string, HsPart>();
  for (const p of paths) { const at = partOf(p); if (at) parts.set(at.name, at); }
  if (!parts.size) return [];
  const tail: string[] = [], talk = talkOf(transcript, tail);
  let left = [...parts.values()].filter((p) => !decidedPart(p, talk));
  if (left.length) { const relayed = relayedTalk(transcript); if (relayed.length) left = left.filter((p) => !decidedPart(p, relayed)); }
  if (left.length) left = left.filter((p) => !standsOn(transcript, talk, tail, p));
  return left.map((p) => p.name);
}

/** All of the above as plain script, with that of talk-far.ts, after the source of person-word.ts. */
export const relayedWordSource = (): string => farWordSource() + scriptOf({ SESSION_NAME }, { flatOf, bareOf, wholeTalk, farTalk, talksAt }, [handoverOf, relaysOf, quotesOf, transcriptsOf, holdsQuote, typedAt, relayedTalk, quotedIn, standsOn, undecided]);
