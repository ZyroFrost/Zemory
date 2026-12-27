// Clean up the host's scratch folders — something that grows without limit while no one looks.
//
// Why it is needed: the harness gives the agent a temp folder per SESSION (`<temp>/claude/<project>/<session>/
// scratchpad`). A heavy work session leaves GBs there — measured 2026-08-20 on just one session:
// **3.97 GB** (ONNX model downloaded for measuring, HuggingFace cache, browser profile, metrics JSON).
// No process cleans it, no gate complains, and the user only finds out when the disk is full.
//
// Why a JOB and not an instruction: the user said it plainly: waiting for a person to check does not work, it is not remembered and gets done once in
// a long while. Same doctrine as `structure-sync`/`conform`: what BLOCKS drift is code, not
// a line of rules someone has to remember.
//
// FOUR SAFETY CONSTRAINTS (this is a job that deletes files by itself — it must be stricter than usual):
//  ① ONLY touch folders matching exactly the mould `.../claude/<project>/<session>/scratchpad` — accept no
//     other arbitrary path. A wrong place here means deleting someone's files by mistake.
//  ② NEVER touch a running session (skip `keepSession`, and skip every folder written
//     within `MIN_AGE_MS`) — cleaning under the feet of a working session breaks the work in progress.
//  ③ Delete the OLDEST session first, and only until back under the cap; no "cleaning it all out".
//  ④ Absolutely fail-open (constitution article 9): every error is swallowed, a failure of this job must not drag anyone down.

