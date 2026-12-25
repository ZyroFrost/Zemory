/**
 * plan/44 §4 — `zemory sync` builds the agent instances a repo declares (`agents` in its marker) from the templates on HS,
 * as Claude Code agents in the repo's `.claude/agents/<name>.md`. A file zemory built carries its stamp line; a file without
 * it is the person's own agent and is never written over or removed. An instance whose agent left the marker is removed.
 * No declaration ⇒ no instance; nothing builds one at run time.
 */
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { listTemplates, ownTemplate, type AgentTemplate } from "./templates.js";
import { repoAgents, type RepoAgent } from "./tree.js";

const STAMP = "<!-- zemory-agent:";
const READ_TOOLS = ["Read", "Grep", "Glob"];
const WRITE_TOOLS = ["Edit", "Write"];

export const agentsDir = (root: string): string => join(root, ".claude", "agents");

/** The tools an instance may use: the template's, without the write tools when it may not write. */
export function instanceTools(tpl: AgentTemplate, agent: RepoAgent): string[] {
  const base = tpl.tools.length ? tpl.tools : READ_TOOLS;
  const tools = agent.write === "none" ? base.filter((t) => !WRITE_TOOLS.includes(t) && t !== "Bash" && t !== "PowerShell") : [...new Set([...base, ...WRITE_TOOLS])];
  return tools.length ? tools : READ_TOOLS;
}

/** The text of one instance file. */
export function instanceText(tpl: AgentTemplate, agent: RepoAgent): string {
  const oneLine = (s: string): string => s.replace(/\s+/g, " ").trim();
  return [
    "---",
    `name: ${agent.name}`,
    `description: ${oneLine(agent.job)} (built by zemory sync from template ${tpl.name} v${tpl.version}; change the marker or the template, not this file)`,
    `model: ${agent.model || tpl.model}`,
    `tools: ${instanceTools(tpl, agent).join(", ")}`,
    "---",
    `${STAMP} ${tpl.name}@v${tpl.version} write=${agent.write} budget=${agent.budgetUsd} -->`,
    "",
    tpl.body,
    "",
    "## Your job in this repo",
    agent.job,
    "",
    "## Always",
    "- This repo's laws, constitution and TODO apply to you as to every session here.",
    "- You are a leaf of the management tree: hand nothing further down (Rule_Gate_105_HandoffDown Do 3).",
    "- Stuck on a decision only the person can make: `zemory ask \"<one question>\"`; never guess.",
    "- End with a `Measured:` section listing what proves the work is done.",
    "",
  ].join("\n");
}

const isOurs = (file: string): boolean => {
  try { return readFileSync(file, "utf8").includes(STAMP); } catch { return false; }
};

/** Brings `.claude/agents/` of `root` up to its marker; one line per change (nothing when all is current). */
export function syncAgentInstances(root: string, templates: AgentTemplate[] = listTemplates()): string[] {
  const out: string[] = [];
  const declared = repoAgents(root);
  const dir = agentsDir(root);
  const want = new Set<string>();
  for (const a of declared) {
    if (ownTemplate(a.template)) continue; // the app runs it by itself: no session calls it from a file
    const tpl = templates.find((t) => t.name === a.template);
    if (!tpl) { out.push(`! agent ${a.name}: no template "${a.template}" on HS - not built`); continue; }
    const file = join(dir, `${a.name}.md`);
    want.add(`${a.name}.md`);
    if (existsSync(file) && !isOurs(file)) { out.push(`! agent ${a.name}: .claude/agents/${a.name}.md is the repo's own - left alone`); continue; }
    const text = instanceText(tpl, a);
    let old: string;
    try { old = readFileSync(file, "utf8"); } catch { old = ""; }
    if (old === text) continue;
    mkdirSync(dir, { recursive: true });
    writeFileSync(file, text, "utf8");
    out.push(`${old ? "✔" : "+"} agent ${a.name} (${tpl.name} v${tpl.version}) → .claude/agents/${a.name}.md`);
  }
  if (existsSync(dir)) {
    for (const f of readdirSync(dir)) {
      if (!f.endsWith(".md") || want.has(f) || !isOurs(join(dir, f))) continue;
      rmSync(join(dir, f), { force: true });
      out.push(`- agent ${f.slice(0, -3)}: no longer in the marker, instance removed`);
    }
  }
  return out;
}
