// `zemory ask "<question>" [--timeout <s>]` · `zemory ask --wait <token>` - an agent stuck on a decision only the person can make asks them where they
// are: the question goes to `<this machine>/user` (the project chat and the paired phone show it, plan/41), and the command
// waits for the answer - a letter to this repo that replies to the question, or any letter from the person after it.
// Prints the answer and exits 0; no answer in time -> exit 2, and the agent stops and reports instead of guessing.
// 22/12: one call waits 100 s at most, under the 2 min an agent's shell call lives; a longer wait was cut and the answer lost.
// Not answered yet -> exit 3 and the command that goes on waiting for the same question.
import { basename } from "node:path";
import { findProjectRoot } from "../core/config.js";
import { landedSince, markRead, registerWaiter, type InboxRow } from "../memory/mail.js";
import { askRests } from "../memory/mail-wake.js";
import { tellPerson } from "../modules/agents/notify.js";
import { flagValue, positionalArgs } from "./_shared.js";

const DEFAULT_TIMEOUT_S = 1800;
const CALL_S = 100;
const POLL_MS = 3000;
const PERSON = new Set(["user", "phone"]);

/** The answer to the question `qid` among letters that landed for the repo: a reply to it first, else the person's first letter
 *  that replies to nothing (a reply to another question is that question's answer). */
export function answerOf(rows: InboxRow[], qid: string): InboxRow | null {
  return rows.find((r) => r.env.replyTo === qid) ?? rows.find((r) => !r.env.replyTo && PERSON.has(r.env.from.repo.toLowerCase())) ?? null;
}

/** `<question id>@<when it was sent>`: all a later call needs to go on waiting. */
export function parseToken(token: string): { id: string; sentAt: string } | null {
  const m = /^([\w-]+)@(\S+)$/.exec(token);
  return m && Number.isFinite(Date.parse(m[2])) ? { id: m[1], sentAt: m[2] } : null;
}

export async function cmdAsk(args: string[]): Promise<void> {
  const question = positionalArgs(args, new Set(["--timeout", "--wait"])).join(" ").trim();
  const token = flagValue(args, "--wait");
  const resumed = token ? parseToken(token) : null;
  if (token ? !resumed : !question) {
    console.log('usage: zemory ask "<one question>" [--timeout <s>] · zemory ask --wait <token>');
    process.exitCode = 1;
    return;
  }
  const root = findProjectRoot(process.cwd()) ?? process.cwd();
  const repo = basename(root);
  const run = process.env.ZEMORY_AGENT_RUN;
  const sent = resumed ?? tellPerson(repo, `${question}\n\n(asked by the agent of ${repo}${run ? `, run ${run}` : ""}; reply here and it goes on)`, { title: "question" });
  if (!sent) {
    console.error("zemory ask - the question could not be delivered (mail store unavailable); stop and report the question instead");
    process.exitCode = 2;
    return;
  }
  const timeoutS = Number(flagValue(args, "--timeout")) || DEFAULT_TIMEOUT_S;
  if (!resumed) console.error(`zemory ask - question ${sent.id.slice(0, 8)} sent to the person; it stays open ${timeoutS} s`);
  const closes = Date.parse(sent.sentAt) + timeoutS * 1000;
  const until = Math.min(closes, Date.now() + CALL_S * 1000);
  // known as one that waits, so the app leaves the person's answer to this command and does not type it into the session too (jobs/mail-type.ts asked)
  try { registerWaiter(repo, "", undefined, "ask"); } catch { /* then the answer stands in the session as well */ }
  for (;;) {
    const hit = answerOf(landedSince(repo, sent.sentAt), sent.id);
    if (hit) {
      markRead([hit.env.id]);
      console.log(hit.env.body);
      return;
    }
    if (Date.now() >= until) break;
    await new Promise((r) => setTimeout(r, Math.min(POLL_MS, Math.max(0, until - Date.now()))));
  }
  if (Date.now() < closes) {
    askRests(repo);
    console.log(`zemory ask - no answer yet; go on waiting with: zemory ask --wait ${sent.id}@${sent.sentAt}${flagValue(args, "--timeout") ? ` --timeout ${timeoutS}` : ""}`);
    process.exitCode = 3;
    return;
  }
  console.error(`zemory ask - no answer in ${timeoutS} s; stop here and report the open question instead of guessing`);
  process.exitCode = 2;
}
