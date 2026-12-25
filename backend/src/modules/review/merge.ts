/**
 * plan/46 §3 ⑤ ⑨ — a change that passed enters the main branch by the app's own hand, as one commit that carries the id of its review; what
 * takes one out again is a change like any other and comes the same way. Then it is put into force: the compiled code in `dist/`, the sets and
 * this repo by `zemory sync`; the other repos follow with the daemon's own pass (jobs/repo-autoupdate.ts). The person's words stay in the ledger:
 * this repo is public.
 */
import { execFileSync } from "node:child_process";
import { copyFileSync, existsSync, mkdirSync, rmSync } from "node:fs";
import { dirname, join } from "node:path";
import { getReview, reviewsDir, type LawReview } from "./ledger.js";
import { runNode } from "./machine-checks.js";
import { inScope, isMade } from "./scope.js";
import { git, joined, linesOf, MAIN, openWork, putText, submitWork, TESTS, textOf } from "./worktree.js";

/** The files that are changed and not committed in a checkout. */
export const changedIn = (root: string): string[] =>
  linesOf(git(root, "--no-optional-locks", "-c", "core.quotepath=false", "status", "--porcelain", "-uall")).map((l) => l.slice(3).replace(/^.* -> /, "").replace(/^"|"$/g, ""));

/** The line of a commit message that says which review let the change in; only the app writes it. */
export const TRAILER = "Law-Review";
const NONE = "0".repeat(40);

/** One commit on top of the main branch with `files` as they stand in the commit `from`. Branch, index and working tree move together: git refuses
 *  the whole step when someone has a change of their own in one of these files or committed meanwhile, and keeps what they changed elsewhere. */
export function commitOnMain(root: string, files: string[], from: string, message: string): string {
  const on = git(root, "rev-parse", MAIN), index = join(git(root, "rev-parse", "--absolute-git-dir"), `law-index-${process.pid}`);
  const ask = (args: string[], input?: string): string =>
    execFileSync("git", args, { cwd: root, input, encoding: "utf8", windowsHide: true, maxBuffer: 256 * 1024 * 1024, stdio: ["pipe", "pipe", "pipe"], env: { ...process.env, GIT_INDEX_FILE: index } }).trim();
  try {
    ask(["read-tree", on]);
    const there = new Map(ask(["ls-tree", "-r", "-z", "--full-tree", from]).split("\0").filter(Boolean).map((l) => { const [meta, path] = l.split("\t"), [mode, , sha] = meta.split(" "); return [path, `${mode} ${sha}\t${path}`] as const; }));
    ask(["update-index", "-z", "--index-info"], files.map((f) => `${there.get(f) ?? `0 ${NONE}\t${f}`}\0`).join(""));
    const commit = ask(["commit-tree", ask(["write-tree"]), "-p", on, "-F", "-"], message);
    git(root, "merge", "--ff-only", "-q", commit);
    return commit;
  } finally {
    rmSync(index, { force: true });
  }
}

/** The commit that let this review in, when the main branch has it already: a merge whose process died before the ledger knew. */
export const mergedAs = (r: LawReview): string => git(r.root, "log", "-1", "--format=%H", "--fixed-strings", `--grep=${TRAILER}: ${r.id}`, `${r.base}..${MAIN}`);

/** The message of the one commit: what the commits of the work said, the review, and who wrote them. */
export function messageOf(r: LawReview): string {
  const said = git(r.root, "log", "--no-merges", "--reverse", "--format=%s%x00%b%x01", `${r.base}..${r.head}`).split("\u0001").map((x) => x.trim()).filter(Boolean).map((x) => x.split("\0"));
  const by = /^Co-Authored-By: .+$/gim, makers = [...new Set(said.flatMap(([, body]) => (body ?? "").match(by) ?? []))], subjects = said.map(([s]) => s);
  const body = said.length === 1 ? (said[0][1] ?? "").replace(by, "").trim() : subjects.map((s) => `- ${s}`).join("\n");
  return `${[said.length === 1 ? subjects[0] : `law/${r.work}: ${subjects.at(-1)}`, ...(body ? [body] : []), [`${TRAILER}: ${r.id}`, ...makers].join("\n")].join("\n\n")}\n`;
}

type Sides = Record<string, { was: string | null; laid: string | null }>;
const sidesFile = (id: string): string => join(reviewsDir(), id, "tests.json");
const sidesOf = (id: string): Sides => { const text = textOf(sidesFile(id)); return text ? JSON.parse(text) as Sides : {}; };

/** Lays the tests that come with the change in the main checkout; both sides are kept for the day it is taken out. Run again it does only what is left. */
export function layTests(r: LawReview, tree: string): void {
  if (!r.tests?.length) return;
  if (!existsSync(sidesFile(r.id))) putText(sidesFile(r.id), JSON.stringify(Object.fromEntries(r.tests.map((f) => { const was = textOf(join(r.root, TESTS, f)), laid = joined(tree, r.root, f); return [f, { was, laid: laid === undefined ? was : laid }]; }))));
  for (const [f, s] of Object.entries(sidesOf(r.id))) if (textOf(join(r.root, TESTS, f)) === s.was) putText(join(r.root, TESTS, f), s.laid);
}

