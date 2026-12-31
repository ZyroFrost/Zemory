// `zemory conform` — SCORES ADHERENCE TO THE STANDARD: compares *the DECLARED standard* with *what is really in the repo*,
// producing a SHORT DRIFT TABLE. Deterministic, 0 tokens, 0 LLM.
//
// Why it exists (user settled 2026-07-26): the agent is always in the loop (building new repos, maintenance)
// — rules LIGHTEN the agent's load, they do NOT exclude it. But measured for real: loading the whole graph into
// context costs **~56,000 tokens**, only 4.8× cheaper than reading the whole repo ⇒ having the agent "read the graph to check"
// burns quota. So the MACHINE scores first (free), the agent only reads the drift table (~a few hundred tokens)
// and then judges the semantic part the machine cannot understand.
//
// Boundary with `validate`: `validate` asks "is the harness doc set in the right shape"
// (broken links · changelog length · folder tiers). `conform` asks "do CODE + DOCS follow the declared
// standard". Two different jobs ⇒ two commands (02_RULES: each thing does exactly one job).
//
// Does NOT report what is already CORRECT: a slot declared but unused by the repo is NORMAL — the standard says plainly
// "INDEX = a dictionary of names, NOT a checklist to create; a typical app has only 4–10 slots
// present". Reporting it as an error is reading the standard backwards.
import { skillSources } from "./skill-sources.js";
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { createRequire } from "node:module";
import { basename, dirname, join, relative } from "node:path";
import { harnessPathsAt, readMarker } from "../core/config.js";
import { isSqlFile, sourceNodes } from "../memory/graph/graph.js";
import { buildStandardGraph } from "../memory/graph/graph-standard.js";
import { declaredSlots, exemptDirReason, extraDirOk, SLOT_ROLES } from "./structure-tree.js";
import { bodyOf, consFindings, folderCoreFiles, isFolderHarness, isRetired, leafOf, listParts, listStructures, shelfDir, skillsIndexOf, SLOT_LAYER, skillsWithoutPrompt, slotGateFailures, structureSlots, withReadOnlyPass } from "./store.js";
import { coreReinjectCap } from "./rule-core.js";
import { wiredHooks } from "./hook-wiring.js";
import { precommitState } from "./guard-gen.js";
import { editedHarnessCopies } from "./law-sync.js";
import { lawLinkFindings } from "./law-links.js";
import { consColumn, frameShapeFindings, ownSkillFindings } from "./cons-read.js";
import { regionLinkFindings } from "./region-links.js";
import { viName, viPartName } from "./vi-name-judge.js";
import { LEDGER, SHELF } from "./harness-names.js";
import {
  binLauncherFindings, caseHeaderFindings, gitRemoteFindings, caseIndexFindings, deadFlagFindings, ledgerDuplicateHeadings, ledgerTitleFindings,
  ownTextFiles, readText, withTextCache, reportsIndexFindings, RETIRED_HARNESS_NAMES, retiredNameFindings, sharedSlotFindings, supersededFactFindings, vmDeployIgnoredFindings, vmTaskDataFindings,
} from "./case-checks.js";
import { stateDirOf } from "./guard-gen.js";

export interface ConformItem {
  /** check code, stable so CI can rely on it */
  check: string;
  /** `blocking` = real drift from the standard, gate red · `advisory` = worth a look, does not block */
  level: "blocking" | "advisory";
  title: string;
  /** a few representative examples — DELIBERATELY not printing all, the table must be SHORT to be cheap in tokens */
  samples: string[];
  /** every finding, for the off-standard block `zemory sync` writes into the repo's TODO (the repo fixes from it, no re-run) */
  all?: string[];
  count: number;
  /** where to fix — the agent reads it and knows the way, no guessing */
  fix: string;
}

export interface ConformReport {
  root: string;
  items: ConformItem[];
  stats: { files: number; slotsUsed: number; slotsDeclared: number; hpDieu: number; skills: number };
  ok: boolean;
}

const SAMPLE_CAP = 6;

// Through the pass's text cache: the control-char scan read again every file ownTextFiles had just read (measured 30/11 on
// an app repo: 20 s of a 76 s conform).
function read(root: string, rel: string): string | null {
  return readText(join(root, rel));
}

