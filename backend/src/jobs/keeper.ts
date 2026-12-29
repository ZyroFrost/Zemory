/**
 * plan/44 §5b - the harness keeper runs by itself: a mark that turns yellow is repaired without anybody asking for it.
 * The scripts measure (docs/paths.ts · docs/repo-sweep.ts) and cost nothing; an agent opens only for what a script cannot settle:
 *   1. a repo behind HS is synced by jobs/repo-autoupdate.ts, as before;
 *   2. a dead path whose file sits at one other place only is repaired here, by script;
 *   3. what is left goes to the agent `harness-keeper` (its template on HS), hidden, one repo at a time, under a name of its own (keeperTitle);
 *   4. the script measures again: that number is the result, never the agent's word. What stays is told to the person.
 * The app runs this agent itself, like the reviewer of the laws: no node hands it down (Rule_Gate_105_HandoffDown), so nobody approves each
 * run. What bounds it: the tools named below (a file is moved or let go of by git, never deleted; no commit, no push), the repo's own guard, one run at a time, and marks a whole
 * run left are not tried again. No cap in dollars (a run cut half-way leaves a repo half repaired) and none on the runs of a day: with one,
 * the keeper stood still for the rest of the day while marks were waiting.
 */
import { randomUUID } from "node:crypto";
import { spawnSync } from "node:child_process";
import { appendFileSync, existsSync, mkdirSync, readFileSync, statSync } from "node:fs";
import { basename, join, resolve } from "node:path";
import { loadContext } from "../core/config.js";
import { conform } from "../docs/conform.js";
import { applyFix, deadPathsSummary, loadPathsState, pathsFixProposals, pathsStateFile } from "../docs/paths.js";
import { loadRepoSweep, repoSweepFile, sweepRepo } from "../docs/repo-sweep.js";
import { verifyTodo } from "../docs/todo-verify.js";
import { validate } from "../docs/validate.js";
import { currentMemoryDir } from "../memory/db.js";
import { titleRepo } from "../memory/title-repo.js";
import { hasMeasurements, parseOutcome } from "../modules/agents/adapters/claude.js";
import { DEFAULT_NEED_MB } from "../modules/agents/handoff.js";
import { tellPerson } from "../modules/agents/notify.js";
import { freeMb } from "../modules/agents/queue.js";
import { beatPath, startHidden } from "../modules/agents/runner.js";
import { listTemplates } from "../modules/agents/templates.js";
import { listKnownProjects } from "../projects.js";
import { writeJsonAtomic } from "../util/fs-atomic.js";
import { restRecords, type RestRecord } from "./rest.js";
import { judgeBeat } from "./run-watch.js";

export const KEEPER = "harness-keeper";
/** A run that broke off is tried again after this. One that ended and left marks is not: the same marks would only cost again, so the agent
 *  opens there once the marks have changed. */
export const AGAIN_MS = 24 * 60 * 60_000;
/** A session of the repo that did something this recently may be writing the same files. */
export const QUIET_MS = 10 * 60_000;
/** A run with no beat this long after its start never opened. */
const OPENING_MS = 5 * 60_000;
/** Findings that wait for the person: the constitution of a repo is theirs to write. */
const THEIRS = new Set(["cons-unwritten"]);
const MAX_LINES = 60;

/** One finding: `kind` names the check, `text` where and what. */
export interface Mark { kind: "path" | "conform" | "validate" | "todo"; text: string; theirs?: boolean }
export interface KeeperNote { name: string; gap: string; at: number; label?: string; before: number; left?: number; costUsd?: number; end?: "clean" | "left" | "failed"; why?: string }
interface KeeperState { off?: boolean; running?: string; notes: Record<string, KeeperNote> }

const dir = (): string => process.env.ZEMORY_KEEPER_STATE || join(currentMemoryDir(), "keeper");
const stateFile = (): string => join(dir(), "state.json");
export const keeperLog = (): string => join(dir(), "keeper.log");
const keyOf = (root: string): string => resolve(root).replace(/\\/g, "/").toLowerCase();

