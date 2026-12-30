/**
 * The messages of one session (search.ts › getSessionThread): the whole talk up to a cap, or the part the Chat page shows - its newest `tail` messages,
 * or, with `from`, `tail` of them round that message, a third ahead of it so what led to it is read too (plan/45 §4a). A working session runs to
 * thousands of messages and the page holds several talks at once, so only the part is read, and it is counted from the end, never from the cap.
 */
import type { MemoryDB } from "./db.js";
import type { ContextMessage } from "./search.js";
import { TALK_COUNT, TALK_PART, TALK_WHOLE } from "./store/talk.js";

export interface TalkPart { tail: number; from?: number }
/** `total` = how many messages the talk has, `rest` = how many come after the last one given; both only for a part. */
export interface TalkRows { messages: ContextMessage[]; truncated?: boolean; total?: number; rest?: number }

export function talkRows(db: MemoryDB, session: string, cap: number, part?: TalkPart): TalkRows {
  if (!part) {
    const all = db.prepare(TALK_WHOLE).all(session, cap + 1) as ContextMessage[];
    return { messages: all.slice(0, cap).map((m) => ({ ...m, isHit: false })), truncated: all.length > cap };
  }
  const { tail, from } = part, before = from ? Math.floor(tail / 3) : tail;
  const rows = db.prepare(TALK_PART).all({ session, from: from ?? Number.MAX_SAFE_INTEGER, before, after: tail - before }) as ContextMessage[];
  const count = db.prepare(TALK_COUNT).get({ session, last: rows.at(-1)?.id ?? 0 }) as { total: number; rest: number };
  return { messages: rows.map((m) => ({ ...m, isHit: m.id === from })), ...count };
}
