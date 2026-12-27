/**
 * plan/46 §3 — once the gate is on, a law comes into the main branch through a review only, and three doors see to it: the guard refuses a law
 * written anywhere but in a work of its own (guard-src-14.ts), the commit hook refuses one committed outside a work (the same file), and what came
 * in with no review goes nowhere: no sync takes it (docs/kit-apply.ts), no push sends it. The generated guards hold these functions by their own
 * toString(), like docs/person-word.ts: they bring fs, path and cp, and an error in here never blocks.
 */
import cp from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { lettersDir } from "../../docs/person-letter.js";
import { scriptOf } from "../../docs/person-word.js";
import { SCOPE } from "./scope.js";

/** The commit of the main branch after which a law needs its review; "" = the gate is not on yet. */
export const LAW_GATE = { since: "fe20fc5c1dff96197853f1ec0fd323d5ea479eee" };
const LAW_SCOPE = new RegExp(SCOPE, "i");
/** Where a file of that scope can stand. */
const LAW_ROOTS = ["docs_template/_Store/01_LAW", "docs/agent/01_LAW/_Cons", "backend/src"];

/** This machine's own folder of the reviews, beside the mailbox. */
export function reviewsDir(): string {
  return process.env.ZEMORY_REVIEWS_STATE || path.join(lettersDir(), "..", "..", "state", "reviews");
}
/** Is the gate on here? `zemory gates off` leaves the file on the person's word, for the day the gate itself is what breaks. */
export function gateOn(): boolean {
  return LAW_GATE.since !== "" && !fs.existsSync(path.join(reviewsDir(), "off.json"));
}

/** The checkout a path stands in, "" for none: the nearest folder above it that git knows. */
export function checkoutOf(abs: string): string {
  let dir = abs.replace(/\\/g, "/");
  while (dir.includes("/")) { dir = dir.slice(0, dir.lastIndexOf("/")); if (fs.existsSync(dir + "/.git")) return dir; }
  return "";
}
/** Does a path lie in a work of the gate, `data/worktrees/law-<work>/` (`.claude/worktrees/` for one opened before that slot came)? */
export function inWork(abs: string): boolean {
  return /\/(?:data|\.claude)\/worktrees\/law-[^/]+$/.test(checkoutOf(abs));
}
/** The path a file of the gate's scope has in the checkout of HS it stands in, "" for any other file. */
export function lawPath(abs: string): string {
  const root = checkoutOf(abs), rel = abs.slice(root.length + 1).replace(/\\/g, "/");
  return root && (LAW_SCOPE.test(rel) || LAW_SCOPE.test(rel + "/")) && fs.existsSync(root + "/docs_template/_Store") ? rel : "";
}
/** A file of the gate's scope in a work of the clone that holds HS: a reviewer judges it at the hand-in, so no word and no flag is asked now. Every
 *  other file there (a skill, a ledger, a plan), and a folder of that name in any other repo, is asked for as anywhere else. */
export function judgedLater(abs: string): boolean {
  return gateOn() && inWork(abs) && lawPath(abs) !== "";
}
/** Does the main branch behind a work hold this commit already? Then bringing it into the work decides nothing. */
export function heldByMain(top: string, ref: string): boolean {
  const main = top.replace(/\\/g, "/").replace(/\/(?:data|\.claude)\/worktrees\/law-[^/]+\/?$/, "");
  return inWork(top + "/") && askGit(main, ["rev-list", "--count", "HEAD.." + ref]).trim() === "0";
}
/** The laws among these paths that are written outside a work. */
export function lawsOutside(paths: string[]): string[] {
  return [...new Set(paths.filter((p) => !inWork(p)).map(lawPath).filter(Boolean))];
}

