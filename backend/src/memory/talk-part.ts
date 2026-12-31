/**
 * The messages of one session (search.ts › getSessionThread): the whole talk up to a cap, or the part the Chat page shows - its newest `tail` messages,
 * or, with `from`, `tail` of them round that message, a third ahead of it so what led to it is read too (plan/45 §4a). A working session runs to
 * thousands of messages and the page holds several talks at once, so only the part is read, and it is counted from the end, never from the cap.
 * Every step of the agent is a message: over 5 days 384 of 927 turns were longer than 60 of them, and the line the person had typed stood ahead of what
 * was read. With `turns` the newest part goes back to the last so many lines of the person, as far as BACK messages.
 */
import type { MemoryDB } from "./db.js";
import type { ContextMessage } from "./search.js";
import { TALK_COUNT, TALK_PART, TALK_WHOLE } from "./store/talk.js";
import { typedIn, type TypedLine } from "./typed-lines.js";

const BACK = 1000; // as many as the page holds of one talk (rooms-read.js HOLD)
/** `typed` = no message, only the list of the lines the person typed in it. */
export interface TalkPart { tail: number; from?: number; turns?: number; typed?: boolean }
/** `total` = how many messages the talk has, `rest` = how many come after the last one given; both only for a part. */
export interface TalkRows { messages: ContextMessage[]; truncated?: boolean; total?: number; rest?: number; lines?: TypedLine[] }

/** The part a page asks for in its address; nothing when it asks for the whole talk. */
export function partOf(q: URLSearchParams): TalkPart | undefined {
  const n = (k: string): number => Number(q.get(k) || 0), typed = q.get("typed") === "1";
  return n("tail") > 0 || typed ? { tail: n("tail"), from: n("from") || undefined, turns: n("turns") || undefined, typed } : undefined;
}

/** How many messages reach back to the last `turns` lines of the person, or to as many of them as stand within BACK. */
function reach(db: MemoryDB, session: string, turns: number): number {
  const since = db.prepare(TALK_COUNT), far = typedIn(db, session).slice(0, turns).map((l) => (since.get({ session, last: l.id - 1 }) as { rest: number }).rest);
  return Math.max(0, ...far.filter((n) => n <= BACK));
}

export function talkRows(db: MemoryDB, session: string, cap: number, part?: TalkPart): TalkRows {
  if (!part) {
    const all = db.prepare(TALK_WHOLE).all(session, cap + 1) as ContextMessage[];
    return { messages: all.slice(0, cap).map((m) => ({ ...m, isHit: false })), truncated: all.length > cap };
  }
  if (part.typed) return { messages: [], lines: typedIn(db, session) };
  const { from, turns } = part, tail = turns && !from ? Math.max(part.tail, reach(db, session, turns)) : part.tail, before = from ? Math.floor(tail / 3) : tail;
  const rows = db.prepare(TALK_PART).all({ session, from: from ?? Number.MAX_SAFE_INTEGER, before, after: tail - before }) as ContextMessage[];
  const count = db.prepare(TALK_COUNT).get({ session, last: rows.at(-1)?.id ?? 0 }) as { total: number; rest: number };
  return { messages: rows.map((m) => ({ ...m, isHit: m.id === from })), ...count };
}
