/**
 * plan/44 §5b - the harness keeper runs by itself: a mark that turns yellow is repaired without anybody asking for it.
 * The scripts measure (keeper-marks.ts) and cost nothing; an agent opens only for what they cannot settle:
 *   1. a repo behind HS is synced by jobs/repo-autoupdate.ts, as before;
 *   2. what a script can settle is settled here (keeper-script.ts);
 *   3. what is left goes to the session at work in the repo, by letter (keeper-ask.ts), and with none there, or none that settled it in ASK_MS, to
 *      the agent `harness-keeper` (its template on HS), hidden, one repo at a time, under a name of its own (keeperTitle);
 *   4. the script measures again: that number is the result, never the agent's word. What stays is told to the person and handed to the
 *      repo's next session, and is tried again after waitOf, or at once when the keeper itself changed (howOf).
 * The app runs this agent itself, like the reviewer of the laws: no node hands it down (Rule_Gate_105_HandoffDown), so nobody approves each
 * run. What bounds it: the tools named below (a file is moved or let go of by git, never deleted; no commit, no push), the repo's own guard, one
 * run at a time. No cap in dollars (a run cut half-way leaves a repo half repaired) and none on the runs of a day: with one, the keeper stood
 * still for the rest of the day while marks were waiting.
 */
import { createHash, randomUUID } from "node:crypto";
import { spawnSync } from "node:child_process";
import { appendFileSync, existsSync, mkdirSync, readFileSync, statSync } from "node:fs";
import { basename, join, resolve } from "node:path";
import { appVersion } from "../core/config.js";
import { deadPathsSummary, loadPathsState, pathsStateFile } from "../docs/paths.js";
import { loadRepoSweep, repoSweepFile, sweepRepo } from "../docs/repo-sweep.js";
import { STORE_DIR } from "../docs/store.js";
import { currentMemoryDir } from "../memory/db.js";
import { titleRepo } from "../memory/title-repo.js";
import { hasMeasurements, parseOutcome } from "../modules/agents/adapters/claude.js";
import { DEFAULT_NEED_MB } from "../modules/agents/handoff.js";
import { tellPerson } from "../modules/agents/notify.js";
import { freeMb } from "../modules/agents/queue.js";
import { beatPath, startHidden } from "../modules/agents/runner.js";
import { listTemplates } from "../modules/agents/templates.js";
import { cliProgram } from "../platform/cli-program.js";
import { listKnownProjects } from "../projects.js";
import { writeJsonAtomic } from "../util/fs-atomic.js";
import { ask, atWork } from "./keeper-ask.js";
import { gapOf, marksOf, type Mark } from "./keeper-marks.js";
import { scriptOnly, settle } from "./keeper-script.js";
import { RETRY_MS } from "./repo-autoupdate.js";
import { judgeBeat } from "./run-watch.js";

export const KEEPER = "harness-keeper";
const HOUR = 60 * 60_000;
/** How long the marks a run left wait for the next one, by the runs on them so far: the next look takes them at once, and a mark is never left for more than a day. */
const WAITS = [0, HOUR, 4 * HOUR, 12 * HOUR, 24 * HOUR];
/** How long the session at work has the marks to itself; then the agent opens beside it. */
export const ASK_MS = 3 * 60 * 60_000;
/** One repo gets one letter in this time, however often its marks change. */
export const ASK_AGAIN_MS = 60 * 60_000;
/** A look takes no new repo after this: the app ends it at ten minutes. */
const LOOK_MS = 4 * 60_000;
/** A run with no beat this long after its start never opened. */
const OPENING_MS = 5 * 60_000;
const MAX_LINES = 60;

/** What the keeper did last in a repo. `tries` counts the runs on this very gap, `how` is the keeper that ran (howOf), `said` what its agent said of the
 *  marks it left, `told` the gap the person was last told of. */
