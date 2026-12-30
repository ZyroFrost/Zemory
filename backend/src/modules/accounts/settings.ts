/**
 * plan/42 §4 · §4.1 — what the person sets per account and per agent, no secret in it (`settings.db`, scopes `account` and `agent`):
 * - per account (`<agent>:<id>`): off (skipped by Use-next and the auto switch) · the folders it is tied to (Run in terminal opens
 *   there) · its reserve (keep N % back: the account is used up to 100 - N %) · its alias (shown instead of the e-mail);
 * - per agent: the priority order of its accounts and whether the auto switch is on.
 * An account with no setting has no row. `state/accounts/settings.json` was their home until 5.18.0: taken in once, then left as it is.
 */
import { putSettings, settingsIn, type Home } from "../../config/settings-store.js";
import { accountSettingsDb as db, oldState } from "./store.js";

export interface AccountSetting { off?: boolean; dirs?: string[]; reservePct?: number; alias?: string }
export interface AgentSetting { order?: string[]; auto?: boolean }
export interface AccountSettings { accounts: Record<string, AccountSetting>; agents: Record<string, AgentSetting> }

/** An account with no reserve of its own is used to the end: its limit is 100%, so the auto switch moves on only once it is
 *  used up (the person 13/12; the old default of 90%, cswap's threshold, switched accounts at 90% the person never set). */
export const FULL_PCT = 100;

const ACCOUNT: Home = { scope: "account", db, old: () => oldState("settings.json", "accounts") };
const AGENT: Home = { scope: "agent", db, old: () => oldState("settings.json", "agents") };

export const readSettings = (): AccountSettings => ({ accounts: settingsIn(ACCOUNT) as AccountSettings["accounts"], agents: settingsIn(AGENT) as AccountSettings["agents"] });

/** Takes in the settings another machine exported: only of the accounts and agents this one has none for. */
export function addSettings(inc: Partial<AccountSettings>): void {
  const had = readSettings();
  const lacking = (all: object | undefined, have: object): Record<string, unknown> => Object.fromEntries(Object.entries(all ?? {}).filter(([k]) => !(k in have)));
  putSettings(ACCOUNT, lacking(inc.accounts, had.accounts));
  putSettings(AGENT, lacking(inc.agents, had.agents));
}

const clean = (a: AccountSetting): AccountSetting => {
  const out: AccountSetting = {};
  if (a.off) out.off = true;
  if (a.dirs?.length) out.dirs = [...new Set(a.dirs.map((d) => d.trim()).filter(Boolean))];
  if (typeof a.reservePct === "number" && a.reservePct > 0) out.reservePct = Math.min(95, Math.round(a.reservePct));
  if (typeof a.alias === "string" && a.alias.trim()) out.alias = a.alias.trim().slice(0, 40); // a name the person gives it
  return out;
};

/** Sets the given keys of one account; a key set to its empty value is removed. */
export function setAccount(agent: string, id: string, patch: AccountSetting): AccountSetting {
  const key = `${agent}:${id}`;
  const next = clean({ ...(readSettings().accounts[key] ?? {}), ...patch });
  putSettings(ACCOUNT, { [key]: Object.keys(next).length ? next : undefined });
  return next;
}

export function setAgent(agent: string, patch: AgentSetting): AgentSetting {
  const next: AgentSetting = { ...(readSettings().agents[agent] ?? {}), ...patch };
  if (next.order) next.order = [...new Set(next.order.map(String))];
  putSettings(AGENT, { [agent]: next });
  return next;
}

export const accountSetting = (agent: string, id: string, s = readSettings()): AccountSetting => s.accounts[`${agent}:${id}`] ?? {};
/** The usage an account may reach: 100 minus its reserve; with no reserve, all of it (FULL_PCT). */
export const limitOf = (agent: string, id: string, s = readSettings()): number => {
  const r = accountSetting(agent, id, s).reservePct;
  return typeof r === "number" && r > 0 ? FULL_PCT - r : FULL_PCT;
};

/** The ids in priority order: the set order first, then every other known id in the order given. */
export function ordered(agent: string, ids: string[], s = readSettings()): string[] {
  const set = (s.agents[agent]?.order ?? []).filter((id) => ids.includes(id));
  return [...set, ...ids.filter((id) => !set.includes(id))];
}
