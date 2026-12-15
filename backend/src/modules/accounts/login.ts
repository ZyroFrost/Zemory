/**
 * "Add an account" › sign in a NEW account of a provider whose agent has a CLI (15/12): the agent's own sign-in runs in a console
 * window of its own against a fresh folder, so the login the machine uses now is never touched -
 *   Claude Code: `claude auth login --claudeai [--email <e-mail>]` with `CLAUDE_CONFIG_DIR` = the folder;
 *   Codex: `codex login` with `CODEX_HOME` = the folder.
 * The daemon watches that folder; once the login file names an account it is saved like a capture (vault + register). A Claude
 * folder becomes that account's profile, the one "Run in terminal" opens. The page asks `loginStatus(id)` until it says done,
 * failed or expired. Providers reached on the web (ChatGPT, Gemini …) sign in through the web slot route, not here.
 */
import { spawn, spawnSync } from "node:child_process";
import { cpSync, existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { profileDir } from "./logins.js";
import { captureCurrent, saveClaudeLogin, vaultDir, type AccountEntry } from "./store.js";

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

/** Is the agent's CLI on this machine? */
const hasCli = (cmd: string): boolean => spawnSync("where", [cmd], { windowsHide: true }).status === 0;

/** A visible console running one sign-in command with the given environment. */
function openWindow(title: string, cmd: string, args: string[], env: Record<string, string>, cwd: string): void {
  const child = spawn("cmd.exe", ["/c", "start", `"${title.replace(/["&|<>^]/g, "")}"`, "cmd", "/k", cmd, ...args], {
    cwd, env: { ...process.env, ...env }, detached: true, stdio: "ignore", windowsVerbatimArguments: true, windowsHide: true,
  });
  child.unref();
}

/** Watches until `found()` gives an entry, failing after the wait; the page reads the state through loginStatus(id). */
function watch(id: string, found: () => AccountEntry | null): void {
  pending.set(id, { state: "waiting" });
  const started = Date.now();
  const timer = setInterval(() => {
    try {
      const entry = found();
      if (entry) { clearInterval(timer); pending.set(id, { state: "done", entry }); return; }
    } catch (e) { clearInterval(timer); pending.set(id, { state: "failed", error: e instanceof Error ? e.message : String(e) }); return; }
    if (Date.now() - started > WAIT_MS) { clearInterval(timer); pending.set(id, { state: "failed", error: "no sign-in within 10 minutes - open Add account again" }); }
  }, EVERY_MS);
  timer.unref();
}

/** The agents whose sign-in this machine can open (their CLI is installed): the page lists only these. */
export function loginAgents(): string[] {
  return [["claude-code", "claude"], ["codex", "codex"]].filter(([, cmd]) => hasCli(cmd)).map(([a]) => a);
}

/** Opens the sign-in window for a new account of `agent` (claude-code · codex); returns the id the page polls with. */
export function startLogin(agent: string, email: string, home = homedir()): { ok: true; id: string } {
  const mail = email.trim();
  if (mail && !EMAIL.test(mail)) throw new Error("the e-mail address does not look right");
  const stamp = Date.now();
  if (agent === "claude-code") {
    if (!hasCli("claude")) throw new Error("Claude Code is not installed on this machine");
    const id = `login-${stamp}`, dir = profileDir(id);
    mkdirSync(dir, { recursive: true });
    const user = readJson(join(home, ".claude.json")) ?? {};
    writeFileSync(join(dir, ".claude.json"), JSON.stringify({ hasCompletedOnboarding: true, theme: user.theme ?? "dark" }, null, 2));
    for (const item of SHARED_ITEMS) {
      const from = join(home, ".claude", item);
      if (existsSync(from)) cpSync(from, join(dir, item), { recursive: true, force: true });
    }
    // the window stays visible: the sign-in finishes in the browser it opens, and may need the code it prints
    openWindow(`Claude sign-in${mail ? ` - ${mail}` : ""}`, "claude", ["auth", "login", "--claudeai", ...(mail ? ["--email", mail] : [])], { CLAUDE_CONFIG_DIR: dir }, home);
    watch(id, () => {
      const got = readLogin(dir);
      if (!got) return null;
      const entry = saveClaudeLogin(got.cred, got.account);
      const own = profileDir(entry.id); // the folder becomes the account's profile when it has none yet
      if (!existsSync(own)) { try { renameSync(dir, own); } catch { /* a window still open on it keeps it in place */ } }
      return entry;
    });
    return { ok: true, id };
  }
  if (agent === "codex") {
    if (!hasCli("codex")) throw new Error("Codex CLI is not installed on this machine (npm i -g @openai/codex)");
    const id = `codex-login-${stamp}`, base = join(vaultDir(), "profiles", id), dir = join(base, ".codex");
    mkdirSync(dir, { recursive: true });
    openWindow(`Codex sign-in${mail ? ` - ${mail}` : ""}`, "codex", ["login"], { CODEX_HOME: dir }, home);
    // captureCurrent reads <home>/.codex/auth.json: the folder is laid out the same way
    watch(id, () => (existsSync(join(dir, "auth.json")) ? captureCurrent("codex", base) : null));
    return { ok: true, id };
  }
  throw new Error(`no sign-in for '${agent}' - providers on the web sign in through the web slot`);
}

export function loginStatus(id: string): LoginState | { state: "unknown" } {
  return pending.get(id) ?? { state: "unknown" };
}
