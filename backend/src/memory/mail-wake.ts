// The mail waiter as a hidden hook (05/12: neither the agent nor the system spams wait commands).
// `zemory hook mail-wake` is wired at SessionStart and Stop with Claude Code's `async` + `asyncRewake`: it runs out of
// sight, a letter ends it with exit 2 and the letter on stderr (the host wakes the session, idle or not, with that text
// alone), anything else ends it with exit 0 and nothing shown. No background task, no Monitor, no "took over" notice:
// a newer waiter of the same session makes the older one leave silently, and so does the end of its session (msg wait,
// 07/12). Measured on the laptop 05/12: one waiter stayed 2.5 h with nothing in the chat, then a letter from the PC woke it.
// Since 30/12 the app types a letter into its session itself (jobs/mail-type.ts); the waiter brings only what nobody could type (late).
// deadRuns: the other hidden watch - a run that died with its session is told to the next one.
import { spawn } from "node:child_process";
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { getChatLive } from "../config/settings.js";
import { findProjectRoot } from "../core/config.js";
import { harnessState } from "../core/harness-home.js";
import { claimRunEvent } from "../jobs/run-watch.js";
import { repoKey, sessionDir, waitersDir, type InboxRow } from "./mail.js";
import { listPeers } from "./send-guard.js";
import { reviveDaemon } from "../platform/daemon-revive.js";
import { toLocalPath } from "../util/hostpath.js";

export const MAIL_WAKE = "zemory hook mail-wake";

/** Does the app type letters into their session here? Not on another system, nor with the Chat page switched off. */
export const typesLetters = (): boolean => process.platform === "win32" && getChatLive();
/** A mark on disk that counts for `ms`: what the app and the processes beside it (a hook, a waiter, a zemory ask) tell each other. One that cannot be written
 *  costs a letter that comes twice, no more. */
const markOf = (name: string): string => join(dirname(waitersDir()), "marks", name);
const fresh = (name: string, ms: number): boolean => { try { return Date.now() - statSync(markOf(name)).mtimeMs < ms; } catch { return false; } };
function mark(name: string, on = true): void {
  try { if (on) { mkdirSync(dirname(markOf(name)), { recursive: true }); writeFileSync(markOf(name), ""); } else rmSync(markOf(name), { force: true }); } catch { /* as said above */ }
}

/** The app has this letter under its hands from now on, or no more. */
export const handOn = (id: string, on: boolean): void => mark(id, on);
/** Nobody typed this letter in all that time (a chat of VS Code takes no line, the app is not running): the hooks and the waiter of its session bring it.
 *  One that is being typed is left to the app: a try takes 40 s at most. One that names another open session of the repo is that session's, never `reader`'s. */
export const late = (r: InboxRow, reader: string): boolean => !typesLetters() || (Date.now() - Date.parse(r.receivedAt) > 20_000 && !fresh(r.env.id, 45_000) &&
  !(r.env.to.title && listPeers().some((p) => p.title === r.env.to.title && p.sessionId !== reader && repoKey(p.repo) === repoKey(r.env.to.repo))));

/** `zemory ask` waits in calls of 100 s: between two of them the person's answer is still left to it. */
export const askRests = (repo: string): void => mark(`ask-${repoKey(repo)}`);
export const askRested = (repo: string): boolean => fresh(`ask-${repoKey(repo)}`, 20_000);

/** Is the hidden waiter wired in this settings file? Then nobody asks the agent to start a waiter of its own. */
export function mailWakeInstalled(settingsPath: string): boolean {
  try {
    return existsSync(settingsPath) && /hook mail-wake|mail-wake\.cjs/.test(readFileSync(settingsPath, "utf8"));
  } catch {
    return false;
  }
}

/**
 * Runs that died with the session that watched them (Rule_Gate_102 v7, a DW repo 05/12: a 5 h copy, its wrapper and
 * its watch all ended with the Claude Code process; the beat file stopped at "HEARTBEAT 3h4m" and nobody was told). At
 * session start: every `<label>.beat` of THIS session (START ... session=<id>) with no DONE whose file has not moved for its
 * --stall is named once, so the session carries its own work on once the person writes; another session's run is never named. Told once per death: `<label>.told` keeps the beat file's mtime it was told for.
 */
