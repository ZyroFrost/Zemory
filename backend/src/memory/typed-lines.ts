/**
 * The lines the person typed, for the search of the Chat page (plan/45 §4a): newest first, found with or without Vietnamese marks. It is an option of
 * search() (search.ts), which builds the hits; here is which rows were typed by a person, and where the words stand in them. And the lines of one
 * session: the list of them on the page, and how far back a talk is read (talk-part.ts).
 */
import type { MemoryDB } from "./db.js";
import type { SearchHit } from "./search.js";
import { TALK_SAID, TYPED } from "./store/talk.js";

/** Text the person typed, as the host records it: not a wrapper the host or a hook put in the user's place. */
export const HOST_TEXT = /^(<command-|<local-command|<system-reminder>|<task-notification>|\[SYSTEM NOTIFICATION|Base directory for this skill|This session is being continued|Caveat:|Another Claude session sent a message|<cross-session-message)/;
/** The rest of what a person never typed: a hook's word, a letter kept in the memory, more of the host's notices. The page has the same list as one
 *  (frontend/scripts/room-text.js); typed-lines.test.mjs holds the two together. The guards go by both lists too (docs/talk-far.ts). */
export const NOT_TYPED = /^(✉ |Stop hook feedback:|\[(Image: |Request interrupted|Cross-session |Your previous response|Usage limit|Earlier usage-limit|\d+ prior \/loop)|# \/[\w:-]+ — |# (Workflow authoring reference|Update Config Skill)|\((Re-invocation|Reload) of \/|<!-- |## Context Usage|Continue from where you left off\.\s*$|Your claude\.ai usage limit|Your response above was |Skill \/[\w:-]+ (was|is) )/;

/** The word index keeps a letter without its mark ("ơ" as "o"), but one with two marks ("ờ") and "đ" as they are: what a plain letter may stand for in it. */
const TWICE: Record<string, string> = { a: "ằắẳẵặầấẩẫậ", e: "ềếểễệ", o: "ồốổỗộờớởỡợ", u: "ừứửữự" };
/** A plain letter and each form of it with marks, as a text holds them. */
const MARKED: Record<string, string> = {};
for (let c = 0xdf; c < 0x1f00; c = c === 0x24f ? 0x1e00 : c + 1) {
  const s = String.fromCharCode(c), base = s === "đ" ? "d" : s.normalize("NFD")[0];
  if (/[a-z]/.test(base) && s === s.toLowerCase()) MARKED[base] = (MARKED[base] ?? base) + s;
}
const SYLLABLE = 7; // the longest one of Vietnamese; a longer word is none, and has no other form
const MOST = 12, PART = 3; // words asked for · from how many letters the last one may be half typed
const BEFORE = 60, WIDE = 240, READ = 20_000; // letters shown ahead of the first word, and in all · how far into a line they are looked for (a pasted log runs to millions)

export type TypedHit = SearchHit & { /** Where the words stand in the snippet: [from, to). */ marks: Array<[number, number]> };
type Row = { id: number; session: string; content: string; timestamp: string | null; source: string };
type Piece = Pick<TypedHit, "snippet" | "marks">;

/** A word typed with marks is meant as it is. */
const plain = (word: string): boolean => /^[a-z0-9]+$/.test(word);
/** Is this the word being typed, so its beginning counts? */
const half = (words: string[], i: number): boolean => i === words.length - 1 && words[i].length >= PART;
/** A plain word in every form the index may hold it in. */
function forms(word: string): string[] {
  if (!plain(word) || word.length > SYLLABLE) return [word];
  const all = [word, ...[...word].flatMap((c, i) => [...(TWICE[c] ?? "")].map((x) => word.slice(0, i) + x + word.slice(i + 1)))];
  return word[0] === "d" ? [...all, ...all.map((w) => "đ" + w.slice(1))] : all;
}
/** Every word, in rows that do not open as the output of a tool: those are most of the person's side, and loading them to leave them out took half the time. */
const matchOf = (words: string[]): string =>
  `(${words.map((w, i) => `(${forms(w).map((f) => `"${f}"${half(words, i) ? "*" : ""}`).join(" OR ")})`).join(" AND ")}) NOT (^ "tool result")`;

const ONE = "[\\p{L}\\p{N}]";
/** A word as it may stand in a text; `open` = its beginning is enough. */
const shapeOf = (word: string, open: boolean): RegExp =>
  new RegExp(`(?<!${ONE})` + [...word].map((c) => (plain(word) && MARKED[c] ? `[${MARKED[c]}]` : c)).join("") + (open ? `${ONE}*` : `(?!${ONE})`), "giu");
const placeFrom = (re: RegExp, text: string, at: number): [number, number] | null => { re.lastIndex = at; const m = re.exec(text); return m && [m.index, m.index + m[0].length]; };

/** The text round the first of its words, and where they stand in it; null when one of them is not there (it stood in a part the person did not type). */
function pieceOf(text: string, shapes: RegExp[]): Piece | null {
  const start = Math.min(...shapes.map((re) => placeFrom(re, text, 0)?.[0] ?? -1));
  if (start < 0) return null;
  const from = start > BEFORE ? Math.max(text.lastIndexOf(" ", start - BEFORE) + 1, start - 2 * BEFORE) : 0, to = Math.min(text.length, from + WIDE), by = (from ? 1 : 0) - from;
  const places: Array<[number, number]> = [];
  for (const re of shapes) for (let p = placeFrom(re, text, from); p && p[1] <= to; p = placeFrom(re, text, p[1])) places.push(p);
  const apart = places.sort((a, b) => a[0] - b[0]).filter((p, i, l) => !i || p[0] >= l[i - 1][1]); // one word may answer two of those asked for
  return { snippet: (from ? "…" : "") + text.slice(from, to) + (to < text.length ? "…" : ""), marks: apart.map((p) => [p[0] + by, p[1] + by]) };
}

/** What the person typed of a stored message, on one line; empty when a host or a hook put it on their side. */
function typedOf(content: string): string {
  const said = content.slice(0, READ).trim();
  if (HOST_TEXT.test(said) || NOT_TYPED.test(said)) return "";
  return said.replace(/<system-reminder>[\s\S]*?(<\/system-reminder>|$)|<\\?\/?pasted_content[^>]*>|\[image:[^\]]*\]/g, " ").replace(/\s+/g, " ").trim().normalize("NFC");
}

export interface TypedLine { id: number; timestamp: string | null; text: string }
/** The lines the person typed in one session, the newest first, each cut to what a list shows. */
export function typedIn(db: MemoryDB, session: string): TypedLine[] {
  const rows = db.prepare(TALK_SAID).all(session) as Array<{ id: number; content: string; timestamp: string | null }>;
  return rows.map((r) => ({ id: r.id, timestamp: r.timestamp, text: typedOf(r.content) })).filter((r) => r.text)
    .map((r) => ({ ...r, text: r.text.length > WIDE ? r.text.slice(0, WIDE) + "…" : r.text }));
}

/** The lines a person typed that hold every word of `query`. `alone(session)`: did it run with nobody at it? `build` makes the hits, and stops reading when it has enough. */
export function typedLines(db: MemoryDB, query: string, alone: (session: string) => boolean, build: (rows: Iterable<{ rowid: number; s: number }>) => SearchHit[]): TypedHit[] {
  const words = [...new Set(query.normalize("NFC").toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? [])].slice(0, MOST);
  if (!words.length) return [];
  const shapes = words.map((w, i) => shapeOf(w, half(words, i))), pieces = new Map<number, Piece>(), runs = new Map<string, boolean>(), had = new Set<string>();
  function* rows(): Generator<{ rowid: number; s: number }> {
    for (const r of db.prepare(TYPED).iterate(matchOf(words)) as IterableIterator<Row>) {
      const text = r.source === "zemory-mail" ? "" : typedOf(r.content);
      if (!text) continue;
      const piece = pieceOf(text, shapes), once = r.timestamp + text;
      if (!piece || had.has(once)) continue; // a session carried on under another id holds the same line again
      had.add(once);
      if (!runs.has(r.session)) runs.set(r.session, alone(r.session));
      if (runs.get(r.session)) continue;
      pieces.set(r.id, piece);
      yield { rowid: r.id, s: 0 };
    }
  }
  const time = (h: SearchHit): number => Date.parse(h.timestamp ?? "") || 0; // what another machine sent came in later than it was typed
  return build(rows()).map((h) => ({ ...h, ...(pieces.get(h.id) as Piece) })).sort((a, b) => time(b) - time(a));
}
