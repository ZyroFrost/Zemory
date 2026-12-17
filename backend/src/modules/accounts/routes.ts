/**
 * plan/42 — the HTTP routes of the Accounts page, one entry from `ui.ts`: GET /accounts-preview · POST /accounts/add · /use ·
 * /run (a terminal as one account) · /set (off, tied folders, reserve, alias) · /agent (priority order, auto switch).
 * Adding an account answers with the listed entry only; a token never travels back.
 */
import type { IncomingMessage } from "node:http";
import { accountsPreview, usageReadsRunning, usageRoundDue, withLiveUsage, type PreviewAccount, type PreviewGroup } from "./preview.js";
import { addToken, captureCurrent, listAccounts, removeAccount, signOutCodex } from "./store.js";
import { runInTerminal } from "./profile.js";
import { limitOf, ordered, readSettings, setAccount, setAgent } from "./settings.js";
import { useClaudeAccount } from "./switch.js";

const MAX_BODY = 64 * 1024;

async function bodyOf(req: IncomingMessage): Promise<Record<string, unknown>> {
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const c of req) {
    size += (c as Buffer).length;
    if (size > MAX_BODY) throw new Error("request too large");
    chunks.push(c as Buffer);
  }
  try { return JSON.parse(Buffer.concat(chunks).toString("utf8") || "{}"); } catch { return {}; }
}

/** The page's groups with every saved account in them: a row the page already has is marked saved, the others are added. */
function withSaved(groups: PreviewGroup[]): PreviewGroup[] {
  for (const e of listAccounts()) {
    let g = groups.find((x) => x.agent === e.agent);
    if (!g) { g = { agent: e.agent, service: e.service, accounts: [], web: [] }; groups.push(g); }
    const hit = g.accounts.find((a) => a.uuid === e.id || a.id === e.id || a.label === e.label);
    if (hit) { hit.saved = true; continue; }
    const row: PreviewAccount = { id: e.id, label: e.label, org: e.org, uuid: e.id, active: false, windows: [], source: "none", readAt: null, saved: true };
    g.accounts.push(row);
  }
  return groups;
}

/** Each row carries what the person set (off, folders, reserve, its limit, its place in the list); each group its order and
 *  auto switch; the rows are listed in priority order. */
export function withSettings(groups: PreviewGroup[]): PreviewGroup[] {
  const s = readSettings();
  for (const g of groups) {
    const key = (a: PreviewAccount): string => a.uuid ?? a.id;
    const order = ordered(g.agent, g.accounts.map(key), s);
    g.accounts.sort((x, y) => order.indexOf(key(x)) - order.indexOf(key(y)));
    g.accounts.forEach((a, i) => Object.assign(a, { ...(s.accounts[`${g.agent}:${key(a)}`] ?? {}), limitPct: limitOf(g.agent, key(a), s), rank: i + 1 }));
    for (const a of g.accounts as (PreviewAccount & { alias?: string; email?: string })[]) if (a.alias) Object.assign(a, { email: a.label, label: a.alias });
    Object.assign(g, { auto: !!s.agents[g.agent]?.auto });
  }
  return groups;
}

const fail = (e: unknown): { ok: false; error: string } => ({ ok: false, error: e instanceof Error ? e.message : String(e) });

