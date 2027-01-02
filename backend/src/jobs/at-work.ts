// Is a session at work in a repo? Asked before the app itself works in that repo or opens something there (keeper.ts, mail-open.ts).
import { restRecords, type RestRecord } from "./rest.js";

/** A session of the repo that did something this recently may be writing the same files. */
export const QUIET_MS = 10 * 60_000;

const slashed = (p: string): string => p.replace(/\\/g, "/").replace(/\/+$/, "").toLowerCase();

/** Is this the record of a run of the keeper (keeperTitle in keeper.ts)? */
export const isKeeperRun = (r: RestRecord): boolean => /_Keeper_\d/.test(r.name);
/** A run that was ended leaves its record behind, "busy" for good, and it reads as alive whenever another program gets its process number (02/01).
 *  No run of the keeper lasts this long. */
const KEEPER_MAX_MS = 60 * 60_000;
const leftBehind = (r: RestRecord, now: number): boolean => isKeeperRun(r) && now - r.statusAt > KEEPER_MAX_MS;

/** The session at work in this repo, the newest when there are several: busy now, or quiet for less than QUIET_MS. */
export function atWork(root: string, now: number, records: RestRecord[] = restRecords()): RestRecord | undefined {
  const here = slashed(root);
  return records.filter((r) => `${slashed(r.cwd)}/`.startsWith(`${here}/`) && (r.status !== "idle" || now - r.statusAt < QUIET_MS) && !leftBehind(r, now)).sort((a, b) => b.statusAt - a.statusAt)[0];
}
