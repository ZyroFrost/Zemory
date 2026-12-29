// plan/44 §5b step 3 - the keeper's letters. A repo with a session at work is not written into beside it: that session gets the marks and settles them.
// What a whole run of the agent could not settle goes to the repo's next session, which has a person beside it and more rights than a hidden run.
import { hostname } from "node:os";
import { queueMail } from "../memory/mail.js";
import type { Mark } from "./keeper-marks.js";
import { restRecords, type RestRecord } from "./rest.js";

/** A session of the repo that did something this recently may be writing the same files. */
export const QUIET_MS = 10 * 60_000;
const SHOWN = 20, WIDE = 700;

const slashed = (p: string): string => p.replace(/\\/g, "/").replace(/\/+$/, "").toLowerCase();

/** The session at work in this repo, the newest when there are several: busy now, or quiet for less than QUIET_MS. */
export function atWork(root: string, now: number, records: RestRecord[] = restRecords()): RestRecord | undefined {
  const here = slashed(root);
  return records.filter((r) => `${slashed(r.cwd)}/`.startsWith(`${here}/`) && (r.status !== "idle" || now - r.statusAt < QUIET_MS)).sort((a, b) => b.statusAt - a.statusAt)[0];
}

/** The letter that hands the marks over. Its first line names the work, as the send guard wants of every letter. */
export function askLetter(repo: string, marks: Mark[], left?: string): string {
  const more = marks.length - SHOWN;
  return [
    `Need ${repo}: settle ${marks.length} mark(s) the machine measured in this repo`,
    left ? `What happened: the app's own agent ran here and could not settle them. What it said: ${left}`
      : "What happened: these marks are yellow on the app. A session is at work here, so the app's own agent does not write beside it: they are this session's to settle.",
    "When: after the step in hand and before the turn ends. Every one of them; a mark left for later stays yellow.", "",
    ...marks.slice(0, SHOWN).map((m, i) => `${i + 1}. ${m.kind}: ${m.text.slice(0, WIDE)}`), ...(more > 0 ? [`… and ${more} more: the same checks print them.`] : []), "",
    "The checks: `zemory conform` · `zemory validate` · `zemory todo verify` · `zemory paths check --gate` · `zemory gates`. What only the person can decide is asked in the reply, with a proposal.",
    "Send no letter back: the machine measures again by itself.",
  ].join("\n");
}

/** Hands the marks to session `to`, or to the repo's next session when none is named. */
export function ask(repo: string, marks: Mark[], to?: RestRecord, left?: string): void {
  queueMail({ to: { host: hostname(), repo, ...(to ? { session: to.sessionId, title: to.name } : {}) }, body: askLetter(repo, marks, left), from: { repo: "Zemory", title: "keeper" } });
}
