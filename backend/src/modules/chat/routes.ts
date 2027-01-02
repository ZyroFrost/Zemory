/**
 * plan/45 §7 - the Chat page and the live sessions. The words of the person keep their one door each: a line comes through `/mail/send`, an answer
 * through `/approval/answer` (ui.ts, both held by auth/person-door.ts), and they are handed on here when the session stands at a console of this machine.
 */
import { randomUUID } from "node:crypto";
import { readFileSync, statSync } from "node:fs";
import type { IncomingMessage } from "node:http";
import { hostname } from "node:os";
import { basename } from "node:path";
import { NOT_THE_PERSON, PHONE_HEADER, fromPerson } from "../../auth/person-door.js";
import { transcriptOf } from "../../docs/person-word.js";
import { tailOf, workNotClosed } from "../../docs/session-closed.js";
import { withWriteTurn } from "../../jobs/writeturn.js";
import { daemonLog } from "../../logging/daemon-log.js";
import { placesToMemory, type Landed } from "../../memory/mail-gm.js";
import { redact } from "../../memory/redact.js";
import { standing } from "./again.js";
import { company } from "./company.js";
import { askChat, views, type Answer } from "./core.js";
import { edits, fileOf } from "./edits.js";
import { far } from "./far.js";
import { sessionFacts } from "./facts.js";
import { attach, words } from "./files.js";
import { openFor, openNew, sendFirst } from "./sessions.js";
import { runOf, took } from "./kept.js";
import { choices, picked, tune } from "./tune.js";

const NO_LIVE: Answer = { ok: false, off: true };

const slipped = new Set<string>();
/** The lines zemory-chat found in their record since a page last asked: each gets its slip in the GM once. One that could not be written is told again to the next page that opens. */
async function keepPlaces(list: Landed[]): Promise<void> {
  const fresh = list.filter((l) => !slipped.has(l.client));
  if (!fresh.length) return;
  fresh.forEach((l) => slipped.add(l.client));
  try {
    await withWriteTurn(() => placesToMemory(fresh));
  } catch (e) {
    fresh.forEach((l) => slipped.delete(l.client));
    daemonLog(`chat: where ${fresh.length} line(s) were typed was not written: ${e instanceof Error ? e.message : String(e)}`);
  }
}

export async function chatRoute(req: IncomingMessage, p: string): Promise<unknown | null> {
  const q = new URL(req.url ?? "/", "http://127.0.0.1").searchParams, session = q.get("session") ?? "";
  if (p === "/chat/events") {
    const wait = Math.min(25, Math.max(0, Number(q.get("wait")) || 0));
    const reads = Object.fromEntries(q.getAll("read").map((r) => { const i = r.lastIndexOf(":"); return [r.slice(0, i), Number(r.slice(i + 1)) || 0]; }));
    const r = await askChat("/events", { boot: q.get("boot"), after: Number(q.get("after")) || 0, reads, wait }, (wait + 10) * 1000);
    if (Array.isArray(r?.landed)) void keepPlaces(r.landed as Landed[]);
    return r ? { ...r, host: hostname() } : NO_LIVE;
  }
  if (p === "/chat/far") return far(req, q);
  if (p === "/chat/company") return company(req, q);
  if (p === "/chat/facts") { const f = sessionFacts(session); return { ...f, ...picked(session), choices: choices(f) }; }
  if (p === "/chat/edits") return edits(session);
  if (p === "/chat/file") return fileOf(session, q.get("path") ?? "", q.get("diff") === "1");
  if (p === "/chat/words") {
    const cwd = (await views()).find((v) => v.session === session)?.cwd ?? cwdOf(session);
    return typeof cwd === "string" ? words(cwd) : { ok: false, why: "closed" };
  }
  if (p === "/chat/launch") return req.method !== "POST" || req.headers[PHONE_HEADER] !== undefined ? { ok: false, why: "phone" } : (await openFor(req)) ?? NO_LIVE;
  if (req.method !== "POST" || !/^\/chat\/(stop|end|window|set|attach|new)$/.test(p)) return null;
  if (!fromPerson(req.headers)) return { ok: false, error: NOT_THE_PERSON };
  if (p === "/chat/new") return (await openNew(session, q.get("repo") ?? "")) ?? NO_LIVE;
  if (p === "/chat/attach") return attach(req, q.get("name") ?? "");
  if (p === "/chat/set") {
    const what = q.get("what") ?? "", to = q.get("to") ?? "";
    // what a session may do unasked is loosened at the machine alone
    if (what === "mode" && req.headers[PHONE_HEADER] !== undefined) return { ok: false, why: "phone" };
    return (await tune(session, what, to)) ?? NO_LIVE;
  }
  if (p === "/chat/stop") return (await askChat("/stop", { session })) ?? NO_LIVE;
  if (p === "/chat/end") return (await askChat("/end", { session }, 45_000)) ?? NO_LIVE;
  return (await askChat("/window", { session, show: q.get("on") === "1" }, 45_000)) ?? NO_LIVE;
}

