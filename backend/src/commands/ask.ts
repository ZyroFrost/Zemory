// `zemory ask "<question>" [--timeout <s>]` - an agent stuck on a decision only the person can make asks them where they
// are: the question goes to `<this machine>/user` (the project chat and the paired phone show it, plan/41), and the command
// waits for the answer - a letter to this repo that replies to the question, or any letter from the person after it.
// Prints the answer and exits 0; no answer in time -> exit 2, and the agent stops and reports instead of guessing.
import { basename } from "node:path";
import { findProjectRoot } from "../core/config.js";
import { landedSince, markRead, type InboxRow } from "../memory/mail.js";
import { tellPerson } from "../modules/agents/notify.js";
import { flagValue, positionalArgs } from "./_shared.js";

const DEFAULT_TIMEOUT_S = 1800;
const POLL_MS = 3000;
const PERSON = new Set(["user", "phone"]);

/** The answer to the question `qid` among letters that landed for the repo: a reply to it first, else the person's first letter. */
export function answerOf(rows: InboxRow[], qid: string): InboxRow | null {
  return rows.find((r) => r.env.replyTo === qid) ?? rows.find((r) => PERSON.has(r.env.from.repo.toLowerCase())) ?? null;
}

export async function cmdAsk(args: string[]): Promise<void> {
  const question = positionalArgs(args, new Set(["--timeout"])).join(" ").trim();
  if (!question) {
    console.log('usage: zemory ask "<one question>" [--timeout <s>]');
    process.exitCode = 1;
    return;
  }
  const root = findProjectRoot(process.cwd()) ?? process.cwd();
  const repo = basename(root);
  const run = process.env.ZEMORY_AGENT_RUN;
  const sent = tellPerson(repo, `${question}\n\n(asked by the agent of ${repo}${run ? `, run ${run}` : ""}; reply here and it goes on)`, { title: "question" });
  if (!sent) {
    console.error("zemory ask - the question could not be delivered (mail store unavailable); stop and report the question instead");
    process.exitCode = 2;
    return;
  }
  const timeoutS = Number(flagValue(args, "--timeout")) || DEFAULT_TIMEOUT_S;
  console.error(`zemory ask - question ${sent.id.slice(0, 8)} sent to the person; waiting up to ${timeoutS} s for the answer`);
  const until = Date.now() + timeoutS * 1000;
  while (Date.now() < until) {
    const hit = answerOf(landedSince(repo, sent.sentAt), sent.id);
    if (hit) {
      markRead([hit.env.id]);
      console.log(hit.env.body);
      return;
    }
    await new Promise((r) => setTimeout(r, POLL_MS));
  }
  console.error(`zemory ask - no answer in ${timeoutS} s; stop here and report the open question instead of guessing`);
  process.exitCode = 2;
}
