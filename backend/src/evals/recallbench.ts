// Recall bench on the REAL STORE — the gate for answering "which layer deserves to be on by default" with evidence.
//
// Why it is needed even though `ragbench` exists: ragbench's corpus is **8 documents** on unrelated topics (cakes
// · cats · mountain climbing) with 1 correct answer per query. Hybrid scoring 8/8 there is a given,
// and **rerank has nothing left to prove** — the rerank pool is 40 while the whole corpus only
// has 8 docs. Measuring on a saturated corpus and concluding "rerank does not win" is a method error; this
// is what nearly led to the decision to turn rerank off (withdrawn 2026-08-03).
//
// This corpus differs on exactly three decisive points:
//   · DOCUMENTS = the whole real store (~198k messages) ⇒ only then does a pool of 40 mean anything;
//   · natural DISTRACTORS CLOSE to the topic (messages from the same repo, same period) ⇒ exactly where rerank earns its keep;
//   · QUERIES are paraphrased, deliberately avoiding keyword overlap ⇒ exactly where FTS loses.
//
// Labels are anchored by `(session_id, uuid)` — stable across re-ingest, and they do NOT carry message content into git
// (constitution article 7). A machine without that exact store makes the bench report missing labels rather than pretend to have results.

import { type MemoryDB, currentMemoryDb, openMemory } from "../memory/db.js";
import { type SearchHit, search, searchHybrid } from "../memory/search.js";
import { corpusByKind, type LabeledQuery, NEGATIVE_CORPUS, NEGATIVE_HOLDOUT, RECALL_CORPUS } from "./recall-corpus.js";
import { vectorsByRowid } from "../memory/vectors.js";
import { Q } from "../memory/store/queries.js";

export type { LabeledQuery };

export interface LaneResult {
  lane: string;
  /** Number of queries that find the RIGHT target message in the top-k. */
  hit1: number;
  hit3: number;
  hit10: number;
  /**
   * POOL CEILING — whether the answer IS IN the pool that rerank is allowed to reorder.
   *
   * Why this is the most important number, and why it was missing before (checked industry standards
   * 2026-08-03): every RAG guide says **the RETRIEVE layer must optimise RECALL, rerank is the
   * PRECISION layer** — retrieve 3–5x too many then let rerank filter down. If `hit40 ≈ hit10` the answer
   * **is not in the pool**, and no rerank model can save it: it is just reshuffling a
   * pile of wrong answers. The bottleneck then is in the RETRIEVE layer, not the RANK layer.
   * I fumbled through three rounds of rerank parameters before asking this question — that was the wrong order.
   */
  hit40: number;
  /** Mean Reciprocal Rank — a more sensitive measure than recall@k when comparing two close layers. */
  mrr: number;
  msAvg: number;
  /** Rank of the target message for each query (0 = not found in the top-N). */
  ranks: number[];
  /**
   * SECOND MEASURE — "EQUIVALENT": a hit when the returned message IS the answer **or** nearly identical in content
   * to it (cosine ≥ `EQUIV_SIM` on vectors ALREADY PRESENT, 0 model calls).
   *
   * 🔴 Why it is MANDATORY (measured 2026-08-09, after 8 hypotheses in a row all failed
   * in THE SAME direction): this store discusses the same thing over and over across sessions, so when recall returns
   * an **equivalent message from another session**, the single-uuid-label measure counts it as a MISS. Inspecting 6 cases
   * of "answer dropped": **4/6 of the usurpers were near-identical in content (≥0.80), 0/6 off-topic**. The industry standard
   * (Natural Questions) counts a hit when ANY passage contains the answer — i.e. the old measure was wrongly penalising
   * exactly what the system does well, and it made me REJECT changes worth shipping.
   *
   * KEEP BOTH, do not replace: strict answers *"does it return exactly what was marked"*, equivalent
   * answers *"does the user get the answer"*. Two different questions; mixing them up leads to wrong
   * decisions — that is exactly the mistake made throughout the 8 trials.
   */
  equiv?: { hit1: number; hit3: number; hit10: number; hit40: number; mrr: number };
  /**
   * The same measurements, SPLIT BY query CLASS (`prose` · `tool_use` · `tool_result`).
   *
   * Why the combined number is not enough (measured store composition 2026-08-07): the three classes are searched by
   * ENTIRELY DIFFERENT paths — `prose` has both vector and trigram, `tool_result` has vector but
   * no trigram, `tool_use` only has FTS word. Folded into one ratio, one class collapsing
   * completely can still be dressed up by another class, and we lose exactly what we need to decide
   * "is it worth embedding more / cutting some class" (constitution article 15: cutting or adding must both be measured first).
   */
  byKind: Record<string, KindStat>;
}

