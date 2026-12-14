/**
 * Web chats the store holds with no owner (14/12: 10 ChatGPT chats of Oct–Dec, 164 messages, showed as an account "e-mail not
 * known" on the Accounts page). Stamping by the platform's list misses a chat the list no longer returns (archived, deleted from
 * the list, pulled on another machine), so each one is asked for by id with the login in the tab: the account that can open it
 * owns it and it is stamped; one it cannot open stays unowned and is not asked again for a day. Never guessed from who is in.
 * No new layer: it writes `sessions.account`, which the sync already carries.
 */
import { openMemory } from "./db.js";
import { restampAccount } from "./ingest.js";
import { Q } from "./store/queries.js";

const MAX_PER_RUN = 40;
const ASK_AGAIN_MS = 24 * 3600_000;
const notMine = new Map<string, number>(); // `<email>|<session>` → when it was asked and could not be opened

/** The titles of a web source's unowned chats, newest first, so the person can tell which account they were (the Accounts page). */
export function unownedTitles(dbPath: string, source: string): string[] {
  try {
    const db = openMemory(dbPath);
    try { return (db.prepare(Q.unownedWebTitles).all(source) as { title: string }[]).map((r) => r.title); } finally { db.close(); }
  } catch { return []; }
}

export interface OwnerProbe { source: string; sessionPrefix: string; convExpr: (id: string) => string }

/** The unowned sessions of `p.source` the signed-in `email` can open, stamped with it; returns how many. Fails open. */
export async function claimUnowned(dbPath: string, p: OwnerProbe, email: string, evaluate: (expr: string) => Promise<unknown>, now = Date.now(), log: (m: string) => void = () => {}): Promise<number> {
  let ids: string[] = [];
  try {
    const db = openMemory(dbPath);
    try { ids = (db.prepare(Q.unownedWebSessions).all(p.source) as { id: string }[]).map((r) => r.id); } finally { db.close(); }
  } catch { return 0; }
  const mine: string[] = [], missed: Record<string, number> = {};
  for (const sid of ids.filter((s) => now - (notMine.get(`${email}|${s}`) ?? 0) > ASK_AGAIN_MS).slice(0, MAX_PER_RUN)) {
    if (!sid.startsWith(p.sessionPrefix)) continue;
    // only a refusal (403 · 404) says "not this account's"; a 429, a 5xx or a broken tab says nothing and is asked again next run
    try { await evaluate(p.convExpr(sid.slice(p.sessionPrefix.length))); mine.push(sid); } catch (e) {
      const code = /HTTP (\d{3})/.exec(String((e as Error)?.message ?? e))?.[1] ?? "error";
      if (code === "403" || code === "404") notMine.set(`${email}|${sid}`, now);
      missed[code] = (missed[code] ?? 0) + 1;
    }
  }
  if (Object.keys(missed).length) log(`  unowned chats ${email} could not open: ${Object.entries(missed).map(([k, n]) => `${k}×${n}`).join(" · ")}`);
  return mine.length ? restampAccount(dbPath, mine, email) : 0;
}
