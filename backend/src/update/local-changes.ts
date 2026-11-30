// Local edits in the tool's own tree before a self-update (plan/27 §2f): ask, never overwrite, never stop for nothing.
//
// `git pull --ff-only` refuses only when an incoming commit touches a file that is edited here. An edit the update does
// not touch stays as it is through the pull. So only the CLASHES need an answer, one per file: keep the local version
// (the default) or take the new one. Either way the local version is copied aside first, so no answer loses work:
//   data/selfupdate-keep/<stamp>/<path>       the local version of every clashing file
//   data/selfupdate-keep/<stamp>/manifest.json { keep: [...], take: [...] }
// Before the pull each clash is reset to HEAD (untracked: moved aside), so the pull goes through; after it the files
// marked `keep` are copied back on top of the new version and stay uncommitted. The updater that runs outside the
// daemon (backend/scripts/selfupdate-run.mjs) does that copy itself from the manifest, because dist/ is rebuilt under it.

import { execFileSync } from "node:child_process";
import { copyFileSync, existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";

export interface LocalChange {
  path: string;
  /** `git status --porcelain` code, e.g. ` M` · `??` */
  code: string;
}

export interface LocalChangePlan {
  ok: boolean;
  error?: string;
  /** every uncommitted change */
  dirty: LocalChange[];
  /** the ones an incoming commit also changes: they need an answer */
  clash: LocalChange[];
  /**
   * Changed here AND by the update, but already identical to the incoming version (a synced copy of the repo folder brought
   * the file before git did - measured 2026-10-26 on the second machine: 7 "clashes", every one equal to origin). Nothing
   * to ask: they are set aside as "take" like any clash, so a failed pull still puts them back.
   */
  same: LocalChange[];
}

// trimEnd, never trim: porcelain lines start with a status column that may be a space (` M a.txt`) — trimming the whole
// output shifts the first path by one character, and that clash is never asked about.
const git = (root: string, args: string[]): string =>
  String(execFileSync("git", args, { cwd: root, encoding: "utf8", stdio: "pipe", windowsHide: true, timeout: 5 * 60_000 })).trimEnd();

/** Parse `git status --porcelain` (v1): two status letters, a space, the path; a rename keeps the new path. */
export function parsePorcelain(out: string): LocalChange[] {
  return out
    .split(/\r?\n/)
    .filter((l) => l.length > 3)
    .map((l) => {
      let path = l.slice(3);
      const arrow = path.indexOf(" -> ");
      if (arrow >= 0) path = path.slice(arrow + 4);
      return { code: l.slice(0, 2), path: path.replace(/^"(.*)"$/, "$1") };
    });
}

/** Fetch, then say which local edits the update would also change. Read-only on the working tree. */
export function localChangePlan(root: string): LocalChangePlan {
  try {
    const dirty = parsePorcelain(git(root, ["status", "--porcelain", "--untracked-files=all"]));
    if (!dirty.length) return { ok: true, dirty, clash: [], same: [] };
    git(root, ["fetch", "--quiet"]);
    const incoming = new Set(git(root, ["diff", "--name-only", "HEAD", "@{u}"]).split(/\r?\n/).filter(Boolean));
    const touched = dirty.filter((d) => incoming.has(d.path));
    const same = touched.filter((d) => equalsIncoming(root, d.path));
    return { ok: true, dirty, clash: touched.filter((d) => !same.includes(d)), same };
  } catch (e) {
    const err = e as { stderr?: unknown; message?: string };
    return { ok: false, error: (String(err.stderr ?? "").trim() || err.message || "git failed").slice(0, 300), dirty: [], clash: [], same: [] };
  }
}

/** The file on disk hashes to the blob the update brings (git's own filters apply, so a CRLF/LF-only difference is equal). */
function equalsIncoming(root: string, path: string): boolean {
  if (!existsSync(join(root, path))) return false;
  try {
    return git(root, ["hash-object", "--", path]) === git(root, ["rev-parse", `@{u}:${path}`]);
  } catch {
    return false; // gone upstream, or unreadable: a real clash, ask
  }
}

/**
 * Copy every clash aside, record the answers, and clear the clashes from the tree so the pull goes through. Returns the
 * folder holding the copies (the updater reads its manifest after the pull). `keep` lists the paths whose local version
 * wins; every other clash takes the new version — its local copy stays in the folder.
 */
export function setAsideClashes(root: string, clash: LocalChange[], keep: string[], stamp = new Date().toISOString().replace(/[:.]/g, "-")): string {
  const dir = join(root, "data", "selfupdate-keep", stamp);
  mkdirSync(dir, { recursive: true });
  const keepSet = new Set(keep);
  for (const c of clash) {
    const src = join(root, c.path);
    const dst = join(dir, c.path);
    mkdirSync(dirname(dst), { recursive: true });
    if (c.code === "??") {
      if (existsSync(src)) renameSync(src, dst); // untracked: moving it aside is what lets the pull add its own
    } else {
      if (existsSync(src)) copyFileSync(src, dst);
      git(root, ["checkout", "HEAD", "--", c.path]);
    }
  }
  const manifest = { keep: clash.filter((c) => keepSet.has(c.path)).map((c) => c.path), take: clash.filter((c) => !keepSet.has(c.path)).map((c) => c.path) };
  writeFileSync(join(dir, "manifest.json"), JSON.stringify(manifest, null, 2) + "\n");
  return dir;
}

/**
 * After the pull: the kept local versions go back on top of the new one. `all` (the pull failed): every clash goes back,
 * so a failed update leaves the tree as it found it. A local deletion has no copy to bring back: the file stays.
 * Returns the paths restored.
 */
export function restoreKept(root: string, dir: string, all = false): string[] {
  const m = JSON.parse(readFileSync(join(dir, "manifest.json"), "utf8")) as { keep: string[]; take: string[] };
  const out: string[] = [];
  for (const p of all ? [...m.keep, ...m.take] : m.keep) {
    const src = join(dir, p);
    if (!existsSync(src)) continue;
    mkdirSync(dirname(join(root, p)), { recursive: true });
    copyFileSync(src, join(root, p));
    out.push(p);
  }
  return out;
}

export type DivergedMerge =
  | { kind: "merged"; own: number }
  | { kind: "conflict"; own: number }
  | { kind: "by-hand"; own: number; why: string }
  | { kind: "not-diverged" };

/**
 * A branch that `git pull --ff-only` cannot move because this machine has commits of its own. When every one of them is a
 * merge commit (the machine only ever merged origin in) and the tracked tree is clean, one more merge of `remote` carries
 * the new commits: it is merged here. Measured 30/11 on the second machine: 4.20.0 stopped at the pull with "a human must
 * resolve it by hand", and the hand merge was exactly this, clean. A conflict is aborted at once (the tree is clean, so the
 * abort puts it back as it was). Own content commits, or uncommitted tracked edits (an abort may not rebuild them), are left
 * to the person - with the commands to run.
 */
export function mergeDivergedByMerges(root: string, remote = "FETCH_HEAD"): DivergedMerge {
  try {
    const head = git(root, ["rev-parse", "HEAD"]).trim();
    const theirs = git(root, ["rev-parse", remote]).trim();
    const base = git(root, ["merge-base", head, theirs]).trim();
    if (!base || base === head || base === theirs) return { kind: "not-diverged" };
    const own = Number(git(root, ["rev-list", "--count", `${theirs}..${head}`]).trim()) || 0;
    const content = Number(git(root, ["rev-list", "--count", "--no-merges", `${theirs}..${head}`]).trim()) || 0;
    if (content > 0) return { kind: "by-hand", own, why: `${content} commit(s) of this machine carry their own changes` };
    // A file that differs from its committed version only by CR at line ends is not an edit: the guard generator writes LF
    // where a Windows checkout wrote CRLF, so the second machine's tree was almost never clean (30/11, 3 guard files). Such
    // a file is put back before the merge - its content is the committed content, nothing is lost.
    const changed = parsePorcelain(git(root, ["status", "--porcelain", "--untracked-files=no"])).map((c) => c.path);
    const eolOnly = changed.filter((p) => {
      try { git(root, ["diff", "--quiet", "--ignore-cr-at-eol", "--", p]); return true; } catch { return false; }
    });
    if (changed.length > eolOnly.length) {
      return { kind: "by-hand", own, why: `${changed.length - eolOnly.length} tracked file(s) have uncommitted edits (a merge abort may not rebuild them)` };
    }
    if (eolOnly.length) git(root, ["checkout", "--", ...eolOnly]);
    try {
      git(root, ["merge", "--no-edit", theirs]);
      return { kind: "merged", own };
    } catch {
      try { git(root, ["merge", "--abort"]); } catch { /* nothing to abort */ }
      return { kind: "conflict", own };
    }
  } catch {
    return { kind: "not-diverged" };
  }
}

/** The commands that finish a diverged update by hand, in order. */
export const DIVERGED_STEPS =
  "git stash push -u -m before-update · git merge FETCH_HEAD (fix any conflict, then commit) · npm run build · zemory ui · " +
  "git stash pop (or keep the stash if the merge already holds those edits)";