export function deadRuns(root: string, now = Date.now(), session = ""): string {
  const dir = join(harnessState(root), "heartbeat");
  const lines: string[] = [];
  let names: string[];
  try { names = readdirSync(dir).filter((n) => n.endsWith(".beat")); } catch { return ""; }
  for (const name of names) {
    try {
      const file = join(dir, name), text = readFileSync(file, "utf8"), at = statSync(file).mtimeMs;
      if (!text.trim() || /^DONE /m.test(text)) continue;
      // only this session's own runs: a run of another session (or one with no owner on record) is never handed over here
      if (!session || text.match(/^START .* session=([\w-]+)/m)?.[1] !== session) continue;
      const stall = Number(text.match(/^START .* stall=(\d+)/m)?.[1] ?? 1800);
      if (now - at < stall * 1000) continue;
      const label = name.slice(0, -5), told = join(dir, label + ".told");
      if (existsSync(told) && readFileSync(told, "utf8").trim() === String(Math.round(at))) continue;
      writeFileSync(told, String(Math.round(at)));
      const last = text.trim().split(/\r?\n/).at(-1) ?? "";
      lines.push(`  · ${label}: died ${new Date(at).toISOString().slice(0, 16).replace("T", " ")} UTC - last beat: ${last.slice(0, 160)}`);
    }  catch { /* one unreadable beat file does not hide the others */ }
  }
  return lines.length
    ? `[zemory] Run(s) this session started ended unfinished with it (no DONE) - this session's own work: once the person has written, tell them in one line and carry it on (start it again through the wrapper):\n${lines.join("\n")}`
    : "";
}

/**
 * At the person's message (UserPromptSubmit): the news of runs THIS session started that waited while it was closed (the
 * person 10/12: a run left unfinished belongs to its own session; nothing reaches a session before the person writes).
 */
export function ownRunNews(payload: { session_id?: unknown; cwd?: unknown } | undefined): string {
  try {
    const sid = String(payload?.session_id ?? ""), cwd = toLocalPath(String(payload?.cwd ?? ""));
    return cwd && /^[\w-]+$/.test(sid) ? claimRunEvent(findProjectRoot(cwd) ?? cwd, sid) : "";
  } catch {
    return ""; // fail-open: a prompt is never held up by it
  }
}

/** The letter part of msg wait's output for the wake, or "" when it ended without one. */
export function wakeText(out: string): string {
  if (!/\d+ letter\(s\) for/.test(out)) return "";
  const body = out.split(/\r?\n/).filter((l) => !/then wait again/.test(l)).join("\n").trim();
  return body + "\n(The waiter re-arms itself at the end of this turn: do not start one, do not mention it.)\n";
}

/** The waiter looks at the daemon once a minute (12 polls of 5 s); reviveDaemon itself rests 3 min between two starts. */
export const REVIVE_EVERY_TICKS = 12;

/** Run msg wait for the session of the payload; resolves to the exit code of the hook (2 = wake with stderr). */
export function runMailWake(raw: string, o: { revive?: () => unknown; reviveEvery?: number } = {}): Promise<number> {
  const revive = o.revive ?? reviveDaemon, every = o.reviveEvery ?? REVIVE_EVERY_TICKS;
  let sid = "", cwd = process.cwd(), event = "";
  try {
    const p = JSON.parse(raw.replace(/^\uFEFF/, "") || "{}");
    sid = String(p.session_id ?? "");
    event = String(p.hook_event_name ?? "");
    const own = toLocalPath(sessionDir(sid, String(p.cwd ?? "")));
    if (own && existsSync(own)) cwd = own;
  } catch {
    /* no payload: no session to wait for */
  }
  if (!/^[\w-]+$/.test(sid)) return Promise.resolve(0);
  // A session the person opened but has not typed into is never woken: no letter, no run event, nothing runs on its own.
  // The waiter starts at the Stop of the first turn, which only follows a message of the person.
  if (event === "SessionStart") return Promise.resolve(0);
  const root = findProjectRoot(cwd) ?? cwd;
  return new Promise((resolve) => {
    const child = spawn(process.execPath, [process.argv[1], "msg", "wait", "--timeout", "0", "--session", sid], { cwd, windowsHide: true });
    let out = "", ended = false;
    // the other news: a run the daemon judged stalled, dead or failed (jobs/run-watch.ts), claimed by one session only
    const end = (code: number, text = "") => {
      if (ended) return;
      ended = true;
      clearInterval(poll);
      if (text) process.stderr.write(text);
      if (child.exitCode === null) child.kill();
      resolve(code);
    };
    // the daemon carries the letters: the Stop hook revives it only when a turn ends, and an idle session has none (PC
    // 12/12: the daemon died at 13:02Z with a session open all along and stayed down 4 h 40 min, two letters waiting)
    let ticks = 0;
    const poll = setInterval(() => {
      const run = claimRunEvent(root, sid);
      if (run) end(2, run + "\n");
      if (++ticks % every === 0) revive();
    }, 5000);
    child.stdout.on("data", (d) => (out += d));
    child.stderr.on("data", () => { /* a busy store retries inside msg wait: never news */ });
    child.on("error", () => end(0));
    child.on("exit", () => {
      const text = wakeText(out);
      end(text ? 2 : 0, text);
    });
  });
}
