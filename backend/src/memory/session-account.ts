// plan/42 §3.0 - a Claude Code session of this machine is stamped with the account it runs on, as a web session is with its
// slot, so "which sessions ran on which account" can be found again. The hook runs inside the session's own environment: a
// terminal opened as one account (Run in terminal) carries CLAUDE_CONFIG_DIR = that account's profile, every other session
// reads the machine's login. Only an empty cell is written (stampAccount): the account a session started on stays its stamp.
import { readFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { currentMemoryDb } from "./db.js";
import { stampAccount } from "./ingest.js";

/** The e-mail Claude Code is signed in with for this process, or null. */
export function accountOfHost(env: NodeJS.ProcessEnv = process.env, home = homedir()): string | null {
  const file = env.CLAUDE_CONFIG_DIR ? join(env.CLAUDE_CONFIG_DIR, ".claude.json") : join(home, ".claude.json");
  try {
    const email: unknown = JSON.parse(readFileSync(file, "utf8"))?.oauthAccount?.emailAddress;
    return typeof email === "string" && email.includes("@") ? email : null;
  } catch {
    return null; // fail-open (article 9): a missing stamp never fails the ingest
  }
}

/** The hook's session and that e-mail, or null: what a deferred ingest carries so the daemon stamps it later (ingestqueue.ts). */
export function localStamp(payload: { session_id?: unknown }): { session: string; account: string } | null {
  const sid = typeof payload?.session_id === "string" ? payload.session_id : "";
  const who = sid ? accountOfHost() : null;
  return who ? { session: sid, account: who } : null;
}

/** Stamps the hook's session with that e-mail; the caller holds the store's write turn. */
export function stampLocalAccount(payload: { session_id?: unknown }, dbPath = currentMemoryDb()): number {
  const s = localStamp(payload);
  return s ? stampAccount(dbPath, [s.session], s.account) : 0;
}

// 20/12 (the person: a web account's e-mail must reach every machine): the channel carries every e-mail stamp in a side table,
// as it carries titles (retitle.ts). A delta ships only sessions with new messages, so an old session stamped later never left
// this machine, and the merge read no account at all. Receiving fills only a cell holding no e-mail; it adds no row and no id.
type ChannelDb = { exec(sql: string): unknown; prepare(sql: string): { run(...p: unknown[]): { changes: number }; get(...p: unknown[]): unknown } };

/** Channel, export side: every session's e-mail stamp into the bundle (sessions of excluded lanes left out by `notExcluded`). */
export function shipAccounts(db: ChannelDb, notExcluded = "", params: unknown[] = []): number {
  db.exec("CREATE TABLE IF NOT EXISTS main.session_account (session_id TEXT PRIMARY KEY, account TEXT NOT NULL)");
  return db.prepare(`INSERT OR REPLACE INTO main.session_account SELECT id, account FROM src.sessions WHERE account LIKE '%@%'${notExcluded}`).run(...params).changes;
}

/** Channel, merge side: a session here with no e-mail takes the bundle's. */
export function mergeAccounts(db: ChannelDb): number {
  if (!db.prepare("SELECT name FROM src.sqlite_master WHERE type='table' AND name='session_account'").get()) return 0;
  return db.prepare(`UPDATE sessions SET account = (SELECT a.account FROM src.session_account a WHERE a.session_id = sessions.id)
    WHERE (account IS NULL OR account NOT LIKE '%@%') AND id IN (SELECT session_id FROM src.session_account)`).run().changes;
}
