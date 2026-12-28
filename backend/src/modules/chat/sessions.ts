/**
 * plan/45 §4a - the sessions of a repo the Chat page may go back to, and a new one. A run nobody sat at (claude -p: the harness keeper, an agent
 * handed some work) is kept for its history and is never a session to go on in: a repo that opened one stood still for 80 minutes.
 */
import { closeSync, fstatSync, openSync, readSync } from "node:fs";
import { freemem } from "node:os";
import { transcriptOf } from "../../docs/person-word.js";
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
