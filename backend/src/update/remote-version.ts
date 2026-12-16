// MEASURE THE LATEST VERSION FROM GIT — the source of truth for "is there a new version".
//
// 🔴 Why the source changed (user settled 2026-09-15: *"the auto update needs fixing to take it from github, measuring
// the version from git is what's right"*). Before, this read the `<Drive>/version.json` stamp, and that stamp
// was only sealed at the END of a `syncDrive` run that went through cleanly. Measured right when the user reported:
//   · `package.json` went to 3.0.0 at 15:53, to 3.1.0 at 19:24 (15/09);
//   · the latest Drive write: 15:14 — BEFORE both;
//   ⇒ the stamp still said `2.18.0` (sealed 14/09 09:56) and the second machine read it as "already up to date",
//     silently, through TWO releases.
// This is not one faulty run but a SOURCE bug: the version notice was tied to a heavy job
// running every 30 minutes, on a channel (Drive) the other machine may no longer use. Releases
// live in git; asking git directly leaves no intermediate step to break.
//
// Why via `git` rather than the GitHub API: the repo went PRIVATE ⇒ the API without a token returns
// 404, and putting a token in spawns a new secret (constitution article 14). `git` uses exactly the credentials that machine
// must already have to clone. One more support: `github.com` binary downloads were once measured at 1/10
// runs on this network, but the git protocol gets through — the very `git pull` path of `selfupdate`.
//
// Constitution article 7 (local-only) does NOT forbid it: the query only READS refs + one `package.json` file of the tool
// repo, sending out not a single byte of user data.
//
// Absolutely fail-open (constitution article 9): any glitch ⇒ no number, NEVER throws outward. If it
// cannot measure, the update chip stays silent — it is a REMINDER layer, not allowed to kill the main path.

import { execFileSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { currentMemoryDir } from "../memory/db.js";
import { writeJsonAtomic } from "../util/fs-atomic.js";
import { cmpSemver } from "../util/semver.js";

/** Result of one measurement. `ok` false ⇒ there is an `error` saying why — so the surface tells the TRUTH, not silence. */
export interface RemoteMeasure {
  ok: boolean;
  /** Semver read from `package.json` of the newest commit on the remote. */
  latest?: string;
  /** The version RUNNING at measurement time — the mark to know whether the code tree changed since that measurement. */
  have?: string;
  /** Short sha of that commit. */
  commit?: string;
  /** Commit date (ISO). */
  at?: string;
  error?: string;
}

/** Disk record of the latest measurement. This is what every surface READS (cheap, no network). */
export interface RemoteVersionCache extends RemoteMeasure {
  checkedAt: string;
}

export const CACHE_FILE = "update-check.json";

/** How long it stays valid before measuring again. A FAILED run expires faster — on a flaky network retry
 *  soon, but still never allowed to ask on every render. */
export const OK_TTL_MS = 6 * 60 * 60_000;
export const ERR_TTL_MS = 30 * 60_000;

/** Root of the tool's own repo (`dist/update/…` → up two levels). */
export function toolRoot(): string {
  return join(dirname(fileURLToPath(import.meta.url)), "..", "..");
}

/** The cache sits in the machine's STATIONARY data folder (`currentMemoryDir`), NOT in the store that gets sent out
 *  (`currentStoreRoot`): this is THIS MACHINE's state, meaningless on another machine — and
 *  `global-memory/` is in the share list. */
export function updateCacheFile(dir: string = currentMemoryDir()): string {
  return join(dir, CACHE_FILE);
}

export function readUpdateCache(file: string = updateCacheFile()): RemoteVersionCache | null {
  try {
    const v = JSON.parse(readFileSync(file, "utf8")) as Partial<RemoteVersionCache>;
    return v && typeof v.checkedAt === "string" ? (v as RemoteVersionCache) : null;
  } catch {
    return null; // missing file / broken JSON ⇒ treat as never measured
  }
}

export function writeUpdateCache(c: RemoteVersionCache, file: string = updateCacheFile()): void {
  try {
    writeJsonAtomic(file, c);
  } catch {
    /* a failed write must not kill the caller */
  }
}

/** Is it time to measure again. Never measured ⇒ due at once. */
export function cacheDue(
  c: RemoteVersionCache | null,
  now: number,
  okMs = OK_TTL_MS,
  errMs = ERR_TTL_MS,
  have?: string,
): boolean {
  if (!c) return true;
  // 🔴 THE VERSION ON THE MACHINE CHANGED ⇒ the cache expires AT ONCE, do not wait out the 6 hours.
  //
  // Caught 23/09: after a version downgrade (rewriting git history), the app still boasted *"new version on
  // git 3.6.0, commit f1cce93"* — a version AND a commit that no longer exist on origin. It would
  // lie for 6 hours, and the user had no way to make it measure again other than waiting.
  //
  // When the code tree underfoot changes, everything measured about the remote is suspect — that is the cheapest and
  // surest signal to throw away the cache, far cheaper than asking git whether the old commit is still alive.
  if (have && c.have && have !== c.have) return true;
  const t = Date.parse(c.checkedAt);
  if (!Number.isFinite(t)) return true;
  return now - t >= (c.ok ? okMs : errMs);
}

/** Take the sha from the output of `git ls-remote origin HEAD` (`<sha>\tHEAD`). */
export function shaFromLsRemote(out: string): string {
  for (const line of out.split(/\r?\n/)) {
    const m = /^([0-9a-f]{40})\s+HEAD$/i.exec(line.trim());
    if (m) return m[1].toLowerCase();
  }
  return "";
}

/** Read the version number from `package.json` content. Empty if missing/not a string. */
export function versionFromPackageJson(text: string): string {
  try {
    const v = (JSON.parse(text) as { version?: unknown }).version;
    return typeof v === "string" ? v : "";
  } catch {
    return "";
  }
}

/**
 * Run git so it NEVER ASKS A PERSON. A background measurement that pops up a login box (or sits waiting
 * for someone to type a password on stdin) hard-hangs the process calling it — exactly the "empty shell that looks
 * alive" that `02_RULES` forbids. Missing credentials must FAIL AT ONCE and say so.
 */
function git(args: string[], cwd: string, timeoutMs: number): { ok: boolean; out: string } {
  try {
    const out = execFileSync("git", args, { windowsHide: true,
      cwd,
      encoding: "utf8",
      stdio: "pipe",
      timeout: timeoutMs,
      env: { ...process.env, GIT_TERMINAL_PROMPT: "0", GCM_INTERACTIVE: "never", GIT_OPTIONAL_LOCKS: "0" },
    });
    return { ok: true, out: String(out).trim() };
  } catch (e) {
    const err = e as { stdout?: unknown; stderr?: unknown; message?: string };
    const out = (String(err.stdout ?? "") + String(err.stderr ?? "")).trim();
    return { ok: false, out: out || err.message || "git failed" };
  }
}

/**
 * REAL measurement — with network. Three steps, and the heavy step only runs when needed:
 *   ① `ls-remote` gets the sha of HEAD on the remote — cheap, downloads no objects;
 *   ② that sha already exists locally ⇒ SKIP fetch (the common case: just pulled);
 *   ③ not there yet ⇒ `fetch` then read `package.json` at exactly that commit.
 *
 * `fetch` only touches remote tracking refs, NOT the working tree or HEAD — so it can run even
 * when another agent session is working in the tool repo (`02_RULES` project scope section).
 */
export function measureRemoteVersion(root: string = toolRoot()): RemoteMeasure {
  if (!existsSync(join(root, ".git"))) return { ok: false, error: "not a source install (no .git)" };

  const ls = git(["ls-remote", "origin", "HEAD"], root, 30_000);
  if (!ls.ok) return { ok: false, error: `git ls-remote: ${ls.out.split(/\r?\n/).slice(-2).join(" | ").slice(0, 300)}` };
  const sha = shaFromLsRemote(ls.out);
  if (!sha) return { ok: false, error: "git ls-remote: no HEAD line" };

  const haveObject = git(["cat-file", "-e", `${sha}^{commit}`], root, 15_000).ok;
  if (!haveObject) {
    const f = git(["fetch", "--quiet", "--no-tags", "origin"], root, 10 * 60_000);
    if (!f.ok) return { ok: false, error: `git fetch: ${f.out.split(/\r?\n/).slice(-2).join(" | ").slice(0, 300)}` };
  }

  const pkg = git(["show", `${sha}:package.json`], root, 30_000);
  if (!pkg.ok) return { ok: false, error: `git show package.json: ${pkg.out.slice(0, 200)}` };
  const latest = versionFromPackageJson(pkg.out);
  if (!latest) return { ok: false, error: "package.json at origin has no version" };

  const when = git(["log", "-1", "--format=%cI", sha], root, 15_000);
  return { ok: true, latest, commit: sha.slice(0, 7), at: when.ok ? when.out : "" };
}

/** Measure then write the cache — one call for both the CLI and the background refresh. */
export function refreshRemoteVersion(
  root: string = toolRoot(),
  file: string = updateCacheFile(),
  have?: string,
): RemoteVersionCache {
  const m = measureRemoteVersion(root);
  const c: RemoteVersionCache = { ...m, checkedAt: new Date().toISOString(), have };
  writeUpdateCache(c, file);
  return c;
}

/** The source that answered "what is the latest version". */
export type UpdateSource = "git" | "channel";

export interface AppUpdate {
  have: string;
  latest: string;
  /** Short sha (git source) or the name of the machine that sealed it (shared channel source). */
  from: string;
  at: string;
  source: UpdateSource;
}

/**
 * Pick the answer from TWO sources — and pick the HIGHEST version, not the preferred one.
 *
 * Why take the max rather than "git wins absolutely": the shared channel stamp is still useful for a machine that cannot reach
 * git at that moment (company network blocks it, no credentials yet), so dropping it loses a path. But
 * it must NEVER pull the answer down — exactly the illness that just happened: an old 2.18.0 stamp made two
 * new releases vanish from the second machine's view. Taking the max, an old source is merely silent,
 * not lying.
 */
/**
 * The version on the machine is AHEAD of the repo — returned when the running version is HIGHER than the version on git.
 *
 * 🔴 Why it must be said: `pickUpdate` only offers an update when the remote is NEWER, so in the opposite case it
 * returns empty and the surface prints *"Zemory is the latest version"*. That sentence is WRONG: the machine is running a version
 * **that no longer exists in the repo**, i.e. it is the one that drifted. It really happened after the version downgrade
 * of 23/09, and silence here lets the user believe they are on standard when they are not.
 *
 * Only the GIT source is considered: the shared channel stamp can be old in a normal way (machine not synced for a long time), so
 * using it as grounds for *ahead* is a false alarm.
 */
export function aheadOfRepo(
  have: string,
  git: { latest?: string; commit?: string; at?: string; ok?: boolean } | null,
): { have: string; latest: string; from: string } | undefined {
  if (!have || !git?.ok || !git.latest) return undefined;
  if (cmpSemver(have, git.latest) <= 0) return undefined;
  return { have, latest: git.latest, from: git.commit ?? "" };
}

/**
 * Whether the channel stamp points at a version that **DOES NOT EXIST**.
 *
 * 🔴 Caught on the spot 2026-09-24: the stamp still said `3.6.0`, sealed by this very machine on 22/09 — but that number
 * **died** when the history was renumbered on 23/09. No commit, no tag carries it. Taking the max, the phantom
 * version wins, so the surface offers an update to a version **nobody can download**, and offers it FOREVER: the stamp by
 * design only goes UP. The user clicks *Update now* and nothing happens.
 *
 * ⚠ But that is NOT a reason to let git win absolutely — `pickUpdate` taking the max is a decision
 * already settled, for the real case *"the other machine just built a version not pushed yet"* (see the test of the same name). Dropping the stamp
 * hides that version.
 *
 * Those two cases can be told apart, and they are told apart by TIME MARKS, not by numbers:
 * · the other machine built a new version ⇒ it sealed **AFTER** git's last commit ⇒ the stamp still says something git does not know yet;
 * · a phantom version ⇒ git has **MOVED ON** past the sealing date and still does NOT have that number ⇒ the repo left it behind.
 * Missing either mark ⇒ do NOT conclude it is a phantom — a mistaken silence is better than hiding a real version.
 */
export function isPhantomStamp(
  git: { latest?: string; at?: string; ok?: boolean } | null,
  stamp: { latest: string; at?: string } | null,
): boolean {
  if (!git?.ok || !git.latest || !stamp?.latest) return false;
  if (cmpSemver(stamp.latest, git.latest) <= 0) return false; // stamp not above git ⇒ nothing to suspect
  const gitAt = Date.parse(git.at ?? "");
  const stampAt = Date.parse(stamp.at ?? "");
  if (!Number.isFinite(gitAt) || !Number.isFinite(stampAt)) return false;
  return gitAt > stampAt;
}

export function pickUpdate(
  have: string,
  git: { latest?: string; commit?: string; at?: string; ok?: boolean } | null,
  stamp: { latest: string; host?: string; at?: string } | null,
): AppUpdate | undefined {
  if (!have) return undefined;
  const cands: AppUpdate[] = [];
  if (git?.ok && git.latest) cands.push({ have, latest: git.latest, from: git.commit ?? "", at: git.at ?? "", source: "git" });
  if (stamp?.latest && !isPhantomStamp(git, stamp)) {
    cands.push({ have, latest: stamp.latest, from: stamp.host ?? "?", at: stamp.at ?? "", source: "channel" });
  }
  let best: AppUpdate | undefined;
  for (const c of cands) {
    if (cmpSemver(c.latest, have) <= 0) continue;
    if (!best || cmpSemver(c.latest, best.latest) > 0) best = c;
  }
  return best;
}
