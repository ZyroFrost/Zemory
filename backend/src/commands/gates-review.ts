// `zemory gates open|submit|reviews|close|review` - a change of the laws on a branch of its own, and its way through the review (plan/46):
//
//   open <work>                                    a worktree on branch law/<work>: edit and commit there, the laws in force stay as they are
//   submit [<work>] --what "<one line>" [--words "<their words>"]...   hands the whole work in once, when it is done; words typed in another session: "<session>: <their words>"
//   reviews [--json] [--last <n>]                  the ledger, newest first
//   close <work>                                   gives a work up: its folder goes, its branch stays
//   undo <id> --words "<their words>"              the person wants a merged change out again: a work that takes it back, handed in at once
//   answer <id>                                    the reviewer was not sure and the person was asked: their answer in this session merges it or sets it aside
//   off | on                                       the gate itself, on this machine; off only when the person typed "tắt cổng" in this session
//   review <id> · merge <id>                       (internal) the hidden processes, started by the daemon
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { constants, setPriority } from "node:os";
import { basename, join } from "node:path";
import { findDoorPart, learnGate, type LearnOptions, type LearnResult } from "../docs/gate-learn.js";
import { ASKS, clausesOf, talkOf, transcriptOf } from "../docs/person-word.js";
import { tellPerson } from "../modules/agents/notify.js";
import { gateOn, lawPath, reviewsDir } from "../modules/review/door.js";
import { readAnswer } from "../modules/review/answer.js";
import { runMerge, runReview } from "../modules/review/flow.js";
import { codeOf, listReviews, type LawReview } from "../modules/review/ledger.js";
import { undoWork } from "../modules/review/merge.js";
import { branchOf, closeWork, git, homeOf, openWork, submitWork, treeOf } from "../modules/review/worktree.js";
import { flagValue, positionalArgs } from "./_shared.js";

export const REVIEW_VERBS = ["open", "submit", "reviews", "close", "undo", "answer", "off", "on", "review", "merge"];
const USAGE = [
  "usage: zemory gates open <work>",
  '       zemory gates submit [<work>] --what "<one line, in the person\'s language>" [--words "<the person\'s words, verbatim>"]...   (typed in another session: "<session>: <their words>")',
  "       zemory gates reviews [--json] [--last <n>] | close <work>",
  '       zemory gates undo <id> --words "<the person\'s words that ask for it, verbatim>"',
  "       zemory gates answer <id>   (once the person answered the question about it in this session)",
  "       zemory gates off | on   (off: once the person typed \"tắt cổng\" in this session)",
];
const VALUE_FLAGS = new Set(["--what", "--words", "--last"]);

/** The work whose worktree the command stands in. */
const workHere = (): string => /^law-(.+)$/.exec(basename(git(process.cwd(), "rev-parse", "--show-toplevel")))?.[1] ?? "";
const values = (args: string[], flag: string): string[] => args.flatMap((a, i) => (a === flag && args[i + 1] ? [args[i + 1]] : []));

const line = (r: LawReview): string =>
  `  ${r.id}  ${r.status.padEnd(8)} ${r.work}  ${r.parts.slice(0, 3).join(", ")}${r.parts.length > 3 ? ` +${r.parts.length - 3}` : ""}  ${r.about ?? r.what}${(r.status === "asking" ? [r.question, `they answered it in this session => zemory gates answer ${codeOf(r)}`] : [r.reason, r.hold]).filter(Boolean).map((x) => `\n      ${x}`).join("")}`;

