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
import { inScope, isMade, partName } from "./scope.js";
import { bringUp, closeWork, git, gitOn, joined, linesOf, MAIN, ROUNDS, testsBefore, TESTS, testsChanged, testsSha, textOf, treeOf } from "./worktree.js";

/** What a review needs free to start: the test processes of the machine checks and one reviewer. */
const NEED_MB = 1500;
/** No verdict (no quota, no network, a killed process): it waits this long, then is tried again. The laws in force stay as they are. */
const AGAIN_MS = 15 * 60_000;
/** A dossier the reviewer reads whole; a longer change is cut, and the reviewer gets the tools to open the rest in the worktree. */
const WHOLE = 160_000;
const VOICE = { title: "Người chấm luật" };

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

/** A letter to the session that handed it in; the project chat shows it to the person too. */
function tellMaker(r: LawReview, body: string): void {
  try { deliverHere({ to: { host: hostname(), repo: r.repo ?? basename(r.root), session: r.session }, body, from: { repo: basename(r.root), title: "Người chấm luật" } }); } catch { /* the ledger has it */ }
}

const ASKED = { asked: "Đúng lời người dùng", within: "Không làm quá lời", safe: "Không mở lỗ, không siết nhầm" } as const;
const answers = (v: Review["verdict"]): string => (v ? (["asked", "within", "safe"] as const).map((k) => `- ${ASKED[k]}: ${v[k].answer === "yes" ? "đạt" : `KHÔNG - ${v[k].why}`}`).join("\n") : "");

