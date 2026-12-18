// `zemory init|sync|migrate|doctor|archive|validate|setup|structure|grill|reindex`
// — the per-project docs harness lifecycle.
import { homedir } from "node:os";
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync, readSync, readdirSync } from "node:fs";
import { basename, dirname, relative, resolve, join } from "node:path";
import { analyzeMigration } from "../docs/migrate.js";
import { checkLayout, isCloudRoot, LAYOUT_STRUCTURE, layoutKindOf, sameRoot, type LayoutKind } from "../docs/layout.js";
import { toHostPath, toLocalPath } from "../util/hostpath.js";
import { currentMemoryDir, currentMemoryDb } from "../memory/db.js";
import { currentProjectRoot, findProjectRoot, harnessPathsAt, ledgerFile, loadContext, readMarker } from "../core/config.js";
import { LEDGER_NAMES } from "../docs/harness-names.js";
import { createRuntime } from "../core/runtime.js";
import { ensureHarness, entryStates, freshHarness, syncCheck } from "../docs/adopt.js";
import { archiveChanges, archiveTodo } from "../docs/archive.js";
import { runCheck } from "../checks.js";
import { gatherStatus } from "../status.js";
import { validate } from "../docs/validate.js";
import { formatTodoVerify, verifyTodo } from "../docs/todo-verify.js";
import { conform } from "../docs/conform.js";
import { applyFix, monitorPaths, monitorSummary, pathsCheck, pathsFixProposals, pathsSummary } from "../docs/paths.js";
import { listKnownProjects, rememberProject } from "../projects.js";
import { CLAUDE_USER_CONFIG, UNSUPPORTED, agentTargets, claudeUserLine, inspectAgent, inspectProtocol, serverEntry, wireAgent, writeProtocol } from "../mcpsetup.js";
import { readInstallChoice } from "../util/install-choice.js";
import { importDoc, pruneMissingDocs } from "../docs/plan.js";
import { importChangelog } from "../docs/changelog.js";
import { GUARD_MATCHER, generateGuards, guardDrift, guardMatcherGaps, hooksDirOf } from "../docs/guard-gen.js";
import { desktopShortcutStatus, judgeLaunch, launchFacts, setDesktopShortcut } from "../platform/autostart.js";
import { getShortcutPrompted, setShortcutPrompted } from "../config/settings.js";
import { cloudSyncReport, formatCloudReport } from "../memory/cloudguard.js";
import { uplinkReport, uplinkStaleMs } from "../memory/uplinkguard.js";
import { getDriveDir, getTreeRoots, setTreeRoot, splitRoots } from "../config/settings.js";
import { sweepScratchpads } from "../jobs/scratchpad.js";
import { applySkills, applyStandard, isStandardSource, skillDiff, stampRepo, standardDiff } from "../docs/standard.js";
import { applyKit, repoKit, type KitApplyResult } from "../docs/kit-apply.js";
import { migrateToKit } from "../docs/kit-migrate.js";
import { kitSync, managedRepos, writeOwner } from "../docs/kit-sync.js";
import { withStoreReadCache } from "../docs/store.js"; import { refitIfDrifted } from "../training/prompt-gates/05_refit.js";
import { regionRepos } from "../docs/region-links.js";

/** One line per assembled part: what was (or would be) done. */
function printKitSteps(r: KitApplyResult, apply: boolean): number {
  const mark: Record<string, string> = { absent: apply ? "+" : "→", clean: apply ? "✔" : "→", merged: apply ? "✔" : "→", current: "·", conflict: "✗", own: "·" };
  const say: Record<string, string> = {
    absent: apply ? "added" : "would add",
    clean: apply ? "updated (untouched copy)" : "would update (untouched copy)",
    merged: apply ? "merged with the local edit" : "would merge with the local edit",
    current: "current",
    conflict: "NOT written — edited here and does not merge",
    own: "the repo's own folder — left alone",
  };
  for (const s of r.steps) {
    if (s.verdict === "current") continue;
    console.log(`  ${mark[s.verdict]} ${s.part.shelf}/${s.part.folder} @v${s.part.version} — ${say[s.verdict]}${s.reason ? ` (${s.reason})` : ""}`);
  }
  const n = (v: string): number => r.steps.filter((s) => s.verdict === v).length;
  console.log(`  parts: ${n("current")} current · ${n("absent")} ${apply ? "added" : "to add"} · ${n("clean") + n("merged")} ${apply ? "updated" : "to update"} · ${n("conflict")} conflict${apply ? "" : "  — add `--apply` to write"}`);
  return n("conflict");
}

/** `init --kit` and `sync --standard` on a kit repo: assemble, then (when writing) regenerate the guard. */
function runKit(root: string, opts: { kitRef?: string; apply: boolean; label: string; sets?: boolean }): void {
  const ks = kitSync(root, { kitRef: opts.kitRef, apply: opts.apply, sets: opts.sets });
  if ("error" in ks) {
    console.log(`${opts.label} — ✗ ${ks.error}`);
    process.exitCode = 1;
    return;
  }
  const r = ks.assembly;
  console.log(`${opts.label}${opts.apply ? "" : " (DRY-RUN)"} — ${root} · kit ${r.kit.name}`);
  if (r.createdMarker) console.log("  + created .harness.json (kit recorded)");
  if (ks.sets.behind.length) console.log(`  ✔ ${opts.apply ? "sets rebuilt from HS" : "sets behind HS, a sync would rebuild"}: ${ks.sets.behind.join(" · ")}${opts.apply ? " (commit them with the part in zemory)" : ""}`);
  for (const f of ks.sets.failed) console.log(`  ✗ set not rebuilt: ${f}`);
  const moved = (r.retired ?? []).filter((x) => x.movedTo);
  const kept = (r.retired ?? []).filter((x) => !x.movedTo);
  // two reasons a copy leaves: the store retired the part, or the repo moved to a set on another structure
  const leftKit = moved.filter((x) => String(x.movedTo).includes("/left-kit/"));
  const byStore = moved.filter((x) => !leftKit.includes(x));
  if (byStore.length) console.log(`  ✔ ${opts.apply ? "" : "would be "}retired by the store, moved to the archive: ${byStore.map((x) => x.folder).join(" · ")}`);
  if (leftKit.length) console.log(`  ✔ ${opts.apply ? "" : "would be "}left this repo's set (one outer structure), moved to the archive: ${leftKit.map((x) => x.folder).join(" · ")}`);
  if (kept.length) console.log(`  ! retired by the store but edited here — merge into its new home by hand (Archive/ARCHIVE.md names it): ${kept.map((x) => x.folder).join(" · ")}`);
  if (r.renamedShelves.length) console.log(`  ✔ shelves renamed: ${r.renamedShelves.join(" · ")}`);
  // A first-generation folder repo's purpose and articles take the current shape (the same one the file move gives).
  const own = ks.own;
  if (own.purpose) console.log(`  ✔ ${opts.apply ? "" : "would be "}purpose moved into the purpose frame's ${"Cons.md"} (old PURPOSE.md archived)`);
  if (own.renamed.length) console.log(`  ✔ ${opts.apply ? "" : "would be "}own articles renamed: ${own.renamed.map((x) => `${x.from} → ${x.to}`).join(" · ")}`);
  if (ks.repointed.length) console.log(`  ✔ pointers repointed in ${ks.repointed.length} file(s): ${ks.repointed.slice(0, 5).join(" · ")}`);
  if (ks.dropped.length) console.log(`  ✔ marker: protected entries for files the move replaced dropped: ${ks.dropped.join(" · ")}`);
  if (r.ownAdded.length) console.log(`  + own files: ${r.ownAdded.join(" · ")}`);
  if (r.installed.written.length) console.log(`  ✔ ${opts.apply ? "" : "would be "}installed by their parts: ${r.installed.written.join(" · ")}`);
  if (r.hooksTakenOver.length) console.log(`  ✔ ${opts.apply ? "" : "would be "}repo hooks taken over by a store rule: ${r.hooksTakenOver.join(" · ")}`);
  if (r.plug.removed.length) console.log(`  ✔ host builds left under an old skill name removed: ${r.plug.removed.join(" · ")}`);
  if (r.plug.skipped.length) console.log(`  ! host folder taken by a skill of the repo's own, store build not plugged: ${r.plug.skipped.join(" · ")}`);
  if (r.installed.kept.length) console.log(`  ! kept, edited here (merge into the store part by hand): ${r.installed.kept.join(" · ")}`);
  const conflicts = printKitSteps(r, opts.apply);
  if (opts.apply && r.skillsBlock === "written") console.log("  ✔ 02_STRUCTURE/INDEX.md · 03_SKILLS/INDEX.md rewritten from the assembled parts");
  if (r.indexArchived.length) console.log(`  ✔ hand-written INDEX ${opts.apply ? "kept" : "would be kept"} in the archive: ${r.indexArchived.join(" · ")}`);
  if (r.entryRefreshed) console.log(`  ✔ ${opts.apply ? "" : "would be "}AGENTS.md: the router half rewritten from set ${r.kit.name} (the trigger table kept)`);
  if (r.consAdded.length) console.log(`  ✔ ${opts.apply ? "" : "would be "}frame sections added to Cons.md (fill them): ${r.consAdded.join(" · ")}`);
  if (ks.guard && "error" in ks.guard) console.log(`  ⚠ guard not generated (${ks.guard.error}) — run \`zemory hook guard\``);
  else if (ks.guard) console.log(`  guard: ${ks.guard.added.length ? ks.guard.added.join(" · ") : "already in place"}`);
  if (ks.slotLines.length) console.log(`  ✔ lines the slots require: ${ks.slotLines.join(" · ")}`);
  if (ks.stignore && ks.stignore.state === "written") console.log(`  ✔ .stignore: allow list rewritten from vm_deploy.json — carries ${ks.stignore.entries.join(" · ") || "nothing"} (change it on the other end too)`);
  if (ks.todo && ks.todo.state !== "none") {
    const where = ks.todo.file ? relative(root, ks.todo.file).replace(/\\/g, "/") : "";
    if (ks.todo.items || ks.todo.advisory) {
      console.log(`  ⚠ ${ks.todo.items} finding(s) to fix · ${ks.todo.advisory} to look at — ${ks.todo.state === "unchanged" ? "already listed" : "listed"} in ${where} for this repo's session`);
    }
    else if (ks.todo.state === "removed") console.log(`  ✔ on the standard: the off-standard block left ${where}`);
  }
  if (conflicts) {
    console.log("  ✗ conflicting parts must be merged BY HAND in that repo — the tool does not guess.");
    process.exitCode = 1;
  }
}

/**
 * A workspace manager's sync goes on to every repo it manages (managedRepos), each assembled from its own set — the manager
 * fixes the standard once and one `zemory sync` brings it down (user 2026-10-19). An owner the marker lacks is written first
 * when the manager is the only one of that role; a repo two managers could own is named and left to conform. `--self` stops
 * at the manager.
 */
function runManaged(root: string, apply: boolean, label: string): void {
  const { repos, ambiguous } = managedRepos(root);
  if (!repos.length && !ambiguous.length) return;
  const me = basename(resolve(root));
  console.log(`\n${label} — ${me} manages ${repos.length} repo(s): ${repos.map((r) => r.name).join(" · ")}`);
  for (const r of repos) {
    if (r.ownerMissing) {
      if (apply) writeOwner(r.root, me);
      console.log(`\n  ${apply ? "✔" : "→"} ${r.name}: marker ${apply ? "now names" : "would name"} owner ${me} (the only manager of a ${r.role})`);
    }
    console.log("");
    // one repo that fails is reported and the exit code says so; the other managed repos still get their pass
    try {
      // the manager's own pass just brought the sets up to HS
      runKit(r.root, { apply, label: `${label} (managed by ${me})` });
    } catch (e) {
      console.log(`  ✗ ${r.name}: the pass stopped — ${e instanceof Error ? e.message : String(e)}`);
      process.exitCode = 1;
    }
  }
  if (ambiguous.length) console.log(`\n  ! names no owner and more than one repo manages its role — not synced, its conform asks it to name one: ${ambiguous.join(" · ")}`);
}

