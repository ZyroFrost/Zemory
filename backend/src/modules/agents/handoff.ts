/**
 * plan/44 §6 · Rule_Gate_105_HandoffDown — a handoff: one level down, a brief of four parts plus a budget, the person's
 * approval before it runs. The guard hook of the law blocks the shape of the command; this code holds what only the tree
 * knows (a direct child by owner) and what must hold whoever calls it (a leaf gives nothing, no run without approval).
 */
import { basename, resolve } from "node:path";
import { appendRun, getRun, newRunId, type Brief, type Run } from "./runs.js";
import { ownTemplate } from "./templates.js";
import { buildTree, repoAgents, type TreeNode } from "./tree.js";

const LAW = "Rule_Gate_105_HandoffDown";
// the same measure as the law's hook and Rule_Gate_93_SubagentSmallOnly
const FILE = /[\w./\\-]+\.(md|ts|tsx|js|mjs|cjs|py|ps1|sql|json|html|css|csv|xlsx|pbix|docx|pptx|yaml|yml|txt)\b/gi;
const FOLDER = /(?:^|[\s("'`])((?:[\w.-]+\/)+)(?=[\s)"'`,.;:]|$)/g;
const SKILL = /\b(?:skill\s+[a-z][\w-]+|Skill_[A-Z]\w+|[a-z]+-[a-z]+(?:-[a-z]+)?\/SKILL\.md)\b/g;
const DOC_WORD = /\b(?:design standard|standard|template|spec(?:ification)?|plan|handbook|guideline)s?\b|chuẩn|mẫu|đặc tả|kế hoạch/gi;
export const MAX_SOURCES = 5;
export const MAX_CHARS = 4000;
export const DEFAULT_NEED_MB = 1024;
/** the two outcomes of the upper node measuring a result again: index 1 = it matched */
const OUTCOME = ["returned", "pass"] as const;

/** What is wrong with a brief (empty = it keeps Do 2). */
export function briefProblems(b: Partial<Brief>): string[] {
  const out: string[] = [];
  const parts: [keyof Brief, string][] = [["goal", "goal"], ["inputs", "inputs"], ["done", "done when"], ["ret", "send back"]];
  for (const [k, name] of parts) if (!String(b[k] ?? "").trim()) out.push(`missing ${name}`);
  const budget = Number(b.budgetUsd);
  if (!(budget > 0) || budget > 50) out.push("budget: a number of dollars above 0, at most 50");
  const text = [b.goal, b.inputs, b.done, b.ret].map((x) => String(x ?? "")).join("\n");
  const sources = new Set([...(text.match(FILE) ?? []), ...[...text.matchAll(FOLDER)].map((m) => m[1]), ...(text.match(SKILL) ?? [])]);
  const docs = new Set((text.match(DOC_WORD) ?? []).map((w) => w.toLowerCase())).size;
  const n = sources.size + (docs >= 2 ? docs : 0);
  if (n >= MAX_SOURCES) out.push(`${n} sources named (under ${MAX_SOURCES})`);
  if (text.length >= MAX_CHARS) out.push(`${text.length} characters (under ${MAX_CHARS})`);
  return out;
}

const norm = (p: string): string => resolve(p).replace(/\\/g, "/").replace(/\/+$/, "").toLowerCase();

/** The node of the tree whose folder is `root`. */
export function nodeOf(tree: TreeNode, root: string): TreeNode | null {
  if (norm(tree.root) === norm(root)) return tree;
  for (const c of tree.children) {
    const hit = nodeOf(c, root);
    if (hit) return hit;
  }
  return null;
}

/** Why the agent of this repo takes no handoff ("" = it does). */
function noTaker(name: string, root: string, agent: string): string {
  const a = repoAgents(root).find((x) => x.name === agent);
  if (!a) return `${name} declares no agent "${agent}" (its marker's agents)`;
  return ownTemplate(a.template) ? `the app runs ${name}'s agent "${agent}" by itself: nobody hands it work (a change of a law reaches it by \`zemory gates submit\`)` : "";
}

/** Where a handoff from `fromRoot` to `to` (a child repo's name, or `self` with an agent) lands, or why it may not. */
export function resolveTarget(tree: TreeNode, fromRoot: string, to: string, agent?: string): { name: string; root: string } | { error: string } {
  const me = nodeOf(tree, fromRoot);
  if (!me) return { error: `${basename(fromRoot)} is not on the management tree (not a known repo of this machine)` };
  if (!to || to === "self" || to.toLowerCase() === me.name.toLowerCase()) {
    if (!agent) return { error: "a handoff to this repo itself needs --agent <one of its agents>" };
    const why = noTaker(me.name, me.root, agent);
    return why ? { error: why } : { name: me.name, root: me.root };
  }
  const child = me.children.find((c) => c.name.toLowerCase() === to.toLowerCase());
  if (!child) {
    const names = me.children.map((c) => c.name).join(", ") || "none";
    return { error: `${to} is not a direct child of ${me.name} by owner - one level down only (${LAW} Do 3); its children: ${names}` };
  }
  const why = agent ? noTaker(child.name, child.root, agent) : "";
  return why ? { error: why } : { name: child.name, root: child.root };
}

export interface GiveInput { fromRoot: string; to: string; agent?: string; brief: Partial<Brief>; mode?: "hidden" | "window"; needMb?: number }

/** Records a handoff as `pending`: it runs only once the person approves it (Do 6). Throws with the reason it may not. */
export function give(input: GiveInput, env: NodeJS.ProcessEnv = process.env, tree: TreeNode = buildTree()): Run {
  if (env.ZEMORY_AGENT_LEAF) throw new Error(`a leaf (an agent instance) hands nothing further down (${LAW} Do 3)`);
  const problems = briefProblems(input.brief);
  if (problems.length) throw new Error(`the brief breaks ${LAW} Do 2: ${problems.join(" · ")}`);
  const target = resolveTarget(tree, input.fromRoot, input.to, input.agent);
  if ("error" in target) throw new Error(target.error);
  const from = nodeOf(tree, input.fromRoot);
  const b = input.brief as Brief;
  const run: Run = {
    id: newRunId(),
    from: from?.name ?? basename(input.fromRoot),
    fromRoot: from?.root ?? input.fromRoot,
    to: target.name,
    toRoot: target.root,
    ...(input.agent ? { agent: input.agent } : {}),
    brief: { goal: b.goal.trim(), inputs: b.inputs.trim(), done: b.done.trim(), ret: b.ret.trim(), budgetUsd: Number(b.budgetUsd) },
    mode: input.mode === "window" ? "window" : "hidden",
    needMb: input.needMb && input.needMb > 0 ? input.needMb : DEFAULT_NEED_MB,
    createdAt: new Date().toISOString(),
    status: "pending",
  };
  appendRun(run);
  return run;
}

const pendingRun = (id: string): Run => {
  const run = getRun(id);
  if (!run) throw new Error(`no run ${id}`);
  if (run.status !== "pending") throw new Error(`run ${run.id} is ${run.status}, not waiting for approval`);
  return run;
};

/** The person approves a pending handoff: it goes to the queue (`waiting`). */
export function approve(id: string): Run {
  const run = pendingRun(id);
  const approvedAt = new Date().toISOString();
  appendRun({ id: run.id, approvedAt, status: "waiting" });
  return { ...run, approvedAt, status: "waiting" };
}

/** The person turns a pending handoff down. */
export function reject(id: string, note = ""): Run {
  const run = pendingRun(id);
  appendRun({ id: run.id, status: "rejected", endedAt: new Date().toISOString(), ...(note ? { note } : {}) });
  return { ...run, status: "rejected" };
}

/** The upper node measured the result again (Do 4): it matched, or it goes back with why. */
export function verdict(id: string, matched: boolean, note = ""): Run {
  const run = getRun(id);
  if (!run) throw new Error(`no run ${id}`);
  if (run.status !== "done") throw new Error(`run ${run.id} is ${run.status}; only a finished run is accepted or handed back`);
  if (!matched && !note.trim()) throw new Error("say why it goes back (--why)");
  const outcome = OUTCOME[matched ? 1 : 0];
  appendRun({ id: run.id, verify: outcome, ...(note ? { note } : {}) });
  return { ...run, verify: outcome };
}
