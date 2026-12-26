/**
 * plan/46 §3 — the way of a law change from its hand-in to its end: the machine checks it, a reviewer nobody can reach reads it, and it is
 * passed and merged, goes back with its reason, stays a proposal, waits for one answer of the person, or is set aside after three rounds. One at a
 * time, in a hidden process of its own under the heartbeat wrapper; the daemon's beat starts the next. The person presses nothing.
 */
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync, statSync } from "node:fs";
import { hostname } from "node:os";
import { basename, dirname, join } from "node:path";
import { clausesOf, HOLDS_BACK, NOPE, OFFERS, partOf, STOPS, transcriptOf, YES, type HsPart, type Talk } from "../../docs/person-word.js";
import { flatOf } from "../../docs/relayed-word.js";
import { judgeBeat } from "../../jobs/run-watch.js";
import { deliverHere } from "../../memory/mail.js";
import { claimOnce } from "../../store/event-ledger.js";
import { tellPerson } from "../agents/notify.js";
import { freeMb } from "../agents/queue.js";
import { beatPath, startHidden } from "../agents/runner.js";
import { dossier, wordsOfSession, type Change } from "./dossier.js";
import { unreadLaws } from "./door.js";
import { appendReview, codeOf, getReview, listReviews, reviewsDir, type LawReview } from "./ledger.js";
import { machineChecks } from "./machine-checks.js";
import { changedIn, commitOnMain, layTests, mergedAs, messageOf, putInForce } from "./merge.js";
import { REVIEWER, REVIEWER_MODEL, SURE } from "./mould.js";
import { reviewTwice, type Review } from "./reviewer.js";
import { SAYS, SENDER, VOICE, type Said } from "./says.js";
import { inScope, isMade, partName } from "./scope.js";
import { bringUp, closeWork, git, gitOn, joined, linesOf, MAIN, ROUNDS, testsBefore, TESTS, testsChanged, testsSha, textOf, treeOf } from "./worktree.js";

/** What a review needs free to start: the test processes of the machine checks and one reviewer. */
const NEED_MB = 1500;
/** No verdict (no quota, no network, a killed process): it waits this long, then is tried again. The laws in force stay as they are. */
const AGAIN_MS = 15 * 60_000;
/** A dossier the reviewer reads whole; a longer change is cut, and the reviewer gets the tools to open the rest in the worktree. */
const WHOLE = 160_000;

/** One hidden process per review at a time, each kind with a beat of its own. */
const label = (r: Pick<LawReview, "id" | "step">): string => `law-${r.step === "merging" ? "merge" : "review"}-${r.id}`;
const now = (): string => new Date().toISOString();
const again = (): string => new Date(Date.now() + AGAIN_MS).toISOString();

/** What the work changed in one test, as a diff. */
function testDiff(tree: string, f: string): string {
  const [was, is] = [join(testsBefore(tree), f), join(tree, TESTS, f)].map((p) => (textOf(p) === null ? "/dev/null" : p));
  let out = "";
  try { execFileSync("git", ["diff", "--no-index", "--", was, is], { cwd: tree, encoding: "utf8", windowsHide: true, stdio: ["ignore", "pipe", "ignore"], maxBuffer: 64 * 1024 * 1024 }); } catch (e) { out = String((e as { stdout?: string }).stdout ?? ""); } // 1 = they differ
  return `--- ${was === "/dev/null" ? was : `a/${TESTS}/${f}`}\n+++ ${is === "/dev/null" ? is : `b/${TESTS}/${f}`}\n${out.slice(Math.max(0, out.indexOf("@@")))}`;
}

/** The change as the reviewer reads it: every part with its diff, what goes with it, and the names of what a machine made from it. A law whose
 *  words in the main branch nobody read is shown from the last ones that were. */