/**
 * `zemory sync --all`: every repo of the region once. A manager's pass already goes on to the repos it manages, so the
 * managers run first and every repo they cover is skipped after; the repos no one manages get their own pass. Run one by
 * one, the region synced each department twice (measured 2026-11-02: 19 repos 258 s by hand, 50 s managers only).
 * Writes into other repos, so it is a dry run (the plan) without `--apply`.
 */
function syncRegion(root: string, apply: boolean): void {
  const t0 = Date.now();
  const repos = regionRepos(root).filter((r) => repoKit(r));
  const covered = new Set<string>();
  const managers: string[] = [];
  for (const r of repos) {
    const m = managedRepos(r).repos;
    if (!m.length) continue;
    managers.push(r);
    for (const x of m) covered.add(resolve(x.root).toLowerCase());
  }
  const alone = repos.filter((r) => !managers.includes(r) && !covered.has(resolve(r).toLowerCase()));
  console.log(`zemory sync --all${apply ? "" : " (DRY-RUN)"} — ${repos.length} repo(s) in the region`);
  for (const m of managers) console.log(`  manager ${basename(m)} → itself + ${managedRepos(m).repos.map((x) => x.name).join(" · ")}`);
  if (alone.length) console.log(`  on their own: ${alone.map((r) => basename(r)).join(" · ")}`);
  if (!apply) {
    console.log("  — add `--apply` to sync them");
    return;
  }
  // the sets are measured and rebuilt once, by the first pass; every later pass reads them as they are
  [...managers, ...alone].forEach((r, i) => {
    console.log(`\n── ${basename(r)} ──`);
    try {
      runKit(r, { apply: true, label: "zemory sync --all", sets: i === 0 });
      if (managers.includes(r)) runManaged(r, true, "zemory sync --all");
    } catch (e) {
      console.log(`  ✗ ${basename(r)}: the pass stopped — ${e instanceof Error ? e.message : String(e)}`);
      process.exitCode = 1;
    }
  });
  console.log(`\nzemory sync --all — ${repos.length} repo(s) in ${((Date.now() - t0) / 1000).toFixed(1)} s`);
}

