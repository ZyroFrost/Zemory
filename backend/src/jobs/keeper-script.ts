// plan/44 §5b step 2 - what a script settles by itself in a repo no session works in, so that no agent opens for it: a dead path with one new
// place · a copy of an HS part edited in the repo · what a VM task left on the work PC · a skill another maker wrote that lies in the host's copies ·
// whatever a sync settles. Nothing is deleted: what leaves
// the repo is moved into the keeper's own folder in the machine's data (Cons_Gate_11_WriteBoundary), and the log and a letter to the person say where.
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, readdirSync, renameSync, statSync } from "node:fs";
import { dirname, join } from "node:path";
import { getAutoRepoUpdate } from "../config/settings.js";
import { harnessPathsAt, loadContext } from "../core/config.js";
import { vmTaskLeftovers } from "../docs/case-checks.js";
import { repoKit } from "../docs/kit-apply.js";
import { editedHarnessCopies } from "../docs/law-sync.js";
import { applyFix, pathsFixProposals } from "../docs/paths.js";
import { skillSources } from "../docs/skill-sources.js";
import type { Mark } from "./keeper-marks.js";
import { cliEntry, passOf } from "./repo-autoupdate.js";

const DAY_MS = 24 * 60 * 60_000;
/** The syncs of one repo may not hold a look of the keeper longer than this: what repo-autoupdate.ts gives one sync. */
const PASS_MS = 5 * 60_000;
/** Where retired files lie: a line that says what runs now must not be pointed there, and only a reader can tell which kind of line it is. */
const RETIRED = /(^|[\\/])(attic|archive)[\\/]/i;
/** A fix line that names a command of zemory: the pass of "Update repo" does it. */
const BY_SYNC = /`zemory (?:sync|hook guard)\b|\bsync puts\b/;

/** What one step did: a line for the log, and one for the person when something of theirs was moved. */
export interface Did { line: string; person?: string }

/** Data git does not hold: the agent has no tool to move it, so its mark is the script's alone (tried at every look) and opens no agent. */
export const scriptOnly = (m: Mark): boolean => m.text.startsWith("[vm-task-local-data]");

/** The dead paths whose file sits at exactly one other place, a retired one left to the agent. Returns how many lines were repaired. */
export function repairByScript(root: string): number {
  return pathsFixProposals(loadContext(root)).proposals.filter((p) => p.to !== null && !RETIRED.test(p.to) && applyFix(root, { file: p.file, line: p.line, from: p.from, to: p.to }).ok).length;
}

/** Moves a file or folder on its own drive; false when it cannot (another drive, a file held open): the mark then stays and is asked for. */
function moveTo(from: string, to: string): boolean {
  try {
    mkdirSync(dirname(to), { recursive: true });
    if (existsSync(to)) return false;
    renameSync(from, to);
    return true;
  } catch {
    return false;
  }
}

/** HS is the source of its parts (Cons_Gate_12_SourceOfTruth): a copy edited in the repo is moved to `aside`, and the sync after it writes HS's text
 *  again. The edit is kept because what it says may belong on HS. Returns the parts moved. */
export function setAsideEdits(root: string, aside: string): string[] {
  const agent = harnessPathsAt(root).agent;
  return editedHarnessCopies(agent).filter((part) => moveTo(join(agent, part), join(aside, "docs", "agent", part)));
}

/** When anything in it last changed. */
function newest(p: string): number {
  const s = statSync(p);
  return s.isDirectory() ? Math.max(s.mtimeMs, ...readdirSync(p).map((n) => newest(join(p, n)))) : s.mtimeMs;
}

/** What a VM task left on the work PC is moved out as it is: its home is the VM. It stays while something in it changed within a day: a trial is
 *  being looked at. */
export function parkTaskData(root: string, name: string, now: number, aside: string): Did[] {
  return vmTaskLeftovers(root).flatMap(({ task, folder, names }): Did[] => {
    const from = join(root, "data", task, folder), to = join(aside, "data", task, folder);
    if (names.some((n) => now - newest(join(from, n)) < DAY_MS)) return [];
    const n = names.filter((x) => moveTo(join(from, x), join(to, x))).length, stuck = names.length - n;
    return [{
      line: `${n} item(s) of data/${task}/${folder} moved to ${to}${stuck ? `; ${stuck} could not be moved (open in a program, or on another drive)` : ""}`,
      ...(n ? { person: `Con canh đã dời ${n} mục dữ liệu còn sót của việc ${task} (chạy trên VM) khỏi ${name}, sang ${to}. Không xoá gì.` } : {}),
    }];
  });
}

/** A skill another maker wrote carries a licence of its own: a file beside it, or a line in its header. */
function vendored(skill: string): boolean {
  if (readdirSync(skill).some((n) => /^licen[cs]e(\.\w+)?$/i.test(n))) return true;
  try { return /^---\n[^]*?^license:\s*\S[^]*?^---/m.test(readFileSync(join(skill, "SKILL.md"), "utf8").replace(/\r\n/g, "\n")); } catch { return false; }
}

/** The skills of other makers met only in the host's copies go to their slot, `external/skills/` (External_078_Skills), whole and unedited: no law lets an
 *  agent write in `.claude`, so their mark came back at every run. Returns the names moved. */
export function shelveVendored(root: string): string[] {
  const hp = harnessPathsAt(root), here = existsSync(hp.skills) ? readdirSync(hp.skills).filter((n) => existsSync(join(hp.skills, n, "SKILL.md"))) : [];
  return skillSources(hp.agent, here, "").noSource.filter((n) => vendored(join(hp.skills, n)) && moveTo(join(hp.skills, n), join(root, "external", "skills", n)));
}

function syncPass(root: string): void {
  const until = Date.now() + PASS_MS;
  for (const args of passOf(Boolean(repoKit(root)))) spawnSync(process.execPath, [cliEntry(), ...args], { cwd: root, stdio: "ignore", windowsHide: true, timeout: Math.max(1000, until - Date.now()) });
}

/** Every script step these marks call for, one entry per step that did something. */
export function settle(root: string, name: string, marks: Mark[], o: { now: number; aside: string; pass?: (root: string) => void }): Did[] {
  const has = (re: RegExp): boolean => marks.some((m) => re.test(m.text)), did: Did[] = [];
  const paths = marks.some((m) => m.kind === "path") ? repairByScript(root) : 0;
  if (paths) did.push({ line: `${paths} path(s) repaired` });
  if (marks.some(scriptOnly)) did.push(...parkTaskData(root, name, o.now, o.aside));
  const shelved = has(/^\[skill-no-source\]/) ? shelveVendored(root) : [];
  if (shelved.length) did.push({ line: `skill(s) of another maker moved from .claude/skills to external/skills: ${shelved.join(" · ")}` });
  if (!getAutoRepoUpdate()) return did; // the person switched the syncs of repos off
  const edits = has(/^\[harness-edited-here\]/) ? setAsideEdits(root, o.aside) : [];
  if (edits.length) did.push({ line: `edited here, moved to ${o.aside}: ${edits.join(" · ")}`, person: `Con canh trả ${edits.length} phần harness bị sửa tay ở ${name} về đúng bản trong HS. Bản sửa tay còn nguyên ở ${o.aside}.` });
  if (edits.length || has(BY_SYNC)) { (o.pass ?? syncPass)(root); did.push({ line: "synced with HS" }); }
  return did;
}