/** Score how closely a project follows the standard. Pure read — changes nothing. */
/** Drop a trailing `/` + normalise `\` → `/` so a declared path and a real path do not differ by form. */
function normDir(d: string): string {
  return d.replace(/\\/g, "/").replace(/^\.\//, "").replace(/\/+$/, "");
}

export interface ForeignLayout {
  /** slot (zemory dictionary) → REAL path in the repo. */
  slots: Record<string, string>;
  /** Repo folders the dictionary does not have — valid, but they must be DECLARED. */
  extra: string[];
  /** ADAPT v2 · N7 — ADDED to the default ignore set. The place for a repo to declare once what
   *  belongs to it that the harness need not inspect (e.g. `docs/` owned by a team). */
  ignore: string[];
}

/**
 * Read the ADAPT system declaration from `docs/.harness.json`, or `null` if the repo is not in this system.
 *
 * DELIBERATELY strict: only accepts when `layout === "foreign"` AND there is at least one declaration. Missing ⇒ returns `null`
 * ⇒ falls back to the standard gate (requires slots), rather than silently skipping. A mistyped `.harness.json` file
 * must not be allowed to disable the gate — that is exactly the false-green this system exists to avoid.
 */
export function foreignLayout(root: string): ForeignLayout | null {
  try {
    // ADAPT v2 · N5 — the marker by LADDER (readMarker: one reader, BOM already stripped), not
    // a hard path. Reading `docs/.harness.json` hard as the previous build did had an ironic effect:
    // a repo putting its harness in `harness/` (correct per the ADAPT rule) made this function return null ⇒ the ADAPT
    // system disabled itself ⇒ the repo got inspected with the standard APP gate.
    const marker = readMarker(root);
    if (!marker) return null;
    const j = marker.data as {
      layout?: unknown;
      slots?: unknown;
      extra?: unknown;
      ignore?: unknown;
    };
    // `"adapt"` is the v2 name of the same system; `"foreign"` is kept as an alias so old markers run unchanged.
    if (j.layout !== "foreign" && j.layout !== "adapt") return null;
    const slots: Record<string, string> = {};
    if (j.slots && typeof j.slots === "object") {
      for (const [k, v] of Object.entries(j.slots as Record<string, unknown>)) if (typeof v === "string" && v.trim()) slots[k] = v.trim();
    }
    const extra = Array.isArray(j.extra) ? j.extra.filter((x): x is string => typeof x === "string" && Boolean(x.trim())).map((x) => x.trim()) : [];
    const ignore = Array.isArray(j.ignore) ? j.ignore.filter((x): x is string => typeof x === "string" && Boolean(x.trim())).map((x) => x.trim()) : [];
    if (!Object.keys(slots).length && !extra.length) return null; // empty declaration = repo not yet adopted
    return { slots, extra, ignore };
  } catch {
    return null;
  }
}

/**
 * What the repo's rules find wrong in it by their own check: a rule whose `hook.cjs` exports `conform(root)` returns the
 * findings as strings (empty = the repo holds). A retired rule is skipped; a hook that throws or returns something else
 * finds nothing (fail-open, as a hook). Each finding is named after the rule's folder.
 */
export function ruleConformFindings(root: string, agentDir: string): string[] {
  const out: string[] = [];
  const req = createRequire(import.meta.url);
  for (const p of listParts(agentDir, SHELF.rules)) {
    if (isRetired(p)) continue;
    const hook = join(p.dir, "hook.cjs");
    if (!existsSync(hook)) continue;
    try {
      const mod = req(hook) as { conform?: unknown };
      if (typeof mod.conform !== "function") continue;
      const found = (mod.conform as (r: string) => unknown)(root);
      if (!Array.isArray(found)) continue;
      for (const f of found) if (typeof f === "string" && f.trim()) out.push(`${basename(p.dir)}: ${f}`);
    } catch {
      /* a hook that fails finds nothing */
    }
  }
  return out;
}

export function conform(root: string): ConformReport {
  // conform writes nothing, so HS is read once per run too: findKit/listParts reread it per region repo and per check, and
  // through a Docker mount that was most of the run (profiled 2026-11-02 on DW: 66 s listParts + 36 s readKits of 104 s).
  return withTextCache(() => withReadOnlyPass(() => conformRun(root)));
}

function conformRun(root: string): ConformReport {
  // Paths and slots only: conform never reads the import/symbol layer, and opening every source file is what made it
  // ~8x slower through a Docker mount (plan/30 §3f, 2026-11-02).
  // SQL files are nodes of the code graph since plan/13 §10 (2026-12-02) and stay out of conform on purpose, as the extended
  // languages do below: conform judges where ts/js/py code sits, and reading SQL folders too would turn red a repo that was
  // green the day before (a data-warehouse repo keeps 254 .sql files in four folders). Judging where SQL sits is a decision
  // of its own, not a side effect of the graph reading it.
  const files = sourceNodes(root).filter((n) => !isSqlFile(n.id));
  const std = buildStandardGraph(
    root,
    files.map((n) => ({ id: n.id, slot: n.slot })),
  );
  const slotNames = new Set(Object.keys(SLOT_ROLES));
  const items: ConformItem[] = [];
  const push = (
    check: string,
    level: ConformItem["level"],
    title: string,
    all: string[],
    fix: string,
  ): void => {
    if (!all.length) return;
    items.push({ check, level, title, samples: all.slice(0, SAMPLE_CAP), all, count: all.length, fix });
  };

  // ① A file in a folder that matches NO slot of the dictionary ⇒ real drift from the standard.
  //    SIX EXEMPTIONS — all things the STANDARD ALLOWS, reporting them is a false report (exposed by a trial run
  //    on 3 other repos + the PBI repo report of 2026-08-20; when a checker cries wolf, next time nobody
  //    reads it any more):
  //    · the repo root — "Tools force root: EVERY tool config read from root = LEAVE IT ALONE" (03 §5)
  //    · `backend` · `frontend` · `docs` — the 4 mandatory ROLES, not slots
  //    · `NN_<name>` — numbered folders of the non-app system (`tasks/NN_` · `pipelines/NN_` · `data/NN_`)
  //      are a DECLARED convention, not drift
  //    · `docs_template/**` — a TEMPLATE is goods shipped out, not live code of this repo;
  //      its insides follow the TARGET PROJECT'S STANDARD (the Cowork set carrying its own `.py` self-check scripts is
  //      an intentional design, 2026-07-29). Inspecting a template's insides with the ruler of the repo CONTAINING it
  //      is using the wrong ruler.
  //    · NON-APP profile: children of `tasks/` · `pipelines/` · `data/` have FREE names — the non-app standard
  //      declares them itself in THREE places (`tasks/<case>/` · `pipelines/<domain>/` · `data/<case>/`, legacy
  //      UNNUMBERED ones coexisting). Measured 2026-08-20: `pipelines/excel_loader/` was blocked as
  //      blocking while the doc allows it — the machine only exempted the `NN_` prefix. ONLY non-app: the APP
  //      standard says the opposite ("inside a domain use only slots from the SAME dictionary"), exempting the whole
  //      subdir family on the app side would open a hole.
  //    · `ignore` in the marker — previously ONLY the `layout:"foreign"` branch read it, a standard repo
  //      had no way to declare an exemption; now it applies to the standard branch too.
  // the folders conform does not judge, one source with the folder tree (structure-tree.ts)
  const exemptWhy = exemptDirReason(root);
  const exempt = (dir: string): boolean => exemptWhy(dir) !== null;
  // ①bis — the ADAPT SYSTEM (`layout: "foreign"`): a repo with its OWN structure that must NOT be reshaped (third-party
  // repos, team repos, repos with CI/imports hard-locked to folder names). Here the question CHANGES:
  // not "is it the right standard slot" but **"is it the right DECLARED version"**.
  //
  // Why a gate is still needed: if the standard bent to whatever it sees, `conform` would become
  // circular — "the repo complies with exactly what the repo is", always green, guarding zero. So the
  // mapping must be APPROVED BY A PERSON and then LOCKED into `.harness.json`, and from then on the gate compares **reality with the
  // locked version**. A new folder appears that nobody declared ⇒ RED. A declared path that does not exist ⇒ RED.
  const fh = foreignLayout(root);
  if (fh) {
    const declared = new Set([...Object.values(fh.slots), ...fh.extra].map(normDir));
    const tops = [...new Set(files.filter((n) => n.dir).map((n) => n.dir.split("/")[0]))].filter((d) => d && !exempt(d)).sort();
    // ADAPT v2 · N7 — THE DECLARATION BURDEN MUST NOT CRUSH THE REPO.
    //
    // The previous build required declaring EVERY top-level folder and blocked (blocking) if one was missing. Measured on a real repo:
    // 4 blocks for `.claude` · `.github` · `data` · `secrets` — NONE of them real drift.
    // Measured on 23 large repos: 6–31 top-level folders (median ~13), and 22/23 carry at least one
    // dot-entry at the root. So the old rule made people declare dozens of entries and then went red again every time
    // one more appeared — and when a gate cries wolf, next time nobody reads it any more (exactly lesson ①).
    //
    // Now split into two levels: a folder CONTAINING CODE that is not declared ⇒ still blocks (this is the real drift,
    // and keeping it means the gate can still fire); the rest ⇒ advisory. `ignore` in the marker adds
    // to this list, so the repo declares once for its own things (e.g. a team's `docs/`).
    const IGNORED_TOPS = new Set([
      "node_modules", "dist", "build", "out", "coverage", "vendor", "third_party", "external",
      "__pycache__", ".pytest_cache", ".ruff_cache", ".venv", "venv", "target",
      "data", "attic", "secrets", "tmp", "temp", "logs",
    ]);
    const ignored = (d: string): boolean =>
      d.startsWith(".") || IGNORED_TOPS.has(d) || fh.ignore.some((i) => normDir(i) === normDir(d));
    // "Contains code" = the code-graph has indexed at least one SOURCE file in it. A folder with only `.md`
    // (e.g. `notes/`) is not structural drift ⇒ not worth blocking anyone.
    const hasCode = new Set(files.filter((n) => n.dir).map((n) => n.dir.split("/")[0]));
    const undeclared = tops.filter((d) => !declared.has(normDir(d)) && !ignored(d));
    push(
      "foreign-undeclared-dir",
      "blocking",
      "A top-level folder HOLDING CODE is not declared in .harness.json (did the root structure change?)",
      undeclared.filter((d) => hasCode.has(d)),
      "run the skill `adopt` to read the tree again, then update `slots`/`extra` + 03_STRUCTURE §3 — do NOT loosen the table just to turn it green",
    );
    push(
      "foreign-undeclared-dir-advisory",
      "advisory",
      "A top-level folder is not declared (it holds no code: worth a look, NOT blocking)",
      undeclared.filter((d) => !hasCode.has(d)),
      "declare it in `extra` when it belongs to the repo, or add it to `ignore` in .harness.json",
    );
    push(
      "foreign-missing-dir",
      "blocking",
      "A path declared in .harness.json does NOT exist",
      [...declared].filter((d) => !existsSync(join(root, d))),
      "the mapping is out of date — run the skill `adopt` to read the real tree again",
    );
  } else {
    // `noImportLayer` = files of EXTENDED languages (bash/java/go/rust…), just accepted into the graph
    // 2026-08-21. DELIBERATELY excluded from this scoring: opening `SRC_EXT` for the graph while letting it spread to the
    // BLOCKING gate changes conform's behaviour out of scope — measured the same day: a `devops/` folder holding only
    // `deploy.sh` suddenly became off-standard, i.e. every repo pulling the new build could turn RED SUDDENLY in
    // places that were green yesterday. A falsely red gate = an ignored gate (rule 7). If conform should inspect extended
    // languages too, that is a SEPARATE DECISION of the user (proposal recorded in `05_TODO`), not a silent
    // side effect of a graph build.
    // Slots the repo DECLARES itself in `03_STRUCTURE §3` (constitution article 3 file-wins · constitution article 13: declare into the standard
    // and the machine honours it) + two standard conventions (python `backend/<pkg>/` · `api/vN`). Before, off-standard
    // only looked up the hard `SLOT_ROLES` ⇒ falsely reported declared concerns (measured 2026-08-14 on music_video_flow: 16
    // blocking entries for `backend/app` · `api/v1` · `schemas` · `workspaces/*` — none truly drifted,
    // the tool said "add the slot to the standard if it is a real concern" and then ignored exactly that). `extraDirOk`
    // does NOT loosen the gate: a meaningless dir name NOT declared (not a pkg-root/api-version) still falls in here.
    const declared = declaredSlots(root);
    const offDirs = [
      ...new Set(
        files
          .filter((n) => !n.slot && n.dir && !n.noImportLayer && !exempt(n.dir) && !extraDirOk(n.dir, root, declared))
          .map((n) => n.dir),
      ),
    ].sort();
    push(
      "off-standard-dir",
      "blocking",
      "A folder holding code matches NO slot of the standard",
      offDirs,
      "rename it to its slot (03_STRUCTURE §3) OR add a slot to the standard when it is a real concern",
    );
  }

  // ② Harness missing a required file.
  //
  // ADAPT v2 · N2 — paths taken from the MARKER, not constants. The previous build hard-coded
  // `docs/agent/01..06` + `docs/plan/00_overview.md`, so a repo putting its harness in `harness/agent`
  // (with ALL 6 files) was still reported MISSING all 7 — the gate looked where nobody told it to look.
  // Measured on a real repo before the patch: exactly 7 false reports, while the files sat complete in `harness/`.
  const hp = harnessPathsAt(root);
  // Folder harness (plan/28 §0c · §0q): the law and structure shelves are assembled folders; the files a repo owns are the
  // two INDEX files and the two ledgers (the constitution is the Cons.md of each frame — checked below).
  const folder = isFolderHarness(hp.agent);
  const need = [
    ...hp.entries,
    ...(folder
      ? [join(shelfDir(hp.agent, SHELF.structure), "INDEX.md"), skillsIndexOf(hp.agent), hp.todo, hp.changes]
      : [...["01_CONSTITUTION", "02_RULES", "03_STRUCTURE", "04_SKILLS"].map((f) => join(hp.agent, `${f}.md`)), hp.todo, hp.changes]),
    join(hp.plan, "00_overview.md"),
  ];
  // Two entry doors at the root: only ONE is needed for the harness to load (AGENTS.md is the cross-vendor standard,
  // CLAUDE.md exists because Claude Code only reads that name). Requiring both is requiring too much.
  const entryOk = hp.entries.some((e) => existsSync(e));
  push(
    "harness-missing",
    "blocking",
    "A required harness file is missing",
    need
      .filter((f) => !existsSync(f))
      .filter((f) => !(entryOk && hp.entries.includes(f)))
      .map((f) => relative(root, f).replace(/\\/g, "/")),
    "run `zemory sync` to fill the gap from the template (files already there are not overwritten)",
  );

  // ②ter — Folder harness shape (plan/28 §0q, user 2026-10-18): the harness folder holds exactly the shelves and the
  // two ledgers; the archive lives beside it (`docs/archive/`, read by search only), and the old hook folder is gone —
  // hooks live in the rule that owns them. Before this, a loose `archive/` and a leftover `docs/hooks/guard.cjs` passed
  // conform on four reshaped repos and only the user's eye caught them.
  if (folder) {
    const allowed = new Set<string>([SHELF.rules.split("/")[0], SHELF.structure, SHELF.skills, LEDGER.todo, LEDGER.changes]);
    const stray = readdirSync(hp.agent).filter((n) => !allowed.has(n)).map((n) => `${relative(root, join(hp.agent, n)).replace(/\\/g, "/")}`);
    const oldHooks = join(dirname(hp.agent), "hooks");
    if (existsSync(oldHooks)) stray.push(`${relative(root, oldHooks).replace(/\\/g, "/")}/ (hooks live in the rule that owns them)`);
    push("harness-layout", "blocking", "Harness folder holds something outside its shelves and ledgers", stray,
      "run `zemory sync --standard --apply` (moves the archive to docs/archive, removes the old hook forwarder); anything else: move it out by hand");
  }

  // ②quinquies — A hook command in .claude/settings.json whose file is gone: the host runs it, it fails, and a failing hook
  // is let through — the gate stopped without a word (a department's mail gate, 2026-10-18). Any harness.
  {
    const dead = wiredHooks(root).filter((h) => h.file && !existsSync(join(root, h.file))).map((h) => `${h.event}: ${h.command}`);
    // git's pre-commit too: one calling a precommit-guard.cjs the move took away refuses EVERY commit (nine repos, 2026-10-18)
    if (precommitState(root) === "dead") dead.push("git pre-commit: calls a precommit-guard.cjs that is gone");
    push("hook-command-dead", "blocking", "A hook command (.claude/settings.json or git pre-commit) runs a file that does not exist", dead,
      "restore the file, or drop the command if a rule of the set does the job now (`zemory sync --standard --apply` rewrites the tool's own pre-commit)");
  }

  // ②septies — plan/29 §14b: the repo's role comes from its template; its one owner and the services it uses are checked
  // against the roles of the templates on both ends. A repo named whose template is not assembled yet is named (advisory).
  {
    const r = regionLinkFindings(root);
    push("region-links", "blocking", "The marker's owner / uses do not match the roles of the templates", r.wrong,
      "fix the marker: the owner rule of the template; an owner whose template manages this one; each uses.<kind> points at a repo whose template provides it");
    push("region-pending", "advisory", "A repo named in the marker is assembled from no template yet", r.pending,
      "checked once that repo is assembled (its own set)");
  }

  // ②sexies — Rule_Gate_83_HarnessFromStore (user 2026-10-18): a repo uses the harness, it does not own it — a part changes in
  // the zemory store and is synced down; a copy edited here splits the one part into many.
  push("harness-edited-here", "blocking", "A part of the harness (law · slot · skill) was edited in this repo, not in the zemory store", editedHarnessCopies(hp.agent),
    "send the change to the zemory session: it runs `zemory impact <part>`, puts it in the store and syncs down; what only fits this repo becomes its own part, written by zemory once the user agrees");

  // ②septies — Rule_Gate_86_LawLayersAgree (plan/29 §6): every name under a law's `## Links` or a skill's `## Implements`
  // is a living part, and an "Implements" line is answered from the other side when both parts are in the repo.
  if (folder) {
    push("law-links", "blocking", "A link between law, frame and skill points at nothing or is one-sided", lawLinkFindings(hp.agent),
      "name a living part; a law that says a skill implements it is listed under that skill's ## Implements, and the other way round - in the store, then sync");
  }

  // ②octies — plan/29 §13b · §15: the shape of a frame is HS's, the repo fills it; and a value the guard now reads from the
  // written Cons.md has one home there, not a second copy in the marker.
  if (folder) {
    push("own-skill-shape", "blocking", "A skill of the repo's own does not follow the frame Skill_Frame_Own", ownSkillFindings(hp.agent),
      "keep exactly the frame's sections, fill every one, give the header type: and description:; a section the frame lacks is proposed to HS");
    push("cons-frame-shape", "blocking", "A constitution frame's section is missing from the Cons.md the repo wrote", frameShapeFindings(hp.agent),
      "sync puts the missing section in with the template text; fill it (the frame's sections are never removed or renamed)");
    const m = (readMarker(root)?.data ?? {}) as { allowedSqlServers?: unknown; secretNames?: unknown };
    const moved: string[] = [];
    if (Array.isArray(m.allowedSqlServers) && m.allowedSqlServers.length && consColumn(hp.agent, "Cons_Gate_10_ReadOnlySources", "Server").length) {
      moved.push("allowedSqlServers → Cons_Gate_10_ReadOnlySources › Server");
    }
    if (Array.isArray(m.secretNames) && m.secretNames.length && consColumn(hp.agent, "Cons_Gate_14_Access", "File").length) {
      moved.push("secretNames → Cons_Gate_14_Access › File");
    }
    push("marker-key-in-cons", "blocking", "A marker key whose values now live in the constitution (two copies drift)", moved,
      "move any value still only in the marker into the Cons.md table, then drop the key from docs/.harness.json and run `zemory hook guard`");
  }

  // ②quater — The laws no hook holds are read before the first action and put back after a compaction (folderCoreFiles).
  // Past the put-back cap the text is cut: name the biggest files, so the repo knows what to give a hook or trim.
  if (folder) {
    const sized = folderCoreFiles(hp.agent).map((f) => ({ f, n: bodyOf(readFileSync(f, "utf8")).trim().length }));
    const total = sized.reduce((s, x) => s + x.n, 0);
    const cap = coreReinjectCap(root);
    push("core-size", "advisory", `Laws without a hook come to ${total} characters, over the ${cap} put back after a compaction`,
      total > cap ? sized.sort((a, b) => b.n - a.n).map((x) => `${relative(root, x.f).replace(/\\/g, "/")} (${x.n})`) : [],
      "give a law a hook (it leaves the forced list) or trim it; an own article that repeats a common rule goes; or raise coreReinjectCap in docs/.harness.json");
  }

  // ②bis — Folder harness: every slot carries its own check in gate.json › conform (files that must exist, text a file
  // must contain). One finding per broken requirement, named after the slot.
  if (folder) {
    const broken: string[] = [];
    for (const p of listParts(hp.agent, SHELF.structure)) {
      const r = slotGateFailures(root, p.dir);
      for (const why of r) broken.push(`${p.id} ${p.name}: ${why}`);
    }
    push("slot-gate", "blocking", "A slot does not pass the check declared in its gate.json", broken, "bring the repo in line with the slot (see that slot's own file)");
    // ②bis-b — a rule whose hook.cjs also exports `conform(root)` judges the repo as it stands, not only the call it catches
    // (Rule_Gate_76_DeployChecksFrame: a deploy whose browser check loads too few of the frame's rule files).
    push("rule-conform", "advisory", "A rule's own check finds the repo off it", ruleConformFindings(root, hp.agent),
      "fix the repo as the finding says (the rule's header names the way); the rule's hook blocks the same thing when it runs");
    // The constitution (plan/28 §0q): every assembled frame must have its Cons.md written for this repo, or marked n/a.
    push("cons-unwritten", "blocking", "Constitution frame not written for this repo", consFindings(hp.agent),
      "write Cons.md from the frame's template for this product, or set status: n/a with the reason");
    // The two layers (plan/28 §0o): every slot sits in the inner layer, and the repo's structure names only slots it has.
    const slots = listParts(hp.agent, SHELF.structure);
    const flat = slots.filter((p) => !p.folder.startsWith(SLOT_LAYER + "/")).map((p) => `${SHELF.structure}/${p.folder}`);
    push("slot-layer", "blocking", "Slot outside the inner layer", flat, `move it into ${SHELF.structure}/${SLOT_LAYER}/ (\`zemory sync --standard\` moves assembled ones)`);
    const dangling: string[] = [];
    for (const s of listStructures(hp.agent)) for (const m of structureSlots(s, slots).missing) dangling.push(`${s.folder} → ${m}`);
    push("structure-slot", "blocking", "Structure names a slot the repo does not have", dangling, "assemble the slot (`zemory sync --standard`) or drop it from structure.json");
    // Rule 30 for names the TOOL wrote (the migration names a repo's own parts from their Vietnamese titles): no hook sees
    // those writes, so the names are judged here, with the same judge the hook runs.
    const viParts: string[] = [];
    for (const shelf of [SHELF.rules, SHELF.constitution, SHELF.structure] as const) {
      for (const p of listParts(hp.agent, shelf)) {
        const vi = viName(leafOf(p.folder)) ?? viPartName(leafOf(p.folder));
        if (vi) viParts.push(`${shelf}/${p.folder} (${vi})`);
        // a law's or an article's header name: is the kebab of its folder's name component (done-means-run ↔ DoneMeansRun);
        // a folder renamed into English kept its old Vietnamese slug there in five repos (2026-10-19). Slots name a real
        // file (package.json · .gitignore), so they are not held to it.
        if (shelf !== SHELF.structure) {
          const comp = leafOf(p.folder).split("_").pop() ?? "";
          const want = comp.replace(/([a-z0-9])([A-Z])/g, "$1-$2").replace(/([A-Z]+)([A-Z][a-z])/g, "$1-$2")
            .replace(/([A-Za-z])([0-9])/g, "$1-$2").toLowerCase();
          if (p.name && p.name !== want && p.name !== comp && p.name !== leafOf(p.folder)) viParts.push(`${shelf}/${p.folder} name: ${p.name} (want ${want})`);
        }
      }
    }
    push("part-name-vi", "blocking", "Part name reads as Vietnamese without marks, or its header name: is not its folder's name (rule 30: names are English)", viParts,
      "rename the name component of the folder in English, keep the code and the number; set name: to the kebab of that component (keep id/aka)");
  }

  // ②nonies — A repo of cases and tasks (2026-10-19, Dept_FIN · Dept_PPL): after a reshape every gate was green and a hand
  // check still found these. Each reads files only; a repo without the folder in question gets nothing.
  push("case-index", "blocking", "content/README.md does not match tasks/ (a case missing, a row with no case, a status the spec contradicts)",
    caseIndexFindings(root), "one row per tasks/<case>/, linked to its spec.md; the status cell says closed exactly when the spec's status: is done/closed");
  push("case-header", "blocking", "A spec.md front block lacks status/cadence, its cadence differs from the task name, or a periodic task has no direction",
    caseHeaderFindings(root), "front block: status: open|closed|retired (done → closed) · cadence: as in <DEPT>_<Cadence>_<Name> · direction: in|out for Daily/Weekly/Monthly/Quarterly");
  push("vm-task-local-data", "blocking", "A task on the VM keeps files on the work PC (01_raw / 03_output may hold only _SharePoint.url and reference/, 02_processing nothing)",
    vmTaskDataFindings(root), "python scripts/move_outputs_to_vm.py (dry run) then --apply: results to SharePoint + VM, working data to the VM; the local copy goes once both are verified; a trial's drafts in 02_processing are deleted once looked at");
  push("vm-deploy-ignored", "blocking", "A file a VM task needs (vm_deploy.json files / needs) sits under a .stignore line - Syncthing never carries it to the VM",
    vmDeployIgnoredFindings(root), "move the file out of the ignored folder (and fix vm_deploy.json), or narrow the .stignore line so it no longer covers it");
  push("bin-launcher", "blocking", "A launcher in bin/ calls a repo path that is gone (a task renamed or retired, a script moved)", binLauncherFindings(root),
    "point the launcher at the task's current folder / the script's new place, or drop the launcher if its task is retired");
  push("shared-slot-case-file", "blocking", "A file in a shared slot (sources/ · config/ · queries/) belongs to one case", sharedSlotFindings(root),
    "move it into tasks/<case>/ and fix the reader's path; shared slots hold what two cases or more read");
  push("reports-index", "blocking", "A report folder in reports/ has no line in reports/README.md", reportsIndexFindings(root),
    "add a row for the folder (and drop a row that says it is not on disk yet)");
  push("ledger-title", "blocking", "A ledger's heading names another repo (the name before a rename)", ledgerTitleFindings(root),
    "start the heading with the repo's folder name");
  push("ledger-duplicate-heading", "advisory", "The same heading twice in the TODO ledger", ledgerDuplicateHeadings(root),
    "merge the two sections into one; drop an empty one");
  const ownText = ownTextFiles(root);
  push("retired-harness-name", "blocking", "Text names a harness file that no longer exists in a folder harness", retiredNameFindings(root, ownText),
    "point at the new home: " + Object.entries(RETIRED_HARNESS_NAMES).map(([k, v]) => `${k} → ${v}`).join(" · ") + " — a file the harness ships is fixed in the zemory store");
  const superseded = supersededFactFindings(root, ownText);
  push("superseded-fact", "blocking", "Text still states a fact of the region that changed (region values › superseded_facts)", superseded.blocking,
    "replace the old fact with the one after the arrow; a change of the region is added to superseded_facts once and every repo is told by sync");
  push("superseded-fact-history", "advisory", "Text names a fact of the region that changed — keep it where it tells history, replace it where it instructs",
    superseded.advisory, "a line that says how things are or what to do takes the fact after the arrow; a line about what happened then stays");
  push("git-remote-on-backup-repo", "blocking", "A repo whose git is its local backup (template role git: local) has a remote", gitRemoteFindings(root),
    "remove it (`git remote remove <name>`): this repo is never pushed; another machine gets it through zemory's backup and Syncthing");
  push("dead-flag", "advisory", "A used one-use flag left in the state folder (revoked, opens nothing)", deadFlagFindings(root, stateDirOf(root)),
    "delete the file; a flag is created anew for each approval");

  // ③ A constitution article NOT cited by any doc ⇒ the rule risks dying/being forgotten.
  //    Advisory: some articles really are foundations, nobody needs to mention them.
  const cited = new Set(std.edges.filter((e) => e.kind === "references").map((e) => e.to));
  const uncited = std.nodes
    .filter((n) => n.type === "hp_dieu" && !cited.has(n.id))
    .map((n) => n.label);
  push(
    "hp-uncited",
    "advisory",
    "A constitution article no document cites",
    uncited,
    "still in force: cite it from the plan or rule it concerns; out of date: propose the change of the constitution to the person",
  );

  // ④ The skill registry (04_SKILLS) drifts from the REAL skills.
  //    TWO shapes, because Phase 3 (2026-07-31) moved the playbooks out to `.claude/skills/`:
  //      · NEW  — one folder per skill; roster = table §2 of 04; cross-checked 3 ways
  //               (folder ↔ §2 ↔ AGENTS trigger table), because missing ONE place makes the skill an orphan:
  //               it exists but no session finds it, i.e. effort spent writing it with nobody using it.
  //      · OLD  — inline playbooks; roster = the "existing inline skills" line (Vietnamese heading); cross-checked against `##`.
  //    Both kept so projects not yet migrated are not falsely reported.
  // The list: `03_SKILLS/INDEX.md` in a folder harness (beside the sources it lists, plan/28 §0o), `04_SKILLS.md` before.
  const sk = read(root, relative(root, folder ? skillsIndexOf(hp.agent) : join(hp.agent, "04_SKILLS.md")).replace(/\\/g, "/"));
  const skillsDir = hp.skills;
  const onDisk = existsSync(skillsDir)
    ? readdirSync(skillsDir, { withFileTypes: true })
        .filter((e) => e.isDirectory() && existsSync(join(skillsDir, e.name, "SKILL.md")))
        .map((e) => e.name)
        .sort()
    : [];
  if (sk && onDisk.length) {
    // A row names the skill by its host folder: the machine block writes `| Skill_… | .claude/skills/<host>/ | from |`,
    // a row the repo writes by hand is `| <host>/ | … |`.
    const declared = [...new Set([
      ...[...sk.matchAll(/^\|\s*`([a-z0-9-]+)\/`\s*\|/gm)].map((m) => m[1]),
      ...[...sk.matchAll(/`\.claude\/skills\/([a-z0-9-]+)\/`/g)].map((m) => m[1]),
    ])];
    push(
      "skill-roster-drift",
      "blocking",
      "A skill declared in `04_SKILLS` §2 has NO `.claude/skills/<name>/SKILL.md`",
      declared.filter((d) => !onDisk.includes(d)),
      "create the skill, or drop its line from the register",
    );
    const own = skillSources(folder ? hp.agent : null, onDisk, read(root, "AGENTS.md") ?? "");
    push("skill-unregistered", "blocking", "A skill exists but is NOT declared in `04_SKILLS` §2 (an orphan)", own.sourced.filter((d) => !declared.includes(d)), "add a line to `04_SKILLS` §2");
    push("skill-no-source", "blocking", "A skill is met only in the copy the host loads (`.claude/skills/<name>/`), with no source in `03_SKILLS`", own.noSource,
      "move it to `docs/agent/03_SKILLS/Skill_Own_<Name>/` on the skill frame (a skill another maker wrote to `external/skills/`); `zemory sync` then writes its copy");
    push("skill-no-trigger", "advisory", "A skill has no row in the trigger table of `AGENTS.md` (it is called only when the host loads it by itself)", own.noTrigger,
      "add an 'open when …' row to the trigger table in `AGENTS.md`");
    // User 24/11: every skill reminds on the words of a request by itself. A set's skill that lacks it is fixed in HS and
    // reaches the repo by sync; a skill of the repo's own only its session can give words, so it lands in its TODO here.
    if (folder) {
      const fromSet = new Set(listParts(hp.agent, SHELF.skills).filter((p) => p.from).map((p) => String(p.meta.name ?? "") || p.folder));
      push(
        "skill-no-prompt",
        "advisory",
        "A skill of the repo's own has no reminder words (`gate.json › prompt`): a request that is exactly its work does not open it",
        skillsWithoutPrompt(skillsDir, hp.agent, null).filter((s) => !fromSet.has(s)),
        "add `prompt {kind, re, text}` to the skill's `gate.json` (model: an HS skill that has `prompt`), with a `block` case holding a request the person often types",
      );
    }
  } else if (sk) {
    const roster = sk.match(/\*\*Skill inline hiện có:\*\*(.+)/);
    if (roster) {
      const declared = [...roster[1].matchAll(/`([^`]+)`/g)].map((x) => x[1].trim());
      const heads = [...sk.matchAll(/^##\s+(.+?)\s*$/gm)].map((m) => m[1].trim());
      const missing = declared.filter(
        (d) => !heads.some((h) => h.toLowerCase().startsWith(d.toLowerCase())),
      );
      push(
        "skill-roster-drift",
        "blocking",
        "A skill named in the roster has NO `##` section",
        missing,
        "add a section for the skill, or drop its name from the roster line",
      );
    }
  }

  // ⑤ A slot folder EXISTS on disk but holds NO source file ⇒ breaks the rule
  //    "do NOT create empty folders" (03 §5).
  //    DELIBERATELY does NOT report "standard slot declared but unused by the repo": that is the CORRECT STATE —
  //    the standard says "INDEX = a dictionary of names, NOT a checklist to create; a typical app has only
  //    4–10 slots present". My first version reported 48 such entries: exactly the kind of noise that makes the
  //    reader lose trust in the report, and contradicts the very note at the top of this file.
  //    "Empty" = NO file at all (of any kind), not "no source file": `docs/`,
  //    `docs_template/05_app/agent/`, `backend/resources/` are full of `.md`/resources — reporting them as
  //    empty is plain wrong (the first version hit exactly this bug because it measured with code-graph nodes).
  const hasAnyFile = (rel: string, depth = 0): boolean => {
    if (depth > 4) return true; // too deep ⇒ treat as non-empty, better to miss than to falsely report
    let ents;
    try {
      ents = readdirSync(join(root, rel), { withFileTypes: true });
    } catch {
      return true;
    }
    for (const e of ents) {
      if (e.isFile()) return true;
      if (e.isDirectory() && hasAnyFile(rel ? `${rel}/${e.name}` : e.name, depth + 1)) return true;
    }
    return false;
  };
  const emptyDirs: string[] = [];
  const walk = (rel: string, depth: number): void => {
    if (depth > 4) return;
    let ents;
    try {
      ents = readdirSync(join(root, rel), { withFileTypes: true });
    } catch {
      return;
    }
    for (const e of ents) {
      if (!e.isDirectory()) continue;
      if (/^(node_modules|dist|build|coverage|\.|data|attic|external)/.test(e.name)) continue;
      const sub = rel ? `${rel}/${e.name}` : e.name;
      if (slotNames.has(e.name) && !hasAnyFile(sub)) emptyDirs.push(sub + "/");
      else walk(sub, depth + 1);
    }
  };
  walk("", 0);
  push(
    "empty-slot-dir",
    "advisory",
    "A slot folder exists but holds no source file (the standard creates NO empty folders)",
    emptyDirs.sort(),
    "delete the empty folder, or put a real file in it — a slot is created only WHEN there is a concern",
  );

  // ⑥ DANGLING REFERENCES — docs pointing at things that DO NOT EXIST. zemory's contradiction finder,
  //    100% deterministic: just set subtraction, no guessing, no LLM (constitution article 6).
  //    The common approach out there is to ask a model whether two statements clash;
  //    here the input IS ALREADY STRUCTURED (the declared standard) so comparing identifiers is enough and sure.
  //
  //    READ STRAIGHT FROM .md, NOT through graph-standard's edges: graph-standard `continue`s
  //    past every unresolvable reference BEFORE creating an edge, so inspecting edges
  //    forever yields 0 — a check that can never fire is worse than none, because it
  //    issues a "no contradiction" guarantee without ever having looked. (My first version was written
  //    exactly that way; caught when asked "what makes it red?" and no answer came.)
  //
  //    Why it blocks: an agent walking the graph that hits a dead end usually MAKES UP a destination
  //    instead of reporting it missing — a silent failure, far costlier than fixing a link.
  const dangling: string[] = [];
  //    Lists .md in place rather than borrowing graph-standard's helpers: they are internal
  //    functions there, and conform should not force graph-standard to widen its public surface.
  const listMd = (sub: string): string[] => {
    try {
      return readdirSync(join(root, sub)).filter((f) => f.endsWith(".md")).sort().map((f) => join(sub, f));
    } catch {
      return [];
    }
  };
  // Paths taken from the MARKER (N2). Hard-joining `docs/agent`·`docs/plan` here made the last three checks
  // (orphan skill · dangling-ref · control-char in docs) COMPLETELY BLIND on repos placing the harness
  // elsewhere — and when blind `conform` still prints "no drift", i.e. issues a guarantee for what it
  // never looked at. The same-day audit caught exactly this hole after the other parts were swept.
  const hpRel = (abs: string) => relative(root, abs).replace(/\\/g, "/");
  const mdFiles: string[] = [...listMd(hpRel(hp.agent)), ...listMd(hpRel(hp.plan))];
  //   (a) a `constitution article N` reference (written in Vietnamese in the docs) points at an article number not in 01_CONSTITUTION. This is exactly the kind
  //       of breakage that RENUMBERING the constitution once caused in this very repo.
  const dieuNums = new Set<string>();
  const consti = read(root, hpRel(join(hp.agent, "01_CONSTITUTION.md")));
  if (consti) {
    // ONLY scans from the "Articles" section (Vietnamese heading) onward: 01_CONSTITUTION has TWO numbered lists
    // (§Purpose and §Articles); scanning the whole file would spawn phantom article numbers.
    const body = consti.slice(consti.search(/^##\s*.*Điều khoản/m));
    for (const m of body.matchAll(/^(\d{1,2})\.\s/gm)) dieuNums.add(m[1]);
  }
  if (dieuNums.size) {
    for (const rel of mdFiles) {
      const txt = read(root, rel);
      if (!txt) continue;
      const seen = new Set<string>();
      for (const m of txt.matchAll(/điều\s+(\d{1,2})\b/gi)) {
        if (dieuNums.has(m[1]) || seen.has(m[1])) continue;
        seen.add(m[1]);
        dangling.push(`${rel} → "article ${m[1]}" (01_CONSTITUTION has only 1..${dieuNums.size})`);
      }
    }
  }
  //   (b) Internal markdown links to files not on disk.
  for (const rel of mdFiles) {
    const txt = read(root, rel);
    if (!txt) continue;
    for (const m of txt.matchAll(/\]\(([^)\s#]+\.md)(?:#[^)]*)?\)/g)) {
      const target = m[1];
      if (/^[a-z]+:\/\//i.test(target)) continue; // an outside link - not conform's job
      const abs = join(root, dirname(rel), target);
      if (!existsSync(abs)) dangling.push(`${rel} → ${target} (no such file)`);
    }
  }
  //   DELIBERATELY does NOT check "§4 routes into a slot outside the §3 dictionary". Tried it: 13 entries came out
  //   (`attic` `data` `dist` `external` `frontend` `logs` `secrets`…) and ALL of them were
  //   false reports — those are TIERS (§2), not slots (§3), §4 pointing at them is correct.
  //   The root is that `slotOf()` in graph-standard takes the last path segment and so calls everything
  //   a "slot"; that is graph-standard's business, not a drift of the repo.
  //   Recorded in 05_TODO. A lesson paid for twice: when a checker cries wolf, next time nobody
  //   reads it any more, and one noisy entry is enough to kill the whole table.
  push(
    "dangling-ref",
    "blocking",
    "Docs point at something that does not exist (an article renumbered · a file deleted · a slot outside the dictionary)",
    [...new Set(dangling)].sort(),
    "fix the SOURCE .md: drop the dead reference or make its target again — the .md is the source, the DB only an index (article 3)",
  );

  // ⑦ CONTROL CHARACTERS slipped into source files — the thing that BLINDS the measuring tool itself.
  //
  //    Why it blocks: one NUL byte in a .ts file makes ripgrep classify the whole file as BINARY
  //    and SKIP it. It really happened in this repo (2026-07-28): `ingest.ts` (777 lines) and
  //    `ui.ts` — the two biggest files of the surface — carried NUL typed straight into template literals as a
  //    key-joining character, so EVERY grep-based audit (orphan exports · dead endpoints · i18n ·
  //    hard-coded strings) had never looked at them. `tsc` green, tests green, no sign at all.
  //    This is exactly the kind of bug rule 1 of the full-audit section of `04_SKILLS` speaks of: a green gate does NOT prove
  //    it is inspecting what is running.
  //
  //    Same family: 4 bytes 0x08 sitting in the docs because the string `\b` was swallowed while composing, leaving a sentence
  //    without its subject, unnoticed when skimming.
  //
  //    Walks by CHARACTER CODE, no regex: writing the control range in a regex class is both hard to
  //    read and easy to swallow wrongly — that very bug was caught by lint when patching this round.
  const firstCtrl = (txt: string): { line: number; code: number } | null => {
    for (let i = 0; i < txt.length; i++) {
      const c = txt.charCodeAt(i);
      if (c < 9 || c === 11 || c === 12 || (c > 13 && c < 32) || c === 127) {
        return { line: txt.slice(0, i).split("\n").length, code: c };
      }
    }
    return null;
  };
  // Does NOT inspect other people's code: vendor/embedded library files and minified bundles legitimately
  // contain control bytes, and we have no right to edit them either. Measured on a reference
  // repo: `app/public/vendor/mermaid.min.js` (3.3 MB, 0x01) was reported — a finding the
  // recipient can do nothing about, exactly the kind of false report that kills trust in the gate.
  const isVendored = (rel: string): boolean =>
    /(^|\/)(vendor|third_party|node_modules|external)\//.test(rel) || /\.min\.(js|css)$/.test(rel);
  const ctrlHits: string[] = [];
  for (const rel of [...new Set([...files.map((n) => n.id), ...mdFiles])]) {
    if (isVendored(rel)) continue;
    const txt = read(root, rel);
    if (!txt) continue;
    const hit = firstCtrl(txt);
    if (hit) ctrlHits.push(`${rel}:${hit.line} (0x${hit.code.toString(16).padStart(2, "0")})`);
  }
  push(
    "control-char",
    "blocking",
    "A control character in a source file — grep takes the file for binary and SKIPS it",
    ctrlHits.sort(),
    "write it as an escape (e.g. \\u0000 · \\b) — the runtime value is the same, and the file can be read and grepped again",
  );

  return {
    root,
    items,
    stats: {
      files: files.length,
      slotsUsed: std.stats.slots,
      slotsDeclared: std.stats.slots + std.stats.slotsUnused,
      // The standard graph reads 01_CONSTITUTION.md only; a folder harness keeps one folder per article (frames + own).
      hpDieu: folder ? listParts(hp.agent, SHELF.constitution).length : std.stats.hpDieu,
      skills: std.stats.skills,
    },
    ok: !items.some((i) => i.level === "blocking"),
  };
}
