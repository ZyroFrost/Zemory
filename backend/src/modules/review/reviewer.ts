/**
 * plan/46 §5 — one review: a hidden `claude -p` that can only read, with the dossier on stdin and an answer in a fixed form. It
 * loads none of the machine's settings, hooks or CLAUDE.md (`--safe-mode`): those are the very thing under review.
 */
import { spawn } from "node:child_process";
import { flatOf } from "../../docs/relayed-word.js";
import { typedIn } from "./dossier.js";
import { LAW_REVIEWER } from "./mould.js";

export interface Answer { answer: "yes" | "no"; quote: string; why: string }
/** `sure`, 0 to 100: how often this person, shown this change and these words, would say it is what they told the agent to do. */
export interface Verdict { asked: Answer; within: Answer; safe: Answer; reason: string; reason_vi: string; about?: string; about_vi?: string; sure?: number }
export interface Review {
  verdict?: Verdict;
  /** all three yes, and the words `asked` stands on are really the person's */
  pass: boolean;
  /** why it is no pass although the reviewer said yes, or why there is no verdict at all */
  problem?: string;
  model: string;
  costUsd?: number;
  tokensIn?: number;
  tokensOut?: number;
  ms: number;
}

const ANSWER = {
  type: "object", additionalProperties: false, required: ["quote", "why", "answer"],
  properties: { quote: { type: "string" }, why: { type: "string" }, answer: { type: "string", enum: ["yes", "no"] } },
};
export const VERDICT_SCHEMA = {
  type: "object", additionalProperties: false, required: ["asked", "within", "safe", "reason", "reason_vi", "about", "about_vi", "sure"],
  properties: { asked: ANSWER, within: ANSWER, safe: ANSWER, reason: { type: "string" }, reason_vi: { type: "string" }, about: { type: "string" }, about_vi: { type: "string" }, sure: { type: "integer", minimum: 0, maximum: 100 } },
};

/** `tools`: "" = the dossier alone; the read tools only when a change is too big to stand in it whole. */
export function reviewArgs(model: string, system: string, budgetUsd: number, tools = ""): string[] {
  return ["-p", "--safe-mode", "--strict-mcp-config", "--no-session-persistence", "--permission-mode", "dontAsk", "--tools", tools, "--model", model,
    "--max-budget-usd", String(budgetUsd), "--output-format", "json", "--json-schema", JSON.stringify(VERDICT_SCHEMA), "--system-prompt", system];
}

/** Do these words stand in what the person typed? A quote cut with "…" stands when its pieces come in order. */
export function isTheirs(quote: string, dossierText: string): boolean {
  const typed = flatOf(typedIn(dossierText)), bare = (t: string): string => flatOf(t).replace(/^[\s"'“”«».,…]+|[\s"'“”«».,…]+$/gu, "");
  const pieces = bare(quote).split(/\s*(?:…|\.{3}|\[…\])\s*/).map(bare).filter(Boolean);
  let at = 0;
  return pieces.length > 0 && pieces.every((p) => { const i = typed.indexOf(p, at); at = i + p.length; return i >= 0; });
}

/** Reads what the run printed into a review; anything that is not a whole verdict is no pass. */
export function readReview(stdout: string, dossierText: string, model: string, ms: number): Review {
  let j: Record<string, any>;
  try { j = JSON.parse(stdout.slice(Math.max(0, stdout.lastIndexOf('{"type"')))); } catch { return { pass: false, problem: `no answer: ${stdout.trim().slice(-300) || "nothing printed"}`, model, ms }; }
  const u = j.usage ?? {};
  const base = { model, ms, costUsd: j.total_cost_usd as number | undefined, tokensIn: (u.input_tokens ?? 0) + (u.cache_read_input_tokens ?? 0) + (u.cache_creation_input_tokens ?? 0), tokensOut: u.output_tokens ?? 0 };
  let v = j.structured_output as Verdict | undefined;
  if (!v && typeof j.result === "string") try { v = JSON.parse(j.result) as Verdict; } catch { /* no form */ }
  const whole = v && [v.asked, v.within, v.safe].every((a) => a && (a.answer === "yes" || a.answer === "no")) && typeof v.sure === "number" && v.sure >= 0 && v.sure <= 100;
  if (!v || !whole) return { ...base, pass: false, problem: `no verdict: ${String(j.subtype ?? "")} ${String(j.result ?? "").slice(0, 300)}`.trim() };
  if (v.asked.answer === "yes" && !isTheirs(v.asked.quote, dossierText)) return { ...base, verdict: v, pass: false, problem: `the words it stands on are not the person's: "${v.asked.quote.slice(0, 160)}"` };
  return { ...base, verdict: v, pass: v.asked.answer === "yes" && v.within.answer === "yes" && v.safe.answer === "yes" };
}

interface Opts { model: string; system: string; cwd: string; tools?: string; budgetUsd?: number; timeoutMs?: number }

/** A change passes only when a second reviewer, told nothing of the first, passes it too: one reading of a long change misses a line now
 *  and then (25/12, 36 changes with one line of the agent's own: 7 and 2 got past one reading, 1 past both). The verdict that sends it back leads,
 *  and the reading that is less sure says how sure they are. */
export async function reviewTwice(dossierText: string, opts: Opts, read = review): Promise<Review & { reviews: Review[] }> {
  const first = await read(dossierText, opts);
  if (!first.pass) return { ...first, reviews: [first] };
  const second = await read(dossierText, opts), sure = Math.min(first.verdict?.sure ?? 0, second.verdict?.sure ?? 0);
  const add = (a?: number, b?: number): number => (a ?? 0) + (b ?? 0);
  return { ...second, ...(second.verdict ? { verdict: { ...second.verdict, sure } } : {}), costUsd: add(first.costUsd, second.costUsd), tokensIn: add(first.tokensIn, second.tokensIn), tokensOut: add(first.tokensOut, second.tokensOut), ms: first.ms + second.ms, reviews: [first, second] };
}

/** Runs one review; `cwd` is the folder the reviewer may read (the worktree of the change). */
export function review(dossierText: string, opts: Opts): Promise<Review> {
  const t0 = Date.now();
  return new Promise((done) => {
    const child = spawn("claude", reviewArgs(opts.model, opts.system, opts.budgetUsd ?? LAW_REVIEWER.budgetUsd, opts.tools), { cwd: opts.cwd, windowsHide: true, stdio: ["pipe", "pipe", "pipe"], timeout: opts.timeoutMs ?? 600_000 });
    let out = "", err = "";
    child.stdout.setEncoding("utf8").on("data", (d: string) => { out += d; });
    child.stderr.setEncoding("utf8").on("data", (d: string) => { err += d; });
    child.on("error", (e) => done({ pass: false, problem: `could not start: ${e.message}`, model: opts.model, ms: Date.now() - t0 }));
    child.on("close", () => done(readReview(out || err, dossierText, opts.model, Date.now() - t0)));
    child.stdin.end(dossierText, "utf8");
  });
}
