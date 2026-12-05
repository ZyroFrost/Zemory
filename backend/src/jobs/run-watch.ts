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
import { tr } from "../i18n/index.js";
import { toast } from "../platform/toast.js";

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

/** No live session claims within this time (a live hook polls every 5 s) = nobody is open on that repo: toast the person. */
export const TOAST_AFTER_MS = 90_000;

/**
 * News no session took (v9, the person 06/12: a dead run with no session open must still reach someone). Each event leaves a
 * note in <registry>/../toast; a note whose event is gone was claimed and is dropped, one still unclaimed after TOAST_AFTER_MS
 * becomes one toast. The event itself stays for the next session.
 */
export function toastUnclaimed(reg = registryDir(), now = Date.now(), notify = toast): string[] {
  const dir = join(dirname(reg), "toast"), shown: string[] = [];
  let names: string[] = [];
  try {
    names = readdirSync(dir).filter((n) => n.endsWith(".json"));
  } catch {
    return shown;
  }
  for (const name of names) {
    const note = join(dir, name);
    try {
      const { event, label, state, at } = JSON.parse(readFileSync(note, "utf8")) as { event: string; label: string; state: string; at: number };
      if (!existsSync(event)) unlinkSync(note); // a live session took it
      else if (now - at >= TOAST_AFTER_MS) {
        notify(`zemory: run ${label} ${state.toUpperCase()}`, `${dirname(dirname(dirname(dirname(dirname(event)))))} - no Claude Code session is open on it; the next one will be told.`);
        unlinkSync(note);
        shown.push(`${label}:${state}`);
      }
    } catch {
      /* one bad note does not stop the others */
    }
  }
  return shown;
}

/** One pass over the registry. Returns the events written (for the tests and the log). */
export function runWatchTick(reg = registryDir(), now = Date.now(), isAlive = alive, notify = toast): string[] {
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
        const event = join(events, `${label}-${now}.json`);
        writeFileSync(event, JSON.stringify({ label, state, text, at: new Date(now).toISOString() }));
        const notes = join(dirname(reg), "toast");
        mkdirSync(notes, { recursive: true });
        writeFileSync(join(notes, `${label}-${now}.json`), JSON.stringify({ event, label, state, at: now }));
        if (state === "dead") writeFileSync(join(dir, `${label}.told`), String(Math.round(mtime))); // the session-start notice skips it
        told.push(`${label}:${state}`);
      }
      if (state === "done" || state === "failed" || state === "dead") unlinkSync(entry); // its end is told: nothing left to watch
    } catch {
      /* one unreadable entry does not stop the others */
    }
  }
  toastUnclaimed(reg, now, notify);
  return told;
}

/**
 * The System screen's row "Background runs": every run the daemon still watches, judged now. A stalled one colours the row;
 * a run that ended is told once (session or toast) and leaves the registry, so it is not listed here.
 */
export function runsCheck(reg = registryDir(), now = Date.now(), isAlive = alive): { state: "on" | "warn"; detail: string; runs: { label: string; repo: string; state: RunState; line: string }[] } {
  const runs: { label: string; repo: string; state: RunState; line: string }[] = [];
  let names: string[] = [];
  try {
    names = readdirSync(reg).filter((n) => n.endsWith(".json"));
  } catch {
    /* no registry yet: nothing runs */
  }
  for (const name of names) {
    try {
      const { beat, label, cwd } = JSON.parse(readFileSync(join(reg, name), "utf8")) as { beat: string; label: string; cwd?: string };
      if (!existsSync(beat)) continue;
      const { state, line } = judgeBeat(readFileSync(beat, "utf8"), statSync(beat).mtimeMs, now, isAlive);
      runs.push({ label, repo: (cwd ?? dirname(beat)).replace(/\\/g, "/").split("/").filter(Boolean).at(-1) ?? "", state, line: line.slice(0, 160) });
    } catch {
      /* one bad entry does not hide the others */
    }
  }
  const bad = runs.filter((r) => r.state !== "running");
  const list = (rs: typeof runs) => rs.map((r) => `${r.label} (${r.repo})`).join(", ");
  return {
    state: bad.length ? "warn" : "on",
    detail: !runs.length ? tr("không có việc nào đang chạy", "nothing is running")
      : bad.length ? tr(`${bad.length} treo: ${list(bad)}`, `${bad.length} stalled: ${list(bad)}`)
      : tr(`${runs.length} đang chạy: ${list(runs)}`, `${runs.length} running: ${list(runs)}`),
    runs,
  };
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
