// The watch of long runs, outside every session (Rule_Gate_102 v8; the person 05/12: the base code itself sees a problem and
// kicks the agent to check; _DB_DataWarehouse 05/12: a 5 h copy, its wrapper and its Monitor watch all died with a session
// restart, nobody told). The UI daemon runs runWatchTick every 30 s. heartbeat.mjs lists each run in
// <tmp>/zemory-heartbeat/registry; this code reads its beat file and judges it in code - running, stalled, dead, failed,
// done. Only a change to stalled, dead or failed is news: an event file lands in the run's heartbeat/events folder, and the
// hidden hook of a live session of that repo (`zemory hook mail-wake`) claims it and wakes the agent. No live session: the
// next session's hook claims it at its start.
import { existsSync, mkdirSync, readdirSync, readFileSync, statSync, unlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";

export type RunState = "running" | "stalled" | "dead" | "failed" | "done";

export const registryDir = (): string => join(tmpdir(), "zemory-heartbeat", "registry");

const alive = (pid: number): boolean => {
  if (!(pid > 0)) return false;
  try {
    process.kill(pid, 0);
    return true;
  } catch (e) {
    return (e as NodeJS.ErrnoException).code === "EPERM";
  }
};

/**
 * One beat file judged in code. Stalled = the wrapper itself measured no output, no CPU and no I/O for --stall (STALL
 * ALARM as its last line). Dead = no DONE and the wrapper process is gone (or, for a beat file with no wrapper pid, the
 * file stopped moving for three beats). Failed = DONE with an exit code other than 0.
 */
export function judgeBeat(text: string, mtimeMs: number, now = Date.now(), isAlive = alive): { state: RunState; line: string } {
  const lines = text.trim().split(/\r?\n/).filter(Boolean);
  const last = lines.at(-1) ?? "";
  const done = lines.find((l) => /^DONE /.test(l));
  if (done) return { state: /exit=0\b/.test(done) ? "done" : "failed", line: done };
  const start = lines.find((l) => /^START /.test(l)) ?? "";
  const every = Number(start.match(/every=(\d+)/)?.[1] ?? 120);
  const wrapper = Number(start.match(/wrapper=(\d+)/)?.[1] ?? 0);
  if (wrapper ? !isAlive(wrapper) : now - mtimeMs > every * 3000 + 30_000) return { state: "dead", line: last };
  if (/^STALL /.test(last)) return { state: "stalled", line: last };
  return { state: "running", line: last };
}

const NEWS: Partial<Record<RunState, string>> = {
  stalled: "is STALLED (no output, no CPU, no I/O past its --stall)",
  dead: "DIED with no DONE (its session ended, or the wrapper was killed)",
  failed: "FAILED",
};

/** One pass over the registry. Returns the events written (for the tests and the log). */
export function runWatchTick(reg = registryDir(), now = Date.now(), isAlive = alive): string[] {
  const told: string[] = [];
  let names: string[] = [];
  try {
    names = readdirSync(reg).filter((n) => n.endsWith(".json"));
  } catch {
    return told;
  }
  for (const name of names) {
    const entry = join(reg, name);
    try {
      const { beat, label } = JSON.parse(readFileSync(entry, "utf8")) as { beat: string; label: string };
      if (!existsSync(beat)) {
        unlinkSync(entry);
        continue;
      }
      const dir = dirname(beat), mtime = statSync(beat).mtimeMs;
      const { state, line } = judgeBeat(readFileSync(beat, "utf8"), mtime, now, isAlive);
      const stateFile = join(dir, `${label}.state`);
      const before = existsSync(stateFile) ? readFileSync(stateFile, "utf8").trim() : "running";
      if (state !== before) writeFileSync(stateFile, state);
      const news = NEWS[state];
      if (news && state !== before) {
        const events = join(dir, "events");
        mkdirSync(events, { recursive: true });
        const text = `[zemory-watch] run \`${label}\` ${news} - last beat: ${line.slice(0, 200)}\n` +
          `Check it now: read ${beat.replace(/\\/g, "/")}, find why, fix, start it again through the wrapper (Rule_Gate_102_HeartbeatEveryRun).`;
        writeFileSync(join(events, `${label}-${now}.json`), JSON.stringify({ label, state, text, at: new Date(now).toISOString() }));
        if (state === "dead") writeFileSync(join(dir, `${label}.told`), String(Math.round(mtime))); // the session-start notice skips it
        told.push(`${label}:${state}`);
      }
      if (state === "done" || state === "failed" || state === "dead") unlinkSync(entry); // its end is told: nothing left to watch
    } catch {
      /* one unreadable entry does not stop the others */
    }
  }
  return told;
}

/** The hook's side: claim one event of this repo (an exclusive create = only one session gets it). The wake text, or "". */
export function claimRunEvent(root: string, session: string): string {
  const events = join(root, "docs", ".harness-state", "heartbeat", "events");
  let names: string[] = [];
  try {
    names = readdirSync(events).filter((n) => n.endsWith(".json")).sort();
  } catch {
    return "";
  }
  for (const name of names) {
    const from = join(events, name), to = `${from}.claimed`;
    try {
      writeFileSync(to, session, { flag: "wx" }); // wx: a second session fails here
      const text = String((JSON.parse(readFileSync(from, "utf8")) as { text?: string }).text ?? "");
      unlinkSync(from);
      return text;
    } catch {
      /* another session took it first */
    }
  }
  return "";
}
