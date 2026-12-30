/**
 * plan/45 §4a - the model, the effort and the permission mode picked on the Chat page. `zemory-chat` sets them through Claude Code's own tables,
 * which open only while the session rests; what is picked while it works is kept here and set as soon as it can be, page open or not.
 */
import { daemonLog } from "../../logging/daemon-log.js";
import { askChat, views, type Answer } from "./core.js";
import { keep, offered, waiting, type Offered, type Pick } from "./kept.js";

const ORDER = ["model", "effort", "mode"]; // the levels of effort hang on the model
const EVERY = 3000, KEEP_MS = 12 * 60 * 60_000;
const SET_MS = 90_000; // a machine at its limit draws slowly, and the program tries twice
const NOT_NOW = /^(working|asking|busy|draft|screen|late|gone|closed)$/;
/** The screen did not come along: tried again in the next rounds, told after TRIES. */
const SLOW = /^(changed|table|lost|other)$/, TRIES = 3;

interface Later { what: string; to: string; at: number; tries?: number }
interface Asks { chat: (path: string, body: Answer, ms: number) => Promise<Answer | null>; views: () => Promise<Answer[]>; keep: (session: string, what: string, pick: Pick | null) => void }
const REAL: Asks = { chat: askChat, views, keep };
const later = new Map<string, Later[]>(), done = new Map<string, Record<string, { name: string; at: number }>>(), failed = new Map<string, { what: string; why: string }>();
let timer: NodeJS.Timeout | null = null, at = false;

/** The choices a list shows, at once and whatever the session is doing: never asked of the session. Models: every one Claude Code offers here, read off
 *  what its server told it last (its own cache), the older ones apart, as its picker folds them; one the session does not have is told when it is set.
 *  `few` = the models with other levels of effort than the five, or none. No cache to read: no models, and the page shows the list it carries. */
const LEVELS = ["low", "medium", "high", "xhigh", "max"];
interface Choices { model?: string[]; older?: string[]; few?: Record<string, string[]>; effort: string[] }
export function choices(current: { model?: unknown; effort?: unknown } = {}, dir?: string): Choices {
  const all = offered(dir);
  const withNow = (list: string[], now: unknown, or: string[] = []): string[] => (typeof now === "string" && now && ![...list, ...or].includes(now) ? [now, ...list] : list);
  const effort = withNow(LEVELS, current.effort), levels = (m: Offered): string[] => (m.thinking?.effort_options ?? []).map((x) => x.id);
  if (!all.length) return { effort };
  const older = all.filter((m) => m.section === "overflow").map((m) => m.name);
  return {
    model: withNow(all.map((m) => m.name).filter((n) => !older.includes(n)), current.model, older), older,
    few: Object.fromEntries(all.filter((m) => m.thinking && levels(m).join() !== LEVELS.join()).map((m) => [m.name, levels(m)])), effort,
  };
}
function drop(session: string, what: string): void {
  const left = (later.get(session) ?? []).filter((x) => x.what !== what);
  if (left.length) later.set(session, left); else later.delete(session);
}

function wait(session: string, x: Later): void {
  drop(session, x.what);
  later.set(session, [...(later.get(session) ?? []), x].sort((a, b) => ORDER.indexOf(a.what) - ORDER.indexOf(b.what)));
  if (!timer) (timer = setInterval(() => void settle(), EVERY)).unref();
}
/** The picks an earlier run of the app did not get to set are waited for again. */
export function takeUp(kept = waiting(Date.now() - KEEP_MS)): void {
  for (const k of kept) if (ORDER.includes(k.what) && !later.get(k.session)?.some((x) => x.what === k.what)) wait(k.session, { what: k.what, to: k.pick.to, at: k.pick.at });
}

/** Sets one thing. `later` = it is kept until the session is open and rests, with no words left in the terminal's box. */
export async function tune(session: string, what: string, to: string, by: Asks = REAL): Promise<Answer | null> {
  const r = await by.chat("/tune", { session, what, to }, SET_MS);
  if (!r) return r;
  if (r.ok === true) { drop(session, what); by.keep(session, what, { to, at: Date.now(), set: true }); } // the newest pick stands
  if (r.ok === true || !ORDER.includes(what) || !(NOT_NOW.test(String(r.why)) || SLOW.test(String(r.why)))) return r;
  const at = Date.now();
  wait(session, { what, to, at });
  by.keep(session, what, { to, at, set: false });
  return { ok: true, later: true, now: to };
}

/** One round over what is kept: set where the session rests, left where it does not, told where it cannot be. */
export async function settle(by: Asks = REAL): Promise<void> {
  if (at) return;
  at = true;
  try {
    const seen = await by.views();
    for (const [session, list] of [...later]) {
      const v = seen.find((x) => x.session === session);
      for (const x of [...list]) {
        const over = Date.now() - x.at > KEEP_MS;
        if (!over && v?.state !== "idle") break;
        if (over) { drop(session, x.what); continue; } // it stays kept: the session is opened again with it (kept.ts)
        const r = await by.chat("/tune", { session, what: x.what, to: x.to }, SET_MS);
        if (!later.get(session)?.includes(x)) continue; // another pick came meanwhile
        if (!r || (r.ok !== true && NOT_NOW.test(String(r.why)))) break;
        if (r.ok !== true && SLOW.test(String(r.why)) && (x.tries = (x.tries ?? 0) + 1) < TRIES) break;
        drop(session, x.what);
        if (r.ok !== true) daemonLog(`chat: ${x.what} ${x.to} could not be set for ${session}: ${String(r.why)}`);
        if (r.ok === true) done.set(session, { ...done.get(session), [x.what]: { name: x.to, at: Date.now() } });
        else failed.set(session, { what: x.what, why: String(r.why) });
        by.keep(session, x.what, r.ok === true ? { to: x.to, at: Date.now(), set: true } : null);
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
