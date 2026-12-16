/**
 * plan/42 — the live usage of the Codex login of this machine (`~/.codex/auth.json`), read like every Claude account (usage.ts):
 * at most every five minutes, a failed first read again in 30 s, never before a 429's Retry-After; kept in memory only.
 * An access token that ended is refreshed only while no Codex process runs (the refresh token rotates: a Codex running on the
 * old one would lose its login), and Codex's file is written back whole through a temp name, as Codex writes it.
 */
import { execFileSync } from "node:child_process";
import { readFileSync, renameSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { fetchCodexUsage, refreshCodexToken } from "../../integrations/openai-usage.js";
import { FAIL_RETRY_MS, MIN_GAP_MS, type UsageReading } from "./usage.js";

const REFRESH_AHEAD_MS = 10 * 60_000;
let slot: { last: UsageReading | null; nextAt: number; problem: string | null } = { last: null, nextAt: 0, problem: null };
let refreshNextAt = 0;

// Codex's own file: every field is checked where it is read
type Loose = any;
const expOf = (jwt: unknown): number => { try { return Number(JSON.parse(Buffer.from(String(jwt).split(".")[1] ?? "", "base64url").toString("utf8")).exp) * 1000 || 0; } catch { return 0; } };

/** Whether a Codex CLI process runs now (its command line names codex); unknown counts as running, so nothing is refreshed. */
export function codexRunning(): boolean {
  if (process.platform !== "win32") {
    try { return execFileSync("pgrep", ["-f", "codex"], { encoding: "utf8", timeout: 5000, windowsHide: true }).trim().length > 0; } catch (e) { return (e as { status?: number }).status !== 1; }
  }
  try {
    const out = execFileSync("powershell.exe", ["-NoProfile", "-Command", "@(Get-CimInstance Win32_Process | Where-Object { $_.CommandLine -match '[\\\\/]codex(\\.exe|\\.js)?[\" ]|@openai[\\\\/]codex' }).Count"], { encoding: "utf8", timeout: 15_000, windowsHide: true });
    return Number(out.trim()) > 0;
  } catch { return true; }
}

/** A live access token of the Codex login, refreshed first when it ended (only with no Codex running). null = unusable. */
async function liveToken(home: string, now: number, fetchImpl: typeof fetch, running: () => boolean): Promise<{ token: string; accountId: string } | null> {
  const file = join(home, ".codex", "auth.json");
  let auth: Loose;
  try { auth = JSON.parse(readFileSync(file, "utf8")); } catch { return null; }
  const t = auth?.tokens;
  if (!t?.access_token) return null;
  const accountId = String(t.account_id ?? "");
  if (expOf(t.access_token) - REFRESH_AHEAD_MS > now) return { token: String(t.access_token), accountId };
  if (!t.refresh_token) { slot.problem = "no-refresh-token"; return null; }
  if (now < refreshNextAt) return null;
  if (running()) { slot.problem = "codex-running"; return null; }
  const r = await refreshCodexToken(String(t.refresh_token), fetchImpl);
  if (!r.ok || !r.tokens) { refreshNextAt = now + MIN_GAP_MS; slot.problem = r.status ? `refresh-http-${r.status}` : "refresh-unreachable"; return null; }
  const next = { ...auth, tokens: { ...t, access_token: r.tokens.accessToken, ...(r.tokens.idToken ? { id_token: r.tokens.idToken } : {}), ...(r.tokens.refreshToken ? { refresh_token: r.tokens.refreshToken } : {}) }, last_refresh: new Date(now).toISOString() };
  writeFileSync(`${file}.tmp`, JSON.stringify(next, null, 2));
  renameSync(`${file}.tmp`, file); // the rotated refresh token must not be lost
  return { token: r.tokens.accessToken, accountId };
}

/** The last good reading of the Codex login, asked again when its gap allows. */
export async function readCodexUsage(home = homedir(), now = Date.now(), fetchImpl: typeof fetch = fetch, running: () => boolean = codexRunning): Promise<UsageReading | null> {
  if (now < slot.nextAt) return slot.last;
  const live = await liveToken(home, now, fetchImpl, running).catch(() => null);
  if (!live) { slot.nextAt = now + (slot.last ? MIN_GAP_MS : FAIL_RETRY_MS); return slot.last; }
  const r = await fetchCodexUsage(live.token, live.accountId, fetchImpl, now);
  slot.nextAt = now + Math.max(r.ok || slot.last ? MIN_GAP_MS : FAIL_RETRY_MS, (r.retryAfterS ?? 0) * 1000);
  if (r.ok) slot = { ...slot, last: { windows: r.windows, readAt: new Date(now).toISOString() }, problem: null };
  else if (!slot.last) slot.problem = r.status ? `usage-http-${r.status}` : "usage-unreachable";
  return slot.last;
}

export const codexUsageProblem = (): string | null => slot.problem;
/** The last good reading, without asking the network (the Accounts page answers from it at once, 16/12). */
export const cachedCodexUsage = (): UsageReading | null => slot.last;
/** Tests start from nothing. */
export const resetCodexUsage = (): void => { slot = { last: null, nextAt: 0, problem: null }; refreshNextAt = 0; };
