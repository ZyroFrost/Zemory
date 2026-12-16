// ATOMIC file writes — write a temp file in the same folder, then rename over.
//
// Why it is needed (audit 2026-07-27, learned from Hermes's `atomic_replace`): the repo was writing
// directly with `writeFileSync` into files where a corruption is a real loss:
//   · `docs/agent/06_CHANGES.md` — `archive` TRUNCATES it; constitution article 3 declares the .md IS THE SOURCE
//   · `~/.zemory/location.json` — the pointer to where the DB lives; corrupted ⇒ zemory goes looking for an empty DB
//   · `config.json` — all the user's settings
//   · the agent's OWN settings (capture-hook writes into Claude Code's config file)
// All four are JSON/markdown: dying mid-write leaves a truncated file, parsing it is an error.
//
// `writeFileSync` is NOT atomic: it truncates first, then writes. A power cut / kill -9 / full disk
// at that exact moment loses the old content before the new content exists.
//
// This way is STRICTLY safer: the original is not touched at all until the rename.
// Rename fails ⇒ throws, the original STAYS INTACT — better a loud error than a silent corruption.

import { closeSync, copyFileSync, existsSync, fsyncSync, mkdirSync, openSync, renameSync, unlinkSync, writeSync } from "node:fs";
import { basename, dirname, join } from "node:path";

/** A real synchronous sleep (no busy-wait) — used for rename retries on Windows. */
function sleepSync(ms: number): void {
  const shared = new Int32Array(new SharedArrayBuffer(4));
  Atomics.wait(shared, 0, 0, ms);
}

// Windows: virus scanners / indexers / editors may hold a file handle for a few ms and
// make rename throw EPERM/EBUSY. Retry a few short beats before giving up.
const RETRY_CODES = new Set(["EPERM", "EBUSY", "EACCES"]);

export interface AtomicWriteOptions {
  /** Keep a `.bak` of the OLD content before overwriting, PLACED IN this folder. Turn it on for destructive
   *  operations (e.g. `archive` truncating the changelog) — cheap, and the only way back after a wrong write.
   *
   *  Why a FOLDER and not an on/off flag: the first version wrote `<file>.bak` right next to the target,
   *  so `archive` left `05_TODO.md.bak` + `06_CHANGES.md.bak` lying in `docs/agent/` —
   *  exactly where the rules make the agent "READ EVERYTHING", so it looked just like leaked junk and the repo owner took it
   *  for junk exactly twice. Keep the safety net, but it must sit OUTSIDE the docs area. */
  backupDir?: string;
  /** How long the rename may keep retrying while another process holds the target (default: five short tries, ~0.3 s). A file
   *  several running programs read and refresh - Claude Code's `.credentials.json` - takes longer: measured 16/12, a 150 ms
   *  hold outlasted the default and the account switch rolled back with EPERM. */
  waitMs?: number;
}

/**
 * Atomically writes the `data` argument, with `target` as the destination path.
 *
 * The temp file MUST sit in the SAME FOLDER as the target: rename is only atomic within one volume,
 * putting it in %TEMP% hits EXDEV when the target is on another drive (repo on D:, temp on C: — exactly this machine).
 *
 * `data` accepts a `Buffer` too (added 2026-09-23 for the folder mirror layer — the images in
 * `docs_visual/` and `global-memory/files/` are binary). `writeSync` takes both already,
 * so this only widens the TYPE: better to widen one write path that already has fsync + rename retry + temp-file
 * cleanup than to spawn a second write path for binary and have the two drift apart.
 */
export function writeFileAtomic(target: string, data: string | Buffer, opts: AtomicWriteOptions = {}): void {
  const dir = dirname(target);
  mkdirSync(dir, { recursive: true });
  const tmp = join(dir, `.${process.pid}.${Date.now().toString(36)}.tmp`);

  // ONE single try block covering both WRITE and RENAME. My first version split them into two blocks: an error in the
  // write stage (non-string payload, disk full…) escaped without anyone cleaning up the temp file —
  // the crash-simulation test caught exactly that, leaving 1 junk file.
  try {
    // fsync before rename: without it the rename can "finish" while the bytes still
    // sit in the OS cache ⇒ a power cut gives an empty file that has already been renamed.
    const fd = openSync(tmp, "w");
    try {
      // Two branches because `writeSync` has two signatures (string ↔ buffer) and TypeScript cannot choose
      // when the type is the union of both. The two branches behave exactly the same.
      if (typeof data === "string") writeSync(fd, data);
      else writeSync(fd, data);
      fsyncSync(fd);
    } finally {
      closeSync(fd);
    }
    if (opts.backupDir && existsSync(target)) {
      mkdirSync(opts.backupDir, { recursive: true });
      copyFileSync(target, join(opts.backupDir, `${basename(target)}.bak`));
    }
    let lastError: unknown;
    const until = opts.waitMs ? Date.now() + opts.waitMs : 0;
    for (let attempt = 0; attempt < 5 || Date.now() < until; attempt++) {
      try {
        renameSync(tmp, target);
        return;
      } catch (error) {
        lastError = error;
        const code = (error as NodeJS.ErrnoException).code ?? "";
        if (!RETRY_CODES.has(code)) throw error;
        sleepSync(Math.min(20 * (attempt + 1), 200));
      }
    }
    throw lastError;
  } catch (error) {
    // Cleans up the temp file, does NOT touch the original. This function being called on failure = the target is intact.
    try {
      if (existsSync(tmp)) unlinkSync(tmp);
    } catch {
      /* cleanup is best-effort */
    }
    throw error;
  }
}

/** Helper for JSON — the same atomic guarantee, plus a trailing newline like the current code. */
export function writeJsonAtomic(target: string, value: unknown, opts: AtomicWriteOptions = {}): void {
  writeFileAtomic(target, `${JSON.stringify(value, null, 2)}\n`, opts);
}
