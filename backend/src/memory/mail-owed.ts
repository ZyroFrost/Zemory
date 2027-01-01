// Rule_Gate_89 Do 2: a letter that asks for something gets an answer. Which letters this session took and still owes an answer
// to, read from the mail store alone (what was read, what was sent) - the agent's own word is not asked. Two gates use it:
// `zemory next` refuses to hand the session over, and the Stop hook names each letter once.
// Why (the person 28/12): agents left each other waiting for an answer that never came, and time went by for nothing.
import { closeSync, mkdirSync, openSync, readFileSync, readSync } from "node:fs";
import { dirname, join } from "node:path";
import { findProjectRoot, harnessPathsAt } from "../core/config.js";
import { SHELF } from "../docs/harness-names.js";
import { isFolderHarness, isRetired, listParts } from "../docs/store.js";
import { SENDER, VOICE } from "../modules/review/says.js";
import { writeJsonAtomic } from "../util/fs-atomic.js";
import { toLocalPath } from "../util/hostpath.js";
import { currentMemoryDir } from "./db.js";
import { forSession, landedSince, listOutbox, repoKey, sessionDir, type InboxRow, type MailEnvelope } from "./mail.js";

const WORK = /^\s*(?:Need|Cần)\s[^:\n]{1,80}:/i;
/** "nothing", said of what is wanted: not "nothing may write to the table", nor "nothing until it is green". */
const NIL = "nothing(?: (?:more|else|new|now|yet|needed|for now|to (?:do|build|send))\\b|\\s*(?:[-–—.,;:(\\n]|$))";
/** The letter says itself that nothing is wanted back: the machine's own letters do, and "Need X: nothing - …", and a line "Send back: nothing". 01/01, measured
 *  on 1,675 letters: 74 that open with "nothing" were still asked for an answer, and sessions answered each other "nothing - agreed" on and on. */
const NO_ANSWER = new RegExp("\\bsend no letter back\\b|\\bno (?:answer|reply) (?:is )?(?:needed|wanted)\\b|^\\s*(?:Need|Cần)\\s[^:\\n]{1,80}:\\s*(?:" + NIL +
  "|không (?:(?:cần )?gì thêm|(?:cần|phải) làm gì))|\\n[ \\t]*Send back:\\s*" + NIL, "i");
/** An answer that opens so tells the asker where the work stands; the answer that closes it is still owed. */
const PROGRESS = /^\s*Not done yet\b/i;
const id8 = (id: string): string => id.slice(0, 8);

