/**
 * plan/45 §6f - an agent opens a session in another repo (skill session-launch), in a terminal or hidden on the Chat page, as the setting says.
 * Whether it may open at all is asked of the launch latch itself (docs/session-latch-src.ts): one judge, so what the guard refuses as a launch line
 * is refused here too. Its three answers: a live session takes the task by letter · an unspent one is resumed · a new one gets today's name.
 */
import Module from "node:module";
import { freemem, homedir } from "node:os";
import { join, resolve } from "node:path";
import { getAgentOpens, type AgentOpens } from "../../config/settings.js";
import { repoRootOf } from "../../core/config.js";
import { SESSION_LATCH_SOURCE } from "../../docs/session-latch-src.js";
import { folderName, listPeers, listStoredSessions, titleForSession, type StoredSession } from "../../memory/send-guard.js";
import { titleNamesRepo } from "../../memory/title-repo.js";
import { launchedName, probeClaude, type ClaudeProbe } from "../../platform/claude-probe.js";
import { cliProgram } from "../../platform/cli-program.js";
import { listKnownProjects } from "../../projects.js";
import { openWindow } from "../agents/runner.js";
import { runOf, type Run } from "./kept.js";

/** The memory a session needs free before it opens. */
export const ROOM = 1024 * 1024 * 1024;
type Said = Record<string, unknown>;
interface Prior { id: string; title: string; unclosed: number; full: string | null }
interface Latch {
  judge: (cmd: string, pr: ClaudeProbe, sessions: string) => { msg: string; flag?: string } | null;
  resumable: (cmd: string, repo: string, projects: string, now: number) => Prior | null;
}
/** `sayToClose` = said in place of `say` when the session to go back to is full and not closed. `more` = the person's word for one more opened session
 *  beside those alive (`.allow-launch`, the guard's own flag); what the latch lets no flag pass stays refused. */
export interface Order { to: string; say: string; by?: string; toClose?: boolean; sayToClose?: string; more?: boolean }
export interface Launch { root: string; name: string; resume: string; say: string; by: AgentOpens }

/** What the machine answers; a test gives a machine of its own. */
export interface World {
  probe: () => ClaudeProbe | null;
  /** The live sessions the host lists, by the folder each works in. */
  live: () => { cwd: string; name: string; pid: number }[];
  roots: () => string[];
  stored: (root: string) => StoredSession[];
  home: string;
  free: () => number;
  setting: () => AgentOpens;
  /** The daemon's word on opening it hidden; null = no daemon answers. */
  hidden: (l: Launch) => Promise<Said | null>;
  /** null = a terminal opened, else why not. */
  terminal: (l: Launch) => Promise<string | null>;
}

let latch: Latch | null = null;
function theLatch(): Latch {
  if (latch) return latch;
  const m = new Module("session-latch") as Module & { _compile: (source: string, file: string) => void };
  m._compile(SESSION_LATCH_SOURCE, resolve("session-latch.cjs"));
  return (latch = m.exports as Latch);
}

const same = (a: string, b: string): boolean => resolve(a).toLowerCase() === resolve(b).toLowerCase();

/** The repo a word names: a folder of the registry, by its path, its name or the form a session title gives it. */
export function repoOf(word: string, roots: string[]): string {
  const hits = roots.filter((r) => (/[\\/]/.test(word) ? same(r, word) : titleNamesRepo(word, folderName(r))));
  if (hits.length === 1) return hits[0];
  throw new Error(hits.length ? `"${word}" names ${hits.length} repos, give the path: ${hits.join(" · ")}` : `no repo "${word}" in the registry (zemory init registers one)`);
}

