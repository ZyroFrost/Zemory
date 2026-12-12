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