export interface KindStat {
  n: number;
  hit1: number;
  hit3: number;
  hit10: number;
  hit40: number;
  mrr: number;
}

export interface RecallBenchResult {
  corpus: number;
  resolved: number;
  missing: number;
  lanes: LaneResult[];
  /** Per class: `have` = labels RESOLVABLE on this store / `total` = labels in the corpus.
   *
   *  Why it must be split (an audit hole 2026-08-07 let one round slip through): `missing` is a COMBINED count, while
   *  the per-class table only counts resolvable labels — so a class that lost nearly all its labels (run on
   *  another machine, another store) still prints a recall ratio that looks complete, or vanishes from
   *  the table without anyone noticing. A ratio over 2/14 questions CANNOT be compared with a ratio over 14/14,
   *  and that is exactly the kind of wrong figure that raises no error. */
  coverage: Record<string, { have: number; total: number }>;
  /** The FLIP side: does the system make things up. Measured on `NEGATIVE_CORPUS` — questions the store certainly has no
   *  answer to. Without this half every change that widens the pool "improves", because the measure only
   *  measures one direction (a hole measured 2026-08-08, right after adding the OR stream). */
  negative?: NegativeResult;
}

export interface NegativeResult {
  n: number;
  /** Number of questions where the system returns EMPTY — the ideal behaviour for a question with no answer. */
  empty: number;
  /** Average number of results returned when the store has NOTHING to return. Lower is better. */
  hitsAvg: number;
  /** RRF score of the top result, averaged. Compared with the positive case to tell whether the system is "confidently wrong". */
  topScoreAvg: number;
}

/** The corpus is a TS module (not .json) so `tsc` ships it with `dist` — this repo has no
 *  asset copy step, and a fixture read from `backend/src/` would die when installed via npm. */
function loadCorpus(): LabeledQuery[] {
  return RECALL_CORPUS;
}

/** Label (session,uuid) → current id in this DB. Not found ⇒ null (counted in `missing`). */
function resolveGold(db: MemoryDB, q: LabeledQuery): number | null {
  const row = db.prepare(Q.messageIdByUuid).get(q.session, q.uuid) as
    | { id: number }
    | undefined;
  return row?.id ?? null;
}

const rankOf = (hits: SearchHit[], gold: number): number => {
  const i = hits.findIndex((h) => h.id === gold);
  return i < 0 ? 0 : i + 1;
};

/** "Same content" threshold for the EQUIVALENT measure. Measured 2026-08-09: the messages usurping the answer sit
 *  at 0.757–0.889; 0.85 demands a CLEAR resemblance, not just the same topic. Adjustable from outside
 *  because it is a MEASUREMENT parameter — not a behaviour constant. */
const EQUIV_SIM = Number(process.env.ZEMORY_EQUIV_SIM) || 0.85;

const cosine = (a: Float32Array, b: Float32Array): number => {
  let s = 0;
  for (let i = 0; i < a.length; i++) s += a[i] * b[i];
  return s; // vectors in the index are already unit-normalized
};

/**
 * Rank by the EQUIVALENT measure: the first position where the returned message IS the answer or nearly identical to it.
 * Missing vectors (the `tool_use` class has no vectors at all) ⇒ falls back to exactly the strict measure, does NOT invent
 * a score for a class that cannot be measured (constitution article 12).
 */
const rankEquivOf = (hits: SearchHit[], gold: number): number => {
  const strict = rankOf(hits, gold);
  if (strict === 1 || !hits.length) return strict;
  const vecs = vectorsByRowid([gold, ...hits.map((h) => h.id)]);
  const gv = vecs.get(gold);
  if (!gv) return strict;
  for (let i = 0; i < hits.length; i++) {
    if (hits[i].id === gold) return i + 1;
    const v = vecs.get(hits[i].id);
    if (v && cosine(gv, v) >= EQUIV_SIM) return i + 1;
  }
  return 0;
};

