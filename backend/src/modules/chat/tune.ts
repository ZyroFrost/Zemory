/**
 * plan/45 §4a - the model, the effort and the permission mode picked on the Chat page. `zemory-chat` sets them through Claude Code's own tables,
 * which open only while the session rests; what is picked while it works is kept here and set as soon as it can be, page open or not.
 */
import { mkdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { currentMemoryDir } from "../../memory/db.js";
import { writeJsonAtomic } from "../../util/fs-atomic.js";
import { askChat, views, type Answer } from "./core.js";
import { sessionFacts } from "./facts.js";

const ORDER = ["model", "effort", "mode"]; // the levels of effort hang on the model
const EVERY = 3000, KEEP_MS = 12 * 60 * 60_000;
const NOT_NOW = /^(working|asking|busy|draft|screen|late|gone)$/;

interface Later { what: string; to: string; at: number }
interface Asks { chat: (path: string, body: Answer, ms: number) => Promise<Answer | null>; views: () => Promise<Answer[]> }
const later = new Map<string, Later[]>(), done = new Map<string, Record<string, { name: string; at: number }>>(), failed = new Map<string, { what: string; why: string }>();
let timer: NodeJS.Timeout | null = null, at = false;

/** The choices last read off a table: the models are the machine's, the levels belong to one model. */
const shelf = (): string => join(currentMemoryDir(), "chat", "choices.json");
const keyOf = (session: string, what: string): string => (what === "effort" ? `effort:${String(sessionFacts(session).model ?? "")}` : what);
function known(): Record<string, Answer[]> { try { return JSON.parse(readFileSync(shelf(), "utf8")) as Record<string, Answer[]>; } catch { return {}; } }
function learn(key: string, list: Answer[]): void {
  mkdirSync(join(currentMemoryDir(), "chat"), { recursive: true });
  writeJsonAtomic(shelf(), { ...known(), [key]: list.map((x) => ({ name: x.name, note: x.note })) });
}
function drop(session: string, what: string): void {
  const left = (later.get(session) ?? []).filter((x) => x.what !== what);
  if (left.length) later.set(session, left); else later.delete(session);
}

/** Sets one thing, or with no `to` tells its choices. `later` = it is kept until the session rests. */
export async function tune(session: string, what: string, to: string | null, by: Asks = { chat: askChat, views }): Promise<Answer | null> {
  const r = await by.chat("/tune", { session, what, ...(to === null ? {} : { to }) }, 30_000);
  if (!r) return r;
  if (r.ok === true && Array.isArray(r.list)) learn(keyOf(session, what), r.list as Answer[]);
  if (r.ok === true && to !== null) drop(session, what); // the newest pick stands
  if (r.ok === true || !ORDER.includes(what) || !/^(working|asking|busy)$/.test(String(r.why))) return r;
  if (to === null) {
    const list = known()[keyOf(session, what)];
    return list ? { ok: true, list, old: true } : { ok: false, why: "nolist" };
  }
  drop(session, what);
  later.set(session, [...(later.get(session) ?? []), { what, to, at: Date.now() }].sort((a, b) => ORDER.indexOf(a.what) - ORDER.indexOf(b.what)));
  if (!timer) (timer = setInterval(() => void settle(), EVERY)).unref();
  return { ok: true, later: true, now: to };
}

/** One round over what is kept: set where the session rests, left where it does not, told where it cannot be. */
export async function settle(by: Asks = { chat: askChat, views }): Promise<void> {
  if (at) return;
  at = true;
  try {
    const seen = await by.views();
    for (const [session, list] of [...later]) {
      const v = seen.find((x) => x.session === session);
      for (const x of [...list]) {
        const over = (seen.length && !v) || Date.now() - x.at > KEEP_MS;
        if (!over && v?.state !== "idle") break;
        const r = over ? { ok: false, why: "closed" } : await by.chat("/tune", { session, what: x.what, to: x.to }, 30_000);
        if (!later.get(session)?.includes(x)) continue; // another pick came meanwhile
        if (!r || (r.ok !== true && NOT_NOW.test(String(r.why)))) break;
        drop(session, x.what);
        if (r.ok === true) done.set(session, { ...done.get(session), [x.what]: { name: x.to, at: Date.now() } });
        else failed.set(session, { what: x.what, why: String(r.why) });
      }
    }
  } finally {
    at = false;
    if (!later.size && timer) { clearInterval(timer); timer = null; }
  }
}

/** For the page: what waits, what was set from here, and - once - what could not be. */
export function picked(session: string): Answer {
  const f = failed.get(session);
  failed.delete(session);
  return { later: Object.fromEntries((later.get(session) ?? []).map((x) => [x.what, x.to])), done: done.get(session) ?? {}, ...(f ? { failed: f } : {}) };
}
