// The shared rooms of the Chat page live in the GM (plan/45 §7a), so every machine and phone shows the same ones. A room is a name and the repos in it; the
// talk stays in the session of each repo. Each change is one more row and nothing is rewritten: of the rows of a room the newest one holds.
// One thread per machine, `rooms:<host>`, written there alone: a sync ships the sessions of its own host, so no machine sends the rows of another one back.
// Reading takes them all together.
import { hostname } from "node:os";
import { currentMemoryDb, openMemory } from "./db.js";
import { writeSession } from "./ingest.js";
import { MAIL_SOURCE } from "./mail-gm.js";
import { Q } from "./store/queries.js";

export interface SharedRoom { id: string; name: string; members: string[] }
interface RoomRow extends SharedRoom { at: number; gone?: boolean }

const plain = (x: unknown, max: number): x is string => typeof x === "string" && x.trim().length > 0 && x.length <= max && !/\p{Cc}/u.test(x);

/** A room as the page may write it, or null. */
export function roomOf(x: unknown): SharedRoom | null {
  const r = (x ?? {}) as Partial<SharedRoom>;
  if (!/^r\d{10,20}$/.test(String(r.id)) || !plain(r.name, 80) || !Array.isArray(r.members)) return null;
  const members = [...new Set(r.members)];
  return members.length >= 2 && members.length <= 100 && members.every((m) => plain(m, 120)) ? { id: String(r.id), name: r.name.trim(), members } : null;
}

/** The newest row of each room, deleted ones included. */
function newest(db: ReturnType<typeof openMemory>): Map<string, RoomRow> {
  const got = new Map<string, RoomRow>();
  for (const { content } of db.prepare(Q.roomRows).all() as { content: string }[]) {
    let r: RoomRow;
    try { r = JSON.parse(content) as RoomRow; } catch { continue; }
    if (!roomOf(r)) continue;
    const had = got.get(r.id), at = Number(r.at) || 0;
    // the same moment on two machines: a delete holds, else the text decides, so both show the same room
    if (!had || at > had.at || (at === had.at && (r.gone ? !had.gone : !had.gone && content > JSON.stringify(had)))) got.set(r.id, r);
  }
  return got;
}
const shown = (all: Map<string, RoomRow>): SharedRoom[] =>
  [...all.values()].filter((r) => !r.gone).sort((a, b) => (a.id < b.id ? -1 : 1)).map(({ id, name, members }) => ({ id, name, members }));

export function sharedRooms(dbPath: string = currentMemoryDb()): SharedRoom[] {
  const db = openMemory(dbPath);
  try { return shown(newest(db)); } finally { db.close(); }
}

/** Writes one change and gives the rooms after it. `moved` = a room a browser kept before the rooms were shared: one the GM knows already, deleted or not, stays as it is. */
export function writeRoom(room: SharedRoom, o: { gone?: boolean; moved?: boolean } = {}, dbPath: string = currentMemoryDb(), host = hostname()): SharedRoom[] {
  const db = openMemory(dbPath);
  try {
    db.transaction(() => {
      const had = newest(db).get(room.id);
      if (had && (o.moved || had.gone)) return;
      // never older than what it replaces, whatever the clock of the machine that wrote that one
      const at = Math.max(Date.now(), (had?.at ?? 0) + 1), row: RoomRow = { id: room.id, name: room.name, members: room.members, at, ...(o.gone ? { gone: true } : {}) };
      writeSession(db, {
        sessionId: `rooms:${host.toLowerCase()}`, source: MAIL_SOURCE, origin: "local", title: "Shared rooms of the Chat page", wholeReplace: false,
        // a tool's name keeps it out of the vectors
        msgs: [{ uuid: `${room.id}:${at}`, role: "user", content: JSON.stringify(row), tool: "chat-room", ts: new Date(at).toISOString() }],
      });
    })();
    return shown(newest(db));
  } finally {
    db.close();
  }
}
