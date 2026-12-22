// What a tool call of this turn really showed (22/12). Rule_Gate_01 accepted any check command: a test run that ended red let the
// turn end as done (measured on 120 sessions: 20 of 314 turns with a check ended right after a red one), and a call a hook had
// stopped counted as run. Rule_Gate_11 accepted "18/18 pass" after any call at all, a file read included.
import type { Call } from "./turn-evidence.js";

/** A hook stopped the call before it ran: the host records the hook's words as the call's failed result. */
export const neverRan = (c: Call): boolean => c.error === true && /^\s*(?:<tool_use_error>\s*)?PreToolUse:\w+ hook error/.test(c.result ?? "");

// the runners' own words for a red run: node --test, tsc, pytest, jest and vitest
const RED = /^\W*fail\s+[1-9]\d*\s*$|\berror TS\d+|^=+.*\b[1-9]\d* failed\b|^\s*Tests?:?\s+.*\b[1-9]\d* failed\b/m;

/** Did this check go red? Its printed count says so, or the command failed while the check was its last statement (a `grep`
 *  after the check fails on "nothing found", which says nothing about the check). No answer on disk yet = not red. */
export function checkWentRed(c: Call, last: boolean): boolean {
  if (c.result === undefined) return false;
  return RED.test(c.result) || (last && c.error === true && /Exit code [1-9]/.test(c.result));
}

/** Does the reply say that something is still red? "no longer red" and "fixed the error" do not say it. */
export function redAdmitted(reply: string): boolean {
  const t = reply.replace(/(?:hết|không còn|ko còn|0|no|zero)\s+(?:\p{L}+\s+){0,2}?(?:đỏ|lỗi|fail\p{L}*|errors?|red)(?![\p{L}])/giu, " ");
  return /(?<![\p{L}])(?:đỏ|fail(?:s|ed|ing|ure|ures)?|red|chưa (?:đạt|qua|xanh|chạy được|sạch)|không (?:đạt|qua được|chạy được)|(?:còn|vẫn|bị|đang|ra|báo) (?:\p{L}+ ){0,2}(?:\d+ )?lỗi|\d+ lỗi|still broken)(?![\p{L}])/iu.test(t);
}

/** Everything the agent was shown this turn, as raw transcript text: tool results, notices, messages; not its own words. */
export function seenThisTurn(transcriptText: string): string {
  return transcriptText.split("\n").filter((l) => l.trim() && !/"type"\s*:\s*"assistant"/.test(l)).join("\n");
}