/** Sends a change back; the third time it is set aside and the person gets one line. */
function giveBack(r: LawReview, reason: string, more: Partial<LawReview> = {}): LawReview {
  const aside = r.round >= ROUNDS, end = { id: r.id, status: aside ? "aside" as const : "returned" as const, endedAt: now(), reason, ...more };
  appendReview(end);
  tellMaker(r, `Bản sửa \`law/${r.work}\` chưa được gộp (lần ${r.round}/${ROUNDS}).\n${reason}\n${answers(more.verdict)}\n${aside ? "Đã đủ ba lần: để riêng ở nhánh, chờ lời người dùng. Làm việc khác, đừng nộp lại." : `Sửa trong \`${treeOf(r.root, r.work)}\`, commit, rồi nộp lại: \`zemory gates submit ${r.work} --what "…"\`.`}`.replace(/\n{2,}/g, "\n"));
  if (aside) tellPerson(basename(r.root), `Một bản sửa luật bị trả ba lần, mình để riêng, chưa gộp: ${more.about ?? r.what}. Lý do lần cuối: ${reason}`, VOICE);
  return { ...r, ...end };
}

/** Do the tests that come with it, which git does not hold, still stand as they were handed in? */
const sameTests = (r: LawReview, tree: string): boolean => existsSync(tree) && (r.tests ?? []).join() === testsChanged(tree).join() && testsSha(tree, r.tests ?? []) === r.testsSha;
/** A copy a set holds of a part of HS: the checks themselves lay these down, and they are made anew once the change is merged. */
const SET_COPY = /^docs_template\/(?!_Store\/)/;
/** And its folder: what is checked there is what will be merged. */
const asHandedIn = (r: LawReview, tree: string): boolean => sameTests(r, tree) && git(tree, "rev-parse", "HEAD") === r.head && changedIn(tree).every((f) => SET_COPY.test(f));
const MOVED = "Nhánh hoặc bài kiểm đã đổi sau khi nộp, nên bản được nộp không còn nguyên. Commit rồi nộp lại bản mới.";

/** `zemory gates review <id>`: one review from start to end, inside the hidden process. `judge` and `check` are swapped by tests. */
export async function runReview(id: string, judge = reviewTwice, check = machineChecks): Promise<LawReview> {
  let r = getReview(id)!;
  if (!r) throw new Error(`no review ${id}`);
  const tree = treeOf(r.root, r.work);
  appendReview({ id: r.id, status: "running", step: "machine", startedAt: now(), starts: (r.starts ?? 0) + 1 });
  const later = (why: string): LawReview => { const back = { id: r.id, status: "waiting" as const, reason: why, after: again() }; appendReview(back); return { ...r, ...back }; };
  if (!asHandedIn(r, tree)) return giveBack(r, MOVED);
  // it waited in line, and the main branch went on meanwhile
  if (git(r.root, "rev-parse", MAIN) !== r.base) try { const up = bringUp(r.root, r.work); appendReview({ id: r.id, ...up }); r = { ...r, ...up }; } catch (e) { return giveBack(r, `Trong lúc chờ chấm, bản chính đã đổi cùng chỗ với bản này. Sửa chỗ trùng rồi nộp lại.\n${(e as Error).message}`); }
  let proved;
  try { proved = await check(r.root, tree, r.files, r.tests); } catch (e) { return later(`Máy kiểm không chạy được: ${(e as Error).message}`); }
  if (!asHandedIn(r, tree)) return giveBack(r, MOVED);
  if (proved.failed.length) return giveBack(r, `Máy kiểm chưa đạt:\n${proved.failed.slice(0, 6).map((l) => `- ${l.slice(0, 600)}`).join("\n")}`, { checks: proved.lines });
  const out = r.undoes ? getReview(r.undoes) : null;
  if (out) proved.lines.push(`This work takes out again what review ${out.id} let in on ${out.endedAt?.slice(0, 10)}: ${out.about ?? out.parts.join(", ")}`);
  appendReview({ id: r.id, step: "reading", checks: proved.lines });
  const { parts, changes, cut } = changesOf(r);
  if (changes.every((c) => !c.diff)) { const end = { id: r.id, status: "passed" as const, endedAt: now(), reason: "Chỉ đưa luật về đúng bản đã được đọc.", checks: proved.lines }; appendReview(end); return { ...r, ...end }; }
  const file = transcriptOf(r.session), words = file ? wordsOfSession(file, r.from) : { talk: [], relayed: [], tail: [] };
  if (!words.talk.length && !words.relayed.length) return refuse(r, "Phiên nộp không có lời nào của người dùng, nên bản này nằm lại ở nhánh làm đề xuất.", { checks: proved.lines });
  const got = await judge(dossier(words, parts, changes, { also: r.also, checks: proved.lines.join("\n") }), { model: REVIEWER_MODEL, system: REVIEWER, cwd: tree, ...(cut ? { tools: "Read,Grep,Glob" } : {}) });
  const cost = { model: got.model, readings: got.reviews.length, ...(got.tokensIn !== undefined ? { tokensIn: got.tokensIn, tokensOut: got.tokensOut, costUsd: got.costUsd } : {}) };
  if (!got.verdict) return later(`Chưa chấm được: ${got.problem ?? "không có kết luận"}`);
  const more = { ...cost, checks: proved.lines, verdict: got.verdict, ...(got.verdict.about ? { about: got.verdict.about } : {}) }, reason = got.problem ? `Câu người chấm trích không phải lời người dùng: "${got.verdict.asked.quote.slice(0, 160)}". ${got.verdict.reason}` : got.verdict.reason;
  if (got.pass && (got.verdict.sure ?? 0) < SURE) return askPerson(r, { reason, ...more });
  if (got.pass) { const end = { id: r.id, status: "passed" as const, endedAt: now(), reason, ...more }; appendReview(end); return { ...r, ...end }; }
  return got.verdict.asked.answer === "no" ? refuse(r, reason, more) : giveBack(r, reason, more);
}

/** The reviewer lets it in but is not sure: one question to the person, through the session that made it and on the Chat page. Other work goes on. */
function askPerson(r: LawReview, more: Partial<LawReview>): LawReview {
  const v = more.verdict!, code = codeOf(r), question = `Sắp đổi luật (mã ${code}): ${(more.about ?? r.what).replace(/[.\s]+$/, "")}. Vì bạn gõ: "${v.asked.quote}". Người chấm chỉ chắc ${v.sure ?? 0}% là đúng ý bạn. Duyệt không?`;
  const end = { id: r.id, status: "asking" as const, endedAt: now(), question, ...more };
  appendReview(end);
  tellMaker(r, `Bản sửa \`law/${r.work}\` đạt, nhưng người chấm chỉ chắc ${v.sure ?? 0}% nên chưa gộp.\nHỏi người dùng đúng câu này, chép nguyên văn vào cuối câu trả lời:\n${question}\nHọ đáp rồi thì chạy \`zemory gates answer ${r.id}\`: máy đọc câu họ gõ, đồng ý thì app gộp, không thì đóng. Trong lúc chờ, làm việc khác.`);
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
  const end = said(answer) ? { id: r.id, status: "passed" as const, endedAt: now(), answer } : { id: r.id, status: "aside" as const, endedAt: now(), answer, reason: `Người dùng đáp không: "${answer.slice(0, 160)}"` };
  appendReview(end);
  return { ...r, ...end };
}

