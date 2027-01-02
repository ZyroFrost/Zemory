/**
 * "Add an account" › sign in a NEW account of a provider whose agent has a CLI (15/12): the agent's own sign-in runs with no
 * window, driven by the daemon, against a fresh folder, so the login the machine uses now is never touched -
 *   Claude Code: `claude auth login --claudeai [--email <e-mail>]` with `CLAUDE_CONFIG_DIR` = the folder;
 *   Codex: `codex login` with `CODEX_HOME` = the folder.
 * The dialog shows the sign-in address and, when the browser shows a code instead of handing the result back, takes the code and
 * the daemon writes it to the sign-in (sendCode). The daemon watches the folder; once the login file names an account it is saved
 * like a capture (vault + register) and the dialog says so; a sign-in that fails says why. A Claude
 * folder becomes that account's profile, the one "Run in terminal" opens. The page asks `loginStatus(id)` until it says done,
 * failed or expired. Providers reached on the web (ChatGPT, Gemini …) sign in through the web slot route, not here.
 */
import { spawn, spawnSync, type ChildProcess } from "node:child_process";
import { cpSync, existsSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { homedir, tmpdir } from "node:os";
import { basename, join } from "node:path";
import { daemonLog } from "../../logging/daemon-log.js";
import { cliProgram } from "../../platform/cli-program.js";
import { profileDir } from "./logins.js";
import { captureCurrent, saveClaudeLogin, vaultDir, type AccountEntry } from "./store.js";
import { forgetUsageState } from "./usage.js";

// outside files of unknown shape: every field is checked where it is read
type Loose = any;
const readJson = (p: string): Loose => { try { return JSON.parse(readFileSync(p, "utf8")); } catch { return null; } };
const EMAIL = /^[^\s@"'&|<>^]+@[^\s@"'&|<>^]+\.[^\s@"'&|<>^]+$/;
const WAIT_MS = 10 * 60_000, EVERY_MS = 2_000;
const SHARED_ITEMS = ["settings.json", "keybindings.json", "CLAUDE.md", "skills", "commands", "agents"];

// `code` names a failure the page words itself (both languages): no-plan = the account has no Claude plan Claude Code can use
export type LoginState = { state: "waiting"; url?: string; askCode?: boolean } | { state: "done"; entry: AccountEntry } | { state: "failed"; error: string; code?: string };
export const NO_PLAN = /subscription|no (active )?plan|upgrade|not (have|eligible)|access to claude code/i;
export const planless = (cred: Loose): boolean => { const s = String(cred?.claudeAiOauth?.subscriptionType ?? "").toLowerCase(); return !s || s === "free" || s === "null"; };
const pending = new Map<string, LoginState>();
/** The running sign-in of each id: its stdin takes the code the page sends (sendCode). */
const procs = new Map<string, ChildProcess>();

/** Where the login of a NEW account lands: its credentials and its account record, or null while not signed in yet. */
export function readLogin(dir: string): { cred: Loose; account: Loose } | null {
  const cred = readJson(join(dir, ".credentials.json"));
  if (!cred?.claudeAiOauth?.accountUuid) return null;
  return { cred, account: readJson(join(dir, ".claude.json"))?.oauthAccount ?? {} };
}

/** Is the agent's CLI on this machine? */
const hasCli = (cmd: string): boolean => spawnSync("where", [cmd], { windowsHide: true }).status === 0;
/** How to start a CLI: its own program when it has one; else through cmd.exe, which knows the `.cmd` of a Node script. */
const cliCall = (cmd: string, args: string[]): [string, string[]] => {
  const exe = cliProgram(cmd);
  return exe ? [exe, args] : ["cmd.exe", ["/d", "/c", cmd, ...args]];
};

// the sign-in prints its address (inside a terminal hyperlink) and, when the browser cannot hand the result back, asks for a code
// eslint-disable-next-line no-control-regex -- the address ends where a terminal escape code (BEL, ESC) begins
const URL_RE = /https:\/\/[^\s\u0007\u001b]+/;
const ASKS_CODE = /paste code/i;
// eslint-disable-next-line no-control-regex -- terminal escape codes (ESC, BEL) are control characters by definition
const strip = (s: string): string => s.replace(/\u001b\]8;;[^\u0007]*\u0007/g, "").replace(/\u001b\[[0-9;]*[A-Za-z]/g, "");

/**
 * Runs one sign-in command with no window (the person never has to find a console): its output gives the page the address and
 * whether a code is asked; the page's code goes to its stdin (sendCode). It ends with the sign-in, or is stopped after the wait.
 * The CLI still opens the browser itself.
 */
function runSignIn(id: string, cmd: string, args: string[], env: Record<string, string>, cwd: string, onUrl?: (url: string) => void): void {
  const child = spawn(cmd, args, { cwd, env: { ...process.env, ...env }, stdio: ["pipe", "pipe", "pipe"], windowsHide: true });
  procs.set(id, child);
  let out = "";
  const seen = (d: Buffer): void => {
    out = (out + d.toString("utf8")).slice(-4000);
    const st = pending.get(id), text = strip(out), url = text.match(URL_RE)?.[0];
    if (st?.state !== "waiting") return;
    if (url && !st.url && onUrl) onUrl(url); // the first time the address shows
    pending.set(id, { state: "waiting", url: url ?? st.url, askCode: ASKS_CODE.test(text) || st.askCode });
  };
  child.stdout?.on("data", seen);
  child.stderr?.on("data", seen);
  child.on("error", (e) => { if (pending.get(id)?.state === "waiting") pending.set(id, { state: "failed", error: e.message }); });
  child.on("exit", (code) => {
    procs.delete(id);
    // a sign-in that ended with an error says why in its last line ("That code wasn't accepted ...")
    if (code && pending.get(id)?.state === "waiting") {
      const last = (strip(out).split(/\r?\n/).map((l) => l.trim()).filter(Boolean).pop() ?? `the sign-in ended with code ${code}`).replace(/^Paste code here if prompted >\s*/i, "");
      pending.set(id, { state: "failed", error: last, ...(NO_PLAN.test(last) ? { code: "no-plan" } : {}) });
    }
  });
}

/**
 * The sign-in page in a browser window Zemory drives (15/12). The tab the CLI opens itself hands the result back through
 * localhost, which a browser may block (Brave's localhost shield) - the web then says "signed in" and the app hears nothing. So
 * the CLI opens no tab (BROWSER=none); Zemory opens the address it prints in a window with a fresh profile (the person picks the
 * account) and a debugging port, reads the tabs every second, and when the page lands on its callback with `code=` it sends
 * `code#state` to the sign-in itself - nobody pastes anything. The window and its profile go when the sign-in ends.
 */
const windows = new Map<string, { pid?: number; port: number; profile: string }>();
async function closeWindow(id: string): Promise<void> {
  const w = windows.get(id);
  if (!w) return;
  windows.delete(id);
  // through the debugging port: the pid spawn returns may be a launcher that handed over and left (measured 15/12: Brave);
  // closing every tab ends the browser of this profile
  try {
    const tabs = (await (await fetch(`http://127.0.0.1:${w.port}/json`)).json()) as Array<{ id?: string }>;
    for (const t of tabs) if (t.id) await fetch(`http://127.0.0.1:${w.port}/json/close/${t.id}`).catch(() => undefined);
  } catch { /* already gone */ }
  // a browser still starting has no port yet (measured 15/12: 7 s on a fresh profile): every process of THIS profile goes,
  // found by the profile folder in its command line - never another browser of the person
  const leaf = basename(w.profile).replace(/[^\w-]/g, "");
  spawnSync("powershell", ["-NoProfile", "-Command", `Get-CimInstance Win32_Process | Where-Object { $_.CommandLine -like '*${leaf}*' -and $_.Name -ne 'powershell.exe' } | ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }`], { windowsHide: true, timeout: 15000 });
  setTimeout(() => { try { rmSync(w.profile, { recursive: true, force: true }); } catch { /* a file still held: the OS temp cleanup takes it */ } }, 4000).unref();
}
/** The code a sign-in callback address carries, in its query or its fragment: `code#state`, or null. */
export function codeOf(address: string): string | null {
  let u: URL;
  try { u = new URL(address); } catch { return null; }
  if (!/callback/i.test(u.pathname)) return null;
  const q = new URLSearchParams(u.search || u.hash.replace(/^#/, ""));
  const code = q.get("code");
  if (!code) return null;
  const state = q.get("state");
  return state ? `${code}#${state}` : code;
}
/** The same code read off the page after the sign-in: that page takes it out of its address and shows it as text to copy (02/01), so a sign-in whose
 *  address alone is read never ends. Only a code that carries the state of this very sign-in (`address`) counts. */
export function codeIn(text: string, address: string): string | null {
  let state: string | null;
  try { state = new URL(address).searchParams.get("state"); } catch { return null; }
  const end = state && /^[\w-]+$/.test(state) ? state : "[\\w-]{20,}";
  return text.match(new RegExp(`(?<![\\w-])[\\w-]{10,}#${end}(?![\\w-])`))?.[0] ?? null;
}
/** The page a sign-in lands on. The sign-in page itself names it in its query, so the path alone is read. */
const CALLBACK = /^https?:\/\/[^?#]*callback/i;
const WORDS = `[document.body?.innerText ?? "", ...[...document.querySelectorAll("input, textarea")].map((e) => e.value)].join("\\n")`;
export async function codeOnPage(port: number, address: string): Promise<string | null> {
  const page = await (await import("../../memory/scanweb.js")).Cdp.connect(port, CALLBACK);
  if (!page) return null;
  try { return codeIn(String(await page.evaluate(WORDS, 5000)), address); } finally { page.close(); }
}
async function openSignInWindow(id: string, url: string): Promise<void> {
  const web = await import("../../memory/scanweb.js");
  const exe = web.findBrowser();
  if (!exe) return; // no browser found: the page offers the address and the code box instead
  const port = await web.freePort(), profile = join(tmpdir(), `zemory-signin-${id}`);
  // the sign-in window is for the person to see: windowsHide stays off on purpose (scanweb.ts opens it the same way)
  const child = spawn(exe, web.browserArgs(profile, port, url), { detached: true, stdio: "ignore", windowsHide: false });
  child.unref();
  windows.set(id, { pid: child.pid, port, profile });
  let reading = false, unread = 0;
  const timer = setInterval(async () => {
    if (pending.get(id)?.state !== "waiting") { clearInterval(timer); void closeWindow(id); return; }
    if (reading) return;
    reading = true;
    try {
      const tabs = ((await (await fetch(`http://127.0.0.1:${port}/json`)).json()) as Array<{ url?: string }>).map((t) => String(t.url ?? ""));
      const landed = tabs.some((t) => CALLBACK.test(t)), code = tabs.map(codeOf).find(Boolean) ?? (landed ? await codeOnPage(port, url) : null);
      if (code) { clearInterval(timer); sendCode(id, code); setTimeout(() => { void closeWindow(id); }, 4000).unref(); }
      else if (landed && ++unread === 10) daemonLog("sign-in: the page after it shows no code this app can read - the code box of the dialog is the way out");
    } catch { /* the browser is still starting, or the person closed it: the code box stays as the way out */ } finally { reading = false; }
  }, 1000);
  timer.unref();
}

/** The code the browser showed, sent to the sign-in that asked for it. */
export function sendCode(id: string, code: string): { ok: boolean; error?: string } {
  const p = procs.get(id), c = code.trim();
  if (!p || !p.stdin || p.stdin.destroyed) return { ok: false, error: "this sign-in is no longer running - open Add account again" };
  if (!c || /[\r\n]/.test(c)) return { ok: false, error: "paste the code the sign-in page shows" };
  p.stdin.write(c + "\n");
  return { ok: true };
}

/** Watches until `found()` gives an entry, failing after the wait; the page reads the state through loginStatus(id). */
function watch(id: string, found: () => AccountEntry | null): void {
  pending.set(id, { state: "waiting" });
  const started = Date.now();
  const end = (s: LoginState): void => { clearInterval(timer); pending.set(id, s); const p = procs.get(id); if (p && s.state === "failed") p.kill(); };
  const timer = setInterval(() => {
    try {
      const entry = found();
      // signed in again: the account's old refusal and read gap go, so the page's next read shows it live (17/12)
      if (entry) { forgetUsageState(entry.id); end({ state: "done", entry }); return; }
    } catch (e) {
      const code = (e as { code?: unknown })?.code;
      end({ state: "failed", error: e instanceof Error ? e.message : String(e), ...(typeof code === "string" ? { code } : {}) });
      return;
    }
    if (pending.get(id)?.state === "failed") { clearInterval(timer); return; } // the sign-in itself ended with an error
    if (Date.now() - started > WAIT_MS) end({ state: "failed", error: "no sign-in within 10 minutes - open Add account again" });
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
    watch(id, () => {
      const got = readLogin(dir);
      if (!got) return null;
      // signed in, but with no plan Claude Code cannot run on it: say so and keep it off the list
      if (planless(got.cred)) throw Object.assign(new Error(`${String(got.account?.emailAddress ?? "this account")} has no Claude plan (Pro, Max, Team or Enterprise) - Claude Code cannot use it`), { code: "no-plan" });
      const entry = saveClaudeLogin(got.cred, got.account);
      const own = profileDir(entry.id); // the folder becomes the account's profile when it has none yet
      if (!existsSync(own)) { try { renameSync(dir, own); } catch { /* a process still on it keeps it in place */ } }
      return entry;
    });
    // the sign-in finishes in the browser it opens; a code the page shows comes back through the dialog (sendCode)
    // BROWSER=none: the CLI opens no tab of its own; Zemory's window takes the page and reads the code back (openSignInWindow)
    runSignIn(id, ...cliCall("claude", ["auth", "login", "--claudeai", ...(mail ? ["--email", mail] : [])]), { CLAUDE_CONFIG_DIR: dir, BROWSER: "none" }, home,
      (url) => { void openSignInWindow(id, url); });
    return { ok: true, id };
  }
  if (agent === "codex") {
    if (!hasCli("codex")) throw new Error("Codex CLI is not installed on this machine (npm i -g @openai/codex)");
    const id = `codex-login-${stamp}`, base = join(vaultDir(), "profiles", id), dir = join(base, ".codex");
    mkdirSync(dir, { recursive: true });
    // captureCurrent reads <home>/.codex/auth.json: the folder is laid out the same way
    watch(id, () => (existsSync(join(dir, "auth.json")) ? captureCurrent("codex", base) : null));
    runSignIn(id, "cmd.exe", ["/d", "/c", "codex", "login"], { CODEX_HOME: dir }, home); // codex is an npm .cmd shim
    return { ok: true, id };
  }
  throw new Error(`no sign-in for '${agent}' - providers on the web sign in through the web slot`);
}

export function loginStatus(id: string): LoginState | { state: "unknown" } {
  return pending.get(id) ?? { state: "unknown" };
}
