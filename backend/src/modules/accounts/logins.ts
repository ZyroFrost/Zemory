/**
 * plan/42 — where a Claude Code account's login can be found on this machine: the file Claude Code signs in with now, zemory's
 * vault (`<vault>/anthropic/<uuid>.credentials.json` + `.oauthAccount.json`) and, while claude-swap is installed, cswap's copy
 * (`~/.claude-swap-backup/credentials/.creds-<n>-<email>.enc`, base64 of the login, and `configs/.claude-config-<n>-<email>.json`).
 * One reader for "Use" (switch.ts) and the usage of every account (usage.ts). Secrets stay in the returned objects, never logged.
 */
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { vaultDir } from "./store.js";

// outside files of unknown shape: every field is checked where it is read
type Loose = any;
const readJson = (p: string): Loose => { try { return JSON.parse(readFileSync(p, "utf8")); } catch { return null; } };

export interface ClaudeLogin { uuid: string; cred: Loose; account: Loose; from: "signed-in" | "vault" | "cswap" | "profile" }
export const expiryOf = (cred: Loose): number => Number(cred?.claudeAiOauth?.expiresAt ?? 0) || 0;

export function signedInLogin(home: string): ClaudeLogin | null {
  const cred = readJson(join(home, ".claude", ".credentials.json"));
  const uuid = cred?.claudeAiOauth?.accountUuid;
  if (!uuid) return null;
  return { uuid: String(uuid), cred, account: readJson(join(home, ".claude.json"))?.oauthAccount ?? {}, from: "signed-in" };
}

export function vaultLogin(id: string): ClaudeLogin | null {
  const dir = join(vaultDir(), "anthropic");
  const cred = readJson(join(dir, `${id}.credentials.json`));
  if (!cred?.claudeAiOauth) return null;
  return { uuid: id, cred, account: readJson(join(dir, `${id}.oauthAccount.json`)) ?? {}, from: "vault" };
}

/** The profile of "Run in terminal" (profile.ts): a session there refreshes its token, so its copy may be the freshest. */
export const profileDir = (id: string): string => join(vaultDir(), "profiles", `claude-code-${id}`);
export function profileLogin(id: string): ClaudeLogin | null {
  const dir = profileDir(id);
  const cred = readJson(join(dir, ".credentials.json"));
  if (!cred?.claudeAiOauth) return null;
  return { uuid: id, cred, account: readJson(join(dir, ".claude.json"))?.oauthAccount ?? {}, from: "profile" };
}

const cswapRoot = (home: string): string => join(home, ".claude-swap-backup");
const cswapAccounts = (home: string): [string, Loose][] => Object.entries(readJson(join(cswapRoot(home), "sequence.json"))?.accounts ?? {});

/** The account ids cswap's leftover list names (for `zemory account import --from cswap`). */
export const cswapIds = (home: string): string[] => cswapAccounts(home).map(([, a]) => String(a?.uuid ?? "")).filter(Boolean);

export function cswapLogin(id: string, home: string): ClaudeLogin | null {
  const hit = cswapAccounts(home).find(([, a]) => a?.uuid === id);
  if (!hit) return null;
  const [n, a] = hit;
  try {
    const enc = readFileSync(join(cswapRoot(home), "credentials", `.creds-${n}-${a.email}.enc`), "utf8").trim();
    const cred = JSON.parse(Buffer.from(enc, "base64").toString("utf8"));
    if (!cred?.claudeAiOauth) return null;
    const cfgDir = join(cswapRoot(home), "configs");
    const cfgName = existsSync(cfgDir) ? readdirSync(cfgDir).find((f) => f.startsWith(`.claude-config-${n}-`)) : undefined;
    const account = (cfgName && readJson(join(cfgDir, cfgName))?.oauthAccount) || { accountUuid: id, emailAddress: a.email, organizationUuid: a.organizationUuid, organizationName: a.organizationName };
    return { uuid: id, cred, account, from: "cswap" };
  } catch { return null; }
}

/** The saved copies of one account (vault, cswap, its terminal profile), the longest-living token first. */
export function savedLogins(id: string, home: string): ClaudeLogin[] {
  return [vaultLogin(id), cswapLogin(id, home), profileLogin(id)].filter((x): x is ClaudeLogin => !!x).sort((x, y) => expiryOf(y.cred) - expiryOf(x.cred));
}

/** Every Claude account the machine knows, with its best login: the signed-in file for the account in use, else the saved copy
 *  whose token lives longest. */
export function allClaudeLogins(home: string): ClaudeLogin[] {
  const ids = new Set<string>();
  const dir = join(vaultDir(), "anthropic");
  if (existsSync(dir)) for (const f of readdirSync(dir)) { const m = f.match(/^(.+)\.credentials\.json$/); if (m) ids.add(m[1]); }
  for (const [, a] of cswapAccounts(home)) if (a?.uuid) ids.add(String(a.uuid));
  const live = signedInLogin(home);
  if (live) ids.add(live.uuid);
  return [...ids].map((id) => (live?.uuid === id ? live : savedLogins(id, home)[0])).filter((x): x is ClaudeLogin => !!x);
}