export function readKeeper(): KeeperState {
  try {
    const j = JSON.parse(readFileSync(stateFile(), "utf8")) as KeeperState;
    return { off: Boolean(j.off), running: j.running, notes: j.notes ?? {} };
  } catch {
    return { notes: {} };
  }
}
/** Changed on a fresh read: the daemon and a run both write it. */
export function changeKeeper(change: (s: KeeperState) => void): void {
  mkdirSync(dir(), { recursive: true });
  const s = readKeeper();
  change(s);
  writeJsonAtomic(stateFile(), s);
}
function log(line: string): void {
  mkdirSync(dir(), { recursive: true });
  appendFileSync(keeperLog(), `${new Date().toISOString()} ${line}\n`);
}

/** Every mark of a repo, measured now by the same checks the two rail chips read. */
export function marksOf(root: string): Mark[] {
  const ctx = loadContext(root);
  const paths = pathsFixProposals(ctx).monitor.newlyDead.map((h): Mark => ({ kind: "path", text: `${h.file}:${h.line} names ${h.text}, which is not there` }));
  const items = conform(root).items.filter((i) => i.level === "blocking")
    .map((i): Mark => ({ kind: "conform", text: `[${i.check}] ${i.title}: ${(i.all ?? i.samples).slice(0, 10).join(" · ")} → ${i.fix}`, ...(THEIRS.has(i.check) ? { theirs: true } : {}) }));
  const errors = validate(ctx, { paths: false }).issues.filter((i) => i.level === "error").map((i): Mark => ({ kind: "validate", text: i.msg }));
  const todo = verifyTodo(root).findings.map((f): Mark => ({ kind: "todo", text: `${f.title} - ${f.detail}` }));
  return [...paths, ...items, ...errors, ...todo];
}

/** Where retired files lie: a line that says what runs now must not be pointed there, and only a reader can tell which kind of line it is. */
const RETIRED = /(^|[\\/])(attic|archive)[\\/]/i;

/** Step 2: the dead paths whose file sits at exactly one other place, a retired one left to the agent. Returns how many lines were repaired. */
export function repairByScript(root: string): number {
  return pathsFixProposals(loadContext(root)).proposals.filter((p) => p.to !== null && !RETIRED.test(p.to) && applyFix(root, { file: p.file, line: p.line, from: p.from, to: p.to }).ok).length;
}

/** What tells one set of marks from another: line numbers move with every edit above them, so they do not count. */
export const gapOf = (marks: Mark[]): string => marks.filter((m) => !m.theirs).map((m) => `${m.kind}|${m.text.replace(/:\d+/g, "")}`).sort().join("\n");

export interface Look { gap: string; note?: KeeperNote; busy: boolean; freeMb: number }
/** Does the agent open for this repo now? Pure: the whole rule of step 3. */
export function verdict(l: Look, now: number): { go: boolean; why: string } {
  if (!l.gap) return { go: false, why: "nothing an agent can settle" };
  if (l.note && l.note.gap === l.gap && (l.note.end === "left" || now - l.note.at < AGAIN_MS)) return { go: false, why: `tried already: ${l.note.why ?? l.note.end ?? "running"}` };
  if (l.busy) return { go: false, why: "a session of the repo is at work" };
  if (l.freeMb < DEFAULT_NEED_MB) return { go: false, why: `${l.freeMb} MB of RAM free` };
  return { go: true, why: "marks left after the script" };
}

export function busyIn(root: string, now: number, records: RestRecord[] = restRecords()): boolean {
  const here = keyOf(root);
  return records.some((r) => (keyOf(r.cwd) === here || keyOf(r.cwd).startsWith(`${here}/`)) && (r.status !== "idle" || now - r.statusAt < QUIET_MS));
}

/** Is the run the state names still going? One whose wrapper ended without a word is closed as failed. */
function stillRuns(s: KeeperState, now: number): boolean {
  const key = s.running, note = key ? s.notes[key] : undefined;
  if (!key || !note?.label || note.end) return false;
  let state = now - note.at < OPENING_MS ? "running" : "dead";
  const file = beatPath(key, note.label);
  if (existsSync(file)) try { state = judgeBeat(readFileSync(file, "utf8"), statSync(file).mtimeMs, now).state; } catch { /* being written: the next look reads it */ }
  if (state === "running" || state === "stalled") return true;
  changeKeeper((x) => { x.running = undefined; x.notes[key] = { ...note, end: "failed", why: "the run ended without a result" }; });
  log(`${note.name}: the run ended without a result`);
  return false;
}

