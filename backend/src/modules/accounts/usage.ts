/**
 * plan/42 — the usage of EVERY Claude Code account, each read with its own token through the Anthropic client
 * (Cons_Gate_14 § network), not only the one signed in: a reading per account, kept in the daemon's memory only, asked at most
 * every six minutes per account (plan/42 §7) and never before a 429's Retry-After. The daemon refreshes them in the background
 * (watch.ts), so an account not in use - or the page not open - still shows a fresh number (12/12: the account just left kept
 * cswap's old figure until it was picked again).
 * A token is used only while it is valid: an expired one is skipped, never refreshed here, because a refresh rotates the token
 * and would kill the copy cswap still holds (logins.ts picks the longest-living copy).
 */
import { homedir } from "node:os";
import { fetchClaudeUsage, type UsageWindow } from "../../integrations/anthropic-usage.js";
import { allClaudeLogins, expiryOf } from "./logins.js";

export interface UsageReading { windows: UsageWindow[]; readAt: string }
interface Slot { last: UsageReading | null; nextAt: number }

/** Each account is asked again every five minutes (the person's choice of 12/12, to see the usage all the time); a 429 waits longer. */
export const MIN_GAP_MS = 5 * 60_000;
const slots = new Map<string, Slot>();

/** One account's reading: the last good one, asked again when its gap allows (or at once with `force`). */
export async function readAccountUsage(uuid: string, token: string, now = Date.now(), fetchImpl: typeof fetch = fetch, force = false): Promise<UsageReading | null> {
  let s = slots.get(uuid);
  if (!s) { s = { last: null, nextAt: 0 }; slots.set(uuid, s); }
  if (!force && now < s.nextAt) return s.last;
  const r = await fetchClaudeUsage(token, fetchImpl);
  s.nextAt = now + Math.max(MIN_GAP_MS, (r.retryAfterS ?? 0) * 1000);
  if (r.ok) s.last = { windows: r.windows, readAt: new Date(now).toISOString() };
  return s.last;
}

export const cachedUsage = (uuid: string): UsageReading | null => slots.get(uuid)?.last ?? null;

/** Every account with a valid token is asked when it is due, side by side; `force` names one account to ask now. */
export async function refreshAllClaude(home = homedir(), now = Date.now(), fetchImpl: typeof fetch = fetch, force?: string): Promise<void> {
  const due = allClaudeLogins(home).filter((l) => l.cred?.claudeAiOauth?.accessToken && (!expiryOf(l.cred) || expiryOf(l.cred) > now));
  await Promise.all(due.map((l) => readAccountUsage(l.uuid, String(l.cred.claudeAiOauth.accessToken), now, fetchImpl, l.uuid === force).catch(() => null)));
}
