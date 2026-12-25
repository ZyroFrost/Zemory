// `zemory gates --write-top` — the one write: put the ungated-articles block at the top of 01_CONSTITUTION/02_RULES.
// `zemory gates [--all] [--json]` — does this repo (or every registered repo) RUN its machine gates: guard wired with
// the full matcher · pre-commit calling precommit-guard · a gate row for every constitution article. Read-only; exit 1
// while a gap is open. Same measurement as the rail's repo-gates chip (`/repo-gates`) — see docs/repo-gates.ts.
import { existsSync } from "node:fs";
import { basename } from "node:path";
import { currentProjectRoot, harnessPathsAt } from "../core/config.js";
import { writeNoGateTop } from "../docs/no-gate.js";
import { judgmentLine } from "../docs/step-coverage.js";
import { repoGateLines, repoGates, type RepoGates } from "../docs/repo-gates.js";
import { listKnownProjects } from "../projects.js";
import { partImpact } from "../docs/law-sync.js";
import { partLinks } from "../docs/law-links.js";
import { leafOf, readKits } from "../docs/store.js";
import { assembleSet, privateNameHits } from "../docs/kit-apply.js";
import { learnGate } from "../docs/gate-learn.js";
import { gateExampleFindings } from "../docs/gate-examples.js";
import { gateMisses, missLines } from "../docs/gate-misses.js";
import { cmdLawReview, REVIEW_VERBS, learnInWork, needsReview } from "./gates-review.js";

/** `zemory gates misses [--days N] [--show N] [--json]` - the reply doors replayed on the misses the person pointed out (GM, read-only). */
function cmdGatesMisses(args: string[]): void {
  const num = (flag: string, d: number, min: number) => { const i = args.indexOf(flag); const n = i >= 0 ? Number(args[i + 1]) : d; return Number.isFinite(n) && n >= min ? n : d; };
  const days = num("--days", 14, 1), show = num("--show", 20, 0); // --show 0: the counts only
  const rows = gateMisses(days);
  if (args.includes("--json")) { console.log(JSON.stringify(rows, null, 2)); return; }
  for (const l of missLines(rows, days, show)) console.log(l);
}

export function cmdGates(args: string[]): void | Promise<void> {
  if (REVIEW_VERBS.includes(args[0])) return cmdLawReview(args[0], args.slice(1));
  if (args[0] === "learn") return cmdGatesLearn(args.slice(1));
  if (args[0] === "misses") return cmdGatesMisses(args.slice(1));
  const unknown = args.filter((a) => a !== "--all" && a !== "--json" && a !== "--write-top");
  if (unknown.length || (args.includes("--write-top") && args.length > 1)) {
    console.log(`zemory gates: unknown argument: ${unknown.join(" ") || "--write-top takes no other flag (it writes THIS repo only)"}`);
    console.log("  usage: zemory gates [--all] [--json]  ·  zemory gates --write-top");
    process.exitCode = 1;
    return;
  }
  if (args.includes("--write-top")) {
    // The one WRITE of this command, cwd repo only: the generated "read carefully" block at the top of 01_CONSTITUTION
    // and 02_RULES, and `## Hành xử` first — ungated rules must not be skimmed (user 2026-10-07).
    const changed = writeNoGateTop(harnessPathsAt(currentProjectRoot()).agent);
    console.log(changed.length ? `zemory gates --write-top: ${changed.join(" · ")}` : "zemory gates --write-top: already in place.");
    return;
  }
  const targets = args.includes("--all")
    ? listKnownProjects().filter((p) => existsSync(p.local)).map((p) => ({ root: p.local, name: p.name }))
    : [{ root: currentProjectRoot(), name: basename(currentProjectRoot()) }];
  const rows = targets.map((t) => repoGates(t.root, t.name)).filter((g): g is RepoGates => g !== null);
  const open = rows.filter((g) => g.gaps > 0);
  if (open.length) process.exitCode = 1;
  if (args.includes("--json")) {
    console.log(JSON.stringify(rows, null, 2));
    return;
  }
  if (!rows.length) {
    console.log("zemory gates: no zemory repo here (no .harness.json).");
    return;
  }
  console.log(`zemory gates — ${rows.length} repo(s), ${open.length} with open gaps`);
  for (const g of rows) {
    const lines = repoGateLines(g);
    console.log(`  ${lines.length ? "✗" : "✓"} ${g.name}  (forced reading: ${g.forced.toLocaleString("en-US")} chars)`);
    for (const l of lines) console.log(`      · ${l}`);
    const rest = g.steps ? judgmentLine(g.steps) : "";
    if (rest) console.log(`      i ${rest}`);
  }
}