/** Does a word learned for this part change a law, so that it needs a review? */
export const needsReview = (ref: string): boolean => { const part = findDoorPart(ref); return gateOn() && part !== null && lawPath(part.dir) !== ""; };
/** `zemory gates learn` on a law once the gate is on: written in a work of its own and handed in at once; the sets are built when it is merged. */
export function learnInWork(o: LearnOptions): LearnResult {
  const root = homeOf(process.cwd()), name = findDoorPart(o.ref)!.dir.split(/[\\/]/).pop()!, stamp = new Date().toISOString().slice(11, 19).replace(/:/g, "");
  const work = `learn-${name.toLowerCase().replace(/^rule_/, "").replace(/[^a-z0-9]+/g, "-").slice(0, 16)}-${stamp}`, tree = openWork(root, work), r = learnGate({ ...o, storeDir: join(tree, "docs_template", "_Store"), noSets: true });
  if (!r.ok) { closeWork(root, work, true); return r; }
  git(tree, "commit", "-q", "-am", `${name}: door learned a missed ${o.act ? "call" : "request"} (zemory gates learn)\n\n- ${r.lines.join("\n- ")}`);
  const review = submitWork(root, work, { what: `${name}: ${r.lines.join("; ")}`, session: process.env.CLAUDE_CODE_SESSION_ID ?? "" });
  return { ...r, lines: [...r.lines, `handed in as ${review.id}: the app merges it once it is read, and tells you by letter`] };
}

const THE_GATE = "\\s+(?:\\S+\\s+){0,2}(?:c[ổo]ng|gate)(?!\\p{L})", OFF = new RegExp("(?<!\\p{L})t[ắa]t" + THE_GATE, "iu"), SWITCH = new RegExp("(?<!\\p{L})(?:t[ắa]t|b[ậa]t)" + THE_GATE, "iu");
const NOT_OFF = /(?<!\p{L})(?:đừng|dung|không|khong|ko|k|chưa|chua|khỏi|khoi|cấm|cam|khoan|don'?t|never|not)\s+(?:\S+\s+){0,3}t[ắa]t(?!\p{L})/iu;
/** The message that switches the gate off: the last one the person typed about the switch, when it orders that. "đừng tắt cổng" and a question do not. */
function orderedOff(typed: string[]): string | undefined {
  const last = typed.filter((t) => SWITCH.test(t)).at(-1);
  return last && clausesOf(last).flatMap((c) => c.split(/(?<=\?)/)).some((c) => OFF.test(c) && !NOT_OFF.test(c) && !ASKS.test(c)) ? last : undefined;
}
/** Switches the gate on this machine. An agent does not decide that: the person's own words in its session do, or their own hands. A call with no
 *  session counts as theirs in a terminal only: an agent that drops its session id has none. */
function turnGate(off: boolean, root: string): string {
  const session = process.env.CLAUDE_CODE_SESSION_ID ?? "", file = session ? transcriptOf(session) : "", said = file ? orderedOff(talkOf(file).map((t) => t.typed)) : undefined, at = join(reviewsDir(), "off.json");
  if (!off) { rmSync(at, { force: true }); return "the review gate of the laws is on again"; }
  if (!said && (session || !process.stdin.isTTY)) throw new Error('only the person switches the gate off: they type "tắt cổng" in this session, then run this again');
  mkdirSync(reviewsDir(), { recursive: true });
  writeFileSync(at, JSON.stringify({ at: new Date().toISOString(), session, said }));
  tellPerson(basename(root), "Cổng duyệt luật đang TẮT trên máy này: luật lại sửa thẳng vào bản chính như trước. Bật lại: zemory gates on.", { title: "Người chấm luật" });
  return "the review gate of the laws is off on this machine; `zemory gates on` puts it back";
}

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
    if (verb === "off" || verb === "on") { console.log(`zemory gates: ${turnGate(verb === "off", root)}`); return; }
    if (verb === "answer") {
      if (!first) throw new Error(USAGE.join("\n"));
      const file = transcriptOf(process.env.CLAUDE_CODE_SESSION_ID ?? ""), r = await readAnswer(first, file ? talkOf(file) : []);
      console.log(`zemory gates: ${r.id} is ${r.status} ("${r.answer}")${r.status === "passed" ? ": the app merges it" : ": its branch stays, nothing is merged"}`);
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