/** The launch an order comes to, or the reason it may not happen (thrown). Nothing is opened here. */
export function plan(o: Order, w: World): Launch {
  const say = o.say.trim(), by = o.by ?? w.setting();
  if (by !== "terminal" && by !== "zemory") throw new Error("--by takes terminal or zemory");
  if (!say) throw new Error('--say "<the first message>" is missing');
  // Windows Terminal splits its line at ; and a quote ends the message early
  if (/[;"`\r\n]/.test(say + (o.sayToClose ?? ""))) throw new Error("the first message holds a semicolon, a double quote, a backtick or a line break: write it with , . or '");
  const root = repoOf(o.to, w.roots()), folder = folderName(root), projects = join(w.home, "projects");
  const here = w.live().find((p) => p.cwd && same(repoRootOf(p.cwd), repoRootOf(root)));
  if (here) throw new Error(`${folder} already has a live session: ${here.name} (pid ${here.pid}) - hand it the work by letter, never open a second one`);
  const pr = w.probe();
  if (!pr) throw new Error("the running sessions could not be listed, so a second one of this repo could not be ruled out: nothing was opened");
  const day = new Date();
  const fresh = titleForSession({ sessionId: "", file: "", cwd: root, repo: folder, title: null, problem: null, startDay: Date.UTC(day.getFullYear(), day.getMonth(), day.getDate()), lastActive: 0 }, w.stored(root));
  if (!fresh) throw new Error(`no session name can be built for ${folder}`);
  // the path without its drive is the whole tail of the repo's transcript folder: another repo whose name ends alike is not taken for it
  const prior = theLatch().resumable("claude --name x", root.replace(/^[A-Za-z]:/, ""), projects, Date.now());
  if (prior?.full && !o.toClose && !o.sayToClose) throw new Error(`session ${prior.title || prior.id} of ${folder} is full and not closed (${prior.unclosed} change(s)): open it with --to-close, its message only to write the task into 04_TODO.md, run harness-session-close, then zemory next`);
  // no projects folder given: the session to go back to is settled above, and the judge would look for it by the last word of the path alone
  const no = theLatch().judge(`claude ${prior ? `--resume ${prior.id} ` : ""}--name ${fresh}`, pr, join(w.home, "sessions"));
  if (no && !(o.more && no.flag === "launch")) throw new Error(no.msg.split("\n\nThe skill")[0]);
  if (w.free() < ROOM) throw new Error(`${Math.round(w.free() / 1048576)} MB of memory free, a session needs 1024: nothing was opened`);
  return { root, name: prior?.title || fresh, resume: prior?.id ?? "", say: (prior?.full && o.sayToClose) || say, by };
}

export interface Opened { by: AgentOpens; pid: number; session: string }

/** Opens it where the setting says and nowhere else: one that could not open hidden is told, no terminal comes up in its place. */
export async function launch(l: Launch, w: World): Promise<Opened> {
  if (l.by === "zemory") {
    const r = await w.hidden(l), why = !r ? "zemory is not running" : r.off === true ? "Chat is off or cannot start" : String(r.why ?? r.error ?? "no reason given");
    if (r?.ok === true) return { by: "zemory", pid: Number(r.pid) || 0, session: String(r.session ?? "") };
    if (r && r.off !== true) {
      const pr = w.probe(), up = pr?.procs.find((p) => launchedName(p.cmd) === l.name);
      if (!pr || up) throw new Error(up ? `the session runs (pid ${up.pid}) but did not come up right (${why}): look at its window, open no second one` : `it did not open (${why}) and the running sessions could not be listed: look before opening again`);
    }
    throw new Error(`Zemory could not open it (${why}): nothing was opened`);
  }
  const bad = await w.terminal(l);
  if (bad) throw new Error(`the terminal did not open: ${bad}`);
  return { by: "terminal", pid: 0, session: "" };
}

/** What one session hands the programs it starts would make the new one its child, and NO_COLOR would take its colours. */
export const cleanEnv = (env: NodeJS.ProcessEnv): NodeJS.ProcessEnv =>
  Object.fromEntries(Object.entries(env).filter(([k]) => !/^(NO_COLOR|FORCE_COLOR|TERM|COLORTERM|CLAUDECODE|CLAUDE_PID|CLAUDE_EFFORT|CLAUDE_PROJECT_DIR|CLAUDE_CODE_(?!GIT_BASH_PATH$).*)$/i.test(k)));

export const terminalArgs = (l: Launch, run: Run = {}): string[] =>
  ["-w", "new", "new-tab", "--title", l.name, "-d", l.root, cliProgram("claude") || "claude", ...(l.resume ? ["--resume", l.resume] : []),
    ...(run.model ? ["--model", run.model] : []), ...(run.effort ? ["--effort", run.effort] : []), "--permission-mode", "bypassPermissions", "--name", l.name, l.say];

async function askDaemon(l: Launch): Promise<Said | null> {
  try {
    const r = await fetch(`http://127.0.0.1:${Number(process.env.ZEMORY_UI_PORT || 4444)}/chat/launch`, {
      method: "POST", headers: { "content-type": "application/json" }, signal: AbortSignal.timeout(60_000),
      body: JSON.stringify({ cwd: l.root, resume: l.resume || null, name: l.name, say: l.say }),
    });
    return (await r.json()) as Said;
  } catch (e) {
    return (e as { name?: string }).name === "TimeoutError" ? { ok: false, why: "late" } : null;
  }
}

export const machine = (): World => ({
  probe: () => probeClaude(),
  live: () => listPeers().map((p) => ({ cwd: p.cwd, name: p.name, pid: p.pid })),
  roots: () => listKnownProjects().map((k) => k.root),
  stored: (root) => listStoredSessions([root]),
  home: process.env.ZEMORY_CLAUDE_HOME || join(homedir(), ".claude"),
  free: freemem,
  setting: getAgentOpens,
  hidden: askDaemon,
  terminal: (l) => new Promise((done) => {
    openWindow(terminalArgs(l, l.resume ? runOf(l.resume) : {}), l.root, cleanEnv(process.env)).once("error", (e) => done(e.message)).once("spawn", () => done(null));
  }),
});
