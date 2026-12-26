// List of test files that LOAD ONNX MODELS (embed / rerank) — kept separate so `test-partition.test.mjs`
// can import it WITHOUT pulling the runner into running (the runner module has side effects on load: spawn + exit).
// Add a file here when the partition gate goes red; the reason for the groups is in `run-tests.mjs`.
export const HEAVY = [
  // loads ONNX models (embed / rerank)
  "embed.test.mjs",
  "embed-profile.test.mjs",
  "ingest-no-uuid-dedup.test.mjs", // embeds through the real model; measured with gate-cage 2026-10-26: ~2 GB peak
  "memory-privacy.test.mjs",
  "rerank.test.mjs",
  "vecship-chunks.test.mjs",
  "vector-write-atomic.test.mjs",
  "vectors.test.mjs",
  // loads tree-sitter WASM grammars for graph — measured 2026-08-27 per file: graph-langs 1,937 MB ·
  // graph-semantic 1,769 · graph 1,154 · graph-cache 1,147 · mcp-graph 770. Two files landing in the same turn in
  // the light group with 2 workers is ~3.7 GB — exactly where the gate hit the 4 GB ceiling even though every case was green.
  "graph.test.mjs",
  "graph-cache.test.mjs",
  "graph-langs.test.mjs",
  "graph-semantic.test.mjs",
  "mcp-graph.test.mjs",
];
/**
 * Files that MATCH the partition gate's "loads heavy runtime" regex but measure as LIGHT (they only mention/import the graph API,
 * they do not load grammars). Measured with a Job Object per file 2026-08-27 — the number is written alongside so the next measurement has a baseline.
 * Adding a file here is a DECISION backed by a measurement, not a place to stuff things so the gate stops being red: over 500 MB ⇒ goes into HEAVY.
 */
export const LIGHT_DESPITE_MATCH = {
  // Measured with gate-cage 2026-12-26: names files under memory/graph/ in its register, reads source as text - no model, no grammar.
  "agent-english.test.mjs": 134,
  "audit-fixes.test.mjs": 129,
  // Measured with gate-cage 2026-12-24: one case saves a two-file graph through getCodeGraph - no tree-sitter.
  "auto-commit.test.mjs": 116,
  // Measured with gate-cage 2026-12-02: buildCodeGraph over small SQL repos, never enrichGraphSymbols - no tree-sitter.
  "graph-sql.test.mjs": 58,
  // Measured with gate-cage 2026-09-02: only imports the `graphFitness`/`isEntryClassFile` API and then scores on
  // a FAKE graph built by hand — does not call `buildCodeGraph`, so it does not load tree-sitter grammars.
  "fitness-entry-class.test.mjs": 47,
  // Measured with gate-cage 2026-10-22: graphFitness over a hand-built graph, two walk orders - no tree-sitter.
  "fitness-order.test.mjs": 55,
  // Measured with gate-cage 2026-10-22: reads the Dockerfile, compose and .dockerignore as text - no model, no graph.
  "docker-runtime.test.mjs": 46,
  // Measured with gate-cage 2026-11-17: names `embedPending` but only while the pause flag is set, so it returns at the gate.
  "embed-pause.test.mjs": 52,
  // Measured with gate-cage 2026-11-18: settings + queryDtypeNow only, no model is loaded.
  "query-dtype.test.mjs": 46,
  // Measured with gate-cage 2026-10-12: pushes/merges channel blocks with `embed: false` + a fake runner — does not load a model.
  "fastlane.test.mjs": 130,
  "graph-docs.test.mjs": 129,
  "graph-edge-id.test.mjs": 129,
  "graph-path.test.mjs": 129,
  "graph-seam.test.mjs": 58,
  "graph-standard.test.mjs": 80,
  // Measured with gate-cage 2026-10-10: calls `buildStandardGraph` (the classification graph from docs) — does not load tree-sitter grammars.
  "hp-articles.test.mjs": 47,
  "graph-touches.test.mjs": 77,
  "mcp.test.mjs": 141,
  "nav-cost.test.mjs": 129,
  "structure-sync.test.mjs": 129,
  "todo-verify.test.mjs": 129,
  // Measured with gate-cage 2026-09-07: only creates a 4-dimension vec0 in a temp DB + EXPLAIN QUERY PLAN — does not load a model.
  "vec-pending-plan.test.mjs": 48,
  // Measured with gate-cage 2026-10-14: only READS backend/src source code to count inline SQL strings — does not load a model/grammar.
  "sql-one-way.test.mjs": 69,
};
/**
 * Files whose cases measure wall-clock time (a hook that must answer in 3 s, a heartbeat, a lock waited out). Each passes
 * alone; inside the light group, beside 405 other files on 2 workers, they went red on every full run of 22-23/12 (fullgate6
 * and fullgate7: the same 4 files, alone 9/9 · 33/33 · 1/1 · 16/16). They run after the light group, one file at a time.
 */
export const TIMED = [
  "auto-commit.test.mjs",
  "hookpool.test.mjs",
  "p2p-mirror.test.mjs",
  "project-move-docker.test.mjs",
  "scan-busy-retry.test.mjs",
];
/** The model-loading group runs SEQUENTIALLY — peak RAM ≤ one model. Changing this number throws away the reason for the groups. */
export const HEAVY_CONCURRENCY = 1;
/** Light group with 2 workers (was 4): user settled 2026-08-27 "let it run slower" to leave RAM/CPU to
 *  other sessions on the same machine. Measured with the daemon off: 4 workers peak 2,182 MB — 2 workers keep headroom under the 4 GB ceiling. */
export const LIGHT_CONCURRENCY = 2;
/** Env for the model-loading group only (see `embed.ts › ortSessionOptions`): limits ONNX threads to leave CPU free.
 *  ⚠ Do NOT set `ZEMORY_ONNX_MEM_ARENA=0` here: measured 2026-08-27, turning the arena off makes `vectors.test` swell
 *  FASTER (12 GB in 125 s, versus 6.1 GB/18 minutes with the arena on) — that knob goes the wrong way for RAM. */
export const HEAVY_ENV = { ZEMORY_ONNX_THREADS: "4" };
