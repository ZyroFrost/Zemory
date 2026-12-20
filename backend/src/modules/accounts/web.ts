/**
 * plan/42 §5.4 — the web chat accounts of the Accounts page (the person 13/12: the Accounts page is where accounts are managed,
 * with every action; the Sources list only shows). One row per web lane that holds chats (source + e-mail, from the provenance
 * tree, so an e-mail with history but no sign-in slot keeps its "load into memory" switch), joined to the sign-in state of its
 * platform's slot; plus every web platform zemory supports, for the Add dialog. The tree costs ~1.6 s, so the answer is kept
 * 5 min; a toggle asks for a fresh one.
 */
import { listConnections, type ConnectionRow } from "../../memory/connections.js";
import { scopeTree, type ScopeNode } from "../../memory/scope.js";
import { hiddenWebRows, isHiddenRow } from "./web-remove.js";
import { currentMemoryDb } from "../../memory/db.js";
import { unownedTitles } from "../../memory/web-owner.js";

export interface WebAccount {
  source: string; platform: string; account: string; label: string; messages: number; included: boolean;
  connected: boolean; state: string; slot: string; canBorrow: boolean; watching: boolean;
  /** A row of chats with no owner: a few of their titles. */
  titles?: string[];
}
export interface WebPlatform { platform: string; source: string; linked: boolean }

let cache: { at: number; value: { rows: WebAccount[]; platforms: WebPlatform[] } } | null = null;
const TTL_MS = 5 * 60_000; // the tree blocks the daemon ~1.6 s and the page asks each minute; a switch asks fresh=1

/** Pure: the rows from a provenance tree and the connection rows (tested with made-up ones). */
export function webAccountsFrom(tree: ScopeNode[], conns: ConnectionRow[]): { rows: WebAccount[]; platforms: WebPlatform[] } {
  const web = conns.filter((c) => c.kind === "web" && c.platform);
  const webRoot = tree.find((n) => n.lane?.origin === "web" && !n.lane.source);
  const rows: WebAccount[] = [];
  for (const src of webRoot?.children ?? []) {
    const source = src.lane.source ?? src.label;
    const slotRows = web.filter((c) => c.source === source);
    const platform = slotRows[0]?.platform ?? source.replace(/-(web|cowork)$/, "");
    const kids = src.children?.length ? src.children : [];
    // 20/12 (PC): the e-mail stamps now reach every machine, but a slot that never signed in there knows no `who`. The one e-mail
    // lane of a source no slot names takes the slot that names nobody (`main` first) - two such lanes stay apart
    const laneOf = (acc: ScopeNode): string => acc.lane.account ?? acc.label;
    const unclaimed = kids.filter((k) => laneOf(k).includes("@") && !slotRows.some((c) => c.detailArgs?.who === laneOf(k)));
    const anon = slotRows.filter((c) => !c.detailArgs?.who);
    const spare = unclaimed.length === 1 ? anon.find((c) => (c.account ?? "main") === "main") ?? (anon.length === 1 ? anon[0] : undefined) : undefined;
    for (const acc of kids) {
      const email = laneOf(acc);
      // by e-mail; else a lane named by its slot (`main`: older sessions of Copilot, M365); else the one lane of a source with one slot
      // (a lost ChatGPT slot no longer names who signed in); else the spare slot above
      const slot = slotRows.find((c) => c.detailArgs?.who === email) ?? slotRows.find((c) => (c.account ?? "main") === email)
        ?? (kids.length === 1 && slotRows.length === 1 ? slotRows[0] : undefined) ?? (unclaimed[0] === acc ? spare : undefined);
      // a lane named by its slot shows who signed in there, else the name the tree kept; nobody known ⇒ empty (the page says
      // "e-mail unknown"), never the tree's placeholder "(no account yet)" - the lane HAS chats, only the name is lost
      const label = /^(main|\d+)$/.test(email) ? slot?.detailArgs?.who ?? (/^\(.*\)$/.test(acc.label) ? "" : acc.label) : email;
      rows.push({ source, platform, account: email, label, messages: acc.messages, included: !acc.effectiveExcluded,
        connected: !!slot?.connected, state: slot ? (slot.connected ? "ok" : slot.unknown ? "unknown" : "lost") : "none",
        slot: slot?.account ?? "main", canBorrow: !!slot?.canBorrow, watching: !!slot?.watching });
    }
  }
  const platforms = [...new Map(web.map((c) => [c.platform as string, { platform: c.platform as string, source: c.source, linked: web.some((x) => x.platform === c.platform && x.connected) }])).values()];
  return { rows, platforms };
}

export function webAccounts(fresh = false): { rows: WebAccount[]; platforms: WebPlatform[] } {
  if (!fresh && cache && Date.now() - cache.at < TTL_MS) return cache.value;
  let value: { rows: WebAccount[]; platforms: WebPlatform[] };
  try {
    value = webAccountsFrom(scopeTree(), listConnections());
    const hidden = hiddenWebRows(); // a row the person removed (✕) stays off until it is signed in again (web-remove.ts)
    value.rows = value.rows.filter((r) => !isHiddenRow(hidden, r.source, r.account, r.connected));
    // chats with no owner name a few of their titles, so the person knows which account to sign in for them (14/12)
    for (const r of value.rows) if (!r.account) r.titles = unownedTitles(currentMemoryDb(), r.source);
  } catch { value = { rows: [], platforms: [] }; }
  cache = { at: Date.now(), value };
  return value;
}
