/**
 * plan/42 — the usage of EVERY Claude Code account, each read with its own token through the Anthropic client
 * (Cons_Gate_14 § network), not only the one signed in: a reading per account, kept in the daemon's memory only, asked at most
 * every five minutes per account (plan/42 §7) and never before a 429's Retry-After. The daemon refreshes them in the background
 * (watch.ts), so an account not in use - or the page not open - still shows a fresh number.
 * An expired token of an account NOT signed in is refreshed here with its refresh token and the new login is written back to
 * zemory's vault, its only holder since cswap was removed (05_CHANGES [2026-12-12g]): before, an expired token was skipped and
 * the account showed no usage for good. The signed-in account is never refreshed here: Claude Code refreshes its own.
 */
import { mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { fetchClaudeUsage, refreshClaudeToken, type UsageWindow } from "../../integrations/anthropic-usage.js";
import { allClaudeLogins, expiryOf, signedInLogin, type ClaudeLogin } from "./logins.js";
import { adoptClaudeLogin, saveClaudeCred, stateDir } from "./store.js";

export interface UsageReading { windows: UsageWindow[]; readAt: string }
interface Slot { last: UsageReading | null; nextAt: number }

/**
 * The last good reading of each account, kept on disk too (16/12, the person: "it must keep the last usage, not keep saying it
 * cannot read it"): the readings lived in the daemon's memory only, so every restart blanked every row until a read came back,
 * and a 429 kept it blank for minutes. Loaded once when the daemon first asks; written on every good read. Usage figures only,
 * no token.
 */
const cacheFile = (): string => join(stateDir(), "usage-last.json");
let loaded = false;
function loadSaved(): void {
  if (loaded) return;
  loaded = true;
  try {
    const saved = JSON.parse(readFileSync(cacheFile(), "utf8")) as Record<string, UsageReading>;
    for (const [uuid, r] of Object.entries(saved)) if (r?.windows?.length && !slots.has(uuid)) slots.set(uuid, { last: r, nextAt: 0 });
  } catch { /* none yet */ }
}
function saveAll(): void {
  try {
    const out: Record<string, UsageReading> = {};
    for (const [uuid, s] of slots) if (s.last) out[uuid] = s.last;
    mkdirSync(stateDir(), { recursive: true });
    const tmp = `${cacheFile()}.tmp`;
    writeFileSync(tmp, JSON.stringify(out));
    renameSync(tmp, cacheFile());
  } catch { /* the reading still lives in memory */ }
}

/** Each account is asked again every five minutes (the person's choice of 12/12, to see the usage all the time); a 429 waits longer. */
export const MIN_GAP_MS = 5 * 60_000;
/** A first read that failed is tried again this soon. */
export const FAIL_RETRY_MS = 30_000;
/** A token this close to its end is refreshed before it is used. */
const REFRESH_AHEAD_MS = 10 * 60_000;
const slots = new Map<string, Slot>();
/** Why an account has no reading (a refresh the server refused, no refresh token); cleared by the next good reading. */
const problems = new Map<string, string>();
const refreshNextAt = new Map<string, number>();
const inflight = new Map<string, Promise<string | null>>();

/** One account's reading: the last good one, asked again when its gap allows (or at once with `force`). */
export async function readAccountUsage(uuid: string, token: string, now = Date.now(), fetchImpl: typeof fetch = fetch, force = false): Promise<UsageReading | null> {
  loadSaved();
  let s = slots.get(uuid);
  if (!s) { s = { last: null, nextAt: 0 }; slots.set(uuid, s); }
  if (!force && now < s.nextAt) return s.last;
  const r = await fetchClaudeUsage(token, fetchImpl);
  // a failed read with nothing to show is tried again in 30 s, never left blank for five minutes (13/12: right after a daemon
  // restart every row read "no usage" and the rail chip went with them); a 429 still waits for its Retry-After
  const gap = r.ok || s.last ? MIN_GAP_MS : FAIL_RETRY_MS;
  s.nextAt = now + Math.max(gap, (r.retryAfterS ?? 0) * 1000);
  if (r.ok) { s.last = { windows: r.windows, readAt: new Date(now).toISOString() }; problems.delete(uuid); saveAll(); }
  else problems.set(uuid, r.status ? `usage-http-${r.status}` : "usage-unreachable"); // the last reading stays shown, with why it is not newer
  return s.last;
}

export const cachedUsage = (uuid: string): UsageReading | null => { loadSaved(); return slots.get(uuid)?.last ?? null; };
export const usageProblem = (uuid: string): string | null => problems.get(uuid) ?? null;

/** A saved login with a live access token: refreshed first when its token ended (or ends within ten minutes). null = unusable. */
async function liveToken(l: ClaudeLogin, signedIn: string | undefined, now: number, fetchImpl: typeof fetch): Promise<string | null> {
  const oauth = l.cred?.claudeAiOauth;
  if (!oauth?.accessToken) return null;
  const exp = expiryOf(l.cred);
  if (!exp || exp - REFRESH_AHEAD_MS > now) return String(oauth.accessToken);
  // the signed-in copy and a terminal profile belong to Claude Code, which refreshes them; the vault and cswap's leftover copy
  // have no other owner (cswap is removed), so zemory refreshes them and keeps the result in the vault
  if (l.uuid === signedIn || (l.from !== "vault" && l.from !== "cswap")) return exp > now ? String(oauth.accessToken) : null;
  if (!oauth.refreshToken) { problems.set(l.uuid, "no-refresh-token"); return null; }
  if (now < (refreshNextAt.get(l.uuid) ?? 0)) return exp > now ? String(oauth.accessToken) : null;
  // one refresh per account at a time: a second one in parallel would send the refresh token the first just rotated away
  const running = inflight.get(l.uuid);
  if (running) return running;
  const p = refreshOne(l, oauth, exp, now, fetchImpl).finally(() => inflight.delete(l.uuid));
  inflight.set(l.uuid, p);
  return p;
}

async function refreshOne(l: ClaudeLogin, oauth: Record<string, unknown>, exp: number, now: number, fetchImpl: typeof fetch): Promise<string | null> {
  const r = await refreshClaudeToken(String(oauth.refreshToken), now, fetchImpl);
  if (!r.ok || !r.accessToken) {
    refreshNextAt.set(l.uuid, now + MIN_GAP_MS);
    problems.set(l.uuid, r.status ? `refresh-http-${r.status}` : "refresh-unreachable");
    return exp > now ? String(oauth.accessToken) : null;
  }
  const next = { ...oauth, accessToken: r.accessToken, expiresAt: r.expiresAt, ...(r.refreshToken ? { refreshToken: r.refreshToken } : {}), ...(r.scopes ? { scopes: r.scopes } : {}) };
  // the rotated refresh token must not be lost; a cswap copy moves into the vault with who it is
  if (l.from === "cswap") adoptClaudeLogin(l.uuid, { ...l.cred, claudeAiOauth: next }, l.account);
  else saveClaudeCred(l.uuid, { ...l.cred, claudeAiOauth: next });
  return r.accessToken;
}

/** Every account is asked when it is due, side by side; an expired saved login is refreshed first; `force` names one to ask now. */
export async function refreshAllClaude(home = homedir(), now = Date.now(), fetchImpl: typeof fetch = fetch, force?: string): Promise<void> {
  const signedIn = signedInLogin(home)?.uuid;
  await Promise.all(allClaudeLogins(home).map(async (l) => {
    const token = await liveToken(l, signedIn, now, fetchImpl).catch(() => null);
    if (token) await readAccountUsage(l.uuid, token, now, fetchImpl, l.uuid === force).catch(() => null);
  }));
}
