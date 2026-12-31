/**
 * plan/45 §4a - a model the table of a session does not have. A session that was not told the full list when it started shows the newest models alone, for as long
 * as it lives (31/12), and `/model <name>` would make the pick the default of the whole machine. So the same talk is closed and opened again with `--model`.
 */
import { liveSessions } from "../../jobs/session-watch.js";
import { daemonLog } from "../../logging/daemon-log.js";
import { askChat, views, type Answer } from "./core.js";
import { sessionFacts } from "./facts.js";
import { keep, MODES, offered, runOf, took, type Pick, type Run } from "./kept.js";

const moving = new Map<string, Promise<Answer>>(); // the sessions between their close and their opening
/** Waits until a session on its way stands again: a line typed in between would open it a second time. */
export const standing = async (session: string): Promise<void> => { await moving.get(session); };

interface By {
  chat: (path: string, body: Answer, ms: number) => Promise<Answer | null>; views: () => Promise<Answer[]>; status: (session: string) => string | undefined;
  known: (model: string) => boolean; talked: (session: string) => boolean; run: (session: string) => Run; keep: (session: string, what: string, pick: Pick | null) => void; took: (session: string) => void;
}
const REAL: By = {
  chat: askChat, views, status: (s) => liveSessions().find((x) => x.session === s)?.status, known: (m) => offered().some((x) => x.name === m),
  talked: (s) => Boolean(sessionFacts(s).model), run: (s) => runOf(s), keep: (s, w, p) => keep(s, w, p), took: (s) => took(s),
};

/** Opens the session again with this model. Not done, and nothing touched: `none` = no such model here, `fresh` = no talk to go back to, `runs` = a command it
 *  started still runs and would end with it, `own` = it stands in a terminal of the person. */
export function again(session: string, to: string, by: By = REAL): Promise<Answer> {
  const before = moving.get(session);
  if (before) return before.then(() => again(session, to, by)); // another pick meanwhile: the newest one stands
  const now = reopen(session, to, by).finally(() => moving.delete(session));
  moving.set(session, now);
  return now;
}

async function reopen(session: string, to: string, by: By): Promise<Answer> {
  const no = (why: unknown): Answer => ({ ok: false, why: String(why) });
  if (!by.known(to)) return no("none");
  if (!by.talked(session)) return no("fresh");
  const v = (await by.views()).find((x) => x.session === session);
  if (!v || typeof v.cwd !== "string") return no("closed");
  if (v.own !== true) return no("own");
  if (v.state !== "idle") return no("working");
  if (by.status(session) !== "idle") return no("runs"); // "shell": it rests, a command it started does not
  by.keep(session, "model", { to, at: Date.now(), set: false }); // whatever happens from here on, its next opening is with this model
  const mode = MODES[String(v.mode)], run = { ...by.run(session), ...(mode ? { mode } : {}) };
  const end = await by.chat("/end", { session }, 45_000);
  if (end?.ok !== true) return no(end?.why ?? "gone");
  let r: Answer | null = null;
  for (let i = 0; i < 2 && r?.ok !== true; i++) r = await by.chat("/open", { cwd: v.cwd, resume: session, run }, 45_000);
  if (r?.ok !== true) {
    daemonLog(`chat: ${session} was closed for ${to} and did not open again: ${String(r?.why ?? "no answer")}`);
    return no("closed");
  }
  by.took(session);
  daemonLog(`chat: ${session} was opened again with ${to}, which its own table does not have`);
  return { ok: true, now: to, again: true };
}
