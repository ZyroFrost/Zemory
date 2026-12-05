// Rule_Gate_102_HeartbeatEveryRun v6 at the end of a turn (a department repo, 05/12): a turn woken only by a watch notice
// with no news - a beat, or a watch that expired - gets no reply (Do 3). That session answered every beat "still running"
// for hours; the PreToolUse guard never sees a reply, so the Stop hook judges it.

// what a watch notice says when something happened: the run ended, stalled or failed
const NEWS = /\b(DONE|STALL|ALARM|FAIL(?:ED)?|ERROR|Traceback)\b|exit=|exit code/i;

interface Opened { notice: string; text: string[]; tools: string[] }

/** The last record of the turn that woke the agent, with the agent's words and tool calls after it. */
function lastOpening(turnText: string): Opened | null {
  let cur: Opened | null = null;
  for (const line of turnText.split("\n")) {
    if (!line.trim()) continue;
    let j: { type?: string; message?: { content?: unknown } };
    try { j = JSON.parse(line); } catch { continue; }
    const c = j.message?.content;
    if (j.type === "user") {
      const said = typeof c === "string" ? c : Array.isArray(c) ? (c as Array<{ type?: string; text?: string }>).filter((b) => b?.type === "text").map((b) => b.text ?? "").join("\n") : "";
      if (said.trim()) cur = { notice: said, text: [], tools: [] };
      continue;
    }
    if (j.type !== "assistant" || !cur || !Array.isArray(c)) continue;
    for (const b of c as Array<{ type?: string; text?: string; name?: string }>) {
      if (b?.type === "text" && b.text?.trim()) cur.text.push(b.text.trim());
      if (b?.type === "tool_use" && b.name) cur.tools.push(b.name);
    }
  }
  return cur;
}

/** A watch notice with nothing in it to act on: a beat of a Monitor, or the notice that a Monitor expired. */
export function noNewsNotice(notice: string): boolean {
  const s = notice.trim();
  if (!s.startsWith("<task-notification>")) return false;
  const event = /<event>([\s\S]*?)<\/event>/.exec(s)?.[1] ?? "";
  if (/Monitor expired after/.test(event)) return true;
  // only the wrapper's own beat line: a watch the agent wrote prints what it chose to report (measured 05/12 on 21734 turns:
  // "copied 21,555,040 rows" and "the run wrote 85,172 keys" came from such watches and are news)
  return /<summary>Monitor event:/.test(s) && /^\s*HEARTBEAT\b/.test(event) && !NEWS.test(event);
}

/** null = no reply to a notice without news · string = the block reason. */
export function replyToQuiet(turnText: string): string | null {
  const o = lastOpening(turnText);
  if (!o || !o.text.length || !noNewsNotice(o.notice)) return null;
  // the wake was used for work: the words report that work, not the beat
  if (o.tools.some((t) => t !== "Monitor" && t !== "TaskStop")) return null;
  return "Rule_Gate_102_HeartbeatEveryRun: this turn was woken only by a watch notice with no news (a beat, or a watch that " +
    "expired), and the reply writes to the chat. An expiry or a beat with no news gets no reply (Do 3): re-arm the watch with " +
    "`--new` if it expired and end the turn without words. STALL ALARM and DONE are the news that get a reply:\n  " +
    o.text.join(" ").slice(0, 110);
}