/** null = not an accounts route. */
export async function accountsRoute(req: IncomingMessage, p: string): Promise<unknown | null> {
  if (p === "/accounts-preview") {
    const r = accountsPreview();
    // answered at once from the last readings; a round still reading says refreshing and the page asks again (16/12: 7-17.6 s).
    // ?fresh=1 (right after a sign-in, 17/12): a new round now, and the answer waits for it, so the row drops "Sign in again" at once
    const fresh = new URL(req.url ?? "/", "http://x").searchParams.get("fresh") === "1";
    if (fresh) usageRoundDue();
    const groups = withSettings(await withLiveUsage(withSaved(r.groups), undefined, fresh)); // saved-only rows get their reading too
    return { ...r, groups, refreshing: usageReadsRunning() };
  }
  if (req.method === "POST" && p === "/accounts/add") {
    try {
      const b = await bodyOf(req);
      // a NEW account of an agent with a CLI: its own sign-in in a window of its own; the page polls /accounts/login-status
      if (b.kind === "login") return (await import("./login.js")).startLogin(String(b.agent ?? ""), String(b.email ?? ""));
      const entry = b.kind === "capture" ? captureCurrent(String(b.agent ?? ""))
        : b.kind === "token" ? addToken(String(b.service ?? ""), String(b.token ?? ""), String(b.label ?? ""))
        : null;
      return entry ? { ok: true, entry } : { ok: false, error: "unknown kind" };
    } catch (e) {
      return { ok: false, error: e instanceof Error ? e.message : String(e) };
    }
  }
  if (req.method === "POST" && p === "/accounts/login-code") { const b = await bodyOf(req); return (await import("./login.js")).sendCode(String(b.id ?? ""), String(b.code ?? "")); }
  if (p === "/accounts/login-agents") return { agents: (await import("./login.js")).loginAgents() };
  if (p === "/accounts/login-status") return (await import("./login.js")).loginStatus(new URL(req.url ?? "/", "http://x").searchParams.get("id") ?? "");
  if (req.method === "POST" && p === "/accounts/use") {
    try {
      const b = await bodyOf(req);
      if (b.agent !== "claude-code") return { ok: false, error: "only Claude Code accounts can be switched for now" };
      const r = useClaudeAccount(String(b.id ?? ""));
      (await import("./autoswitch.js")).setHandPick(String(b.id ?? "")); // auto switch never undoes a pick (autoswitch.ts)
      return r;
    } catch (e) {
      // busy: the login file was held past the wait - the page warns to slow down instead of showing a failure
      return { ok: false, busy: Boolean((e as { busy?: boolean })?.busy), error: e instanceof Error ? e.message : String(e) };
    }
  }
  if (p === "/accounts-web") return (await import("./web.js")).webAccounts(new URL(req.url ?? "/", "http://x").searchParams.get("fresh") === "1");
  if (req.method === "POST" && p === "/accounts/remove") {
    try {
      const b = await bodyOf(req), agent = String(b.agent ?? ""), id = String(b.id ?? "");
      const { signedInLogin } = await import("./logins.js"), { homedir } = await import("node:os");
      const r = agent === "codex" ? signOutCodex(homedir(), (await import("./codex-usage.js")).codexRunning) // its row is its login file
        : removeAccount(agent, id, agent === "claude-code" ? signedInLogin(homedir())?.uuid ?? null : null);
      setAccount(agent, id, { off: false, dirs: [], reservePct: 0 }); // its settings go with it (an empty setting is removed)
      return r;
    } catch (e) { return fail(e); }
  }
  if (req.method === "POST" && p === "/accounts/web-remove") {
    try {
      const b = await bodyOf(req), web = await import("./web.js");
      const rows = web.webAccounts(true).rows, me = rows.find((r) => r.source === b.source && r.account === b.account);
      if (!me) return { ok: false, error: "no such web account" };
      const slot = me.state === "none" ? undefined : me.slot; // a row with no sign-in slot (chats only) is just hidden
      const sharedWith = rows.filter((r) => r !== me && r.platform === me.platform && r.state !== "none" && r.slot === me.slot).length;
      const r = (await import("./web-remove.js")).removeWebAccount({ platform: me.platform, slot, source: me.source, account: me.account, sharedWith });
      web.webAccounts(true); // the page reads the rows again without it
      return r;
    } catch (e) { return fail(e); }
  }
  if (req.method === "POST" && p === "/accounts/run") {
    try { const b = await bodyOf(req); return runInTerminal(String(b.id ?? ""), b.dir ? String(b.dir) : undefined); } catch (e) { return fail(e); }
  }
  if (req.method === "POST" && p === "/accounts/set") {
    try {
      const b = await bodyOf(req);
      const patch = { ...(typeof b.off === "boolean" ? { off: b.off } : {}), ...(Array.isArray(b.dirs) ? { dirs: b.dirs.map(String) } : {}),
        ...(typeof b.reservePct === "number" ? { reservePct: b.reservePct } : {}), ...(typeof b.alias === "string" ? { alias: b.alias } : {}) };
      return { ok: true, setting: setAccount(String(b.agent ?? ""), String(b.id ?? ""), patch) };
    } catch (e) { return fail(e); }
  }
  if (req.method === "POST" && p === "/accounts/agent") {
    try {
      const b = await bodyOf(req);
      const patch = { ...(Array.isArray(b.order) ? { order: b.order.map(String) } : {}), ...(typeof b.auto === "boolean" ? { auto: b.auto } : {}) };
      return { ok: true, setting: setAgent(String(b.agent ?? ""), patch) };
    } catch (e) { return fail(e); }
  }
  return null;
}
