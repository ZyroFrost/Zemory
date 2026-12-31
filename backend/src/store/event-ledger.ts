/**
 * A ledger of things that change state: one event per line, appended only; the state of a thing is its events folded in order. Used by the
 * run ledger (plan/44 §7) and the ledger of law reviews (plan/46 §3). A broken line is skipped.
 */
import { appendFileSync, closeSync, existsSync, mkdirSync, openSync, readFileSync, statSync, unlinkSync } from "node:fs";
import { dirname } from "node:path";

/** Appends one event: the id of the thing and the fields that changed. */
export function appendEvent(file: string, ev: { id: string }): void {
  mkdirSync(dirname(file), { recursive: true });
  appendFileSync(file, JSON.stringify({ ...ev, at: new Date().toISOString() }) + "\n", "utf8");
}

/** Every thing of the ledger in its latest state, in the order they first appear; `at` = the time of its last event. `takes` may refuse an
 *  event, shown the state it would change: a ledger whose things reach an end that no late event may undo. */
export function foldEvents<T extends { id: string }>(file: string, takes: (was: T | undefined, ev: Partial<T>) => boolean = () => true): T[] {
  if (!existsSync(file)) return [];
  const byId = new Map<string, T>();
  for (const line of readFileSync(file, "utf8").split(/\r?\n/)) {
    if (!line.trim()) continue;
    let ev: Record<string, unknown>;
    try { ev = JSON.parse(line); } catch { continue; }
    if (!ev || typeof ev.id !== "string") continue;
    const was = byId.get(ev.id);
    if (!takes(was, ev as Partial<T>)) continue;
    byId.set(ev.id, { ...was, ...ev } as T);
  }
  return [...byId.values()];
}

/** Runs `job` in one process only: the daemon's beat and a CLI may reach for the same thing at the same moment. The claim is a file only one
 *  of them can create; one over 2 min old was left by a process that died. Returns what the job answered, false when another holds it. */
export function claimOnce(claim: string, job: () => boolean): boolean {
  mkdirSync(dirname(claim), { recursive: true });
  try { if (Date.now() - statSync(claim).mtimeMs > 120_000) unlinkSync(claim); } catch { /* no claim */ }
  try { closeSync(openSync(claim, "wx")); } catch { return false; }
  try { return job(); } finally {
    try { unlinkSync(claim); } catch { /* gone */ }
  }
}