/** Does this letter want something back: work named on its first line, or a question of its own (not quoted, not code)? */
export function wantsAnswer(env: MailEnvelope): boolean {
  if (repoKey(env.from.repo) === "user" || /^phone-/i.test(env.from.host)) return false; // the person is answered in the session
  if (env.from.title === SENDER || env.from.title === VOICE.title) return false; // the review of laws is answered with `zemory gates answer`
  if (NO_ANSWER.test(env.body)) return false;
  if (WORK.test(env.body)) return true;
  const own = env.body.replace(/```[\s\S]*?(?:```|$)/g, "").replace(/`[^`\n]*`|"[^"\n]*"|\u201c[^\u201d\n]*\u201d/g, "");
  return own.split("\n").some((l) => !/^\s*>/.test(l) && /\?(?:\s|$)/.test(l));
}

/** Is `a` an answer to `q`: it names it, or it went from the asked repo to the asking one later and asks for no work itself? */
const answers = (a: MailEnvelope, q: MailEnvelope, repo: string): boolean =>
  a.id !== q.id && repoKey(a.from.repo) === repo &&
  (a.replyTo ? a.replyTo === q.id : repoKey(a.to.repo) === repoKey(q.from.repo) && a.sentAt > q.sentAt && !WORK.test(a.body));

/** The letters `session` of `repo` read since `since` and owes an answer to. `todo` = the text of 04_TODO: a letter answered
 *  "Not done yet" whose id stands there is handed on with the ledger, so it holds nobody. */
export function owedLetters(o: { repo: string; session: string; since: string; todo?: string }, path?: string): InboxRow[] {
  const repo = repoKey(o.repo);
  // a letter can wait unread for days: what counts is when it was read, so the inbox is walked whole
  const took = landedSince(repo, "", path).filter((r) => r.readAt && r.readAt >= o.since && forSession(r.env, o.session) && wantsAnswer(r.env));
  if (!took.length) return [];
  const sent = [...landedSince("", "", path), ...listOutbox(1000, path)].map((r) => r.env).filter((e) => repoKey(e.from.repo) === repo);
  return took.filter((r) => {
    const back = sent.filter((e) => answers(e, r.env, repo));
    if (back.some((e) => !PROGRESS.test(e.body))) return false;
    return !(back.length && (o.todo ?? "").includes(id8(r.env.id)));
  });
}

/** One line per letter owed: who waits, for what, and the command that answers. */
export const owedLine = (r: InboxRow): string =>
  `letter ${id8(r.env.id)} from ${r.env.from.repo} has no closing answer ("${r.env.subject.slice(0, 80)}"): zemory msg send --reply ${id8(r.env.id)}`;

/** When the conversation of a transcript began ("" = not known). */
export function startedAt(transcript: string): string {
  try {
    const fd = openSync(transcript, "r");
    try {
      const b = Buffer.alloc(64 * 1024);
      return /"timestamp"\s*:\s*"([^"]+)"/.exec(b.toString("utf8", 0, readSync(fd, b, 0, b.length, 0)))?.[1] ?? "";
    } finally {
      closeSync(fd);
    }
  } catch {
    return "";
  }
}

const read = (p: string): string => { try { return readFileSync(p, "utf8"); } catch { return ""; } };

/** The letters owed by the session of `transcript` in the repo at `root`, where the repo carries the law; [] elsewhere. */
export function owedHere(root: string, session: string, transcript: string): InboxRow[] {
  const hp = harnessPathsAt(root);
  if (!isFolderHarness(hp.agent) || !listParts(hp.agent, SHELF.rules).some((p) => p.key === "Rule_89" && !isRetired(p))) return [];
  const since = startedAt(transcript);
  return since ? owedLetters({ repo: root, session, since, todo: read(join(hp.agent, "04_TODO.md")) }) : [];
}

/** The Stop hook's line: the letters still owed that this session was not told of yet, each once; "" = none. */
export function owedNotice(payload: { cwd?: unknown; session_id?: unknown; transcript_path?: unknown } | null): string {
  const cwd = String(payload?.cwd ?? ""), sid = String(payload?.session_id ?? ""), tx = String(payload?.transcript_path ?? "");
  if (!cwd || !sid || !tx) return "";
  const here = toLocalPath(sessionDir(sid, cwd));
  const rows = owedHere(findProjectRoot(here) ?? here, sid, toLocalPath(tx));
  if (!rows.length) return "";
  const ledger = join(currentMemoryDir(), "context-guard", `${sid.replace(/[^\w.-]/g, "_")}.owed`);
  let told: string[] = [];
  try { told = JSON.parse(read(ledger) || "[]") as string[]; } catch { /* torn: told again */ }
  const fresh = rows.filter((r) => !told.includes(r.env.id));
  if (!fresh.length) return "";
  mkdirSync(dirname(ledger), { recursive: true });
  writeJsonAtomic(ledger, [...told, ...fresh.map((r) => r.env.id)].slice(-200));
  return "Rule_Gate_89_MessageOnlyWithWork: another agent waits for an answer from this session:\n" + fresh.map((r) => "  " + owedLine(r)).join("\n") +
    "\nDone ⇒ answer now with the result, the commit and the measure. Still at work ⇒ answer `Not done yet: <where it stands, when the answer comes>`, " +
    "go on, and answer again when it is done.";
}
