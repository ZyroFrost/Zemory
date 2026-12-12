/**
 * plan/42 phase 2 — "Use": make one saved account the one Claude Code signs in with on this machine, the way claude-swap does it
 * (plan/42 §2.1): the login (`~/.claude/.credentials.json` › `claudeAiOauth`) and who it is (`~/.claude.json` › `oauthAccount`)
 * are written whole through a temp name, every other key kept (the machine's `mcpOAuth` stays, as cswap keeps its shared
 * fields), the files as they were are copied to the vault first and put back when a write fails.
 * The target's login comes from zemory's vault or, while cswap is still installed, from cswap's own copy - whichever token
 * lives longer (a refresh rotates the token, so the older copy may be dead). The account left behind is saved to the vault
 * first, with the token Claude Code refreshed last. Secrets are copied, never printed (Rule_Gate_21).
 * Every running Claude Code session moves to the new account the next time it reads its login.
 */
import { copyFileSync, existsSync, mkdirSync, readFileSync, readdirSync, renameSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { captureCurrent, saveClaudeLogin, vaultDir } from "./store.js";

// outside files of unknown shape: every field is checked where it is read
type Loose = any;
const readJson = (p: string): Loose => { try { return JSON.parse(readFileSync(p, "utf8")); } catch { return null; } };
const expiry = (cred: Loose): number => Number(cred?.claudeAiOauth?.expiresAt ?? 0) || 0;

/** Written through a temp name in the same folder, so a reader never sees half a file. */
function writeWhole(path: string, data: string): void {
  const tmp = `${path}.zemory-tmp`;
  writeFileSync(tmp, data);
  renameSync(tmp, path);
}

interface Login { cred: Loose; account: Loose; from: "vault" | "cswap" }

function fromVault(id: string): Login | null {
  const dir = join(vaultDir(), "anthropic");
  const cred = readJson(join(dir, `${id}.credentials.json`));
  if (!cred?.claudeAiOauth) return null;
  return { cred, account: readJson(join(dir, `${id}.oauthAccount.json`)) ?? {}, from: "vault" };
}

/** cswap keeps each account as `credentials/.creds-<n>-<email>.enc` (base64 of the login) and `configs/.claude-config-<n>-<email>.json`. */
function fromCswap(id: string, home: string): Login | null {
  const root = join(home, ".claude-swap-backup");
  const seq = readJson(join(root, "sequence.json"));
  const hit = Object.entries(seq?.accounts ?? {}).find(([, a]) => (a as Loose)?.uuid === id);
  if (!hit) return null;
  const [n, a] = hit as [string, Loose];
  try {
    const enc = readFileSync(join(root, "credentials", `.creds-${n}-${a.email}.enc`), "utf8").trim();
    const cred = JSON.parse(Buffer.from(enc, "base64").toString("utf8"));
    if (!cred?.claudeAiOauth) return null;
    const cfgDir = join(root, "configs");
    const cfgName = existsSync(cfgDir) ? readdirSync(cfgDir).find((f) => f.startsWith(`.claude-config-${n}-`)) : undefined;
    const account = (cfgName && readJson(join(cfgDir, cfgName))?.oauthAccount) || { accountUuid: id, emailAddress: a.email, organizationUuid: a.organizationUuid, organizationName: a.organizationName };
    return { cred, account, from: "cswap" };
  } catch { return null; }
}

export interface UseResult { ok: true; changed: boolean; label: string; from?: string }

export function useClaudeAccount(id: string, home = homedir()): UseResult {
  const credPath = join(home, ".claude", ".credentials.json");
  const cfgPath = join(home, ".claude.json");
  const cur = readJson(credPath);
  const curId = cur?.claudeAiOauth?.accountUuid;
  const candidates = [fromVault(id), fromCswap(id, home)].filter((x): x is Login => !!x);
  if (curId === id) return { ok: true, changed: false, label: String(candidates[0]?.account?.emailAddress ?? id) };
  if (!candidates.length) throw new Error("this account has no saved login yet - sign in to it once, then Add it");
  const target = candidates.sort((x, y) => expiry(y.cred) - expiry(x.cred))[0];
  if (expiry(target.cred) && expiry(target.cred) < Date.now() && !target.cred.claudeAiOauth.refreshToken)
    throw new Error("the saved login of this account has expired - sign in to it once, then Add it again");

  const cfg = readJson(cfgPath);
  if (existsSync(cfgPath) && !cfg) throw new Error("~/.claude.json could not be read - nothing was changed");
  if (curId) captureCurrent("claude-code", home); // the account left behind keeps its newest token
  const backup = join(vaultDir(), "_backup");
  mkdirSync(backup, { recursive: true });
  if (existsSync(credPath)) copyFileSync(credPath, join(backup, "claude-code.credentials.json"));
  if (existsSync(cfgPath)) copyFileSync(cfgPath, join(backup, "claude.json"));
  mkdirSync(join(home, ".claude"), { recursive: true });
  try {
    writeWhole(credPath, JSON.stringify({ ...(cur ?? {}), claudeAiOauth: target.cred.claudeAiOauth }));
    writeWhole(cfgPath, JSON.stringify({ ...(cfg ?? {}), oauthAccount: target.account }, null, 2));
  } catch (e) {
    if (existsSync(join(backup, "claude-code.credentials.json"))) copyFileSync(join(backup, "claude-code.credentials.json"), credPath);
    if (existsSync(join(backup, "claude.json"))) copyFileSync(join(backup, "claude.json"), cfgPath);
    throw new Error(`the switch failed and was rolled back: ${e instanceof Error ? e.message : String(e)}`, { cause: e });
  }
  if (target.from === "cswap") saveClaudeLogin(target.cred, target.account); // listed and kept in zemory's vault from now on
  return { ok: true, changed: true, label: String(target.account?.emailAddress ?? id), from: target.from };
}