export function cmdInit(args: string[]): void {
  // plan/28 §0 — a kit from the parts store: folder harness, every part stamped with the `from:` it came from.
  const ki = args.indexOf("--kit");
  if (ki >= 0) {
    if (!args[ki + 1]) {
      console.log("usage: zemory init --kit <no | name>   (sets: the docs_template/<NN>_Rule_… folders)");
      process.exitCode = 1;
      return;
    }
    runKit(process.cwd(), { kitRef: args[ki + 1], apply: true, label: "zemory init --kit" });
    // a repo set up from a set enters the registry, or the daemon never measures nor syncs it (18/12: sasin.vn, ZFlow,
    // Repo_Check were missing - the file-harness path registered, the set path did not)
    if (existsSync(join(process.cwd(), "docs", ".harness.json"))) rememberProject(process.cwd()); // findings leave exit 1, the repo is still set up
    return;
  }
  // A new repo gets the folder harness of its set: app → 04_IDE_App_Memory, non-app → 03_IDE_NonApp_Memory. Measured
  // 20/10: a plain `zemory init` still built the file harness (01_CONSTITUTION.md …) while every AGENTS.md told agents to run
  // exactly that. The file-template path below stays only for a repo that already carries a marker (gap-fill, never reshape).
  if (!args.includes("--fresh") && !existsSync(join(process.cwd(), "docs", ".harness.json"))) {
    runKit(process.cwd(), { kitRef: args.includes("--non-app") ? "03" : "04", apply: true, label: "zemory init" });
    if (existsSync(join(process.cwd(), "docs", ".harness.json"))) rememberProject(process.cwd()); // findings leave exit 1, the repo is still set up
    return;
  }
  if (args.includes("--fresh")) {
    const r = freshHarness(process.cwd());
    if (r.renamedTo) console.log(`zemory init --fresh — kept old docs → ${r.renamedTo}`);
    if (r.renamedPlanTo) console.log(`  kept old plan → ${r.renamedPlanTo}`);
    console.log(
      `  scaffolded fresh: added ${r.added.length} doc(s)${r.createdConfig ? " + .harness.json" : ""}.`,
    );
    return;
  }
  // Decide the profile BEFORE scaffolding: it picks which template TREE we copy
  // (docs_template/05_app vs 03_nonapp). ensureHarness persists profile:"non-app" into
  // the config (app stays the implicit default). --non-app follows the NON-APP
  // standard (BI/data/docs/design — deliverables, no backend/frontend).
  const profile = args.includes("--non-app") ? "non-app" : undefined;
  const r = ensureHarness(process.cwd(), profile);
  if (profile === "non-app") {
    console.log('  profile: "non-app" (NON-APP standard — BI/data/docs/design; scaffolded from the nonapp/ template)');
  }
  const parts: string[] = [];
  if (r.createdConfig) parts.push("created .harness.json");
  parts.push(`added ${r.added.length} doc(s)`);
  if (r.present.length) parts.push(`kept ${r.present.length} existing (not overwritten)`);
  console.log(`zemory init — ${parts.join(", ")}.`);
  if (r.added.length) console.log(`  + ${r.added.join(", ")}`);
  printAdoptNotices(r);
  // The guard is the standard, not an option (02-55): a fresh init used to stop here, leaving a project with the rule core
  // in words only — no read-first latch, no delete/push/secret latch — until someone ran `zemory hook guard` (found in the
  // fresh-clone trial 2026-10-14). Same generator, same merge-never-overwrite wiring as `zemory hook guard`.
  try {
    const g = generateGuards(process.cwd());
    console.log(`  guard: ${g.added.length ? g.added.join(" · ") : "already in place"}${g.kept.length ? ` (kept the repo's own: ${g.kept.join(" · ")})` : ""}`);
  } catch (e) {
    console.log(`  ⚠ guard not generated (${(e as Error).message}) — run \`zemory hook guard\``);
  }
}

/** ADAPT v2 — two notices where silence itself is the bug (N1 + 4.2), printed together for init/sync.
 *  Prints nothing when empty: the normal case must be quiet. */
function printAdoptNotices(r: { untouchedLegacyPlan: string[]; entriesUnlinked: Array<{ file: string; pointer: string }> }): void {
  if (r.untouchedLegacyPlan.length) {
    console.log(`  · found the repo's OWN plan folder (NOT touched): ${r.untouchedLegacyPlan.join(", ")}`);
    console.log("    → to merge it into the harness plan, a person/agent moves it; the tool never moves the repo's files.");
  }
  for (const e of r.entriesUnlinked) {
    console.log(`  ⚠ ${e.file} is the repo's own copy and does NOT point to the harness yet — the harness will NOT be loaded through this entry.`);
    console.log(`    → add (after the user approves) a pointer line to ${e.file}:`);
    console.log(`      ${e.pointer}`);
  }
}

// Reconcile guide now lives in docs/agent/03_STRUCTURE.md §8 (single source). Print a short pointer.
export function cmdMigrate(): void {
  // Audit 2026-07-27 (F2): `analyzeMigration()` is a REAL capability (it examines the docs/ of a foreign
  // repo: which standard files are missing · what role an unknown file can be guessed to play · whether plan/ exists) but
  // ORPHANED — the only path reaching it is the `/migrate` endpoint, which no FE calls, while the
  // CLI command of the same name only printed instructions. Now it prints the REAL analysis table first, then
  // the steps. Fail-open: a repo without docs/ skips the table part.
  const root = currentProjectRoot();
  const rep = analyzeMigration(root);
  if (rep) {
    console.log(`zemory migrate — inspecting \`${rep.docsDir}\`:`);
    const missing = rep.roles.filter((r) => !r.present).map((r) => r.file);
    console.log(`  standard files: ${rep.roles.length - missing.length}/${rep.roles.length} present` + (missing.length ? ` · MISSING: ${missing.join(" · ")}` : ""));
    if (rep.extras.length) {
      console.log(`  unknown files (${rep.extras.length}) — guessed role:`);
      for (const e of rep.extras.slice(0, 12)) console.log(`    · ${e.file}${e.guessRole ? `  →  ${e.guessRole}` : "  →  (no guess)"}`);
    }
    console.log(`  plan: ${rep.plan.hasPlanDir ? "docs/plan/ present" : "no docs/plan/ yet"}` + (rep.plan.specs.length ? ` · ${rep.plan.specs.length} loose spec(s)` : ""));
    console.log("");
  }
  console.log("zemory migrate — reconcile old docs to the standard (the app does NOT edit them; the agent does).");
  console.log("Full steps: docs/agent/03_STRUCTURE.md §8. Summary:");
  console.log("  1. zemory docs ls          — see which ones are duplicate/redundant (in the search index)");
  console.log("  2. zemory plan show <#id>  — read the content BEFORE deciding");
  console.log("  3. merge todos → 05_TODO; DELETE duplicate/redundant .md files outright (ASK the user if they still hold content)");
  console.log("  4. zemory reindex → zemory doctor (green = done)");
}

/** Shared skills (2026-10-04): what `--standard` adds/replaces, and what it leaves because the repo edited it. */
function printSkillApply(sk: Array<{ skill: string; file: string; action: string }>, apply: boolean): void {
  if (!sk.length) return;
  for (const s of sk) {
    const what =
      s.action === "kept-local"
        ? "edited in this repo — NOT overwritten, compare by hand"
        : s.action === "added" || s.action === "would-add"
          ? `${apply ? "added" : "would add"} (missing here)`
          : `${apply ? "replaced" : "would replace"} (unchanged copy of an older standard)`;
    console.log(`  ${s.action === "kept-local" ? "!" : apply ? "✔" : "→"} skill ${s.skill}/${s.file} — ${what}`);
  }
  const w = sk.filter((s) => s.action !== "kept-local").length;
  const k = sk.length - w;
  console.log(`  skills: ${apply ? "wrote" : "would write"} ${w} · edited locally ${k}${apply ? "" : "  — add `--apply` to write"}`);
}

// A sync writes repos, never the store: its store reads are cached for the length of the command (store.ts).
export function cmdSync(args: string[] = process.argv): void {
  withStoreReadCache(() => cmdSyncRun(args)); const refit = args.some((a) => a === "--dry-run" || a === "--check") ? "" : refitIfDrifted(); if (refit) console.log(refit);
}

/** The flags `zemory sync` knows; `--dry-run` is the one that only measures. */
const SYNC_FLAGS = new Set(["--root", "--apply", "--self", "--all", "--standard", "--kit", "--stamp", "--check", "--dry-run"]);

function cmdSyncRun(argv: string[]): void {
  // A flag sync does not know never falls through to a pass that writes. Measured 01/12 in a department repo:
  // `zemory sync --dry-run` took the file-harness gap-fill (it writes) and left 15 skill folders in the repo.
  const unknown = argv.filter((a) => a.startsWith("--") && !SYNC_FLAGS.has(a));
  if (unknown.length) {
    console.log(`zemory sync: unknown flag ${unknown.join(" ")} — nothing was run. Flags: ${[...SYNC_FLAGS].join(" ")}`);
    process.exitCode = 1;
    return;
  }
  const dryRun = argv.includes("--dry-run");
  if (dryRun && argv.includes("--apply")) {
    console.log("zemory sync: --dry-run and --apply together — nothing was run.");
    process.exitCode = 1;
    return;
  }
  // --dry-run = the measuring pass of the same command: a kit repo runs its kit with apply off, a file-harness repo
  // shows what --check measures; nothing is written in either.
  const args = dryRun ? [...argv.filter((a) => a !== "--dry-run"), ...(argv.includes("--standard") || argv.includes("--all") ? [] : ["--check"])] : argv;
  const ri = args.indexOf("--root");
  const root = ri >= 0 && args[ri + 1] ? resolve(args[ri + 1]) : currentProjectRoot();
  // `--standard` = apply the standard's REVISION to files that ALREADY EXIST (plan/26 step ③). Not a new command:
  // constitution article 17 forbids two commands for one function, and "bringing a repo back to the standard" is already `sync`'s job.
  // DRY-RUN BY DEFAULT — only `--apply` writes. Writing into another repo only happens with BOTH `--root` and `--apply`.
  // `--stamp` = PRIMING: stamps a repo that already has a harness but no stamp yet. The date in the stamp is the date of the
  // template version the file FOLLOWS MOST CLOSELY, measured on git history — not today's date. It only adds one
  // comment line at the end of the file, without touching the content.
  // The guard covers the FILE standard (docs_template flowing back into its source). A kit is assembled from the parts
  // store like any other repo, and the source repo moves to its kit the same way (plan/39 §6, plan/28 §0l ⑤).
  const kitMove = args.includes("--standard") && args.includes("--kit");
  if ((args.includes("--stamp") || args.includes("--standard")) && isStandardSource(root) && !kitMove && !repoKit(root)) {
    // Say it, do not stay silent: "nothing to apply" in the source repo sounds like "already matching", while the truth is NOT MEASURED.
    console.log(`zemory sync — ${root}`);
    console.log("  · this is the template SOURCE repo: the standard flows OUT from here, never back in (plan/26 §8).");
    return;
  }
  if (args.includes("--stamp")) {
    const apply = args.includes("--apply");
    const rep = stampRepo(root, { apply });
    console.log(`zemory sync --stamp${apply ? " --apply" : " (DRY-RUN)"} — ${root}`);
    // `stampRepo` reports its action as a Vietnamese phrase (docs/standard.ts, shared with the UI). The keys
    // below must match those values byte for byte; only the printed label is English.
    const stampLabel: Record<string, string> = {
      "không có file": "no file",
      "đã có dấu": "already stamped",
      "không bám bản chuẩn nào — phải xử tay": "follows no standard version — handle by hand",
      "đã đóng dấu": "stamped",
      "sẽ đóng dấu": "would stamp",
    };
    for (const r of rep) console.log(`  ${r.action === "đã đóng dấu" ? "✔" : r.action.startsWith("sẽ") ? "→" : "·"} ${r.file.padEnd(20)} ${stampLabel[r.action] ?? r.action}${r.date ? ` ${r.date}` : ""}${r.own !== undefined ? `  (own ${r.own} · missing vs base ${r.miss})` : ""}`);
    const n = rep.filter((r) => r.action.startsWith("sẽ") || r.action === "đã đóng dấu").length;
    console.log(`  ${apply ? `stamped ${n}` : `would stamp ${n}`}` + (apply ? "" : " — add `--apply` to write"));
    return;
  }
  // plan/28 §0l ⑤⑥ — a file-harness repo moves to the folder harness: same command, a kit named.
  const kiIdx = args.indexOf("--kit");
  if (args.includes("--standard") && kiIdx >= 0 && !repoKit(root)) {
    const apply = args.includes("--apply");
    const r = migrateToKit(root, { kitRef: args[kiIdx + 1] ?? "", apply });
    console.log(`zemory sync --standard --kit${apply ? " --apply" : " (DRY-RUN)"} — ${root}`);
    if ("error" in r) {
      console.log(`  ✗ ${r.error}`);
      process.exitCode = 1;
      return;
    }
    const list = (xs: string[]): string => (xs.length ? xs.join(" · ") : "none");
    console.log(`  kit ${r.kit.name} · old files ${apply ? "copied to" : "would be copied to"} ${r.archive}`);
    console.log(`  constitution: ${r.articles.length} article(s) → one folder each${r.articleGateRows.length ? ` · old gate rows carried as text: ${list(r.articleGateRows)}` : ""}`);
    if (r.legacyRules) console.log("  ! 02_RULES.md has no numbered rules — kept whole as 02_RULES/LEGACY.md; split it into rule folders by hand");
    console.log(`  rules edited here (repo wording kept inside RULE.md for a hand merge): ${list(r.localRules)}`);
    console.log(`  rules only this repo has (own folders, never synced): ${list(r.ownRules)}`);
    if (r.retiredRules?.length) console.log(`  rules the store retired, dropped (their content lives in the rule that took them in — Archive/ARCHIVE.md): ${list(r.retiredRules)}`);
    console.log(`  shared skills: ${r.replacedSkills.length} replaced by the store copy · edited here, kept: ${list(r.keptSkills)}`);
    if (r.carriedTriggers) console.log(`  AGENTS.md: ${r.carriedTriggers} trigger row(s) for the repo's own skills carried`);
    if (r.assembly) printKitSteps(r.assembly, true);
    if (r.guard) console.log(`  guard: ${r.guard.join(" · ") || "already in place"}`);
    if (!apply) console.log("  — add `--apply` to move");
    return;
  }
  // A kit repo: plain `zemory sync` IS the update from the store (user 2026-10-19: "when needed I just call sync") — assemble,
  // guard, and the off-standard block in the TODO ledger. `--standard` stays the dry run that shows what a pass would do.
  // Writing into ANOTHER repo (`--root`) still needs `--apply`.
  if (args.includes("--all")) {
    syncRegion(root, args.includes("--apply"));
    return;
  }
  const extraFlags = args.filter((a) => a.startsWith("--") && a !== "--root" && a !== "--apply" && a !== "--self");
  if (!extraFlags.length && repoKit(root)) {
    const apply = ri < 0 || args.includes("--apply");
    runKit(root, { apply, label: "zemory sync", sets: true });
    if (!args.includes("--self")) runManaged(root, apply, "zemory sync");
    return;
  }
  if (args.includes("--standard") && repoKit(root)) {
    runKit(root, { apply: args.includes("--apply"), label: "zemory sync --standard", sets: true });
    if (!args.includes("--self")) runManaged(root, args.includes("--apply"), "zemory sync --standard");
    return;
  }
  if (args.includes("--check") && repoKit(root)) {
    // A kit repo: "behind the standard" = a part whose copy is not current; plus a stale guard.
    const r = applyKit(root, { apply: false });
    console.log(`zemory sync --check — ${root}`);
    if ("error" in r) {
      console.log(`  ✗ ${r.error}`);
      process.exitCode = 1;
      return;
    }
    const behind = r.steps.filter((s) => (s.verdict !== "current" && s.verdict !== "own") || (s.verdict === "current" && /^edited here/.test(s.reason ?? ""))); // 14/12: a copy edited here differs from the store though "current"
    for (const s of behind) console.log(`  ⚠ ${s.part.shelf}/${s.part.folder} @v${s.part.version} — ${s.verdict}${s.reason ? ` (${s.reason})` : ""}`);
    const stale = guardDrift(root);
    if (stale.length) console.log(`  ⚠ guard OUT OF DATE: ${stale.join(" · ")} — run \`zemory hook guard\` again`);
    if (!behind.length && !stale.length) console.log(`  ✓ kit ${r.kit.name}: every part is current.`);
    else process.exitCode = 1;
    return;
  }
  if (args.includes("--standard")) {
    const apply = args.includes("--apply");
    const rep = applyStandard(root, { apply });
    const sk = applySkills(root, { apply });
    console.log(`zemory sync --standard${apply ? " --apply" : " (DRY-RUN)"} — ${root}`);
    printSkillApply(sk, apply);
    if (!rep.length) {
      console.log("  ✓ no file needs applying.");
      return;
    }
    for (const r of rep) {
      if (r.action === "skipped") console.log(`  ✗ ${r.file.padEnd(20)} SKIPPED — ${r.reason}`);
      else console.log(`  ${apply ? "✔" : "→"} ${r.file.padEnd(20)} ${r.verdict === "clean" ? "replace whole file" : "merge"} · +${r.added} −${r.removed}` +
            (r.superseded ? ` · ${r.superseded} spot(s) where the repo carries an OLD standard ⇒ take the new one` : ""));
    }
    const w = rep.filter((r) => r.action !== "skipped").length;
    const s = rep.filter((r) => r.action === "skipped").length;
    console.log(`\n  ${apply ? `wrote ${w}` : `would write ${w}`} · skipped ${s}` + (apply ? "" : "  — add `--apply` to really write"));
    if (s) console.log("  ✗ skipped files must be fixed BY HAND in that repo — the tool does not guess (plan/26 §4 layer C).");
    return;
  }
  // `--check` = DRY-RUN "update exclamation mark" (2026-08-21): only MEASURES where this repo is behind
  // the current standard set, writes NOTHING. The same measurement as the per-session hook and /harness-updates.
  if (args.includes("--check")) {
    const sc = syncCheck(root);
    console.log(`zemory sync --check — ${root}`);
    if (!sc.connected) {
      console.log("  ✗ not connected — no .harness.json found.");
      process.exitCode = 1;
      return;
    }
    if (sc.appUpdate) {
      // Name the source that ACTUALLY answered: git (commit) or the shared channel stamp (stamped by a machine). The old sentence hard-coded
      // "on the shared channel" for every case ⇒ after 15/09 it would misstate the source.
      const u = sc.appUpdate;
      const where = u.source === "git" ? `on git (commit ${u.from || "?"})` : `on the shared channel (stamped by ${u.from} at ${u.at})`;
      console.log(`  ⚠ zemory ${u.have} — a NEWER version ${u.latest} is ${where}. Apply: \`zemory selfupdate\``);
    }
    if (sc.missing.length) {
      console.log(`  ⚠ ${sc.missing.length} file(s) of the current standard NOT received yet (run \`zemory sync\` to gap-fill):`);
      for (const f of sc.missing) console.log(`      + ${f}`);
    }
    if (sc.guardStale.length) {
      console.log(`  ⚠ guard OUT OF DATE: ${sc.guardStale.join(" · ")} — run \`zemory hook guard\` again`);
    }
    // TEXT drift — the file EXISTS but its content is old (plan/26). Gap-fill cannot reach this case: `ensureHarness`
    // only fills MISSING files and never overwrites, so a standard revision stays in the template forever. Reported HERE
    // rather than spawning a separate command — asking "where does this repo drift from the standard" should have only ONE place to answer.
    const verdicts = standardDiff(root).files; // one round — each file is a git call, do not measure twice
    const drift = verdicts.filter((f) => f.verdict === "clean" || f.verdict === "local");
    const unsure = verdicts.filter((f) => f.verdict === "unknown");
    if (drift.length) {
      console.log(`  ⚠ ${drift.length} file(s) PRESENT but with outdated text (gap-fill does NOT reach them):`);
      for (const f of drift) {
        const how = f.verdict === "clean" ? "replaceable" : `${f.localLines} locally edited line(s)`;
        console.log(`      ~ ${f.file}  ${f.repoStamp} → ${f.tplStamp}  (${how} · standard changed ${f.standardLines} line(s))`);
      }
    }
    if (unsure.length) {
      console.log(`  ? ${unsure.length} file(s) not concluded yet: ${unsure.map((f) => f.file).join(" · ")}`);
      console.log(`      (${unsure[0].reason} — no base to compare against yet, see plan/26 §3)`);
    }
    // ✓ may only be printed when NO cell remains unmeasured. "5 files not yet concluded" next to "matching"
    // is a sentence that contradicts itself, and the reader will believe the green clause (`02_RULES §Hành xử` — not verified
    // means not yet a fact).
    const skills = skillDiff(root).filter((s) => s.verdict !== "current");
    if (skills.length) {
      const byKind = (k: string): number => skills.filter((s) => s.verdict === k).length;
      console.log(
        `  ⚠ shared skills behind the standard: ${byKind("clean")} replaceable · ${byKind("absent")} missing · ${byKind("local")} edited locally (report only)`,
      );
      console.log("      → `zemory sync --standard` to see them, `--apply` to write");
    }
    const clean = !sc.missing.length && !sc.guardStale.length && !drift.length && !skills.some((s) => s.verdict !== "local");
    if (clean && !unsure.length) console.log("  ✓ no standard revision is waiting to be applied.");
    else if (clean) console.log("  · what could be measured matches; the part above is not concluded yet.");
    else process.exitCode = 1;
    return;
  }
  const r = ensureHarness(root);
  console.log(`zemory sync — ${root}`);
  if (r.createdConfig) console.log("  + created .harness.json");
  if (r.added.length) console.log(`  + added missing: ${r.added.join(", ")}`);
  if (r.present.length) console.log(`  · kept existing: ${r.present.join(", ")}`);
  // "kept existing" says the file is STILL THERE, not that it is still RIGHT. If the text in it is old, say so right
  // here, otherwise whoever runs sync will read the line above as "done" (plan/26 §0).
  const behind = standardDiff(root).files.filter((f) => f.verdict === "clean" || f.verdict === "local");
  if (behind.length) {
    console.log(`  ⚠ ${behind.length} of those file(s) have outdated TEXT — gap-fill does not edit content.`);
    console.log(`    → details: \`zemory sync --check\``);
  }
  if (r.needsReconcile) {
    console.log("  ⚠ existing docs are non-standard — NOT auto-modified.");
    console.log("    → AGENT reconcile (steps: docs/agent/03_STRUCTURE.md §8, or `zemory migrate`):");
    console.log("      zemory docs ls  (view the index) · delete duplicate/obsolete .md files outright (00_INDEX, 02_CONTEXT…)");
    console.log("      zemory reindex  (rebuild the search index from .md)");
  } else if (!r.added.length && !r.createdConfig) {
    console.log("  ✓ already in sync (nothing to add).");
  }
  printAdoptNotices(r);
}

/**
 * Warn when there are TWO `config.json` files: the REAL one sits next to the DB (`currentMemoryDir()`), while
 * `~/.zemory/config.json` is an OLD copy left behind after `memory relocate` moved the DB off the system drive.
 *
 * Why it is worth warning: that orphan file is readable, looks valid, and its content DIFFERS entirely — the audit of
 * 2026-07-28 misread it and drew a wrong conclusion about a setting that was on. Same family of bugs as "the import store
 * sits next to the DB while discovery only looks in home" (changelog 07-28c). Only REPORTS, never deletes on its own — deleting
 * a user's file must be the user's decision.
 */
function warnStrayConfig(): void {
  const live = resolve(currentMemoryDir(), "config.json");
  const home = resolve(homedir(), ".zemory", "config.json");
  if (live.toLowerCase() === home.toLowerCase()) return;
  if (!existsSync(home) || !existsSync(live)) return;
  console.log(`  ⚠ two config files: using ${live}`);
  console.log(`      orphan copy (NOT read): ${home} — delete it by hand if not needed`);
}

/** `_scratch_*` / `.tmp_*` files left in the repo — untracked or git-ignored — as repo-relative paths. Fail-open. */
export function scratchLeftovers(root: string | null | undefined): string[] {
  if (!root) return [];
  try {
    const run = (...a: string[]): string[] =>
      String(execFileSync("git", ["-C", root, "ls-files", "-o", ...a], { encoding: "utf8", windowsHide: true, maxBuffer: 64 * 1024 * 1024 }))
        .split(/\r?\n/)
        .filter(Boolean);
    const all = [...run("--exclude-standard"), ...run("-i", "--exclude-standard")];
    return [...new Set(all)].filter((p) => /(^|\/)(_scratch_|\.tmp_)[^/]*$/.test(p));
  } catch {
    return [];
  }
}

export async function cmdDoctor(): Promise<void> {
  const s = await gatherStatus();
  if (!s.project.connected) {
    console.log("zemory doctor: ✗ not connected — no .harness.json found.");
    console.log("  run `zemory init` (or `zemory sync`) in your project root.");
    process.exitCode = 1;
    return;
  }
  console.log(`zemory doctor — project: ${s.project.name}`);
  console.log(`  ✓ connected · ${s.project.root} · docs: ${s.project.docs}`);
  warnStrayConfig();
  console.log(
    `  setup: ${s.setup.complete ? "✓ done" : `○ ${s.setup.detail} (first-time → \`zemory setup\`)`}`,
  );

  // Leftover scratch files (02_RULES §Hành xử: `_scratch_*` / `.tmp_*` are deleted in the same turn; `.gitignore` HIDES,
  // it does not CLEAN). Untracked AND ignored files both count — that is where 1.56 GB once sat unseen.
  const junk = scratchLeftovers(s.project.root);
  if (junk.length) {
    console.log(`  scratch: ⚠ ${junk.length} leftover scratch file(s) — delete them (02_RULES §Hành xử): ${junk.slice(0, 5).join(" · ")}${junk.length > 5 ? " · …" : ""}`);
  }

  // HP 14: the ONE file Zemory may keep in home is `~/.zemory/location.json` (the pointer to the store). Anything else
  // there is data that should live with the store — unless the store itself still sits in ~/.zemory (old default).
  const homeDir = join(homedir(), ".zemory");
  if (existsSync(homeDir) && resolve(currentMemoryDir()).toLowerCase() !== resolve(homeDir).toLowerCase()) {
    const extra = readdirSync(homeDir).filter((n) => n !== "location.json");
    if (extra.length) {
      console.log(`  home: ⚠ ~/.zemory holds ${extra.length} item(s) besides location.json (HP 14 — they belong with the store): ${extra.slice(0, 5).join(" · ")}`);
    }
  }

  // Install / launch: right name and logo everywhere, no leftover launchers (user 2026-10-07).
  const lf = launchFacts();
  if (lf) {
    const bad = judgeLaunch(lf);
    if (bad.length) {
      console.log(`  launch: ✗ ${bad.length} problem(s) with how Zemory is installed or started`);
      for (const b of bad) console.log(`      ✗ ${b}`);
      process.exitCode = 1;
    } else {
      console.log(`  launch: ✓ daemon + launchers run as zemory.exe (name and logo), no leftover launcher files`);
    }
  }

  const missing = s.docs.filter((d) => !d.ok);
  console.log(`  docs: ${missing.length === 0 ? "✓ all present" : `✗ ${missing.length} missing (run \`zemory sync\`)`}`);
  for (const d of missing) console.log(`      ✗ ${d.file}`);

  // ADAPT v2 · 4.2 — ENTRY DOOR state, three levels rather than two. "The repo has its own copy
  // not connected" must be visible: an entry that does not point to the harness makes every law inside
  // invisible, and that state used to be silently lumped into "already present".
  if (s.project.root) {
    const hp = harnessPathsAt(s.project.root);
    const agentRel = relative(s.project.root, hp.agent).replace(/\\/g, "/");
    const label = { linked: "linked", unlinked: "own copy, NOT linked", missing: "missing" } as const;
    const states = entryStates(s.project.root, hp.agent, hp.entries);
    const anyLinked = states.some((e) => e.state === "linked");
    const line = states.map((e) => `${e.file} (${label[e.state]})`).join(" · ");
    if (anyLinked) {
      console.log(`  entry: ✓ ${line}`);
    } else {
      console.log(`  entry: ⚠ ${line}`);
      console.log(`      → the harness is NOT loaded through any entry — add a pointer line to \`${agentRel}/\` (see \`zemory sync\`)`);
    }

    // ADAPT v2 · §4b ⓐ — "layer ① laws not yet enforced" must have a machine reminder, do not rely on
    // the agent remembering. A repo that has DECLARED forbidden paths (the `protected` key in the marker) has acknowledged
    // it has irreversible laws — and without a generated lock that law is guarded by words only, exactly the hole
    // that leaked a secret on 04/08. Only REPORTS; whether to generate is the user's decision.
    try {
      const mj = readMarker(s.project.root)?.data as { protected?: unknown } | undefined;
      const declared = Array.isArray(mj?.protected) && mj.protected.length > 0;
      // Folder harness: the guard lives in the read-first rule's folder, not `docs/hooks/`.
      const guardPath = join(hooksDirOf(s.project.root), "guard.cjs");
      // Every repo, not only one that declares `protected`: the guard also carries the read-first latch and the delete,
      // push and secret latches (02-55 — the guard is the standard). A fresh init without it went unreported (2026-10-14).
      if (!existsSync(guardPath)) {
        console.log(`  guard: ⚠ NO machine guard yet${declared ? " although the marker declares `protected`" : ""} — layer ① rules and the read-first latch are words only`);
        console.log("      → run `zemory hook guard` to generate policy + guard (Rule_Gate_59_ReadFirst)");
      } else {
        // The guard does NOT refresh itself — every time zemory patches the guard, a repo that installed it keeps the LEAKY version until
        // someone REMEMBERS to rerun `hook guard`. Proposed in 05_TODO, turned into a machine check after the day with TWO
        // guard patch rounds (2026-08-20). Only reports files carrying the zemory mark that differ from today's generated version.
        const stale = guardDrift(s.project.root);
        if (stale.length) {
          console.log(`  guard: ⚠ guard OUT OF DATE vs today's \`hook guard\` output: ${stale.join(" · ")}`);
          console.log("      → run `zemory hook guard` again (the guard does not refresh itself; the matcher is kept)");
        } else {
          console.log(`  guard: ✓ ${relative(s.project.root, guardPath).replace(/\\/g, "/")} (runtime wiring: see \`zemory hook guard\`)`);
        }
        // The WIRING, not just the files: a tool missing from the matcher never reaches the guard at all (2026-10-07).
        const settingsPath = join(s.project.root, ".claude", "settings.json");
        const gaps = guardMatcherGaps(existsSync(settingsPath) ? readFileSync(settingsPath, "utf8") : null);
        if (gaps === null) {
          console.log("  guard wiring: ✗ .claude/settings.json does not run guard.cjs — the guard exists but nothing calls it");
          console.log("      → run `zemory hook guard` (it wires PreToolUse itself since 3.7.5)");
          process.exitCode = 1;
        } else if (gaps.length) {
          console.log(`  guard wiring: ✗ the PreToolUse matcher skips ${gaps.join(" · ")} — those tools bypass every layer-① rule`);
          console.log(`      → run \`zemory hook guard\` (widens the matcher to ${GUARD_MATCHER})`);
          process.exitCode = 1;
        } else {
          console.log("  guard wiring: ✓ every guarded tool goes through guard.cjs");
        }
      }
    } catch {
      /* broken marker — validate/conform already report it, doctor does not repeat */
    }
  }

  console.log(
    `  plan: ${
      s.plan.needsReconcile
        ? `⚠ ${s.plan.detail} → agent reconcile (docs/agent/03_STRUCTURE.md §8 / \`zemory migrate\`)`
        : s.plan.exists
          ? `✓ ${s.plan.detail}`
          : "○ none yet"
    }`,
  );

  let failed = missing.length > 0 || !s.setup.complete;
  try {
    const runtime = createRuntime(loadContext(s.project.root!));
    console.log("  providers:");
    for (const provider of runtime.registry.all()) {
      console.log(`    ✓ ${provider.provides} → ${provider.name}`);
    }
  } catch (error) {
    failed = true;
    console.log(`  providers: ✗ ${error instanceof Error ? error.message : "invalid configuration"}`);
  }

  console.log("  features (tested):");
  for (const f of s.features) {
    const c = await runCheck(f.key);
    const mark = c.state === "on" ? "✓" : c.state === "off" ? "✗" : "○";
    console.log(`    ${mark} [${f.group}] ${f.label} — ${c.detail}`);
    if (!c.ok) failed = true;
  }

  // Store ↔ cloud sync area — the FULL version with directions (the `storage-safety` check above only
  // prints one line). `formatCloudReport` was written after the 04/08 incident (Drive swept the whole store + key up to the
  // cloud UNENCRYPTED) but sat orphaned with 0 calls since then (measured 2026-08-15 + 20) — a safety net for an incident
  // that REALLY HAPPENED that nobody printed. Wired in here; when clean it stays quiet (no extra line).
  try {
    const cloud = formatCloudReport(cloudSyncReport(currentMemoryDir(), { dbPath: currentMemoryDb() }));
    if (cloud.trim()) for (const line of cloud.split("\n")) console.log(`  ${line}`);
  } catch {
    /* fail-open — the storage-safety check above already has a place to report errors */
  }

  // Scratch folder — the user had nowhere to SEE how much it takes up (measured 2026-08-20:
  // 2.9 GB piled up while scratchTick had not run because the daemon still had old code). `dryRun` only reports.
  try {
    const sw = sweepScratchpads({ dryRun: true });
    if (sw.root) {
      const gb = (n: number): string => (n / 1024 ** 3).toFixed(2) + " GB";
      if (sw.removed.length) {
        const doomed = sw.removed.reduce((a, r) => a + r.bytes, 0);
        console.log(`  scratch: ○ ${gb(sw.totalBytes)} in scratch folders — scratchTick will clean ${sw.removed.length} session(s) (${gb(doomed)}) at the next 6-hour tick`);
      } else {
        console.log(`  scratch: ✓ ${gb(sw.totalBytes)} in scratch folders (within the cap)`);
      }
    }
  } catch {
    /* fail-open — a side report, it must not kill doctor */
  }

  // HP 18: the GM folder holds global_memory.db alone (+ SQLite's -wal/-shm). Until plan/24 §13 has moved the channel
  // blocks and the attachments out, those two are reported, not failed; anything else beside the db fails.
  try {
    const dir = dirname(currentMemoryDb());
    const extra = readdirSync(dir).filter((n) => !/^global_memory.db(-wal|-shm)?$/.test(n));
    const pending = new Set(["channel", "files"]);
    const bad = extra.filter((n) => !pending.has(n));
    if (bad.length) {
      failed = true;
      console.log(`  gm-folder: ✗ ${bad.join(", ")} beside global_memory.db — the GM folder holds the db alone (HP 18)`);
    } else if (extra.length) {
      console.log(`  gm-folder: ○ ${extra.join(", ")} still beside global_memory.db — leaves with plan/24 §13 (HP 18)`);
    } else {
      console.log("  gm-folder: ✓ global_memory.db alone");
    }
  } catch {
    /* fail-open — a side report, it must not kill doctor */
  }

  // Has the bundle LEFT THE MACHINE yet — incident 2026-08-11: the Drive client's queue was stuck, a 317 MB package +
  // a 1.63 GB handover copy sat still for 3 DAYS while `memory sync` kept reporting "exported" successfully.
  // "Written into the Drive folder" ≠ "uploaded to the cloud"; the gap between the two fails silently so
  // someone must watch it (plan/18 facet ⑨). Reads the client's REGISTER (read-only, fail-open) — user approved 24/08.
  try {
    const dd = getDriveDir();
    if (dd) {
      const up = uplinkReport(dd);
      const hrs = (ms: number): string => (ms / 3_600_000).toFixed(1);
      if (up.stuck.length) {
        failed = true;
        const worst = up.stuck[0];
        console.log(
          `  uplink: ✗ ${up.stuck.length} bundle(s) have NOT left this machine for over ${(uplinkStaleMs() / 60_000).toFixed(0)} min` +
            ` — oldest ${hrs(worst.ageMs)} h: ${worst.file} (${(worst.sizeBytes / 1024 ** 2).toFixed(1)} MB).` +
            ` The sync client's queue is stuck; the other machine receives NOTHING. Open the Drive client to check/restart it.`,
        );
      } else if (!up.journalFound) {
        console.log(`  uplink: ○ could not check — ${up.inconclusive[0] ?? "cannot read the DriveFS journal"}`);
      } else if (up.pending.length) {
        console.log(`  uplink: ○ ${up.pending.length} bundle(s) uploading (younger than the threshold — normal)`);
      } else if (up.departed > 0) {
        console.log(`  uplink: ✓ every bundle on Drive has reached the cloud (${up.departed} file(s) confirmed by the client journal)`);
      }
    }
  } catch {
    /* fail-open — the register belongs to the client, a read error must not kill doctor */
  }

  if (failed) process.exitCode = 1;
}

