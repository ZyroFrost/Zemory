/**
 * plan/42 phase 2 — "Use": make one saved account the one Claude Code signs in with on this machine, the way claude-swap does it
 * (plan/42 §2.1): the login (`~/.claude/.credentials.json` › `claudeAiOauth`) and who it is (`~/.claude.json` › `oauthAccount`)
 * are written whole through a temp name, every other key kept (the machine's `mcpOAuth` stays, as cswap keeps its shared
 * fields), the files as they were are copied to the vault first and put back when a write fails.
 * The target's login comes from zemory's vault or, while cswap is still installed, from cswap's own copy - whichever token
 * lives longer (a refresh rotates the token, so the older copy may be dead). The account left behind is saved to the vault
 * first, with the token Claude Code refreshed last. Secrets are copied, never printed (Rule_Gate_21).
 * cswap's register is told which account is in use, so its own next switch saves the right slot.
 * Every running Claude Code session moves to the new account the next time it reads its login.
 */
import { copyFileSync, existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { expiryOf as expiry, savedLogins } from "./logins.js";
import { captureCurrent, saveClaudeLogin, vaultDir } from "./store.js";

// outside files of unknown shape: every field is checked where it is read
type Loose = any;
const readJson = (p: string): Loose => { try { return JSON.parse(readFileSync(p, "utf8")); } catch { return null; } };

/** Written through a temp name in the same folder, so a reader never sees half a file. */
function writeWhole(path: string, data: string): void {
  const tmp = `${path}.zemory-tmp`;
  writeFileSync(tmp, data);
  renameSync(tmp, path);
}

/** While cswap is installed its register must name the account in use, or its next switch saves this login into another
 *  account's slot: `activeAccountNumber` is set the way cswap sets it (a number, `lastUpdated` as `YYYY-MM-DDTHH:MM:SSZ`). */
function markCswapActive(id: string, home: string): void {
  const p = join(home, ".claude-swap-backup", "sequence.json");
  const seq = readJson(p);
  const hit = Object.entries(seq?.accounts ?? {}).find(([, a]) => (a as Loose)?.uuid === id);
  if (!seq || !hit) return;
  writeWhole(p, JSON.stringify({ ...seq, activeAccountNumber: Number(hit[0]), lastUpdated: new Date().toISOString().replace(/\.\d+Z$/, "Z") }, null, 2));
}

export interface UseResult { ok: true; changed: boolean; label: string; from?: string }

export function useClaudeAccount(id: string, home = homedir()): UseResult {
  const credPath = join(home, ".claude", ".credentials.json");
  const cfgPath = join(home, ".claude.json");
  const cur = readJson(credPath);
  const curId = cur?.claudeAiOauth?.accountUuid;
  const candidates = savedLogins(id, home);
  if (curId === id) return { ok: true, changed: false, label: String(candidates[0]?.account?.emailAddress ?? id) };
  if (!candidates.length) throw new Error("this account has no saved login yet - sign in to it once, then Add it");
  const target = candidates[0];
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
  try { markCswapActive(id, home); } catch { /* cswap's register is best effort: the switch itself is done */ }
  if (target.from === "cswap") saveClaudeLogin(target.cred, target.account); // listed and kept in zemory's vault from now on
  return { ok: true, changed: true, label: String(target.account?.emailAddress ?? id), from: target.from };
}