/** `zemory impact <part>` — before a store part (law · slot · skill) is edited or retired (Rule_Gate_83_HarnessFromStore):
 *  every registered repo with a folder harness and the state of its copy. Read-only; exit 1 while a copy is edited here. */
const LEARN_USAGE =
  "  usage: zemory gates learn <part> \"<missed request>\" [--keyword \"<pattern>\"] [--dry-run]\n" +
  "         zemory gates learn <part> --act \"<missed command>\" [--keyword \"<pattern>\"] [--dry-run]\n" +
  "         zemory gates learn <part> --file <path> \"<what was written>\" [--keyword \"<pattern>\"]   (the call is an Edit of that file)\n" +
  "         add --pass to record a case the door must let through (an action door needs both kinds of example)\n" +
  "  <part>: a law or skill of HS by folder (Rule_Keys_07_ScopeOnly), id (Rule_7) or host name (rule-gate)";

/**
 * `zemory gates learn` — a door that missed learns the case in one step (docs/gate-learn.ts): the sentence or call becomes a
 * block example on HS, a keyword widens the pattern when needed, every example of the part is proved, the sets are
 * assembled and the part is committed with them.
 */
function cmdGatesLearn(args: string[]): void {
  const opts: { ref?: string; text?: string; act: boolean; keyword?: string; file?: string; pass: boolean; dryRun: boolean; noCommit: boolean } = { act: false, pass: false, dryRun: false, noCommit: false };
  const rest: string[] = [];
  for (let i = 0; i < args.length; i++) {
    const a = args[i];
    if (a === "--act") opts.act = true;
    else if (a === "--keyword") opts.keyword = args[++i];
    else if (a === "--file") opts.file = args[++i];
    else if (a === "--pass") opts.pass = true;
    else if (a === "--dry-run") opts.dryRun = true;
    else if (a === "--no-commit") opts.noCommit = true;
    else if (a.startsWith("--")) { console.log(`zemory gates learn: unknown flag ${a} - nothing was written.\n${LEARN_USAGE}`); process.exitCode = 1; return; }
    else rest.push(a);
  }
  [opts.ref, opts.text] = rest;
  if (!opts.ref || !opts.text || rest.length > 2 || (args.includes("--keyword") && !opts.keyword)) {
    console.log(LEARN_USAGE);
    process.exitCode = 1;
    return;
  }
  const learn = { ref: opts.ref, text: opts.text, act: opts.act || Boolean(opts.file), keyword: opts.keyword, file: opts.file, pass: opts.pass, dryRun: opts.dryRun, noCommit: opts.noCommit };
  const r = !opts.dryRun && needsReview(opts.ref) ? learnInWork(learn) : learnGate(learn);
  console.log(`zemory gates learn — ${r.part ?? opts.ref}: ${r.ok ? "learned" : "nothing learned"}`);
  for (const l of r.lines) console.log(`  ${r.ok ? "✓" : "·"} ${l}`);
  if (!r.ok) process.exitCode = r.proposals ? 2 : 1;
}

