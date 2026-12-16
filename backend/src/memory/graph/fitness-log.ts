// Fitness log of the code-graph — a time series, NOT a snapshot.
//
// Why it exists: `graphFitness()` returns pass/fail at one point in time. A lone score
// cannot tell the most important thing — the DIRECTION. Isolated nodes jumping 8%→19% within
// a week is a real regression signal; reading the number 19% alone shows nothing.
// (Cross-reference "Graph Engineering" §VII.D 2026-07-27: track the TREND, do not track
// discrete points.) Constitution article 12 requires real measurement — so there must be a mark to compare against.
//
// Boundary with constitution article 3 (a derived layer can be rebuilt): this table is NOT a derived
// layer. The graph can be rebuilt from code; YESTERDAY's fitness cannot — yesterday's code is
// gone. So this is durable state, lost means really lost, and that is also why
// migration v18 deliberately does not backfill (inventing past numbers = violating constitution article 12).
//
// Where it is written: only when the graph is REALLY REBUILT (the source signature changed), not on every
// read — otherwise opening the graph tab 20 times would spawn 20 identical rows and the chart would lie
// about the pace of code change.

import { resolve } from "node:path";
import { openMemory } from "../db.js";
import type { GraphFitness } from "./graph.js";

export interface FitnessPoint {
  builtAt: string;
  passed: boolean;
  files: number;
  edges: number;
  /** metric → value, flattened so it can be plotted directly (hub_pct, isolated_pct, util_violations…). */
  values: Record<string, number>;
}

/**
 * Record one fitness mark. Fail-open (constitution article 9): every DB error is swallowed — the graph must still
 * be served even when the log cannot be written.
 *
 * Dedup: skip if the newest mark of this project has the SAME source signature. Restarting
 * the daemon rebuilds the graph with an identical signature; that is not a change in the code.
 */
export function recordFitness(
  project: string,
  fitness: GraphFitness,
  opts: { sig: string; builtAt: string; files: number; edges: number },
): void {
  // NORMALISE the key: `D:/Zyro/Tool/Zemory` and `D:\Zyro\Tool\Zemory` are the SAME
  // project, but stored raw they become two separate time series — measured on the very first
  // visual check (curl used "/", the UI used "\\", the card said "no marks yet" though the DB had 2).
  const key = resolve(project);
  try {
    const db = openMemory();
    try {
      const last = db
        .prepare("SELECT sig FROM graph_fitness WHERE project=? ORDER BY built_at DESC LIMIT 1")
        .get(key) as { sig: string | null } | undefined;
      if (last && opts.sig && last.sig === opts.sig) return;
      db.prepare(
        "INSERT INTO graph_fitness (project, built_at, sig, passed, files, edges, metrics) VALUES (?,?,?,?,?,?,?)",
      ).run(
        key,
        opts.builtAt,
        opts.sig || null,
        fitness.passed ? 1 : 0,
        opts.files,
        opts.edges,
        JSON.stringify(fitness.metrics.map((m) => ({ metric: m.metric, value: m.value, threshold: m.threshold, passed: m.passed }))),
      );
    } finally {
      db.close();
    }
  } catch {
    /* the log is a side thing — it must never break serving the graph */
  }
}

/** Read the latest marks oldest → newest (old first) to plot straight along the time axis. */
export function fitnessHistory(project: string, limit = 40): FitnessPoint[] {
  const key = resolve(project); // the same normalisation as recordFitness — otherwise reads do not match writes
  try {
    const db = openMemory();
    try {
      const rows = db
        .prepare("SELECT built_at, passed, files, edges, metrics FROM graph_fitness WHERE project=? ORDER BY built_at DESC LIMIT ?")
        .all(key, limit) as { built_at: string; passed: number; files: number; edges: number; metrics: string }[];
      return rows
        .map((r) => {
          const values: Record<string, number> = {};
          try {
            for (const m of JSON.parse(r.metrics) as { metric: string; value: number }[]) values[m.metric] = m.value;
          } catch {
            /* broken row → still keep the mark, only the metric part is lost */
          }
          return { builtAt: r.built_at, passed: r.passed === 1, files: r.files, edges: r.edges, values };
        })
        .reverse();
    } finally {
      db.close();
    }
  } catch {
    return [];
  }
}
