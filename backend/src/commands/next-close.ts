// The machine half of harness-session-close, run by `zemory next`. The skill stays the one source (the person 21/12: a skill
// is kept as it was; when it is edited the script must take the edit exactly, so a run by hand and an automatic run are the
// same): the steps come from the skill's own `flow.json`, beside its text in the repo's copy, and every `zemory` command the
// text names must be a step of the flow or a command the flow leaves to the agent - a skill and a flow that disagree refuse
// the run, naming the difference.
import { execFileSync } from "node:child_process";
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { harnessPathsAt } from "../core/config.js";
import { harnessState } from "../core/harness-home.js";

export interface FlowStep {
  section: string;
  cmd?: string;
  run?: string[];
  check?: string[] | null;
  gate: "none" | "exit0" | "archive" | "tidy" | "clean" | "runs";
  commit?: string[];
  block_rows?: number[];
}
export interface Flow { flow: string; skill: string; steps: FlowStep[]; agent: string[] }
export interface CloseRun { lines: string[]; gaps: string[] }

/** The repo's own copy of the skill, in the folder its marker names. */
export const closeSkillDir = (repo: string): string => join(harnessPathsAt(repo).agent, "03_SKILLS", "Skill_Harness_SessionClose");
const GROUPS = new Set(["memory", "changelog", "plan", "gates", "store", "hook", "msg", "graph", "project", "account", "phone"]);

/** The zemory commands a skill text names: `zemory archive` → archive, `zemory memory scan …` → memory scan. */
export function commandsIn(text: string): Set<string> {
  const out = new Set<string>();
  for (const m of text.matchAll(/`zemory ([a-z][\w-]*)(?: ([a-z][\w-]*))?/g)) out.add(GROUPS.has(m[1]) && m[2] ? `${m[1]} ${m[2]}` : m[1]);
  return out;
}

/** Where the skill text and its flow disagree; [] = they agree. */
export function flowDrift(texts: Record<string, string>, flow: Flow): string[] {
  const known = new Set([...flow.steps.map((s) => s.cmd).filter((c): c is string => Boolean(c)), ...flow.agent]);
  const out: string[] = [];
  for (const [file, text] of Object.entries(texts)) {
    const named = commandsIn(text);
    for (const c of named) if (!known.has(c)) out.push(`${file} names \`zemory ${c}\`, which flow.json neither runs nor leaves to the agent`);
    for (const s of flow.steps) if (s.cmd && !named.has(s.cmd)) out.push(`flow.json runs \`zemory ${s.cmd}\` (${s.section}), which ${file} does not name`);
  }
  for (const s of flow.steps) if (!["none", "exit0", "archive", "tidy", "clean", "runs"].includes(s.gate)) out.push(`flow.json: unknown gate "${s.gate}" (${s.section})`);
  return out;
}

/** This session's wrapped runs still alive: a beat file naming the session, with no DONE, moved within its --stall (21/12: the
 *  person; 23/12 - work in hand is carried to its end first, never stopped half-way: a hand-over never cuts it). */
export function liveRuns(repo: string, sid: string, now = Date.now()): string[] {
  const dir = join(harnessState(repo), "heartbeat");
  const out: string[] = [];
  let names: string[];
  try { names = readdirSync(dir).filter((n) => n.endsWith(".beat")); } catch { return out; }
  for (const n of names) {
    try {
      const t = readFileSync(join(dir, n), "utf8");
      const start = /^START (\S+) .*?stall=(\d+).*?wrapper=(\d+).*?session=([\w-]+)/m.exec(t);
      if (!start || start[4] !== sid || /^DONE /m.test(t)) continue;
      // 21/12: a wrapper killed without DONE beat seconds ago - its run is not alive once the wrapper process is gone
      let alive = true;
      try { process.kill(Number(start[3]), 0); } catch (e) { alive = (e as { code?: string }).code === "EPERM"; }
      if (alive && now - statSync(join(dir, n)).mtimeMs <= Number(start[2]) * 1000) out.push(start[1]);
    } catch { /* torn beat file */ }
  }
  return out;
}

/** What archive's report says is still wrong: blocks left closed but not moved, more than one hand-off block. */
export function archiveGaps(out: string): string[] {
  const gaps: string[] = [];
  const left = /(\d+) block\(s\) look closed but were NOT moved/.exec(out);
  if (left) gaps.push(`archive: ${left[1]} block(s) look closed but were not moved - mark them [x] or reopen them, then run again`);
  const hand = /(\d+) hand-off blocks are still in/.exec(out);
  if (hand) gaps.push(`archive: ${hand[1]} hand-off blocks in 04_TODO - only this session's may stay`);
  return gaps;
}