/** The person wants a merged change out again: a work of its own that takes it back, handed in like any other, so their word is read by the
 *  reviewer and not by the one who asks. Throws with the folder when later work stands on it. */
export function undoWork(id: string, session: string, words: string[]): LawReview {
  const r = getReview(id);
  if (!r?.commit || r.status !== "merged") throw new Error(`${id}: only a merged change can be taken out`);
  const work = `undo-${r.id}`, tree = openWork(r.root, work);
  if (git(tree, "rev-parse", "HEAD") === git(tree, "merge-base", MAIN, "HEAD")) {
    for (const [f, s] of Object.entries(sidesOf(r.id))) if (textOf(join(tree, TESTS, f)) === s.laid) putText(join(tree, TESTS, f), s.was);
    try { git(tree, "revert", "--no-edit", r.commit); } catch { throw new Error(`later work stands on ${r.id}: settle the lines in ${tree}, \`git add\` them, \`git revert --continue\`, then run this again`); }
  }
  return submitWork(r.root, work, { what: `takes out: ${r.about ?? r.what}`, session, words, undoes: r.id });
}

const IN_FORCE = /^(?:docs_template\/_Store\/|backend\/src\/(?:docs|modules\/(?:guard|rule-hooks))\/)/;
/** What `zemory sync` writes in this repo besides the sets. */
const BY_SYNC = /^(?:docs\/agent\/|docs\/\.harness\.json$|\.claude\/|scripts\/|(?:AGENTS|CLAUDE)\.md$)/;

const WAITS = "Bộ mẫu chờ phần HS khác chưa xong";

/** Puts into force what the main branch now holds in these files. Returns what it still waits for, "" when nothing; `held` = its last answer. */
export async function putInForce(root: string, files: string[], title: string, held = ""): Promise<string> {
  if (held.startsWith(WAITS) && changedIn(root).some((f) => f.startsWith("docs_template/_Store/"))) return held; // that part is still open: nothing to run again yet
  const code = files.filter((f) => /^backend\/src\/.+\.ts$/.test(f)), dist = join(root, "dist");
  if (code.length && existsSync(dist)) {
    // compiled from what is committed: the main checkout may hold someone's half-done work
    const at = join(root, ".claude", "worktrees", "law-build");
    if (existsSync(at)) git(root, "worktree", "remove", "--force", at);
    git(root, "worktree", "add", "-q", "--detach", at, MAIN);
    try {
      const tsc = await runNode([join(root, "node_modules", "typescript", "bin", "tsc"), "-p", at, "--outDir", join(at, "dist")], at);
      if (tsc.code !== 0) return `Mã mới chưa dựng được: ${tsc.out.trim().split("\n")[0].slice(0, 300)}`;
      for (const f of code) for (const ext of [".js", ".d.ts"]) {
        const rel = f.slice("backend/src/".length).replace(/\.ts$/, ext), from = join(at, "dist", rel), to = join(dist, rel);
        if (existsSync(from)) { mkdirSync(dirname(to), { recursive: true }); copyFileSync(from, to); } else rmSync(to, { force: true });
      }
    } finally {
      git(root, "worktree", "remove", "--force", at);
    }
  }
  if (!files.some((f) => IN_FORCE.test(f)) || !existsSync(join(dist, "cli.js"))) return "";
  const before = new Set(changedIn(root)), sync = await runNode([join(dist, "cli.js"), "sync"], root, process.env, 900_000);
  const made = changedIn(root).filter((f) => !before.has(f) && !inScope(f) && (isMade(f) || BY_SYNC.test(f)));
  if (made.length) {
    const list = made.join("\0"), named = ["--pathspec-from-file=-", "--pathspec-file-nul"];
    const give = (...args: string[]): void => void execFileSync("git", [...args, ...named], { cwd: root, input: list, windowsHide: true, stdio: ["pipe", "pipe", "pipe"], maxBuffer: 64 * 1024 * 1024 });
    try { give("add"); give("commit", "-q", "-m", `Sets and this repo brought up to HS: ${title}`); } catch (e) {
      try { give("reset", "-q"); } catch { /* nothing was staged */ }
      return `Bản dựng lại chưa commit được: ${String((e as { stderr?: Buffer }).stderr ?? (e as Error).message).trim().slice(0, 300)}`;
    }
  }
  const waits = /^.*waits on \d+ (?:uncommitted|unread) HS path.*$/m.exec(sync.out)?.[0].trim();
  if (waits) return `${WAITS}: ${waits.slice(0, 300)}`;
  return sync.code === 0 ? "" : `Đồng bộ chưa xong: ${sync.out.trim().split("\n").at(-1)?.slice(0, 300) ?? ""}`;
}