export interface RecallBenchOptions {
  /** Run only the first N queries (a quick run when trying things). */
  limit?: number;
  /** Drop the rerank lane (it is dozens of times slower). */
  skipRerank?: boolean;
  /** Drop the NEGATIVE half. Use only when deliberately wanting just the recall number — NOT dropped by default, because
   *  without it every change that widens the pool looks like a pure improvement. */
  skipNegative?: boolean;
  topN?: number;
}

export async function runRecallBench(opts: RecallBenchOptions = {}): Promise<RecallBenchResult> {
  // 40, not 10: we must see the WHOLE rerank pool to measure the ceiling (hit40). The @1/@3/@10 figures
  // are still correct because they filter by rank, not by the number of results returned.
  const topN = opts.topN ?? 40;
  const all = loadCorpus();
  const corpus = opts.limit ? all.slice(0, opts.limit) : all;
  const db = openMemory(currentMemoryDb());
  const items: { q: LabeledQuery; gold: number }[] = [];
  let missing = 0;
  try {
    for (const q of corpus) {
      const gold = resolveGold(db, q);
      if (gold === null) missing++;
      else items.push({ q, gold });
    }
  } finally {
    db.close();
  }

  const lanes: LaneResult[] = [];
  const run = async (lane: string, fn: (q: string) => Promise<SearchHit[]> | SearchHit[]) => {
    const ranks: number[] = [];
    const eqRanks: number[] = [];
    let ms = 0;
    for (const it of items) {
      const t = Date.now();
      const hits = await fn(it.q.q);
      ms += Date.now() - t; // measured BEFORE scoring: the equivalent measure looks up vectors so it costs extra,
      ranks.push(rankOf(hits, it.gold)); //   and that is the cost of the MEASUREMENT, not of recall.
      eqRanks.push(rankEquivOf(hits, it.gold));
    }
    const hitAt = (k: number) => ranks.filter((r) => r > 0 && r <= k).length;
    const eqAt = (k: number) => eqRanks.filter((r) => r > 0 && r <= k).length;
    // Split by class: goes over the SAME ranks array so no query is re-run — just another way
    // of reading the same measurements, no added cost and it cannot drift from the combined number.
    const byKind: Record<string, KindStat> = {};
    items.forEach((it, i) => {
      const k = it.q.kind ?? "prose";
      const s = (byKind[k] ??= { n: 0, hit1: 0, hit3: 0, hit10: 0, hit40: 0, mrr: 0 });
      const r = ranks[i];
      s.n++;
      if (r > 0 && r <= 1) s.hit1++;
      if (r > 0 && r <= 3) s.hit3++;
      if (r > 0 && r <= 10) s.hit10++;
      if (r > 0 && r <= 40) s.hit40++;
      s.mrr += r > 0 ? 1 / r : 0;
    });
    for (const s of Object.values(byKind)) s.mrr = s.mrr / (s.n || 1);
    lanes.push({
      lane,
      hit1: hitAt(1),
      hit3: hitAt(3),
      hit10: hitAt(10),
      hit40: hitAt(40),
      mrr: ranks.reduce((s, r) => s + (r > 0 ? 1 / r : 0), 0) / (items.length || 1),
      msAvg: Math.round(ms / (items.length || 1)),
      ranks,
      equiv: {
        hit1: eqAt(1),
        hit3: eqAt(3),
        hit10: eqAt(10),
        hit40: eqAt(40),
        mrr: eqRanks.reduce((s, r) => s + (r > 0 ? 1 / r : 0), 0) / (items.length || 1),
      },
      byKind,
    });
  };

  await run("fts", (q) => search(q, { limit: topN, all: true }));
  await run("hybrid", (q) => searchHybrid(q, { limit: topN, all: true, rerank: false }));
  if (!opts.skipRerank) await run("hybrid+rerank", (q) => searchHybrid(q, { limit: topN, all: true, rerank: true }));

  // Label coverage per class — `corpusByKind()` is the source of "how many in total", `items` is
  // "how many resolve on THIS store".
  const coverage: Record<string, { have: number; total: number }> = {};
  for (const [kind, list] of corpusByKind()) coverage[kind] = { have: 0, total: list.length };
  for (const it of items) {
    const k = it.q.kind ?? "prose";
    (coverage[k] ??= { have: 0, total: 0 }).have++;
  }
  // The FLIP side — runs on the same `hybrid` path (recall's default path), because that is what
  // real users touch. Measures three complementary figures: does it return empty · how many does it return ·
  // what is the top score (only compared with the positive case do we know how "confidently wrong" the system is).
  // RUNS BOTH negative sets: the old set (already used to tune the "don't know" gate threshold) and the HELD-OUT set
  // (never involved in picking parameters). The previous version only ran the old set, so the official measure ran on
  // exactly the data that had been fitted — always scoring nicely. Measured 2026-08-09 the difference is
  // REAL: the old set's nearest negative case sat at 0.844 while the held-out set dropped to 0.806, and that very number
  // made the gate's "perfect separation" evaporate.
  let negative: NegativeResult | undefined;
  const negAll = [...NEGATIVE_CORPUS, ...NEGATIVE_HOLDOUT];
  if (!opts.skipNegative && negAll.length) {
    let empty = 0, hits = 0, score = 0;
    for (const nq of negAll) {
      const r = await searchHybrid(nq.q, { limit: topN, all: true, rerank: false });
      if (!r.length) empty++;
      hits += r.length;
      score += r[0]?.score ?? 0;
    }
    negative = {
      n: negAll.length,
      empty,
      hitsAvg: hits / negAll.length,
      topScoreAvg: score / negAll.length,
    };
  }
  return { corpus: corpus.length, resolved: items.length, missing, lanes, coverage, negative };
}

