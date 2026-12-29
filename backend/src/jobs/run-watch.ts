// The watch of long runs, outside every session (Rule_Gate_102 v8; the person 05/12: the base code itself sees a problem and
// kicks the agent to check; a DW repo 05/12: a 5 h copy, its wrapper and its Monitor watch all died with a session
// restart, nobody told). The UI daemon runs runWatchTick every 30 s. heartbeat.mjs lists each run in
// <tmp>/zemory-heartbeat/registry; this code reads its beat file and judges it in code - running, stalled, dead, failed,
// done. Only a change to stalled, dead or failed is news: an event file lands in the run's heartbeat/events folder, and the
// hidden hook of the session that started the run (`zemory hook mail-wake`, the owner named by heartbeat.mjs) claims it and
// wakes that session once; no other session of the repo ever gets it (the person 10/12: a run left unfinished belongs to its
// own session). Owner closed: the event waits until that session is opened again and typed into. No owner on record: a toast only. News judged long after the run ended says so (LATE_MS).
import { existsSync, mkdirSync, readdirSync, readFileSync, statSync, unlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { harnessState } from "../core/harness-home.js";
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
 * file stopped moving for three beats). Failed = DONE with an exit code other than 0;
 * `exit=stopped` is a stop on purpose (heartbeat.mjs --stop), no failure.
 */
