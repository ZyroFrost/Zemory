/**
 * plan/46 §3 ① ② — a change of the laws is made on a branch of its own, `law/<work>`, in a checkout under `data/worktrees/`: the main
 * branch, `dist/` and the running app stay as they are. It is handed in once, when the work is done, whatever the number of commits.
 */
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { cpSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { basename, dirname, join, resolve } from "node:path";
import { STORE_DIR } from "../../docs/store.js";
import { talkOf, transcriptOf, type Talk } from "../../docs/person-word.js";
import { SESSION_NAME } from "../../docs/relayed-word.js";
import { nodeExe } from "../../util/runtime.js";
import { appendReview, newReviewId, reviewsOf, UNDER_WAY, type LawReview } from "./ledger.js";
import { unreadLaws } from "./door.js";
import { typedElsewhere } from "./dossier.js";
import { inScope, isMade, partName } from "./scope.js";

export const MAIN = "main";
export const ROUNDS = 3;
/** Kept out of git here, and read by the tests and the checks (the names HS must not carry): a worktree gets a copy of its own. */
export const TESTS = "backend/test";
const LOCAL = [TESTS, "docs/archive/file-harness-2026-11-22", "data/private-names.txt"];

export const git = (cwd: string, ...args: string[]): string =>
  execFileSync("git", args, { cwd, encoding: "utf8", windowsHide: true, maxBuffer: 256 * 1024 * 1024, stdio: ["ignore", "pipe", "pipe"] }).trimEnd();
export const linesOf = (out: string): string[] => out.split(/\r?\n/).filter(Boolean);
/** One question to git about a list of files of any length, asked a slice at a time: Windows takes no command line over 32,767 letters (26/12: a
 *  change of 1,005 files passed its review and could not be merged). */
export function gitOn(cwd: string, args: string[], files: string[]): string {
  const out: string[] = [];
  for (let i = 0, n = 0; i < files.length; i = n) {
    for (let size = 0; n < files.length && (n === i || size + files[n].length < 20_000); n++) size += files[n].length + 3;
    out.push(git(cwd, ...args, "--", ...files.slice(i, n)));
  }
  return out.filter(Boolean).join("\n");
}

/** The main checkout of the repo a folder stands in: every worktree shares its `.git`. */
export const mainRoot = (cwd: string): string => dirname(resolve(cwd, git(cwd, "rev-parse", "--git-common-dir")));
/** The repo that holds HS: the one a folder stands in, or for a session of any other repo the clone this zemory runs from. */
export function homeOf(cwd: string): string {
  try { const here = mainRoot(cwd); if (existsSync(join(here, "docs_template", "_Store"))) return here; } catch { /* no repo */ }
  return mainRoot(dirname(dirname(STORE_DIR)));
}
/** The repo whose session makes the change, by the folder its transcript began in. */
export function repoOfSession(transcript: string): string {
  const cwd = transcript && /"cwd":"((?:[^"\\]|\\.)*)"/.exec(readFileSync(transcript, "utf8").slice(0, 400_000))?.[1];
  if (!cwd) return "";
  const dir = JSON.parse(`"${cwd}"`) as string;
  try { return basename(mainRoot(dir)); } catch { return basename(dir); }
}
export const branchOf = (work: string): string => `law/${work}`;
/** The folder of a work: `data/worktrees/law-<work>/`; one opened before that slot came stays where it was opened. */
export function treeOf(root: string, work: string): string {
  const old = join(root, ".claude", "worktrees", `law-${work}`);
  return existsSync(old) ? old : join(root, "data", "worktrees", `law-${work}`);
}

