// Read text files COMING FROM OUTSIDE — one single door, strips the BOM.
//
// Why it is needed (measured 2026-08-07, the same class of bug blew up THREE times in one day):
//   · a `.harness.json` marker created by the user with PowerShell 5.1 `Set-Content -Encoding utf8`
//     carries a BOM ⇒ `JSON.parse` throws at the first character ⇒ 5 marker readers fall together, and fall SILENTLY
//     (policy loses the `protected` lock, harnessPathsAt drops to the fallback and then generates the guard in the wrong folder);
//   · hook payloads going through a PowerShell pipe also get a BOM ⇒ guard fail-open = ALL RULES OFF;
//   · `graph-seam.ts` once carried a real NUL byte ⇒ grep treated the whole file as binary and skipped it.
//
// Invisible characters do not make the program REPORT AN ERROR — they make it RETURN EMPTY and carry on,
// so nobody knows what they are losing. That is why it must be stopped at the READ DOOR rather than patched spot by spot.
//
// SCOPE (deliberately narrow — measured this repo currently has 0 BOM files, so this is prevention for files coming
// from OUTSIDE, not a fix for an existing bug): use it for the project's `.md` docs, marker/config JSON,
// and anything written by the user or another repo. NOT needed for files zemory generates itself.

import { readFileSync } from "node:fs";

/** U+FEFF at the start of a string — the byte order mark, invisible, but enough to make `JSON.parse` and every
 *  start-anchored string comparison (`startsWith`, regex `^`) wrong. */
export function stripBom(s: string): string {
  return s.charCodeAt(0) === 0xfeff ? s.slice(1) : s;
}

/** Reads UTF-8 and strips the BOM. Throws like `readFileSync` when the file cannot be read — the caller decides
 *  for itself whether to fail open; swallowing the error here would recreate exactly the silent failure described above. */
export function readTextFile(path: string): string {
  return stripBom(readFileSync(path, "utf8"));
}