export function judgeBeat(text: string, mtimeMs: number, now = Date.now(), isAlive = alive): { state: RunState; line: string } {
  const lines = text.trim().split(/\r?\n/).filter(Boolean);
  const last = lines.at(-1) ?? "";
  const done = lines.find((l) => /^DONE /.test(l));
  if (done) return { state: /exit=(?:0|stopped)\b/.test(done) ? "done" : "failed", line: done };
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

/** What a living run said that is news by itself (22/12: a full test run was alive for an hour instead of fifteen minutes with nine
 *  tests red, and nobody was told: only silence and death were news). */
const MARKS: Record<string, string> = {
  RED: "has its FIRST FAILURE and is still running",
  OVERDUE: "is OVERDUE: alive, far past the time it usually takes",
};

/** The RED and OVERDUE lines not told yet. `<label>.marks` holds the wrapper of the run and how many were told. */
function newMarks(text: string, file: string): string[] {
  const lines = text.split(/\r?\n/), wrapper = / wrapper=(\d+)/.exec(lines.find((l) => l.startsWith("START ")) ?? "")?.[1] ?? "0";
  const marks = lines.filter((l) => /^(RED|OVERDUE) /.test(l));
  if (!marks.length) return [];
  const [of, n] = existsSync(file) ? readFileSync(file, "utf8").trim().split(" ") : [];
  const fresh = marks.slice(of === wrapper ? Number(n) : 0);
  if (fresh.length) writeFileSync(file, `${wrapper} ${marks.length}`);
  return fresh;
}

/** No live session claims within this time (a live hook polls every 5 s) = nobody is open on that repo: toast the person. */
export const TOAST_AFTER_MS = 90_000;

/**
 * News judged this long after the run's last beat came late (07/12: the daemon was down 26 h; its first tick judged eight
 * runs of one repo that had ended meanwhile, each told as new, one wake each - the newest 11 h old and already run again).
 * Such news says when, and names a later run of the same command that ended ok.
 */
export const LATE_MS = 10 * 60_000;

const cmdOf = (text: string): string => / cmd="(.*)"\s*$/.exec(text.split(/\r?\n/).find((l) => l.startsWith("START ")) ?? "")?.[1] ?? "";
const utc = (ms: number): string => `${new Date(ms).toISOString().slice(0, 16).replace("T", " ")} UTC`;

function lateNote(beat: string, mtime: number, now: number, check: string): string {
  const dir = dirname(beat), cmd = cmdOf(readFileSync(beat, "utf8"));
  const age = now - mtime >= 7_200_000 ? `${Math.round((now - mtime) / 3_600_000)} h` : `${Math.round((now - mtime) / 60_000)} min`;
  let again = "";
  for (const name of cmd ? readdirSync(dir).filter((n) => n.endsWith(".beat")) : []) {
    try {
      const file = join(dir, name), at = statSync(file).mtimeMs, text = at > mtime ? readFileSync(file, "utf8") : "";
      if (text && cmdOf(text) === cmd && /^DONE .*exit=0\b/m.test(text)) {
        again = `${name.slice(0, -5)}, ${utc(at)}`;
        break;
      }
    } catch {
      /* a beat file being written: not a proof either way */
    }
  }
  const told = `Told late: its last beat was ${utc(mtime)}, ${age} before the watch judged it.`;
  return again
    ? `${told} The same command ended ok after it (${again}): nothing to do, unless that run did not cover this one.`
    : `${told} No later run of the same command ended ok: look at the newer beats of that folder first (the work may have run under another command); if it is still owed, ${check}`;
}

/**
 * News no session took (v9, the person 06/12: a dead run with no session open must still reach someone). Each event leaves a
 * note in <registry>/../toast; a note whose event is gone was claimed and is dropped, one still unclaimed after TOAST_AFTER_MS
 * becomes one toast. The event itself stays for the next session.
 */
export function toastUnclaimed(reg = registryDir(), now = Date.now(), notify = toast): string[] {
  const dir = join(dirname(reg), "toast"), shown: string[] = [];
  let names: string[];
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
        notify(`zemory: run ${label} ${state.toUpperCase()}`, `${dirname(dirname(dirname(dirname(dirname(event)))))} - its session is not open; it is told when that session is opened again.`);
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
  let names: string[];
  try {
    names = readdirSync(reg).filter((n) => n.endsWith(".json"));
  } catch {
    return told;
  }
  for (const name of names) {
    const entry = join(reg, name);
    try {
      const { beat, label, session = "" } = JSON.parse(readFileSync(entry, "utf8")) as { beat: string; label: string; session?: string };
      if (!existsSync(beat)) {
        unlinkSync(entry);
        continue;
      }
      const dir = dirname(beat), mtime = statSync(beat).mtimeMs;
      const beats = readFileSync(beat, "utf8");
      const { state, line } = judgeBeat(beats, mtime, now, isAlive);
      const stateFile = join(dir, `${label}.state`);
      const before = existsSync(stateFile) ? readFileSync(stateFile, "utf8").trim() : "running";
      if (state !== before) writeFileSync(stateFile, state);
      const news = NEWS[state];
      if (news && state !== before && !session) {
        // a run with no owner session on record (started before runs carried one): no session is told, only the person
        notify(`zemory: run ${label} ${state.toUpperCase()}`, `${dirname(dirname(dirname(dir)))} - started by a session zemory cannot name; nothing is restarted.`);
        if (state === "dead") writeFileSync(join(dir, `${label}.told`), String(Math.round(mtime)));
        told.push(`${label}:${state}`);
      } else if (news && state !== before) {
        const events = join(dir, "events");
        mkdirSync(events, { recursive: true });
        const check = `read ${beat.replace(/\\/g, "/")}, find why, fix, start it again through the wrapper (Rule_Gate_102_HeartbeatEveryRun).`;
        const text = `[zemory-watch] run \`${label}\` ${news} - last beat: ${line.slice(0, 200)}\n` +
          (now - mtime > LATE_MS ? lateNote(beat, mtime, now, check) : `Check it now: ${check}`);
        const event = join(events, `${label}-${now}.json`);
        writeFileSync(event, JSON.stringify({ label, state, text, session, at: new Date(now).toISOString() })); // only its owner session claims it
        const notes = join(dirname(reg), "toast");
        mkdirSync(notes, { recursive: true });
        writeFileSync(join(notes, `${label}-${now}.json`), JSON.stringify({ event, label, state, at: now }));
        if (state === "dead") writeFileSync(join(dir, `${label}.told`), String(Math.round(mtime))); // the session-start notice skips it
        told.push(`${label}:${state}`);
      }
      // a run that ended says it all with its end; one with no owner session has nobody to act on a mark
      const marks = session && (state === "running" || state === "stalled") ? newMarks(beats, join(dir, `${label}.marks`)) : [];
      if (marks.length) {
        const events = join(dir, "events");
        mkdirSync(events, { recursive: true });
        const said = marks.map((m) => `[zemory-watch] run \`${label}\` ${MARKS[m.split(" ")[0]]} - ${m.slice(0, 260)}`).join("\n");
        writeFileSync(join(events, `${label}-${now}-mark.json`), JSON.stringify({ label, state, session, at: new Date(now).toISOString(),
          text: `${said}\nTell the person now, read ${beat.replace(/\\/g, "/")}, find why; stop it with heartbeat.mjs --stop ${label} when its rest is not needed (Rule_Gate_102_HeartbeatEveryRun).` }));
        told.push(...marks.map((m) => `${label}:${m.split(" ")[0].toLowerCase()}`));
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

/** Rule_Gate_102 Do 6: the labels of the runs this session started that are still alive (running or stalled). */
export function liveOwnRuns(session: string, reg = registryDir(), now = Date.now(), isAlive = alive): string[] {
  if (!session) return [];
  const live: string[] = [];
  let names: string[];
  try {
    names = readdirSync(reg).filter((n) => n.endsWith(".json"));
  } catch {
    return live;
  }
  for (const name of names) {
    try {
      const { beat, label, session: owner = "" } = JSON.parse(readFileSync(join(reg, name), "utf8")) as { beat: string; label: string; session?: string };
      if (owner !== session || !existsSync(beat)) continue;
      const { state } = judgeBeat(readFileSync(beat, "utf8"), statSync(beat).mtimeMs, now, isAlive);
      if (state === "running" || state === "stalled") live.push(label);
    } catch {
      /* one bad entry does not hide the others */
    }
  }
  return live;
}

/**
 * The Stop hook's side of Do 6: the host has no event that can hold a session open, so every turn end of a session with a
 * live run of its own must name that run, and the person sees it before closing. null = nothing alive, or each one named.
 */
export function replyLiveRuns(reply: string, session: string, reg = registryDir(), now = Date.now(), isAlive = alive): string | null {
  const unnamed = liveOwnRuns(session, reg, now, isAlive).filter((l) => !reply.includes(l));
  if (!unnamed.length) return null;
  // The label alone is enough (user 16/12: a stock "closing the session stops X" line in every reply was noise).
  return `Rule_Gate_102_HeartbeatEveryRun (Do 6): run(s) this session started are still alive: ${unnamed.join(", ")}. ` +
    `Name each label once in the reply, in a few words (e.g. "build-1 still running"); do not add that closing the session stops it.`;
}

/**
 * The hook's side: claim the events of this repo that this session owns (an exclusive create = one waiter only), all that wait - one
 * wake for a burst (07/12: eight events after a daemon downtime woke one session eight times). The wake text, or "".
 */
export function claimRunEvent(root: string, session: string): string {
  const events = join(harnessState(root), "heartbeat", "events");
  let names: string[];
  try {
    names = readdirSync(events).filter((n) => n.endsWith(".json")).sort();
  } catch {
    return "";
  }
  const texts: string[] = [];
  for (const name of names) {
    const from = join(events, name);
    try {
      const ev = JSON.parse(readFileSync(from, "utf8")) as { text?: string; session?: string };
      if (ev.session !== session) continue; // the news of a run belongs to the session that started it, never another one
      writeFileSync(`${from}.claimed`, session, { flag: "wx" }); // wx: a second waiter of the same session fails here
      texts.push(String(ev.text ?? ""));
      unlinkSync(from);
    } catch {
      /* another session took it first */
    }
  }
  return texts.filter(Boolean).join("\n");
}
