/**
 * plan/45 §4a - the sessions of a repo the Chat page may go back to, a new one, and the first one of a repo that has none. A run nobody sat at (claude -p: the harness keeper, an agent
 * handed some work) is kept for its history and is never a session to go on in: a repo that opened one stood still for 80 minutes.
 */
import { closeSync, fstatSync, openSync, readSync } from "node:fs";
import type { IncomingMessage } from "node:http";
import { freemem } from "node:os";
import { resolve } from "node:path";
import { transcriptOf } from "../../docs/person-word.js";
import { listPeers, type PeerSession } from "../../memory/send-guard.js";
import { listKnownProjects } from "../../projects.js";
import { askChat, type Answer } from "./core.js";
import { repoRootOf } from "../../core/config.js";
import { rootOf } from "./edits.js";
import { runOf } from "./kept.js";
import { repoOf } from "./launch.js";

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

/** The folder of a repo by its name, from the list of the person's repos. */
function rootNamed(repo: string): string {
  try { return repoOf(repo, listKnownProjects().map((k) => k.root)); } catch { return ""; }
}

const opening = new Map<string, Promise<unknown>>(); // folder -> the session on its way there
/** One session at a time is opened in a folder, whoever asks for it: a line of the person, their "New session", a letter with work. What comes meanwhile
 *  waits and finds the one that opened: `run` gets it. */
async function inTurn(cwd: string, run: (live?: PeerSession) => Promise<Answer | null>): Promise<Answer | null> {
  const at = (a: string): string => resolve(repoRootOf(a)).toLowerCase(), k = at(cwd);
  while (opening.has(k)) await opening.get(k);
  const done = run(listPeers().find((p) => p.cwd && at(p.cwd) === k));
  opening.set(k, done.catch(() => null));
  try { return await done; } finally { opening.delete(k); }
}

/** Opens a new session, hidden as every one this page opens, in the repo `session` works in, or in `repo` when it has none yet. Claude Code asks once whether
 *  a folder it never saw is trusted: in a repo of the list, which the person set up with zemory and now opens a session in, the answer is yes. */
export async function openNew(session: string, repo: string): Promise<Answer | null> {
  const cwd = session ? await rootOf(session) : rootNamed(repo);
  if (!cwd) return { ok: false, why: "folder" };
  if (freemem() < ROOM) return { ok: false, why: "ram" };
  return inTurn(cwd, async (live) => (live && !session ? { ok: true, session: live.sessionId } : askChat("/open", { cwd, trust: !session }, 40_000)));
}

/** A line of the person for a repo that has no session yet: the first one is opened there and the line typed into it. What they write meanwhile, and what
 *  they write while one stands open that the page did not know yet, goes into that same session. */
export async function sendFirst(line: Answer, repo: string): Promise<Answer> {
  const cwd = rootNamed(repo);
  if (!cwd) return { ok: false, why: "folder" };
  const how = (live?: PeerSession): Answer => (live ? { ...line, session: live.sessionId } : { ...line, session: "", open: "new", cwd, trust: true });
  return (await inTurn(cwd, (live) => askChat("/send", how(live), 75_000))) ?? { ok: false, why: "off" };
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
  return inTurn(root, async (live) => (live ? { ok: false, why: "live" } : askChat("/open", { cwd: root, resume: q.resume ?? null, name: q.name, say: q.say, bypass: true, ...(q.resume ? { run: runOf(String(q.resume)) } : {}) }, 45_000)));
}
