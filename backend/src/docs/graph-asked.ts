// Rule_Gate_99_GraphFirst, second source of "the graph was asked about this file". The hook reads the session's transcript, but
// a call answered seconds before may not be written there yet (measured 04/12 in another repo: graph_impact answered at 06:49:27,
// the Edit at 06:49:30 was blocked; the same hook over the transcript as written later let it through). So every graph question
// (MCP graph_impact / graph_neighbors, CLI `zemory graph impact`) is also written here, per repo, in the guard's state folder.
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { stateDirOf } from "./guard-gen.js";

/** The record file in the guard's state folder (git-ignored with `.seen*.json`); the hook reads the same name. */
export const GRAPH_ASKED_FILE = ".seen-graph.json";
/** Entries older than this are dropped on write; the hook trusts only the last 2 hours. */
const KEEP_MS = 24 * 3600_000;

/** Write down that the graph was asked about `file` in the repo at `root`. Never throws: the transcript stays the first source. */
export function recordGraphAsked(root: string, file: string, now = Date.now()): void {
  // a test run never writes into the repo it measures (mcp-graph.test asks about this repo: `index.ts` would then pass every
  // index.ts); a test of this function opts in
  if (process.env.NODE_TEST_CONTEXT && process.env.ZEMORY_TEST_GRAPH_RECORD !== "1") return;
  try {
    const dir = stateDirOf(root);
    const p = join(dir, GRAPH_ASKED_FILE);
    let all: Record<string, number> = {};
    try { all = JSON.parse(readFileSync(p, "utf8")) || {}; } catch { all = {}; }
    for (const k of Object.keys(all)) if (!(now - all[k] < KEEP_MS)) delete all[k];
    all[file.replace(/\\/g, "/")] = now;
    mkdirSync(dir, { recursive: true });
    writeFileSync(p, JSON.stringify(all));
  } catch { /* a record that cannot be written leaves the transcript as the only source */ }
}