export interface KeeperNote {
  name: string; gap: string; at: number; label?: string; before: number; left?: number; costUsd?: number; end?: "clean" | "left" | "failed"; why?: string;
  tries?: number; how?: string; said?: string; told?: string;
}
export interface Asked { name: string; gap: string; at: number; to: string }
/** `asked`: the letter a session at work got · `scripted`: the gap the scripts last ran for, and the zemory they were of · `looked`: when each repo was last measured. */
type Scripted = Pick<Asked, "gap" | "at"> & { by?: string };
interface KeeperState { off?: boolean; running?: string; notes: Record<string, KeeperNote>; asked: Record<string, Asked>; scripted: Record<string, Scripted>; looked: Record<string, number> }

const dir = (): string => process.env.ZEMORY_KEEPER_STATE || join(currentMemoryDir(), "keeper");
const stateFile = (): string => join(dir(), "state.json");
export const keeperLog = (): string => join(dir(), "keeper.log");
const keyOf = (root: string): string => resolve(root).replace(/\\/g, "/").toLowerCase();

export function readKeeper(): KeeperState {
  try {
    const j = JSON.parse(readFileSync(stateFile(), "utf8")) as Partial<KeeperState>;
    return { off: Boolean(j.off), running: j.running, notes: j.notes ?? {}, asked: j.asked ?? {}, scripted: j.scripted ?? {}, looked: j.looked ?? {} };
  } catch {
    return { notes: {}, asked: {}, scripted: {}, looked: {} };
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

/** Did the scripts of this zemory run for these marks already? A newer one tries at once: what it learnt to settle does not wait for the old one's turn to run out. */
export const ranFor = (ran: Scripted | undefined, gap: string, now: number, by = appVersion()): boolean => ran?.gap === gap && ran.by === by && now - ran.at < RETRY_MS;
export const waitOf = (tries = 1): number => WAITS[Math.min(Math.max(tries, 1), WAITS.length) - 1];

/** `at`: the session at work in the repo, `how`: the keeper as it is now. */
export interface Look { gap: string; note?: KeeperNote; asked?: Asked; at?: { entry: string }; freeMb: number; how: string }
/** What this look does about the marks that are left. Pure: the whole rule of step 3. */
export function verdict(l: Look, now: number): { act: "leave" | "ask" | "open"; why: string } {
  const leave = (why: string): { act: "leave"; why: string } => ({ act: "leave", why });
  if (!l.gap) return leave("no mark");
  if (l.at) {
    if (/^sdk/.test(l.at.entry)) return leave("a run with no person beside it is at work here"); // `claude -p`, the keeper's own run too: its `kind` says interactive
    const since = l.asked ? now - l.asked.at : Infinity;
    if (l.asked?.gap !== l.gap) return since < ASK_AGAIN_MS ? leave("the session at work got a letter within the hour") : { act: "ask", why: "a session is at work here" };
    if (since < ASK_MS) return leave("the session at work has the marks");
  }
  if (l.note?.gap === l.gap && l.note.how === l.how && now - l.note.at < waitOf(l.note.tries)) return leave(`tried already: ${l.note.why ?? l.note.end ?? "running"}`);
  if (l.freeMb < DEFAULT_NEED_MB) return leave(`${l.freeMb} MB of RAM free`);
  return { act: "open", why: "marks left after the scripts" };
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
function marked(): Repo[] {
  const known = listKnownProjects().filter((p) => existsSync(p.local)).map((p) => ({ root: p.local, name: p.name }));
  const dead = new Set(deadPathsSummary(loadPathsState(pathsStateFile()), known).map((d) => keyOf(d.root)));
  const red = new Set((loadRepoSweep()?.rows ?? []).filter((r) => [r.conform, r.validate, r.todo, r.gates, r.edited].some((c) => c?.count)).map((r) => keyOf(r.root)));
  return known.filter((p) => dead.has(keyOf(p.root)) || red.has(keyOf(p.root)));
}

/** The chips read the stored sweep: the row of a repo is replaced by what was measured just now. */
function storeRow(root: string, name: string): void {
  const s = loadRepoSweep(), row = sweepRepo(root, name);
  if (!s || !row) return;
  s.rows = [...s.rows.filter((r) => keyOf(r.root) !== keyOf(root)), row];
  writeJsonAtomic(repoSweepFile(), s);
}

interface Repo { root: string; name: string }
interface Round { s: KeeperState; now: number; how: string; say: (line: string) => void }

/** One repo of a look: the scripts where no session is at work, a letter where one is. Returns the marks the agent is to open for, none when it is not. */
function lookAt(p: Repo, { s, now, how, say }: Round): Mark[] {
  const at = atWork(p.root, now), key = keyOf(p.root);
  let marks = marksOf(p.root), gap = gapOf(marks);
  const again = ranFor(s.scripted[key], gap, now);
  const did = at || again || !gap ? [] : settle(p.root, p.name, marks, { now, aside: join(dir(), "aside", p.name, new Date(now).toISOString().slice(0, 16).replace(/:/g, "")) });
  if (did.length) changeKeeper((x) => { x.scripted[key] = { gap, at: now, by: appVersion() }; });
  for (const d of did) { say(`${p.name}: ${d.line}`); if (d.person) tellPerson(p.name, d.person, { title: "keeper" }); }
  if (did.length) { marks = marksOf(p.root); gap = gapOf(marks); }
  if (did.length || !gap) storeRow(p.root, p.name);
  if (!at) gap = gapOf(marks = marks.filter((m) => !scriptOnly(m)));
  const v = verdict({ gap, note: s.notes[key], asked: s.asked[key], at, freeMb: freeMb(), how }, now);
  if (v.act === "ask" && at) {
    ask(p.name, marks, at);
    changeKeeper((x) => { x.asked[key] = { name: p.name, gap, at: now, to: at.name }; });
    say(`${p.name}: ${marks.length} mark(s) handed to the session at work, ${at.name}`);
  }
  return v.act === "open" ? marks : [];
}

/** Takes the one seat of the agent. Asked on the state as it stands right before it is written: two looks can stand side by side, the app's own and one called
 *  by hand (01/01: two agents repaired the same repo at once). */
export function claim(s: KeeperState, key: string, note: KeeperNote): boolean {
  const open = s.running ? s.notes[s.running] : undefined;
  if (open?.label && !open.end) return false;
  s.running = key;
  s.notes[key] = note;
  return true;
}

/** One look of the daemon, in a child process, the repo looked at longest ago first. One agent at a time; the letters and the scripts of the other
 *  repos go on beside it. Returns what it did. */
export function keeperSweep(start = (root: string, label: string): void => void startHidden(label, ["keeper", "run", root], root)): string[] {
  const s = readKeeper(), now = Date.now(), said: string[] = [];
  if (s.off) return said;
  const round: Round = { s, now, how: howOf(), say: (line) => { log(line); said.push(line); } };
  let taken = stillRuns(s, now);
  const inRun = taken ? s.running : "", seen = (p: Repo): number => s.looked[keyOf(p.root)] ?? 0;
  for (const p of marked().filter((x) => keyOf(x.root) !== inRun).sort((a, b) => seen(a) - seen(b))) {
    if (Date.now() - now > LOOK_MS) break;
    const key = keyOf(p.root);
    changeKeeper((x) => { x.looked[key] = now; }); // first: a repo that ends the look half-way does not stand first again at the next one
    try {
      const marks = lookAt(p, round);
      if (!marks.length || taken) continue;
      taken = true;
      const gap = gapOf(marks), label = `keeper-${basename(p.root)}-${now.toString(36)}`, old = s.notes[key]?.gap === gap ? s.notes[key] : undefined;
      let seated = false;
      changeKeeper((x) => { seated = claim(x, key, { name: p.name, gap, at: now, label, before: marks.length, how: round.how, tries: (old?.tries ?? 0) + 1, said: old?.said, told: old?.told }); });
      if (!seated) continue;
      start(p.root, label);
      round.say(`${p.name}: ${marks.length} mark(s) left, the agent opens`);
    } catch (e) {
      round.say(`${p.name}: this look broke off: ${(e as Error).message}`); // the other repos are still looked at
    }
  }
  return said;
}

/** The tools of the agent: it reads, edits, moves a file to its slot, lets git stop tracking what .gitignore names, and measures. No commit, no push, no delete, no other command. */
export const TOOLS = ["Read", "Grep", "Glob", "Edit", "Bash(git log:*)", "Bash(git show:*)", "Bash(git ls-files:*)", "Bash(git check-ignore:*)", "Bash(git mv:*)", "Bash(git rm --cached:*)", "Bash(git rm -r --cached:*)", "Bash(zemory paths check:*)", "Bash(zemory conform:*)", "Bash(zemory validate:*)", "Bash(zemory todo verify:*)", "Bash(zemory gates)"]; // gates bare: its verbs write

/** `before`: what the last run on these marks said of them · `beside`: a session is at work in the repo and has had its time to settle them. */
export function keeperPrompt(name: string, marks: Mark[], o: { before?: string; beside?: boolean } = {}): string {
  const shown = marks.slice(0, MAX_LINES);
  return [
    `The machine measured ${marks.length} mark(s) in ${name}. Settle every one of them in this repo's files, then stop: none is left for later or for a person.`, "",
    "This is a hidden run: no person sits at it and nobody answers. A notice that the last session of this repo is not closed holds a session with a person,",
    "not this run (Rule_Gate_106_ResumeUnclosed). Go on with the marks.",
    ...(o.beside ? ["A session is at work in this repo now: change only the lines the marks name, and read each file again right before you change it."] : []),
    "Change files with the Edit tool only: a shell write into docs/agent is blocked, an Edit of the ledger, of a plan or of a Cons.md is not.", "",
    "Every path and command below was there once, so what became of it can be found (git log --follow, git log --diff-filter=DR). Read the sentence first. It tells of the past ⇒ point it at the",
    "retired file, or strike the path through and name the commit it went in. It says what runs or holds now ⇒ find the code that took the job over (its table, route or setting) and name that",
    "file, with the words around it brought in line. Never call a retired file the running one: with no successor, strike the path through and say that nothing does this job any more.",
    "A Cons.md that is not written yet: write it from what this repo holds (its code, plans and ledger), or set status: n/a with the reason. One that is written keeps its decisions word for word.",
    "Never write anything in .claude: zemory builds or copies all of it for the host from its source, and the guard blocks every write there.",
    "A skill with no keyword reminder: its gate.json lives beside the skill's own file in <harness home>/agent/03_SKILLS/Skill_Own_<Name>/. Make it with the Edit tool (old_string empty), or add what the one there lacks (what it holds stays, new examples go last):",
    '{"trigger": "<when it opens>", "prompt": {"kind": "<name>", "re": "<regex>", "text": "[zemory] <the work>: follow skill <name>"}, "block": [{"prompt": "<a request it must catch>"}], "pass": [{"prompt": "<one it must not>"}]}.',
    "Take the words from the skill's own description, as people type them, Vietnamese with and without its marks and English; `zemory gates` then no longer names the skill.",
    "A skill found only in .claude/skills has no source yet: move it to Skill_Own_<Name> first - its file under the sections of the frame Skill_Frame_Own with its own words, nothing dropped, every other file of its folder beside it; the next sync builds .claude/skills/<name> again from there.",
    "A skill another maker wrote (it carries a licence of its own) is no skill of this repo's: the app moves it to external/skills by itself. A line that still names its old place in .claude is pointed at external/skills/<name>/.",
    "An article of the repo's own constitution (Cons_<Kind>_101 and up) is edited like a Cons.md: the text the mark names, never what the article decides, never its hook.", "",
    ...shown.map((m, i) => `${i + 1}. ${m.kind}: ${m.text}`), ...(marks.length > shown.length ? [`… and ${marks.length - shown.length} more: the same check prints them.`] : []), "",
    ...(o.before ? ["The last run left these marks and said why. Take another road than it did:", o.before, ""] : []),
    "The machine measures again when you end: only its number counts. End with one line in Vietnamese per mark still there, with what stands in its way, then a section `Measured:`.",
  ].join("\n");
}

/** What the keeper is now: its words, its tools, its template and its model. Marks an older one left are tried again at once. */
export function howOf(law = join(STORE_DIR, "01_LAW", "_Rule", "01_Harness", "Rule_Gate_79_HarnessEdit", "Rule_Gate_79_HarnessEdit.md")): string {
  const t = listTemplates().find((x) => x.name === KEEPER), may = existsSync(law) ? readFileSync(law, "utf8") : ""; // what it may edit: a law that lets it do more is tried at once
  return createHash("sha1").update([keeperPrompt("", [], { before: "-", beside: true }), TOOLS.join(), t?.body, t?.model, may].join("\n")).digest("hex").slice(0, 12);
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
  const r = spawnSync(cliProgram("claude") || "claude", ["-p", "--session-id", session, "--output-format", "json", "--permission-mode", "dontAsk", "--strict-mcp-config", "--model", t.model, "--name", keeperTitle(basename(root)),
    "--append-system-prompt", t.body, "--allowedTools", TOOLS.join(",")], { cwd: root, input: prompt, encoding: "utf8", maxBuffer: 64 * 1024 * 1024, windowsHide: true, env: { ...process.env, ZEMORY_AGENT_LEAF: "1", ZEMORY_KEEPER: "1" } });
  closeRun(session);
  return { stdout: String(r.stdout ?? "") + (r.error ? `\n${r.error.message}` : ""), status: r.status };
}

/** `zemory keeper run <root>`: the agent's run itself, under the heartbeat wrapper; measures before and after. */
export function keeperRun(root: string, run: (root: string, prompt: string) => Ran = runAgent): KeeperNote {
  const mine = (): Mark[] => marksOf(root).filter((m) => !scriptOnly(m));
  const key = keyOf(root), name = basename(root), before = mine();
  const base: KeeperNote = readKeeper().notes[key] ?? { name, gap: gapOf(before), at: Date.now(), before: before.length, how: howOf() };
  const r = run(root, keeperPrompt(name, before, { before: base.said, beside: Boolean(atWork(root, Date.now())) }));
  const out = parseOutcome(r.stdout, r.status), after = mine(), gap = gapOf(after);
  const said = out.result.split(/^\W*measured\b/im)[0].trim().slice(-1500);
  const why = out.error ?? (hasMeasurements(out.result) ? "left by the agent with its reasons" : "the agent stopped early");
  const note: KeeperNote = {
    name: base.name, at: base.at, ...(base.label ? { label: base.label } : {}), before: before.length, left: after.length, gap, how: base.how,
    tries: gap === base.gap ? base.tries ?? 1 : 1, end: !after.length ? "clean" : out.status === "failed" ? "failed" : "left",
    ...(out.costUsd !== undefined ? { costUsd: out.costUsd } : {}), ...(after.length ? { why, said, told: gap } : {}),
  };
  storeRow(root, name);
  changeKeeper((s) => { s.notes[key] = note; if (s.running === key) s.running = undefined; });
  log(`${name}: ${before.length} → ${after.length} mark(s)${out.costUsd !== undefined ? `, $${out.costUsd.toFixed(2)}` : ""}${note.why ? ` (${note.why})` : ""}`);
  if (!after.length || base.told === gap) return note; // the same marks left again: said once
  ask(name, after, undefined, said || why);
  tellPerson(name, `Con canh sửa ${name} từ ${before.length} dấu còn ${after.length}. Phiên kế của ${name} nhận phần còn lại; con canh cũng tự thử lại sau.\n${said || why}`, { title: "keeper" });
  return note;
}