/** Opens the work, or gives back the folder of one that is open. */
export function openWork(root: string, work: string): string {
  if (!/^[a-z0-9][a-z0-9-]{1,40}$/.test(work)) throw new Error(`"${work}" is no name for a work: small letters, digits and dashes, 2 to 41 of them`);
  const tree = treeOf(root, work), branch = branchOf(work);
  if (existsSync(tree)) return tree;
  git(root, "worktree", "add", ...(git(root, "branch", "--list", branch) ? [tree, branch] : ["-b", branch, tree, MAIN]));
  for (const d of LOCAL.filter((x) => existsSync(join(root, x)))) cpSync(join(root, d), join(tree, d), { recursive: true, preserveTimestamps: true });
  if (existsSync(join(root, TESTS))) cpSync(join(root, TESTS), testsBefore(tree), { recursive: true });
  return tree;
}

/** The tests as they were when the work began: git does not hold them, so nothing else could tell what the work changed in them. */
export const testsBefore = (tree: string): string => join(resolve(tree, git(tree, "rev-parse", "--git-dir")), "law-tests");
/** A test byte for byte (latin1 loses none, whatever the file holds), null when it is not there. */
export const textOf = (f: string): string | null => { try { return readFileSync(f, "latin1"); } catch { return null; } };
const testNames = (dir: string): string[] => (existsSync(dir) ? readdirSync(dir, { recursive: true, withFileTypes: true }).filter((e) => e.isFile()).map((e) => join(e.parentPath, e.name).slice(dir.length + 1).replace(/\\/g, "/")) : []);

/** The test files the work added, changed or took away. */
export const testsChanged = (tree: string): string[] =>
  [...new Set([...testNames(join(tree, TESTS)), ...testNames(testsBefore(tree))])].filter((f) => textOf(join(tree, TESTS, f)) !== textOf(join(testsBefore(tree), f))).sort();
export const testsSha = (tree: string, files: string[]): string => createHash("sha1").update(files.map((f) => `${f}\0${textOf(join(tree, TESTS, f)) ?? "gone"}`).join("\0")).digest("hex");

/** One test with the changes of both sides in it; null = it goes, undefined = both changed the same lines. */
export function joined(tree: string, root: string, f: string): string | null | undefined {
  const mine = join(tree, TESTS, f), was = join(testsBefore(tree), f), theirs = join(root, TESTS, f), [a, o, b] = [mine, was, theirs].map(textOf);
  if (b === o || b === a) return a;
  if (a === o) return b;
  if (a === null || o === null || b === null) return undefined;
  try { return execFileSync("git", ["merge-file", "-p", mine, was, theirs], { cwd: tree, encoding: "latin1", windowsHide: true, stdio: ["ignore", "pipe", "ignore"] }); } catch { return undefined; }
}
export const putText = (at: string, text: string | null): void => { if (text === null) rmSync(at, { force: true }); else { mkdirSync(dirname(at), { recursive: true }); writeFileSync(at, text, "latin1"); } };

/** Brings into the work what the main checkout changed in its tests since; throws with the ones both sides changed in the same lines. */
function freshTests(root: string, tree: string): void {
  const names = [...new Set([...testNames(join(root, TESTS)), ...testNames(testsBefore(tree))])].filter((f) => textOf(join(root, TESTS, f)) !== textOf(join(testsBefore(tree), f)));
  const next = names.map((f) => [f, joined(tree, root, f)] as const), clash = next.filter(([, text]) => text === undefined).map(([f]) => f);
  if (clash.length) throw new Error(`${clash.join(", ")}: the main checkout and this work changed the same lines of a test. Take over the lines of ${join(root, TESTS)}, copy that file to ${testsBefore(tree)}, then hand it in again`);
  for (const [f, text] of next) { putText(join(tree, TESTS, f), text ?? null); putText(join(testsBefore(tree), f), textOf(join(root, TESTS, f))); }
}

const flat = (t: string): string => t.normalize("NFC").toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();

