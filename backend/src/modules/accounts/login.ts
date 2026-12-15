/**
 * "Add an account" › sign in a NEW Claude account (15/12): Claude Code's own sign-in (`claude auth login`, with `--email` to fill
 * the address and `--sso` for a company login) runs in a console window of its own, against a fresh profile folder
 * (`CLAUDE_CONFIG_DIR`), so the login the machine uses now is never touched. The daemon watches that folder; once the login
 * file names an account it is saved like a capture (vault + register) and the folder becomes that account's profile, the one
 * "Run in terminal" opens. The page asks `loginStatus(id)` until it says done, failed or expired.
 */
import { spawn } from "node:child_process";
import { cpSync, existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { profileDir } from "./logins.js";
import { saveClaudeLogin, type AccountEntry } from "./store.js";

// outside files of unknown shape: every field is checked where it is read
type Loose = any;
const readJson = (p: string): Loose => { try { return JSON.parse(readFileSync(p, "utf8")); } catch { return null; } };
const EMAIL = /^[^\s@"'&|<>^]+@[^\s@"'&|<>^]+\.[^\s@"'&|<>^]+$/;
const WAIT_MS = 10 * 60_000, EVERY_MS = 2_000;
const SHARED_ITEMS = ["settings.json", "keybindings.json", "CLAUDE.md", "skills", "commands", "agents"];

export type LoginState = { state: "waiting" } | { state: "done"; entry: AccountEntry } | { state: "failed"; error: string };
const pending = new Map<string, LoginState>();

/** Where the login of a NEW account lands: its credentials and its account record, or null while not signed in yet. */
export function readLogin(dir: string): { cred: Loose; account: Loose } | null {
  const cred = readJson(join(dir, ".credentials.json"));
  if (!cred?.claudeAiOauth?.accountUuid) return null;
  return { cred, account: readJson(join(dir, ".claude.json"))?.oauthAccount ?? {} };
}

/** Opens the sign-in window for a new Claude account; returns the id the page polls with. */
export function startClaudeLogin(email: string, sso: boolean, home = homedir()): { ok: true; id: string } {
  const mail = email.trim();
  if (mail && !EMAIL.test(mail)) throw new Error("the e-mail address does not look right");
  const id = `login-${Date.now()}`, dir = profileDir(id);
  mkdirSync(dir, { recursive: true });
  const user = readJson(join(home, ".claude.json")) ?? {};
  writeFileSync(join(dir, ".claude.json"), JSON.stringify({ hasCompletedOnboarding: true, theme: user.theme ?? "dark" }, null, 2));
  for (const item of SHARED_ITEMS) {
    const from = join(home, ".claude", item);
    if (existsSync(from)) cpSync(from, join(dir, item), { recursive: true, force: true });
  }
  const args = ["auth", "login", "--claudeai", ...(mail ? ["--email", mail] : []), ...(sso ? ["--sso"] : [])];
  const title = `Claude sign-in${mail ? ` - ${mail}` : ""}`;
  // the window stays visible: the person finishes the sign-in in the browser it opens and may need the code it prints
  const child = spawn("cmd.exe", ["/c", "start", `"${title}"`, "cmd", "/k", "claude", ...args], {
    cwd: home, env: { ...process.env, CLAUDE_CONFIG_DIR: dir }, detached: true, stdio: "ignore", windowsVerbatimArguments: true, windowsHide: true,
  });
  child.unref();
  pending.set(id, { state: "waiting" });
  const started = Date.now();
  const timer = setInterval(() => {
    const got = readLogin(dir);
    if (got) {
      clearInterval(timer);
      try {
        const entry = saveClaudeLogin(got.cred, got.account);
        const own = profileDir(entry.id); // the folder becomes the account's profile when it has none yet
        if (!existsSync(own)) { try { renameSync(dir, own); } catch { /* a window still open on it keeps it in place */ } }
        pending.set(id, { state: "done", entry });
      } catch (e) { pending.set(id, { state: "failed", error: e instanceof Error ? e.message : String(e) }); }
    } else if (Date.now() - started > WAIT_MS) {
      clearInterval(timer);
      pending.set(id, { state: "failed", error: "no sign-in within 10 minutes - open Add account again" });
    }
  }, EVERY_MS);
  timer.unref();
  return { ok: true, id };
}

export function loginStatus(id: string): LoginState | { state: "unknown" } {
  return pending.get(id) ?? { state: "unknown" };
}
