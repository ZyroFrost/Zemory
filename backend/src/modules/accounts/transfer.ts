/**
 * plan/42 §4 — `zemory account export|import <file>`: every saved login (the vault), the register and the settings in one file
 * locked with the person's password (scrypt + AES-256-GCM), carried by hand to another machine; it never goes through the sync
 * channel. Import adds what this machine lacks and keeps a login of its own unless the file's token lives longer; nothing of
 * this machine is removed. `import --from cswap` takes cswap's leftover logins into the vault once (cswap is removed).
 * Secrets stay inside the file and the vault: nothing here prints or returns a token.
 */
import { createCipheriv, createDecipheriv, randomBytes, scryptSync } from "node:crypto";
import { existsSync, mkdirSync, readdirSync, readFileSync, renameSync, statSync, writeFileSync } from "node:fs";
import { dirname, join, relative, sep } from "node:path";
import { homedir } from "node:os";
import { cswapIds, cswapLogin, expiryOf, vaultLogin } from "./logins.js";
import { listAccounts, saveClaudeLogin, stateDir, vaultDir } from "./store.js";
import { readSettings } from "./settings.js";

const MAGIC = Buffer.from("ZACC1");
const MIN_PASSWORD = 8;

// outside files of unknown shape: every field is checked where it is read
type Loose = any;
interface Bundle { kind: "zemory-accounts"; v: 1; madeAt: string; vault: Record<string, string>; registry: Loose[]; settings: Loose }

const keyOf = (password: string, salt: Buffer): Buffer => scryptSync(password, salt, 32, { N: 1 << 15, r: 8, p: 1, maxmem: 64 * 1024 * 1024 });
const checkPassword = (p: string): void => { if (p.length < MIN_PASSWORD) throw new Error(`the password needs at least ${MIN_PASSWORD} characters`); };

/** Every file under the vault, by its path inside it (forward slashes), base64. */
function vaultFiles(): Record<string, string> {
  const root = vaultDir(), out: Record<string, string> = {};
  const walk = (d: string): void => {
    if (!existsSync(d)) return;
    for (const n of readdirSync(d)) {
      const p = join(d, n);
      if (statSync(p).isDirectory()) { if (n !== "profiles") walk(p); continue; } // a terminal profile is rebuilt on use
      if (!n.endsWith(".tmp")) out[relative(root, p).split(sep).join("/")] = readFileSync(p).toString("base64");
    }
  };
  walk(root);
  return out;
}

export function exportAccounts(file: string, password: string): { accounts: number; files: number } {
  checkPassword(password);
  const bundle: Bundle = { kind: "zemory-accounts", v: 1, madeAt: new Date().toISOString(), vault: vaultFiles(), registry: listAccounts(), settings: readSettings() };
  const salt = randomBytes(16), iv = randomBytes(12);
  const c = createCipheriv("aes-256-gcm", keyOf(password, salt), iv);
  const body = Buffer.concat([c.update(JSON.stringify(bundle), "utf8"), c.final()]);
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, Buffer.concat([MAGIC, salt, iv, c.getAuthTag(), body]));
  return { accounts: bundle.registry.length, files: Object.keys(bundle.vault).length };
}

function readBundle(file: string, password: string): Bundle {
  const raw = readFileSync(file);
  if (!raw.subarray(0, MAGIC.length).equals(MAGIC)) throw new Error("not a zemory accounts file");
  let at = MAGIC.length;
  const take = (n: number): Buffer => raw.subarray(at, (at += n));
  const salt = take(16), iv = take(12), tag = take(16);
  const d = createDecipheriv("aes-256-gcm", keyOf(password, salt), iv);
  d.setAuthTag(tag);
  let text: string;
  try { text = Buffer.concat([d.update(raw.subarray(at)), d.final()]).toString("utf8"); } catch { throw new Error("wrong password, or the file is damaged"); }
  const b = JSON.parse(text);
  if (b?.kind !== "zemory-accounts" || b.v !== 1) throw new Error("not a zemory accounts file");
  return b as Bundle;
}

/** The token expiry of a login file's content (0 = none). */
const expiryIn = (buf: Buffer): number => { try { return expiryOf(JSON.parse(buf.toString("utf8"))); } catch { return 0; } };

export function importAccounts(file: string, password: string): { added: number; refreshed: number; kept: number; listed: number } {
  const b = readBundle(file, password), root = vaultDir();
  let added = 0, refreshed = 0, kept = 0;
  for (const [rel, b64] of Object.entries(b.vault ?? {})) {
    if (rel.split("/").some((s) => s === ".." || !s)) continue; // a path inside the vault only
    const target = join(root, ...rel.split("/")), incoming = Buffer.from(String(b64), "base64");
    if (!existsSync(target)) { mkdirSync(dirname(target), { recursive: true }); writeFileSync(target, incoming); added++; continue; }
    if (rel.endsWith(".credentials.json") && expiryIn(incoming) > expiryIn(readFileSync(target))) { writeFileSync(target, incoming); refreshed++; continue; }
    kept++;
  }
  // the register and the settings: only what this machine lacks
  const reg = listAccounts(), have = new Set(reg.map((e) => `${e.agent}:${e.id}`));
  const fresh = (b.registry ?? []).filter((e: Loose) => e?.agent && e?.id && !have.has(`${e.agent}:${e.id}`));
  if (fresh.length) writeJson(join(stateDir(), "registry.json"), { accounts: [...reg, ...fresh] });
  const s = readSettings(), inc = b.settings ?? {};
  for (const [k, v] of Object.entries(inc.accounts ?? {})) if (!(k in s.accounts)) s.accounts[k] = v as Loose;
  for (const [k, v] of Object.entries(inc.agents ?? {})) if (!(k in s.agents)) s.agents[k] = v as Loose;
  writeJson(join(stateDir(), "settings.json"), s);
  return { added, refreshed, kept, listed: fresh.length };
}

function writeJson(p: string, v: unknown): void {
  mkdirSync(dirname(p), { recursive: true });
  writeFileSync(`${p}.tmp`, JSON.stringify(v, null, 1));
  renameSync(`${p}.tmp`, p);
}

/** cswap's leftover logins of accounts the vault does not hold yet, taken in with who they are. */
export function importFromCswap(home = homedir()): { taken: string[]; had: number } {
  const taken: string[] = [];
  let had = 0;
  for (const id of cswapIds(home)) {
    if (vaultLogin(id)) { had++; continue; }
    const l = cswapLogin(id, home);
    if (!l) continue;
    taken.push(saveClaudeLogin(l.cred, l.account).label);
  }
  return { taken, had };
}