/** Where the words the agent quotes stand: typed here, by the index of the message, or in another session, where `elsewhere` finds them; one nobody typed is refused. */
export function groundOf(talk: Pick<Talk, "typed">[], quotes: string[], elsewhere: (quote: string) => boolean): Pick<LawReview, "also" | "from"> {
  const also: number[] = [], from: string[] = [];
  for (const q of quotes) {
    const at = flat(q).length < 2 ? -1 : talk.map((t) => flat(t.typed).includes(flat(q))).lastIndexOf(true);
    if (at >= 0) also.push(at);
    else if (elsewhere(q)) from.push(q);
    else throw new Error(`the person did not type "${q}" in this session: quote their words as they stand, or leave --words out. Typed in another one => put its name before them: --words "<session>: <their words>"`);
  }
  return { ...(also.length ? { also } : {}), ...(from.length ? { from } : {}) };
}

/** Does a hand-in quote words of the person that no earlier one of this same change (`before`) put forward? A longer or shorter cut of a quote is
 *  the same words. (28/12: a change came back asking for their words from another session, and handing it in with them was refused as unchanged.) */
export function newWords(ground: Pick<LawReview, "also" | "from">, before: Pick<LawReview, "also" | "from">[]): boolean {
  const bare = (q: string): string => flat(q.replace(SESSION_NAME, "")), old = before.flatMap((r) => r.from ?? []).map(bare);
  return (ground.also ?? []).some((i) => !before.some((r) => r.also?.includes(i))) || (ground.from ?? []).map(bare).some((q) => !old.some((w) => w.includes(q) || q.includes(w)));
}

/** Builds the sets again in the folder of a work, with the code built there, and commits the copies that came out different. Nothing built there
 *  yet, or a commit that does not go through: the copies stay as they are, the checks lay them down and the merge builds them anew. */
export function rebuildSets(tree: string): void {
  const cli = join(tree, "dist", "cli.js");
  if (!existsSync(cli)) return;
  try { execFileSync(nodeExe(), [cli, "store", "assemble"], { cwd: tree, windowsHide: true, stdio: "ignore", timeout: 600_000 }); } catch { return; }
  const made = linesOf(git(tree, "--no-optional-locks", "-c", "core.quotepath=false", "status", "--porcelain", "-uall")).map((l) => l.slice(3).replace(/^.* -> /, "").replace(/^"|"$/g, "")).filter(isMade);
  if (!made.length) return;
  try { gitOn(tree, ["add"], made); git(tree, "commit", "-q", "-m", `Sets rebuilt from HS: ${MAIN} was brought into this work`); } catch { try { git(tree, "reset", "-q"); } catch { /* nothing was staged */ } }
}

/** What is checked and read is what the main branch will hold: whatever came into it since is brought into the work. Both changed the same lines of
 *  a copy a machine makes from HS and of nothing else: the main branch's copy is taken and the sets are built again, by `rebuild`, and the work
 *  goes on (26/12: two changes went back for such copies alone, one of them for the third time). Throws with what both changed besides. */
