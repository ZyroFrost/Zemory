/**
 * plan/44 §5 · §5a — opening a run when there is work: a session in the receiving repo, under the heartbeat wrapper of
 * Rule_Gate_102 (every run reports its beat). Two ways to open it, one runner and one ledger:
 * - hidden: `zemory agent exec <id>` runs `claude -p` and records its answer, cost and session;
 * - window: a Windows Terminal window with an interactive `claude`, the person can watch and type; its end is read from the beat.
 * No run opens without `approvedAt` (Rule_Gate_105 Do 6). Nothing here kills a session to make room.
 */
import { execFileSync, spawn, spawnSync, type ChildProcess } from "node:child_process";
import { existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { delimiter, dirname, join } from "node:path";
import { selfRepoRoot } from "../../projects.js";
import { claudeArgs, claudeWindowArgs, hasMeasurements, parseOutcome, runPrompt } from "./adapters/claude.js";
import { projectDir } from "../../commands/next.js";
import { cliProgram } from "../../platform/cli-program.js";
import { isNode, nodeExe } from "../../util/runtime.js";
import { unclosedBefore } from "../../docs/session-closed.js";
import { tellPerson } from "./notify.js";
import { appendRun, getRun, type Run } from "./runs.js";

const HEARTBEAT = "docs/agent/01_LAW/_Rule/02_Work/Rule_Gate_102_HeartbeatEveryRun/heartbeat.mjs";
const BASIS = "a claude -p run prints nothing until it ends: a beat every 60 s, 15 min with no output and no cpu = stalled";

export const runLabel = (run: Pick<Run, "id">): string => `agent-${run.id}`;
/** Where heartbeat.mjs writes the beats of a run started in `root`: that repo's state folder, or the temp folder for a repo without one (its harness is
 *  kept outside `docs/`; 29/12: the keeper took such a run for dead while it worked). */
export function beatPath(root: string, label: string): string {
  const state = join(root, "docs", ".harness-state");
  return join(existsSync(state) ? join(state, "heartbeat") : join(tmpdir(), "zemory-heartbeat"), `${label}.beat`);
}
export const beatFile = (run: Pick<Run, "id" | "toRoot">): string => beatPath(run.toRoot, runLabel(run));

/** A command of this CLI: a node and the script this process runs, or the packed executable itself. The name of the executable does not tell them
 *  apart: the app runs as `zemory.exe`, a node under another name, and every hidden run it started died at once (25/12). */
export function cliCommand(args: string[]): string[] {
  const at = process.argv[1] ?? "", cli = /\.[cm]?js$/i.test(at) && existsSync(at) ? at : join(selfRepoRoot(), "dist", "cli.js");
  return isNode() || existsSync(cli) ? [nodeExe(), cli, ...args] : [process.execPath, ...args];
}

/** The heartbeat wrapper of Rule_Gate_102 round a run of the app itself. */
const wrapper = (label: string): string[] => [nodeExe(), join(selfRepoRoot(), HEARTBEAT), "--every", "60", "--stall", "900", "--label", label, "--basis", BASIS, "--"];

/** Starts a command of this CLI by itself, hidden and under the wrapper: it outlives the daemon that started it. */
export function startHidden(label: string, cli: string[], cwd: string, env: NodeJS.ProcessEnv = process.env): ChildProcess {
  const [cmd, ...rest] = [...wrapper(label), ...cliCommand(cli)];
  const child = spawn(cmd, rest, { cwd, detached: true, stdio: "ignore", windowsHide: true, env });
  child.unref();
  return child;
}

export const runEnv = (run: Pick<Run, "id" | "agent">, env: NodeJS.ProcessEnv = process.env): NodeJS.ProcessEnv => ({
  ...env,
  ZEMORY_AGENT_RUN: run.id,
  ...(run.agent ? { ZEMORY_AGENT_LEAF: "1" } : {}),
});

/** The folder of the Windows Terminal that is open now: a portable copy is on no PATH, yet a person who works in one has it running. */
function runningTerminalDir(): string | null {
  try {
    const out = execFileSync("powershell", ["-NoProfile", "-NonInteractive", "-Command", "(Get-Process WindowsTerminal -ErrorAction SilentlyContinue | Select-Object -First 1).Path"],
      { encoding: "utf8", windowsHide: true, timeout: 10_000, stdio: ["ignore", "pipe", "ignore"] }).trim();
    return out ? dirname(out) : null;
  } catch {
    return null;
  }
}

/** Where wt.exe is: PATH, the Store alias, then the folder of a running copy. None ⇒ the bare name, whose open fails with the reason. */
export function findTerminal(env: NodeJS.ProcessEnv = process.env, running: () => string | null = runningTerminalDir): string {
  const dirs = (env.PATH ?? env.Path ?? "").split(delimiter).filter(Boolean);
  if (env.LOCALAPPDATA) dirs.push(join(env.LOCALAPPDATA, "Microsoft", "WindowsApps"));
  for (const d of dirs) if (existsSync(join(d, "wt.exe"))) return join(d, "wt.exe");
  const dir = running();
  return dir && existsSync(join(dir, "wt.exe")) ? join(dir, "wt.exe") : "wt.exe";
}

/** Opens Windows Terminal: the one place that does. It takes windowsHide for its own window (30/12: true ⇒ a session at work in a window nobody saw, which
 *  zemory could not close either); being a window program it opens no console of its own. */
export function openWindow(args: string[], cwd: string, env: NodeJS.ProcessEnv, terminal: () => string = findTerminal): ChildProcess {
  const child = spawn(terminal(), args, { cwd, detached: true, stdio: "ignore", windowsHide: false, env });
  child.unref();
  return child;
}

/** A program that cannot be opened (no Windows Terminal on the machine) answers with an `error` event; with nobody listening it
 *  ends the whole daemon. The run is recorded as failed and the person told. */
function watchOpen(child: ChildProcess, run: Run): void {
  child.on("error", (e: NodeJS.ErrnoException) => {
    const why = e.code === "ENOENT" && run.mode === "window"
      ? "Windows Terminal (wt.exe) was not found: install it, or open the portable copy first, or give the run without --window"
      : `the run could not be opened: ${e.message}`;
    appendRun({ id: run.id, status: "failed", endedAt: new Date().toISOString(), error: why });
    tellPerson(run.to, `Run ${run.id} (${summary(run)}) did not start: ${why}. Goal: ${run.brief.goal}`, { title: "run failed" });
  });
}

/** Opens an approved run. Throws when it was never approved. */
export function startRun(run: Run, terminal: () => string = findTerminal): void {
  if (!run.approvedAt) throw new Error(`run ${run.id} has no approval (Rule_Gate_105_HandoffDown Do 6)`);
  let pid: number | undefined;
  if (run.mode === "window") {
    const open = unclosedBefore(join(projectDir(run.toRoot), "new.jsonl"), "");
    if (open?.live) {
      const why = `${run.to} has a session still open and not closed: ${open.title || open.id} - send it the work there (Rule_Gate_106_ResumeUnclosed)`;
      appendRun({ id: run.id, status: "failed", endedAt: new Date().toISOString(), error: why });
      tellPerson(run.to, `Run ${run.id} (${summary(run)}) did not start: ${why}. Goal: ${run.brief.goal}`, { title: "run failed" });
      return;
    }
    // Windows Terminal reads `;` as its own separator: escaped so a brief can hold one
    const args = ["-w", "new", "-d", run.toRoot, ...wrapper(runLabel(run)), "claude", ...claudeWindowArgs(run, open?.id)].map((a) => a.replace(/;/g, "\\;"));
    const child = openWindow(args, run.toRoot, runEnv(run), terminal);
    watchOpen(child, run);
    pid = child.pid;
  } else {
    const child = startHidden(runLabel(run), ["agent", "exec", run.id], run.toRoot, runEnv(run));
    watchOpen(child, run);
    pid = child.pid;
  }
  appendRun({ id: run.id, status: "running", startedAt: new Date().toISOString(), ...(pid ? { pid } : {}) });
}

const summary = (run: Run): string => `${run.from} → ${run.to}${run.agent ? `/${run.agent}` : ""}`;

/** `zemory agent exec <id>`: the hidden run itself, inside the heartbeat wrapper. Records the outcome and tells the person. */
export function execRun(id: string, run$: (r: Run) => { stdout: string; status: number | null } = runClaude): Run {
  const run = getRun(id);
  if (!run) throw new Error(`no run ${id}`);
  if (!run.approvedAt) throw new Error(`run ${run.id} has no approval (Rule_Gate_105_HandoffDown Do 6)`);
  const r = run$(run);
  const out = parseOutcome(r.stdout, r.status);
  const measured = out.status === "done" && hasMeasurements(out.result);
  const end: Partial<Run> & { id: string } = {
    id: run.id,
    status: out.status,
    endedAt: new Date().toISOString(),
    resultHead: out.result.slice(0, 2000),
    ...(out.costUsd !== undefined ? { costUsd: out.costUsd } : {}),
    ...(out.sessionId ? { sessionId: out.sessionId } : {}),
    ...(out.error ? { error: out.error } : {}),
    // Do 4: an answer without its measurements goes back at once; one with them waits for the upper node to measure again
    ...(out.status === "done" && !measured ? { verify: "returned" as const, note: "the answer carries no Measured: section" } : {}),
  };
  appendRun(end);
  const word = out.status === "done" ? (measured ? "finished, measurements attached - measure again, then `zemory agent accept`" : "finished WITHOUT measurements - handed back") : out.status === "budget" ? "stopped at its budget" : `failed (${out.error ?? "error"})`;
  tellPerson(run.to, `Run ${run.id} (${summary(run)}) ${word}. Goal: ${run.brief.goal}${out.costUsd !== undefined ? ` · cost $${out.costUsd.toFixed(2)}` : ""}`, { title: `run ${out.status}` });
  return { ...run, ...end } as Run;
}

/** One `claude -p` in the receiving repo; the brief goes in on stdin, so no shell ever reads it. */
function runClaude(run: Run): { stdout: string; status: number | null } {
  const r = spawnSync(cliProgram("claude") || "claude", claudeArgs(run), {
    cwd: run.toRoot, input: runPrompt(run), encoding: "utf8", maxBuffer: 64 * 1024 * 1024, windowsHide: true, env: runEnv(run),
  });
  return { stdout: String(r.stdout ?? "") + (r.error ? `\n${r.error.message}` : ""), status: r.status };
}

/** Stops a running or stalled run: its process tree ends, the ledger says stopped. */
export function stopRun(id: string): Run {
  const run = getRun(id);
  if (!run) throw new Error(`no run ${id}`);
  if (!["running", "stalled", "waiting", "pending"].includes(run.status)) throw new Error(`run ${run.id} is already ${run.status}`);
  if (run.pid) {
    if (process.platform === "win32") spawnSync("taskkill", ["/PID", String(run.pid), "/T", "/F"], { windowsHide: true, stdio: "ignore" });
    else try { process.kill(-run.pid, "SIGTERM"); } catch { /* gone already */ }
  }
  appendRun({ id: run.id, status: "stopped", endedAt: new Date().toISOString() });
  return { ...run, status: "stopped" };
}
