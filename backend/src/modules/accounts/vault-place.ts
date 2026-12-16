/**
 * Where the login vault may live (Rule_Gate_21: a login lives outside every repo). Its default sits beside zemory's data dir;
 * when that dir is inside a git worktree (the PC, 14/12: data dir `<repo>/data` put `<repo>/credentials/accounts/*.credentials.json`
 * untracked in the repo, one `git add -A` from a pushed token) the vault goes to `~/.zemory/credentials/accounts` instead, and
 * the files already written inside the repo are moved there whole (copy, then remove), once per process.
 */
import { copyFileSync, existsSync, mkdirSync, readdirSync, rmSync, statSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join } from "node:path";
import { projectCeilings } from "../../core/config.js";

/** The nearest folder at or above `dir` holding `.git` (a repo or a worktree), or null. The climb never enters a ceiling
 *  folder (`ZEMORY_PROJECT_CEILING`, the same rule as findProjectRoot): the test runner's temp folder lies inside this repo, and
 *  without the ceiling every fixture vault there read as "inside a repo" (16/12: two accounts-vault-place cases red in the gate). */
export function gitRootOf(dir: string): string | null {
  const ceilings = projectCeilings();
  for (let p = dir; ; p = dirname(p)) {
    if (existsSync(join(p, ".git"))) return p;
    const parent = dirname(p);
    if (parent === p || ceilings.has(parent.toLowerCase())) return null;
  }
}

/** `~/.zemory/credentials/accounts`, or `~/.zemory-credentials/accounts` when `~/.zemory` itself leads into a repo (a junction). */
export const homeVault = (home = homedir()): string => {
  const first = join(home, ".zemory", "credentials", "accounts");
  return gitRootOf(dirname(first)) ? join(home, ".zemory-credentials", "accounts") : first;
};

function moveTree(from: string, to: string): number {
  let n = 0;
  for (const name of readdirSync(from)) {
    const a = join(from, name), b = join(to, name);
    if (statSync(a).isDirectory()) { mkdirSync(b, { recursive: true }); n += moveTree(a, b); continue; }
    if (!existsSync(b)) { mkdirSync(to, { recursive: true }); copyFileSync(a, b); rmSync(a); n++; } // a name both places hold stays (logged)
  }
  return n;
}

const leftFiles = (d: string): number => readdirSync(d).reduce((n, x) => n + (statSync(join(d, x)).isDirectory() ? leftFiles(join(d, x)) : 1), 0);
const moved = new Set<string>();

/** The vault folder for a default place: kept when it is outside every repo, else the home vault (files moved out once). */
export function placeVault(defaultDir: string, home = homedir(), log: (m: string) => void = () => {}): string {
  if (!gitRootOf(dirname(defaultDir))) return defaultDir;
  const safe = homeVault(home);
  if (!moved.has(defaultDir) && existsSync(defaultDir)) {
    moved.add(defaultDir);
    try {
      const n = moveTree(defaultDir, safe);
      const left = leftFiles(defaultDir);
      if (!left) rmSync(defaultDir, { recursive: true, force: true });
      log(`accounts: the login vault sat inside a repo (${defaultDir}); ${n} file(s) moved to ${safe}${left ? `; ${left} left there, ${safe} already holds a file of that name` : ""}`);
    } catch (e) { log(`accounts: moving the vault out of the repo failed: ${e instanceof Error ? e.message : e}`); }
  }
  return safe;
}
