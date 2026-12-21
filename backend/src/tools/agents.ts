/**
 * plan/44 §9 — the MCP mirror of `zemory agent`: the management tree, the run ledger, and giving a handoff, through the same
 * modules as the CLI and the Projects page (Cons_Core_117: a mirror, not a second implementation). There is no approve tool:
 * approving a handoff is the person's decision (Rule_Gate_105_HandoffDown Do 6) - the Projects page or the guarded CLI.
 */
import { compactResult, errorResult as error } from "./results.js";

type JsonObject = Record<string, unknown>;
const str = (v: unknown): string => (typeof v === "string" ? v.trim() : "");

export const AGENT_TOOLS = [
  {
    name: "agents_tree",
    description:
      "The management tree of this machine: zemory at the root, each repo under the repo its marker names as owner, and the " +
      "agents each repo declares. Read only. WHEN TO CALL: before giving a handoff (only a direct child takes one), or when the " +
      "person asks which repos or agents sit where.",
    inputSchema: { type: "object", properties: {}, additionalProperties: false },
  },
  {
    name: "agent_runs",
    description:
      "The handoff runs of this machine, newest first: who gave what to whom, status (pending · waiting · running · stalled · " +
      "done · failed · budget · stopped · rejected), re-measure verdict, cost, the head of the result. Read only. WHEN TO CALL: " +
      "after giving a handoff, to see whether it was approved, ran and came back with its measurements.",
    inputSchema: {
      type: "object",
      properties: { repo: { type: "string", description: "Only runs given by or to this repo folder." }, last: { type: "number", description: "How many (default 20)." } },
      additionalProperties: false,
    },
  },
  {
    name: "agent_give",
    description:
      "Give a handoff one level down (Rule_Gate_105_HandoffDown): from the repo `from` (its folder) to a direct child by owner, or " +
      "to one of its own agents with to='self'. The brief has exactly four parts plus a budget; background goes as pointers. The " +
      "run waits for the person's approval on the Projects page. WHEN TO CALL: the work lies wholly inside the receiving repo.",
    inputSchema: {
      type: "object",
      properties: {
        from: { type: "string", description: "The folder of the repo giving the work." },
        to: { type: "string", description: "A direct child repo's name, or 'self'." },
        agent: { type: "string", description: "An agent of the receiving repo (a leaf), optional." },
        goal: { type: "string" }, inputs: { type: "string" }, done: { type: "string", description: "Done when." },
        return: { type: "string", description: "What to send back." }, budgetUsd: { type: "number" },
      },
      required: ["from", "to", "goal", "inputs", "done", "return", "budgetUsd"],
      additionalProperties: false,
    },
  },
] as const;

/** null = not an agent tool. */
export async function callAgentTool(name: string, args: JsonObject) {
  if (!AGENT_TOOLS.some((t) => t.name === name)) return null;
  try {
    if (name === "agents_tree") return compactResult((await import("../modules/agents/tree.js")).buildTree());
    if (name === "agent_runs") {
      const repo = str(args.repo).replace(/\\/g, "/").toLowerCase();
      const all = (await import("../modules/agents/runs.js")).listRuns().reverse();
      const mine = all.filter((r) => !repo || [r.fromRoot, r.toRoot].some((p) => p.replace(/\\/g, "/").toLowerCase() === repo));
      return compactResult(mine.slice(0, Number(args.last) > 0 ? Number(args.last) : 20));
    }
    const { give } = await import("../modules/agents/handoff.js");
    const run = give({
      fromRoot: str(args.from), to: str(args.to), agent: str(args.agent) || undefined,
      brief: { goal: str(args.goal), inputs: str(args.inputs), done: str(args.done), ret: str(args.return), budgetUsd: Number(args.budgetUsd) },
    });
    return compactResult({ id: run.id, status: run.status, to: run.to, agent: run.agent, note: "waits for the person's approval on the Projects page" });
  } catch (e) {
    return error(e instanceof Error ? e.message : String(e));
  }
}
