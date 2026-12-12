/**
 * plan/42 phase 1 — the live usage of the Claude Code account signed in on this machine, read with its own token through the
 * Anthropic client (Cons_Gate_14 § network). Kept in the daemon's memory only (nothing written), asked at most every six
 * minutes (plan/42 §7: half of claude-swap's 1 / 3 min, two machines may share one account's budget) and never before the
 * Retry-After of a 429 has passed. The token is read from Claude Code's own credential file and never leaves this function.
 */
// Since 12/12 every account has its own reading and its own gap (usage.ts); this is that reading for the account in use.
import { homedir } from "node:os";
import type { UsageWindow } from "../../integrations/anthropic-usage.js";
import { signedInLogin } from "./logins.js";
import { readAccountUsage } from "./usage.js";

export interface LiveUsage { accountUuid: string; windows: UsageWindow[]; readAt: string }

/** The last good reading of the signed-in account, refreshed when its gap allows; null with no login or an expired token. */
export async function liveClaudeUsage(home = homedir(), now = Date.now(), fetchImpl: typeof fetch = fetch): Promise<LiveUsage | null> {
  const who = signedInLogin(home)?.cred?.claudeAiOauth;
  if (!who?.accessToken || !who?.accountUuid || (typeof who.expiresAt === "number" && who.expiresAt <= Date.now())) return null;
  const r = await readAccountUsage(String(who.accountUuid), String(who.accessToken), now, fetchImpl);
  return r ? { accountUuid: String(who.accountUuid), ...r } : null;
}
