/**
 * plan/44 §7 — the run ledger: `<memory dir>/state/agents/runs.jsonl`, one event per line, appended only. A run's state is
 * its events folded in order. Per machine, not synced; runs older than 90 days are left out when read. Not the GM, not a
 * memory layer (Cons_Core_103). Tests point it elsewhere with ZEMORY_AGENTS_STATE.
 */
import { randomBytes } from "node:crypto";
import { appendFileSync, closeSync, existsSync, mkdirSync, openSync, readFileSync, statSync, unlinkSync } from "node:fs";
import { join } from "node:path";
import { currentMemoryDir } from "../../memory/db.js";

/** pending = waits for the person's approval · waiting = approved, waits for room on the machine · stalled = its heartbeat
 *  measured no progress, it holds no place in the queue (§5a ③). */
export type RunStatus = "pending" | "waiting" | "running" | "stalled" | "done" | "failed" | "budget" | "stopped" | "rejected";
export const OPEN: RunStatus[] = ["pending", "waiting", "running", "stalled"];

/** The brief of Rule_Gate_105_HandoffDown Do 2: four parts plus a budget. */
export interface Brief { goal: string; inputs: string; done: string; ret: string; budgetUsd: number }

export interface Run {
  id: string;
  /** the repo that gave the work (its name) and where it sits */
  from: string;
  fromRoot: string;
  /** the repo that takes it, and the agent instance of that repo when the work goes to a leaf */
  to: string;
  toRoot: string;
  agent?: string;
  brief: Brief;
  mode: "hidden" | "window";
  /** RAM the run needs to start, in MB (§5a ②) */
  needMb: number;
  createdAt: string;
  status: RunStatus;
  approvedAt?: string;
  startedAt?: string;
  endedAt?: string;
  pid?: number;
  model?: string;
  costUsd?: number;
  sessionId?: string;
  resultHead?: string;
  /** pass = the upper node measured the result again and it matched · returned = no measurement, or it did not match */
  verify?: "pass" | "returned";
  note?: string;
  error?: string;
}

const KEEP_MS = 90 * 24 * 3600 * 1000;

export const agentsStateDir = (): string => process.env.ZEMORY_AGENTS_STATE || join(currentMemoryDir(), "state", "agents");
export const runsFile = (): string => join(agentsStateDir(), "runs.jsonl");

/** A new run id: the time it was given, sortable, plus 4 random hex. */
export function newRunId(now = new Date()): string {
  const t = now.toISOString().replace(/[-:]/g, "").replace("T", "-").slice(0, 15);
  return `${t}-${randomBytes(2).toString("hex")}`;
}

/** Appends one event of a run (its id and the fields that changed). */
export function appendRun(ev: Partial<Run> & { id: string }): void {
  mkdirSync(agentsStateDir(), { recursive: true });
  appendFileSync(runsFile(), JSON.stringify({ ...ev, at: new Date().toISOString() }) + "\n", "utf8");
}

/** Every run of the last 90 days, its events folded, oldest first. A broken line is skipped. */
export function listRuns(now = Date.now()): Run[] {
  const file = runsFile();
  if (!existsSync(file)) return [];
  const byId = new Map<string, Run>();
  for (const line of readFileSync(file, "utf8").split(/\r?\n/)) {
    if (!line.trim()) continue;
    let ev: Partial<Run> & { id?: string; at?: string };
    try { ev = JSON.parse(line); } catch { continue; }
    if (!ev || typeof ev.id !== "string") continue;
    const { at, ...fields } = ev;
    void at; // the time of the event, not a field of the run
    byId.set(ev.id, { ...(byId.get(ev.id) ?? ({} as Run)), ...fields } as Run);
  }
  return [...byId.values()].filter((r) => r.createdAt && now - Date.parse(r.createdAt) < KEEP_MS);
}

/** Runs `start` for a waiting run in one process only: the daemon's beat and a CLI may drain the queue at the same moment. The
 *  claim is a file only one of them can create; the ledger is read again once it is held. A claim over 2 min old was left by
 *  a process that died. Returns whether the run was started here. */
export function startOnce(id: string, start: (r: Run) => void): boolean {
  const claim = join(agentsStateDir(), `${id}.claim`);
  mkdirSync(agentsStateDir(), { recursive: true });
  try { if (Date.now() - statSync(claim).mtimeMs > 120_000) unlinkSync(claim); } catch { /* no claim */ }
  try { closeSync(openSync(claim, "wx")); } catch { return false; }
  try {
    const run = getRun(id);
    if (!run || run.status !== "waiting") return false;
    start(run);
    return true;
  } finally {
    try { unlinkSync(claim); } catch { /* gone */ }
  }
}

/** One run by its id or a unique prefix of it. */
export function getRun(id: string): Run | null {
  const all = listRuns();
  const exact = all.find((r) => r.id === id);
  if (exact) return exact;
  const hits = all.filter((r) => r.id.startsWith(id));
  return hits.length === 1 ? hits[0] : null;
}
