/**
 * plan/45 §4a - the model, the effort and the permission mode picked on the Chat page. `zemory-chat` sets them through Claude Code's own tables,
 * which open only while the session rests; what is picked while it works is kept here and set as soon as it can be, page open or not.
 */
import { readFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { askChat, views, type Answer } from "./core.js";
import { modelName } from "./facts.js";

const ORDER = ["model", "effort", "mode"]; // the levels of effort hang on the model
const EVERY = 3000, KEEP_MS = 12 * 60 * 60_000;
const NOT_NOW = /^(working|asking|busy|draft|screen|late|gone)$/;

interface Later { what: string; to: string; at: number }
interface Asks { chat: (path: string, body: Answer, ms: number) => Promise<Answer | null>; views: () => Promise<Answer[]> }
const later = new Map<string, Later[]>(), done = new Map<string, Record<string, { name: string; at: number }>>(), failed = new Map<string, { what: string; why: string }>();
let timer: NodeJS.Timeout | null = null, at = false;

/** The choices a list shows, at once and whatever the session is doing: never asked of the session. Models: the newest of each family that Claude Code
 *  itself lists on this machine (~/.claude.json), so a new one shows by itself; one the session does not have is told when it is set. */
const LEVELS = ["low", "medium", "high", "xhigh", "max"], FAMILIES = ["opus", "fable", "sonnet", "haiku"];
export function choices(current: { model?: unknown; effort?: unknown } = {}, file = join(homedir(), ".claude.json")): { model: string[]; effort: string[] } {
  let ids: string[] = [];
  try { ids = Object.keys((JSON.parse(readFileSync(file, "utf8")) as { additionalModelCostsCache?: object }).additionalModelCostsCache ?? {}); } catch { /* the names below */ }
  const model = FAMILIES.flatMap((f) => {
    const at = (id: string): number => { const m = /-(\d+)(?:-(\d{1,2}))?(?:-\d{8})?$/.exec(id); return m ? Number(m[1]) * 100 + Number(m[2] ?? 0) : 0; };
    const best = ids.filter((id) => id.startsWith(`claude-${f}-`)).sort((a, b) => at(b) - at(a))[0];
    return best ? [modelName(best)] : [];
  });
  if (!model.length) model.push("Opus 5.6", "Fable 5.2", "Sonnet 5.6", "Haiku 5.5");
  const withNow = (list: string[], now: unknown): string[] => (typeof now === "string" && now && !list.includes(now) ? [now, ...list] : list);
  return { model: withNow(model, current.model), effort: withNow(LEVELS, current.effort) };
}
function drop(session: string, what: string): void {
  const left = (later.get(session) ?? []).filter((x) => x.what !== what);
  if (left.length) later.set(session, left); else later.delete(session);
}

/** Sets one thing. `later` = it is kept until the session rests, or until the words left in the terminal's box are gone. */
export async function tune(session: string, what: string, to: string, by: Asks = { chat: askChat, views }): Promise<Answer | null> {
  const r = await by.chat("/tune", { session, what, to }, 30_000);
  if (!r) return r;
  if (r.ok === true) drop(session, what); // the newest pick stands
  if (r.ok === true || !ORDER.includes(what) || !/^(working|asking|busy|draft)$/.test(String(r.why))) return r;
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