/**
 * `zemory archive [--dry-run]` — tidies the two ledger files.
 *
 * 🔴 UNKNOWN FLAGS ARE REJECTED, NOT IGNORED. Before 2026-08-22 this function **took no arguments**, so every
 * flag fell into the void and the command RAN FOR REAL — a trap sprung twice in one session: `archive --help` moved
 * 5 entries + 6 items (the person typing thought they were reading help), then `archive --dry-run` printed *"moved 2 closed
 * item(s)"* and **really moved them** (the person typing thought they were previewing). This is a command that MOVES CONTENT between two
 * files, so the safe direction is **fail-closed**: if it does not understand, do nothing.
 */
export function cmdArchive(args: string[] = []): void {
  const flags = args.filter((a) => a.startsWith("-"));
  const unknown = flags.filter((f) => f !== "--dry-run");
  if (unknown.length) {
    console.log(`zemory archive: unknown flag: ${unknown.join(" ")}`);
    console.log("  usage: zemory archive [--dry-run]");
    console.log("  (--dry-run only counts, it writes nothing. This command MOVES content between two files,");
    console.log("   so an unknown flag is refused rather than ignored.)");
    process.exitCode = 1;
    return;
  }
  const dryRun = flags.includes("--dry-run");
  const root = findProjectRoot();
  if (!root) {
    console.log("zemory archive: not connected — run `zemory init` first.");
    process.exitCode = 1;
    return;
  }
  const ctx = loadContext(root);
  if (dryRun) console.log("zemory archive — DRY RUN: nothing will be written.");
  // Both per-session logs get trimmed: 06_CHANGES by oldest ENTRY, 05_TODO by
  // closed ITEM. They fill up at different rates, so each has its own threshold.
  // the ledgers by the names this repo really has (04_TODO / 05_CHANGES since the folder harness)
  const chName = basename(ledgerFile(harnessPathsAt(root).agent, "changes"));
  const todoName = basename(ledgerFile(harnessPathsAt(root).agent, "todo"));
  const r = archiveChanges(ctx, currentMemoryDb(), { dryRun });
  if (r.moved === 0) {
    if (r.skipped === "no-entries") {
      // Do NOT say "under threshold" here — the file is OVER it; the headings are the problem.
      console.log(
        `zemory archive: ${chName} = ${r.activeLines} lines (OVER threshold) but no dated entry was recognised.`,
      );
      console.log(
        "  Entry headings must look like `## [YYYY-MM-DD] — title` (square brackets). Fix them, then re-run.",
      );
    } else {
      console.log(
        `zemory archive: nothing to do (${chName} = ${r.activeLines} lines, under threshold).`,
      );
    }
  } else {
    // 🔴 A preview must say "WILL", not "did" — audit 25/09: dry-run printed "marked … archived" while
    // writing nothing, exactly the lying surface this flag was born to avoid.
    console.log(
      dryRun
        ? `zemory archive: would archive ${r.moved} old entr(ies).`
        : `zemory archive: marked ${r.moved} old entr(ies) archived in global_memory.db.`,
    );
    console.log(`  active ${chName} ${dryRun ? "would be" : "now"} ${r.activeLines} lines (history remains searchable).`);
  }
  const t = archiveTodo(ctx, currentMemoryDb(), { dryRun });
  if (t.moved === 0) {
    console.log(`  ${todoName} = ${t.activeLines} lines, 0 closed item(s) to move (this file has no threshold).`);
  } else {
    console.log(`  ${dryRun ? "would move" : "moved"} ${t.moved} closed item(s) to docs/archive/${todoName}.`);
    console.log(`  active ${todoName} ${dryRun ? "would be" : "now"} ${t.activeLines} lines (open work only).`);
  }
  // NEVER silent (2026-10-04): a 1,328-line ledger once answered "0 closed items" while holding 10+
  // closed hand-off blocks, and every agent read that as "clean". Say what was left and why.
  const leftClosed = t.flagged ?? [];
  if (leftClosed.length) {
    console.log(`  ${leftClosed.length} block(s) look closed but were NOT moved — close them by hand after checking:`);
    for (const fl of leftClosed.slice(0, 20)) {
      const why = fl.reason === "has-open-items" ? "still contains an open [ ] / [~] item" : "marked only with ✅ (numbered item or heading) — use [x] if it is really done";
      console.log(`    line ${fl.line}: ${why} — ${fl.text}`);
    }
    if (leftClosed.length > 20) console.log(`    … and ${leftClosed.length - 20} more`);
  }
  if ((t.handoffs ?? 0) > 1) {
    console.log(`  ${t.handoffs} hand-off blocks are still in ${todoName} — only the latest should remain; close or remove the older ones.`);
  }
}

