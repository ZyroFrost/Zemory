// `zemory agent ...` - the management tree and its handoffs (plan/44, Rule_Gate_105_HandoffDown).
//
//   tree                          the tree: zemory at the root, each repo under its owner, each repo's agents
//   ls                            the agent templates on HS and the agents this repo declares
//   show <agent>                  one agent of this repo: template, model, write level, budget, instance file
//   give --to <child|self> [--agent <name>] --goal "<>" --inputs "<>" --done "<>" --return "<>" --budget <usd>
//        [--window] [--need-mb <n>] a handoff one level down; it waits for the person's approval
//   approve <id> · reject <id> [--why "<>"]       the person's decision on a pending handoff
//   runs [--all] [--last <n>] · run <id>          the run ledger (this repo's runs, or every run)
//   accept <id> · return <id> --why "<>"          the upper node measured the result again (Do 4)
//   stop <id>                                     stop a run
//   open --to <repo> --say "<first message>"     a session in another repo, in a terminal or on the Chat page as the setting says (plan/45 §6f)
//        [--by terminal|zemory] [--to-close] [--dry]
//   exec <id>                                     (internal) the hidden run itself, started by the runner
import { existsSync, unlinkSync } from "node:fs";
import { join } from "node:path";
import { findProjectRoot } from "../core/config.js";
import { approve, give, reject, verdict } from "../modules/agents/handoff.js";
import { agentsDir } from "../modules/agents/instances.js";
import { agentsTick, drain, freeMb } from "../modules/agents/queue.js";
import { execRun, stopRun } from "../modules/agents/runner.js";
import { getRun, listRuns, type Run } from "../modules/agents/runs.js";
import { listTemplates, ownTemplate } from "../modules/agents/templates.js";
import { buildTree, repoAgents, type TreeNode } from "../modules/agents/tree.js";
import { launch, machine, plan } from "../modules/chat/launch.js";
import { flagValue, positionalArgs } from "./_shared.js";

const capOf = (usd: number): string => (usd > 0 ? `$${usd}` : "no cap");

const USAGE = [
  "usage: zemory agent tree | ls | show <agent>",
  '       zemory agent give --to <child|self> [--agent <name>] --goal "<>" --inputs "<>" --done "<>" --return "<>" --budget <usd> [--window] [--need-mb <n>]',
  '       zemory agent approve <id> | reject <id> [--why "<>"]',
  '       zemory agent open --to <repo> --say "<first message>" [--by terminal|zemory] [--to-close] [--dry]',
  "       zemory agent runs [--all] [--last <n>] | run <id>",
  '       zemory agent accept <id> | return <id> --why "<>" | stop <id>',
];
const VALUE_FLAGS = new Set(["--to", "--agent", "--goal", "--inputs", "--done", "--return", "--budget", "--need-mb", "--why", "--last", "--say", "--by"]);

const here = (): string => {
  const root = findProjectRoot(process.cwd());
  if (!root) throw new Error("not inside a repo with a harness marker");
  return root;
};

function printTree(n: TreeNode, depth = 0): void {
  const pad = "  ".repeat(depth);
  console.log(`${pad}${depth ? "└ " : ""}${n.name}${n.role ? `  (${n.role})` : ""}`);
  for (const a of n.agents) console.log(`${pad}    ◆ ${a.name}  ${a.template} · ${a.model} · write ${a.write} · ${capOf(a.budgetUsd)}`);
  for (const c of n.children) printTree(c, depth + 1);
}

const line = (r: Run): string =>
  `  ${r.id}  ${r.status.padEnd(8)} ${(r.verify ?? "").padEnd(8)} ${r.from} → ${r.to}${r.agent ? `/${r.agent}` : ""}  ${r.brief.goal.slice(0, 60)}${r.costUsd !== undefined ? `  $${r.costUsd.toFixed(2)}` : ""}`;

function printRun(r: Run): void {
  console.log(`run ${r.id} - ${r.status}${r.verify ? ` · verify ${r.verify}` : ""}`);
  console.log(`  from ${r.from} → ${r.to}${r.agent ? ` (agent ${r.agent})` : ""} · ${r.mode} · needs ${r.needMb} MB`);
  console.log(`  goal:      ${r.brief.goal}`);
  console.log(`  inputs:    ${r.brief.inputs}`);
  console.log(`  done when: ${r.brief.done}`);
  console.log(`  send back: ${r.brief.ret}`);
  console.log(`  budget:    $${r.brief.budgetUsd}${r.costUsd !== undefined ? ` · spent $${r.costUsd.toFixed(2)}` : ""}`);
  for (const [k, v] of [["given", r.createdAt], ["approved", r.approvedAt], ["started", r.startedAt], ["ended", r.endedAt]] as const) if (v) console.log(`  ${k.padEnd(10)} ${v}`);
  if (r.sessionId) console.log(`  session:   ${r.sessionId}`);
  if (r.error) console.log(`  error:     ${r.error}`);
  if (r.note) console.log(`  note:      ${r.note}`);
  if (r.resultHead) console.log(`  result:\n${r.resultHead.split("\n").map((l) => `    ${l}`).join("\n")}`);
}

