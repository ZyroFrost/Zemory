/**
 * plan/42 phase 1 — the live usage of the Claude Code account signed in on this machine, read with its own token through the
 * Anthropic client (Cons_Gate_14 § network). Kept in the daemon's memory only (nothing written), asked at most every six
 * minutes (plan/42 §7: half of claude-swap's 1 / 3 min, two machines may share one account's budget) and never before the
 * Retry-After of a 429 has passed. The token is read from Claude Code's own credential file and never leaves this function.
 */
import { readFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { fetchClaudeUsage, type UsageWindow } from "../../integrations/anthropic-usage.js";

export interface LiveUsage { accountUuid: string; windows: UsageWindow[]; readAt: string }

const MIN_GAP_MS = 6 * 60_000;
let last: LiveUsage | null = null;
let nextAt = 0;

/** The account uuid and access token Claude Code uses now, or null (no file, an API-key login, an expired token). */
function signedIn(home: string): { uuid: string; token: string } | null {
  try {
    const o = JSON.parse(readFileSync(join(home, ".claude", ".credentials.json"), "utf8"))?.claudeAiOauth;
    if (!o?.accessToken || !o?.accountUuid || (typeof o.expiresAt === "number" && o.expiresAt <= Date.now())) return null;
    return { uuid: String(o.accountUuid), token: String(o.accessToken) };
  } catch {
    return null;
  }
}

/** The last good reading, refreshed when the gap allows; null when nothing could be read yet. */
export async function liveClaudeUsage(home = homedir(), now = Date.now(), fetchImpl: typeof fetch = fetch): Promise<LiveUsage | null> {
  const who = signedIn(home);
  if (!who) return null;
  if (last && last.accountUuid !== who.uuid) { last = null; nextAt = 0; } // the account changed: read it now
  if (now < nextAt) return last;
  const r = await fetchClaudeUsage(who.token, fetchImpl);
  nextAt = now + Math.max(MIN_GAP_MS, (r.retryAfterS ?? 0) * 1000);
  if (r.ok) last = { accountUuid: who.uuid, windows: r.windows, readAt: new Date(now).toISOString() };
  return last;
}
