// Semver comparison — ONE single copy for the whole repo.
//
// Why split out of `memory/share.ts` (2026-09-15): the "is there a new version" check is now measured from git
// (`update/remote-version.ts`), and that module only needs exactly this function. Importing `share.js` into it would
// drag the WHOLE sync path (DB · encryption · Drive) into a process that only runs two git commands —
// the same argument that split `appVersion`/`uiPort` out into `core/config.ts`. `share.ts` re-exports this name
// so every old caller (and the `channel-version` gate) does not have to change its anchor.

/** Compare semver. Returns >0 if a is newer than b. Non-numeric parts ⇒ treated as 0 (fail-open). */
export function cmpSemver(a: string, b: string): number {
  const pa = a.split(".").map((n) => Number.parseInt(n, 10) || 0);
  const pb = b.split(".").map((n) => Number.parseInt(n, 10) || 0);
  for (let i = 0; i < 3; i++) {
    const d = (pa[i] ?? 0) - (pb[i] ?? 0);
    if (d !== 0) return d;
  }
  return 0;
}