export async function cmdAgent(args: string[]): Promise<void> {
  const [verb, ...rest] = args;
  const pos = positionalArgs(rest, VALUE_FLAGS);
  const id = pos[0] ?? "";
  if (verb === "tree") return printTree(buildTree());
  if (verb === "ls") {
    console.log(`templates on HS (${listTemplates().length}):`);
    for (const t of listTemplates()) console.log(`  ${t.name.padEnd(16)} v${t.version}  ${t.model} · write ${t.write} · ${capOf(t.budgetUsd)}  ${t.job}`);
    const mine = repoAgents(here());
    console.log(mine.length ? `this repo's agents (${mine.length}):` : "this repo declares no agent (add one on the Projects page, or `agents` in its marker)");
    for (const a of mine) console.log(`  ${a.name.padEnd(16)} ${a.template} · ${a.model} · write ${a.write} · ${capOf(a.budgetUsd)}  ${a.job}`);
    return;
  }
  if (verb === "show" && id) {
    const a = repoAgents(here()).find((x) => x.name === id);
    if (!a) throw new Error(`this repo declares no agent "${id}"`);
    console.log(`agent ${a.name} - template ${a.template} · model ${a.model} · write ${a.write} · budget ${capOf(a.budgetUsd)}${a.account ? ` · account ${a.account}` : ""}`);
    console.log(`  job: ${a.job}`);
    console.log(ownTemplate(a.template) ? "  run by the app itself: no instance file, no handoff" : `  instance: ${agentsDir(here())}\\${a.name}.md (built by zemory sync)`);
    return;
  }
  if (verb === "give") {
    const budget = flagValue(rest, "--budget");
    const run = give({
      fromRoot: here(),
      to: flagValue(rest, "--to") ?? "",
      agent: flagValue(rest, "--agent"),
      brief: { goal: flagValue(rest, "--goal"), inputs: flagValue(rest, "--inputs"), done: flagValue(rest, "--done"), ret: flagValue(rest, "--return"), budgetUsd: budget === undefined ? NaN : Number(budget) },
      mode: rest.includes("--window") ? "window" : "hidden",
      needMb: Number(flagValue(rest, "--need-mb")) || undefined,
    });
    console.log(`zemory agent give - run ${run.id}: ${run.from} → ${run.to}${run.agent ? `/${run.agent}` : ""}, waiting for the person's approval`);
    console.log("  The person approves it on the Projects page, or says so and the session runs `zemory agent approve " + run.id + "`.");
    return;
  }
  if (verb === "open") {
    const word = join(here(), "docs", ".harness-state", ".allow-launch"), more = existsSync(word);
    const w = machine(), l = plan({ to: flagValue(rest, "--to") ?? "", say: flagValue(rest, "--say") ?? "", by: flagValue(rest, "--by"), toClose: rest.includes("--to-close"), more }, w);
    const what = `${l.name} in ${l.root} (${l.resume ? `resumes ${l.resume}` : "a new session"})`;
    if (rest.includes("--dry")) return void console.log(`zemory agent open - would open ${what} by ${l.by}; nothing was opened`);
    if (more) unlinkSync(word); // one use
    const r = await launch(l, w);
    if (r.note) console.log(`zemory agent open - ${r.note}`);
    console.log(`zemory agent open - ${what} opened ${r.by === "zemory" ? `on the Chat page, hidden: session ${r.session}, pid ${r.pid}` : "in a terminal window of its own"}`);
    return;
  }
  if (verb === "approve" && id) {
    const run = approve(id);
    const started = drain();
    console.log(`zemory agent approve - run ${run.id} approved; ${started.includes(run.id) ? "started" : `queued (needs ${run.needMb} MB, ${freeMb()} MB free)`}`);
    return;
  }
  if (verb === "reject" && id) return void console.log(`zemory agent reject - run ${reject(id, flagValue(rest, "--why") ?? "").id} turned down`);
  if (verb === "runs") {
    const root = rest.includes("--all") ? "" : here().toLowerCase();
    const runs = listRuns().filter((r) => !root || r.fromRoot.toLowerCase() === root || r.toRoot.toLowerCase() === root);
    const last = runs.slice(-(Number(flagValue(rest, "--last")) || 20));
    console.log(`zemory agent runs - ${runs.length} run(s)${root ? " of this repo" : ""}, last ${last.length}:`);
    for (const r of last) console.log(line(r));
    return;
  }
  if (verb === "run" && id) {
    const r = getRun(id);
    if (!r) throw new Error(`no run ${id}`);
    return printRun(r);
  }
  if ((verb === "accept" || verb === "return") && id) {
    const r = verdict(id, verb === "accept", flagValue(rest, "--why") ?? "");
    return void console.log(`zemory agent ${verb} - run ${r.id}: verify ${r.verify}`);
  }
  if (verb === "stop" && id) {
    stopRun(id);
    agentsTick();
    return void console.log(`zemory agent stop - run ${id} stopped`);
  }
  if (verb === "exec" && id) {
    const r = execRun(id);
    agentsTick();
    return void console.log(`zemory agent exec - run ${r.id}: ${r.status}`);
  }
  console.log(USAGE.join("\n"));
  if (verb) process.exitCode = 1;
}
