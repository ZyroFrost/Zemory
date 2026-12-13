/**
 * plan/42 — the daemon's watch over the accounts: every account's usage is read again on its own beat (usage.ts gaps each
 * account to five minutes), whether the Accounts page is open or not, so a figure never waits for the account to be picked.
 * The round runs every minute, so an account is read as soon as its gap is over (a round as long as the gap skipped a beat
 * whenever the timer fired a few ms early, and a reading could reach twice the gap).
 * After each round the account in use is held against its reserve (autoswitch.ts, plan/42 §4.1): a warning, and with the auto
 * switch on, the next account of the priority list.
 * Started once from the scheduler; a failed round is skipped and the next one tries again.
 */
import { homedir } from "node:os";
import { applyDecision, decide, lastAutoSwitchAt, liveHandPick, type Reading } from "./autoswitch.js";
import { allClaudeLogins, signedInLogin } from "./logins.js";
import { readSettings } from "./settings.js";
import { cachedUsage, refreshAllClaude } from "./usage.js";

/** How often the round looks for accounts that are due; usage.ts decides who is asked. */
const ROUND_MS = 60_000;

/** Each Claude account's highest window from its last reading (null = no reading yet). */
export function claudeReadings(home = homedir()): Reading[] {
  return allClaudeLogins(home).map((l) => {
    const w = (cachedUsage(l.uuid)?.windows ?? []).reduce<{ name: string; pct: number } | null>((m, x) => (!m || x.pct > m.pct ? x : m), null);
    return { id: l.uuid, label: String(l.account?.emailAddress ?? l.uuid), pct: w ? w.pct : null, window: w?.name };
  });
}

/** The tray's hover line for the account in use (plan/42 §5.3): "Claude a@b.c · 5h 41% · 7d 84%"; no reading, the e-mail alone. */
export function trayLine(label: string, windows: { name: string; pct: number }[]): string {
  return ["Claude " + label, ...windows.filter((w) => !w.name.includes("·")).map((w) => `${w.name} ${Math.round(w.pct)}%`)].join(" · ");
}

let timer: ReturnType<typeof setInterval> | null = null;

export async function accountsTick(): Promise<void> {
  try {
    await refreshAllClaude();
    const active = signedInLogin(homedir())?.uuid;
    if (!active) return;
    const readings = claudeReadings();
    const label = readings.find((r) => r.id === active)?.label ?? active;
    (await import("../../platform/tray.js")).setTrayStatus(trayLine(label, cachedUsage(active)?.windows ?? []));
    const s = readSettings(), held = liveHandPick("claude-code", active, readings, s); // a pick by hand is never undone
    applyDecision(decide("claude-code", active, readings, s, lastAutoSwitchAt(), Date.now(), held), (id) => readings.find((r) => r.id === id)?.label ?? id);
  } catch { /* the next round tries again */ }
}

export function startAccountWatch(): void {
  if (timer) return;
  timer = setInterval(() => void accountsTick(), ROUND_MS);
  timer.unref?.();
  setTimeout(() => void accountsTick(), 30_000).unref?.();
}
