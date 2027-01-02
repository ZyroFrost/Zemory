// The steps of one update of zemory's own install. Both doors run them through backend/scripts/selfupdate-run.mjs: the app's
// Update button (detached, after the daemon exits) and `zemory selfupdate` (in the terminal). One implementation, two doors.
//
// Plain JS that imports nothing from dist/ - on purpose. A machine left on an old build has an old dist/; what reaches it is
// the tree a pull brings, and the old daemon spawns selfupdate-run.mjs from that tree. So whatever these steps fix also fixes
// the machine that was stuck, on its next press of the button.
//
// The rule of every step: the update reaches the newest commit, and nothing of the machine is lost on the way - a local commit
// is kept on a backup branch, a local edit in a stash or in data/selfupdate-keep/, a file in the way is moved aside.
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";

export function tryGit(root, args) {
  try {
    const out = execFileSync("git", ["-C", root, ...args], { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"], windowsHide: true, timeout: 10 * 60_000 });
    return { ok: true, out: String(out).trim() };
  } catch (e) {
    return { ok: false, out: (String(e.stdout ?? "") + String(e.stderr ?? "")).trim() || String(e.message ?? "failed") };
  }
}
const git = (root, args) => {
  const r = tryGit(root, args);
  if (!r.ok) throw new Error(r.out);
  return r.out;
};

/** `git status --porcelain` lines → paths (a rename keeps its new name). */
export function porcelainPaths(out) {
  return String(out).split(/\r?\n/).filter((l) => l.length > 3).map((l) => {
    const p = l.slice(3);
    const arrow = p.indexOf(" -> ");
    return (arrow >= 0 ? p.slice(arrow + 4) : p).replace(/^"|"$/g, "");
  });
}

/** The ref the branch follows (`origin/main`); a branch with no upstream follows `origin/<branch>`, which is then set. */
export function upstreamOf(root) {
  const u = tryGit(root, ["rev-parse", "--abbrev-ref", "--symbolic-full-name", "@{u}"]);
  if (u.ok && u.out) return u.out;
  const br = tryGit(root, ["rev-parse", "--abbrev-ref", "HEAD"]).out;
  const cand = `origin/${!br || br === "HEAD" ? "main" : br}`;
  if (!tryGit(root, ["rev-parse", "--verify", "--quiet", cand]).ok) return null;
  if (br && br !== "HEAD") tryGit(root, ["branch", `--set-upstream-to=${cand}`]);
  return cand;
}

/**
 * How many tracked files have uncommitted edits, and which of them differ from git only by CR at line ends. Git shows such a
 * file modified although its diff is empty: zemory writes LF over a file checked out as CRLF, and the size no longer matches.
 */
export function eolOnlyChanges(root) {
  // raw output: a porcelain line starts with a space (" M a.txt"), which a trim would cut and shift the path by one
  const raw = execFileSync("git", ["-C", root, "-c", "core.quotepath=false", "status", "--porcelain", "--untracked-files=no"], { encoding: "utf8", windowsHide: true });
  const lines = raw.split(/\r?\n/).filter((l) => l.length > 3);
  const eolOnly = porcelainPaths(lines.filter((l) => l.startsWith(" M ")).join("\n"))
    .filter((p) => tryGit(root, ["diff", "--quiet", "--ignore-cr-at-eol", "--", p]).ok);
  return { changed: lines.length, eolOnly };
}

/**
 * After the pull: a file that differs from git only by its line ends goes back to git's copy, so an update leaves no file
 * marked modified with nothing in its diff (measured 02/01: three, none of them touched by the update). `keep` = the files
 * the person answered "keep mine" for: never touched. Returns the paths put back.
 */
export function restoreEolOnly(root, keep = []) {
  try {
    return eolOnlyChanges(root).eolOnly.filter((p) => !keep.includes(p) && tryGit(root, ["checkout", "--", p]).ok);
  } catch {
    return []; // the update itself went through; a file left marked modified loses nothing
  }
}

/**
 * A branch that cannot fast-forward because this machine has commits of its own. When every one of them is a merge commit
 * and the tracked tree is clean (a file changed only by CR at line ends counts as clean and is put back), one more merge
 * carries the new commits. Measured 30/11 on the second machine: 4.20.0 stopped at the pull, and the hand merge was this.
 */
export function mergeDivergedByMerges(root, remote = "FETCH_HEAD") {
  try {
    const head = git(root, ["rev-parse", "HEAD"]);
    const theirs = git(root, ["rev-parse", remote]);
    const base = tryGit(root, ["merge-base", head, theirs]).out;
    if (!base || base === head || base === theirs) return { kind: "not-diverged" };
    const own = Number(git(root, ["rev-list", "--count", `${theirs}..${head}`])) || 0;
    const content = Number(git(root, ["rev-list", "--count", "--no-merges", `${theirs}..${head}`])) || 0;
    if (content > 0) return { kind: "by-hand", own, why: `${content} commit(s) of this machine carry their own changes` };
    const { changed, eolOnly } = eolOnlyChanges(root);
    if (changed > eolOnly.length) {
      return { kind: "by-hand", own, why: `${changed - eolOnly.length} tracked file(s) have uncommitted edits (a merge abort may not rebuild them)` };
    }
    if (eolOnly.length) git(root, ["checkout", "--", ...eolOnly]);
    if (tryGit(root, ["merge", "--no-edit", theirs]).ok) return { kind: "merged", own };
    tryGit(root, ["merge", "--abort"]);
    return { kind: "conflict", own };
  } catch {
    return { kind: "not-diverged" };
  }
}

/**
 * Files the update adds that already sit untracked in the tree: git refuses to overwrite them ("untracked working tree files
 * would be overwritten"), and the update stops there for good. They are moved into `aside`, path kept, before the update.
 */
export function moveBlockersAside(root, theirs, aside) {
  const added = tryGit(root, ["diff", "--name-only", "--diff-filter=A", "HEAD", theirs]);
  if (!added.ok) return [];
  const moved = [];
  for (const p of added.out.split(/\r?\n/).filter(Boolean)) {
    const at = join(root, p);
    if (!existsSync(at)) continue;
    const to = join(aside, p);
    mkdirSync(dirname(to), { recursive: true });
    renameSync(at, to);
    moved.push(p);
  }
  return moved;
}

/**
 * Bring the branch to the newest commit of its upstream, whatever state the machine is in. Order: already there · a
 * fast-forward · ahead only (nothing to pull) · diverged by merge commits only (one more merge) · anything else - own content
 * commits, a merge that conflicts, a history rewritten upstream - is put on a backup branch (and uncommitted tracked edits in
 * a stash), then the branch is set to the upstream. Returns { ok, note } or { ok: false, error }.
 */
export function pullLatest(root, aside, say = () => {}) {
  const f = tryGit(root, ["fetch", "--prune", "origin"]);
  if (!f.ok) return { ok: false, error: `git fetch failed - is the network up? ${f.out.split(/\r?\n/).slice(-2).join(" | ")}` };
  const up = upstreamOf(root);
  if (!up) return { ok: false, error: "the branch follows no upstream and origin has no branch of that name" };
  const head = git(root, ["rev-parse", "HEAD"]);
  const theirs = git(root, ["rev-parse", up]);
  if (head === theirs) return { ok: true, note: `already at ${up}` };
  const moved = moveBlockersAside(root, theirs, join(aside, "untracked"));
  if (moved.length) say(`  · moved ${moved.length} untracked file(s) the update adds into ${join(aside, "untracked")}: ${moved.slice(0, 5).join(" · ")}`);
  const isAnc = (a, b) => tryGit(root, ["merge-base", "--is-ancestor", a, b]).ok;
  if (isAnc(head, theirs)) {
    const ff = tryGit(root, ["merge", "--ff-only", theirs]);
    if (ff.ok) return { ok: true, note: `fast-forward to ${up}` };
    say(`  · fast-forward refused: ${ff.out.split(/\r?\n/).slice(-2).join(" | ")}`);
  } else if (isAnc(theirs, head)) {
    return { ok: true, note: `this machine is ahead of ${up} - nothing to pull` };
  } else {
    const m = mergeDivergedByMerges(root, theirs);
    if (m.kind === "merged") return { ok: true, note: `merged ${up} into ${m.own} merge commit(s) of this machine` };
    say(`  · diverged from ${up}: ${m.kind === "by-hand" ? m.why : m.kind === "conflict" ? "the merge conflicts" : "no shared history"}`);
  }
  const stamp = new Date().toISOString().replace(/[:.]/g, "-");
  const backup = `selfupdate-backup-${stamp}`;
  if (!tryGit(root, ["branch", backup, "HEAD"]).ok) return { ok: false, error: `could not keep this machine's commits on ${backup}` };
  let stash = "";
  if (tryGit(root, ["status", "--porcelain", "--untracked-files=no"]).out) {
    const s = tryGit(root, ["stash", "push", "-m", `selfupdate-${stamp}`]);
    if (!s.ok) return { ok: false, error: `could not stash the uncommitted edits: ${s.out}` };
    stash = `selfupdate-${stamp}`;
  }
  const r = tryGit(root, ["reset", "--hard", theirs]);
  if (!r.ok) return { ok: false, error: `could not move to ${up}: ${r.out}` };
  return { ok: true, note: `this machine's commits are kept on branch ${backup}${stash ? `, its uncommitted edits in stash "${stash}"` : ""}; the branch now stands on ${up}` };
}

/** The PowerShell line listing `<pid> <name>` of every process whose image lies under `dist`, except `skip`. */
export function underDistScript(dist, skip) {
  const dir = (dist.replace(/[\\/]+$/, "") + "\\").toLowerCase().replace(/'/g, "''");
  return `$d='${dir}'; Get-CimInstance Win32_Process -Property ProcessId,Name,ExecutablePath | ` +
    `Where-Object { $_.ExecutablePath -and $_.ExecutablePath.ToLower().StartsWith($d) -and @(${skip.join(",")}) -notcontains $_.ProcessId } | ` +
    `ForEach-Object { '{0} {1}' -f $_.ProcessId, $_.Name }`;
}

/**
 * Stop every process running from dist/ (Windows): the tray (dist/zemory-tray.exe) and any other dist/zemory.exe hold the
 * folder, and `npm run build` → clean dies on EBUSY. Measured on the second machine 01/12 with the daemon already stopped.
 */
export async function stopOthersUnderDist(root, skip, say = () => {}) {
  if (process.platform !== "win32") return [];
  let out;
  try {
    out = execFileSync("powershell", ["-NoProfile", "-NonInteractive", "-Command", underDistScript(join(root, "dist"), skip)], { encoding: "utf8", windowsHide: true, timeout: 60_000 });
  } catch { return []; }
  const found = String(out).split(/\r?\n/).map((l) => l.trim()).filter((l) => /^\d+ /.test(l));
  for (const l of found) { try { process.kill(Number(l.split(" ")[0])); } catch { /* already gone */ } }
  if (found.length) {
    say(`  · stopped ${found.length} more process(es) running from dist/: ${found.join(" · ")}`);
    await new Promise((r) => setTimeout(r, 1500)); // Windows lets go of the handles a beat later
  }
  return found;
}

/** Does `version` (`20.11.1`) satisfy a range made of `>=a.b.c` and `<a.b.c` parts (the form package.json engines use)? */
export function satisfies(version, range) {
  const num = (s) => String(s).replace(/^v/, "").split(".").map((x) => Number(x) || 0);
  const cmp = (a, b) => { for (let i = 0; i < 3; i++) if ((a[i] ?? 0) !== (b[i] ?? 0)) return (a[i] ?? 0) - (b[i] ?? 0); return 0; };
  const v = num(version);
  for (const part of String(range).trim().split(/\s+/).filter(Boolean)) {
    const m = /^(>=|<=|>|<|=)?v?(\d+(?:\.\d+){0,2})$/.exec(part);
    if (!m) continue;
    const c = cmp(v, num(m[2]));
    const ok = { ">=": c >= 0, "<=": c <= 0, ">": c > 0, "<": c < 0, "=": c === 0, undefined: c === 0 }[m[1]];
    if (!ok) return false;
  }
  return true;
}

/** The Node the build will run against the engines of the package.json just pulled. Returns null when fine, else the reason. */
export function nodeProblem(root, nodeCmd = "node") {
  let range;
  try { range = JSON.parse(readFileSync(join(root, "package.json"), "utf8"))?.engines?.node ?? ""; } catch { return null; }
  if (!range) return null;
  let have;
  try { have = String(execFileSync(nodeCmd, ["-v"], { encoding: "utf8", windowsHide: true, timeout: 30_000 })).trim(); } catch { return null; }
  return satisfies(have, range) ? null : `Node ${have} is outside what this version needs (${range}) - install a Node in that range from nodejs.org, then press Update again`;
}

/** Where the outcome of the last update is kept, for the app to show it after it comes back (data/state/). */
export const LAST_FILE = ["data", "state", "selfupdate-last.json"];

export function writeLast(root, outcome) {
  try {
    const p = join(root, ...LAST_FILE);
    mkdirSync(dirname(p), { recursive: true });
    writeFileSync(p, JSON.stringify({ at: new Date().toISOString(), ...outcome }, null, 2) + "\n");
  } catch { /* the log still holds it */ }
}