/**
 * `zemory conform [--json] [--gate]` — scores the repo's ADHERENCE TO THE STANDARD.
 *
 * Unlike `validate` (is the harness docs set in the right shape): this command asks whether CODE + DOCS follow
 * the DECLARED standard. Scored for free by the machine, producing a short drift table for the agent to read (~a few hundred tokens)
 * instead of loading the whole graph (~56k tokens). `--gate` → exit 1 when there is a `blocking` item, for CI.
 */
/** `zemory paths check [--gate] [--strict] [--json] [--root <dir>] [--reset-baseline]` and
 *  `zemory paths sweep [--root <dir>]… [--json]` — plan/21.
 *  `check`: one project, full report + monitor. `--gate` flips the exit code on NEWLY dead (what the
 *  official UI row reports); `--strict` on any dead. `history`/`unresolved` never change the exit code.
 *  `sweep`: every connected project in the registry (or the given roots), monitor only, never exits ≠0 —
 *  this is what the scheduler runs every maintain chain so rot is caught when it happens. */
export function cmdPaths(args: string[]): void {
  if (args[0] === "sweep") return cmdPathsSweep(args.slice(1));
  if (args[0] === "fix") return cmdPathsFix(args.slice(1));
  if (args[0] !== "check") {
    console.log("usage: zemory paths check [--gate|--strict] [--json] [--root <dir>] [--reset-baseline] [--code]\n       zemory paths sweep [--root <dir>]... [--json]\n       zemory paths fix [--root <dir>] [--all] [--apply] [--json]   (default: dry-run, newly dead only)");
    process.exitCode = 1;
    return;
  }
  const ri = args.indexOf("--root");
  const root = ri >= 0 && args[ri + 1] ? resolve(args[ri + 1]) : findProjectRoot();
  if (!root) {
    console.log("zemory paths check: not connected — run `zemory init` first (or pass --root <dir>).");
    process.exitCode = 1;
    return;
  }
  // Phase 2 (plan/21 §4.1): strings in source code. Advisory until its filters are proven clean - a report only: no
  // monitor baseline (the phase-1 baseline must not shift), no exit code.
  if (args.includes("--code")) {
    const code = pathsCheck(loadContext(root), { code: true });
    if (args.includes("--json")) {
      console.log(JSON.stringify(code, null, 2));
      return;
    }
    console.log(`zemory paths check --code — dead paths in code strings, advisory (${root})`);
    console.log(`  ${pathsSummary(code)}`);
    for (const h of code.dead.slice(0, 60)) console.log(`      ${h.file}:${h.line}  ${h.text}`);
    if (code.dead.length > 60) console.log(`      … +${code.dead.length - 60}`);
    const byReason = new Map<string, number>();
    for (const h of code.unresolved) byReason.set(h.reason ?? "?", (byReason.get(h.reason ?? "?") ?? 0) + 1);
    if (byReason.size) console.log(`  · unresolved (${code.unresolved.length}): ${[...byReason.entries()].sort((a, b) => b[1] - a[1]).map(([k, n]) => `${k} ${n}`).join(" · ")}`);
    return;
  }
  const rep = monitorPaths(loadContext(root), { resetBaseline: args.includes("--reset-baseline") });
  const red = (args.includes("--gate") && rep.monitor.newlyDead.length > 0) || (args.includes("--strict") && !rep.ok);
  if (args.includes("--json")) {
    console.log(JSON.stringify(rep, null, 2));
    if (red) process.exitCode = 1;
    return;
  }
  console.log(`zemory paths check — dead paths in docs/config (${root})`);
  console.log(`  ${pathsSummary(rep)}`);
  console.log(`  monitor: ${monitorSummary(rep)}`);
  if (rep.monitor.newlyDead.length) {
    console.log(`\n  ✗ NEWLY DEAD (${rep.monitor.newlyDead.length}) — alive at the baseline, dead now (this is the rot signal):`);
    for (const h of rep.monitor.newlyDead.slice(0, 60)) console.log(`      ${h.file}:${h.line}  ${h.text}`);
  }
  console.log(`  roots judged: ${rep.roots.used.length}/${rep.roots.declared.length}` + (rep.roots.absent.length ? ` · absent here (skipped, not dead): ${rep.roots.absent.join(" · ")}` : ""));
  const CAP = 60;
  if (rep.dead.length) {
    console.log(`\n  ✗ DEAD (${rep.dead.length}) — under a declared root, target does not exist:`);
    for (const h of rep.dead.slice(0, CAP)) console.log(`      ${h.file}:${h.line}  ${h.text}`);
    if (rep.dead.length > CAP) console.log(`      … +${rep.dead.length - CAP}`);
  } else {
    console.log("\n  ✓ no dead paths.");
  }
  if (rep.history.length) {
    console.log(`\n  · historical (${rep.history.length}) — archive/attic/changelog/dated lines; a record, not a defect:`);
    for (const h of rep.history.slice(0, 8)) console.log(`      ${h.file}:${h.line}  ${h.text}`);
    if (rep.history.length > 8) console.log(`      … +${rep.history.length - 8}`);
  }
  if (rep.unresolved.length) {
    const byReason = new Map<string, number>();
    for (const h of rep.unresolved) byReason.set(h.reason ?? "?", (byReason.get(h.reason ?? "?") ?? 0) + 1);
    const parts = [...byReason.entries()].sort((a, b) => b[1] - a[1]).map(([k, n]) => `${k} ${n}`);
    console.log(`\n  · unresolved (${rep.unresolved.length}) — no verdict, by reason: ${parts.join(" · ")}`);
    for (const [reason] of [...byReason.entries()].sort((a, b) => b[1] - a[1]).slice(0, 4)) {
      const ex = rep.unresolved.filter((h) => h.reason === reason).slice(0, 2);
      for (const h of ex) console.log(`      [${reason}] ${h.file}:${h.line}  ${h.text || "(unreadable file)"}`);
    }
  }
  if (red) process.exitCode = 1;
}