/** The tidy rows as report lines, and the blocking ones (the flow's block_rows) as gaps. */
export function tidyGaps(json: string, block: number[], repo = ""): CloseRun {
  const lines: string[] = [], gaps: string[] = [];
  let rows: Array<{ n: number; what: string; items?: string[] }> = [];
  try { rows = (JSON.parse(json) as { rows: typeof rows }).rows ?? []; } catch { return { lines, gaps: ["tidy: no readable report"] }; }
  const mark = "①②③④⑤⑥⑦⑧⑨⑩⑪⑫⑬⑭";
  rows.forEach((r, i) => {
    lines.push(`  ${mark[i] ?? i + 1} ${r.what}: ${r.n}`);
    // 21/12: a blocking row counts only what lies in this repo - flags in another repo are that repo's to clear (row ⑤ reports them)
    const own = repo && r.items?.length ? r.items.filter((x) => x.replace(/\\/g, "/").toLowerCase().startsWith(repo.replace(/\\/g, "/").toLowerCase().replace(/\/?$/, "/"))) : r.items ?? [];
    const n = repo && r.items?.length ? own.length : r.n;
    if (block.includes(i) && n > 0) gaps.push(`tidy ${mark[i]} ${r.what}: ${n} in this repo (first: ${own[0] ?? "?"})`);
  });
  return { lines, gaps };
}

/** The flow and the skill texts from the repo's copy of the skill. */
export function loadFlow(repo: string): { flow: Flow; texts: Record<string, string> } {
  const dir = closeSkillDir(repo);
  const f = join(dir, "flow.json");
  if (!existsSync(f)) throw new Error(`${f} is missing: run zemory sync`);
  const texts: Record<string, string> = {};
  for (const n of ["Skill_Harness_SessionClose.md", "Skill_Harness_SessionClose.vi.md"]) if (existsSync(join(dir, n))) texts[n] = readFileSync(join(dir, n), "utf8");
  return { flow: JSON.parse(readFileSync(f, "utf8")) as Flow, texts };
}

/** Run the flow in `repo` for session `sid`. `check`: measure only - each step's `check` form, no commit; a step with none is skipped. */
export function closeRun(repo: string, sid: string, check: boolean): CloseRun {
  const { flow, texts } = loadFlow(repo);
  const drift = flowDrift(texts, flow);
  if (drift.length) return { lines: [], gaps: ["the skill and its flow disagree - fix them together on HS:", ...drift] };
  const z = (args: string[]): { out: string; code: number } => {
    try {
      return { out: execFileSync(process.execPath, [process.argv[1], ...args.map((a) => a.replace("{session}", sid))], { cwd: repo, encoding: "utf8", windowsHide: true, timeout: 300_000, maxBuffer: 32 * 1024 * 1024 }), code: 0 };
    } catch (e) {
      const x = e as { stdout?: string; status?: number };
      return { out: String(x.stdout ?? ""), code: x.status ?? 1 };
    }
  };
  const git = (args: string[]) => execFileSync("git", ["-C", repo, ...args], { encoding: "utf8", windowsHide: true });
  const lines: string[] = [], gaps: string[] = [];
  for (const s of flow.steps) {
    if (s.gate === "clean") continue; // the tree is measured after every step, by the caller
    if (s.gate === "runs") {
      const live = liveRuns(repo, sid);
      lines.push(`  ${s.section} · runs of this session still alive: ${live.join(", ") || "none"}`);
      if (live.length) { gaps.push(`work in hand still runs (${live.join(", ")}): let it finish and measure it, then run zemory next again - a hand-over never cuts work`); return { lines, gaps }; }
      continue;
    }
    const args = check ? s.check : s.run;
    if (!args) continue;
    const r = z(args);
    const tag = `  ${s.section} · zemory ${s.cmd}`;
    if (s.gate === "archive") { lines.push(`${tag}: ${(r.out.split(/\r?\n/).find((l) => /closed item|nothing to do|archived/.test(l)) ?? "ran").trim()}`); gaps.push(...archiveGaps(r.out)); }
    else if (s.gate === "tidy") { const t = tidyGaps(r.out, s.block_rows ?? [], repo); lines.push(tag + ":", ...t.lines); gaps.push(...t.gaps); }
    else if (s.gate === "exit0") { lines.push(`${tag}: ${r.code === 0 ? "green" : "RED"}`); if (r.code !== 0) gaps.push(`zemory ${s.cmd} is red: ` + (r.out.split(/\r?\n/).find((l) => /✗|error|red/i.test(l)) ?? "run it to see").trim()); }
    else lines.push(`${tag}: ran`);
    if (!check && s.commit?.length) {
      try {
        if (git(["status", "--short", "--", ...s.commit]).trim()) {
          git(["add", "--", ...s.commit]);
          git(["commit", "--only", "-m", `Ledger: zemory ${s.cmd} (zemory next, ${flow.skill} ${s.section})`, "--", ...s.commit]);
          lines.push(`  ${s.section}: committed what zemory ${s.cmd} changed`);
        }
      } catch (e) { gaps.push(`commit after zemory ${s.cmd} failed: ` + String((e as Error).message).split("\n")[0]); }
    }
  }
  return { lines, gaps };
}
