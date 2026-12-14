/**
 * plan/42 — the outbound client of the Codex usage endpoint for the Codex login of this machine (Cons_Gate_14 § network: the
 * usage and OAuth paths of the agent service only, with the account's own token). The person 14/12: Codex is shown and read
 * the same way as Claude. Shape as Codex CLI reads it (`/status`): `rate_limit.primary_window` (5 h) and `secondary_window`
 * (7 d), each `used_percent` + `reset_at` (unix seconds) or `reset_after_seconds`. No model endpoint is called (HP 6).
 */
import type { UsageResult, UsageWindow } from "./anthropic-usage.js";

const USAGE_URL = "https://chatgpt.com/backend-api/wham/usage";
// Codex CLI's own OAuth client, the one its login refreshes with
const OAUTH_TOKEN_URL = "https://auth.openai.com/oauth/token";
const OAUTH_CLIENT_ID = "app_EMoamEEZ73f0CkXaXp7hrann";

// the response is outside data: every field is checked where it is read
type Loose = any;

/** The windows of a Codex usage response, in the same shape as Claude's. */
export function codexWindows(data: Loose, now = Date.now()): UsageWindow[] {
  const out: UsageWindow[] = [];
  // a window is named by its length, not its place (14/12: a free plan has one 30-day window, read as "5h")
  const nameOf = (w: Loose, fallback: string): string => {
    const s = Number(w?.limit_window_seconds);
    if (!Number.isFinite(s) || s <= 0) return fallback;
    return s % 86400 === 0 ? `${s / 86400}d` : s % 3600 === 0 ? `${s / 3600}h` : `${Math.round(s / 60)}m`;
  };
  const add = (fallback: string, w: Loose): void => {
    const name = nameOf(w, fallback);
    if (typeof w?.used_percent !== "number" || !Number.isFinite(w.used_percent)) return;
    const at = typeof w.reset_at === "number" ? w.reset_at * 1000 : typeof w.reset_after_seconds === "number" ? now + w.reset_after_seconds * 1000 : NaN;
    out.push({ name, pct: Math.round(w.used_percent), resetsAt: Number.isFinite(at) ? new Date(at).toISOString() : null });
  };
  add("5h", data?.rate_limit?.primary_window);
  add("7d", data?.rate_limit?.secondary_window);
  return out;
}

/** One read of the usage of the Codex login; bounded (5 s); a failure is returned, never thrown. */
export async function fetchCodexUsage(accessToken: string, accountId: string, fetchImpl: typeof fetch = fetch, now = Date.now()): Promise<UsageResult> {
  try {
    const res = await fetchImpl(USAGE_URL, {
      headers: { Authorization: `Bearer ${accessToken}`, ...(accountId ? { "ChatGPT-Account-Id": accountId } : {}), "User-Agent": "zemory-accounts/1" },
      signal: AbortSignal.timeout(5000),
    });
    if (!res.ok) {
      const ra = Number(res.headers.get("retry-after"));
      return { ok: false, windows: [], status: res.status, retryAfterS: Number.isFinite(ra) && ra >= 0 ? ra : undefined };
    }
    return { ok: true, windows: codexWindows(await res.json(), now) };
  } catch (e) {
    return { ok: false, windows: [], error: e instanceof Error ? e.name : String(e) };
  }
}

export interface CodexTokens { accessToken: string; idToken?: string; refreshToken?: string }

/** One OAuth refresh of the Codex login (the refresh token rotates); bounded (10 s); never throws. */
export async function refreshCodexToken(refreshToken: string, fetchImpl: typeof fetch = fetch): Promise<{ ok: boolean; tokens?: CodexTokens; status?: number; error?: string }> {
  try {
    const res = await fetchImpl(OAUTH_TOKEN_URL, {
      method: "POST",
      headers: { "Content-Type": "application/json", "User-Agent": "zemory-accounts/1" },
      body: JSON.stringify({ client_id: OAUTH_CLIENT_ID, grant_type: "refresh_token", refresh_token: refreshToken, scope: "openid profile email" }),
      signal: AbortSignal.timeout(10_000),
    });
    if (!res.ok) return { ok: false, status: res.status };
    const d: Loose = await res.json();
    if (typeof d?.access_token !== "string") return { ok: false, error: "bad-shape" };
    return { ok: true, tokens: { accessToken: d.access_token, idToken: typeof d.id_token === "string" ? d.id_token : undefined, refreshToken: typeof d.refresh_token === "string" && d.refresh_token ? d.refresh_token : undefined } };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.name : String(e) };
  }
}