/** `paths fix`: PROPOSE repairs (unique basename); write only with `--apply`. Dry-run is the default because a wrong
 *  rewrite is worse than a report — the same reason the UI needs a tick + click (plan/21 §5.6). */
function cmdPathsFix(args: string[]): void {
  const ri = args.indexOf("--root");
  const root = ri >= 0 && args[ri + 1] ? resolve(args[ri + 1]) : findProjectRoot();
  if (!root) {
    console.log("zemory paths fix: not connected — run `zemory init` first (or pass --root <dir>).");
    process.exitCode = 1;
    return;
  }
  const r = pathsFixProposals(loadContext(root), { newlyOnly: !args.includes("--all") });
  const apply = args.includes("--apply");
  const fixable = r.proposals.filter((p) => p.to);
  const results = apply ? fixable.map((p) => applyFix(root, { file: p.file, line: p.line, from: p.from, to: p.to as string })) : [];
  if (args.includes("--json")) {
    console.log(JSON.stringify({ root, proposals: r.proposals, applied: results }, null, 2));
    return;
  }
  console.log(`zemory paths fix — ${apply ? "APPLIED" : "dry-run"} (${root}) · ${args.includes("--all") ? "all dead" : "newly dead"}: ${r.proposals.length} · proposable ${fixable.length}`);
  for (const p of r.proposals) {
    const tag = p.to ? "→" : "—";
    console.log(`  ${p.to ? "✎" : "·"} ${p.file}:${p.line}  ${p.from}  ${tag}  ${p.to ?? p.reason + (p.candidates?.length ? " (" + p.candidates.join(" · ") + ")" : "")}`);
  }
  if (apply) {
    const ok = results.filter((x) => x.ok).length;
    console.log(`  applied ${ok}/${results.length}` + results.filter((x) => !x.ok).map((x) => `\n  ✗ ${x.file}:${x.line} ${x.error}`).join(""));
    if (ok !== results.length) process.exitCode = 1;
  } else if (fixable.length) {
    console.log("  (dry-run — pass --apply to write these; only that string on that line is replaced, EOL kept)");
  }
}

function cmdPathsSweep(args: string[]): void {
  const roots: string[] = [];
  for (let i = 0; i < args.length; i++) if (args[i] === "--root" && args[i + 1]) roots.push(resolve(args[++i]));
  const targets = roots.length ? roots : listKnownProjects().map((p) => p.root);
  const out: Array<{ root: string; newlyDead: number; dead: number; files: number; baselined: boolean; error?: string }> = [];
  for (const root of targets) {
    try {
      const r = monitorPaths(loadContext(root));
      out.push({ root, newlyDead: r.monitor.newlyDead.length, dead: r.dead.length, files: r.scanned.files, baselined: r.monitor.baselined });
    } catch (e) {
      // One broken project must not stop the sweep of the others (article 9).
      out.push({ root, newlyDead: 0, dead: 0, files: 0, baselined: false, error: e instanceof Error ? e.message : String(e) });
    }
  }
  if (args.includes("--json")) {
    console.log(JSON.stringify(out, null, 2));
    return;
  }
  console.log(`zemory paths sweep — ${out.length} project(s)`);
  for (const o of out) {
    const tag = o.error ? `✗ ${o.error}` : o.baselined ? `baseline · ${o.dead} legacy dead` : o.newlyDead ? `⚠ ${o.newlyDead} newly dead` : `✓ 0 newly dead`;
    console.log(`  ${tag.padEnd(28)} ${o.root}  (${o.files} files)`);
  }
}

export function cmdConform(args: string[]): void {
  if (args.includes("--layout")) return conformLayout(args);
  const root = findProjectRoot();
  if (!root) {
    console.log("zemory conform: not connected — run `zemory init` first.");
    process.exitCode = 1;
    return;
  }
  const rep = conform(root);
  if (args.includes("--json")) {
    console.log(JSON.stringify(rep, null, 2));
    if (args.includes("--gate") && !rep.ok) process.exitCode = 1;
    return;
  }
  const s = rep.stats;
  console.log(`zemory conform — conformance to the standard (${root})`);
  console.log(
    `  ${s.files} file(s) · slots used ${s.slotsUsed}/${s.slotsDeclared} · articles ${s.hpDieu} · skills ${s.skills}`,
  );
  if (!rep.items.length) {
    console.log("  ✓ no deviation from the standard.");
    return;
  }
  for (const it of rep.items) {
    console.log(`\n  ${it.level === "blocking" ? "✗" : "·"} ${it.title} (${it.count}) [${it.check}]`);
    for (const sm of it.samples) console.log(`      ${sm}`);
    if (it.count > it.samples.length) console.log(`      … +${it.count - it.samples.length}`);
    console.log(`      → ${it.fix}`);
  }
  if (args.includes("--gate") && !rep.ok) process.exitCode = 1;
}

/**
 * `zemory conform --layout [<root>] [--as drive|workspace|company] [--json]` - a data drive, its Workspace/ or one
 * organisation's folder against the HS layout structures (plan/32). The root is named the way the host names it; in the
 * Docker install it is read through the read-only data-root mount. With no root, the machine's declared tree root
 * (`treeRoot`, Struc_Disk_Data §Tree root) is checked; `--set-root <path>` declares it (`--set-root ""` clears it).
 */
function conformLayout(args: string[]): void {
  const setIdx = args.indexOf("--set-root");
  if (setIdx >= 0) {
    // one or more roots: `--set-root D:\ F:\ H:\` or `--set-root "D:\;F:\"`; `--set-root ""` clears
    const after = args.slice(setIdx + 1);
    const end = after.findIndex((a) => a.startsWith("--"));
    const roots = splitRoots((end < 0 ? after : after.slice(0, end)).join(";"));
    const missing = roots.filter((p) => !existsSync(toLocalPath(p) !== p ? toLocalPath(p) : resolve(p)));
    if (missing.length) {
      console.log(`zemory conform --layout --set-root: ${missing.join(" · ")} is not reachable here`);
      process.exitCode = 1;
      return;
    }
    setTreeRoot(roots);
    console.log(roots.length ? `zemory conform --layout: tree root(s) of this machine = ${roots.join(" · ")}` : "zemory conform --layout: tree root cleared");
    return;
  }
  const i = args.indexOf("--layout");
  const treeRoots = getTreeRoots();
  const explicit = args[i + 1] && !args[i + 1].startsWith("--") ? args[i + 1] : "";
  const asIdx = args.indexOf("--as");
  const as = asIdx >= 0 ? args[asIdx + 1] : "";
  if (!explicit && !treeRoots.length) {
    console.log("usage: zemory conform --layout [<root>] [--as drive|workspace|company] [--json]");
    console.log("       zemory conform --layout --set-root <path> [<path> …]   (declare this machine's tree root(s) once)");
    process.exitCode = 1;
    return;
  }
  // no root on the command line: every declared root, each a whole tree (Struc_Disk_Data §One logical tree)
  for (const given of explicit ? [explicit] : treeRoots) conformLayoutRoot(given, treeRoots, as, args);
}

