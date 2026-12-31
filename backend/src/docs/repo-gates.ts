// Repo gates — does each repo actually RUN its machine gates, not just carry them? (2026-10-07: a check that every department repo has all its
// hooks). ONE measurement, three readers: `zemory gates` · `/repo-gates`
// (the rail's fourth chip) · tests. Read-only, no child process: the daemon runs it over every registered repo.
//
// What the "repo standard" chip does NOT see, and this does:
//   · guard wiring — a generated guard.cjs that `.claude/settings.json` never calls (6/17 repos, 2026-10-07)
//   · pre-commit — a generated precommit-guard.cjs that git never calls (6/18 repos, same day)
//   · constitution gates — file harness: articles with no row in 02_RULES `## Cổng cho hiến pháp`; folder harness: each
//     article folder (01_LAW/_Cons) with a working gate.json, counted apart from the rules
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { harnessPathsAt, readMarker } from "../core/config.js";
import { guardMatcherGaps, hooksDirOf, precommitState } from "./guard-gen.js";
import { noGateIssues } from "./no-gate.js";
import { READ_FIRST_FILE } from "./read-first-src.js";
import { coreIssueLines, coreIssues, folderCoreIssues, consCoverage, forcedChars, ruleCoverage, ruleCoverageLines, type RuleCoverage } from "./rule-core.js";
import { isFolderHarness, skillsWithoutPrompt, STORE_DIR } from "./store.js";
import { hpGateCoverage } from "./validate.js";
import { slotCoverage, slotCoverageLines, type SlotCoverage } from "./slot-coverage.js";
import { stepCoverage, stepCoverageLines, type StepCoverage } from "./step-coverage.js";
import { listKnownProjects } from "../projects.js";
import { missingFromRepoList } from "../repo-list.js";

export interface RepoGates {
  root: string;
  name: string;
  /** null = guard not wired at all · [] = wired in full · else the tools the matcher skips. */
  wiring: string[] | null;
  precommit: ReturnType<typeof precommitState>;
  /** File harness: the gate table of 02_RULES (null = no constitution article to map, or a folder harness). */
  hp: { articles: number; missing: number[]; table: boolean } | null;
  /** Folder harness: its constitution articles, counted as `rules` counts rules. null = a file harness (see hp). */
  cons: RuleCoverage | null;
  /** Problems with the "ungated rules first" layout (docs/no-gate.ts). Empty = in place and fresh. */
  top: string[];
  /** Read-before-write latch in place: 02-59_read-first.cjs present, policy.json declares read_first, and guard.cjs calls it. */
  readFirst: boolean;
  /** Rule-core layout problems (docs/rule-core.ts, plan/27 §3): every rule gated or in the core, the core within its cap. */
  core: string[];
  /** Characters a session must read before acting (02 core + 01 forced part + 05_TODO). */
  forced: number;
  /** Per-rule gate coverage (folder harness: the rules shelf only, the constitution is `cons`): rules registered as gateable vs those whose gate really runs here (judgement rules not counted). */
  rules: RuleCoverage;
  /** Skills that do not remind on the words of a request - the repo's and, as `~/<name>`, the machine's (store.ts
   *  skillsWithoutPrompt). null = not a folder harness (its skills carry no gate.json). */
  skills: string[] | null;
  /** The repo that keeps HS: the slots whose duty has no working check (Rule_Gate_73 v6, slot-coverage.ts). null elsewhere -
   *  a repo's slots are copies of HS, and only HS can close their gaps. */
  slots: SlotCoverage | null;
  /** The repo that keeps HS: every Do step of every law that no ## Check line names with a block or a judgment: label
   *  (Rule_Gate_73 v8 Do 8, step-coverage.ts). null elsewhere, for the same reason as slots. */
  steps: StepCoverage | null;
  /** The repo that keeps HS: repos of the daemon registry the machine repo list lacks (repo-list.ts) - session-launch cannot open them. */
  unlisted: string[] | null;
  /** Rule_Gate_94 Do 5: the agent memory folder Claude Code keeps for this repo and its file count; null when none or empty. */
  agentMemory: { dir: string; files: number } | null;
  /** Count of open gaps (0 = the repo runs every gate it should). */
  gaps: number;
}

