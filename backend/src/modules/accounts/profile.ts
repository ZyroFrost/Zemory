/**
 * plan/42 phase 2 — "Run in terminal": a new terminal window running Claude Code as one saved account, every other terminal and
 * the machine's own login untouched (cswap `run`, plan/42 §2.1): `CLAUDE_CONFIG_DIR` points at a profile of that account.
 * The profile holds a plain login file, so it lives in the vault (`<vault>/profiles/claude-code-<id>/`), never under state/.
 * Seeded like cswap's: `.credentials.json` from the longest-living copy (the profile's own copy counts - a session in it
 * refreshes its token), `.claude.json` keeps the profile's own keys and takes `oauthAccount`, `hasCompletedOnboarding`, a
 * `theme` and the user's `mcpServers`; `settings.json` · `keybindings.json` · `CLAUDE.md` · `skills` · `commands` · `agents`
 * are copied again from `~/.claude` on every launch (Windows has no symlink to share them).
 */
import { spawn } from "node:child_process";
import { cpSync, existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { profileDir, savedLogins } from "./logins.js";
import { accountSetting } from "./settings.js";

const SHARED_ITEMS = ["settings.json", "keybindings.json", "CLAUDE.md", "skills", "commands", "agents"];
// outside files of unknown shape: every field is checked where it is read
type Loose = any;
const readJson = (p: string): Loose => { try { return JSON.parse(readFileSync(p, "utf8")); } catch { return null; } };

/** Seeds or refreshes the profile of one account; returns its folder and who it is. */
export function prepareProfile(id: string, home = homedir()): { dir: string; label: string } {
  const best = savedLogins(id, home)[0];
  if (!best) throw new Error("this account has no saved login yet - sign in to it once, then Add it");
  const dir = profileDir(id);
  mkdirSync(dir, { recursive: true });
  if (best.from !== "profile") writeFileSync(join(dir, ".credentials.json"), JSON.stringify(best.cred));
  const mine = readJson(join(dir, ".claude.json")) ?? {};
  const user = readJson(join(home, ".claude.json")) ?? {};
  const account = best.account && Object.keys(best.account).length ? best.account : mine.oauthAccount;
  writeFileSync(join(dir, ".claude.json"), JSON.stringify({ ...mine, oauthAccount: account, hasCompletedOnboarding: true,
    theme: mine.theme ?? user.theme ?? "dark", ...(user.mcpServers ? { mcpServers: user.mcpServers } : {}) }, null, 2));
  for (const item of SHARED_ITEMS) {
    const from = join(home, ".claude", item);
    if (existsSync(from)) cpSync(from, join(dir, item), { recursive: true, force: true });
  }
  return { dir, label: String(account?.emailAddress ?? id) };
}

/** Opens a new console window running `claude` as the account, in its first tied folder (else `dir`, else home). */
export function runInTerminal(id: string, dir?: string, home = homedir()): { ok: true; label: string; cwd: string } {
  const p = prepareProfile(id, home);
  const cwd = [dir, accountSetting("claude-code", id).dirs?.[0], home].find((d): d is string => !!d && existsSync(d)) ?? home;
  const title = `Claude - ${p.label}`.replace(/["&|<>^]/g, "");
  const child = spawn("cmd.exe", ["/c", "start", `"${title}"`, "cmd", "/k", "claude"], {
    cwd, env: { ...process.env, CLAUDE_CONFIG_DIR: p.dir }, detached: true, stdio: "ignore", windowsVerbatimArguments: true, windowsHide: true, // hides the go-between cmd; start still shows its window (measured 13/12)
  });
  child.unref();
  return { ok: true, label: p.label, cwd };
}