/** Was this session closed out, with nothing done after it? The one judge of a close (docs/session-closed.ts) is asked with one more change put
 *  at the end: when that change is all that waits and a close stands before it, the session was closed. That judge takes a written ledger for a close,
 *  which is right for work and wrong for a talk (29/12: a session asleep in the middle of one asked for a new session), so the close must be a real one
 *  with no word of the person after it. */
export function closedOut(text: string, now = new Date().toISOString()): boolean {
  const more = [{ type: "user", entrypoint: "cli", timestamp: now, message: { content: "." } }, { type: "assistant", timestamp: now, message: { content: [{ type: "tool_use", name: "Edit", input: { file_path: "more" } }] } }];
  const r = workNotClosed([text, ...more.map((x) => JSON.stringify(x))].join("\n"));
  return r !== null && r.edits === 1 && r.closedBefore && endsClosed(text);
}
/** Is a close the last thing the person and the session did? A close: the skill session-close, or `zemory next` that measured it complete. */
function endsClosed(text: string): boolean {
  let closed = false;
  for (const line of text.split("\n")) {
    if (!line.includes('"type":"user"') && !line.includes("session-close")) continue;
    let o: { type?: string; isMeta?: boolean; isSidechain?: boolean; isCompactSummary?: boolean; message?: { content?: unknown } };
    try { o = JSON.parse(line); } catch { continue; }
    if (o.isSidechain || o.isMeta || o.isCompactSummary) continue;
    const c = o.message?.content, parts = Array.isArray(c) ? (c as { type: string; text?: string; name?: string; input?: { skill?: string }; content?: unknown }[]) : [];
    if (o.type === "assistant") { if (parts.some((b) => b.type === "tool_use" && b.name === "Skill" && /session-close$/.test(b.input?.skill ?? ""))) closed = true; continue; }
    if (o.type !== "user") continue;
    if (parts.some((b) => b.type === "tool_result" && /close: done \(|zemory-next-\S+ waits for this turn to end/.test(JSON.stringify(b.content ?? "")))) closed = true;
    const said = typeof c === "string" ? c : parts.filter((b) => b.type === "text").map((b) => b.text ?? "").join("\n");
    if (/<command-name>\/?(harness-)?session-close</.test(said)) closed = true;
    else if (said.trim() && !/^\s*(<(command-|local-command|task-notification|system-reminder|cross-session-message(?! from="[^"]*\/user["/]))|\[Request interrupted)/.test(said)) closed = false; // a letter counts when the person wrote it
  }
  return closed;
}
/** Where a closed session worked, by the end of its own record. */
function cwdOf(session: string): string | undefined {
  const file = transcriptOf(session), size = file ? statSync(file).size : 0;
  const last = size ? tailOf(file, size, Math.min(size, 512 * 1024)).match(/"cwd":"(?:[^"\\]|\\.)*"/g)?.pop() : undefined;
  return last ? (JSON.parse(`{${last}}`) as { cwd: string }).cwd : undefined;
}
const TAIL = 16 * 1024 * 1024; // a close stands at the end of a record
function wasClosed(session: string): boolean {
  const file = transcriptOf(session), size = file ? statSync(file).size : 0;
  return size > 0 && closedOut(size > TAIL ? tailOf(file, size, TAIL) : readFileSync(file, "utf8"));
}

/** The answer to a line of the person for a session of this machine, or null: it cannot be typed there and goes as a letter. A closed session is
 *  opened again with its talk; one that was closed out is asked about first (`done`), and what the person picks comes back as open=resume or open=new. `place` = where
 *  it was typed (person-door.ts placeOf). open=first = `repo` has no session yet: what became of its first one is always answered, for no session would read a letter. */
export async function sendInto(session: string, text: string, q: URLSearchParams, place: string, repo = ""): Promise<Answer | null> {
  const first = !session && q.get("open") === "first", line = { client: q.get("client") ?? (first ? randomUUID() : ""), session, text, draft: q.get("draft") ?? "", place };
  if (!line.client || (!session && !first)) return null; // the chat of a project, a letter to a repo
  await standing(session);
  let r = first ? await sendFirst(line, repo) : await askChat("/send", line, 40_000);
  if (r?.why === "closed") {
    const open = q.get("open"), fresh = open === "new";
    if (!fresh && open !== "resume" && wasClosed(session)) return { ok: false, live: true, why: "done" };
    r = await askChat("/send", { ...line, ...(fresh ? { open: "new" } : { open: "resume", run: runOf(session) }) }, 60_000);
    if (!fresh && r?.ok === true) took(session);
  }
  if (r?.ok !== true) daemonLog(`chat: a line for ${session || repo} was not typed: ${String(r?.why ?? "nobody to type")}`);
  return !first && (!r || /^(screen|open|folder|died|session|store)$/.test(String(r.why ?? ""))) ? null : { ...r, live: true, id: line.client };
}

interface Pick { label: string; desc: string; tick: boolean | null; on: boolean }
interface Ask { id: string; lines: string[]; picks: Pick[] }
const asked = (v: Answer | undefined): Ask | null => (v?.ask as Ask | null | undefined) ?? null;
const isNo = (x: Pick): boolean => /^no\b/i.test(x.label);

/** The questions on the screens of the live sessions that a plain yes or no answers, as pending approvals: for a page that knows nothing else
 *  (the project chat, a phone with an older interface). The Chat page reads every question from the events. */
export async function screenAsks(): Promise<Answer[]> {
  return (await views()).flatMap((v) => {
    const a = asked(v);
    if (!a || !/^yes\b/i.test(a.picks[0]?.label ?? "") || !a.picks.some(isNo)) return [];
    return [{ id: `screen:${String(v.session)}:${a.id}`, repo: basename(String(v.cwd)).toLowerCase(), session: v.session, tool: a.lines[0] ?? "",
      summary: redact(a.lines.slice(1).join("\n")).slice(0, 2000), askedAt: new Date().toISOString() }];
  });
}
/** Does zemory see this session's screen now? Then its own dialog shows at once and is answered there. */
export const seesScreen = async (session: unknown): Promise<boolean> => (await views()).some((v) => v.session === session && v.can === true);

/** The person's answer to a question on a screen: ?pick=<n> with the text typed for it, ?key=<name> (Esc leaves any question), or ?allow=1|0 from a page
 *  that knows only yes and no; what it says beside a yes or no goes after it as a line. */
export async function answerScreen(id: string, q: URLSearchParams, note: string, place: string): Promise<Answer> {
  const [, session, ask] = id.split(":");
  if (q.has("key")) return (await askChat("/answer", { session, key: q.get("key"), ...(ask === "raw" ? {} : { ask }) })) ?? NO_LIVE;
  if (q.has("pick")) return (await askChat("/answer", { session, ask, pick: Number(q.get("pick")), text: note })) ?? NO_LIVE;
  const pick = q.get("allow") === "1" ? 0 : (asked((await views()).find((v) => v.session === session))?.picks ?? []).findIndex(isNo);
  const r = (await askChat("/answer", { session, ask, pick })) ?? NO_LIVE;
  if (r.ok === true && note.trim()) await askChat("/send", { client: randomUUID(), session, text: note.trim(), place }, 40_000);
  return r;
}