import { readdirSync, readFileSync, rmSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

/** Keep sessions newer than this mark, even when the total exceeds the cap. */
const MIN_AGE_MS = 6 * 60 * 60_000; // 6 hours
/** Cap on the total size of ALL scratchpads combined. */
const BUDGET_BYTES = 2 * 1024 * 1024 * 1024; // 2 GB
/** Past this age, clean even if the total has not hit the cap — old junk has no reason to exist. */
const MAX_AGE_MS = 7 * 24 * 60 * 60_000; // 7 days

export interface SweepResult {
  /** Root folder scanned (null = not found, not an error). */
  root: string | null;
  totalBytes: number;
  removed: { path: string; bytes: number; ageDays: number; why: "expired" | "over the cap" }[];
  keptBytes: number;
}

/** Sum the size of a folder tree; read error ⇒ count 0 (no guessing, no throwing). */
function dirBytes(dir: string): number {
  let total = 0;
  let entries: string[];
  try {
    entries = readdirSync(dir);
  } catch {
    return 0;
  }
  for (const name of entries) {
    const p = join(dir, name);
    try {
      const st = statSync(p);
      total += st.isDirectory() ? dirBytes(p) : st.size;
    } catch {
      // file vanished midway (another session is cleaning) — skip
    }
  }
  return total;
}

/** Newest timestamp in the tree — used as "is this session still alive". */
function newestMtime(dir: string): number {
  let entries: string[];
  try {
    entries = readdirSync(dir);
  } catch {
    return 0;
  }
  // stat of the folder failed ⇒ treat the mark as unknown (0), let the child walk decide.
  let newest: number;
  try {
    newest = statSync(dir).mtimeMs;
  } catch {
    newest = 0;
  }
  for (const name of entries) {
    const p = join(dir, name);
    try {
      const st = statSync(p);
      const t = st.isDirectory() ? newestMtime(p) : st.mtimeMs;
      if (t > newest) newest = t;
    } catch {
      // as above
    }
  }
  return newest;
}

/** The host's root scratch folder, or null if this machine has none. */
function scratchpadRoot(): string | null {
  const root = join(tmpdir(), "claude");
  try {
    return statSync(root).isDirectory() ? root : null;
  } catch {
    return null;
  }
}

/**
 * Scan and clean. `dryRun` only reports, deletes nothing — used for the check command and for tests.
 * `keepSession` is the id of the running session (never touched).
 */
export function sweepScratchpads(
  opts: { root?: string | null; dryRun?: boolean; keepSession?: string; budgetBytes?: number; now?: number } = {},
): SweepResult {
  const root = opts.root === undefined ? scratchpadRoot() : opts.root;
  const out: SweepResult = { root, totalBytes: 0, removed: [], keptBytes: 0 };
  if (!root) return out;
  const now = opts.now ?? Date.now();
  const budget = opts.budgetBytes ?? BUDGET_BYTES;

  // MANDATORY mould: <root>/<project>/<session>/scratchpad. Anything that does not match is
  // skipped — this job is not allowed to "figure out" a different layout and delete by guesswork.
  const found: { path: string; bytes: number; mtime: number; session: string }[] = [];
  let projects: string[];
  try {
    projects = readdirSync(root);
  } catch {
    return out;
  }
  for (const proj of projects) {
    let sessions: string[];
    try {
      sessions = readdirSync(join(root, proj));
    } catch {
      continue;
    }
    for (const sess of sessions) {
      const pad = join(root, proj, sess, "scratchpad");
      try {
        if (!statSync(pad).isDirectory()) continue;
      } catch {
        continue;
      }
      const bytes = dirBytes(pad);
      found.push({ path: pad, bytes, mtime: newestMtime(pad), session: sess });
      out.totalBytes += bytes;
    }
  }

  // Oldest first — this order decides who gets cleaned when over the cap.
  found.sort((a, b) => a.mtime - b.mtime);
  let running = out.totalBytes;
  for (const f of found) {
    const ageMs = now - f.mtime;
    const isCurrent = opts.keepSession && f.session === opts.keepSession;
    const tooYoung = ageMs < MIN_AGE_MS;
    if (isCurrent || tooYoung) continue; // constraint ②
    const why = ageMs > MAX_AGE_MS ? "expired" : running > budget ? "over the cap" : null;
    if (!why) continue;
    if (!opts.dryRun) {
      try {
        rmSync(f.path, { recursive: true, force: true, maxRetries: 2 });
      } catch {
        continue; // cannot delete ⇒ skip, not counted as cleaned
      }
    }
    out.removed.push({ path: f.path, bytes: f.bytes, ageDays: Math.round(ageMs / 86_400_000), why });
    running -= f.bytes;
  }
  out.keptBytes = running;
  return out;
}

/** backend/test of this checkout: present on the development machine only (the tests are kept out of the public repo). */
const DEFAULT_TEST_DIR = join(dirname(dirname(dirname(fileURLToPath(import.meta.url)))), "backend", "test");

/**
 * The mkdtemp prefixes the gate's tests use (`"zmailhook-"`, `"zctx-"` …), read from the test files themselves so the list
 * never drifts. `npm test` points TEMP at its own run folder and removes it, but a test file run straight with `node --test`
 * writes into the system temp folder and many never clean up (measured 2026-11-22 on the laptop: 984 folders, 5.05 GB, the
 * oldest from 15/10). Empty when the folder is missing (an installed copy has no tests).
 */
export function testTempPrefixes(testDir: string): Set<string> {
  const out = new Set<string>();
  let files: string[];
  try {
    files = readdirSync(testDir).filter((f) => f.endsWith(".mjs"));
  } catch {
    return out;
  }
  for (const f of files) {
    let src: string;
    try {
      src = readFileSync(join(testDir, f), "utf8");
    } catch {
      continue;
    }
    for (const m of src.matchAll(/["'`](z[a-z0-9-]*-)["'`]/g)) out.add(m[1]);
  }
  return out;
}

/**
 * Temp folders zemory's own code makes with mkdtemp (`<tmp>/zemory-<what>-XXXXXX`) and a killed process never removed:
 * a sync push or an export cut short leaves its folder behind, since `finally` does not run in a killed process
 * (measured 2026-10-16: `zemory-push-*` and `zemory-memory-rows-*` from 10:44 still there hours later). Only that name
 * shape, only folders untouched for MIN_AGE_MS, never `zemory-test` (the test runner owns it); every error is swallowed.
 */
export function sweepStaleTemps(opts: { base?: string; now?: number; testDir?: string } = {}): string[] {
  const base = opts.base ?? tmpdir();
  const now = opts.now ?? Date.now();
  const removed: string[] = [];
  let names: string[];
  try {
    names = readdirSync(base);
  } catch {
    return removed;
  }
  const testPrefixes = testTempPrefixes(opts.testDir ?? DEFAULT_TEST_DIR);
  const isTestTemp = (name: string): boolean => {
    const m = /^(.+-)[A-Za-z0-9]{6}$/.exec(name);
    return Boolean(m && testPrefixes.has(m[1]));
  };
  for (const name of names) {
    const own = /^zemory-[a-z0-9-]+-[A-Za-z0-9]{6}$/.test(name) && !name.startsWith("zemory-test");
    if (!own && !isTestTemp(name)) continue;
    const p = join(base, name);
    try {
      const st = statSync(p);
      if (!st.isDirectory() || now - st.mtimeMs < MIN_AGE_MS) continue;
      rmSync(p, { recursive: true, force: true });
      removed.push(name);
    } catch {
      /* in use or already gone — the next tick tries again */
    }
  }
  return removed;
}