export function changesOf(r: LawReview): { parts: HsPart[]; changes: Change[]; cut: boolean } {
  const unread = unreadLaws(r.root), tree = treeOf(r.root, r.work), law = r.files.filter(inScope), made = r.files.filter(isMade), rest = r.files.filter((f) => !inScope(f) && !isMade(f));
  const from = (base: string, files: string[]): string => gitOn(r.root, ["diff", base, r.head], files);
  const diff = (files: string[]): string => [from(r.base, files.filter((f) => !unread.has(f))), ...files.filter((f) => unread.has(f)).map((f) => from(unread.get(f)!, [f]))].filter(Boolean).join("\n"), by = new Map<string, string[]>();
  for (const f of law) by.set(partName(f), [...(by.get(partName(f)) ?? []), f]);
  const changes = [...by].map(([part, files]) => ({ part, diff: diff(files) }));
  if (rest.length) changes.push({ part: "What goes with it (no law, no guard code)", diff: diff(rest) });
  if (r.tests?.length) changes.push({ part: "The tests it changes (git does not hold them)", diff: r.tests.map((f) => testDiff(tree, f)).join("\n") });
  if (made.length) changes.push({ part: `Made by a machine from the above, not shown: ${made.length} file(s)`, diff: "" });
  const size = changes.reduce((s, c) => s + c.diff.length, 0), cut = size > WHOLE;
  if (cut) for (const c of changes) { const room = Math.floor((WHOLE * c.diff.length) / size); if (c.diff.length > room) c.diff = `${c.diff.slice(0, room)}\n[… the rest of this diff is in the folder you stand in: open its files there]`; }
  return { parts: [...by].map(([name, files]) => partOf(join(tree, files[0])) ?? { name, dir: dirname(join(tree, files[0])), repo: tree }), changes, cut };
}

/** What the ledger keeps of a reason: the agent's words and the person's. */
const why = (s: Said): Pick<LawReview, "reason" | "reasonVi"> => ({ reason: s.en, reasonVi: s.vi });

/** A letter to the session that handed it in, in English: an agent reads it. */
function tellMaker(r: LawReview, body: string): void {
  try { deliverHere({ to: { host: hostname(), repo: r.repo ?? basename(r.root), session: r.session }, body, from: { repo: basename(r.root), title: SENDER } }); } catch { /* the ledger has it */ }
}

const ASKED = { asked: "What the person asked for", within: "Nothing beyond their words", safe: "Opens no hole, stops nothing that has to pass" } as const;
const answers = (v: Review["verdict"]): string => (v ? (["asked", "within", "safe"] as const).map((k) => `- ${ASKED[k]}: ${v[k].answer === "yes" ? "yes" : `NO - ${v[k].why}`}`).join("\n") : "");