/** The repos a chip marks: read from what the two sweeps already stored, no scan. */
function marked(): { root: string; name: string }[] {
  const known = listKnownProjects().filter((p) => existsSync(p.local)).map((p) => ({ root: p.local, name: p.name }));
  const dead = new Set(deadPathsSummary(loadPathsState(pathsStateFile()), known).map((d) => keyOf(d.root)));
  const red = new Set((loadRepoSweep()?.rows ?? []).filter((r) => (r.conform?.count ?? 0) + (r.validate?.count ?? 0) + (r.todo?.count ?? 0) > 0).map((r) => keyOf(r.root)));
  return known.filter((p) => dead.has(keyOf(p.root)) || red.has(keyOf(p.root)));
}

/** The chips read the stored sweep: the row of a repo is replaced by what was measured just now. */
function storeRow(root: string, name: string): void {
  const s = loadRepoSweep(), row = sweepRepo(root, name);
  if (!s || !row) return;
  s.rows = [...s.rows.filter((r) => keyOf(r.root) !== keyOf(root)), row];
  writeJsonAtomic(repoSweepFile(), s);
}

/** One look of the daemon, in a child process: repairs by script in every marked repo, opens the agent for one at most. Returns what it did. */
export function keeperSweep(start = (root: string, label: string): void => void startHidden(label, ["keeper", "run", root], root)): string[] {
  const s = readKeeper(), now = Date.now(), said: string[] = [];
  if (s.off || stillRuns(s, now)) return said;
  let opened = false;
  for (const p of marked()) {
    const busy = busyIn(p.root, now), key = keyOf(p.root);
    if (busy) continue;
    const fixed = repairByScript(p.root);
    if (fixed) said.push(`${p.name}: ${fixed} path(s) repaired by script`);
    const marks = marksOf(p.root), gap = gapOf(marks);
    if (!marks.length || fixed) storeRow(p.root, p.name);
    const v = verdict({ gap, note: s.notes[key], busy, freeMb: freeMb() }, now);
    if (!v.go || opened) continue;
    opened = true;
    const label = `keeper-${basename(p.root)}-${now.toString(36)}`;
    changeKeeper((x) => { x.running = key; x.notes[key] = { name: p.name, gap, at: now, label, before: marks.length }; });
    start(p.root, label);
    said.push(`${p.name}: ${marks.length} mark(s) left, the agent opens`);
  }
  for (const line of said) log(line);
  return said;
}

/** The tools of the agent: it reads, edits, moves a file to its slot, lets git stop tracking what .gitignore names, and measures. No commit, no push, no delete, no other command. */
export const TOOLS = ["Read", "Grep", "Glob", "Edit", "Bash(git log:*)", "Bash(git show:*)", "Bash(git ls-files:*)", "Bash(git check-ignore:*)", "Bash(git mv:*)", "Bash(git rm --cached:*)", "Bash(git rm -r --cached:*)", "Bash(zemory paths check:*)", "Bash(zemory conform:*)", "Bash(zemory validate:*)", "Bash(zemory todo verify:*)"];

export function keeperPrompt(name: string, marks: Mark[]): string {
  const mine = marks.filter((m) => !m.theirs), shown = mine.slice(0, MAX_LINES);
  return [
    `The machine measured ${mine.length} mark(s) in ${name}. Settle each one in this repo's files, then stop.`, "",
    "This is a hidden run: no person sits at it and nobody answers. A notice that the last session of this repo is not closed holds a session with a person,",
    "not this run (Rule_Gate_106_ResumeUnclosed): the machine looked that no session is at work here. Go on with the marks.",
    "Change files with the Edit tool only: a shell write into docs/agent is blocked, an Edit of the ledger, of a plan or of a Cons.md is not.", "",
    "A dead path whose file was deleted, or lies in attic/ or docs/archive/ now: read the sentence first. It tells of the past ⇒ point it at the retired file, or say in which commit it went. It says what runs or",
    "holds now ⇒ find the code that took the job over (git log of the old file, a search for its table, route or setting) and name that file, with the words around",
    "it brought in line. Never call a retired file the running one; no successor found ⇒ leave the mark and say so.", "",
    ...shown.map((m, i) => `${i + 1}. ${m.kind}: ${m.text}`), ...(mine.length > shown.length ? [`… and ${mine.length - shown.length} more: the same check prints them.`] : []), "",
    "The machine measures again when you end: only its number counts. End with one line per mark you left, with the reason, then a section `Measured:`.",
  ].join("\n");
}