export function formatRecallBench(r: RecallBenchResult): string[] {
  const out: string[] = [];
  out.push(`zemory recall bench — ${r.resolved}/${r.corpus} labelled queries resolved${r.missing ? ` (${r.missing} missing: this store does not hold the target message)` : ""}`);
  if (!r.resolved) {
    out.push("  No label could be resolved on this store - the bench concludes NOTHING (do not read it as 'clean').");
    return out;
  }
  const pct = (n: number) => `${((100 * n) / r.resolved).toFixed(0)}%`;
  out.push(
    `  ${"lane".padEnd(16)} ${"recall@1".padStart(9)} ${"@3".padStart(6)} ${"@10".padStart(6)} ${"@40".padStart(6)} ${"MRR".padStart(7)} ${"ms/query".padStart(12)}`,
  );
  for (const l of r.lanes) {
    out.push(
      `  ${l.lane.padEnd(16)} ${pct(l.hit1).padStart(9)} ${pct(l.hit3).padStart(6)} ${pct(l.hit10).padStart(6)} ${pct(l.hit40).padStart(6)} ${l.mrr.toFixed(3).padStart(7)} ${String(l.msAvg).padStart(12)}`,
    );
    // The EQUIVALENT line prints right under the strict line, same columns — so no one reads one measure and
    // takes it for the whole truth. The gap between the two lines IS EXACTLY the part the strict measure wrongly
    // penalises because the store has many near-duplicates (measured 2026-08-09: 4/6 usurpers were near-duplicates).
    if (l.equiv) {
      const e = l.equiv;
      out.push(
        `  ${"  ↳ equivalent".padEnd(16)} ${pct(e.hit1).padStart(9)} ${pct(e.hit3).padStart(6)} ${pct(e.hit10).padStart(6)} ${pct(e.hit40).padStart(6)} ${e.mrr.toFixed(3).padStart(7)}`,
      );
    }
  }
  out.push(
    `  (the "equivalent" line: a hit when the returned message IS the answer OR nearly the same text, ≥ ${EQUIV_SIM} -` +
      ` the industry rule "any passage that holds the answer". A class without vectors falls back to the strict measure.)`,
  );
  // `@40` is the CEILING: whether the answer is in the pool rerank is allowed to reorder. `@40 ≈ @10` ⇒ bottleneck
  // in the RETRIEVE layer, rerank has nothing to save. `@40` clearly higher ⇒ the answer is in the pool but ranked
  // low, only then does rerank stand a chance.
  // PER-CLASS TABLE — what the combined number hides. Printed only for `hybrid` (the default recall path);
  // to compare other lanes read `byKind` in the JSON result.
  // The print condition looks at CORPUS COVERAGE, not results: the first version used
  // `Object.keys(hyb.byKind).length > 1` — meaning exactly when one class lost all its labels (only
  // one class left with results) the whole table vanished, hiding the very thing to report. A test caught this case.
  const hyb = r.lanes.find((l) => l.lane === "hybrid");
  if (hyb && Object.keys(r.coverage ?? {}).length > 1) {
    out.push("");
    out.push(`  hybrid by CLASS (each class is searched another way - do NOT compare one class with another):`);
    out.push(`  ${"class".padEnd(16)} ${"n".padStart(4)} ${"@1".padStart(6)} ${"@3".padStart(6)} ${"@10".padStart(6)} ${"@40".padStart(6)} ${"MRR".padStart(7)}`);
    // Notes follow the index POLICY in force (migration v21), not the measured
    // state of each store — a store may still have messages not yet embedded.
    // ⚠ The old line `tool_use: "CHỈ FTS word"` was WRONG for a while: measured 2026-08-12,
    // 77.6% of tool_use messages were still in trigram (because `salvage` ran 'rebuild'), i.e. that class
    // already had two streams while this table still printed "ONLY" — and the diagnoses of several later sessions
    // all relied on that line of text. If you fix the label here remember to fix `plan/17 §3c` too.
    const NOTE: Record<string, string> = {
      prose: "word · trigram · vector",
      tool_use: "word · trigram (v21) · vector once embedded",
      tool_result: "word · vector - NO trigram (left out by v21)",
    };
    for (const [kind, s] of Object.entries(hyb.byKind).sort()) {
      const p = (n: number) => `${((100 * n) / (s.n || 1)).toFixed(0)}%`;
      const cov = r.coverage?.[kind];
      // The `n` column prints as `resolved/total` when some labels cannot be resolved: a ratio over 2/14 questions
      // CANNOT be compared with a ratio over 14/14, yet the two look exactly alike.
      const nCol = cov && cov.have !== cov.total ? `${s.n}/${cov.total}` : String(s.n);
      out.push(
        `  ${kind.padEnd(16)} ${nCol.padStart(6)} ${p(s.hit1).padStart(6)} ${p(s.hit3).padStart(6)} ${p(s.hit10).padStart(6)} ${p(s.hit40).padStart(6)} ${s.mrr.toFixed(3).padStart(7)}` +
          (NOTE[kind] ? `   ${NOTE[kind]}` : ""),
      );
    }
    // A class that LOST ALL its labels has no row above — it must be said, otherwise it silently disappears.
    const gone = Object.entries(r.coverage ?? {}).filter(([k, c]) => c.have === 0 && c.total > 0 && !hyb.byKind[k]);
    for (const [k, c] of gone) {
      out.push(`  ${k.padEnd(16)} ${`0/${c.total}`.padStart(6)}   — NO label could be resolved on this store ⇒ this class was NOT measured`);
    }
    out.push("");
  }

  // THE FLIP SIDE — printed RIGHT under the recall table, not at the end: the reader must see both directions
  // at once, otherwise they read a recall gain as "better" without knowing the price paid.
  if (r.negative) {
    const g = r.negative;
    out.push("");
    out.push(
      `  NEGATIVE (${g.n} questions this store has NO answer to - measures "does it make things up"):` +
        ` empty ${g.empty}/${g.n} · ${g.hitsAvg.toFixed(1)} results on average · mean top score ${g.topScoreAvg.toFixed(4)}`,
    );
    out.push(
      g.empty === g.n
        ? "  → good: no question got an invented result."
        : `  → ${g.n - g.empty}/${g.n} questions STILL return results with nothing to return. Compare the TOP SCORE with the positive cases:` +
          " nearly equal ⇒ the system is 'confidently wrong', a reader cannot tell real from junk.",
    );
  }

  const hy = r.lanes.find((l) => l.lane === "hybrid");
  if (hy) {
    const room = hy.hit40 - hy.hit10;
    out.push(
      room > 0
        ? `  → hybrid still has ${room}/${r.resolved} answers in the pool but outside the top 10 ⇒ rerank HAS room to improve.`
        : `  → hybrid: @40 == @10 ⇒ NO further answer in the pool. The bottleneck is RETRIEVING, not RANKING - another rerank model would not help.`,
    );
  }
  return out;
}
