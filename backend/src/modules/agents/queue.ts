/**
 * plan/44 §5a — the run queue: an approved run starts when the machine has the RAM it needs, in the order runs were
 * approved; a run whose heartbeat measured a stall is told to the person and holds no place; a session is never killed to
 * make room. The daemon calls `agentsTick` every 30 s beside the run watch; giving, approving and every run's end call it too.
 */
import { existsSync, readFileSync, statSync } from "node:fs";
import { freemem } from "node:os";
import { judgeBeat } from "../../jobs/run-watch.js";
import { tellPerson } from "./notify.js";
import { appendRun, listRuns, startOnce, type Run } from "./runs.js";
import { beatFile, startRun } from "./runner.js";

/** RAM a run just started is still loading into: counted as taken for this long. */
const LOADING_MS = 120_000;
/** The wrapper writes its first beat at once: a run with none after this long never opened. */
const FIRST_BEAT_MS = 300_000;

export const freeMb = (): number => Math.floor(freemem() / 1048576);

/** RAM free for one more run: what the machine has, less what runs started in the last two minutes are still taking. */
export function roomMb(runs: Run[], now = Date.now(), free = freeMb()): number {
  const loading = runs.filter((r) => r.status === "running" && r.startedAt && now - Date.parse(r.startedAt) < LOADING_MS);
  return free - loading.reduce((s, r) => s + (r.needMb || 0), 0);
}

/** Reads the heartbeat of every running or stalled run: a stall is told once and frees the place, a beat moving again
 *  puts it back to running, a wrapper gone with no answer recorded is a failed run. */
export function refresh(now = Date.now()): void {
  for (const r of listRuns(now).filter((x) => x.status === "running" || x.status === "stalled")) {
    const file = beatFile(r);
    if (!existsSync(file)) {
      if (r.status !== "running" || !r.startedAt || now - Date.parse(r.startedAt) < FIRST_BEAT_MS) continue;
      appendRun({ id: r.id, status: "failed", endedAt: new Date(now).toISOString(), error: "the run never opened: no heartbeat 5 min after its start" });
      tellPerson(r.to, `Run ${r.id} (${r.from} → ${r.to}) never opened: no heartbeat 5 min after its start. Goal: ${r.brief.goal}.`, { title: "run failed" });
      continue;
    }
    let state: string;
    try { state = judgeBeat(readFileSync(file, "utf8"), statSync(file).mtimeMs, now).state; } catch { continue; }
    if (state === "stalled" && r.status === "running") {
      appendRun({ id: r.id, status: "stalled" });
      tellPerson(r.to, `Run ${r.id} (${r.from} → ${r.to}${r.agent ? `/${r.agent}` : ""}) has stalled: no output and no CPU for 15 min. Goal: ${r.brief.goal}. It no longer holds a place; stop it with \`zemory agent stop ${r.id}\`.`, { title: "run stalled" });
    } else if (state === "running" && r.status === "stalled") {
      appendRun({ id: r.id, status: "running" });
    } else if (state === "done" && r.mode === "window") {
      // a window run has no answer to read: its end is the beat's DONE, and the upper node reads its session to measure again
      appendRun({ id: r.id, status: "done", endedAt: new Date(now).toISOString(), verify: "returned", note: "a window run: read its session, measure, then accept" });
      tellPerson(r.to, `Run ${r.id} (${r.from} → ${r.to}) in its window has ended. Goal: ${r.brief.goal}. Read the session and measure before accepting.`, { title: "run done" });
    } else if (state === "dead" || state === "failed" || state === "done") {
      // the wrapper ended; `agent exec` records the outcome itself, so only a run still marked open here lost its answer
      appendRun({ id: r.id, status: "failed", endedAt: new Date(now).toISOString(), error: `the run's process ended (${state}) without recording an answer` });
      tellPerson(r.to, `Run ${r.id} (${r.from} → ${r.to}) ended without an answer (${state}). Goal: ${r.brief.goal}.`, { title: "run failed" });
    }
  }
}

/** Starts the approved runs the machine has room for, first approved first; stops at the first that does not fit. */
export function drain(start: (r: Run) => void = startRun, now = Date.now(), free = freeMb()): string[] {
  const runs = listRuns(now);
  let room = roomMb(runs, now, free);
  const started: string[] = [];
  const waiting = runs.filter((r) => r.status === "waiting" && r.approvedAt).sort((a, b) => String(a.approvedAt).localeCompare(String(b.approvedAt)));
  for (const r of waiting) {
    if (room < r.needMb) break;
    if (!startOnce(r.id, start)) continue;
    started.push(r.id);
    room -= r.needMb;
  }
  return started;
}

export function agentsTick(): void {
  try {
    refresh();
    drain();
  } catch {
    // a broken ledger never breaks the daemon's beat
  }
}