/** Sends a change back; the third time it is set aside and the person gets one line. */
function giveBack(r: LawReview, reason: Said, more: Partial<LawReview> = {}): LawReview {
  const aside = r.round >= ROUNDS, end = { id: r.id, status: aside ? "aside" as const : "returned" as const, endedAt: now(), ...why(reason), ...more };
  appendReview(end);
  tellMaker(r, `The change \`law/${r.work}\` was not merged (round ${r.round} of ${ROUNDS}).\n${reason.en}\n${answers(more.verdict)}\n${aside ? "That was the third time: it is set aside on its branch and waits for the person's word. Do other work, do not hand it in again." : `Fix it in \`${treeOf(r.root, r.work)}\`, commit, then hand it in again: \`zemory gates submit ${r.work} --what "…"\`.`}`.replace(/\n{2,}/g, "\n"));
  if (aside) tellPerson(basename(r.root), `Một bản sửa luật bị trả ba lần, mình để riêng, chưa gộp: ${more.aboutVi ?? r.what}. Lý do lần cuối: ${reason.vi}`, VOICE);
  return { ...r, ...end };
}

/** Do the tests that come with it, which git does not hold, still stand as they were handed in? */
const sameTests = (r: LawReview, tree: string): boolean => existsSync(tree) && (r.tests ?? []).join() === testsChanged(tree).join() && testsSha(tree, r.tests ?? []) === r.testsSha;
/** A copy a set holds of a part of HS: the checks themselves lay these down, and they are made anew once the change is merged. */
const SET_COPY = /^docs_template\/(?!_Store\/)/;
/** And its folder: what is checked there is what will be merged. */
const asHandedIn = (r: LawReview, tree: string): boolean => sameTests(r, tree) && git(tree, "rev-parse", "HEAD") === r.head && changedIn(tree).every((f) => SET_COPY.test(f));

/** `zemory gates review <id>`: one review from start to end, inside the hidden process. `judge` and `check` are swapped by tests. */
export async function runReview(id: string, judge = reviewTwice, check = machineChecks): Promise<LawReview> {
  let r = getReview(id)!;
  if (!r) throw new Error(`no review ${id}`);
  const tree = treeOf(r.root, r.work);
  appendReview({ id: r.id, status: "running", step: "machine", startedAt: now(), starts: (r.starts ?? 0) + 1 });
  const later = (said: Said): LawReview => { const back = { id: r.id, status: "waiting" as const, ...why(said), after: again() }; appendReview(back); return { ...r, ...back }; };
  if (!asHandedIn(r, tree)) return giveBack(r, SAYS.moved);
  // it waited in line, and the main branch went on meanwhile
  if (git(r.root, "rev-parse", MAIN) !== r.base) try { const up = bringUp(r.root, r.work); appendReview({ id: r.id, ...up }); r = { ...r, ...up }; } catch (e) { return giveBack(r, SAYS.clash((e as Error).message)); }
  let proved;
  try { proved = await check(r.root, tree, r.files, r.tests); } catch (e) { return later(SAYS.notRun((e as Error).message)); }
  if (!asHandedIn(r, tree)) return giveBack(r, SAYS.moved);
  if (proved.failed.length) return giveBack(r, SAYS.failed(proved.failed.slice(0, 6).map((l) => `- ${l.slice(0, 600)}`).join("\n")), { checks: proved.lines });
  const out = r.undoes ? getReview(r.undoes) : null;
  if (out) proved.lines.push(`This work takes out again what review ${out.id} let in on ${out.endedAt?.slice(0, 10)}: ${out.about ?? out.parts.join(", ")}`);
  appendReview({ id: r.id, step: "reading", checks: proved.lines });
  const { parts, changes, cut } = changesOf(r);
  if (changes.every((c) => !c.diff)) { const end = { id: r.id, status: "passed" as const, endedAt: now(), ...why(SAYS.asRead), checks: proved.lines }; appendReview(end); return { ...r, ...end }; }
  const file = transcriptOf(r.session), words = file ? wordsOfSession(file, r.from) : { talk: [], relayed: [], tail: [] };
  if (!words.talk.length && !words.relayed.length) return refuse(r, SAYS.noWords, { checks: proved.lines });
  const got = await judge(dossier(words, parts, changes, { also: r.also, checks: proved.lines.join("\n") }), { model: REVIEWER_MODEL, system: REVIEWER, cwd: tree, ...(cut ? { tools: "Read,Grep,Glob" } : {}) });
  const cost = { model: got.model, readings: got.reviews.length, ...(got.tokensIn !== undefined ? { tokensIn: got.tokensIn, tokensOut: got.tokensOut, costUsd: got.costUsd } : {}) };
  if (!got.verdict) return later(SAYS.notJudged(got.problem));
  const more = { ...cost, checks: proved.lines, verdict: got.verdict, ...(got.verdict.about ? { about: got.verdict.about, aboutVi: got.verdict.about_vi } : {}) }, own: Said = { en: got.verdict.reason, vi: got.verdict.reason_vi }, reason = got.problem ? SAYS.notTheirs(got.verdict.asked.quote.slice(0, 160), own) : own;
  if (got.pass && (got.verdict.sure ?? 0) < SURE) return askPerson(r, { ...why(reason), ...more });
  if (got.pass) { const end = { id: r.id, status: "passed" as const, endedAt: now(), ...why(reason), ...more }; appendReview(end); return { ...r, ...end }; }
  return got.verdict.asked.answer === "no" ? refuse(r, reason, more) : giveBack(r, reason, more);
}

/** The reviewer lets it in but is not sure: one question to the person, through the session that made it and on the Chat page. Other work goes on. */
function askPerson(r: LawReview, more: Partial<LawReview>): LawReview {
  const v = more.verdict!, code = codeOf(r), question = `Sắp đổi luật (mã ${code}): ${(more.aboutVi ?? r.what).replace(/[.\s]+$/, "")}. Vì bạn gõ: "${v.asked.quote}". Người chấm chỉ chắc ${v.sure ?? 0}% là đúng ý bạn. Duyệt không?`;
  const end = { id: r.id, status: "asking" as const, endedAt: now(), question, ...more };
  appendReview(end);
  tellMaker(r, `The change \`law/${r.work}\` passed, but the reviewer is only ${v.sure ?? 0}% sure, so it is not merged yet.\nPut this very question to the person, copied word for word as the last line of your reply:\n${question}\nOnce they have answered, run \`zemory gates answer ${r.id}\`: the machine reads what they typed; a yes and the app merges it, a no closes it. Do other work while you wait.`);
  tellPerson(basename(r.root), `${question}\nTrả lời ngay ở đây cũng được: duyệt ${code}, hoặc không ${code}.`, VOICE);
  return { ...r, ...end };
}

