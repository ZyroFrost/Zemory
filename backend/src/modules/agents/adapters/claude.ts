/**
 * plan/44 §3a — the Claude Code adapter: a run as one non-interactive `claude -p` in the receiving repo, its answer as
 * JSON (`result` · `session_id` · `total_cost_usd` · `subtype` · `is_error`). Measured on Claude Code 2.1.353: `--print`,
 * `--agent`, `--model`, `--permission-mode dontAsk`, `--max-budget-usd` (print only), `--output-format json`.
 */
import type { Run, RunStatus } from "../runs.js";

/** The words a run's session gets: the brief, how to ask the person when stuck, how to send the result back. */
export function runPrompt(run: Run): string {
  const b = run.brief;
  return [
    `Work handed to ${run.agent ? `the agent ${run.agent} of ` : ""}${run.to} by ${run.from} (run ${run.id}, Rule_Gate_105_HandoffDown).`,
    "",
    `Goal: ${b.goal}`,
    `Inputs: ${b.inputs}`,
    `Done when: ${b.done}`,
    `Send back: ${b.ret}`,
    `Budget: $${b.budgetUsd} for this run.`,
    "",
    "Read this repo's laws, constitution and TODO first, as every session here does. The inputs are pointers: open the originals yourself.",
    "Stuck on a decision only the person can make: run `zemory ask \"<one question>\"`, which messages the person's phone and waits for the answer. When it prints `--wait <token>`, run that command again until it gives the answer. Never guess.",
    run.agent ? "You are a leaf of the tree: hand nothing further down." : "Hand work further down only to a direct child, under Rule_Gate_105_HandoffDown.",
    "End your answer with a section `Measured:` that lists each measurement proving the done-when (a count, a total, a test run, a path). An answer without it is handed back.",
  ].join("\n");
}

/** The arguments of `claude` for a hidden run; the brief itself goes in on stdin (`runPrompt`). */
export function claudeArgs(run: Run): string[] {
  return [
    "-p",
    "--output-format", "json",
    "--permission-mode", "dontAsk",
    "--max-budget-usd", String(run.brief.budgetUsd),
    ...(run.agent ? ["--agent", run.agent] : []),
    ...(run.model ? ["--model", run.model] : []),
  ];
}

/** The arguments of `claude` for a run in a window: interactive, the person can watch and type. `resume` = the repo's session that
 *  was never closed, gone back to instead of a new one (Rule_Gate_106). */
export function claudeWindowArgs(run: Run, resume = ""): string[] {
  return [...(resume ? ["--resume", resume] : []), ...(run.agent ? ["--agent", run.agent] : []), ...(run.model ? ["--model", run.model] : []), runPrompt(run)];
}

export interface RunOutcome { status: RunStatus; result: string; costUsd?: number; sessionId?: string; error?: string }

/** The JSON a `claude -p --output-format json` printed, read into an outcome; anything else is a failed run. */
export function parseOutcome(stdout: string, exitCode: number | null): RunOutcome {
  const at = stdout.lastIndexOf("{\"type\"");
  let j: Record<string, unknown> | null;
  try { j = JSON.parse(at >= 0 ? stdout.slice(at) : stdout); } catch { j = null; }
  if (!j || typeof j !== "object") {
    return { status: "failed", result: "", error: `no JSON answer (exit ${exitCode ?? "?"}): ${stdout.trim().slice(-300)}` };
  }
  const subtype = String(j.subtype ?? "");
  const result = typeof j.result === "string" ? j.result : "";
  const costUsd = typeof j.total_cost_usd === "number" ? j.total_cost_usd : undefined;
  const sessionId = typeof j.session_id === "string" ? j.session_id : undefined;
  const base = { result, ...(costUsd !== undefined ? { costUsd } : {}), ...(sessionId ? { sessionId } : {}) };
  if (/budget/i.test(subtype)) return { ...base, status: "budget", error: "the run reached its budget" };
  if (j.is_error === true || (subtype && subtype !== "success")) return { ...base, status: "failed", error: subtype || "error" };
  return { ...base, status: "done" };
}

/** Whether an answer carries the measurements Rule_Gate_105 Do 4 asks for. */
export const hasMeasurements = (result: string): boolean => /^\s*(?:#+\s*|\*\*)?(?:measured|measurements?|số đo)\b\s*:?/im.test(result);
