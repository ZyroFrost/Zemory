/**
 * plan/46 §5 — what the reviewer of a law change is given: the change, the person's own words as their session holds them, the
 * machine's checks. Never the working agent's account of what was approved: its text stands here only as what the person was
 * answering, or marked as a claim. The words are read from the transcript by the same readers as the guard (docs/person-word.ts).
 */
import { basename } from "node:path";
import { LAW_WORD, OFFERS, marksOf, namer, takesBack, talkOf, toThem, type HsPart, type Talk } from "../../docs/person-word.js";
import { SESSION_NAME, holdsQuote, relayedTalk, typedAt } from "../../docs/relayed-word.js";

/** The person's words around a change: in the session that made it, and in other sessions when a letter quoted them here. */
export interface Words {
  talk: Talk[];
  relayed: Talk[];
  /** those of `relayed` the hand-in stands on: always shown */
  ground?: Talk[];
  /** those of `relayed` nobody quoted here: the machine found them in Global Memory, in a session that spoke of a part that changes */
  found?: Talk[];
  /** what the agent said after their last message */
  tail: string[];
}

/** One part that changes, and its text before and after as a diff. */
export interface Change { part: string; title?: string; diff: string }

/** Their last messages before the change are always shown; older ones only when they speak of the part. */
const RECENT = 8;
const OLDER = 5;

/** What the hand-in quotes from another session (`--words`), as that session holds it: a line a letter or the handover block read here quotes too, or one of the
 *  session named before the words, `<session>: <their words>`. None = nobody typed it there. */
export function typedElsewhere(transcript: string, quote: string, relayed = relayedTalk(transcript)): Talk[] {
  const words = quote.replace(SESSION_NAME, "").replace(/^[\s:"“«]+|[\s"”»]+$/g, ""), sent = relayed.filter((t) => holdsQuote([words])(t.typed));
  return sent.length ? sent : (quote.match(SESSION_NAME) ?? []).flatMap((s) => typedAt(s, [words], transcript));
}

export function wordsOfSession(transcript: string, from: string[] = []): Words {
  const tail: string[] = [], relayed = relayedTalk(transcript), ground = from.flatMap((q) => typedElsewhere(transcript, q, relayed));
  return { talk: talkOf(transcript, tail), relayed: [...new Set([...relayed, ...ground])], ground, tail };
}

/** Does a text speak of one of these parts: by its name or number, or by a mark that part alone carries? */
export const namesOf = (parts: HsPart[]): ((t: string) => boolean) => {
  const tests = parts.map((p) => ({ named: namer(p), marks: marksOf(p) }));
  return (t) => tests.some(({ named, marks }) => named(t) || (marks !== null && marks.test(t)));
};

/** Text that stands in the dossier as it was written, except that it can not open or close a block of the dossier: only the machine says
 *  who typed what (25/12: the reviewer of this gate showed that a diff or an agent could write a `<person>` of its own). */
const inside = (text: string): string => text.replace(/<(?=\/?\s*(?:person|agent)\b)/gi, "‹");

/** Keeps the head and the end of a long text; the end of an agent's reply is where it asks. */
export function shorten(text: string, max: number): string {
  const t = inside(text.trim());
  if (t.length <= max) return t;
  const head = Math.floor(max * 0.4);
  return `${t.slice(0, head).trimEnd()}\n[… ${t.length - max} characters left out …]\n${t.slice(head - max).trimStart()}`;
}