/** `zemory gates answer <id>`: the person's own message decides, in the session `talk` was read from: one that names its code, or one typed when the
 *  question, word for word, was the last thing asked of them. The last plain yes or no counts; anything else leaves the question open. */
export function takeAnswer(id: string, talk: Pick<Talk, "said" | "typed">[]): LawReview {
  const r = getReview(id), code = r && new RegExp(`(?<![\\p{L}\\p{N}])${codeOf(r)}(?![\\p{L}\\p{N}])`, "giu");
  if (!r || !code) throw new Error(`no review ${id}`);
  if (r.status !== "asking") throw new Error(`${r.id} is ${r.status}: nobody is asked about it`);
  const q = flatOf(r.question!), lastAsked = (said: string[]): boolean => { const put = said.map(flatOf).filter((s) => OFFERS.test(s)).at(-1) ?? "", at = put.lastIndexOf(q); return at >= 0 && !put.slice(at + q.length).includes("?"); };
  const asked = talk.filter((t) => t.typed.search(code) >= 0 || lastAsked(t.said)).map((t) => t.typed);
  if (!asked.length) throw new Error(`the person has not answered it in this session: put the question before them word for word, as the last line of a reply:\n${r.question}`);
  const said = (t: string): boolean | undefined => {
    const own = t.replace(code, " "), marks = new Set(clausesOf(own).map((c) => (NOPE.test(c) || STOPS.test(c) ? false : YES.test(c) ? true : undefined)).filter((x) => x !== undefined));
    return marks.size === 1 && !(marks.has(true) && HOLDS_BACK.test(own)) ? marks.has(true) : undefined;
  };
  const answer = asked.filter((t) => said(t) !== undefined).at(-1);
  if (answer === undefined) throw new Error(`"${asked.at(-1)!.slice(0, 160)}" is no plain yes or no to it: answer them, then put the question before them again`);
  const end = said(answer) ? { id: r.id, status: "passed" as const, endedAt: now(), answer } : { id: r.id, status: "aside" as const, endedAt: now(), answer, ...why(SAYS.answeredNo(answer.slice(0, 160))) };
  appendReview(end);
  return { ...r, ...end };
}

/** `zemory gates merge <id>`: puts a change that passed into the main branch and into force. Run again it goes on where it stopped; what it
 *  waits for is written as `hold`. `settle` is swapped by tests. */
export async function runMerge(id: string, settle = putInForce): Promise<LawReview> {
  let r = getReview(id)!;
  if (!r) throw new Error(`no review ${id}`);
  const at = (ev: Partial<LawReview>): LawReview => { appendReview({ id: r.id, ...ev }); r = { ...r, ...ev }; return r; }, end = { step: "done" as const };
  const wait = (hold: Said): LawReview => {
    if (hold.en !== r.hold) tellMaker(r, `The change \`law/${r.work}\` ${r.commit ? "is in the main branch but has not reached every repo" : "passed but could not be merged yet"}: ${hold.en} The app tries again every 15 minutes.`);
    return at({ ...end, hold: hold.en, holdVi: hold.vi, after: again() });
  };
  if (r.status !== "passed" && (r.status !== "merged" || r.settled)) throw new Error(`${r.id} is ${r.status}: there is nothing to merge`);
  at({ step: "merging" });
  const tree = treeOf(r.root, r.work);
  try {
    if (r.status === "passed") {
      if (git(r.root, "rev-parse", "--abbrev-ref", "HEAD") !== MAIN) return wait(SAYS.notOnMain(MAIN));
      let commit = mergedAs(r);
      if (!commit) {
        if (!sameTests(r, tree)) return giveBack(r, SAYS.moved, end);
        const moved = [...linesOf(gitOn(r.root, ["-c", "core.quotepath=false", "diff", "--name-only", "--no-renames", r.base, MAIN], r.files)), ...(r.tests ?? []).filter((f) => joined(tree, r.root, f) === undefined)];
        if (moved.length) return giveBack(r, SAYS.mainMoved(moved.slice(0, 5).join(", ")), end);
        const busy = changedIn(r.root).filter((f) => r.files.includes(f));
        if (busy.length) return wait(SAYS.busy(busy.slice(0, 5).join(", ")));
        commit = commitOnMain(r.root, r.files, r.head, messageOf(r));
      }
      layTests(r, tree);
      if (r.undoes) appendReview({ id: r.undoes, status: "undone", undo: commit, endedAt: now() });
      at({ status: "merged", commit, endedAt: now(), hold: "", holdVi: "" });
    }
    const hold = await settle(r.root, r.files, r.parts.slice(0, 3).join(", "), { en: r.hold ?? "", vi: r.holdVi ?? "" });
    if (hold) return wait(hold);
  } catch (e) {
    return wait(SAYS.mergeFailed(String((e as { stderr?: string }).stderr || (e as Error).message).trim().slice(0, 300)));
  }
  at({ ...end, settled: true, hold: "", holdVi: "" });
  sweepWorks(r.root);
  tellMaker(r, `Merged \`law/${r.work}\` into ${MAIN} (commit ${r.commit!.slice(0, 8)}) and rebuilt the sets; the other repos take it within about 15 minutes.${r.files.some((f) => f.startsWith("backend/src/")) ? " The running app uses the new code from its next start." : ""} The folder of the branch is swept after an hour.\n${r.reason ?? ""}`);
  return r;
}

