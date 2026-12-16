// Conflicts at the MEMORY LEVEL — two records that say opposite things about the same matter.
//
// Background: on 2026-08-02 zemory became able to mark decisions reversed in the CHANGELOG (a deterministic
// `supersedes_id` link). But the changelog is written by hand; two sentences in the memory
// store that contradict each other still sit quietly side by side, and recall returns both with the same
// confidence — a later session that reads the dead one does the wrong thing.
//
// ORDER PER CONSTITUTION ARTICLE 6 (loosened 2026-08-02b), and this is where the boundary must be held tight:
//   ① SCRIPT (this file): filters out SUSPECT PAIRS — deterministic, 0 tokens, repeatable with the same result.
//      Signals a machine can use: same topic (the same query pulls both up), FAR APART
//      IN TIME, and carrying a DECISION signal (settle/reverse keywords, in both languages).
//   ② The LINKED AGENT judges "are they really opposite" — it is already there, using the tokens of the
//      running session. The instruction is in the tool description.
//   ③ zemory calling a model itself: NO. Not needed, so not opened.
// So this file NEVER concludes "A contradicts B" — it only says "these two sentences are worth
// a look". Functions/fields are named for exactly that level of confidence (`candidates`, not `conflicts`).

import { recall, getMessage } from "./search.js";
import { currentMemoryDb } from "./db.js";

/** Signals that a sentence is SETTLING/REVERSING something. Two languages because the memory store is bilingual.
 *  Deliberately narrow: catch broadly and every sentence becomes a "decision" and the result table turns to junk. */
const DECISION = [
  /\bchốt\b/i,
  /\bquyết định\b/i,
  /\bthay vì\b/i,
  /\bbỏ\b.{0,20}\b(scope|hướng|cách)\b/i,
  /\bkhông (bao giờ|còn|dùng|làm)\b/i,
  /\bđổi (sang|thành|hướng)\b/i,
  /\bsupersede\b/i,
  /\bđảo\b/i,
  /\bwe (decided|will not|no longer)\b/i,
  /\bdecision\b/i,
  /\binstead of\b/i,
  /\bdeprecat/i,
];

export interface ConflictSide {
  id: number;
  sessionId: string;
  source: string;
  timestamp: string | null;
  role: string;
  text: string;
}

export interface ConflictCandidate {
  /** Days between the two sentences — the further apart, the more suspect of "the law changed but nobody wrote it down". */
  daysApart: number;
  older: ConflictSide;
  newer: ConflictSide;
}

const isDecision = (s: string): boolean => DECISION.some((re) => re.test(s));
const ts = (s: string | null): number => (s ? Date.parse(s) : NaN);

export interface ConflictOptions {
  project?: string;
  all?: boolean;
  limit?: number;
  /** Minimum number of days between two sentences to count as worth a look (default 1). */
  minDaysApart?: number;
  dbPath?: string;
}

/**
 * Find SUSPECT PAIRS around a topic. No judging, no deleting, no editing anything.
 *
 * How pairs are picked: take the hits CARRYING A DECISION SIGNAL, then pair the NEWEST sentence with the
 * older ones — because the real painful case is "the new law exists but the old sentence is still returned as if alive". Pairing
 * every pair with every other would explode combinatorially and mostly be junk.
 */
export async function conflictCandidates(
  topic: string,
  opts: ConflictOptions = {},
): Promise<{ topic: string; scanned: number; decisionHits: number; candidates: ConflictCandidate[] }> {
  const dbPath = opts.dbPath ?? currentMemoryDb();
  const limit = Math.max(4, Math.min(50, opts.limit ?? 20));
  const minDays = opts.minDaysApart ?? 1;
  const hits = await recall(topic, { project: opts.project, all: opts.all, limit, dbPath });

  const sides: ConflictSide[] = [];
  for (const h of hits) {
    const full = getMessage(h.id, dbPath) as
      | { id: number; session_id: string; role: string; content: string; timestamp: string | null; source: string }
      | undefined;
    if (!full) continue;
    if (!isDecision(full.content)) continue;
    sides.push({
      id: full.id,
      sessionId: full.session_id,
      source: full.source,
      timestamp: full.timestamp,
      role: full.role,
      // Cut so a pair reads in one glance; an agent that wants it whole calls `memory_show`.
      text: full.content.replace(/\s+/g, " ").slice(0, 700),
    });
  }

  const dated = sides.filter((s) => Number.isFinite(ts(s.timestamp))).sort((a, b) => ts(b.timestamp) - ts(a.timestamp));
  const candidates: ConflictCandidate[] = [];
  if (dated.length >= 2) {
    const newest = dated[0];
    for (const older of dated.slice(1)) {
      const days = Math.round((ts(newest.timestamp) - ts(older.timestamp)) / 86_400_000);
      if (days < minDays) continue;
      candidates.push({ daysApart: days, older, newer: newest });
    }
  }
  return { topic, scanned: hits.length, decisionHits: sides.length, candidates: candidates.slice(0, 8) };
}
