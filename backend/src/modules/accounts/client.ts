/**
 * plan/42 §4 — the one door the CLI (`zemory account`) and MCP (`account_*`) take into the Accounts module: the same routes the
 * Accounts page calls (`routes.ts`), so every surface runs one implementation (Cons_Core_117). The daemon answers when it runs
 * (it holds the usage readings and the auto-switch rest); when it does not, the very same route runs in this process.
 */
import { Readable } from "node:stream";
import type { IncomingMessage } from "node:http";
import { uiPort } from "../../core/config.js";
import { accountsRoute } from "./routes.js";
import type { PreviewAccount, PreviewGroup } from "./preview.js";

export type StatusAccount = PreviewAccount & { off?: boolean; dirs?: string[]; reservePct?: number; limitPct?: number; rank?: number };
export type StatusGroup = Omit<PreviewGroup, "accounts"> & { accounts: StatusAccount[]; auto?: boolean };

// the answer of a route: its shape is the route's own, checked where it is read
type Loose = any;

/** GET when `body` is absent, else POST with JSON. */
export async function accountsCall(path: string, body?: Record<string, unknown>, timeoutMs = 30_000): Promise<Loose> {
  try {
    const r = await fetch(`http://127.0.0.1:${uiPort()}${path}`, {
      method: body ? "POST" : "GET",
      ...(body ? { headers: { "content-type": "application/json" }, body: JSON.stringify(body) } : {}),
      signal: AbortSignal.timeout(timeoutMs),
    });
    if (r.ok) return await r.json();
    if (r.status !== 404) throw new Error(`daemon answered ${r.status}`);
  } catch (e) {
    if (e instanceof Error && /daemon answered/.test(e.message)) throw e;
    // no daemon (refused, timed out): the same route runs here
  }
  const req = Object.assign(Readable.from(body ? [Buffer.from(JSON.stringify(body))] : []), { method: body ? "POST" : "GET" });
  const r = await accountsRoute(req as unknown as IncomingMessage, path);
  if (r === null) throw new Error(`no accounts route ${path}`);
  return r;
}

export async function accountsStatus(): Promise<StatusGroup[]> {
  const r = await accountsCall("/accounts-preview");
  return Array.isArray(r?.groups) ? r.groups : [];
}

export const keyOf = (a: StatusAccount): string => a.uuid ?? a.id;

/** An account named by its place in the list (`2`), its e-mail (whole or a unique part) or its id; `agent` narrows the search. */
export function findAccount(groups: StatusGroup[], name: string, agent?: string): { group: StatusGroup; account: StatusAccount } {
  const q = name.trim().toLowerCase();
  if (!q) throw new Error("name an account: its number in the list, its e-mail or its id");
  const pool = groups.filter((g) => !agent || g.agent === agent);
  const all = pool.flatMap((group) => group.accounts.map((account) => ({ group, account })));
  const exact = all.filter(({ account: a }) => [a.id, a.uuid, a.label, (a as { email?: string }).email].some((v) => v?.toLowerCase() === q));
  if (exact.length === 1) return exact[0];
  if (/^\d+$/.test(q)) {
    const byRank = all.filter(({ account: a }) => a.rank === Number(q));
    if (byRank.length === 1) return byRank[0];
    if (byRank.length > 1) throw new Error(`number ${q} is in ${byRank.length} lists - name the agent too (--agent ${byRank.map((h) => h.group.agent).join(" | ")})`);
  }
  const part = all.filter(({ account: a }) => a.label.toLowerCase().includes(q));
  if (part.length === 1) return part[0];
  if (part.length > 1) throw new Error(`"${name}" matches ${part.length} accounts: ${part.map((h) => h.account.label).join(" · ")}`);
  throw new Error(`no account "${name}" - zemory account lists them`);
}

/** The account after the one in use, in priority order, skipping those turned off (what `use` with no name switches to). */
export function nextAccount(group: StatusGroup): StatusAccount | null {
  const list = group.accounts;
  const at = list.findIndex((a) => a.active);
  for (let i = 1; i <= list.length; i++) {
    const a = list[(at + i + list.length) % list.length];
    if (!a.active && !a.off) return a;
  }
  return null;
}

/** Switches the whole machine to one Claude Code account (the page's Use button). */
export async function useAccount(name: string | undefined, agent = "claude-code"): Promise<Loose> {
  const groups = await accountsStatus();
  const group = groups.find((g) => g.agent === agent);
  if (!group) throw new Error(`no ${agent} accounts on this machine`);
  const target = name ? findAccount(groups, name, agent).account : nextAccount(group);
  if (!target) throw new Error("no other account that is on to switch to");
  return { ...(await accountsCall("/accounts/use", { agent, id: keyOf(target) })), id: keyOf(target) };
}