/** Nothing the person typed decides it: it stays on its branch as a proposal, and nobody asks them again and again. */
function refuse(r: LawReview, reason: Said, more: Partial<LawReview>): LawReview {
  const end = { id: r.id, status: "noword" as const, endedAt: now(), ...why(reason), ...more };
  appendReview(end);
  tellMaker(r, `No words of the person decide the change \`law/${r.work}\`, so it is not merged.\n${reason.en}\nIt stays on its branch as a proposal. Name it once in your last reply and do not ask again and again; once the person types their yes, hand it in again.`);
  return { ...r, ...end };
}

const atWork = (r: LawReview): boolean => r.status === "running" || r.step === "merging";
/** Is the hidden process of a review gone? Its beat says so; before the first beat, five minutes are given. */
function gone(r: LawReview): boolean {
  const file = beatPath(r.root, label(r));
  if (!existsSync(file) || statSync(file).mtimeMs < Date.parse(r.at ?? r.createdAt) - 1000) return Date.now() - Date.parse(r.at ?? r.createdAt) > 5 * 60_000;
  try { return !["running", "stalled"].includes(judgeBeat(readFileSync(file, "utf8"), statSync(file).mtimeMs, Date.now()).state); } catch { return false; }
}

type Verb = "review" | "merge";
/** What is due: a change that passed goes into the main branch, then into force, and only then is the next one read. */
function due(all: LawReview[]): { r: LawReview; verb: Verb } | null {
  const ready = all.filter((r) => !r.after || Date.parse(r.after) <= Date.now()), merge = ready.find((r) => r.status === "passed") ?? ready.find((r) => r.status === "merged" && !r.settled), read = ready.find((r) => r.status === "waiting");
  return merge ? { r: merge, verb: "merge" } : read ? { r: read, verb: "review" } : null;
}

/** The daemon's beat, every 30 s: one whose process died waits again, and the next one due starts when the machine has room. */
export function reviewTick(start = (r: LawReview, verb: Verb): void => void startHidden(label(r), ["gates", verb, r.id], r.root), free = freeMb()): string | null {
  for (const r of listReviews().filter((x) => atWork(x) && gone(x))) appendReview(r.status === "running" ? { id: r.id, status: "waiting", step: "done", ...why(SAYS.judgeStopped), after: again() } : { id: r.id, step: "done", hold: SAYS.mergeStopped.en, holdVi: SAYS.mergeStopped.vi, after: again() });
  const all = listReviews();
  if (all.some(atWork) || free < NEED_MB) return null;
  const next = due(all);
  if (!next) return null;
  const { r, verb } = next, began = claimOnce(join(reviewsDir(), "start.claim"), () => {
    if (getReview(r.id)?.status !== r.status) return false;
    const ev: Partial<LawReview> = verb === "merge" ? { step: "merging" } : { status: "running", step: "machine", startedAt: now() };
    appendReview({ id: r.id, ...ev });
    start({ ...r, ...ev }, verb);
    return true;
  });
  return began ? r.id : null;
}

/** Works merged more than an hour ago: their folders and branches go, unless the work went on after its merge. */
export function sweepWorks(root: string): void {
  for (const r of listReviews().filter((x) => x.root === root && ["merged", "undone"].includes(x.status) && x.settled && Date.now() - Date.parse(x.endedAt ?? x.createdAt) > 3_600_000 && existsSync(treeOf(root, x.work)))) {
    try { const tree = treeOf(root, r.work); if (asHandedIn(r, tree)) closeWork(root, r.work, true); } catch { /* still in use: the next time */ }
  }
}
