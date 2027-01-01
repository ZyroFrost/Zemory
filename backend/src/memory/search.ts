// Recall over the global memory. Two FTS5 streams — word (unicode61) + trigram
// (substring / Vietnamese) — fused with Reciprocal Rank Fusion (idea from
// Context Mode / agentmemory). Returns lightweight hits (progressive
// disclosure: id + snippet first, full text on demand via getMessage). Default
// scope = the current project; pass all=true for cross-project recall.

import { type MemoryDB, currentMemoryDb, openMemory } from "./db.js";
import { attachmentsForMessages, type RecallAttachment } from "./filestore.js";
import { vectorCount, vectorProbe, vectorsByRowid } from "./vectors.js";
import { rerank } from "./rerank.js";
import { blendRecency, recencyEnabled } from "./recency.js";
import { getHybridSetting, getRerankSetting, getScopeExclude, type ScopeLane } from "../config/settings.js";
import { projectKey } from "../core/config.js";
import { toHostPath } from "../util/hostpath.js";
import { isExcluded } from "./scope.js";
import { Q } from "./store/queries.js"; import { LETTER_IN_SESSION, mailRowsInSql } from "./store/mail-echo.js"; import { TALK_HEAD } from "./store/talk.js";
import { talkRows, type TalkPart, type TalkRows } from "./talk-part.js"; import { typedLines } from "./typed-lines.js";
import { displayTitle } from "./retitle.js";

export interface SearchHit {
  id: number;
  sessionId: string;
  source: string;
  origin: string;
  project: string;
  role: string;
  timestamp: string | null;
  score: number;
  snippet: string;
  /**
   * Attachments of this message — a PATH for the agent to OPEN AND LOOK AT, not for searching by image.
   *
   * Absent when the message has no attachment (nearly all messages), so the everyday payload gets no heavier.
   * Images are not in FTS and have no vector: recall finds them by the TEXT around the image and then leads here,
   * and this is what lets the agent see the evidence (constitution article 6 step ②, `plan/23 §7` forbids OCR).
   */
  attachments?: RecallAttachment[];
  /** Near-duplicate collapsing: number of near-duplicates ranked behind this row (plan 17 §1.2). Absent = 0. */
  similar?: number;
  /**
   * IDs of the near-duplicates gathered into this row (at most `SIMILAR_IDS_CAP`).
   *
   * Why return IDs rather than only a count: with a count and no IDs an agent wanting to see another copy has to SEARCH
   * AGAIN in full with `collapse:false` — one more search for what should be one
   * `memory_show`. With IDs it opens exactly what it needs, nothing is hidden (constitution article 8: show the thin layer
   * first, dig deeper when needed — NOT hide some away).
   */
  similarIds?: number[];
}

export interface SearchOptions {
  dbPath?: string;
  /** Turn off the demotion of tool messages (by default tool messages are demoted in ordinary recall). */
  includeTools?: boolean;
  /** Restrict to this project root (normalized match). Ignored if `all`. */
  project?: string;
  /** Cross-project: search the whole memory. */
  all?: boolean;
  /** Max hits returned. */
  limit?: number;
  /** Max hits per session (diversification — stops one chat flooding recall). */
  perSession?: number;
  /** Cross-encoder rerank override: true/false force on/off, undefined = setting. */
  rerank?: boolean;
  /** Filter: only hits from this source/agent (e.g. 'codex'). */
  source?: string;
  /** Filter: only this origin bucket ('local' agent transcripts | 'web' chat). */
  origin?: string;
  /** Filter: only this message role — 'user' (a real person typed it) · 'assistant' · 'tool' · 'host' (what the host wrote in the person's place). */
  role?: string;
  /** Filter: only messages at/after this epoch-ms timestamp. */
  sinceMs?: number;
  /** Filter: only messages that carry at least one attachment (the "Has image" chip). */
  hasAttachment?: boolean;
  /** Recency blend override: true/false force on/off, undefined = default (on). */
  recency?: boolean;
  /** Near-duplicate collapsing: true/false forces on/off, undefined = default (OFF — failed the recall gate). */
  collapse?: boolean;
  /** "Don't know" gate: true/false forces on/off, undefined = default (OFF — measurement still owed). */
  abstain?: boolean;
  /** Mix cosine into the ranking (cheap rerank): true/false forces, undefined = default (ON). */
  vecMix?: boolean;
  /** Provenance lanes to EXCLUDE from results; undefined = the saved scope list. */
  excludeLanes?: ScopeLane[];
  /** Only the lines a person typed, newest first, with or without Vietnamese marks (typed-lines.ts); it is asked of each session whether it ran with nobody at it. */
  typed?: (session: string) => boolean;
}

/** Default hits a recall returns (progressive disclosure: snippet first, full
 *  text on demand). The UI derives the per-recall token budget from this. */
export const DEFAULT_SEARCH_LIMIT = 12;

const RRF_K = 60;
// These four weights are MEASURABLE so they must be tunable from outside (same reasoning as POOL below): otherwise
// every attempt at a config means editing code + building, and nobody could run a sweep.
//
// ⚠ The TOTAL lexical weight must balance the vector — lesson measured 2026-08-08. When the three new FTS lanes
// came fully alive (patch `17fe270`), the lexical total became 1.0+0.6+0.6 = 2.2 against vector 1.0, so semantic
// was outvoted 2.2:1. Measured on 34 prose queries: pure vector @10 59% · @3 50%, while fused only @10 53%
// · @3 41% — 3 queries ranked first by vector were pushed out of the top-10 by fusion. Before the patch the `tri` lane
// returned 0 results for 56/56 queries so FTS had almost no vote and hybrid ≈ pure vector; the patch
// brought them back to life WITHOUT rebalancing the weights ⇒ prose dropped.
//
// REBALANCED 2026-08-08 (two sweep rounds, 56 labelled queries, 768 store — constitution article 12 gate):
//   before  word 1.0 · tri 0.6 · or 0.6 · vec 1.0 → @1 20% @3 25% @10 32% @40 43% MRR 0.235 · prose@10 53%
//   sau    word 1.0 · tri 0.3 · or 0.3 · vec 1.6 → @1 16% @3 30% @10 39% @40 45% MRR 0.255 · prose@10 62%
// Net win: @3 +5 · @10 +7 · @40 +2 · MRR +8.5% · prose +9 points (back at the 62% mark measured before
// the patch) · tool_result@10 0% → 13%. KNOWN TRADE-OFF: @1 drops 4 points (2 queries/56) — raising the AND lane
// to 1.5 and then 2.0 did NOT win it back, so that is the price of dropping the lexical-majority vote, not
// a config error. Re-running the same config gives exactly the same ⇒ the store drifting is not noise.
// `tool_use` stays at 0% in EVERY config — that class has neither vector nor trigram, weights cannot save it.
const W_WORD = Number(process.env.ZEMORY_W_WORD) || 1.0;
const W_TRI = Number(process.env.ZEMORY_W_TRI) || 0.3;
/** The "match ANY word" lane — a sweep net for long queries. Weight deliberately LOWER than AND:
 *  it is broad so it is used to keep the pool non-empty, not to decide the top ranks. */
const W_OR = Number(process.env.ZEMORY_W_OR) || 0.3;
const W_VEC = Number(process.env.ZEMORY_W_VEC) || 1.6; // semantic stream weight (hybrid)
// Number of candidates pulled FROM EACH LANE before RRF merging. This is the **CEILING** of the whole system: what does not
// get in here no ranking layer can save. Measured 2026-08-03 on a corpus of 34 labelled queries: with
// POOL=60, hybrid reached recall@40 = 56% ⇒ **for 44% of the queries the answer was not in the pool at all**. Industry
// practice advises the retrieval layer to pull 50–1,000 candidates and optimise RECALL, with rerank handling PRECISION.
// Tunable from outside because this is MEASURABLE — see `evals/recallbench.ts`.
const POOL = Number(process.env.ZEMORY_POOL) || 60;
// These two constants are MEASURABLE so they must be tunable from outside — otherwise every attempt at a config
// means editing code + rebuilding, and someone later wanting to verify my numbers could not either.
// Context (bench of 34 labelled queries, 2026-08-03): turning rerank on made recall@10 DROP 41% → 26% and MRR
// 0.238 → 0.129. The hypothesis "the model cannot read Vietnamese" was REJECTED by a discrimination
// test (`bge-reranker-base` separates on-topic/off-topic very clearly). The two remaining suspects are exactly these:
//   · CHARS=2000 truncates long messages ⇒ the cross-encoder does not see the distinguishing passage, while the vector
//     embedded the whole message;
//   · POOL=40 gives it too many chances to reshuffle hybrid's already good ranking — and the 40 candidates
//     in this store are all on the SAME topic, so there is nothing "off-topic" for it to remove.
const RERANK_POOL = Number(process.env.ZEMORY_RERANK_POOL) || 40; // top RRF candidates rescored by the cross-encoder
const RERANK_CHARS = Number(process.env.ZEMORY_RERANK_CHARS) || 2000; // doc chars fed to the reranker

