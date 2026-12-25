/**
 * plan/44 §3 — the management tree: zemory at the root, every known repo under the repo its marker names as `owner`
 * (plan/29 §14b), a repo with no owner (or an owner that is not a known repo) directly under zemory. Each repo carries the
 * agents its marker declares (§4). The tree is read from the markers every time; it is never stored a second time.
 */
import { existsSync } from "node:fs";
import { readMarker } from "../../core/config.js";
import { repoRole } from "../../docs/region-links.js";
import { isSelfRoot, listKnownProjects, selfRepoRoot } from "../../projects.js";
import { writeJsonAtomic } from "../../util/fs-atomic.js";
import { vietnameseParts } from "./names.js";
import { isWriteLevel, listTemplates, ownTemplate, type WriteLevel } from "./templates.js";

/** One agent of a repo, as its marker declares it (`agents: [...]`). */
export interface RepoAgent {
  name: string;
  template: string;
  job: string;
  model: string;
  write: WriteLevel;
  budgetUsd: number;
  /** the account it runs as; empty = the machine's account in use */
  account?: string;
  createdAt?: string;
}

export interface TreeNode {
  name: string;
  root: string;
  /** the role of the repo's template (`workspace-manager` · `dept` · …), `root` for zemory, null when it has none */
  role: string | null;
  /** the owner the marker names, as written */
  owner: string | null;
  agents: RepoAgent[];
  children: TreeNode[];
}

const AGENT_NAME = /^[a-z0-9][a-z0-9-]{1,39}$/;

/** The agents the marker of `root` declares; an entry without a name or a template is skipped. One the app runs by itself is what its code
 *  says, whatever else stands beside its name. */
export function repoAgents(root: string): RepoAgent[] {
  const list = readMarker(root)?.data.agents;
  if (!Array.isArray(list)) return [];
  return list.filter((a): a is RepoAgent => !!a && typeof a === "object" && typeof a.name === "string" && typeof a.template === "string")
    .map((a) => { const own = ownTemplate(a.template); return own ? { ...a, job: own.job, model: own.model, write: own.write, budgetUsd: own.budgetUsd } : a; });
}

/** The tree of every repo on this machine. */
export function buildTree(): TreeNode {
  const known = listKnownProjects().filter((p) => existsSync(p.local));
  const node = (name: string, root: string): TreeNode => {
    const owner = readMarker(root)?.data.owner;
    return { name, root, role: repoRole(root)?.name ?? null, owner: typeof owner === "string" && owner ? owner : null, agents: repoAgents(root), children: [] };
  };
  const self = known.find((p) => isSelfRoot(p.root));
  const top = self ? node(self.name, self.local) : node("zemory", selfRepoRoot());
  top.role = "root";
  const nodes = known.filter((p) => p !== self).map((p) => node(p.name, p.local));
  const byName = new Map(nodes.map((n) => [n.name.toLowerCase(), n] as const));
  for (const n of nodes) {
    const parent = n.owner ? byName.get(n.owner.toLowerCase()) : undefined;
    (parent && parent !== n ? parent : top).children.push(n);
  }
  // managers first (they hold the branches), then by name
  const sort = (n: TreeNode): void => {
    n.children.sort((a, b) => (b.children.length > 0 ? 1 : 0) - (a.children.length > 0 ? 1 : 0) || a.name.localeCompare(b.name));
    n.children.forEach(sort);
  };
  sort(top);
  return top;
}

/** Adds an agent to the repo at `root`: written into its marker, the only place a repo's agents are declared. */
export function addAgent(root: string, input: Record<string, unknown>): RepoAgent {
  const marker = readMarker(root);
  if (!marker) throw new Error("this folder has no harness marker (docs/.harness.json)");
  const name = String(input.name ?? "").trim();
  if (!AGENT_NAME.test(name)) throw new Error("name: 2-40 characters, lower-case letters, digits and -");
  const vi = vietnameseParts(name);
  if (vi.length) throw new Error(`name: English only, not Vietnamese (${vi.join(", ")})`);
  const tpl = listTemplates().find((t) => t.name === input.template);
  if (!tpl) throw new Error(`no template "${String(input.template ?? "")}" on HS`);
  const job = String(input.job ?? "").trim();
  if (job.length < 10) throw new Error("job: describe the work in one sentence or more");
  const agents = repoAgents(root);
  if (agents.some((a) => a.name === name)) throw new Error(`this repo already has an agent "${name}"`);
  const budget = Number(input.budgetUsd);
  const agent: RepoAgent = {
    name, template: tpl.name, job, model: String(input.model ?? "").trim() || tpl.model,
    write: isWriteLevel(input.write) ? input.write : tpl.write,
    budgetUsd: budget > 0 && budget <= 50 ? budget : tpl.budgetUsd,
    ...(input.account ? { account: String(input.account) } : {}),
    createdAt: new Date().toISOString(),
  };
  writeJsonAtomic(marker.path, { ...marker.data, agents: [...(Array.isArray(marker.data.agents) ? marker.data.agents : []), agent] });
  return agent;
}
