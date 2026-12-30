/**
 * plan/42 — adding an account: the register (no secret) and the vault (the secret), Cons_Gate_11 § write boundary.
 * - register: `<memory dir>/state/accounts/registry.json` — agent, service, id, label, org, auth kind, when added.
 * - vault: `<_ConfigVault>/zemory/credentials/accounts/<service>/<id>.*` (Rule_Gate_21 Do 3a·3c): a login file is copied as a
 *   whole file, never read into a string that could be printed; a pasted token is written once and never returned.
 * Tests point both elsewhere with ZEMORY_ACCOUNTS_STATE and ZEMORY_ACCOUNTS_VAULT.
 */
import { createHash } from "node:crypto";
import { copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join } from "node:path";
import { settingsDb } from "../../config/settings-store.js";
import { currentMemoryDir } from "../../memory/db.js";
import { daemonLog } from "../../logging/daemon-log.js"; // the vault move is written to daemon.log (14/12: stderr reached no file)
import { placeVault } from "./vault-place.js";

export type AuthKind = "oauth" | "api-key" | "web-token";
export interface AccountEntry { agent: string; service: string; id: string; label: string; org?: string; auth: AuthKind; addedAt: string }

export const stateDir = (): string => process.env.ZEMORY_ACCOUNTS_STATE || join(currentMemoryDir(), "state", "accounts");
/** zemory's data dir is `<_ConfigVault>/zemory/data`: the vault of its logins sits beside it - unless that is inside a repo,
 *  then `~/.zemory/credentials/accounts` (vault-place.ts: a login never sits in a git worktree). */
export const vaultDir = (): string => process.env.ZEMORY_ACCOUNTS_VAULT || placeVault(join(dirname(currentMemoryDir()), "credentials", "accounts"), homedir(), daemonLog);

// outside files of unknown shape: every field is checked where it is read
type Loose = any;
const readJson = (p: string): Loose => { try { return JSON.parse(readFileSync(p, "utf8")); } catch { return null; } };

/** Where the settings of the accounts lie: with every other setting, or beside the register a test points elsewhere. */
export const accountSettingsDb = (): string => (process.env.ZEMORY_ACCOUNTS_STATE ? join(stateDir(), "settings.db") : settingsDb());
/** One part of a file that held settings until 5.18.0 (now rows of settings.db); null = no such file here. */
export function oldState(name: string, part: string): Record<string, unknown> | null {
  const p = readJson(join(stateDir(), name))?.[part];
  return p && typeof p === "object" ? p : null;
}

export function listAccounts(): AccountEntry[] {
  const r = readJson(join(stateDir(), "registry.json"));
  return Array.isArray(r?.accounts) ? r.accounts : [];
}

/** Adds or replaces (same agent + id) one entry; the file is written whole through a temp name. */
function saveEntry(e: AccountEntry): AccountEntry {
  const all = listAccounts().filter((x) => !(x.agent === e.agent && x.id === e.id));
  all.push(e);
  const dir = stateDir(), p = join(dir, "registry.json"), tmp = `${p}.tmp`;
  mkdirSync(dir, { recursive: true });
  writeFileSync(tmp, JSON.stringify({ accounts: all }, null, 1));
  renameSync(tmp, p);
  return e;
}

function vaultFile(service: string, name: string): string {
  const dir = join(vaultDir(), service);
  mkdirSync(dir, { recursive: true });
  return join(dir, name);
}

/** Claude Code: the login it uses now (`~/.claude/.credentials.json`) and who it is (`oauthAccount` of `~/.claude.json`). */
function captureClaude(home: string): AccountEntry {
  const cred = join(home, ".claude", ".credentials.json");
  const uuid = readJson(cred)?.claudeAiOauth?.accountUuid;
  if (!uuid) throw new Error("Claude Code has no OAuth login on this machine (sign in with `claude` first)");
  const acc = readJson(join(home, ".claude.json"))?.oauthAccount ?? {};
  copyFileSync(cred, vaultFile("anthropic", `${uuid}.credentials.json`));
  writeFileSync(vaultFile("anthropic", `${uuid}.oauthAccount.json`), JSON.stringify(acc));
  return saveEntry({ agent: "claude-code", service: "anthropic", id: String(uuid), label: String(acc.emailAddress ?? uuid), org: acc.organizationName, auth: "oauth", addedAt: new Date().toISOString() });
}

