/**
 * plan/42 — the daemon's watch over the accounts: every account's usage is read again on its own beat (usage.ts gaps each
 * account to six minutes), whether the Accounts page is open or not, so a figure never waits for the account to be picked.
 * Started once from the scheduler; a failed round is skipped and the next one tries again.
 */
import { MIN_GAP_MS, refreshAllClaude } from "./usage.js";

let timer: ReturnType<typeof setInterval> | null = null;

export async function accountsTick(): Promise<void> {
  try { await refreshAllClaude(); } catch { /* the next round tries again */ }
}

export function startAccountWatch(): void {
  if (timer) return;
  timer = setInterval(() => void accountsTick(), MIN_GAP_MS);
  timer.unref?.();
  setTimeout(() => void accountsTick(), 30_000).unref?.();
}