export function bringUp(root: string, work: string, rebuild = rebuildSets): Required<Pick<LawReview, "base" | "head" | "files" | "tests" | "testsSha">> {
  const tree = treeOf(root, work), branch = branchOf(work);
  if (git(root, "merge-base", MAIN, branch) !== git(root, "rev-parse", MAIN)) {
    try { git(tree, "merge", "--no-edit", "-q", MAIN); } catch {
      const same = linesOf(git(tree, "-c", "core.quotepath=false", "diff", "--name-only", "--diff-filter=U")), own = same.filter((f) => !isMade(f));
      let settled = same.length > 0 && !own.length;
      if (settled) try {
        for (const f of same) try { git(tree, "restore", "--source", MAIN, "--staged", "--worktree", "--", f); } catch { git(tree, "rm", "-q", "-f", "--", f); } // the main branch has it no more
        git(tree, "commit", "--no-edit", "-q");
      } catch { settled = false; }
      if (!settled) {
        try { git(tree, "merge", "--abort"); } catch { /* it had not begun */ }
        const copies = same.length - own.length;
        throw new Error(`${MAIN} has changed the same lines of ${own.slice(0, 5).join(", ") || (copies ? `${copies} set copies` : "this work")}${own.length > 5 ? ` and ${own.length - 5} more` : ""} since it began: run \`git merge ${MAIN}\` in ${tree}, settle them, commit, then hand it in again${copies && own.length ? `. ${copies} more are copies a machine makes from HS: take the copy of ${MAIN} for each (\`git checkout ${MAIN} -- <file>\`) and build the sets again (\`node dist/cli.js store assemble\`)` : ""}`);
      }
      rebuild(tree);
    }
  }
  freshTests(root, tree);
  // --no-renames: a moved law is one that goes and one that comes, and both sides are written
  const base = git(root, "rev-parse", MAIN), head = git(root, "rev-parse", branch), files = linesOf(git(root, "-c", "core.quotepath=false", "diff", "--name-only", "--no-renames", base, head)), tests = testsChanged(tree);
  if (!files.some(inScope)) files.push(...unreadLaws(root).keys()); // no law of its own: it hands in what came into the main branch unread
  if (!files.some(inScope)) throw new Error("nothing on this branch is a law, a frame or guard code: it needs no review, commit it on the main branch as usual");
  return { base, head, files, tests, testsSha: testsSha(tree, tests) };
}

/** Hands the work in. Throws with what is missing; nothing is written then. */
export function submitWork(root: string, work: string, o: { what: string; session: string; words?: string[]; undoes?: string }): LawReview {
  const tree = treeOf(root, work);
  if (!existsSync(tree)) throw new Error(`no work "${work}" is open here`);
  if (!o.what.trim()) throw new Error("say in one line what the change does");
  const dirty = linesOf(git(tree, "status", "--porcelain"));
  if (dirty.length) throw new Error(`${dirty.length} file(s) in ${tree} are not committed: ${dirty.slice(0, 5).map((l) => l.slice(3)).join(", ")}`);
  const up = bringUp(root, work), file = transcriptOf(o.session), talk = file ? talkOf(file) : [], said = talk.length, ground = groundOf(talk, o.words ?? [], (q) => !!file && typedElsewhere(file, q).length > 0), last = reviewsOf(root, work).at(-1);
  if (last && UNDER_WAY.includes(last.status)) throw new Error(`${last.id} of this work is ${last.status} already`);
  const spoken = !last || last.session !== o.session || said > last.said;
  if (last?.status === "aside" && !spoken) throw new Error(`this work came back ${ROUNDS} times and is set aside: it waits for the person's word`);
  const same = (r: LawReview): boolean => r.head === up.head && r.testsSha === up.testsSha;
  // words answer only a change that came back for want of them: never a red check, nor one a reader found unsafe or too wide
  const answered = last?.status === "noword" && newWords(ground, reviewsOf(root, work).filter(same).map((r) => (r.session === o.session ? r : { from: r.from }))); // an index counts in its own session
  if (last && same(last) && !spoken && !answered) throw new Error(`nothing has changed since ${last.id}: ${last.reason ?? last.status}`);
  const review: LawReview = {
    id: newReviewId(), work, root, repo: repoOfSession(file) || basename(root), ...up, what: o.what.trim(), session: o.session, said, ...ground, ...(o.undoes ? { undoes: o.undoes } : {}),
    parts: [...new Set(up.files.filter(inScope).map(partName))], round: last?.status === "returned" ? last.round + (last.free ? 0 : 1) : 1, // a round it lost to the main branch is not counted
    createdAt: new Date().toISOString(), status: "waiting",
  };
  appendReview(review);
  return review;
}

/** Closes a work whose change is merged or given up: its folder goes, its branch stays unless it is merged. */
export function closeWork(root: string, work: string, merged = false): void {
  const tree = treeOf(root, work);
  if (existsSync(tree)) try { git(root, "worktree", "remove", "--force", tree); } catch { rmSync(tree, { recursive: true, force: true, maxRetries: 3, retryDelay: 200 }); git(root, "worktree", "prune"); } // git gives up halfway on a folder in use
  if (merged) git(root, "branch", "-D", branchOf(work));
}