function conformLayoutRoot(given: string, treeRoots: string[], as: string, args: string[]): void {
  // map first: in the container `D:\` is a host path, and resolving it as a Linux path would make it relative
  const mapped = toLocalPath(given);
  const root = mapped !== given ? mapped : resolve(given);
  if (as && !(as in LAYOUT_STRUCTURE)) {
    console.log(`zemory conform --layout: --as must be one of ${Object.keys(LAYOUT_STRUCTURE).join(" · ")}`);
    process.exitCode = 1;
    return;
  }
  // the declared tree root is a drive-kind root wherever it sits (a folder, a OneDrive folder)
  const kind = (as as LayoutKind) || (treeRoots.some((r) => sameRoot(given, r)) ? "drive" : null) || layoutKindOf(given) || layoutKindOf(root);
  if (!kind) {
    console.log(`zemory conform --layout: cannot tell what ${given} is - add --as drive|workspace|company`);
    process.exitCode = 1;
    return;
  }
  if (!existsSync(root)) {
    console.log(`zemory conform --layout: ${given} is not reachable here${root !== given ? ` (${root})` : ""}`);
    process.exitCode = 1;
    return;
  }
  // read through a mount the folder's own name is gone: the host's path says whether it is a OneDrive folder
  const rep = checkLayout(root, kind, undefined, isCloudRoot(given) || isCloudRoot(root));
  const shown = rep.findings.map((f) => ({ ...f, path: toHostPath(f.path) }));
  if (args.includes("--json")) {
    console.log(JSON.stringify({ ...rep, root: given, findings: shown }, null, 2));
  } else {
    console.log(`zemory conform --layout — ${given} against ${rep.structure} (${rep.checked} folder(s) checked)`);
    if (!shown.length) console.log("  ✓ every folder sits in its slot.");
    for (const f of shown) console.log(`  ${f.level === "blocking" ? "✗" : "·"} [${f.check}] ${f.path}\n      → ${f.fix}`);
  }
  if (shown.some((f) => f.level === "blocking")) process.exitCode = 1;
}

export function cmdValidate(): void {
  const root = findProjectRoot();
  if (!root) {
    console.log("zemory validate: not connected — run `zemory init` first.");
    process.exitCode = 1;
    return;
  }
  const rep = validate(loadContext(root));
  console.log(`zemory validate — docs harness (${root})`);
  if (!rep.issues.length) {
    console.log("  ✓ no issues.");
    return;
  }
  for (const i of rep.issues) {
    const mark = i.level === "error" ? "✗" : i.level === "warn" ? "⚠" : "·";
    console.log(`  ${mark} ${i.msg}`);
  }
  if (!rep.ok) process.exitCode = 1;
}

/**
 * SHORTCUTS AT INSTALL TIME — describe clearly, then ASK (user settled 2026-09-15).
 *
 * Why ask here *and* in the app window: the install command is usually run by an agent/CI, **with no
 * person typing**. A prompt waiting on stdin there hangs the session — exactly the breakage `02_RULES` forbids. So:
 * with a real TTY, ask right here; without one, **do not ask**, just say the app will ask on first
 * open, and name the flags so a scripted install can decide on its own.
 *
 * Why describe rather than just ask: before this round zemory ALREADY created a Start Menu entry (for a long time), yet
 * no surface said so — the only label was *"Desktop shortcut"*. The user read it as "this feature
 * does not exist yet". Something that exists without anyone knowing is as good as not existing.
 */
function printShortcutPlan(): void {
  const st = desktopShortcutStatus();
  console.log("  Shortcuts to create (open the app in one click, NO black console window):");
  if (!st.supported) {
    console.log(`    · this platform is not supported yet — ${st.detail ?? ""}`);
    return;
  }
  const line = (label: string, t?: { path: string; exists: boolean }): void => {
    if (!t) return;
    console.log(`    · ${label.padEnd(10)} ${t.path}${t.exists ? "   [exists]" : ""}`);
  };
  line("Start Menu", st.startMenu);
  line("Desktop", st.desktop);
  console.log("    Remove/recreate any time: ⚙ Settings → Shortcuts. No registry changes, no service installed.");
}

/** Ask Y/n on a REAL TTY. Not a TTY ⇒ returns `null` (not asked), does NOT wait on stdin. */
function askYesNo(question: string): boolean | null {
  if (!process.stdin.isTTY || !process.stdout.isTTY) return null;
  try {
    // Read a line via fd 0 — `readline` needs the event loop, and this command runs synchronously.
    process.stdout.write(question);
    const buf = Buffer.alloc(64);
    const n = readSync(0, buf, 0, 64, null);
    const answer = buf.subarray(0, n).toString("utf8").trim().toLowerCase();
    return answer === "" || answer === "y" || answer === "yes" || answer === "c" || answer === "có";
  } catch {
    return null; // a failed read ⇒ treated as not asked, so the app asks again. Never blocks the install.
  }
}

// AGENTS.md = pure router (navigation). Laws/procedures live in docs/agent/*. Print short install steps + pointer.
export function cmdSetup(args: string[] = []): void {
  if (args[0] === "mcp") {
    cmdSetupMcp(args.slice(1));
    return;
  }
  // `npm i -g zemory` was printed here as step 1 until 2026-10-13 — that package is not on npm (404), so the very
  // first line of the help was a command that cannot run (measured on a fresh install).
  console.log("zemory setup — install & use:");
  console.log("  1. install from source            — README §Quickstart (`npm i -g zemory` does not work: not published to npm)");
  console.log("  2. zemory memory scan · zemory hook install · zemory memory embed --all — this machine's memory");
  console.log("  3. cd <project> && zemory init     — scaffold the harness (or `zemory ui` → Setup)");
  console.log("  4. zemory doctor                   — run INSIDE a project (it checks that project's harness)");
  console.log("  5. zemory setup mcp                — wire zemory into MCP-speaking agents (Claude Code/Desktop · Cursor · Windsurf · Gemini)");
  console.log("");
  printShortcutPlan();

  // Flags for a scripted install: decide firmly, no TTY needed.
  const forced = args.includes("--shortcut") ? true : args.includes("--no-shortcut") ? false : null;
  if (forced !== null) {
    const st = setDesktopShortcut(forced);
    setShortcutPrompted(true);
    console.log(`  → shortcuts ${forced ? "created" : "skipped"}${st.detail ? ` (⚠ ${st.detail})` : ""}`);
  } else if (getShortcutPrompted()) {
    console.log("  (already asked at a previous install — to change your mind, go to ⚙ Settings → Shortcuts)");
  } else {
    const yes = askYesNo("  Create Start Menu + Desktop shortcuts now? [Y/n] ");
    if (yes === null) {
      console.log("  (nobody is typing here ⇒ NOT asking — the app window will ask on first open.");
      console.log("   Scripted install: `zemory setup --shortcut` or `--no-shortcut`.)");
    } else {
      const st = setDesktopShortcut(yes);
      setShortcutPrompted(true);
      console.log(`  → shortcuts ${yes ? "created" : "skipped"}${st.detail ? ` (⚠ ${st.detail})` : ""}`);
    }
  }
  console.log("");
  console.log("Session entry point: AGENTS.md at the root (ask app/non-app before init). Rules + workflows (editing docs · reconcile · grill): docs/agent/* (02_RULES + 03_STRUCTURE Reconcile).");
}

/** `zemory setup mcp [agent] [--force]` — registers zemory in the agent's MCP config.
 *
 *  Called BARE it only LISTS, writes nothing: these files live outside the project, and `02_RULES
 *  §Phạm vi` puts "writing outside" at the forbidden-by-default level. The agent must be named explicitly before it writes. */
function cmdSetupMcp(args: string[]): void {
  const root = currentProjectRoot();
  const targets = agentTargets(root);
  const force = args.includes("--force");
  const pick = args.find((a) => !a.startsWith("--"));
  if (!pick) {
    console.log("zemory setup mcp — wire zemory into MCP-speaking agents (LIST only; name an agent to write)");
    for (const t of targets) {
      const state = inspectAgent(t);
      const mark = state === "wired" ? "✓ wired" : state === "stale" ? "⚠ wired, file missing" : state === "present-not-wired" ? "○ file present, not wired" : state === "bad-json" ? "⚠ broken JSON file" : t.path ? "· no file yet" : "· not installed";
      const memo: Record<string, string> = {
        installed: "✓ protocol installed",
        stale: "○ protocol outdated",
        absent: "○ no protocol yet",
        "no-file": "· no file yet",
        "broken-marker": "⚠ broken block",
        unsupported: "— not applicable",
      };
      console.log(`  ${mark.padEnd(26)} ${t.id.padEnd(15)} ${t.path ?? `(not found: ${t.candidates[0]})`}`);
      const memoWhere = t.memo ?? t.memoCandidates[0];
      console.log(
        `  ${" ".repeat(26)} ${"↳ protocol".padEnd(15)} ${memo[inspectProtocol(t)]}` +
          (memoWhere ? ` — ${memoWhere}` : t.memoWhy ? ` (${t.memoWhy})` : ""),
      );
    }
    // Claude Code's per-machine line (`claude mcp add -s user`): judged, never written here (see claudeUserLine)
    let userCfg: unknown;
    try {
      userCfg = JSON.parse(readFileSync(CLAUDE_USER_CONFIG(), "utf8"));
    } catch {
      userCfg = null; // no file, or a file Claude Code is rewriting this instant: reported as not wired
    }
    const user = claudeUserLine(userCfg, readInstallChoice()?.runtime ?? null);
    const userMark: Record<string, string> = {
      absent: "· not wired",
      wired: "✓ wired",
      "file-missing": "⚠ wired, file missing",
      "docker-on-native": "⚠ Docker line, native PC",
      "native-on-docker": "⚠ native line, Docker PC",
    };
    console.log(`  ${userMark[user.state].padEnd(26)} ${"claude-code".padEnd(15)} ${CLAUDE_USER_CONFIG()} (user scope)`);
    if (user.state !== "absent" && user.state !== "wired") {
      // `claude mcp add … -- <command> <args>`, not `add-json '<json>'`: Windows PowerShell 5.1 strips the double quotes
      // inside a JSON argument handed to a native program, so the JSON form only works from Git Bash
      const e = serverEntry("user");
      // every argument double-quoted, forward slashes: an unquoted C:\path loses its backslashes in Git Bash (review 23/11)
      const q = (s: string): string => `"${s.replace(/\\/g, "/").replace(/"/g, '\\"')}"`;
      console.log(`  ${" ".repeat(26)} ${"↳ fix".padEnd(15)} claude mcp remove zemory -s user`);
      console.log(`  ${" ".repeat(26)} ${"".padEnd(15)} claude mcp add -s user zemory -- ${[e.command, ...e.args].map(q).join(" ")}`);
    }
    console.log("");
    console.log("  write to one agent:  zemory setup mcp <agent> [--force]");
    console.log("  valid agents:        " + targets.map((t) => t.id).join(" · "));
    console.log("  each write does TWO things: declares the server + installs the PROTOCOL for when to call memory (`--no-protocol` skips the second)");
    console.log("  always backs up to .bak before writing · NEVER touches other servers in the file");
    console.log("  cannot be wired automatically yet (wire by hand): " + UNSUPPORTED.map((u) => `${u.id} — ${u.why}`).join(" · "));
    // 🔄 REVERSED 2026-08-27 — measured on a real machine, the old clause was WRONG.
    // The old sentence: "Cowork CANNOT use MCP: it runs in its own virtual machine, it cannot reach `zemory`
    // on the real machine." It was written AT THE SAME TIME as the MSIX path hole (`mcpsetup.ts`), so it could never
    // be tested — and nobody tested it again. Acceptance 27/08: connected MCP to Claude Desktop (the Store version)
    // then asked in a COWORK session ⇒ it listed all of `mcp__zemory__memory_*` and `memory_stats`
    // returned the RIGHT shared store: `messages` 303,977 — an exact match with the count taken at the same moment on the
    // real machine, while the count 30 minutes earlier was 303,434. Matching a number that is CHANGING exactly is
    // proof it reads the LIVE store, not a copy.
    console.log("  ⓘ Cowork CAN use MCP through Claude Desktop (accepted 2026-08-27): wire `claude-desktop`");
    console.log("    and a Cowork session sees `mcp__zemory__memory_*` and reads the REAL shared store, not a copy.");
    return;
  }
  const target = targets.find((t) => t.id === pick);
  if (!target) {
    console.log(`zemory setup mcp: unknown agent "${pick}". Valid: ${targets.map((t) => t.id).join(" · ")}`);
    process.exitCode = 1;
    return;
  }
  const r = wireAgent(target, force);
  const why: Record<string, string> = {
    already: "already wired (use --force to overwrite)",
    "no-parent-dir": "config folder not found — this agent does not seem to be installed on this machine",
    "bad-json": "the config file is not valid JSON — NOT overwritten, fix it by hand first",
  };
  if (r.wrote) {
    console.log(`zemory setup mcp — ${r.reason === "replaced" ? "overwrote" : "wired"} zemory into ${target.label}`);
    console.log(`  server:   ${target.path}`);
    const e = serverEntry(target.scope);
    console.log(`  launch:   ${[e.command, ...e.args].join(" ")}`);
    if (r.backup) console.log(`  backup:   ${r.backup}`);
  } else {
    console.log(`zemory setup mcp — server NOT written: ${why[r.reason] ?? r.reason}`);
    console.log(`  server:   ${target.path ?? `(not found: ${target.candidates[0]})`}`);
    if (r.reason === "bad-json") process.exitCode = 1;
  }

  // Second clause: registering the server only gives the agent the TOOLS; the new instruction makes it KNOW WHEN to call.
  if (!args.includes("--no-protocol")) {
    const p = writeProtocol(target);
    const pw: Record<string, string> = {
      added: "protocol installed",
      updated: "protocol updated (the old copy was replaced in place)",
      already: "protocol is already the latest version",
      "broken-marker": "⚠ the old block is missing its closing marker — NOT written, fix it by hand and run again",
      "no-parent-dir": "folder not found — this agent does not seem to be installed",
      unsupported: `not applicable${target.memoWhy ? ` (${target.memoWhy})` : ""}`,
    };
    console.log(`  protocol: ${pw[p.reason] ?? p.reason}`);
    if (p.path) console.log(`            ${p.path}`);
    if (p.backup) console.log(`            backup: ${p.backup}`);
    if (p.reason === "broken-marker") process.exitCode = 1;
  }
  if (r.wrote) console.log("  → restart that agent so it loads the new server.");
}

