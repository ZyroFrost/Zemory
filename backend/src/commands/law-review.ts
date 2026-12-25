// `zemory gates open|submit|reviews|close|review` - a change of the laws on a branch of its own, and its way through the review (plan/46):
//
//   open <work>                                    a worktree on branch law/<work>: edit and commit there, the laws in force stay as they are
//   submit [<work>] --what "<one line>" [--words "<their words>"]...   hands the whole work in once, when it is done
//   reviews [--json] [--last <n>]                  the ledger, newest first
//   close <work>                                   gives a work up: its folder goes, its branch stays
//   undo <id> --words "<their words>"              the person wants a merged change out again: a work that takes it back, handed in at once
//   review <id> · merge <id>                       (internal) the hidden processes, started by the daemon
import { constants, setPriority } from "node:os";
import { basename } from "node:path";
import { runMerge, runReview } from "../modules/review/flow.js";
import { listReviews, type LawReview } from "../modules/review/ledger.js";
import { undoWork } from "../modules/review/merge.js";
import { branchOf, closeWork, git, homeOf, openWork, submitWork, treeOf } from "../modules/review/worktree.js";
import { flagValue, positionalArgs } from "./_shared.js";

export const REVIEW_VERBS = ["open", "submit", "reviews", "close", "undo", "review", "merge"];
const USAGE = [
  "usage: zemory gates open <work>",
  '       zemory gates submit [<work>] --what "<one line, in the person\'s language>" [--words "<the person\'s words, verbatim>"]...',
  "       zemory gates reviews [--json] [--last <n>] | close <work>",
  '       zemory gates undo <id> --words "<the person\'s words that ask for it, verbatim>"',
];
const VALUE_FLAGS = new Set(["--what", "--words", "--last"]);

/** The work whose worktree the command stands in. */
const workHere = (): string => /^law-(.+)$/.exec(basename(git(process.cwd(), "rev-parse", "--show-toplevel")))?.[1] ?? "";
const values = (args: string[], flag: string): string[] => args.flatMap((a, i) => (a === flag && args[i + 1] ? [args[i + 1]] : []));

const line = (r: LawReview): string =>
  `  ${r.id}  ${r.status.padEnd(8)} ${r.work}  ${r.parts.slice(0, 3).join(", ")}${r.parts.length > 3 ? ` +${r.parts.length - 3}` : ""}  ${r.about ?? r.what}${[r.reason, r.hold].filter(Boolean).map((x) => `\n      ${x}`).join("")}`;

export async function cmdLawReview(verb: string, args: string[]): Promise<void> {
  try {
    const known = args.filter((a) => a.startsWith("--") && !VALUE_FLAGS.has(a) && a !== "--json"), root = homeOf(process.cwd()), [first] = positionalArgs(args, VALUE_FLAGS);
    if (known.length) throw new Error(`unknown flag ${known.join(" ")}\n${USAGE.join("\n")}`);
    if (verb === "reviews") {
      const all = listReviews().reverse().slice(0, Number(flagValue(args, "--last")) || 10);
      if (args.includes("--json")) console.log(JSON.stringify(all, null, 2));
      else console.log(all.length ? all.map(line).join("\n") : "zemory gates: no law change has been handed in on this machine");
      return;
    }
    if (verb === "review" || verb === "merge") {
      if (!first) throw new Error(`usage: zemory gates ${verb} <id>`);
      try { setPriority(constants.priority.PRIORITY_BELOW_NORMAL); } catch { /* it runs all the same, it just does not yield */ }
      console.log(line(await (verb === "review" ? runReview : runMerge)(first)));
      return;
    }
    if (verb === "undo") {
      if (!first) throw new Error(USAGE.join("\n"));
      const r = undoWork(first, process.env.CLAUDE_CODE_SESSION_ID ?? "", values(args, "--words"));
      console.log(`zemory gates: ${r.id} takes it out and is handed in like any change; the answer comes by letter. Go on with other work.`);
      return;
    }
    const work = first ?? (verb === "submit" ? workHere() : "");
    if (!work) throw new Error(USAGE.join("\n"));
    if (verb === "open") {
      const tree = openWork(root, work);
      console.log(`zemory gates: ${branchOf(work)} is open in ${tree}\n  edit and commit there; done with the whole work => zemory gates submit ${work} --what "<one line>"`);
    } else if (verb === "close") {
      closeWork(root, work);
      console.log(`zemory gates: ${treeOf(root, work)} is gone; ${branchOf(work)} stays`);
    } else {
      const session = process.env.CLAUDE_CODE_SESSION_ID;
      if (!session) throw new Error("a change is handed in from a session of an agent (CLAUDE_CODE_SESSION_ID is not set)");
      const r = submitWork(root, work, { what: flagValue(args, "--what") ?? "", session, words: values(args, "--words") });
      console.log(`zemory gates: ${r.id} handed in (${r.parts.length} part(s), round ${r.round}). The app checks and reads it by itself; the verdict comes by letter. Go on with other work.`);
    }
  } catch (e) {
    console.log(`zemory gates ${verb}: ${e instanceof Error ? e.message : String(e)}`);
    process.exitCode = 1;
  }
}