/** What git answers in a checkout, "" when it can not. */
export function askGit(top: string, args: string[], input = ""): string {
  try { return cp.execFileSync("git", args, { cwd: top, input, encoding: "utf8", windowsHide: true, maxBuffer: 64 * 1024 * 1024, stdio: ["pipe", "pipe", "ignore"] }); } catch { return ""; }
}
/** The object each `<commit>:<path>` names, "" for one that is not there. */
export function blobsOf(top: string, names: string[]): string[] {
  const rows = askGit(top, ["cat-file", "--batch-check=%(objectname)"], names.join("\n") + "\n").split("\n");
  return names.map((_, i) => (/^[0-9a-f]{40,64}$/.test((rows[i] || "").trim()) ? rows[i].trim() : ""));
}
/** The staged files a merge takes as they stand on the remote, or, in a work, on the main branch: decided and read there. */
export function broughtIn(top: string, files: string[]): Set<string> {
  const other = files.length ? askGit(top, ["rev-parse", "-q", "--verify", "MERGE_HEAD"]).trim() : "";
  if (!other || !(askGit(top, ["branch", "-r", "--contains", other]).trim() || heldByMain(top, other))) return new Set();
  const at = blobsOf(top, files.flatMap((f) => [":" + f, other + ":" + f]));
  return new Set(files.filter((_, i) => at[2 * i] === at[2 * i + 1]));
}
/** The staged laws a commit in this checkout must not carry: every one, but those a merge brings in as they were read. A moved law counts at the
 *  place it leaves too. */
export function lawsStaged(top: string): string[] {
  const laws = inWork(top + "/") ? [] : askGit(top, ["diff", "--cached", "--name-only", "--no-renames", "-z"]).split("\0").filter((f) => LAW_SCOPE.test(f)), taken = broughtIn(top, laws);
  return laws.filter((f) => !taken.has(f));
}
/** The laws, the constitution and the guard code whose content at this tip nobody read, each with the commit that holds the last content of it that was read: what the newest review of
 *  that file let in, or what stood there when the gate came on. What the remote holds was read where it was made. */
export function unreadLaws(top: string, tip = "HEAD"): Map<string, string> {
  const since = LAW_GATE.since, read = new Map<string, string>();
  if (!gateOn()) return read;
  for (const f of askGit(top, ["diff", "--name-only", "--no-renames", "-z", since, tip, "--", ...LAW_ROOTS]).split("\0")) if (LAW_SCOPE.test(f)) read.set(f, since);
  if (!read.size) return read;
  const filesOf = new Map<string, string[]>();
  let ledger = "";
  try { ledger = fs.readFileSync(path.join(reviewsDir(), "reviews.jsonl"), "utf8"); } catch { /* no review yet */ }
  for (const line of ledger.split("\n")) {
    let ev: { id?: string; files?: string[]; commit?: string };
    try { ev = JSON.parse(line); } catch { continue; }
    if (!ev || !ev.id) continue;
    if (ev.files) filesOf.set(ev.id, ev.files);
    if (ev.commit) for (const f of filesOf.get(ev.id) || []) if (read.has(f)) read.set(f, ev.commit);
  }
  const all = [...read], at = blobsOf(top, [...all.flatMap(([f, sha]) => [tip + ":" + f, sha + ":" + f, "origin/main:" + f]), "origin/main^{tree}"]), remote = at[at.length - 1] !== "";
  return new Map(all.filter((_, i) => at[3 * i] !== at[3 * i + 1] && !(remote && at[3 * i] === at[3 * i + 2])));
}

export const GATE_WHY = " - a law changes in a work of its own, never here (Do 6). `zemory gates open <work>` gives its folder: make the change there and commit it, then " +
  "`zemory gates submit <work> --what \"<one line>\"`. The app checks it, a reviewer reads it against what the person typed, and it is merged and sent to every repo by itself; the answer " +
  "comes by letter. Changed here already => carry the diff over into that folder and put this file back. There is no flag for this.";
export const UNREAD_WHY = " - the main branch holds words of these that no review let in, and once pushed they count as read on every machine. `zemory gates open <work>` gives a folder: " +
  "hand it in as it is to have them read now, or put them back there first with `git checkout <commit> -- <path>`, from the commit named here. There is no flag for this.";
export const STEALTH_WHY = " on a commit goes past the commit hook, which reads what the commit carries; on `zemory gates` it hides whose words the gate goes by. There is no flag for this.";
export const LEDGER_WHY = "the reviews of the laws are the app's own to run and to write down (Do 6): hand a change in with `zemory gates submit` and it is read by itself. There is no flag for this.";
/** All of the above for the generated guards. */
export const lawDoorSource = (): string => scriptOf({ LAW_GATE, LAW_SCOPE, LAW_ROOTS, GATE_WHY, UNREAD_WHY, STEALTH_WHY, LEDGER_WHY }, {}, [reviewsDir, gateOn, checkoutOf, inWork, lawPath, judgedLater, heldByMain, lawsOutside, askGit, blobsOf, broughtIn, lawsStaged, unreadLaws]);