/** A Claude login taken from elsewhere (cswap's copy): kept in the vault as two files and listed, the same shape as a capture. */
export function saveClaudeLogin(cred: Loose, acc: Loose): AccountEntry {
  const uuid = String(cred?.claudeAiOauth?.accountUuid ?? acc?.accountUuid ?? "");
  if (!uuid) throw new Error("the login names no account");
  writeFileSync(vaultFile("anthropic", `${uuid}.credentials.json`), JSON.stringify(cred));
  writeFileSync(vaultFile("anthropic", `${uuid}.oauthAccount.json`), JSON.stringify(acc ?? {}));
  return saveEntry({ agent: "claude-code", service: "anthropic", id: uuid, label: String(acc?.emailAddress ?? uuid), org: acc?.organizationName, auth: "oauth", addedAt: new Date().toISOString() });
}

/** A refreshed login that came from cswap's leftover copy (cswap removed, 14/12 on the PC): kept in the vault from now on, with
 *  who it is; listed only when the register does not have it yet, so a listed account keeps its own settings. */
export function adoptClaudeLogin(uuid: string, cred: Loose, acc: Loose): void {
  saveClaudeCred(uuid, cred);
  writeFileSync(vaultFile("anthropic", `${uuid}.oauthAccount.json`), JSON.stringify(acc ?? {}));
  if (!listAccounts().some((x) => x.agent === "claude-code" && x.id === uuid))
    saveEntry({ agent: "claude-code", service: "anthropic", id: uuid, label: String(acc?.emailAddress ?? uuid), org: acc?.organizationName, auth: "oauth", addedAt: new Date().toISOString() });
}

/** A refreshed token of a saved Claude login: only its vault credential file changes, written whole (tmp + rename); the
 *  account's entry in the register stays as it is. */
export function saveClaudeCred(uuid: string, cred: Loose): void {
  const p = vaultFile("anthropic", `${uuid}.credentials.json`), tmp = `${p}.tmp`;
  writeFileSync(tmp, JSON.stringify(cred));
  renameSync(tmp, p);
}

/** Codex: its login file (`~/.codex/auth.json`); identity from the e-mail claim of its id token. */
function captureCodex(home: string): AccountEntry {
  const auth = join(home, ".codex", "auth.json");
  const j = readJson(auth);
  if (!j) throw new Error("Codex has no login on this machine (sign in with `codex login` first)");
  let claims: Loose = {};
  try { claims = JSON.parse(Buffer.from(String(j.tokens?.id_token ?? "").split(".")[1] ?? "", "base64url").toString("utf8")); } catch { /* no claim */ }
  const id = String(j.tokens?.account_id ?? claims.sub ?? createHash("sha256").update(String(claims.email ?? "codex")).digest("hex").slice(0, 16));
  copyFileSync(auth, vaultFile("openai", `${id}.auth.json`));
  return saveEntry({ agent: "codex", service: "openai", id, label: String(claims.email ?? "Codex"), auth: "oauth", addedAt: new Date().toISOString() });
}

/** The login an agent uses right now, copied into the vault and listed. */
export function captureCurrent(agent: string, home = homedir()): AccountEntry {
  if (agent === "claude-code") return captureClaude(home);
  if (agent === "codex") return captureCodex(home);
  throw new Error(`unknown agent '${agent}'`);
}