export function repoGates(root: string, name: string, home: string | null = homedir()): RepoGates | null {
  if (!readMarker(root)) return null; // not a zemory repo — nothing to hold it to
  const settings = join(root, ".claude", "settings.json");
  const wiring = guardMatcherGaps(existsSync(settings) ? readFileSync(settings, "utf8") : null);
  const precommit = precommitState(root);
  const agentDir = harnessPathsAt(root).agent;
  // Folder harness (plan/28 §0e): a constitution article is a folder with its own gate.json — counted by ruleCoverage —
  // so there is no gate table and no "ungated first" block to check.
  const folder = isFolderHarness(agentDir);
  const hp = folder ? null : hpGateCoverage(agentDir);
  const top = folder ? [] : noGateIssues(agentDir);
  const readFirst = readFirstInPlace(hooksDirOf(root));
  const rulesPath = join(agentDir, "02_RULES.md");
  const core = folder
    ? coreIssueLines(folderCoreIssues(root, agentDir))
    : existsSync(rulesPath) ? coreIssueLines(coreIssues(readFileSync(rulesPath, "utf8"), root)) : [];
  const forced = forcedChars(agentDir);
  const rules = ruleCoverage(root, agentDir);
  const cons = consCoverage(root, agentDir);
  const skills = folder ? skillsWithoutPrompt(harnessPathsAt(root).skills, agentDir, home && STORE_DIR) : null;
  const store = join(root, "docs_template", "_Store", "02_STRUCTURE");
  const slots = existsSync(store) ? slotCoverage(store) : null;
  const ruleShelf = join(root, "docs_template", "_Store", "01_LAW", "_Rule");
  const steps = existsSync(ruleShelf) ? stepCoverage(ruleShelf) : null;
  const stepGaps = steps ? steps.open + steps.laws.filter((l) => l.noCode).length : 0;
  const unlisted = steps ? missingFromRepoList(listKnownProjects().map((p) => p.local)) : null;
  const agentMemory = home ? agentMemoryOf(root, home) : null;
  const slotGaps = slots ? slots.openGap.length + slots.promiseNoCode.length + slots.unknownCode.length + slots.noCheck.length : 0;
  const gaps =
    (wiring === null ? 1 : wiring.length ? 1 : 0) +
    (precommit === "none" || precommit === "other" || precommit === "dead" ? 1 : 0) +
    (hp && hp.missing.length ? 1 : 0) +
    (top.length ? 1 : 0) +
    (readFirst ? 0 : 1) +
    (core.length || rules.missing.length ? 1 : 0) +
    (cons && cons.missing.length ? 1 : 0) +
    (skills && skills.length ? 1 : 0) +
    (slotGaps ? 1 : 0) +
    (stepGaps ? 1 : 0) +
    (unlisted && unlisted.length ? 1 : 0) +
    (agentMemory ? 1 : 0);
  return { root, name, wiring, precommit, hp, cons, top, readFirst, core, forced, rules, skills, slots, steps, unlisted, agentMemory, gaps };
}

/** Claude Code names a project folder after its path, every character not a letter or digit turned to `-`; the drive letter was
 *  written in either case over time, so both are tried. */
function agentMemoryOf(root: string, home: string): { dir: string; files: number } | null {
  const key = root.replace(/[^A-Za-z0-9]/g, "-");
  for (const k of [key, key.charAt(0).toLowerCase() + key.slice(1), key.charAt(0).toUpperCase() + key.slice(1)]) {
    const dir = join(home, ".claude", "projects", k, "memory");
    let files: number;
    try { files = readdirSync(dir).length; } catch { continue; }
    if (files) return { dir, files };
  }
  return null;
}

/** All three pieces must be there — a latch file an OLD guard never calls is a rule in words only. */
function readFirstInPlace(hooksDir: string): boolean {
  try {
    if (!existsSync(join(hooksDir, READ_FIRST_FILE))) return false;
    if (!readFileSync(join(hooksDir, "guard.cjs"), "utf8").includes(READ_FIRST_FILE)) return false;
    const pol = JSON.parse(readFileSync(join(hooksDir, "policy.json"), "utf8")) as { read_first?: { required?: unknown; sections?: unknown } };
    const n = (v: unknown): number => (Array.isArray(v) ? v.length : 0);
    return n(pol.read_first?.required) + n(pol.read_first?.sections) > 0;
  } catch {
    return false;
  }
}

/** One line per open gap, English (CLI output rule). Empty = clean. */
export function repoGateLines(g: RepoGates): string[] {
  const out: string[] = [];
  if (g.wiring === null) out.push("guard not wired — .claude/settings.json does not run guard.cjs (`zemory hook guard`)");
  else if (g.wiring.length) out.push(`guard matcher skips ${g.wiring.join(" · ")} (\`zemory hook guard\`)`);
  if (g.precommit === "none") out.push("pre-commit not wired — git never runs precommit-guard.cjs (`zemory hook guard`)");
  if (g.precommit === "other") out.push("pre-commit is the repo's own and does not call precommit-guard.cjs — add it by hand");
  if (g.precommit === "dead") out.push("pre-commit calls a precommit-guard.cjs that is gone — every commit fails (`zemory sync --standard --apply` rewrites the tool's own)");
  if (g.hp && !g.hp.table) out.push(`02_RULES has no "## Cổng cho hiến pháp" table (${g.hp.articles} article(s) to map)`);
  else if (g.hp && g.hp.missing.length) out.push(`constitution article(s) ${g.hp.missing.join(", ")} have no gate row (of ${g.hp.articles})`);
  for (const t of g.top) out.push(`${t} (\`zemory gates --write-top\`)`);
  if (!g.readFirst) out.push(`read-before-write latch not in place — ${READ_FIRST_FILE} missing or not called by guard.cjs (\`zemory hook guard\`)`);
  out.push(...g.core);
  if (!g.rules.noCore) out.push(...ruleCoverageLines(g.rules));
  if (g.cons && g.cons.missing.length) {
    out.push(`${g.cons.missing.length} constitution article(s) with no working gate (${g.cons.hooked}/${g.cons.gateable}): ` +
      g.cons.missing.map((m) => `${m.id} ${m.why}`).join(" · "));
  }
  if (g.skills && g.skills.length) out.push(`skill(s) with no keyword reminder (gate.json > prompt): ${g.skills.join(" · ")}`);
  if (g.slots) out.push(...slotCoverageLines(g.slots));
  if (g.steps) out.push(...stepCoverageLines(g.steps));
  if (g.agentMemory) out.push(`agent memory folder still here: ${g.agentMemory.dir} (${g.agentMemory.files} file(s)) - move it once into the harness and delete it (Rule_Gate_94 Do 5)`);
  if (g.unlisted && g.unlisted.length) out.push(`${g.unlisted.length} repo(s) of the registry missing from the machine repo list (zemory init adds new ones; session-launch cannot open these): ${g.unlisted.join(" · ")}`);
  return out;
}
