// BE↔FE "api seam" edge (plan 13 §4, absorbed from the Grapuco survey — user settled 2026-08-07).
//
// Answers the question the import graph is completely blind to: *"which BE endpoint does the FE call — if I change this handler,
// which screen breaks?"* — because the FE talks to the BE over HTTP, not through imports, so between the two sides
// there was not a single edge in the old graph.
//
// V1 DELIBERATELY does only the INFERENCE tier (constitution article 13 — labels `inferred`/`textual`, NOT pretending to be
// certain): matches route STRINGS — the FE has `fetch('/x')`/`zGet('/x')`/`zPost('/x')`, the BE has the literal
// `"/x"` in its source ⇒ one `api` edge. This is the CEILING of the string method (plan 13 says it plainly:
// *"standard 03 narrows where to look but cannot remove the need to match URLs"*) — the field-level `resolved` tier
// is only possible when the repo has a typed contract (OpenAPI/tRPC); then a separate parser is added,
// NOT raising the labels of this tier.
//
// Deterministic + fail-open (constitution articles 6/9): pure file reading + regex, 0 LLM; on failure returns [] and
// the graph keeps all its other edge kinds intact.

import { readFileSync } from "node:fs";
import { join } from "node:path";

export interface SeamEdge {
  /** FE file (code-graph node id, relative path with `/`) */
  from: string;
  /** BE file holding the route literally */
  to: string;
  kind: "api";
  rel: "inferred";
  confidence: "textual";
  /** the routes joining these two files (collapsed to file level like the `calls` edge — many routes = 1 edge) */
  routes: string[];
  /** total number of call sites on the FE side */
  count: number;
}

// HTTP calls on the FE side. Recognised by the CALLING FUNCTION NAME, not every string starting with `/` —
// blindly scanning strings would catch file paths, regexes and division signs too. A route stops naturally at
// `?` (query) · `'` (end of string) · `$`/`+` (variable concatenation): those characters are not in the character class.
const FE_CALL = /(?:fetch|zGet|zPost)\s*\(\s*['"`](\/[A-Za-z0-9_\-./]+)/g;

/** A route that is too short ("/") or only a static file extension is not an API — dropped to cut noise. */
const looksLikeRoute = (r: string): boolean => r.length >= 2 && !/\.(?:js|css|png|ico|svg|html)$/.test(r);

const isFe = (id: string): boolean => id.startsWith("frontend/") && /\.(?:js|ts|jsx|tsx|mjs)$/.test(id);
const isBe = (id: string): boolean => id.startsWith("backend/") && /\.(?:js|ts|mjs|py)$/.test(id);

/**
 * Builds the seam edges for a repo following standard 03 (`frontend/` ↔ `backend/`).
 * `nodes` come from the existing code-graph — the same file set, no second disk scan
 * (the tree and the graph must not drift apart).
 */
export function buildSeamEdges(root: string, nodes: { id: string }[]): SeamEdge[] {
  const feFiles = nodes.filter((n) => isFe(n.id)).map((n) => n.id);
  const beFiles = nodes.filter((n) => isBe(n.id)).map((n) => n.id);
  if (!feFiles.length || !beFiles.length) return []; // the repo has no seam to speak of

  // FE: route → (file → number of call sites)
  const routeUse = new Map<string, Map<string, number>>();
  for (const fe of feFiles) {
    let text: string;
    try {
      text = readFileSync(join(root, fe), "utf8");
    } catch {
      continue; // node is in the graph but the file just vanished — skip it, do not die
    }
    for (const m of text.matchAll(FE_CALL)) {
      const route = m[1];
      if (!looksLikeRoute(route)) continue;
      const per = routeUse.get(route) ?? new Map<string, number>();
      per.set(fe, (per.get(fe) ?? 0) + 1);
      routeUse.set(route, per);
    }
  }
  if (!routeUse.size) return [];

  // BE: which file holds the route literally IN QUOTES (a bare route also matches comments/regexes — noise).
  const beText: [string, string][] = [];
  for (const be of beFiles) {
    try {
      beText.push([be, readFileSync(join(root, be), "utf8")]);
    } catch {
      /* same as above */
    }
  }

  // Collapse to the (fe,be) pair level — many routes between the same two files = ONE edge carrying routes[].
  // Same reason the `calls` edge collapses to file level: one eid per pair, no overlapping drawing.
  const agg = new Map<string, SeamEdge>();
  for (const [route, users] of routeUse) {
    const quoted = [`"${route}"`, `'${route}'`, "`" + route + "`"];
    for (const [be, text] of beText) {
      if (!quoted.some((q) => text.includes(q))) continue;
      for (const [fe, count] of users) {
        if (fe === be) continue;
        const key = `${fe}\u0000${be}`;
        const cur = agg.get(key);
        if (cur) {
          if (!cur.routes.includes(route)) cur.routes.push(route);
          cur.count += count;
        } else {
          agg.set(key, { from: fe, to: be, kind: "api", rel: "inferred", confidence: "textual", routes: [route], count });
        }
      }
    }
  }
  for (const e of agg.values()) e.routes.sort();
  return [...agg.values()].sort((a, b) => (a.from + a.to).localeCompare(b.from + b.to));
}
