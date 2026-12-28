/** plan/45 §7a - a change of the shared rooms, asked for by the person at the page or on a paired phone (routes.ts holds that door). */
import type { IncomingMessage } from "node:http";
import { withWriteTurn } from "../../jobs/writeturn.js";
import { roomOf, writeRoom } from "../../memory/rooms-gm.js";
import type { Answer } from "./core.js";

export async function changeRoom(req: IncomingMessage): Promise<Answer> {
  let text = "";
  for await (const c of req.setEncoding("utf8") as AsyncIterable<string>) if ((text += c).length > 64 * 1024) return { ok: false, why: "size" };
  let q: { gone?: boolean; moved?: boolean } = {};
  try { q = (JSON.parse(text) ?? {}) as typeof q; } catch { /* refused below: it names no room */ }
  const room = roomOf(q);
  if (!room) return { ok: false, why: "room" };
  return { ok: true, rooms: await withWriteTurn(() => writeRoom(room, { gone: q.gone === true, moved: q.moved === true })) };
}
