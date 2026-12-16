// Graph ↔ MEMORY edges (plan 13 §4 "touches") — the layer a code-only tool can
// never build: which past SESSIONS touched a given file.
//
// Source: `session_digest.paths` (derived, 0 LLM) — the extractive digest already
// records the paths each session worked on. We normalize those to repo-relative
// ids so they line up with code-graph node ids, then invert into file → sessions.
//
// Deterministic + fail-open (constitution article 9): no memory / no digests → empty map, the
// code graph still stands on its own.

import { currentMemoryDb, openMemory } from "../db.js";

/** Windows/JSON-escaped paths arrive in many shapes — flatten to one form.
 *
 *  DELIBERATELY DIFFERENT from `core/config::projectKey` (the F4 consolidation round of 2026-08-02 examined it and kept this one):
 *  this is the graph's NODE id — it must be a RELATIVE path with `/`, to match the ids the code graph
 *  produces; `projectKey` is the key for comparing ROOT FOLDERS — absolute, with `\`. Two different
 *  concerns; merge them and node ids and project keys will clash. */
const norm = (p: string): string =>
  p.replace(/\\+/g, "/").replace(/\/+/g, "/").replace(/\/+$/, "").trim().toLowerCase();

export interface FileTouch {
  /** session ids that touched this file, newest-known first (dedup) */
  sessions: string[];
  /** how many distinct sessions touched it */
  count: number;
  /** Which way it matched — `moved` is an INFERENCE, it must not be drawn like a declared edge (article 13). */
  match?: "exact" | "moved" | "none";
}

export interface TouchIndex {
  /** repo-relative file id (lowercase) → sessions that touched it */
  byFile: Map<string, FileTouch>;
  /** digests scanned for this project (0 = memory empty or project never seen) */
  digests: number;
}

/**
 * Build file → sessions index for ONE project root.
 *
 * Only digests whose meta.project_root matches the root are considered, so a
 * file path that coincidentally exists in another repo can't cross-link.
 */
export function buildTouchIndex(root: string, dbPath?: string): TouchIndex {
  const empty: TouchIndex = { byFile: new Map(), digests: 0 };
  const wantRoot = norm(root);
  let rows: { session_id: string; paths: string | null; meta: string | null }[];
  try {
    const db = openMemory(dbPath ?? currentMemoryDb());
    try {
      rows = db
        .prepare("SELECT session_id, paths, meta FROM session_digest WHERE paths IS NOT NULL AND paths != '[]'")
        .all() as typeof rows;
    } finally {
      db.close();
    }
  } catch {
    return empty; // memory optional — fail open
  }

  const byFile = new Map<string, FileTouch>();
  let digests = 0;
  for (const r of rows) {
    // Scope to this project: the digest's own project_root must match.
    let metaRoot = "";
    try {
      metaRoot = norm(String((JSON.parse(r.meta ?? "{}") as { project_root?: string }).project_root ?? ""));
    } catch {
      /* unparsable meta → treat as unscoped, skip */
    }
    if (!metaRoot) continue;
    // Same repo on ANOTHER machine lives at a different absolute path
    // (D:/zyro/tool/zemory vs d:/work_study/.../zemory), so an exact-root match
    // alone would drop every cross-machine session. Fall back to the project
    // FOLDER NAME, which is what actually identifies the repo across hosts.
    const sameProject = metaRoot === wantRoot || metaRoot.split("/").pop() === wantRoot.split("/").pop();
    if (!sameProject) continue;

    let paths: unknown;
    try {
      paths = JSON.parse(r.paths ?? "[]");
    } catch {
      continue;
    }
    if (!Array.isArray(paths)) continue;
    digests++;

    for (const raw of paths) {
      if (typeof raw !== "string" || !raw) continue;
      const p = norm(raw);
      // Strip THAT session's own root (may differ from ours across machines).
      if (!p.startsWith(metaRoot + "/")) continue;
      const rel = p.slice(metaRoot.length + 1);
      if (!rel || rel.indexOf(".") < 0) continue; // folders/binaries without an ext carry little signal
      const cur = byFile.get(rel) ?? { sessions: [], count: 0 };
      if (!cur.sessions.includes(r.session_id)) {
        cur.sessions.push(r.session_id);
        cur.count = cur.sessions.length;
      }
      byFile.set(rel, cur);
    }
  }
  return { byFile, digests };
}

/**
 * Sessions that touched one file id (graph node id). Case-insensitive.
 *
 * TWO LEVELS of matching, and the second level MUST be labelled (constitution article 13 — an inference must not pass itself off
 * as a declaration):
 *  ① `exact` — the path in the digest equals the node id exactly.
 *  ② `moved` — the path in the digest is a SUFFIX of the node id (`src/cli.ts` ⊂ `backend/src/cli.ts`).
 *
 * Why level ② is needed, measured for real on this repo 2026-08-06: the touch index has 65 files, the graph has
 * 174 nodes, **intersection = 0**. Not a broken index — the digests record paths of the OLD LAYOUT
 * (`src/` before the move to `backend/src/` on 08/07; `docs/agent/01_rules.md` before the
 * renumbering). Session history CANNOT be rewritten (article 3: a digest is derived from the
 * original transcript), so either accept 0% forever, or re-match at READ time. We chose the second.
 *
 * Match by SUFFIX, not by bare file name: a bare `db.ts` would hit every `db.ts` in the repo,
 * while `src/memory/db.ts` has almost only one way out. It is still an inference — so it carries a label, and
 * the caller may drop it if it only wants certain edges.
 */
export function touchesFor(idx: TouchIndex, fileId: string, opts: { includeMoved?: boolean } = {}): FileTouch {
  const id = fileId.toLowerCase();
  const exact = idx.byFile.get(id);
  if (exact) return { ...exact, match: "exact" };
  if (opts.includeMoved === false) return { sessions: [], count: 0, match: "none" };

  const sessions: string[] = [];
  for (const [key, t] of idx.byFile) {
    // The suffix must be cut at a folder boundary: `rc/cli.ts` must not count as a suffix of
    // `src/cli.ts`, otherwise anything sharing a few last characters would match.
    if (!id.endsWith(`/${key}`)) continue;
    for (const s of t.sessions) if (!sessions.includes(s)) sessions.push(s);
  }
  return sessions.length ? { sessions, count: sessions.length, match: "moved" } : { sessions: [], count: 0, match: "none" };
}
