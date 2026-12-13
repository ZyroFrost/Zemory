/**
 * plan/42 §4.1 — the reserve of each account, the warning and the auto switch along the priority list (person 12/12).
 * - An account may be used up to its limit: 100 - its reserve. No reserve set = no limit: never warned, never switched away.
 * - The account in use reaches its limit (its highest window: 5 h, 7 days, a model) ⇒ a warning.
 * - Auto switch on ⇒ the FIRST account of the agent's priority list that is not in use, not off, and has a reading below its own
 *   limit. Going from the top gives 1 → 2 → 3 as each fills, and back to 1 once 1 has reset - only when the account in use reaches
 *   its limit, never half-way. None left ⇒ warn only. Two switches are at least five minutes apart (cswap's rest).
 * - An account the person picked by hand is held (13/12: the person picked account 1 at 90% of its 7-day window, and within a
 *   minute the watch switched back to 2): while it stays at or over its limit, auto switch only warns. The hold ends when
 *   another account is in use or the held one drops under its limit (its window reset).
 * `decide` is pure (tested with made-up readings); `applyDecision` does the switch, the toast and the log line.
 */
import { appendFileSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { toast } from "../../platform/toast.js";
import { limitOf, ordered, readSettings, type AccountSettings } from "./settings.js";
import { stateDir } from "./store.js";
import { useClaudeAccount } from "./switch.js";

export const REST_MS = 5 * 60_000;
export interface Reading { id: string; label: string; pct: number | null; window?: string }
export interface Decision { warn: boolean; from: string; pct: number; window?: string; limit: number; to?: string; toLabel?: string; why?: string }

const holdFile = (): string => join(stateDir(), "hand-pick.json");
/** The account the person picked by hand (`/accounts/use`, the page's Use and `zemory account use`), or null. */
export function handPick(): string | null {
  try { return existsSync(holdFile()) ? String(JSON.parse(readFileSync(holdFile(), "utf8")).id ?? "") || null : null; } catch { return null; }
}
export function setHandPick(id: string | null, now = Date.now()): void {
  if (!id) { rmSync(holdFile(), { force: true }); return; }
  mkdirSync(stateDir(), { recursive: true });
  writeFileSync(holdFile(), JSON.stringify({ id, at: new Date(now).toISOString() }) + "\n");
}

/** The hand pick that still holds: ended (and forgotten) once another account is in use or the held one is under its limit. */
export function liveHandPick(agent: string, activeId: string, readings: Reading[], s: AccountSettings): string | null {
  const held = handPick(), cur = readings.find((r) => r.id === activeId);
  if (held && (held !== activeId || (cur?.pct != null && cur.pct < (limitOf(agent, activeId, s) ?? 100)))) { setHandPick(null); return null; }
  return held;
}

export function decide(agent: string, activeId: string, readings: Reading[], s: AccountSettings, lastSwitchAt: number, now: number, held: string | null = null): Decision | null {
  const cur = readings.find((r) => r.id === activeId);
  if (!cur || cur.pct === null) return null;
  const limit = limitOf(agent, activeId, s);
  if (limit === null || cur.pct < limit) return null; // no reserve set: used to the end, never switched
  const d: Decision = { warn: true, from: activeId, pct: cur.pct, window: cur.window, limit };
  if (!s.agents[agent]?.auto) return { ...d, why: "auto switch off" };
  if (held === activeId) return { ...d, why: "picked by hand - pick another account to move on" };
  if (now - lastSwitchAt < REST_MS) return { ...d, why: "resting after the last switch" };
  const next = ordered(agent, readings.map((r) => r.id), s).map((id) => readings.find((r) => r.id === id)!)
    .find((r) => r.id !== activeId && !s.accounts[`${agent}:${r.id}`]?.off && r.pct !== null && r.pct < (limitOf(agent, r.id, s) ?? 100));
  return next ? { ...d, to: next.id, toLabel: next.label } : { ...d, why: "every account of the list has reached its reserve" };
}

let lastSwitchAt = 0;
const told = new Map<string, string>(); // one toast per account and window until it drops back under its limit

/** Acts on a decision: switches when it names a target, toasts once per crossing, logs every switch. */
export function applyDecision(d: Decision | null, labelOf: (id: string) => string, now = Date.now()): void {
  if (!d) { told.clear(); return; }
  const key = `${d.from}:${d.window ?? ""}`;
  if (d.to) {
    try {
      useClaudeAccount(d.to);
      lastSwitchAt = now;
      mkdirSync(stateDir(), { recursive: true });
      appendFileSync(join(stateDir(), "switch-log.jsonl"), JSON.stringify({ at: new Date(now).toISOString(), from: d.from, to: d.to, window: d.window, pct: d.pct, limit: d.limit }) + "\n");
      toast("zemory · Claude account switched", `${labelOf(d.from)} reached ${d.pct}% (${d.window ?? "usage"}, limit ${d.limit}%) - now using ${d.toLabel ?? d.to}`);
      told.delete(key);
    } catch (e) {
      toast("zemory · account switch failed", e instanceof Error ? e.message : String(e));
    }
    return;
  }
  if (told.get(key) === String(d.pct >= d.limit)) return;
  told.set(key, String(d.pct >= d.limit));
  toast("zemory · Claude account near its limit", `${labelOf(d.from)} is at ${d.pct}% (${d.window ?? "usage"}, limit ${d.limit}%)${d.why ? ` - ${d.why}` : ""}`);
}

export const lastAutoSwitchAt = (): number => lastSwitchAt;
export const currentSettings = (): AccountSettings => readSettings();