export function cmdImpact(args: string[]): void {
  const [ref, ...rest] = args;
  if (!ref || rest.length) {
    console.log("  usage: zemory impact <part>   (folder Skill_PBI_Mix · Rule_Gate_83_HarnessFromStore · id Rule_83 · law number 83)");
    process.exitCode = 1;
    return;
  }
  const repos = listKnownProjects().filter((p) => existsSync(p.local)).map((p) => ({ name: p.name, root: p.local, agent: harnessPathsAt(p.local).agent }));
  const r = partImpact(ref, repos);
  if (!r.part) {
    console.log(`zemory impact: no store part answers to "${ref}"`);
    process.exitCode = 1;
    return;
  }
  const carry = r.repos.filter((x) => x.state !== "absent");
  console.log(`zemory impact ${r.part.folder} — carried by ${carry.length} of ${r.repos.length} folder-harness repo(s)`);
  for (const x of r.repos) console.log(`  ${x.state.padEnd(7)} ${x.name}${x.folder && x.folder !== r.part.folder ? `  (as ${x.folder})` : ""}`);
  // Rule_Gate_86_LawLayersAgree: the layers tied to this part are checked with it
  const links = partLinks(leafOf(r.part.folder));
  if (links.to.length || links.from.length) {
    console.log("  tied to it (check these with the change):");
    for (const l of links.to) console.log(`    → ${l.kind.padEnd(10)} ${l.name}`);
    for (const l of links.from) console.log(`    ← ${l.kind.padEnd(10)} ${l.name}`);
  }
  if (r.repos.some((x) => x.state === "edited")) {
    console.log("  edited = the repo changed its copy: bring that change up first, or the repo proposes a part of its own");
    process.exitCode = 1;
  }
}

/**
 * `zemory store assemble` - rebuild every set folder (docs_template/NN_*) from HS. A repo that changes a part on HS runs
 * it, then commits the part together with the sets it changed: a part edited without the sets leaves every set behind
 * HS, and the gate's "every set folder is up to date with the store" goes red for the next person (2026-10-22: twice in
 * one day, a slot and a skill written by two repos).
 */
export function cmdStore(args: string[]): void {
  const [sub, ...rest] = args;
  if (sub !== "assemble" || rest.length) {
    console.log("  usage: zemory store assemble   (rebuild every set folder from HS, then commit the part with the sets)");
    process.exitCode = 1;
    return;
  }
  // HS is copied into every repo: a private name in a part is refused here, the step every edit of HS goes through
  const leak = privateNameHits().hits;
  if (leak.length) {
    console.log(`zemory store assemble — HS carries a private name on ${leak.length} line(s); nothing was assembled. Replace each with a generic name:`);
    for (const h of leak.slice(0, 20)) console.log(`  ✗ ${h}`);
    if (leak.length > 20) console.log(`  … and ${leak.length - 20} more`);
    process.exitCode = 1;
    return;
  }
  // 05/12 (the person): a law or skill whose gate is missing or whose examples fail never reaches a set, and so no repo syncs it
  const gates = gateExampleFindings();
  if (gates.length) {
    console.log(`zemory store assemble — ${gates.length} gate finding(s) on HS; nothing was assembled. Give each law its gate and passing examples:`);
    for (const g of gates.slice(0, 20)) console.log(`  ✗ ${g}`);
    process.exitCode = 1;
    return;
  }
  const changed: string[] = [];
  const failed: string[] = [];
  for (const kit of readKits()) {
    const r = assembleSet(kit);
    if ("error" in r) failed.push(`${kit.name}: ${r.error}`);
    else if (r.written.length || r.skillsBlock === "written" || r.ownAdded.length) changed.push(`${kit.name} (${r.written.length} part(s))`);
  }
  console.log(`zemory store assemble — ${changed.length ? `rebuilt: ${changed.join(" · ")}` : "every set already matches HS"}`);
  for (const f of failed) console.log(`  ✗ ${f}`);
  if (failed.length) process.exitCode = 1;
}
