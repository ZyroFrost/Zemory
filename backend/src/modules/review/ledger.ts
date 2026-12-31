/**
 * plan/46 §3 — the ledger of law reviews: `<memory dir>/state/reviews/reviews.jsonl` (store/event-ledger.ts), per machine, not synced. It
 * answers what the Company page shows and what the merge stamp stands on. Tests point it elsewhere with ZEMORY_REVIEWS_STATE.
 */
import { join } from "node:path";
import { appendEvent, foldEvents } from "../../store/event-ledger.js";
import { newRunId } from "../agents/runs.js";
import { reviewsDir } from "./door.js";
import type { Verdict } from "./reviewer.js";

/** waiting = handed in · running = the machine checks it or the reviewer reads it · returned = goes back with its reason · noword = nothing the
 *  person typed decides it, it stays a proposal · aside = came back three times, or the person said no · asking = the reviewer lets it in but is not
 *  sure enough: one question to the person decides · passed = may be merged · merged · undone = a later review took it out again. */
export type ReviewStatus = "waiting" | "running" | "returned" | "noword" | "aside" | "asking" | "passed" | "merged" | "undone";
export const UNDER_WAY: ReviewStatus[] = ["waiting", "running", "asking", "passed"];

export interface LawReview {
  id: string;
  /** the work: branch `law/<work>`, its worktree beside the main checkout `root` */
  work: string;
  root: string;
  /** the repo of the session that made it: another repo may change HS too */
  repo?: string;
  base: string;
  head: string;
  /** one line of the agent that made the change; the reviewer never sees it */
  what: string;
  /** the session that handed it in, how many messages the person had typed there, and the ones it named as its ground: by index, or as quoted from another session */
  session: string;
  said: number;
  also?: number[];
  from?: string[];
  parts: string[];
  files: string[];
  /** the test files that change with it (git does not hold them), and what they were at the hand-in */
  tests?: string[];
  testsSha?: string;
  round: number;
  /** it went back for no fault of its own (the main branch changed under it): that round is not counted */
  free?: boolean;
  /** the pieces of a long change that passed already, by the hash of what was read: a review that starts again does not pay for them twice */
  read?: Record<string, Verdict>;
  createdAt: string;
  status: ReviewStatus;
  startedAt?: string;
  endedAt?: string;
  /** what the hidden process is at; "done" = none runs */
  step?: "machine" | "reading" | "merging" | "done";
  /** times it was started; a start that brought no verdict leaves it waiting, not before `after` */
  starts?: number;
  after?: string;
  /** why a passed change is not in the main branch yet, or what a merged one still waits for before every repo has it */
  hold?: string;
  holdVi?: string;
  /** dist/, the sets and this repo hold it; the other repos follow with the daemon's pass */
  settled?: boolean;
  /** when its last event was written */
  at?: string;
  checks?: string[];
  /** what the change does, and the reason it came back or stands: in English for agents, `…Vi` for the person */
  about?: string;
  aboutVi?: string;
  reason?: string;
  reasonVi?: string;
  verdict?: Verdict;
  /** what the person is asked when the reviewer is not sure enough, and what they typed to it */
  question?: string;
  answer?: string;
  model?: string;
  readings?: number;
  tokensIn?: number;
  tokensOut?: number;
  costUsd?: number;
  /** the commit on the main branch once merged; the merged review this one takes out again, and there the commit that did */
  commit?: string;
  undoes?: string;
  undo?: string;
}

export { reviewsDir };
export const reviewsFile = (): string => join(reviewsDir(), "reviews.jsonl");

export const appendReview = (ev: Partial<LawReview> & { id: string }): void => appendEvent(reviewsFile(), ev);
/** A merged review stays merged: a status a run writes after the merge (31/12: a run judged gone lived on and sent its merged change back) is
 *  not taken. An undo is, and so is an event that settles it anew. */
const takes = (was: LawReview | undefined, ev: Partial<LawReview>): boolean =>
  !(was?.status === "merged" && was.settled && ev.status && ev.status !== "merged" && ev.status !== "undone" && ev.settled === undefined);
export const listReviews = (): LawReview[] => foldEvents<LawReview>(reviewsFile(), takes).filter((r) => r.createdAt);
export const reviewsOf = (root: string, work: string): LawReview[] => listReviews().filter((r) => r.work === work && r.root === root);
export const newReviewId = newRunId;
export const codeOf = (r: Pick<LawReview, "id">): string => r.id.slice(-4);

/** One review by its id, a unique prefix of it, or its last four letters: the code the person is told. */
export function getReview(id: string): LawReview | null {
  const hits = listReviews().filter((r) => r.id.startsWith(id) || codeOf(r) === id);
  return hits.find((r) => r.id === id) ?? (hits.length === 1 ? hits[0] : null);
}
