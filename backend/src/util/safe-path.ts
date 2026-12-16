// One path-safety invariant, ONE copy.
//
// Background (audit 2026-07-27): there were TWO guards against escaping a folder — `resolveDocPath`
// (`docs/plan.ts`) and an inline block in `readDoc` (`ui.ts`). They were taken as duplicates
// and nearly merged into one, but merging them outright is WRONG: the two resolve differently
// (`resolveDocPath` from the project root, `readDoc` from `docs/agent` except the `plan/` branch),
// so forcing one shared function would change the semantics of at least one side.
//
// What is REALLY duplicated is only the final question: *"is the path just resolved still inside the base
// folder?"*. That is the safety-bearing part, and that is the part pulled out here. Each side keeps
// its own way of resolving and then calls the SAME check — no more two copies of security logic drifting
// apart with no one knowing which one is right.

import { isAbsolute, relative, resolve } from "node:path";

/**
 * Is `abs` inside `base` (or `base` itself)?
 *
 * Uses `relative()`, NOT a string prefix comparison: `startsWith` wrongly matches `"/a/bc"` against
 * `"/a/b"`, and cannot handle a normalized `..`. An empty result means it matches itself.
 *
 * DELIBERATELY case-sensitive: this is a security guard, and on Linux `Docs` and `docs` really are two different
 * folders. (Unlike `isInside` in `cloudguard.ts` — that one compares Windows paths to
 * guess sync scope, so case folding is right there.)
 */
export function isWithinBase(base: string, abs: string): boolean {
  const rel = relative(resolve(base), resolve(abs));
  return rel === "" || (!rel.startsWith("..") && !isAbsolute(rel));
}
