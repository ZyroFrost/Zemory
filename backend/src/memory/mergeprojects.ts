// Merge projects whose NAME GOT SPLIT — the same folder recorded by the index under two (or more) keys.
//
// Why this illness exists: `project_root` is written from the agent's cwd, and cwd comes by many paths
// (`D:\` vs `d:\`, `/` vs `\`, with/without a trailing slash). `normalizeRoot` has blocked it since
// 2026-07 so NEW rows no longer split — but the part already split before that sits still, and
// every per-project recall only hits half. This is the tool to merge the part already split.
//
// Three constraints, all from the repo's rules:
//   · DELETE nothing (constitution article 3): only repoint `project_root`; each session's original `cwd` stays
//     as is, so it is still traceable which folder it originally belonged to.
//   · PRINT THE TABLE BEFORE ACTING: default is dry-run; changing real rows needs a person to nod.
//   · Only merge groups that `normalizeRoot` proves to be THE SAME path — no guessing by
//     similar names, no merging parent/child folders.

import { normalizeRoot, projectKey } from "../core/config.js";
import { currentMemoryDb, openMemory } from "./db.js";

export interface SplitVariant {
  root: string;
  sessions: number;
  messages: number;
}

export interface SplitGroup {
  /** Normalised key — the target to merge into. */
  canonical: string;
  variants: SplitVariant[];
}

// The comparison key SHARED across the system (`core/config::projectKey`) — the private copy here was merged
// into it on 2026-08-02 (F4: 5 home-made copies had drifted apart).
const key = projectKey;

/** Groups with ≥2 differently written variants of the same folder. */
function findSplitProjects(dbPath: string = currentMemoryDb()): SplitGroup[] {
  const db = openMemory(dbPath);
  try {
    const rows = db
      .prepare(
        `SELECT s.project_root AS root, COUNT(*) AS sessions,
                COALESCE(SUM(s.message_count), 0) AS messages
           FROM sessions s
          WHERE s.project_root IS NOT NULL AND s.project_root <> ''
          GROUP BY s.project_root`,
      )
      .all() as SplitVariant[];

    const byKey = new Map<string, SplitVariant[]>();
    for (const r of rows) {
      const k = key(r.root);
      byKey.set(k, [...(byKey.get(k) ?? []), r]);
    }
    const groups: SplitGroup[] = [];
    for (const [, variants] of byKey) {
      if (variants.length < 2) continue;
      // Target = the normalised form of the variant with THE MOST SESSIONS. Chosen by session count rather than
      // just taking the first one: if two forms differ only in case then the form used more
      // is the form really alive on the machine.
      const lead = [...variants].sort((a, b) => b.sessions - a.sessions)[0];
      groups.push({
        canonical: normalizeRoot(lead.root).replace(/[\\/]+$/, ""),
        variants: [...variants].sort((a, b) => b.sessions - a.sessions),
      });
    }
    return groups.sort((a, b) => a.canonical.localeCompare(b.canonical));
  } finally {
    db.close();
  }
}

export interface MergeOutcome {
  canonical: string;
  from: string[];
  sessionsMoved: number;
}

/** Merge the split groups. `apply=false` (default) only MEASURES, writes nothing. */
export function mergeSplitProjects(
  opts: { apply?: boolean; dbPath?: string } = {},
): { groups: SplitGroup[]; applied: boolean; outcomes: MergeOutcome[] } {
  const dbPath = opts.dbPath ?? currentMemoryDb();
  const groups = findSplitProjects(dbPath);
  if (!opts.apply || !groups.length) return { groups, applied: false, outcomes: [] };

  const db = openMemory(dbPath);
  try {
    const outcomes: MergeOutcome[] = [];
    // `project_pinned = 1` goes along, for the same reason as the merge path in the UI: the next scan uses
    // COALESCE on cwd, without pinning it sends `project_root` back to the old place and splits again.
    const upd = db.prepare(
      "UPDATE sessions SET project_root = ?, project_pinned = 1 WHERE project_root = ? AND project_root <> ?",
    );
    const run = db.transaction((gs: SplitGroup[]) => {
      for (const g of gs) {
        let moved = 0;
        const from: string[] = [];
        for (const v of g.variants) {
          if (v.root === g.canonical) continue;
          const n = upd.run(g.canonical, v.root, g.canonical).changes ?? 0;
          if (n > 0) {
            moved += n;
            from.push(v.root);
          }
        }
        if (moved) outcomes.push({ canonical: g.canonical, from, sessionsMoved: moved });
      }
    });
    run(groups);
    return { groups, applied: true, outcomes };
  } finally {
    db.close();
  }
}
