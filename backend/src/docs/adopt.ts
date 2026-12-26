// Adopt — idempotent, NON-DESTRUCTIVE harness setup. Used by `init`, `sync`,
// and the UI "Sync docs" button. It ensures .harness.json exists and gap-fills
// MISSING template docs only. It NEVER overwrites an existing file.
//
// Section-level reconciliation (a file exists but is missing parts) needs
// judgment, so it is NOT done here — that is the agent-assisted `migrate` path.

import {
  copyFileSync,
  existsSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  renameSync,
  writeFileSync,
} from "node:fs";
import { basename, dirname, join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import { openMemory } from "../memory/db.js";
import { CONFIG_FILE, findMarker, harnessPathsAt, loadContext, readMarker, appVersion } from "../core/config.js";
import { guardDrift } from "./guard-gen.js";
import { isFolderHarness } from "./store.js";
import { LAW_SHELF } from "./harness-names.js";
import type { HarnessConfig, StructureProfile } from "../core/types.js";
import { rememberProject } from "../projects.js";
import { readChannelVersion } from "../memory/share.js";
import { type AppUpdate, aheadOfRepo, pickUpdate, readUpdateCache } from "../update/remote-version.js";
import { getDriveDir } from "../config/settings.js";

const HERE = dirname(fileURLToPath(import.meta.url));
/** The five templates of the file harness (05_app · 03_nonapp · 01_cowork_basic · 02_cowork_memory · 04_adapt), kept
 *  in attic/legacy-templates since the sets in docs_template/ replaced them (plan/28 §0p F): the file-harness `init` /
 *  `sync` still scaffold from them, kit-migrate compares a repo's rules against them, and they are the reference that
 *  tells whether the new sets reproduce what every repo received. Deleted once every repo is moved. */
export const TEMPLATE_DIR = join(HERE, "..", "..", "attic", "legacy-templates");

/** The template subtree for a profile (defaults to app). `init`/`sync` scaffold
 *  from here and the UI loads it for reference. The profile value "non-app" (with
 *  the hyphen the type uses) maps to the folder `03_nonapp` (slot names carry no
 *  hyphen — 03_STRUCTURE convention; the LEADING digit here is the bundle-order
 *  prefix, unrelated). */
export function templateDir(profile: StructureProfile = "app"): string {
  return join(TEMPLATE_DIR, profile === "non-app" ? "03_nonapp" : "05_app");
}

/** A template set found in `docs_template/`. */
export interface TemplateBundle {
  /** Folder name, e.g. `04_adapt`. */
  dir: string;
  /** `harness` = a full docs tree (has `agent/`) · `kit` = a distribution package (BOOTSTRAP/README…). */
  kind: "harness" | "kit";
  /** Whether this set has any path for the app to reach it (currently mapped by `templateDir`). */
  wired: boolean;
  /** The profile that `init`/`sync` pours this set out for — `null` when the set cannot be poured.
   *  INFERRED from `templateDir` itself, so changing the mapping there makes the UI label follow at once. */
  profile: StructureProfile | null;
  /**
   * A set that is READABLE but CANNOT be poured out — `init`/`sync` do not reach it.
   *
   * INFERRED from `kind` + `wired`, **not a hand-typed list** (a hand-typed list is what will
   * drift — same lesson as `SYS_CHECKS` vs `FEATURES`). User settled 2026-09-17: `04_adapt` stands in this tier,
   * so the reminder row on the Features screen NO LONGER treats it as a gap.
   *
   * ⚠ The consequence must be said, not left implicit: if a reference set has its own skill (`04_adapt` ships
   * `.claude/skills/adopt/`) then **no repo receives that skill through `init`** — the user reads it
   * in the app and copies it by hand. That is the price of this tier, and the label must say exactly that.
   */
  reference: boolean;
}

/** File extensions READABLE in the docs viewer of the Harness screen. Images/`.docx`/scripts cannot be opened
 *  with `stdMd`, so they do not go into the tree — the tree must hold only things that can be viewed with a click. */
const BUNDLE_DOC_EXT = [".md", ".json"];

/** Whether a path goes into the docs tree of a template set. Skips image folders and everything unreadable. */
function isBundleDoc(rel: string): boolean {
  const lower = rel.toLowerCase();
  return BUNDLE_DOC_EXT.some((ext) => lower.endsWith(ext));
}

/**
 * Lists the READABLE files of a template set, paths relative to that set's root.
 *
 * ⚠ Reads FROM DISK, not hand-typed — the docs tree in the UI used to be 8 hard-coded rows in `app.html`, so
 * `.claude/skills/*` (the 11 skills of `05_app`) **were never readable in the app** even though they are
 * part of the standard. Same class of bug as the two tree/routing tables that used to be hard-coded (missing 55/90 rows).
 *
 * Returns EMPTY when unreadable — the caller decides, this function does not throw (constitution article 9).
 */
export function listBundleDocs(dir: string): string[] {
  const base = join(TEMPLATE_DIR, dir);
  const out: string[] = [];
  const walk = (abs: string, prefix: string, depth: number): void => {
    if (depth > 4) return;
    // EXPLICIT type declaration: `ReturnType<typeof readdirSync>` picks the Buffer overload
    // (`Dirent<NonSharedBuffer>`), so `e.name` becomes a Buffer and every path join goes red.
    let entries: { name: string; isDirectory(): boolean }[];
    try {
      entries = readdirSync(abs, { withFileTypes: true });
    } catch {
      return;
    }
    for (const e of entries) {
      const rel = prefix ? `${prefix}/${e.name}` : e.name;
      if (e.isDirectory()) walk(join(abs, e.name), rel, depth + 1);
      else if (isBundleDoc(rel)) out.push(rel);
    }
  };
  walk(base, "", 0);
  return out.sort();
}

/**
 * Resolves a template set folder name to an absolute path — BLOCKS paths leading outside `docs_template/`.
 *
 * The check is "is this name in the list read from disk", NOT a hand-typed allowlist:
 * adding a set to disk makes it usable at once, and `..`/absolute paths never match a real folder
 * name so they are excluded without a special rule.
 */
export function templateBundleDir(dir: string): string | null {
  if (!listTemplateBundles().some((b) => b.dir === dir)) return null;
  return join(TEMPLATE_DIR, dir);
}

/**
 * READS the template folder at runtime — NO hand-typed list.
 *
 * ⚠ Why it is needed: `templateDir` maps exactly TWO names (`03_nonapp`, `05_app`), so any third template set onward
 * added to disk is **invisible to both the app and the gates** — no one uses it, no one watches it, and it quietly drifts
 * away from the shared shell. Measured 2026-09-17: the disk had 5 sets, only 2 were mapped; `04_adapt` was a full
 * harness tree that no gate compared with the other two (user: *"5 templates and still 2 of them are not
 * right, there should be a reminder mechanism… it must automatically read the template area"*).
 *
 * Returns EMPTY when the folder cannot be read — the caller decides, this function does not throw.
 */
export function listTemplateBundles(): TemplateBundle[] {
  let names: string[];
  try {
    names = readdirSync(TEMPLATE_DIR, { withFileTypes: true }).filter((e) => e.isDirectory()).map((e) => e.name).sort();
  } catch {
    return [];
  }
  const byProfile = new Map<string, StructureProfile>([
    [basename(templateDir("app")), "app"],
    [basename(templateDir("non-app")), "non-app"],
  ]);
  return names.map((dir) => {
    // A harness tree is recognised by its `agent/` folder — that is what `init`/`sync` copy out.
    const kind: TemplateBundle["kind"] = existsSync(join(TEMPLATE_DIR, dir, "agent")) ? "harness" : "kit";
    const profile = byProfile.get(dir) ?? null;
    return { dir, kind, wired: profile !== null, profile, reference: kind === "harness" && profile === null };
  });
}

export interface AdoptResult {
  createdConfig: boolean;
  added: string[];
  present: string[];
  docsRel: string;
  /** Existing docs don't match the standard → an agent must reconcile them. */
  needsReconcile: boolean;
  /** PRE-EXISTING plan/planning folders of the repo that the harness does NOT touch (ADAPT v2 · N1).
   *  They used to be silently `renameSync`-ed into `docs/plan`; now they are only reported for a person to
   *  decide. Empty is the normal case. Paths relative to the project root. */
  untouchedLegacyPlan: string[];
  /** ADAPT v2 · 4.2 — root entries (AGENTS.md/CLAUDE.md) that are the repo's OWN and do NOT
   *  mention the harness at all. A third state, which must be visible: "not linked" is quite different from
   *  "present" — if the harness cannot be loaded every rule inside becomes invisible. Each item
   *  comes with a suggested pointer line for the user (or the agent, after the user approves) to add. */
  entriesUnlinked: Array<{ file: string; pointer: string }>;
}

// The canonical agent docs (.md is source; DB = derived index). Anything else in docs/agent =
// non-standard → flag for agent reconciliation rather than gap-filling (which
// would create duplicates). 01_CONSTITUTION (2026-07-14) is the per-app
// supreme layer — each app's own architectural invariants (like Spec Kit's
// constitution.md), read BEFORE the generic working rules.
const STANDARD_AGENT = ["01_CONSTITUTION.md", "02_RULES.md", "03_STRUCTURE.md", "04_SKILLS.md", "05_TODO.md", "06_CHANGES.md"];

/** Files scaffolded at the project ROOT (everything else lives under docs/).
 *  Two doors into the same harness: AGENTS.md is the cross-vendor standard,
 *  CLAUDE.md exists because Claude Code reads only CLAUDE.md — it imports
 *  AGENTS.md rather than repeating it. */
const ROOT_ENTRIES = ["AGENTS.md", "CLAUDE.md"];

/**
 * Files at the template set ROOT that are NOT entry docs — poured verbatim, and **copied BYTE for BYTE**.
 *
 * Why separate from `ROOT_ENTRIES`: that list carries the meaning *"does the entry point to the harness yet"*
 * (`entryStates`), so stuffing a config file in there forces it to answer a question not meant for it.
 *
 * Why `copyFileSync` rather than read-then-write: the job of `.gitattributes` **is precisely to lock EOL**, so
 * it is the last file allowed to go through a read-text-then-reassemble round (`02_RULES §EOL`).
 *
 * 🔴 Caught by a GATE, not by eye: `.gitattributes` went into four template sets on 2026-09-21 (commit
 * `618f819`) but `init` did not pour it, so the *"init must pour EVERYTHING"* case of `adopt.test` went red — exactly why
 * that case exists (*"a file added to a template set that init does not copy leaves the harness set permanently incomplete"*).
 */
const ROOT_ASSETS = [".gitattributes"];

// Projects adopted the harness under older numberings:
//   gen-1 (pre 2026-07-09): 01_RULES / 02_TODO / 03_CHANGES (no STRUCTURE doc)
//   gen-2 (pre 2026-07-14): 01_RULES / 02_STRUCTURE / 03_TODO / 04_CHANGES
//   gen-3 (pre 2026-07-18): 01_CONSTITUTION / 02_RULES / 03_STRUCTURE / 04_TODO / 05_CHANGES
// The 04_SKILLS insert (2026-07-18) shifted the tail: TODO→05, CHANGES→06
// (STRUCTURE stays 03; 04_SKILLS is brand new → gap-filled from template, not
// renamed). A rename is purely mechanical (same content, same role) — do it
// automatically so old projects still gap-fill cleanly instead of being
// permanently flagged non-standard. Every target name is brand-new (never used
// by any earlier generation), so the renames can run in any order without
// collisions; the exists-guard below still protects the odd folder that carries
// two generations of the same doc.
const LEGACY_RENAME: Record<string, string> = {
  "05_CHANGES.md": "06_CHANGES.md",
  "04_CHANGES.md": "06_CHANGES.md", // gen-2
  "03_CHANGES.md": "06_CHANGES.md", // gen-1
  "04_TODO.md": "05_TODO.md",
  "03_TODO.md": "05_TODO.md", // gen-2
  "02_TODO.md": "05_TODO.md", // gen-1
  "02_STRUCTURE.md": "03_STRUCTURE.md",
  "01_RULES.md": "02_RULES.md",
};

/** ADAPT v2 · 4.2 — the state of ONE entry, three levels. "linked" also counts INDIRECT links:
 *  a CLAUDE.md holding only `@AGENTS.md` where AGENTS.md already points to the harness is linked too —
 *  that is exactly the "one source, two doors" shape zemory's own template ships, so reporting
 *  "not linked" for that case would be falsely flagging our own design (it happened on the reference repo).
 *  Fixpoint over the entry list (small, usually 2) — not limited to one level so we don't
 *  have to remember file order. ONE function for both adopt and doctor: two home-made copies would drift apart. */
export function entryStates(
  projectRoot: string,
  agentDirAbs: string,
  entriesAbs: string[],
): Array<{ file: string; state: "missing" | "linked" | "unlinked" }> {
  const agentRel = relative(projectRoot, agentDirAbs).replace(/\\/g, "/");
  const items = entriesAbs.map((abs) => {
    const file = relative(projectRoot, abs).replace(/\\/g, "/");
    if (!existsSync(abs)) return { file, content: null };
    return { file, content: readFileSync(abs, "utf8") };
  });
  const linked = new Set<string>();
  for (const it of items) {
    if (it.content === null) continue;
    if (it.content.startsWith("<!-- zemory") || it.content.includes(agentRel) || it.content.includes(agentRel.replace(/\//g, "\\"))) {
      linked.add(it.file);
    }
  }
  for (let grew = true; grew; ) {
    grew = false;
    for (const it of items) {
      if (it.content === null || linked.has(it.file)) continue;
      if ([...linked].some((l) => it.content!.includes(basename(l)))) {
        linked.add(it.file);
        grew = true;
      }
    }
  }
  return items.map((it) => ({
    file: it.file,
    state: it.content === null ? "missing" : linked.has(it.file) ? "linked" : "unlinked",
  }));
}

export const DEFAULT_CONFIG: HarnessConfig = {
  docs: "docs/agent",
  adapters: { memory: "global", search: "keyword" },
  thresholds: { changes_lines: 300, changes_keep: 180 },
};

/**
 * Ensure the project has a harness: create .harness.json if absent, then add
 * any template docs that are missing. Existing files are kept untouched.
 */
export function ensureHarness(projectRoot: string, profile?: StructureProfile): AdoptResult {
  const projectName = basename(projectRoot);
  // ADAPT v2 · N5 — uses the marker that ALREADY EXISTS (whatever rung of the ladder); only when the repo is not
  // linked yet is a new one created at the default path. Hard-wiring `docs/.harness.json` like the previous version would
  // spawn a SECOND marker for a repo that put its harness in `harness/` — two sources of truth.
  const configPath = findMarker(projectRoot) ?? join(projectRoot, CONFIG_FILE);
  let createdConfig = false;
  if (!existsSync(configPath)) {
    mkdirSync(dirname(configPath), { recursive: true });
    // Persist the profile ONLY for non-app; app stays the implicit default so
    // existing configs (and validate's non-app hint) behave exactly as before.
    const cfg = profile === "non-app" ? { ...DEFAULT_CONFIG, profile } : DEFAULT_CONFIG;
    writeFileSync(configPath, JSON.stringify(cfg, null, 2) + "\n");
    createdConfig = true;
  }
  const config = loadContext(projectRoot).config;
  // Effective profile: an explicit --non-app wins, else what the config records,
  // else app. It decides which template TREE we scaffold from.
  const effectiveProfile: StructureProfile =
    profile ?? (config.profile === "non-app" ? "non-app" : "app");
  // Applying --non-app to a config that predates it (or an app scaffold) records
  // the profile so validate/scaffold agree from now on.
  if (effectiveProfile === "non-app" && config.profile !== "non-app") {
    try {
      const raw = JSON.parse(readFileSync(configPath, "utf8")) as Record<string, unknown>;
      raw.profile = "non-app";
      writeFileSync(configPath, JSON.stringify(raw, null, 2) + "\n");
    } catch {
      /* leave as-is — validate still hints toward non-app */
    }
  }
  const tplBase = templateDir(effectiveProfile);
  const docsRel = config.docs ?? DEFAULT_CONFIG.docs;
  const docsDir = join(projectRoot, docsRel);
  const planDir = join(dirname(docsDir), "plan");

  mkdirSync(docsDir, { recursive: true });
  mkdirSync(planDir, { recursive: true });

  // ADAPT v2 · N1 (sovereignty) — does NOT move anything of the repo.
  //
  // The previous version gathered `docs/planning` + `<root>/plan` + `<root>/planning` into `docs/plan`
  // with `renameSync`. For OUR OWN repo that was handy; for an OUTSIDE repo it was the tool
  // moving other people's folders on its own right inside `init`/`sync` — data loss, and it directly
  // contradicts the ADAPT rule this very version ships (*"Name clash with something existing → change the HARNESS
  // path, not the repo's thing"*). Measured on 23 large repos (plan 08 §2): top-level `plan/`·
  // `planning/` = 0/23, i.e. this behaviour helps almost no one, but when it blows up
  // it blows up on data that cannot be rebuilt.
  //
  // Now: only READS and REPORTS. The old folders stay in place; the person/agent decides whether to merge or
  // not. This is a one-way decision — no flag is added to turn the move behaviour back on.
  const legacyPlanDirs = [
    join(dirname(docsDir), "planning"), // docs/planning (zemory's own old habit)
    join(projectRoot, "plan"),
    join(projectRoot, "planning"),
  ].filter((d) => d !== planDir && existsSync(d));

  const added: string[] = [];
  const present: string[] = [];
  const entriesUnlinked: Array<{ file: string; pointer: string }> = [];
  const fill = (srcDir: string, destDir: string, prefix: string) => {
    if (!existsSync(srcDir)) return;
    for (const file of readdirSync(srcDir)) {
      const target = join(destDir, file);
      if (existsSync(target)) {
        present.push(prefix + file); // NEVER overwrite
        continue;
      }
      const content = readFileSync(join(srcDir, file), "utf8").replace(/<PROJECT>/g, projectName);
      writeFileSync(target, content);
      added.push(prefix + file);
    }
  };

  // Normalize legacy filenames first (mechanical rename, same content) so an
  // old-numbered project doesn't get permanently flagged non-standard below.
  // These docs: .md is the source; the DB index is rebuilt by project_root +
  // path) — renaming the file alone would leave the DB row pointing at a path
  // that no longer exists, so the doc.path row moves too, in the same step.
  // Only a FILE harness: the folder harness (plan/28 §0q) gives 04_TODO / 05_CHANGES their current names, which this
  // older table would read as gen-3 names and move back.
  if (existsSync(docsDir) && !isFolderHarness(docsDir) && !existsSync(join(docsDir, LAW_SHELF))) {
    const renamed: Array<[string, string]> = [];
    for (const [oldName, newName] of Object.entries(LEGACY_RENAME)) {
      const oldPath = join(docsDir, oldName);
      const newPath = join(docsDir, newName);
      if (existsSync(oldPath) && !existsSync(newPath)) {
        renameSync(oldPath, newPath);
        renamed.push([oldName, newName]);
      }
    }
    if (renamed.length > 0) {
      const db = openMemory();
      for (const [oldName, newName] of renamed) {
        db.prepare(
          `UPDATE doc SET path=? WHERE project_root=? AND path=?
             AND NOT EXISTS (SELECT 1 FROM doc WHERE project_root=? AND path=?)`,
        ).run(join(docsRel, newName), projectRoot, join(docsRel, oldName), projectRoot, join(docsRel, newName));
      }
      db.close();
    }
  }

  // App = mechanical only. Decide scaffold vs flag-for-agent:
  //   • empty docs           → scaffold the standard template (fresh).
  //   • only standard files  → gap-fill any missing standard ones (safe).
  //   • non-standard present → DON'T touch — flag needsReconcile; the agent
  //     reads docs/agent/03_STRUCTURE.md §8 and reconciles to standard
  //     (docs ls → rm dupes → render). Avoids the duplicate mess.
  const agentMd = existsSync(docsDir) ? readdirSync(docsDir).filter((f) => f.endsWith(".md")) : [];
  const nonStandard = agentMd.filter((f) => !STANDARD_AGENT.includes(f));
  let needsReconcile = false;
  if (agentMd.length === 0) {
    fill(join(tplBase, "agent"), docsDir, ""); // fresh scaffold (profile tree)
    fill(join(tplBase, "plan"), planDir, "plan/");
  } else if (nonStandard.length === 0) {
    fill(join(tplBase, "agent"), docsDir, ""); // all-standard → gap-fill missing only
  } else {
    needsReconcile = true; // existing non-standard docs → agent must reconcile
    for (const f of agentMd) present.push(f);
  }
  // conform requires docs/plan/00_overview.md on every repo. The plan template above lands only on a fresh scaffold, so a
  // repo whose docs/agent already had files and whose docs/plan was emptied stayed red for good (Tools, PC 24/11). The
  // overview stands alone in docs/plan - gap-fill it whatever branch ran; never overwrite.
  const overviewSrc = join(tplBase, "plan", "00_overview.md");
  const overviewDst = join(planDir, "00_overview.md");
  if (existsSync(overviewSrc) && !existsSync(overviewDst)) {
    writeFileSync(overviewDst, readFileSync(overviewSrc, "utf8").replace(/<PROJECT>/g, projectName));
    added.push("plan/00_overview.md");
  }

  // Root entries — thin pointers only; the whole harness stays inside docs/.
  //   AGENTS.md  the cross-vendor standard (agents.md): read by Codex, Cursor,
  //              Copilot, Gemini CLI, Aider, Windsurf and ~60 others.
  //   CLAUDE.md  Claude Code reads CLAUDE.md and NOT AGENTS.md (its docs say so
  //              outright), so without this file the harness entry never
  //              auto-loads in Claude Code. It only imports AGENTS.md — one
  //              source, two doors, no duplicated content.
  for (const entry of ROOT_ENTRIES) {
    const src = join(tplBase, entry);
    const dst = join(projectRoot, entry);
    if (!existsSync(src)) continue;
    const fresh = readFileSync(src, "utf8").replace(/<PROJECT>/g, projectName);
    if (!existsSync(dst)) {
      writeFileSync(dst, fresh);
      added.push(entry);
    } else {
      // 🔴 Does NOT overwrite — not even files carrying the `<!-- zemory` mark. The old branch treated that mark as "a purely machine-generated file"
      // and replaced the WHOLE FILE whenever it differed from the template by one character. Wrong: the harness itself tells repos to ADD lines to the
      // trigger table of AGENTS.md whenever they have their own skill (`04_SKILLS §4`). Caught red-handed 2026-09-19 by a real
      // test of the "Update repo" button: `Dept_FIN` lost 2 of its own skill rows (`pbip`, `pbi-classic`) and the title
      // `# PBI_FIN` was changed to the FOLDER name. The standard fix for existing files goes through the three-way merge
      // (`docs/standard.ts`), which keeps the text the repo wrote itself — the overwrite path here no longer has a reason to exist.
      present.push(entry);
    }
  }
  // Root files that are not entry docs (see `ROOT_ASSETS`) — same NO-overwrite rule.
  for (const asset of ROOT_ASSETS) {
    const src = join(tplBase, asset);
    const dst = join(projectRoot, asset);
    if (!existsSync(src)) continue;
    if (existsSync(dst)) {
      present.push(asset);
      continue;
    }
    copyFileSync(src, dst);
    added.push(asset);
  }

  // ADAPT v2 · 4.2 — the repo's OWN copy (43% of large repos already have an AGENTS.md): NOT
  // overwritten (N1), but also NOT allowed to vanish without a trace as before — an entry that does not point to the harness
  // means nothing inside is ever loaded, and no one knows. Computed AFTER the scaffold round
  // so INDIRECT links (CLAUDE.md → @AGENTS.md → harness) are visible.
  {
    const agentRel = relative(projectRoot, docsDir).replace(/\\/g, "/");
    for (const st of entryStates(projectRoot, docsDir, ROOT_ENTRIES.map((e) => join(projectRoot, e)))) {
      if (st.state !== "unlinked") continue;
      entriesUnlinked.push({
        file: st.file,
        pointer: `> The harness of this repo: read \`${agentRel}/\` (start with \`01_CONSTITUTION.md\`) before any work.`,
      });
    }
  }

  // Skills — one folder per playbook under .claude/skills/ (Phase 3, 2026-07-31).
  // They live OUTSIDE docs/ because that is where Claude Code looks for them, and
  // they must be scaffolded here: 04_SKILLS is only a registry now, so skipping this
  // step would scaffold a harness whose registry names playbooks that do not exist.
  // Same never-overwrite rule as everything else, and `reference/`+`scripts/`
  // subfolders come along because a skill that lost its resources is a broken skill.
  const skillSrcRoot = join(tplBase, ".claude", "skills");
  if (existsSync(skillSrcRoot)) {
    const copyTree = (srcDir: string, dstDir: string, prefix: string) => {
      mkdirSync(dstDir, { recursive: true });
      for (const entry of readdirSync(srcDir, { withFileTypes: true })) {
        const src = join(srcDir, entry.name);
        const dst = join(dstDir, entry.name);
        const rel = prefix + entry.name;
        if (entry.isDirectory()) {
          copyTree(src, dst, rel + "/");
          continue;
        }
        if (existsSync(dst)) {
          present.push(rel);
          continue;
        }
        writeFileSync(dst, readFileSync(src, "utf8").replace(/<PROJECT>/g, projectName));
        added.push(rel);
      }
    };
    copyTree(skillSrcRoot, join(projectRoot, ".claude", "skills"), ".claude/skills/");
  }

  rememberProject(projectRoot);
  return {
    createdConfig,
    added,
    present,
    docsRel,
    needsReconcile,
    untouchedLegacyPlan: legacyPlanDirs.map((d) => relative(projectRoot, d).replace(/\\/g, "/")),
    entriesUnlinked,
  };
}

function stamp(): string {
  const d = new Date();
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}`;
}

export interface FreshResult extends AdoptResult {
  renamedTo: string | null;
  renamedPlanTo: string | null;
}

/**
 * Fresh adopt (option C): if the docs dir already has content, RENAME it aside
 * to `<docs>.old-<timestamp>` (nothing lost), then scaffold a clean standard set.
 * Use when you want a clean standard start but keep the originals around.
 */
export function freshHarness(projectRoot: string): FreshResult {
  let docsRel = DEFAULT_CONFIG.docs;
  const configPath = join(projectRoot, CONFIG_FILE);
  if (existsSync(configPath)) {
    docsRel = loadContext(projectRoot).config.docs ?? docsRel;
  }
  const docsDir = join(projectRoot, docsRel);
  const planDir = join(dirname(docsDir), "plan");

  let renamedTo: string | null = null;
  let renamedPlanTo: string | null = null;
  const suffix = stamp();
  if (existsSync(docsDir) && readdirSync(docsDir).length > 0) {
    renamedTo = `${docsDir}.old-${suffix}`;
    renameSync(docsDir, renamedTo);
  }
  if (existsSync(planDir) && readdirSync(planDir).length > 0) {
    renamedPlanTo = `${planDir}.old-${suffix}`;
    renameSync(planDir, renamedPlanTo);
  }
  const r = ensureHarness(projectRoot);
  return { ...r, renamedTo, renamedPlanTo };
}

// ── "Update exclamation mark" — the DRY-RUN measurement shared by doctor · daemon · hook (2026-08-21).
//
// Why it exists (user settled): repos keep multiplying, "calling each one to apply the update" does not scale —
// each repo must SEE FOR ITSELF that it is outdated (pull-based, like the VSCode exclamation mark). This function ONLY MEASURES, writes
// nothing — applying is still `zemory sync` + `hook guard`, run by the agent/user IN that repo
// (Rule_Gate_44_RepoScope: no cross-writing; the hook is a safety net, not the decider).
// The "missing" criterion follows EXACTLY the gap-fill semantics of ensureHarness: template files the repo does not
// have yet (agent-standard · root entries · skills); files that ALREADY exist are file-wins, not counted.

export interface SyncCheckResult {
  /** false = the repo has no marker — not a harness repo, say nothing. */
  connected: boolean;
  /** Files of the current standard set this repo does NOT have yet (sync will gap-fill exactly these files). */
  missing: string[];
  /** Layer-① lock files that were generated but drifted from today's `hook guard` version (guardDrift). */
  guardStale: string[];
  /**
   * Is there a NEWER zemory version than the one running — measured from GIT, the shared channel stamp is only a secondary source.
   *
   * Differs from the two fields above in LEVEL: `missing`/`guardStale` say *this repo* is outdated against the installed zemory
   * version; `appUpdate` says *this machine itself* is outdated against the released version. Before 2026-08-23
   * no one measured the second part ⇒ machine A pulled+built so the repos on machine A got the reminder, while **machine B was completely
   * blind**. The only source then was the Drive stamp, and that stamp was measured as NOT TRUSTWORTHY ENOUGH: see
   * `update/remote-version.ts` (the second machine stuck at 2.18.0 across two releases).
   * Cannot measure / this version is already the newest ⇒ `undefined` (fail-open).
   */
  appUpdate?: AppUpdate;
  /**
   * The version on the machine is AHEAD of the repo — the opposite direction of `appUpdate`.
   *
   * Has its own field instead of being stuffed into `appUpdate`: the two cases call for two entirely different messages, and merging
   * them would invite the user to "update" down to an older version.
   */
  appAhead?: { have: string; latest: string; from: string };
}

/** Is this machine running a version older than the released one. Fail-open: any trouble ⇒ undefined.
 *  Exported because `/harness-updates` needs it even when the registry has NO project — this is
 *  a MACHINE-level fact, not a repo-level one.
 *
 *  READ only: the git number comes from the on-disk cache (`update-check.json`), never calling the network
 *  here. This surface runs inside the capture hook and in every UI poll — a synchronous network call
 *  here would hang both. The real measurement is done by `zemory selfupdate --check`, which the daemon calls
 *  in a child process when the cache expires. */
export function appUpdateStatus(): SyncCheckResult["appUpdate"] {
  try {
    const have = appVersion();
    if (!have) return undefined;
    const dir = getDriveDir();
    return pickUpdate(have, readUpdateCache(), dir ? readChannelVersion(dir) : null);
  } catch {
    return undefined;
  }
}

/** Is the version on the machine ahead of the repo — read PURELY from the cache, no network (same reasoning as `appUpdateStatus`). */
export function appAheadStatus(): SyncCheckResult["appAhead"] {
  try {
    const have = appVersion();
    return have ? aheadOfRepo(have, readUpdateCache()) : undefined;
  } catch {
    return undefined;
  }
}

export function syncCheck(projectRoot: string): SyncCheckResult {
  const out: SyncCheckResult = {
    connected: false,
    missing: [],
    guardStale: [],
    appUpdate: appUpdateStatus(),
    appAhead: appAheadStatus(),
  };
  try {
    const marker = readMarker(projectRoot);
    if (!marker) return out;
    out.connected = true;
    const profile = (marker.data as { profile?: unknown }).profile === "non-app" ? "non-app" : "app";
    const tplBase = templateDir(profile);
    const hp = harnessPathsAt(projectRoot);
    const agentSrc = join(tplBase, "agent");
    if (existsSync(agentSrc)) {
      for (const f of readdirSync(agentSrc)) {
        if (!existsSync(join(hp.agent, f))) out.missing.push(`agent/${f}`);
      }
    }
    for (const entry of ROOT_ENTRIES) {
      if (existsSync(join(tplBase, entry)) && !existsSync(join(projectRoot, entry))) out.missing.push(entry);
    }
    const walk = (srcDir: string, dstDir: string, prefix: string): void => {
      if (!existsSync(srcDir)) return;
      for (const e of readdirSync(srcDir, { withFileTypes: true })) {
        if (e.isDirectory()) walk(join(srcDir, e.name), join(dstDir, e.name), `${prefix}${e.name}/`);
        else if (!existsSync(join(dstDir, e.name))) out.missing.push(prefix + e.name);
      }
    };
    walk(join(tplBase, ".claude", "skills"), join(projectRoot, ".claude", "skills"), ".claude/skills/");
    out.guardStale = guardDrift(projectRoot);
  } catch {
    /* fail-open — a REMINDER must never kill the main path */
  }
  return out;
}
