/**
 * plan/42 — the outbound client of Anthropic's usage endpoint for one Claude Code account (Cons_Gate_14 § network: the usage
 * and OAuth paths only, with the account's own token, at a capped pace). No model endpoint is called here or anywhere
 * (HP 6, `rule-gates ⑩`). The response shape follows what claude-swap reads (`oauth.py` 437-496): `five_hour` and
 * `seven_day` carry `utilization` + `resets_at`; `limits[]` carries per-model weekly windows (`scope.model.display_name`,
 * `percent`).
 */

export interface UsageWindow { name: string; pct: number; resetsAt: string | null }

const USAGE_URL = "https://api.anthropic.com/api/oauth/usage";
const OAUTH_BETA = "oauth-2025-04-20";

// the response is outside data: every field is checked where it is read
type Loose = any;

/** The windows of a usage response, in a provider-neutral shape. */
export function usageWindows(data: Loose): UsageWindow[] {
  const out: UsageWindow[] = [];
  const add = (name: string, pct: unknown, resetsAt: unknown): void => {
    if (typeof pct === "number" && Number.isFinite(pct)) out.push({ name, pct: Math.round(pct), resetsAt: typeof resetsAt === "string" ? resetsAt : null });
  };
  add("5h", data?.five_hour?.utilization, data?.five_hour?.resets_at);
  add("7d", data?.seven_day?.utilization, data?.seven_day?.resets_at);
  for (const lim of Array.isArray(data?.limits) ? data.limits : []) {
    const name = lim?.scope?.model?.display_name;
    if (typeof name === "string" && name) add(`7d · ${name}`, lim.percent, lim.resets_at);
  }
  return out;
}

export interface UsageResult { ok: boolean; windows: UsageWindow[]; status?: number; retryAfterS?: number; error?: string }

/** One read of the usage of the account that owns `accessToken`. Bounded (5 s); a failure is returned, never thrown. */
export async function fetchClaudeUsage(accessToken: string, fetchImpl: typeof fetch = fetch): Promise<UsageResult> {
  try {
    const res = await fetchImpl(USAGE_URL, {
      headers: { Authorization: `Bearer ${accessToken}`, "anthropic-beta": OAUTH_BETA, "User-Agent": "zemory-accounts/1" },
      signal: AbortSignal.timeout(5000),
    });
    if (!res.ok) {
      const ra = Number(res.headers.get("retry-after"));
      return { ok: false, windows: [], status: res.status, retryAfterS: Number.isFinite(ra) && ra >= 0 ? ra : undefined };
    }
    return { ok: true, windows: usageWindows(await res.json()) };
  } catch (e) {
    return { ok: false, windows: [], error: e instanceof Error ? e.name : String(e) };
  }
}