/**
 * Takes an account off the page (plan/42 §5.4 "Delete account", asked again on the page): its vault files move to
 * `<vault>/_removed/<stamp>/` - set aside, not deleted, so a wrong click is undone by moving them back - and its register entry
 * goes. The login the agent uses now is refused: removing it would leave the machine signed in with nothing listed.
 */
/** ✕ on the Codex row (14/12, for a Codex nobody uses): Codex is signed out on this machine - its login file is moved aside
 *  into the vault (`_removed/<time>/openai/auth.json`, never deleted). 20/12 (the person: every account can always be removed): a
 *  running Codex no longer refuses it - the VS Code extension keeps a codex app-server alive, so the button never worked on the PC. */
export function signOutCodex(home: string): { ok: true; moved: number } {
  const f = join(home, ".codex", "auth.json");
  if (!existsSync(f)) return { ok: true, moved: 0 };
  const aside = join(vaultDir(), "_removed", new Date().toISOString().replace(/[:.]/g, "-"), "openai");
  mkdirSync(aside, { recursive: true });
  copyFileSync(f, join(aside, "auth.json"));
  rmSync(f);
  return { ok: true, moved: 1 };
}

export function removeAccount(agent: string, id: string, signedIn: string | null, home = homedir()): { ok: true; moved: number } {
  if (!id) throw new Error("no account named");
  const service = agent === "codex" ? "openai" : agent === "zai" ? "zai" : "anthropic";
  const dir = join(vaultDir(), service), aside = join(vaultDir(), "_removed", new Date().toISOString().replace(/[:.]/g, "-"), service);
  let moved = 0;
  // 20/12 (the person: the code must let the account in use go too): Claude Code is signed out on this machine - its login
  // (claudeAiOauth, oauthAccount) set aside whole first, every other key of those files kept
  if (signedIn && signedIn === id) for (const [file, key] of [[join(home, ".claude", ".credentials.json"), "claudeAiOauth"], [join(home, ".claude.json"), "oauthAccount"]]) {
    const all = readJson(file);
    if (!all || !(key in all)) continue;
    mkdirSync(aside, { recursive: true });
    writeFileSync(join(aside, `${id}.signed-in.${key}.json`), JSON.stringify(all[key]));
    delete all[key];
    writeFileSync(`${file}.tmp`, JSON.stringify(all, null, 2)); renameSync(`${file}.tmp`, file);
    moved++;
  }
  for (const f of existsSync(dir) ? readdirSync(dir) : []) {
    if (!f.startsWith(`${id}.`)) continue;
    mkdirSync(aside, { recursive: true });
    renameSync(join(dir, f), join(aside, f));
    moved++;
  }
  const rest = listAccounts().filter((x) => !(x.agent === agent && x.id === id)), p = join(stateDir(), "registry.json");
  if (existsSync(p)) { writeFileSync(`${p}.tmp`, JSON.stringify({ accounts: rest }, null, 1)); renameSync(`${p}.tmp`, p); }
  return { ok: true, moved };
}

const TOKEN_SERVICES: Record<string, { agent: string; auth: AuthKind }> = {
  anthropic: { agent: "claude-code", auth: "api-key" },
  zai: { agent: "zai", auth: "web-token" },
};

/** A pasted token (an API key, a setup-token, Z.AI's web token): kept in the vault, listed under a label; never echoed. */
export function addToken(service: string, token: string, label: string): AccountEntry {
  const kind = TOKEN_SERVICES[service];
  const t = token.trim();
  if (!kind) throw new Error(`unknown service '${service}'`);
  if (t.length < 16 || /\s/.test(t)) throw new Error("the token looks incomplete");
  const id = createHash("sha256").update(t).digest("hex").slice(0, 16);
  const file = vaultFile(service, `${id}.token.json`);
  if (!existsSync(file)) writeFileSync(file, JSON.stringify({ token: t }));
  return saveEntry({ agent: kind.agent, service, id, label: label.trim() || `${service} ${id.slice(0, 6)}`, auth: kind.auth, addedAt: new Date().toISOString() });
}
