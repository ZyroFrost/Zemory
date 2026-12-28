/**
 * plan/45 §4a - the sessions of a repo the Chat page may go back to, and a new one. A run nobody sat at (claude -p: the harness keeper, an agent
 * handed some work) is kept for its history and is never a session to go on in: a repo that opened one stood still for 80 minutes.
 */
import { closeSync, fstatSync, openSync, readSync } from "node:fs";
import type { IncomingMessage } from "node:http";
import { freemem } from "node:os";
import { resolve } from "node:path";
import { transcriptOf } from "../../docs/person-word.js";
import { listPeers } from "../../memory/send-guard.js";
import { listKnownProjects } from "../../projects.js";
import { askChat, type Answer } from "./core.js";
import { rootOf } from "./edits.js";

const PART = 128 * 1024, ROOM = 1024 * 1024 * 1024;
const sat = new Set<string>(); // a person once at a session stays its person

/** Do these parts of a record name only a program that started it? A record that names no entrypoint is a person's. */
export const nobodySat = (text: string): boolean => /"entrypoint":"sdk-/.test(text) && !/"entrypoint":"(?!sdk-)/.test(text);

export function ranAlone(session: string): boolean {
  if (sat.has(session)) return false;
  const file = transcriptOf(session);
  if (!file) return false;
  const fd = openSync(file, "r");
  try {
    const size = fstatSync(fd).size, read = (at: number): string => { const b = Buffer.alloc(Math.min(PART, size)); return b.toString("utf8", 0, readSync(fd, b, 0, b.length, at)); };
    const alone = nobodySat(read(0) + (size > PART ? read(size - PART) : ""));
    if (!alone) sat.add(session);
    return alone;
  } finally { closeSync(fd); }
}

/** Opens a new session, hidden as every one this page opens, in the repo `session` works in. */
export async function openNew(session: string): Promise<Answer | null> {
  const cwd = await rootOf(session);
  if (!cwd) return { ok: false, why: "folder" };
  if (freemem() < ROOM) return { ok: false, why: "ram" };
  return askChat("/open", { cwd }, 40_000);
}

/** The door of an agent (plan/45 §6f): a hidden session of ANOTHER repo with its name and first message, asked for by `zemory agent open`, which has put the
 *  launch before the latch (launch.ts). `/chat/new` stays the person's. Held here again: a repo of the registry, and none with a live session. */
export async function openFor(req: IncomingMessage): Promise<Answer | null> {
  let text = "";
  for await (const c of req.setEncoding("utf8") as AsyncIterable<string>) if ((text += c).length > 256 * 1024) return { ok: false, why: "size" };
  let q: Answer = {};
  try { q = JSON.parse(text) as Answer; } catch { /* refused below: it names no repo */ }
  const same = (a: string): boolean => resolve(a).toLowerCase() === resolve(String(q.cwd ?? "")).toLowerCase();
  const root = q.cwd ? listKnownProjects().find((k) => same(k.root))?.root : undefined;
  if (!root) return { ok: false, why: "folder" };
  if (!q.name || !q.say) return { ok: false, why: "empty" };
  if (listPeers().some((p) => p.cwd && same(p.cwd))) return { ok: false, why: "live" };
  return askChat("/open", { cwd: root, resume: q.resume ?? null, name: q.name, say: q.say, bypass: true }, 45_000);
}