/** The name of the run's session: kept for its history, and never taken for a session of the person (`<Repo>_Claude_<day>`). */
export function keeperTitle(repo: string, now = new Date()): string {
  const two = (n: number): string => String(n).padStart(2, "0");
  return `${titleRepo(repo)}_Keeper_${now.getDate()}-${now.getMonth() + 1}-${now.getFullYear()}_${two(now.getHours())}${two(now.getMinutes())}`;
}

const runFile = (): string => join(dir(), "run.json");
/** Writes the run down where the guard looks for it (guard/keeper-run-src.ts), and gives the id its session has to carry. */
export function openRun(root: string, session: string = randomUUID()): string {
  mkdirSync(dir(), { recursive: true });
  writeJsonAtomic(runFile(), { session, root: resolve(root), pid: process.pid });
  return session;
}
export function closeRun(session: string): void {
  try { if ((JSON.parse(readFileSync(runFile(), "utf8")) as { session?: string }).session === session) writeJsonAtomic(runFile(), {}); } catch { /* none was open */ }
}

type Ran = { stdout: string; status: number | null };
function runAgent(root: string, prompt: string): Ran {
  const t = listTemplates().find((x) => x.name === KEEPER);
  if (!t) return { stdout: `no template ${KEEPER} on HS`, status: 1 };
  const session = openRun(root);
  const r = spawnSync("claude", ["-p", "--session-id", session, "--output-format", "json", "--permission-mode", "dontAsk", "--strict-mcp-config", "--model", t.model, "--name", keeperTitle(basename(root)),
    "--append-system-prompt", t.body, "--allowedTools", TOOLS.join(",")], { cwd: root, input: prompt, encoding: "utf8", maxBuffer: 64 * 1024 * 1024, windowsHide: true, env: { ...process.env, ZEMORY_AGENT_LEAF: "1", ZEMORY_KEEPER: "1" } });
  closeRun(session);
  return { stdout: String(r.stdout ?? "") + (r.error ? `\n${r.error.message}` : ""), status: r.status };
}

/** `zemory keeper run <root>`: the agent's run itself, under the heartbeat wrapper; measures before and after. */
export function keeperRun(root: string, run: (root: string, prompt: string) => Ran = runAgent): KeeperNote {
  const key = keyOf(root), name = basename(root), before = marksOf(root);
  const base: KeeperNote = readKeeper().notes[key] ?? { name, gap: gapOf(before), at: Date.now(), before: before.length };
  const r = run(root, keeperPrompt(name, before)), out = parseOutcome(r.stdout, r.status), after = marksOf(root);
  const said = out.result.split(/^\W*measured\b/im)[0].trim().slice(-1500);
  const why = out.error ?? (hasMeasurements(out.result) ? "left by the agent with its reasons" : "the agent stopped early");
  const note: KeeperNote = {
    name: base.name, at: base.at, ...(base.label ? { label: base.label } : {}), before: before.length, left: after.length, gap: gapOf(after),
    end: !after.length ? "clean" : out.status === "failed" ? "failed" : "left",
    ...(out.costUsd !== undefined ? { costUsd: out.costUsd } : {}), ...(after.length ? { why } : {}),
  };
  storeRow(root, name);
  changeKeeper((s) => { s.notes[key] = note; if (s.running === key) s.running = undefined; });
  log(`${name}: ${before.length} → ${after.length} mark(s)${out.costUsd !== undefined ? `, $${out.costUsd.toFixed(2)}` : ""}${note.why ? ` (${note.why})` : ""}`);
  if (after.length) tellPerson(name, `The keeper took ${name} from ${before.length} mark(s) to ${after.length}.\n${said || why}`, { title: "keeper" });
  return note;
}