export function cmdStructure(): void {
  console.log(
    [
      "zemory — repo structure standard. FULL spec (per-line tree + routing + convention): docs/agent/03_STRUCTURE.md",
      "",
      "  TWO standards — pick by project type at init (recorded as `\"profile\"` in docs/.harness.json):",
      "  ① APP (runnable code you build & maintain, default) — `zemory init`. Required (4): backend/(code) · frontend/ · docs/ · AGENTS.md.",
      "  ② NON-APP (deliverable assets: BI/report · data · docs-only · design) — `zemory init --non-app`.",
      "     Required (3): docs/ · AGENTS.md · ≥1 deliverable (reports/|models/|content/|design/). No backend/frontend.",
      "     Adds tasks/ · templates/ · data/{extract,adhoc,<task>} · pull/fill/upload playbooks · 0 UI rules.",
      "  Each project's docs/agent/03_STRUCTURE.md IS its profile's standard (scaffolded from docs_template/{app,nonapp}/).",
      "  Everything else is [opt] — create when the concern exists (never a pile of empty folders).",
      "  6 non-code kinds (never mix): assets=media · resources=bundled-tracked · config=operator-files · data=runtime-gitignored · external=cloned-code · attic=backup.",
      "  3 'connections': api/=you expose · integrations/=external SaaS · store/=DATABASE (remote/cloud/internal). external/=cloned code.",
      "  1 NAME per concern (own standard: store/ not db|models); only a framework may force a name (Next pages/, Django models/).",
      "  Source = git tracked; output / runtime / secret = GITIGNORED.",
      "",
      "  Full per-line tree + routing table + all conventions → docs/agent/03_STRUCTURE.md",
      "  Refactor a repo to this → docs/agent/03_STRUCTURE.md (Reconcile section)   ·   drift check → `zemory validate`",
      "",
      "docs harness (.md is the SOURCE — file wins; DB doc/section/changelog = derived search index):",
      "  docs/agent/01_CONSTITUTION.md — per-app constitution: architectural invariants (user-owned)",
      "  docs/agent/02_RULES.md      — work rules, generic across projects",
      "  docs/agent/03_STRUCTURE.md  — repo structure standard (+ §8 Reconcile)",
      "  docs/agent/04_SKILLS.md     — skill REGISTRY (one line per skill); playbooks live in .claude/skills/",
      "  docs/agent/05_TODO.md       — backlog",
      "  docs/agent/06_CHANGES.md    — changelog",
      "  docs/plan/*.md              — specs (00_overview + numbered specs)",
      "  .claude/skills/<name>/SKILL.md — one playbook per folder, auto-loaded by its `description`",
      "  <repo>/data/global_memory.db        — memory (episodic sessions) + derived docs INDEX (rebuilt from .md)",
      "",
      "  Index: `zemory docs ls` · `plan ls` · `plan search` · `changelog ls`.",
    ].join("\n"),
  );
}

export function cmdGrill(): void {
  console.log(
    [
      "zemory grill — interrogate the plan BEFORE building (workflow feature).",
      "",
      "  Rules:",
      "    1. Ask ONE question at a time; wait for the answer.",
      "    2. Each question carries the agent's recommended answer.",
      "    3. Walk every branch of the decision tree; resolve dependencies.",
      "    4. If the codebase/docs answer it, read — don't ask.",
      "    5. Build only when the tree is clean. Record durable decisions.",
    ].join("\n"),
  );
}

export function cmdReindex(): void {
  const root = currentProjectRoot();
  // ADAPT v2 · N2 — the harness home comes from the MARKER. The previous version hard-joined `docs/plan` and
  // `docs/agent`, so a repo with its harness in `harness/` ran `reindex` into an EMPTY index
  // without any error: the command printed "0 plan doc" as if the repo had no specs. The path written into
  // the index must also be the REAL path, otherwise `plan search` returns paths that do not exist.
  const hp = harnessPathsAt(root);
  // NOT normalised to `/`: the index currently stores paths with the OS separator (measured 2026-08-07 —
  // this repo's 23 doc rows are all of the form `docs\agent\…`), and every LOOKUP joins with `join` too.
  // Changing one end to posix would spawn DUPLICATE doc rows for the same file, and then `plan ls`/`plan search`
  // looking up one form would not match the other. Moving to posix would be a separate migration
  // (changing the old index too), not the job of the literal sweep.
  const rel = (p: string) => relative(root, p);
  const planDir = hp.plan;
  let files: string[] = [];
  try {
    files = readdirSync(planDir).filter((f) => f.endsWith(".md"));
  } catch {
    /* no docs/plan */
  }
  let sections = 0;
  for (const f of files) {
    const r = importDoc(join(planDir, f), rel(join(planDir, f)), root, "plan");
    sections += r.sections;
    if (!r.roundTrip) console.log(`  ⚠ ${f} — round-trip diff (unusual structure; indexed anyway)`);
  }
  // Harness docs are searchable content too — the backlog especially. Before this,
  // `reindex` covered docs/plan/* and 06_CHANGES only, so 05_TODO (the biggest file
  // in docs/agent) was reachable by grep alone, and its archive doubly so. Indexed
  // under their own `kind` so they stay distinguishable from plan specs.
  // 06_CHANGES is excluded on purpose: it has a dedicated changelog lane and would
  // otherwise be indexed twice.
  const agentDir = hp.agent;
  const arcDir = hp.archive;
  const mdIn = (dir: string) => {
    try {
      return readdirSync(dir).filter((f) => f.endsWith(".md") && !(LEDGER_NAMES.changes as readonly string[]).includes(f));
    } catch {
      return [];
    }
  };
  let agentDocs = 0;
  for (const f of mdIn(agentDir)) {
    importDoc(join(agentDir, f), rel(join(agentDir, f)), root, "agent");
    agentDocs++;
  }
  for (const f of mdIn(arcDir)) {
    importDoc(join(arcDir, f), rel(join(arcDir, f)), root, "agent-archive");
    agentDocs++;
  }

  // Dead plans keep their searchability. Moving a DROPPED/superseded spec out of
  // docs/plan/ takes it off the per-session read, but the reasoning in it is still worth
  // finding — the same warm-tier deal already given to the changelog and the backlog.
  // Only this one folder is indexed, not attic/ at large (attic also holds retired
  // source, cockpit HTML, rescue dumps — none of that belongs in a docs search).
  const deadDir = join(root, "attic", "dead-plans");
  let deadDocs = 0;
  for (const f of mdIn(deadDir)) {
    importDoc(join(deadDir, f), join("attic", "dead-plans", f), root, "plan-archive");
    deadDocs++;
  }

  // Prune rows whose source .md no longer exists (article 3 — FILE WINS: the index is
  // derived, so a row with no file behind it is a lie). Nothing did this before, so
  // moving the three dead plans to attic/ on 2026-07-29 left `plan search "quota-safe"`
  // answering with `docs\plan\03_….md` — a path that no longer existed. A stale hit is
  // worse than a miss: it sends the reader to a file that is not there.
  const pruned = pruneMissingDocs(root);

  const chPath = hp.changes;
  const ch = existsSync(chPath) ? importChangelog(chPath, root, undefined, { replace: true }) : 0;
  // The ARCHIVE is a source file too — outside the per-session read, but git-tracked
  // and rebuildable. Index it as its own tier so old decisions stay searchable
  // (plan/02 §3). Skipping this is why `changelog search` used to miss everything
  // older than the last trim.
  const chArc = ledgerFile(arcDir, "changes");
  const arc = existsSync(chArc)
    ? importChangelog(chArc, root, undefined, { replace: true, archived: true })
    : 0;
  console.log(
    `zemory reindex — ${files.length} plan doc(s) · ${agentDocs} harness doc(s) · ${deadDocs} dead plan(s) (attic/dead-plans) · ${sections} section(s) · ${ch} changelog entr(ies) + ${arc} archived → search index (reads .md, NEVER writes back).` +
      (pruned ? `\n  pruned ${pruned} orphan doc row(s) (the .md file is no longer on disk).` : ""),
  );
}

// zemory graph — file-level graph queries (plan 13 §9 Phase A/B).
//   impact <file>   ADVISORY blast-radius: importers (direct + transitive) + hub flag.
//   fitness [--gate] deterministic health metrics; --gate exits 1 on failure (CI).


/**
 * `zemory todo verify` — re-measures each `05_TODO` item against the CODE, prints a DRIFT table.
 *
 * Gate: exit 1 when there is drift, so it can be wired into `npm run check` like every other gate. The law
 * `02_RULES §Hành xử` demands "auditing the ledger = re-measuring"; this command is the MACHINE part of that demand.
 */
export function cmdTodoVerify(args: string[]): void {
  const sub = args[0];
  if (sub && sub !== "verify") {
    console.log("usage: zemory todo verify");
    console.log("  Re-measures every 05_TODO item against the code (do the files/symbols/endpoints it names really exist).");
    process.exitCode = 1;
    return;
  }
  const root = currentProjectRoot();
  try {
    const rep = verifyTodo(root);
    console.log(formatTodoVerify(rep));
    if (rep.findings.length) process.exitCode = 1;
  } catch (error) {
    console.log(`zemory todo verify: ${error instanceof Error ? error.message : "failed"}`);
    process.exitCode = 1;
  }
}