/** `zemory gates merge <id>`: puts a change that passed into the main branch and into force. Run again it goes on where it stopped; what it
 *  waits for is written as `hold`. `settle` is swapped by tests. */
export async function runMerge(id: string, settle = putInForce): Promise<LawReview> {
  let r = getReview(id)!;
  if (!r) throw new Error(`no review ${id}`);
  const at = (ev: Partial<LawReview>): LawReview => { appendReview({ id: r.id, ...ev }); r = { ...r, ...ev }; return r; }, end = { step: "done" as const };
  const wait = (hold: string): LawReview => {
    if (hold !== r.hold) tellMaker(r, `Bản sửa \`law/${r.work}\` ${r.commit ? "đã vào nhánh chính nhưng chưa xuống hết" : "đã đạt nhưng chưa gộp được"}: ${hold} App tự thử lại mỗi 15 phút.`);
    return at({ ...end, hold, after: again() });
  };
  if (r.status !== "passed" && (r.status !== "merged" || r.settled)) throw new Error(`${r.id} is ${r.status}: there is nothing to merge`);
  at({ step: "merging" });
  const tree = treeOf(r.root, r.work);
  try {
    if (r.status === "passed") {
      if (git(r.root, "rev-parse", "--abbrev-ref", "HEAD") !== MAIN) return wait(`Bản chính đang không đứng ở nhánh ${MAIN}.`);
      let commit = mergedAs(r);
      if (!commit) {
        if (!sameTests(r, tree)) return giveBack(r, MOVED, end);
        const moved = [...linesOf(gitOn(r.root, ["-c", "core.quotepath=false", "diff", "--name-only", "--no-renames", r.base, MAIN], r.files)), ...(r.tests ?? []).filter((f) => joined(tree, r.root, f) === undefined)];
        if (moved.length) return giveBack(r, `Trong lúc chấm, bản chính đã đổi ${moved.slice(0, 5).join(", ")}. Nộp lại để chấm trên bản mới.`, end);
        const busy = changedIn(r.root).filter((f) => r.files.includes(f));
        if (busy.length) return wait(`Có người đang sửa dở ${busy.slice(0, 5).join(", ")} ở bản chính.`);
        commit = commitOnMain(r.root, r.files, r.head, messageOf(r));
      }
      layTests(r, tree);
      if (r.undoes) appendReview({ id: r.undoes, status: "undone", undo: commit, endedAt: now() });
      at({ status: "merged", commit, endedAt: now(), hold: "" });
    }
    const hold = await settle(r.root, r.files, r.parts.slice(0, 3).join(", "), r.hold);
    if (hold) return wait(hold);
  } catch (e) {
    return wait(`Lượt gộp gặp lỗi: ${String((e as { stderr?: string }).stderr || (e as Error).message).trim().slice(0, 300)}`);
  }
  at({ ...end, settled: true, hold: "" });
  sweepWorks(r.root);
  tellMaker(r, `Đã gộp \`law/${r.work}\` vào ${MAIN} (commit ${r.commit!.slice(0, 8)}) và dựng lại bộ mẫu; các repo khác nhận trong khoảng 15 phút.${r.files.some((f) => f.startsWith("backend/src/")) ? " App đang mở dùng mã mới từ lần khởi động sau." : ""} Thư mục của nhánh được dọn sau một giờ.\n${r.reason ?? ""}`);
  return r;
}

/** Nothing the person typed decides it: it stays on its branch as a proposal, and nobody asks them again and again. */
function refuse(r: LawReview, reason: string, more: Partial<LawReview>): LawReview {
  const end = { id: r.id, status: "noword" as const, endedAt: now(), reason, ...more };
  appendReview(end);
  tellMaker(r, `Bản sửa \`law/${r.work}\` không có lời nào của người dùng quyết định nó, nên không gộp.\n${reason}\nNó nằm lại ở nhánh làm đề xuất. Nêu một lần trong câu trả lời cuối, đừng hỏi đi hỏi lại; người dùng gõ duyệt thì nộp lại.`);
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
  for (const r of listReviews().filter((x) => atWork(x) && gone(x))) appendReview(r.status === "running" ? { id: r.id, status: "waiting", step: "done", reason: "Lượt chấm dừng giữa chừng, sẽ tự chạy lại.", after: again() } : { id: r.id, step: "done", hold: "Lượt gộp dừng giữa chừng, sẽ tự chạy lại.", after: again() });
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