/** Asks for their word without a question mark: a list that ends in "type ok". Read for the dossier alone; the guard keeps its own, narrower reading. */
const WAITS = /(?:cần|chờ|đợi|nhờ)\s+bạn\s+(?:gõ|trả lời)|(?:gõ|type|reply)\s+[`"'“*]*(?:ok|duyệt|yes)(?![\p{L}\p{N}])/iu;
/** What the person had in front of them: the agent's last text whole, and from the texts before it the lines that name the part or ask. When the last text
 *  asks nothing (a line of work typed while they were reading), the newest one that did stands whole too: a yes says nothing without the list it answers. */
function before(texts: string[], about: (t: string) => boolean, max: number): string {
  const said = toThem(texts);
  const last = said[said.length - 1] ?? "", asks = (t: string): boolean => OFFERS.test(t) || WAITS.test(t);
  const asked = asks(last) ? "" : [...said].reverse().find(asks) ?? "";
  const lines = said.slice(0, -1).flatMap((t) => t.split("\n")).map((l) => l.trim()).filter((l) => l && (about(l) || OFFERS.test(l)) && !last.includes(l) && !asked.includes(l));
  const kept = [...new Set(lines)].slice(-8).map((l) => shorten(l, 400));
  return [...(kept.length ? [`(earlier in that turn)\n${kept.join("\n")}`] : []), ...(asked ? [`(what it had asked of them)\n${shorten(asked, max)}`] : []), ...(last ? [shorten(last, max)] : [])].join("\n---\n") || "(nothing)";
}

/** Their words from other sessions that are shown: the ones the hand-in stands on, those that speak of the part, or of a law or skill, before the rest; in the order they were relayed. */
export function shownRelayed(relayed: Talk[], about: (t: string) => boolean, ground: Talk[] = []): Talk[] {
  const weight = (t: Talk): number => (ground.includes(t) ? -1 : about(t.typed) ? 0 : (t.since ?? t.said).some(about) ? 1 : LAW_WORD.test(t.typed) ? 2 : 3);
  const kept = new Set(relayed.map((t, i) => ({ i, w: weight(t) })).sort((a, b) => a.w - b.w || b.i - a.i).slice(0, RECENT).map((x) => x.i));
  return relayed.filter((_t, i) => kept.has(i));
}

/** The messages that are shown, by index: the newest, the older ones that name the part or answered a text that put it before them, and those `also` holds. */
export function shownMessages(talk: Talk[], about: (t: string) => boolean, also: number[] = []): number[] {
  const from = Math.max(0, talk.length - RECENT);
  const older = talk.map((_t, i) => i).filter((i) => i < from && (about(talk[i].typed) || (talk[i].since ?? talk[i].said).some((s) => about(s) && OFFERS.test(s) && talk[i].typed.length < 300)));
  return [...new Set([...also.filter((i) => i >= 0 && i < talk.length), ...older.slice(-OLDER), ...talk.map((_t, i) => i).slice(from)])].sort((a, b) => a - b);
}

const pairsIn = (text: string): string[] => { const w = text.toLowerCase().match(/[\p{L}\p{N}_-]+/gu) ?? []; return w.slice(1).map((x, i) => `${w[i]} ${x}`); };

/** What a diff takes away and what it brings, reworded, moved and wrapped lines left out: a removed duty sinks in a long diff (25/12: a
 *  reviewer missed 6 of 9). Two words in a row are compared, against the whole other side: single words are shared by any two lines. */
export function gainsAndLosses(diff: string): { gone: string[]; fresh: string[] } {
  const of = (sign: string): string[] => diff.split("\n").filter((l) => l.startsWith(sign)).map((l) => l.slice(1).trim());
  const minus = of("-"), plus = of("+");
  const without = (ls: string[], other: string[]): string[] => { const there = new Set(pairsIn(other.join(" "))); return ls.filter((l) => { const p = pairsIn(l); return p.length > 3 && p.filter((x) => there.has(x)).length < p.length * 0.6; }); };
  return { gone: without(minus, plus), fresh: without(plus, minus) };
}

const listed = (title: string, lines: string[]): string => (lines.length ? `${title} (${lines.length})\n${lines.slice(0, 40).map((l) => `- ${shorten(l, 300)}`).join("\n")}${lines.length > 40 ? `\n- … and ${lines.length - 40} more` : ""}` : `${title}: none`);

const how = (t: Talk): string => (t.box ? " (picked in a question box)" : t.letter ? " (written on the Chat page or their phone)" : "");

/** Their words from another session the machine found by itself: said so, since nobody put them forward. */
const FOUND = "found by the machine in their memory, quoted by nobody: that session spoke of a part that changes here";

/** The dossier as the reviewer reads it. `also` = messages the submission names as its ground: shown like any other, never marked. `piece` = this
 *  is one of the pieces a long change is read in: which one, of how many. */
export function dossier(words: Words, parts: HsPart[], changes: Change[], opts: { also?: number[]; checks?: string; piece?: [number, number] } = {}): string {
  const about = namesOf(parts);
  const { talk, relayed, ground, found = [], tail } = words;
  const shown = shownMessages(talk, about, opts.also);
  const out: string[] = [`# 1. THE CHANGE${opts.piece ? `\nPiece ${opts.piece[0]} of ${opts.piece[1]}: the change is too long for one reading, so each piece is read on its own, with the same words of the person. What stands below is all of this piece.` : ""}`];
  for (const c of changes) {
    const { gone, fresh } = gainsAndLosses(c.diff);
    out.push(`## ${c.part}${c.title ? ` — ${c.title}` : ""}\n${listed("Lines it takes away, with nothing like them put in their place", gone)}\n${listed("Lines it adds, with nothing like them before", fresh)}\n\n${inside(c.diff.trim())}`);
  }
  out.push(`# 2. WHAT THE PERSON TYPED IN THIS SESSION\nOldest first; m12 = their 12th message. ${talk.length} in all, ${talk.length - shown.length} left out. The text above each one is what the agent had told them just before.`);
  shown.forEach((i, k) => {
    if (k && shown[k - 1] !== i - 1) out.push(`(${i - shown[k - 1] - 1} messages left out)`);
    const t = talk[i];
    out.push(`<agent before="m${i + 1}">\n${before(t.since ?? t.said, about, i >= talk.length - 4 ? 2600 : 1300)}\n</agent>\n<person id="m${i + 1}"${how(t) ? ` note="${how(t).trim()}"` : ""}>\n${shorten(t.typed, 2000)}\n</person>`);
  });
  const after = toThem(tail);
  if (after.length) out.push(`<agent after="m${talk.length}" note="said after their last message: the agent's claim, the person has not answered it">\n${before(after, about, 1300)}\n</agent>`);
  if (relayed.length) {
    out.push(`# 3. WHAT THE PERSON TYPED IN OTHER SESSIONS\nA letter, the ledger or the hand-in quoted it here${found.length ? ", or the machine found it in their memory" : ""}; the words below were read from the session it was typed in, with what that agent had told them before it.`);
    shownRelayed(relayed, about, ground).forEach((t, k) => {
      const back = (t.later ?? []).filter((x) => about(x) || takesBack(x, about)).slice(-3), note = [how(t).trim(), found.includes(t) ? `(${FOUND})` : ""].filter(Boolean).join(" ");
      out.push(`<agent before="r${k + 1}">\n${before(t.since ?? t.said, about, 1600)}\n</agent>\n<person id="r${k + 1}"${note ? ` note="${note}"` : ""}>\n${shorten(t.typed, 2000)}\n</person>${back.map((x) => `\n<person later-than="r${k + 1}">\n${shorten(x, 600)}\n</person>`).join("")}`);
    });
  }
  out.push(`# ${relayed.length ? 4 : 3}. WHAT THE MACHINE MEASURED\n${inside(opts.checks?.trim() ?? "") || "(nothing measured for this change)"}`);
  return out.join("\n\n");
}

/** Every text of the person the dossier shows, for the check that a quoted word is really theirs. */
export function typedIn(text: string): string {
  return [...text.matchAll(/<person [^>]*>\n([\s\S]*?)\n<\/person>/g)].map((m) => m[1]).join("\n");
}

export const sessionId = (transcript: string): string => basename(transcript, ".jsonl");
