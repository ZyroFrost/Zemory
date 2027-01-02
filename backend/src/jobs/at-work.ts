// Is a session at work in a repo? Asked before the app itself works in that repo or opens something there (keeper.ts, mail-open.ts).
import { restRecords, type RestRecord } from "./rest.js";

/** A session of the repo that did something this recently may be writing the same files. */
export const QUIET_MS = 10 * 60_000;

const slashed = (p: string): string => p.replace(/\\/g, "/").replace(/\/+$/, "").toLowerCase();

/** The session at work in this repo, the newest when there are several: busy now, or quiet for less than QUIET_MS. */
export function atWork(root: string, now: number, records: RestRecord[] = restRecords()): RestRecord | undefined {
  const here = slashed(root);
  return records.filter((r) => `${slashed(r.cwd)}/`.startsWith(`${here}/`) && (r.status !== "idle" || now - r.statusAt < QUIET_MS)).sort((a, b) => b.statusAt - a.statusAt)[0];
}