/**
 * The REAL role of a message, for the `role` filter.
 *
 * Anthropic's API returns `tool_result` INSIDE the `user` TURN, so the transcript — and the
 * `messages.role` column derived from it — records 'user' even for machine output. Faithful to the source,
 * but filtering `role='user'` pulls back pure junk: measured 2026-07-26 on the real DB, **44,102/69,324
 * role='user' messages (63.6%) are `tool_result`**, only 36.4% typed by a person. `tool_name` at role=user
 * = 0 rows so metadata cannot tell them apart; every tool_result message STARTS with the
 * marker (44,102 = 44,102) ⇒ the rule below is deterministic, no guessing.
 *
 * Thanks to that `role='user'` = **what a real person asked**, and `role='tool'` = tool output.
 * (`digest.ts` already excluded these correctly with `NON_NL`, not touched.)
 */
const TOOL_RESULT_PREFIX = /^\s*\[tool[_ ]result/i;
function roleMatches(role: string, content: string, want: string): boolean {
  const isToolOut = role === "user" && TOOL_RESULT_PREFIX.test(content ?? "");
  if (want === "tool") return isToolOut;
  if (want === "user") return role === "user" && !isToolOut;
  return role === want;
}

// ONE path-comparison version for the whole system (F4, 2026-08-02) — the old one here did not strip the trailing slash.
const norm = projectKey;

/** The project as `sessions.project_root` stores it (the host spelling), for the SQL filter of the FTS streams: in the
 *  container the command names the repo by its mount path, which matches no row. Undefined when the scope is all. */
function sqlScope(opts: SearchOptions): string | undefined {
  return !opts.all && opts.project ? toHostPath(opts.project) : undefined;
}

/** Tokenize + sanitize a user query for safe FTS5 MATCH (quote each term). */
function ftsTerms(query: string): string[] {
  return query
    .toLowerCase()
    .split(/\s+/)
    .map((t) => t.replace(/["()*:^]/g, "").trim())
    .filter(Boolean);
}

interface Ranked {
  rowid: number;
  rank: number;
}

function streamRanks(db: MemoryDB, table: string, match: string, project?: string): Ranked[] {
  try {
    const rows = project
      ? (db
          .prepare(
            `SELECT f.rowid FROM ${table} f
             JOIN messages m ON m.id=f.rowid
             JOIN sessions s ON s.id=m.session_id
             WHERE ${table} MATCH @match
               AND lower(replace(s.project_root, '\\', '/')) = lower(replace(@project, '\\', '/'))
             ORDER BY bm25(${table}) LIMIT @pool`,
          )
          .all({ match, project, pool: POOL }) as { rowid: number }[])
      : (db
          .prepare(`SELECT rowid FROM ${table} WHERE ${table} MATCH ? ORDER BY bm25(${table}) LIMIT ?`)
          .all(match, POOL) as { rowid: number }[]);
    return rows.map((r, i) => ({ rowid: r.rowid, rank: i }));
  } catch {
    return []; // malformed MATCH (rare after sanitize) → empty stream
  }
}

interface WeightedStream {
  ranks: Ranked[];
  w: number;
}

/**
 * THREE FTS lanes for one query, merged by RRF.
 *
 * Why three and not two (measured 2026-08-08 on a corpus of 56 labelled queries, 768d store):
 * the old version had only `word` (implicit AND) + `tri` (match the WHOLE PHRASE of the query). Both demand far too
 * much of **long natural questions** — what an agent actually sends to `memory_search`:
 *   · `tri` matching the whole phrase ⇒ **56/56 queries returned 0 results**. Half of FTS was dead, and since
 *     it is fail-open NOTHING reported it — the gate stayed green, recall just silently lost.
 *   · `word` AND ⇒ on average **5.4 candidates** left over the whole 215k-message store; `prose` recall@10
 *     only **3%**. The pool was cut clean BEFORE there was anything to rank.
 * This is the answer to the "search returns junk" report: ask a long question and get back one or two results
 * almost at random. Not a model error (measured: VI synonyms 0.824 vs different meaning 0.602),
 * nor the dimension count.
 *
 * Added `word` OR as a SWEEP NET, and made `tri` match by WORD instead of the whole phrase. Measured results:
 *   LONG queries  — prose @10 **3% → 38%** · tool_use 0% → 14% · tool_result 0% → 13%
 *   SHORT queries — no loss anywhere: tool_use 86%@1 unchanged, tool_result 75% → **88%**@1,
 *              prose @10 76% → 88%
 *
 * ⚠ KEEP the AND lane, do not drop it. On the long-query table alone dropping AND is better (@10 41% vs 38%),
 * but measured on SHORT queries of 2–3 keywords — the most common usage — dropping AND pulls
 * `tool_result` @1 **75% → 63%**. Trading 3 points in the weak group for 12 points in the strong group is a loss.
 * The OR weight is deliberately LOWER than AND: it is broad so it is a sweep net, not the main lane.
 */
function ftsStreams(db: MemoryDB, terms: string[], scopedProject?: string): WeightedStream[] {
  const quoted = terms.map((t) => `"${t}"`);
  const wordAnd = quoted.join(" "); // implicit AND — high precision when the query is SHORT
  const anyTerm = quoted.join(" OR "); // sweep net — rescues LONG queries
  const streams: WeightedStream[] = [
    { ranks: streamRanks(db, "messages_fts", wordAnd, scopedProject), w: W_WORD },
    { ranks: streamRanks(db, "messages_fts_tri", anyTerm, scopedProject), w: W_TRI },
    { ranks: streamRanks(db, "messages_fts", anyTerm, scopedProject), w: W_OR },
  ];
  if (rareEnabled()) {
    // RARE-WORD LANE: keeps only the few HIGHEST-IDF words of the question itself.
    //
    // Differs from RM3 at the key point: RM3 ADDS new words (and measurably adds noise), while this lane
    // DROPS some — it asks the store again with exactly the information-bearing part of what the user typed.
    // Basis: BM25 saturates poorly on long queries; a 15–25 word question stuffs in dozens of common
    // words that dilute the weight of `crypto_pipeline_binance`·`8756`·`suno_dl.py`. Probed by hand
    // 2026-08-09: asking with 3 rare words put the answer at rank 6–24, while the whole question did NOT get into the pool.
    const rare = rareTerms(db, terms);
    if (rare.length) {
      const match = rare.map((t) => `"${t}"`).join(" OR ");
      streams.push({ ranks: streamRanks(db, "messages_fts", match, scopedProject), w: W_RARE });
    }
  }
  if (rm3Enabled()) {
    const expanded = rm3Expand(db, terms, scopedProject);
    if (expanded.length) {
      const match = expanded.map((t) => `"${t}"`).join(" OR ");
      streams.push({ ranks: streamRanks(db, "messages_fts", match, scopedProject), w: W_RM3 });
    }
  }
  return streams;
}

// ─────────────────────────── RM3 — pseudo-relevance feedback ───────────────────────────
//
// MEASURED PROBLEM (2026-08-09): this store's recall bottleneck is NOT the pool size — widening
// `POOL` 60 → 200 → 500 back on 05/08 did not change ONE number. The bottleneck is where candidates are
// GENERATED: answers of the `tool_use` class only got into the pool 1/14 even though probing the FTS index directly with 3
// RARE words put them at rank 6–24. The only difference is how the query is built — a natural question
// 15–25 words long, and BM25 saturates poorly on long queries: the distinctive words
// (`crypto_pipeline_binance`, `8756`, `suno_dl.py`) get diluted among dozens of common words.
//
// RM3 is the classic answer and fits constitution article 6 step ① (if a deterministic script can do it, a script does it):
//   ① run the original query → take the top-k feedback documents
//   ② draw the words with high tf in those k documents, weighted by IDF over the whole store
//   ③ add those words as ONE more RRF lane (does not replace the original query)
//
// Why ADD A LANE rather than rewrite the query: the same doctrine that won in `vecMix` — *mixing*
// beats *replacing outright*. The original query keeps its weight; RM3 only contributes extra candidates.
// Broken/empty ⇒ returns an empty array ⇒ no fourth lane, behaviour exactly as before (constitution article 9 fail-open).
//
// This is the NO-LLM-NEEDED version of what has been proven to win in this store: multi-query (the agent sends 3
// phrasings) gave `prose@40` 68% → 94%. RM3 takes that same benefit for the PERSON using the app, where
// no agent writes the variants for them.
const RM3_FB = Number(process.env.ZEMORY_RM3_FB) || 10; // number of feedback documents
const RM3_TERMS = Number(process.env.ZEMORY_RM3_TERMS) || 8; // number of expansion words
const RM3_CAND = Number(process.env.ZEMORY_RM3_CAND) || 40; // ceiling on candidates taken to look up df
const RM3_MAX_DF = Number(process.env.ZEMORY_RM3_MAX_DF) || 0.05; // drop words present in >5% of the store
const RM3_MIN_DOCS = Number(process.env.ZEMORY_RM3_MIN_DOCS) || 2; // at least 2 documents must confirm
const RM3_DOC_CHARS = Number(process.env.ZEMORY_RM3_DOC_CHARS) || 2000; // cut the tail of dumps
const W_RM3 = Number(process.env.ZEMORY_W_RM3) || 0.35;

const RARE_K = Number(process.env.ZEMORY_RARE_K) || 3; // how many rarest words to keep
const W_RARE = Number(process.env.ZEMORY_W_RARE) || 0.45;

/** OFF by default until it passes the gate (constitution article 12). Turn on: `ZEMORY_RARE=1`. */
export function rareEnabled(force?: boolean): boolean {
  if (force !== undefined) return force;
  const v = process.env.ZEMORY_RARE?.trim().toLowerCase();
  return v === "1" || v === "true" || v === "on";
}

/**
 * The `RARE_K` rarest words of the query (lowest df), dropping words that are too common.
 * A query that is already short (≤ RARE_K words) ⇒ returns empty: this lane would duplicate the OR lane, adding only costs.
 */
function rareTerms(db: MemoryDB, terms: string[]): string[] {
  if (terms.length <= RARE_K) return [];
  try {
    const scored = terms.map((t) => ({ t, d: docFreq(db, t) })).filter((x) => x.d > 0);
    scored.sort((a, b) => a.d - b.d);
    return scored.slice(0, RARE_K).map((x) => x.t);
  } catch {
    return [];
  }
}

/** OFF by default until it passes the labelled corpus gate (constitution article 12). Turn on: `ZEMORY_RM3=1`. */
export function rm3Enabled(force?: boolean): boolean {
  if (force !== undefined) return force;
  const v = process.env.ZEMORY_RM3?.trim().toLowerCase();
  return v === "1" || v === "true" || v === "on";
}

/** df of a term, cached in the process — measured 2026-08-09: ~3 ms/word uncached. */
const dfCache = new Map<string, number>();
function docFreq(db: MemoryDB, term: string): number {
  const hit = dfCache.get(term);
  if (hit !== undefined) return hit;
  let n: number;
  try {
    n = (db.prepare("SELECT count(*) c FROM messages_fts WHERE messages_fts MATCH ?").get(`"${term}"`) as { c: number })
      .c;
  } catch {
    n = 0; // term broken after sanitize ⇒ treated as not lookup-able, will be dropped
  }
  if (dfCache.size > 5000) dfCache.clear(); // crude ceiling, avoids growing over a long session
  dfCache.set(term, n);
  return n;
}

/** Tokenizer for the DOCUMENT side — broader than `ftsTerms` because it must also cut punctuation in real text. */
function docTokens(text: string): string[] {
  return text
    .toLowerCase()
    .split(/[^\p{L}\p{N}_.\-/]+/u)
    .map((t) => t.replace(/^[.\-/]+|[.\-/]+$/g, ""))
    .filter((t) => t.length >= 3 && t.length <= 40);
}

function rm3Expand(db: MemoryDB, terms: string[], scopedProject?: string): string[] {
  try {
    const seedMatch = terms.map((t) => `"${t}"`).join(" OR ");
    const seed = streamRanks(db, "messages_fts", seedMatch, scopedProject).slice(0, RM3_FB);
    if (seed.length < 3) return []; // too little feedback ⇒ expanding words only adds noise
    const ids = seed.map((r) => r.rowid);
    const rows = db
      .prepare(`SELECT content FROM messages WHERE id IN (${ids.map(() => "?").join(",")})`)
      .all(...ids) as { content: string | null }[];

    // COUNT BY THE NUMBER OF DOCUMENTS CONTAINING THE WORD, do NOT sum raw frequency.
    //
    // The first version of this very function summed tf over every document and BROKE at the first measurement: one
    // tool dump message a few dozen KB long contributed hundreds of tokens and so took over the whole expansion list —
    // measured, it spat out `os.listdir`·`qubit`·`app_name`, i.e. the vocabulary of EXACTLY ONE off-topic
    // document. This is classic "query drift": RM3 amplifies the quality of the first retrieval,
    // so if the first retrieval holds junk it multiplies the junk.
    //
    // Weighting by PRESENCE (present in how many of the k documents) does two things at once: it stops one
    // long document from dominating, and it requires a word to be confirmed by SEVERAL documents to be trusted.
    // Plus cutting each document's content at `RM3_DOC_CHARS` — the tail of a dump carries no
    // extra topic signal, only extra tokens.
    const already = new Set(terms);
    const docCount = new Map<string, number>();
    for (const r of rows) {
      const seen = new Set(docTokens((r.content ?? "").slice(0, RM3_DOC_CHARS)));
      for (const t of seen) {
        if (already.has(t)) continue;
        docCount.set(t, (docCount.get(t) ?? 0) + 1);
      }
    }
    const tf = new Map([...docCount].filter(([, n]) => n >= RM3_MIN_DOCS));
    if (!tf.size) return [];

    const total = (db.prepare(Q.countMessages).get() as { c: number }).c || 1;
    const maxDf = total * RM3_MAX_DF;
    // Cut by tf FIRST, then look up df — df is the costly part, do not look it up for thousands of tokens.
    const cand = [...tf.entries()].sort((a, b) => b[1] - a[1]).slice(0, RM3_CAND);
    const scored: { t: string; s: number }[] = [];
    for (const [t, f] of cand) {
      const d = docFreq(db, t);
      if (d <= 0 || d > maxDf) continue; // too common ⇒ exactly what is diluting the query
      scored.push({ t, s: f * Math.log(total / d) });
    }
    scored.sort((a, b) => b.s - a.s);
    return scored.slice(0, RM3_TERMS).map((x) => x.t);
  } catch {
    return []; // fail-open: without the RM3 lane the system runs exactly as before
  }
}

/** Reciprocal Rank Fusion across weighted streams → rowids by descending score. */
function rrf(streams: WeightedStream[]): { rowid: number; s: number }[] {
  const score = new Map<number, number>();
  for (const { ranks, w } of streams) {
    for (const r of ranks) score.set(r.rowid, (score.get(r.rowid) ?? 0) + w / (RRF_K + r.rank));
  }
  return [...score.entries()].sort((a, b) => b[1] - a[1]).map(([rowid, s]) => ({ rowid, s }));
}

/** Batch-fetch message timestamps for candidate rowids (for the recency blend). */
function timestampsFor(db: MemoryDB, rowids: number[]): Map<number, string | null> {
  const map = new Map<number, string | null>();
  const CHUNK = 400;
  for (let i = 0; i < rowids.length; i += CHUNK) {
    const chunk = rowids.slice(i, i + CHUNK);
    const rows = db
      .prepare(`SELECT id, timestamp FROM messages WHERE id IN (${chunk.map(() => "?").join(",")})`)
      .all(...chunk) as { id: number; timestamp: string | null }[];
    for (const r of rows) map.set(r.id, r.timestamp);
  }
  return map;
}

/**
 * Blend recency into an already relevance-ranked candidate list so the freshest
 * relevant hit wins (agents stop pulling stale memory). Applied AFTER RRF/rerank
 * so it modulates the final relevance order rather than replacing it; fail-open
 * (returns the input unchanged when disabled).
 */
function rankWithRecency(
  db: MemoryDB,
  ranked: { rowid: number; s: number }[],
  opts: SearchOptions,
): { rowid: number; s: number }[] {
  if (!recencyEnabled(opts.recency) || ranked.length < 2) return ranked;
  const ts = timestampsFor(
    db,
    ranked.map((r) => r.rowid),
  );
  return blendRecency(ranked, (r) => ts.get(r.rowid) ?? null, true);
}

/**
 * DEMOTE tool output in ordinary recall — against "recall blindness".
 *
 * Problem measured 2026-07-27: of the first 20 results for a real query, **8 were TOOL messages**
 * (40% of the recall budget spent on machine-generated content — file dumps, command results). They match
 * keywords very well because they are long and full of identifiers, so they push a person's real answer
 * down. (Hermes handles the same problem by hiding `subagent`/`tool` sessions from search entirely
 * by default; here a lighter way is chosen — see below.)
 *
 * DEMOTE, NOT REMOVE — on purpose:
 *   · Removing outright loses the case where the answer is ONLY in tool output.
 *   · The worst case was measured (error-message queries — `ERR_HTTP_HEADERS_SENT`,
 *     `BFCArena`, `ENOENT`…): prose still takes 8–10/10 because the agent did discuss the error in words.
 *     So the risk of losing information is low, and when the tool is the ONLY source it still comes out.
 *   · Asking directly with `--role tool` applies NO penalty at all.
 *
 * Placed AFTER RRF/rerank, at the same layer as recency: it modulates the final order rather than competing
 * with RRF's rank-order ranking.
 */
// TWO LEVELS, chosen by LANE — not one constant for the whole system (measured 2026-08-09, 68 labels):
//
//   TOOL_DEMOTE   pure-FTS MRR   hybrid MRR
//   0,3           **0,204**       0,282
//   0,5           0,105           0,298
//   0,7           0,121           **0,319**
//
// Pure FTS at 0.3 beats 0.7 by **69%**; hybrid is the opposite. No level is good for both, and
// the reason is very physical: in pure FTS, tool messages match keywords VERY strongly (long, full of identifiers —
// exactly the original finding of 2026-07-27: 8/20 first results were tool messages) and **there is no vector lane to
// compensate**; in hybrid the vector compensates, so a lighter penalty pays off. The splitting criterion is therefore
// "does a semantic signal take part or not", NOT "which function is called" — when the vector fails open
// and returns empty, that lane IS truly pure FTS and must use the strong level.
//
// 🔴 Measurement lesson: the first 0.3→0.7 patch swept ONLY with `searchHybrid`, so it did not see
// the pure-FTS lane drop MRR 0.204 → 0.121 — and that is **the app's fast path** (`search()`) and
// the fail-open path. Measuring a config on a surface NARROWER than the surface it affects is how you
// break the thing nobody is looking at.
const TOOL_DEMOTE_FTS = Number(process.env.ZEMORY_TOOL_DEMOTE_FTS) || 0.3;
const TOOL_DEMOTE_HYBRID = Number(process.env.ZEMORY_TOOL_DEMOTE) || 0.7;

function demoteToolOutput(
  db: MemoryDB,
  ranked: { rowid: number; s: number }[],
  opts: SearchOptions,
  /** Whether the vector lane REALLY takes part (not "whether hybrid is called"). */
  hasVector = false,
): { rowid: number; s: number }[] {
  if (opts.role === "tool" || opts.includeTools) return ranked; // asking for tool directly ⇒ no penalty
  if (ranked.length < 2) return ranked;
  const factor = hasVector ? TOOL_DEMOTE_HYBRID : TOOL_DEMOTE_FTS;
  const ids = ranked.map((r) => r.rowid);
  const rows = db
    .prepare(
      `SELECT id, role, substr(COALESCE(content,''), 1, 16) AS head, tool_name
       FROM messages WHERE id IN (${ids.map(() => "?").join(",")})`,
    )
    .all(...ids) as { id: number; role: string; head: string; tool_name: string | null }[];
  const isTool = new Map<number, boolean>();
  for (const r of rows) {
    // The same deterministic marker roleMatches() uses — one single definition of "tool message".
    isTool.set(r.id, Boolean(r.tool_name) || (r.role === "user" && TOOL_RESULT_PREFIX.test(r.head)));
  }
  return ranked
    .map((r) => (isTool.get(r.rowid) ? { rowid: r.rowid, s: r.s * factor } : r))
    .sort((a, b) => b.s - a.s);
}

// ── NEAR-DUPLICATE COLLAPSE (plan 17 §1.2) — ON BY DEFAULT ─────────────────────
// Target (measured 2026-08-08): 16/34 `prose` misses were a NEWER message on the same topic
// taking the labelled message's slot — the chat store revisits one task dozens of times, so
// top-N fills with near-duplicates.
//
// History, kept because it explains the two rulers: the first verdict (2026-08-09) was "fails
// the gate, opt-in only" — the strict one-uuid ruler said 1 query MRR 0.255 → 0.223, @10 39% →
// 32%; 3 queries @10 45% → 39%, @40 64% → 41%. An earlier offline probe promising MRR +29% was
// WRONG because it scored "where does the cluster containing the answer rank" while the real
// code returns the cluster REPRESENTATIVE. Both dropping and demoting duplicates were tried;
// demoting beat dropping at @40, neither saved @10. The verdict flipped once the EQUIVALENT
// ruler existed (plan 17 §1.2b / §4.3) — see the doc comment on `collapseEnabled`.
const COLLAPSE_SIM = Number(process.env.ZEMORY_COLLAPSE_SIM) || 0.85;
// Over-fetch before collapsing: collapsing AFTER cutting to `limit` still lets each duplicate
// take a slot. ⚠ Over-fetching also cancels the "cleaner" effect: freed slots are refilled
// with NEW noise, so negative queries still return 40 results each (the old probe thought
// 40 → 22 because it never refilled).
const COLLAPSE_OVERFETCH = 4;
/** Cap on duplicate ids returned per row: enough to open them, still a thin first layer. */
const SIMILAR_IDS_CAP = 5;

/**
 * Near-duplicate collapse — **ON BY DEFAULT (user decision 2026-08-09)**, after the
 * EQUIVALENT ruler reversed the earlier "fails the gate, off by default" verdict.
 * The two rulers disagree about the same change and both are right, because they measure
 * different things:
 *   · STRICT ruler (exactly one uuid): collapse LOSES — MRR 0.319 → 0.288
 *   · EQUIVALENT ruler (a near-duplicate counts): collapse WINS — MRR 0.407 → **0.413**,
 *     `@10` 49% → **54%**, `@40` 60% → **63%**; `prose@40` 76% → **82%**,
 *     `tool_result@10` 63% → **75%**
 * The strict ruler punishes collapse hardest of all changes: collapsing IS merging duplicates,
 * so the representative is often not the labelled uuid even when the content is identical.
 * For zemory's purpose (an agent looking things up to KNOW what happened, not a system that
 * cites one uuid) the equivalent ruler leads. Re-confirmed 2026-08-25 on 108 labels
 * (plan 19 §4b). `ZEMORY_COLLAPSE=0` turns it off.
 *
 * Nothing is hidden: each representative carries `similar` (how many were merged) and
 * `similarIds` (openable directly with `memory_show`). An agent that needs every copy calls
 * again with `collapse:false`.
 */
export function collapseEnabled(force?: boolean): boolean {
  if (force !== undefined) return force;
  const v = process.env.ZEMORY_COLLAPSE?.trim().toLowerCase();
  return !(v === "0" || v === "false" || v === "off");
}

// ── THE "DON'T KNOW" GATE (abstention — plan 17 §1.3) ────────────────────────────
// Illness measured 2026-08-08: **8/8** questions the store CERTAINLY has no answer to still returned ~40
// results, and the TOP SCORE was close to the case with a real answer ⇒ the reader cannot tell real from
// junk. This is exactly the symptom the user reported ("search returns off-repo, unrelated results").
//
// ⚙ **RECALIBRATED 2026-08-24 on a corpus NOW ONE AND A HALF TIMES LARGER** (108 positive labels · 8 old negative cases ·
// **20 HELD-OUT negative cases**, of which 10 written fresh today never took part in choosing parameters).
// Two changes, both forced by the NUMBERS:
//
//   ① θ 0.86 → **0.84**. The old threshold was chosen when the corpus had only 68 labels; measured again by CLASS, the real ceiling
//      of positive queries sits at **prose 0.812 · tool_result 0.778 · tool_use 0.764** — only the
//      `keyword` class reaches 0.864, and that is the class §4.2 already warned "sits LEGITIMATELY far".
//   ② **DROPPED the `margin` clause entirely.** It was the ONLY signal surviving the 2026-08-09 measurement round, but on a
//      large corpus it is a burden: at the same θ=0.84, adding `margin<0.06` pulls blocking **7/8 → 5/8** old negative
//      cases and **17/20 → 15/20** held-out, while saving NO positive query (still 3 wrongly blocked).
//
// Numbers for the settled config `θ>0.84` alone: blocks **7/8 old negative cases · 17/20 HELD-OUT (85%)** ·
// **loses 0 results currently in the top-10**. The three positive queries blocked all belong to the `keyword` class and **were already
// missing** (answer ranks 0 · 0 · 33) ⇒ the gate turns a confident-junk return into an honest "don't
// know", taking away no result the user can currently use.
//
// 🔴 **AGREEMENT BETWEEN LANES — TRIED, USELESS. Do not rebuild it.** This is exactly the "untried
// direction" that `plan/17 §1.3` proposed. Measured by ABLATION: `θ>0.84` alone and `θ>0.84 & ov10<=2` gave
// **AN IDENTICAL SET OF NUMBERS** (7/8 · 17/20 · 3 wrongly blocked · same ranks), i.e. the agreement clause carries not
// a bit of the work. Mechanical reason: the FTS↔vector overlap in the top-10 has a median of **0 for BOTH positive
// and off-topic queries** — the two lanes rarely overlap anyway, so "no overlap" distinguishes
// nothing. Using it alone (`ov10<=1`) blocks a clean 20/20 but wrongly kills **101/108 real queries**.
const ABSTAIN_DIST = Number(process.env.ZEMORY_ABSTAIN_DIST) || 0.84;

// 🔴 SIZE FLOOR — caught by the 2026-08-24 audit: the ABSOLUTE threshold above only means something when the index
// is DENSE enough. Measured on a store built from REAL content, the same query:
//     N=3 → topDist 0,9925 · N=20 → 0,9681 · N=60 → 0,9215 · N=150 → 0,9162
// while on the real store of 278k vectors, POSITIVE queries have p50 **0.717** and a ceiling of 0.864. So in a
// small store, "the nearest neighbour is far" does NOT say *the store has no answer* — it only says *the store is still sparse*.
// Consequence without the floor (measured, not guessed): a 3-message store ⇒ the gate fires ⇒ **0 results** even though FTS
// found 2 hits and the right answer IS IN the store. So on a freshly installed machine recall is mute for EVERY query —
// the worst kind of failure because it looks exactly like "the store has nothing".
//
// ⚠ This floor is a CAUTIOUS CHOICE, **not calibrated**: the 150…278k vector range has never been measured, so the number
// below only guarantees the safe side (better not to block than to block wrongly — the same direction as fail-open, constitution article 9).
// To tighten it properly, measure topDist against store size on a LABELLED corpus, and only then lower the floor.
const ABSTAIN_MIN_VECTORS = Number(process.env.ZEMORY_ABSTAIN_MIN_VECTORS) || 10_000;

/**
 * The "don't know" gate — **ON BY DEFAULT since 2026-08-24 (user settled)**; turn off with `ZEMORY_ABSTAIN=0`.
 *
 * The road to default went through EXACTLY the constitution article 12 door: the two measurement debts of `plan/17 §4.1/§4.2` (HELD-OUT
 * negative set → 20 cases · `keyword` label class → 23 labels) were paid, then the new config PASSED the acceptance gate
 * of that same plan — blocks **7/8 old negative cases · 17/20 held-out (85%)** · **loses 0 results currently in the
 * top-10**. The user settled turning it on after hearing the remaining risk too (see `plan/17 §1.3b`).
 *
 * ⚠ Risk DECLARED when settling, so a later session knows where to look if someone reports "can't find it":
 * the gate scores by VECTOR DISTANCE, so in principle a keyword-style query that FTS can find
 * but the vector scores far could still be blocked. Measured on 23 `keyword` labels: 3 queries exceed the threshold and
 * all 3 ARE already missing (ranks 0 · 0 · 33) ⇒ nothing lost yet, but 23 labels is THIN evidence for
 * that class alone. If a real counter-case appears, the way back is an environment variable, not a patch.
 */
export function abstainEnabled(force?: boolean): boolean {
  if (force !== undefined) return force;
  const v = process.env.ZEMORY_ABSTAIN?.trim().toLowerCase();
  if (v === "0" || v === "false" || v === "off") return false;
  if (v === "1" || v === "true" || v === "on") return true;
  return true; // ON by default (user settled 2026-08-24)
}

/**
 * Whether to say "the store has nothing close enough": the nearest vector hit is still FARTHER than the threshold.
 *
 * 🔴 THREE extra conditions were REJECTED by measurement — written down so nobody rebuilds them:
 *   · *"AND lane empty"* — the AND lane is **never empty**: it returns 1–3 candidates even for the query
 *     "a family recipe for Nam Dinh beef pho" (asked in Vietnamese). The door never opens.
 *   · *"query carries no rare word"* — OPPOSITE SIGN: negative cases carry RARER words than positive ones (`minDF`
 *     median 19 vs 213), because off-topic questions contain vocabulary the store almost does not have.
 *   · *"margin"* and *"agreement between lanes"* — see the note block right above: margin LOWERS
 *     the blocking rate, agreement adds exactly zero.
 *
 * Exactly ONE signal remains, and it is the simplest: the absolute distance.
 */
export function shouldAbstain(
  topDist: number | undefined,
  _margin: number | undefined,
  force?: boolean,
  indexSize?: number,
): boolean {
  if (!abstainEnabled(force)) return false;
  // Store not dense enough ⇒ do NOT block, however far the distance (see ABSTAIN_MIN_VECTORS).
  if (indexSize !== undefined && indexSize < ABSTAIN_MIN_VECTORS) return false;
  if (topDist === undefined) return false; // no measurement ⇒ do NOT block (constitution article 9)
  return topDist > ABSTAIN_DIST;
}

function cosine(a: Float32Array, b: Float32Array): number {
  let s = 0;
  for (let i = 0; i < a.length; i++) s += a[i] * b[i];
  return s; // vectors in the index are unit-normalised ⇒ the dot product IS the cosine
}

/**
 * Collapse hits with near-duplicate content: the cluster representative (highest-ranked hit) goes first, duplicates
 * are **MOVED DOWN BEHIND** rather than removed — the same doctrine as `demoteToolOutput`.
 *
 * 🔴 Why MOVE DOWN rather than DELETE (lesson measured 2026-08-08, fixing my own first version):
 * the first version deleted duplicates and kept only the representative. Measured on the real store it made recall **WORSE**
 * (`@40` 64% → 41%): when a near-duplicate ranked HIGHER than the message being sought, the sought message was removed
 * from the results entirely. My offline test did not see that because it scored by "at which position the answer's
 * cluster sits" — i.e. it gave a cluster credit even when what was RETURNED was another message. Moving
 * down keeps the top clean while losing nothing: `@40` unchanged, `similar` says there are duplicates.
 */
function collapseHits(hits: SearchHit[], dbPath: string | undefined, limit: number): SearchHit[] {
  if (hits.length < 2) return hits.slice(0, limit);
  const vecs = vectorsByRowid(
    hits.map((h) => h.id),
    dbPath ?? currentMemoryDb(),
  );
  const reps: { hit: SearchHit; vec: Float32Array | undefined }[] = [];
  const dupes: SearchHit[] = [];
  for (const h of hits) {
    const v = vecs.get(h.id);
    let joined = false;
    if (v) {
      for (const r of reps) {
        if (r.vec && cosine(v, r.vec) >= COLLAPSE_SIM) {
          r.hit.similar = (r.hit.similar ?? 0) + 1;
          // With IDs so the exact copy needed can be opened with one `memory_show`, no searching the whole store again.
          if ((r.hit.similarIds ??= []).length < SIMILAR_IDS_CAP) r.hit.similarIds.push(h.id);
          dupes.push({ ...h });
          joined = true;
          break;
        }
      }
    }
    if (!joined) reps.push({ hit: { ...h }, vec: v });
  }
  return [...reps.map((r) => r.hit), ...dupes].slice(0, limit);
}

/** Hydrate fused rowids → hits: scope filter + per-session cap + snippet. */
function hydrate(
  db: MemoryDB,
  ranked: Iterable<{ rowid: number; s: number }>,
  terms: string[],
  opts: SearchOptions,
): SearchHit[] {
  const limit = opts.limit ?? DEFAULT_SEARCH_LIMIT;
  const perSession = opts.perSession ?? 2;
  const getRow = db.prepare(
    `SELECT m.id, m.session_id, m.role, m.content, m.timestamp, s.source, s.origin, s.host, s.project_root
     FROM messages m JOIN sessions s ON s.id = m.session_id WHERE m.id = ?`,
  );
  const wantProject = !opts.all && opts.project ? norm(opts.project) : null;
  // Looked up through `attachment_link` (the FULL message↔attachment mapping), NOT through `attachment.message_id`
  // — that column only keeps the first message carrying that content because of sha256 dedup. `message_id` is the leading
  // column of the PRIMARY KEY so this lookup goes straight into the index.
  const hasAtt = opts.hasAttachment
    ? db.prepare("SELECT 1 FROM attachment_link WHERE message_id = ? LIMIT 1")
    : null;
  const excludeLanes = opts.excludeLanes ?? getScopeExclude();
  const perSessionCount = new Map<string, number>();
  const hits: SearchHit[] = [];
  for (const { rowid, s } of ranked) {
    const row = getRow.get(rowid) as
      | { id: number; session_id: string; role: string; content: string; timestamp: string | null; source: string; origin: string | null; host: string | null; project_root: string | null }
      | undefined;
    if (!row) continue;
    if (wantProject && norm(row.project_root ?? "") !== wantProject) continue;
    if (opts.source && row.source !== opts.source) continue;
    if (opts.origin && (row.origin ?? "local") !== opts.origin) continue;
    if (opts.role && !roleMatches(row.role, row.content, opts.role)) continue;
    // Scoped recall: drop lanes the user excluded (still in the DB, just hidden).
    if (excludeLanes.length && isExcluded({ origin: row.origin ?? "local", host: row.host, source: row.source }, excludeLanes)) continue;
    if (opts.sinceMs && !(Date.parse(row.timestamp ?? "") >= opts.sinceMs)) continue;
    if (hasAtt && !hasAtt.get(row.id)) continue;
    const used = perSessionCount.get(row.session_id) ?? 0;
    if (used >= perSession) continue;
    perSessionCount.set(row.session_id, used + 1);
    hits.push({
      id: row.id,
      sessionId: row.session_id,
      source: row.source,
      origin: row.origin ?? "local",
      project: row.project_root ?? "(unknown)",
      role: row.role,
      timestamp: row.timestamp,
      score: s,
      snippet: opts.typed ? "" : makeSnippet(row.content, terms),
    });
    if (hits.length >= limit) break;
  }
  // ONE lookup for the WHOLE list, and FAIL-OPEN (constitution article 9): the attachment layer is an ADDITION, if it breaks
  // recall must still return text as before. Placed in `finish` because this is the ONLY place hits are built — every path
  // (search · hybrid · multi-query · near-duplicate collapsing) goes through it, rather than patching four places that drift.
  try {
    if (hits.length && !opts.typed) { // a typed line shows its words alone; making the copies to open took up to 2 s
      const byMsg = attachmentsForMessages(hits.map((h) => h.id), { db });
      for (const h of hits) {
        const list = byMsg.get(h.id);
        if (list && list.length) h.attachments = list;
      }
    }
  } catch {
    /* nothing to open, then fine — must NOT break the recall run */
  }
  // NOTE: recall is NOT logged as a token "saving" — its benefit is
  // counterfactual, so claiming a % would be fake.
  return hits;
}

// ── COSINE MIXING (CHEAP rerank — plan 17 §3.1 path ③) ───────────────────────────
// Re-rank candidates by cosine on the STORED vectors then MIX with the RRF order. Measured 2026-08-09 on
// 68 labels: MRR 0.258 → **0.282** · `@1` 18% → 21% · `prose` MRR 0.410 → **0.458** (`@1` 26% →
// 35%) · `tool_result` MRR 0.039 → 0.087. Cost **119 ms/query** — a cross-encoder costs 10–32
// SECONDS and made recall WORSE, so this is the only rerank layer in this repo that is both cheap and a win.
//
// MIX rather than REPLACE: replacing outright with cosine gives MRR 0.276, mixing gives 0.282 — keeping the keyword
// signal has real value.
// ⚠ KNOWN TRADE-OFF: the `keyword` class gets worse (`@1` 25% → 17%) — re-ranking by MEANING is exactly
// what breaks queries where people type the keyword verbatim. Turn off with `ZEMORY_VECMIX=0`.
const VECMIX_POOL = 60;

/** Mix cosine into the ranking: ON by default (a net win on the labelled corpus — constitution article 12). */
export function vecMixEnabled(force?: boolean): boolean {
  if (force !== undefined) return force;
  const v = process.env.ZEMORY_VECMIX?.trim().toLowerCase();
  return !(v === "0" || v === "false" || v === "off");
}

/** RRF between the current order and the cosine-to-query order. Missing vectors ⇒ unchanged (constitution article 9). */
function mixByCosine(hits: SearchHit[], qv: Float32Array | undefined, dbPath: string | undefined): SearchHit[] {
  if (!qv || hits.length < 3) return hits;
  const ids = hits.slice(0, VECMIX_POOL).map((h) => h.id);
  const vecs = vectorsByRowid(ids, dbPath ?? currentMemoryDb());
  if (!vecs.size) return hits;
  // A message without a vector: score -2 ⇒ falls to the bottom of the cosine pass but is NOT removed, because it
  // keeps its rank in the RRF pass and the two passes are added together.
  const byCos = [...ids]
    .map((id) => ({ id, s: vecs.get(id) ? cosine(qv, vecs.get(id) as Float32Array) : -2 }))
    .sort((a, b) => b.s - a.s)
    .map((x) => x.id);
  const score = new Map<number, number>();
  hits.forEach((h, i) => score.set(h.id, (score.get(h.id) ?? 0) + 1 / (RRF_K + i + 1)));
  byCos.forEach((id, i) => score.set(id, (score.get(id) ?? 0) + 1 / (RRF_K + i + 1)));
  const pos = new Map(hits.map((h) => [h.id, h]));
  return [...score.entries()]
    .sort((a, b) => b[1] - a[1])
    .map(([id]) => pos.get(id) as SearchHit)
    .filter(Boolean);
}

/**
 * A letter between machines is part of the session that sent or got it (13/12, the person), and it is: the session's transcript
 * carries its full id (`── mail <id>` when it arrives, `queued <id>` when it is sent) - measured 498 of 508 letters. The copy in
 * its mail thread (`mail-gm.ts`, source `zemory-mail`) is the net for a letter no session printed; a thread hit whose letter id
 * a working session holds is dropped, so recall answers with the session. Fail-open: any error keeps the list as it is.
 */
function dropMailEchoes(db: MemoryDB, ordered: { rowid: number; s: number }[], window: number): { rowid: number; s: number }[] {
  try {
    const head = ordered.slice(0, window).map((o) => o.rowid);
    if (!head.length) return ordered;
    const mail = db.prepare(mailRowsInSql(head.length)).all(...head) as { id: number; uuid: string | null }[];
    if (!mail.length) return ordered;
    const inSession = db.prepare(LETTER_IN_SESSION);
    const drop = new Set(mail.filter((r) => r.uuid && /^[0-9a-f-]{36}$/i.test(r.uuid) && inSession.get(`"${r.uuid}"`)).map((r) => r.id));
    return drop.size ? ordered.filter((o) => !drop.has(o.rowid)) : ordered;
  } catch {
    return ordered;
  }
}

/**
 * Final stage shared by BOTH paths (FTS and hybrid): fetch extra → mix cosine → collapse
 * near-duplicates → cut to `limit`. One single place so the two paths do not drift in order (lesson:
 * `demoteToolOutput` once lived on only one path, and the path left out was the default one).
 *
 * This order is NOT arbitrary: cosine mixing sits exactly where the measurement ran — on the list AFTER
 * tool demotion and recency, not on the raw RRF ranking.
 */
function finish(
  db: MemoryDB,
  orderedIn: { rowid: number; s: number }[],
  terms: string[],
  opts: SearchOptions,
  qv?: Float32Array,
): SearchHit[] {
  const limit = opts.limit ?? DEFAULT_SEARCH_LIMIT;
  const ordered = dropMailEchoes(db, orderedIn, limit * COLLAPSE_OVERFETCH * 2);
  const collapse = collapseEnabled(opts.collapse);
  const mix = vecMixEnabled(opts.vecMix);
  if (!collapse && !mix) return hydrate(db, ordered, terms, opts);
  const wide = hydrate(db, ordered, terms, { ...opts, limit: limit * COLLAPSE_OVERFETCH });
  const mixed = mix ? mixByCosine(wide, qv, opts.dbPath) : wide;
  return collapse ? collapseHits(mixed, opts.dbPath, limit) : mixed.slice(0, limit);
}

/** Run a recall query — FTS5 word + trigram fused with RRF (the always-on baseline). */
export function search(query: string, opts: SearchOptions = {}): SearchHit[] {
  const terms = ftsTerms(query);
  if (!terms.length) return [];
  const db = openMemory(opts.dbPath ?? currentMemoryDb());
  try {
    if (opts.typed) return typedLines(db, query, opts.typed, (rows) => hydrate(db, rows, terms, { limit: 30, ...opts, perSession: Infinity }));
    const scopedProject = sqlScope(opts);
    const ranked = rrf(ftsStreams(db, terms, scopedProject));
    if (!ranked.length) return [];
    const ordered = rankWithRecency(db, demoteToolOutput(db, ranked, opts), opts);
    return finish(db, ordered, terms, opts);
  } finally {
    db.close();
  }
}

/**
 * Hybrid recall setting. Source of truth = the persistent UI toggle
 * (~/.zemory/config.json, default ON). `ZEMORY_HYBRID` env, when set, is an
 * explicit override (1/on or 0/off). Safe to leave on before the vector
 * backfill — searchHybrid fail-opens to FTS when a message has no vector yet.
 */
export function hybridEnabled(): boolean {
  const v = process.env.ZEMORY_HYBRID?.trim().toLowerCase();
  if (v === "0" || v === "false" || v === "off") return false;
  if (v === "1" || v === "true" || v === "on") return true;
  return getHybridSetting();
}

/**
 * Cross-encoder rerank on? Per-call `opts.rerank` wins; else `ZEMORY_RERANK`
 * env override (1/on or 0/off); else the persistent setting (default OFF).
 */
export function rerankEnabled(force?: boolean): boolean {
  if (force !== undefined) return force;
  const v = process.env.ZEMORY_RERANK?.trim().toLowerCase();
  if (v === "0" || v === "false" || v === "off") return false;
  if (v === "1" || v === "true" || v === "on") return true;
  return getRerankSetting();
}

/**
 * Optional rerank stage: rescore the top `RERANK_POOL` fused candidates with a
 * cross-encoder and reorder them, leaving the long tail in RRF order. FAIL-OPEN:
 * if the reranker is unavailable or returns a bad shape, the RRF order is kept.
 */
async function maybeRerank(
  db: MemoryDB,
  ranked: { rowid: number; s: number }[],
  query: string,
  force?: boolean,
): Promise<{ rowid: number; s: number }[]> {
  if (!rerankEnabled(force) || ranked.length < 2) return ranked;
  const pool = ranked.slice(0, RERANK_POOL);
  const getContent = db.prepare("SELECT content FROM messages WHERE id = ?");
  const docs = pool.map(
    (r) => ((getContent.get(r.rowid) as { content: string } | undefined)?.content ?? "").slice(0, RERANK_CHARS),
  );
  const scores = await rerank(query, docs);
  if (!scores || scores.length !== pool.length) return ranked; // fail-open → RRF order
  const reordered = pool
    .map((r, i) => ({ rowid: r.rowid, s: scores[i] }))
    .sort((a, b) => b.s - a.s);
  return [...reordered, ...ranked.slice(RERANK_POOL)];
}

/**
 * Fused recall core: FTS (word+trigram) + an optional semantic vector stream,
 * blended with RRF, then an optional cross-encoder rerank. FAIL-OPEN at every
 * added stage — degrades to exactly `search()` (FTS-only) when vectors and the
 * reranker are unavailable.
 */
async function fusedSearch(query: string, opts: SearchOptions, useVector: boolean): Promise<RecallResult> {
  const terms = ftsTerms(query);
  const probe = useVector ? await vectorProbe(query, { dbPath: opts.dbPath, pool: POOL }) : { ranks: [] };
  const vec = probe.ranks;
  const topDistance = vec.length ? vec[0].dist : undefined;
  // How far the first hit stands out from the group — a signal for the "don't know" gate (see shouldAbstain).
  const spread = vec.length >= 3 ? vec.slice(0, 10) : [];
  const margin = spread.length >= 3 ? (spread[spread.length - 1].dist ?? 0) - (spread[0].dist ?? 0) : undefined;
  if (!terms.length && !vec.length) return { hits: [] };
  const db = openMemory(opts.dbPath ?? currentMemoryDb());
  try {
    const scopedProject = sqlScope(opts);
    const streams = terms.length ? ftsStreams(db, terms, scopedProject) : [];
    if (vec.length) streams.push({ ranks: vec, w: W_VEC });
    let ranked = rrf(streams);
    if (!ranked.length) return { hits: [], topDistance };
    // The "don't know" gate — two tiers. The distance tier scores first (cheap, the number is already there), ONLY when it
    // has crossed the threshold does it go count the index: the everyday search path does not pay this counting cost.
    if (shouldAbstain(topDistance, margin, opts.abstain)) {
      let indexSize = 0; // counting failed ⇒ treat the store as thin ⇒ do NOT block (fail-open, constitution article 9)
      try {
        indexSize = vectorCount(opts.dbPath ?? currentMemoryDb());
      } catch {
        /* index unreadable — better to return results than be mute */
      }
      if (shouldAbstain(topDistance, margin, opts.abstain, indexSize)) {
        return { hits: [], abstained: true, topDistance };
      }
    }
    ranked = await maybeRerank(db, ranked, query, opts.rerank);
    // AFTER rerank, BEFORE recency — the same position as in search() so both paths give the same
    // order. Leaving it out here leaves out the MAIN path: hybrid is on by default, the UI goes this way.
    // `vec.length > 0`, NOT `useVector`: when the vector fails open and returns empty this lane really
    // is pure FTS and must bear FTS's strong penalty.
    ranked = demoteToolOutput(db, ranked, opts, vec.length > 0);
    ranked = rankWithRecency(db, ranked, opts);
    return { hits: finish(db, ranked, terms, opts, probe.qv), topDistance };
  } finally {
    db.close();
  }
}

/**
 * Recall results WITH THE REASON — any surface that must tell *"nothing found"* from *"found some but
 * not close enough so I won't return them"* calls this path (plan 17 §1.3). Returning empty silently
 * is exactly what makes the reader think the store is empty.
 */
export interface RecallResult {
  hits: SearchHit[];
  /** The "don't know" gate fired: there are candidates but none is close enough. */
  abstained?: boolean;
  /** Cosine distance of the nearest vector hit — a number for the person/agent to judge. */
  topDistance?: number;
}

/** Recall entry point used by the surfaces: hybrid when enabled, else FTS-only. */
export async function recall(query: string, opts: SearchOptions = {}): Promise<SearchHit[]> {
  return (await fusedSearch(query, opts, hybridEnabled())).hits;
}

/** Like `recall()` but also says why it is empty (used by CLI/MCP). */
export async function recallChecked(query: string, opts: SearchOptions = {}): Promise<RecallResult> {
  return fusedSearch(query, opts, hybridEnabled());
}

/**
 * Hybrid recall — FTS (word+trigram) + a semantic vector stream, fused with RRF,
 * plus the optional cross-encoder rerank. FAIL-OPEN: if the query can't be
 * embedded or no vectors exist, the vector stream is empty and this degrades to
 * FTS-only. Vector/rerank are additive, never a replacement.
 */
export async function searchHybrid(query: string, opts: SearchOptions = {}): Promise<SearchHit[]> {
  return (await fusedSearch(query, opts, true)).hits;
}

/**
 * Like `searchHybrid` but WITH THE REASON for empty. Any surface that prints results for a reader must use this
 * path: *"found nothing"* and *"there are candidates but none close enough so I won't return them"* are
 * two different facts, and merging them into one "no matches" sentence lets the surface lie — exactly what
 * `02_RULES` forbids (the surface DIES WITH its backend / no empty shell).
 */
export async function searchHybridChecked(query: string, opts: SearchOptions = {}): Promise<RecallResult> {
  return fusedSearch(query, opts, true);
}

/**
 * MULTI-QUERY: one question, several phrasings, merged by RRF (plan 17 §1.1).
 *
 * Why: measured 2026-08-08 on a 56-label corpus — asking the same thing THREE ways raised
 * `@10` 39% → 50% and `@40` 45% → 64%; the `prose` class alone `@40` **68% → 94%**. So the
 * "pool ceiling" once diagnosed as a bottleneck in the EMBEDDING layer (the reason for dropping 43 hours of building 768 dimensions) is
 * mostly a limit of ONE phrasing, not of the model.
 *
 * WHO generates the variants? **THE CALLING AGENT** — constitution article 6② (its session's tokens; the zemory core does not
 * generate text). Here it only merges, purely deterministic.
 *
 * Merged at the FINAL LIST layer, not the stream layer: that is exactly where the measurement ran, so
 * the numbers and the code talk about the same thing. One query ⇒ goes straight to `recall()`, behaviour as before.
 */
export async function searchMulti(queries: string[], opts: SearchOptions = {}): Promise<SearchHit[]> {
  const qs = queries.map((q) => q.trim()).filter(Boolean);
  if (!qs.length) return [];
  if (qs.length === 1) return recall(qs[0], opts);
  const limit = opts.limit ?? DEFAULT_SEARCH_LIMIT;
  // Each run fetches EXTRA and does NOT collapse: collapsing must happen AFTER merging, because near-duplicates of
  // each other are usually pulled in by DIFFERENT phrasings — collapsing early in each list means each list
  // sees only part of the cluster. This is also exactly where the test measured (collapsing on the fused list).
  const sub = { ...opts, collapse: false, limit: limit * COLLAPSE_OVERFETCH };
  const lists: SearchHit[][] = [];
  // Sequential on purpose: each query is embedded once through the SAME ONNX session; running in parallel
  // is two runs stepping on each other on the same CPU (bench↔embed lesson 2026-08-07).
  for (const q of qs) lists.push(await recall(q, sub));
  const fused = fuseHitLists(lists, limit * COLLAPSE_OVERFETCH);
  return collapseEnabled(opts.collapse) ? collapseHits(fused, opts.dbPath, limit) : fused.slice(0, limit);
}

/** RRF over several finished hit lists; keeps the metadata of the first appearance. */
function fuseHitLists(lists: SearchHit[][], limit: number): SearchHit[] {
  const score = new Map<number, number>();
  const meta = new Map<number, SearchHit>();
  for (const hits of lists) {
    hits.forEach((h, i) => {
      score.set(h.id, (score.get(h.id) ?? 0) + 1 / (RRF_K + i + 1));
      if (!meta.has(h.id)) meta.set(h.id, h);
    });
  }
  return [...score.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, limit)
    .map(([id, s]) => ({ ...(meta.get(id) as SearchHit), score: s }));
}

/** Progressive disclosure: fetch one message's full content + context. */
export function getMessage(id: number, dbPath: string = currentMemoryDb()) {
  const db = openMemory(dbPath);
  try {
    const row = db
      .prepare(
        `SELECT m.id, m.session_id, m.role, m.content, m.tool_name, m.timestamp, s.source, s.project_root, s.title
         FROM messages m JOIN sessions s ON s.id = m.session_id WHERE m.id = ?`,
      )
      .get(id) as { session_id: string; title: string | null } | undefined;
    return (row ? { ...row, title: displayTitle(db, row.session_id, row.title) } : row) as unknown;
  } finally {
    db.close();
  }
}

export interface ContextMessage {
  id: number;
  /** the id the message has in its own record (a whole thread carries it) */
  uuid?: string | null;
  role: string;
  content: string;
  timestamp: string | null;
  isHit: boolean;
}

export interface MessageContext {
  sessionId: string;
  source: string;
  project: string;
  title: string | null;
  messages: ContextMessage[];
  /** Set when a giant session got cut at the thread cap (not the full transcript). */
  truncated?: boolean;
}

/** A hit in its conversation: the message plus `window` neighbours each side. */
export function getMessageContext(
  id: number,
  window = 3,
  dbPath: string = currentMemoryDb(),
): MessageContext | null {
  const db = openMemory(dbPath);
  try {
    const target = db
      .prepare(
        `SELECT m.id, m.session_id, m.role, m.content, m.timestamp, s.source, s.project_root, s.title
         FROM messages m JOIN sessions s ON s.id = m.session_id WHERE m.id = ?`,
      )
      .get(id) as
      | {
          id: number;
          session_id: string;
          role: string;
          content: string;
          timestamp: string | null;
          source: string;
          project_root: string | null;
          title: string | null;
        }
      | undefined;
    if (!target) return null;
    const neighbour = (cmp: string, order: string) =>
      db
        .prepare(
          `SELECT id, role, content, timestamp FROM messages
           WHERE session_id = ? AND id ${cmp} ? ORDER BY id ${order} LIMIT ?`,
        )
        .all(target.session_id, id, window) as ContextMessage[];
    const before = neighbour("<", "DESC").reverse();
    const after = neighbour(">", "ASC");
    const messages: ContextMessage[] = [
      ...before.map((m) => ({ ...m, isHit: false })),
      { id: target.id, role: target.role, content: target.content, timestamp: target.timestamp, isHit: true },
      ...after.map((m) => ({ ...m, isHit: false })),
    ];
    return {
      sessionId: target.session_id,
      source: target.source,
      project: target.project_root ?? "(unknown)",
      title: displayTitle(db, target.session_id, target.title),
      messages,
    };
  } finally {
    db.close();
  }
}

/** Safety cap for the full-thread dialog — a UI answer, not a hard truth; the
 *  result says `truncated` when it kicked in so callers can show that. */
const THREAD_CAP = 5000;

/** The ENTIRE session transcript (all messages, ordered) for the full-thread dialog, or the `part` of it a page asks for. */
export function getSessionThread(sessionId: string, dbPath: string = currentMemoryDb(), part?: TalkPart): (MessageContext & TalkRows & { host?: string }) | null {
  if (!sessionId) return null;
  const db = openMemory(dbPath);
  try {
    const s = db.prepare(TALK_HEAD).get(sessionId) as { source: string; project_root: string | null; title: string | null; host: string | null } | undefined;
    if (!s) return null;
    return {
      sessionId,
      source: s.source,
      host: s.host ?? undefined,
      project: s.project_root ?? "(unknown)",
      title: displayTitle(db, sessionId, s.title),
      ...talkRows(db, sessionId, THREAD_CAP, part),
    };
  } finally {
    db.close();
  }
}

const SNIP = 90;
/** Max chars a single hit's snippet spans (a ±SNIP window around the match). */
export const SNIPPET_MAX_CHARS = SNIP * 2;

// A window around the first matching term (so the hit, not the head, shows).
function makeSnippet(content: string, terms: string[]): string {
  const flat = content.replace(/\s+/g, " ").trim();
  const low = flat.toLowerCase();
  let at = -1;
  for (const t of terms) {
    const i = low.indexOf(t);
    if (i >= 0 && (at < 0 || i < at)) at = i;
  }
  if (at < 0) return flat.slice(0, SNIP * 2) + (flat.length > SNIP * 2 ? "…" : "");
  const start = Math.max(0, at - SNIP);
  const end = Math.min(flat.length, at + SNIP);
  return (start > 0 ? "…" : "") + flat.slice(start, end) + (end < flat.length ? "…" : "");
}
