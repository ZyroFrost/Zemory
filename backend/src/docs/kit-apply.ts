// plan/28 §0 — assemble a repo's folder harness from the parts store. One entry for both `zemory init --kit <no>` (a new
// repo) and `zemory sync --standard` on a repo whose marker names a kit (HP article 17: no second command).
//
// Order: legacy layout moved → marker (records the kit) → the starter files the assembled slots seed (gap-fill only, never
// overwritten) → parts (plan, then write when `apply`) → the host plug → the skills block of 04_SKILLS/INDEX.md → the guard.
// Reading is the default; nothing is written without `apply`.
import { execFileSync } from "node:child_process";
import { unreadLaws } from "../modules/review/door.js";
import { hsSnapshot, writeBackSet } from "./hs-snapshot.js";
import { crlfArgs } from "./auto-commit.js";
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readdirSync, readFileSync, realpathSync, renameSync, rmSync, statSync, writeFileSync } from "node:fs";
import { basename, dirname, join, relative } from "node:path";
import { CONFIG_FILE, findMarker, harnessPathsAt, readMarker } from "../core/config.js"; import { harnessHome } from "../core/harness-home.js";
import { DEFAULT_CONFIG } from "./adopt.js"; import { atHome, eachText, fitKit } from "./adapt.js";
import {
  applyAssembly,
  listParts,
  SHELVES,
  bodyOf,
  mainOf,
  readSource,
  readKits,
  findKit,
  kitStructure,
  kitParts,
  mainPath,
  gateOf,
  hostSkillOf,
  planAssembly,
  plugSkills,
  installBases,
  installParts,
  isBuildCache,
  type InstallResult,
  renameLegacyShelves,
  retireCopies,
  seedFiles,
  seedTextOf,
  seedVariants,
  setDir,
  STORE_DIR,
  type AssemblyStep,
  type AssemblyTarget,
  type Kit,
  type Part,
  type PlugResult,
  type RetiredCopy,
} from "./store.js";
import { SHELF } from "./harness-names.js"; import { gateExampleFindings } from "./gate-examples.js";
import { unwireHooks } from "./hook-wiring.js";
import { writeIndexes } from "./harness-index.js";
import { addMissingSections } from "./cons-read.js";
import { fixSlotLines } from "./kit-sync.js";
import { BASIC_DROP, basicHostCurrent, writeBasicHost } from "./basic-guard.js";

export interface KitApplyResult {
  kit: Kit;
  createdMarker: boolean;
  /** Starter files the assembled slots seeded into the repo (only where nothing was yet). */
  ownAdded: string[];
  steps: AssemblyStep[];
  written: AssemblyStep[];
  /** the two INDEX files (plan/29 §13): rewritten from what is assembled, or already current */
  skillsBlock: "written" | "current";
  /** the repo's own files whose paths to a part that moved folder were brought along (repo-relative) */
  pathsFollowed: string[];
  /** sections of a frame added to the repo's written Cons.md, "<frame>: + <section>" (plan/29 §13b) */
  consAdded: string[];
  /** hand-written INDEX files kept whole in the archive before the generated ones replaced them */
  indexArchived: string[];
  /** Legacy shelf folders renamed to the current names by this pass (`02_RULES → 01_RULES` …). */
  renamedShelves: string[];
  /** Host builds of the kit's skills written into the host folder; a repo-own skill of the same name is skipped. */
  plug: PlugResult;
  /** Copies of parts the store retired: moved to the archive when untouched, reported when edited here (plan/28 §0q). */
  retired: RetiredCopy[];
  /** Files parts install where the repo runs them: written, or kept because they were edited here (plan/28 §0q). */
  installed: InstallResult;
  /** repo hooks a part took over (replaces_hooks): settings.json commands dropped, old copies archived */
  hooksTakenOver: string[];
  /** AGENTS.md's router half was rewritten from the set's seed (refreshEntryRouter) */
  entryRefreshed?: boolean;
  /** Basic tier: the host files of its gate written or due (.claude/hooks/guard.ps1 · .claude/settings.json) */
  basicHost?: string[];
}

/** The kit a repo's marker names, as that repo takes it (`fitKit`), or null (a repo still on the file harness). */
export function repoKit(root: string, storeDir = STORE_DIR): Kit | null {
  const kit = (readMarker(root)?.data as { kit?: unknown } | undefined)?.kit;
  return typeof kit === "string" && kit ? fitKit(root, findKit(kit, storeDir)) : null;
}

/** The custom slots a repo's marker adds to its set (`"slots": ["Docs_200_Notes"]`), by bare slot name. */
export function repoSlots(root: string): string[] {
  const s = (readMarker(root)?.data as { slots?: unknown } | undefined)?.slots;
  return Array.isArray(s) ? s.filter((x): x is string => typeof x === "string" && x.length > 0) : [];
}

/** Assemble (or report what assembling would do). `kitRef` names a kit for a repo that has none yet (init). */
export function applyKit(
  root: string,
  // `kit`: assemble this set as given (building a set folder, `assembleSet`) · `projectName`: what <PROJECT> becomes
  // (the folder name by default; a set folder keeps the placeholder)
  opts: { kitRef?: string; kit?: Kit; projectName?: string; apply: boolean; storeDir?: string },
): KitApplyResult | { error: string } {
  const storeDir = opts.storeDir ?? STORE_DIR;
  const marked = opts.kit ? null : repoKit(root, storeDir);
  const found = opts.kit ?? (opts.kitRef ? fitKit(root, findKit(opts.kitRef, storeDir)) : marked);
  if (!found) return { error: opts.kitRef ? `no set "${opts.kitRef}" beside ${storeDir}` : "the marker names no set" };
  // a repo's own custom slots (plan/31 §1b): `slots` in its marker, added on top of its set's - a set folder has none
  const own = opts.kit ? [] : repoSlots(root);
  const kit: Kit = own.length ? { ...found, slots: [...new Set([...(found.slots ?? []), ...own])] } : found;
  if (kit.status !== "built") return { error: `kit ${kit.name} is ${kit.status} — only a built kit can be assembled` };
  if (marked && opts.kitRef && marked.name !== kit.name) {
    return { error: `this repo is assembled from ${marked.name}; switching kits is not supported by init` };
  }

  const hp = harnessPathsAt(root), home = harnessHome(root);
  // a Basic set has no Node to run a rule's hook.cjs (plan/28 §0m): it carries the rule without it
  const target = { agentDir: hp.agent, skillsDir: hp.skills, home, ...(found.tier === "Basic" ? { drop: BASIC_DROP } : {}), ...(opts.kit ? { made: true } : {}) };
  // A repo still on the legacy shelf folders (02_RULES · 01_CONSTITUTION) moves to the current ones FIRST — before the
  // kit's own files (PURPOSE.md) and the parts are written — so no shelf ever ends up split across two folders.
  const renamedShelves = opts.apply ? renameLegacyShelves(target.agentDir) : [];

  let createdMarker = false;
  if (opts.apply) createdMarker = writeKitMarker(root, kit, storeDir);
  // The constitution frames (plan/28 §0q) are common rules like the others: their rule text follows the store, a new frame
  // is added, and the Cons.md a repo wrote — its constitution — is never touched (applyAssembly writes it only when absent).
  const parts = kitParts(kit, storeDir);
  const ownAdded = opts.apply ? seedFiles(kit, parts, root, opts.projectName ?? basename(root), storeDir, target.agentDir, home) : [];
  const steps = planAssembly(parts, target);
  const bases = installBases(target, parts);
  const written = opts.apply ? applyAssembly(steps) : [];
  // a part that moved folder (a frame into its chapter, a rule into its code): the repo's own text follows it
  const pathsFollowed = followMovedParts(root, hp.agent, steps, opts.apply);
  // a section HS added to a frame after the repo wrote its Cons.md goes in with the template text (plan/29 §13b)
  const consAdded = addMissingSections(hp.agent, opts.apply, storeDir);
  // files the parts install where the repo runs them (scripts/...), after the parts themselves; none in a repo with a tree of its own: those folders are its people's
  const installed = installParts(target, root, opts.apply && !kit.adapt ? parts : [], bases, opts.apply);
  const skills = parts.filter((p) => p.shelf === SHELF.skills);
  // the host plug: every assembled skill's host build, written from its source into the host's own skill folder
  const plug = opts.apply ? plugSkills(target, skills) : { plugged: [], skipped: [], removed: [] };
  // the repo's own skills (Skill_Own_*, written on the frame Skill_Frame_Own, plan/29 §13b) are plugged the same way
  if (opts.apply) {
    const own = plugSkills(target, listParts(hp.agent, SHELF.skills).filter((p) => !p.from && /^Skill_Own_/.test(p.folder)));
    plug.plugged.push(...own.plugged);
    plug.skipped.push(...own.skipped);
  }
  const hooksTakenOver = retireReplacedHooks(root, parts, home, opts.apply);
  // the Basic gate (plan/28 §0m): native permissions + the PowerShell guard, in place of the Memory guard
  const basicHost = kit.tier === "Basic" ? writeBasicHost(root, parts, opts.apply) : [];
  const entryRefreshed = refreshEntryRouter(root, seedTextOf("AGENTS.md", kit, parts, opts.projectName ?? basename(root), storeDir, home), opts.apply);
  if (opts.apply) followEntryRenames(root, skills, target, listParts(hp.agent, SHELF.skills).filter((p) => !p.from && /^Skill_Own_/.test(p.folder)));
  const retired = retireCopies(target, new Set(parts.map((p) => p.key)), hp.archive, opts.apply, storeDir);
  // plan/29 §13: both INDEX files are tables of contents the machine writes from what is assembled - last, once retired
  // copies have left; a hand-written one is archived whole the first time
  const index = writeIndexes(hp.agent, hp.skills, hp.archive, opts.projectName ?? basename(root), opts.apply, undefined, kit.adapt);
  const skillsBlock: KitApplyResult["skillsBlock"] = index.written.length ? "written" : "current";
  return { kit, createdMarker, ownAdded, steps, written, pathsFollowed, consAdded, skillsBlock, indexArchived: index.archived, renamedShelves, plug, retired, installed, hooksTakenOver, entryRefreshed, basicHost };
}

/**
 * Build or refresh a set folder beside the store (plan/28 §0p): the set is assembled like a repo, placeholders kept, and
 * from then on the folder IS the set — `readKits` reads what it carries from it. Re-running it brings the folder up to the
 * store the way `sync --standard` does for a repo.
 */
export function assembleSet(kit: Kit, storeDir = STORE_DIR): KitApplyResult | { error: string } {
  const dir = setDir(kit.name, storeDir);
  mkdirSync(dir, { recursive: true });
  const r = applyKit(dir, { kit: { ...kit, status: "built" }, projectName: "<PROJECT>", apply: true, storeDir });
  // A set is a template, not a repo with a history: what a pass retires or replaces in it is already kept in the store's
  // Archive, and an archive folder in the set would be copied into every new repo (and listed in its BOOTSTRAP).
  rmSync(join(dir, "docs", "archive"), { recursive: true, force: true });
  // a tier-variant seed (AGENTS.Basic.md) is only ever the source of a file: an assembler that did not know variants (an
  // older image, 29/10) copied it into the set as a file of its own
  for (const rel of seedVariants(kitParts(kit, storeDir))) rmSync(join(dir, rel), { force: true });
  // a seed is written only when its file is absent, so a line a slot came to require later (slot 86: *.cmd / *.bat eol=crlf)
  // never reached the set's copy and every repo built from it started red (20/10) - the set completes them as sync does
  if (!("error" in r)) fixSlotLines(dir, true);
  if (!("error" in r)) writeFileSync(join(dir, BOOTSTRAP_FILE), setBootstrap(kit, storeDir));
  return r;
}

/**
 * The sets beside the store whose folder is not what HS gives, measured as the gate measures it: a dry pass over the folder would
 * add or write a part again, or its bootstrap differs from what its parts give. A copy a merge or a hand left different counts.
 */
export function staleSets(storeDir = STORE_DIR): Kit[] {
  return readKits(storeDir).filter((k) => {
    const dir = setDir(k.name, storeDir);
    const r = applyKit(dir, { kit: k, apply: false, storeDir });
    if ("error" in r) return false;
    if (r.steps.some((s) => s.verdict === "absent" || s.verdict === "clean" || s.verdict === "merged")) return true;
    if (k.tier === "Basic" && !basicHostCurrent(dir, kitParts(k, storeDir))) return true;
    if (seedVariants(kitParts(k, storeDir)).some((rel) => existsSync(join(dir, rel)))) return true;
    const b = join(dir, BOOTSTRAP_FILE);
    return !existsSync(b) || readFileSync(b, "utf8") !== setBootstrap(k, storeDir);
  });
}

/**
 * What the folder holding HS and the sets looks like on disk: every file's path, size and change time. A full measure
 * (`staleSets`) takes ~30 s over 9 sets, a walk ~1 s - so the full one runs only when this changed since the last clean one.
 */
export function storeFingerprint(storeDir = STORE_DIR): string {
  const h = createHash("sha1");
  const walk = (d: string): void => {
    for (const e of readdirSync(d, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))) {
      if (e.name === ".harness-state") continue;
      const p = join(d, e.name);
      if (e.isDirectory()) walk(p);
      else {
        const s = statSync(p);
        h.update(`${relative(dirname(storeDir), p).replace(/\\/g, "/")}|${s.size}|${s.mtimeMs}\n`);
      }
    }
  };
  walk(dirname(storeDir));
  return h.digest("hex");
}

const fingerprintFile = (storeDir: string): string => join(dirname(storeDir), ".harness-state", "sets-current.json");
/** The sets behind HS, skipping the full measure when nothing changed since the last time every set was current. */
export function setsBehind(storeDir = STORE_DIR): Kit[] {
  // a snapshot is one committed tree and never changes: once its sets measured current, that holds for every later process
  const snap = hsSnapshot();
  const snapMark = snap ? join(snap.pristine, ".sets-current") : null;
  if (snapMark && existsSync(snapMark)) return [];
  if (snapMark) {
    const behind = staleSets(storeDir);
    if (!behind.length) {
      try {
        writeFileSync(snapMark, new Date().toISOString() + "\n");
      } catch {
        /* only a shortcut */
      }
    }
    return behind;
  }
  const fp = storeFingerprint(storeDir);
  try {
    if ((JSON.parse(readFileSync(fingerprintFile(storeDir), "utf8")) as { fingerprint?: string }).fingerprint === fp) return [];
  } catch {
    /* never measured here */
  }
  const behind = staleSets(storeDir);
  if (!behind.length) markSetsCurrent(storeDir, fp);
  return behind;
}

function markSetsCurrent(storeDir: string, fp = storeFingerprint(storeDir)): void {
  try {
    const f = fingerprintFile(storeDir);
    if (!existsSync(dirname(f))) {
      mkdirSync(dirname(f), { recursive: true });
      writeFileSync(join(dirname(f), ".gitignore"), "*\n");
    }
    writeFileSync(f, JSON.stringify({ fingerprint: fp, at: new Date().toISOString() }) + "\n");
  } catch {
    /* only a shortcut: without it the next sync measures again */
  }
}

/**
 * Rebuild every set that is behind HS (plan/29 §14e ④): a repo that changed a part on HS gets its sets rebuilt by its own
 * `zemory sync`, instead of a hand call to `assembleSet` that only the zemory session knew (v18/v19). Returns the rebuilt
 * set names, and the ones that failed with why.
 */
/**
 * Lines of HS that carry a private name (an organisation, repo, machine or user) - HS is copied into every repo and
 * published, so it stays generic (plan/32 §4). The names are this machine's data, `data/private-names.txt` beside the store's
 * clone (git-ignored); no list = nothing to check (`ran: false`). A repo may write HS itself (Rule_Gate_83), and the only
 * check used to sit in Zemory's own gate: an org's header name went into two parts and every set unseen (28/10). Every edit
 * of HS reaches the sets through an assembly, so the assembly refuses while a hit is left.
 */
export function privateNameHits(storeDir = STORE_DIR): { ran: boolean; hits: string[] } {
  const list = join(dirname(dirname(storeDir)), "data", "private-names.txt");
  if (!existsSync(list)) return { ran: false, hits: [] };
  const names = readFileSync(list, "utf8").split(/\r?\n/).map((l) => l.trim()).filter((l) => l && !l.startsWith("#"));
  if (!names.length) return { ran: false, hits: [] };
  const esc = (s: string): string => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const re = new RegExp(`(^|[^A-Za-z0-9])(${names.map(esc).join("|")})([^A-Za-z0-9]|$)`, "i");
  const hits: string[] = [];
  const walk = (dir: string): void => {
    for (const e of readdirSync(dir, { withFileTypes: true })) {
      const p = join(dir, e.name);
      if (e.isDirectory()) { if (e.name !== "__pycache__" && e.name !== ".harness-state") walk(p); continue; }
      let text: string;
      try { text = readFileSync(p, "utf8"); } catch { continue; }
      if (text.includes("\u0000")) continue; // binary
      text.split(/\r?\n/).forEach((l, i) => { if (re.test(l)) hits.push(`${relative(dirname(storeDir), p).replace(/\\/g, "/")}:${i + 1}: ${l.trim().slice(0, 160)}`); });
    }
  };
  walk(storeDir);
  return { ran: true, hits };
}

/**
 * The paths under the folder of HS and the sets that git reports changed and not committed (absolute, OS separators), or
 * null when that folder is not in a git work tree (a fixture store, an install without the clone): nothing to compare.
 * Several sessions write HS at once (plan/29 §14e): an edit not yet committed is its owner's work in progress, and a sync
 * that assembles it carries it into every repo before its owner is done (measured 2026-11-03: a design skill reached
 * 20 repos that way, and the gate of the release was red on edits nobody had finished). Kept for 30 s per store, so a
 * region sync asks git once, not once per repo; `fresh` asks again (the rebuild of the sets, which opens every sync).
 */
let wipCache: { storeDir: string; at: number; paths: string[] | null } | null = null;
/** The laws and the guard code among them that are committed and nobody read (modules/review/door.ts): held back the same way. The constitution of
 *  the clone itself goes into no set. */
let unread = new Set<string>();
export function uncommittedHs(storeDir = STORE_DIR, fresh = false): string[] | null {
  if (!fresh && wipCache && wipCache.storeDir === storeDir && Date.now() - wipCache.at < 30_000) return wipCache.paths;
  const base = dirname(storeDir), snap = hsSnapshot();
  const laws = (top: string): string[] => { const at = [...unreadLaws(top).keys()].filter((f) => !f.startsWith("docs/")).map((f) => (f.startsWith("docs_template/") ? join(base, ...f.split("/").slice(1)) : join(top, ...f.split("/")))); unread = new Set(at); return at; };
  let paths: string[] | null;
  // a snapshot of the committed HS has nothing uncommitted by construction; git status there would compare it against the
  // clone's own index (its `.git` file points there) - never run it
  if (snap) paths = laws(snap.self);
  else try {
    const top = execFileSync("git", ["rev-parse", "--show-toplevel"], { cwd: base, encoding: "utf8", windowsHide: true, stdio: ["ignore", "pipe", "ignore"] }).trim();
    // read with the host's line endings: in the container a CRLF file of a Windows clone (bin/_python.cmd) read as changed
    // and every set carrying it waited for a commit that could never come (measured 2026-11-10: DW and 9 Dept repos)
    const out = execFileSync("git", [...crlfArgs(top), "status", "--porcelain", "--", "."], { cwd: base, encoding: "utf8", windowsHide: true, stdio: ["ignore", "pipe", "ignore"] });
    paths = out
      .split(/\r?\n/)
      .filter((l) => l.length > 3)
      .map((l) => l.slice(3).replace(/^.* -> /, "").replace(/^"|"$/g, "").replace(/\/$/, ""))
      .map((rel) => join(top, ...rel.split("/")));
    paths = [...new Set([...paths, ...laws(top)])];
  } catch {
    paths = null;
  }
  wipCache = { storeDir, at: Date.now(), paths };
  return paths;
}

/** The uncommitted paths (`uncommittedHs`) that belong to a set: inside its folder or inside a part it carries; unread guard code, which every set carries. */
export function wipOfKit(kit: Kit, dirty: string[] | null, storeDir = STORE_DIR): string[] {
  if (!dirty?.length) return [];
  // git names the long real path; a part's dir keeps the spelling it was found by (an 8.3 short TEMP, a junction)
  const real = (p: string): string => {
    try {
      return realpathSync.native(p);
    } catch {
      return p;
    }
  };
  const key = (p: string): string => p.replace(/\\/g, "/").replace(/\/+$/, "").toLowerCase();
  const roots = [setDir(kit.name, storeDir), ...kitParts(kit, storeDir).map((p) => p.dir)].map((p) => key(real(p)));
  return dirty.filter((d) => {
    const k = key(d);
    return roots.some((r) => k === r || k.startsWith(r + "/")) || (unread.has(d) && k.includes("/backend/src/"));
  });
}

/** One line naming what a set waits on, with the paths shown from the store's folder. */
export function wipNote(kit: Kit, wip: string[], storeDir = STORE_DIR): string {
  let base = dirname(storeDir);
  try {
    base = realpathSync.native(base);
  } catch {
    /* shown from the path as given */
  }
  const late = wip.filter((p) => unread.has(p)), open = late.length ? wip.filter((p) => !unread.has(p)) : wip;
  const shown = (all: string[]): string => `${all.slice(0, 3).map((p) => relative(base, p).replace(/\\/g, "/")).join(" · ")}${all.length > 3 ? " …" : ""}`;
  return [
    ...(open.length ? [`${kit.name} waits on ${open.length} uncommitted HS path(s): ${shown(open)} - their owner commits them, then sync`] : []),
    ...(late.length ? [`${kit.name} waits on ${late.length} unread path(s): ${shown(late)} - no review let them in: \`zemory gates open <work>\`, then \`zemory gates submit <work> --what "<one line>"\` has them read`] : []),
  ].join("; ");
}

export function rebuildStaleSets(storeDir = STORE_DIR): { rebuilt: string[]; failed: string[] } {
  const rebuilt: string[] = [];
  const failed: string[] = [];
  const leak = privateNameHits(storeDir).hits, gates = setsBehind(storeDir).length ? gateExampleFindings(storeDir) : []; // 05/12: no set built from a law whose gate fails
  if (leak.length) return { rebuilt, failed: [`HS carries a private name on ${leak.length} line(s) - nothing rebuilt; first: ${leak[0]}`] }; if (gates.length) return { rebuilt, failed: [`HS has ${gates.length} gate finding(s) - nothing rebuilt; first: ${gates[0]}`] };
  const dirty = uncommittedHs(storeDir, true);
  for (const k of setsBehind(storeDir)) {
    const wip = wipOfKit(k, dirty, storeDir);
    if (wip.length) {
      failed.push(wipNote(k, wip, storeDir));
      continue;
    }
    const r = assembleSet(k, storeDir);
    if ("error" in r) {
      failed.push(`${k.name}: ${r.error}`);
      continue;
    }
    rebuilt.push(k.name);
    // read from a snapshot: the set was rebuilt in the work copy; the clone gets the files that changed
    if (hsSnapshot()) {
      const wb = writeBackSet(k.name);
      if (wb.kept.length) failed.push(`${k.name}: ${wb.kept.length} file(s) in the clone changed and not committed, kept as they are: ${wb.kept.slice(0, 3).join(" · ")}${wb.kept.length > 3 ? " …" : ""}`);
    }
  }
  // the rebuild changed the files: what is on disk now is the current state (unless a set failed and is still behind)
  if (rebuilt.length && !failed.length) markSetsCurrent(storeDir);
  return { rebuilt, failed };
}

/** The set's own install guide, written beside its parts. */
export const BOOTSTRAP_FILE = "BOOTSTRAP.md";

/** Every file of a set folder a Basic install fetches (relative, slash-separated, sorted) — the bootstrap left out. */
function setFiles(dir: string): string[] {
  const out: string[] = [];
  const walk = (d: string, rel: string): void => {
    for (const e of readdirSync(d, { withFileTypes: true })) {
      if (isBuildCache(e.name)) continue;
      const r = rel ? `${rel}/${e.name}` : e.name;
      if (e.isDirectory()) walk(join(d, e.name), r);
      else if (r !== BOOTSTRAP_FILE) out.push(r);
    }
  };
  walk(dir, "");
  return out.sort();
}

/**
 * The bootstrap of a set (plan/28 §0p F), generated from the parts the set is assembled from — never written by hand:
 * how a project is opened on the set's host (the host part's own text), how the set is installed for its tier, which
 * modules it carries, and for a Basic install the file list with line counts to fetch and check against.
 */
export function setBootstrap(kit: Kit, storeDir = STORE_DIR): string {
  const dir = setDir(kit.name, storeDir);
  const parts = kitParts(kit, storeDir);
  const host = parts.find((p) => p.folder.startsWith("_Host/"));
  const hostBody = host
    ? bodyOf(readFileSync(mainPath(host.dir, mainOf(host)), "utf8")).split(/\r?\n/).filter((l) => !/^#\s/.test(l)).join("\n").trim()
    : "";
  const rules = parts.filter((p) => p.shelf === SHELF.rules);
  // the group is the second word of the folder's OWN name (`03_Safety/Rule_Gate_10_…` → Gate), not of its code chapter
  const byGroup = (g: string): number => rules.filter((p) => basename(p.folder).split("_")[1] === g).length;
  const articles = parts.filter((p) => p.shelf === SHELF.constitution).map((p) => p.folder);
  const skills = parts.filter((p) => p.shelf === SHELF.skills).map((p) => hostSkillOf(p));
  const raw = readSource(storeDir).raw;
  const lines = (f: string): number => readFileSync(join(dir, f), "utf8").split(/\r?\n/).length - (readFileSync(join(dir, f), "utf8").endsWith("\n") ? 1 : 0);
  const install = kit.tier === "Memory"
    ? [
        "zemory is installed on this machine. In the project folder:",
        "",
        "```",
        `zemory init --kit ${kit.no}`,
        "zemory doctor",
        "```",
        "",
        "`init` assembles the set from the HS of the zemory installed; `doctor` must be green before any work.",
      ]
    : [
        "No zemory needed. Download each file of the table in §4 from",
        `\`${raw}/docs_template/${kit.name}/<path>\` to that same path in the project folder; replace \`<PROJECT>\` with the name of`,
        "the project folder. Then count the lines of each file: equal to the table in §4 = installed, different = download that file again.",
        "",
        "The set's safety net: `.claude/settings.json` (the host's own permissions) and `.claude/hooks/guard.ps1` (Windows PowerShell 5.1, already",
        "on Windows; no Node, Git or zemory needed). Downloaded ⇒ open the session again so that the host loads `.claude/settings.json`.",
      ];
  const files = kit.tier === "Basic" ? setFiles(dir) : [];
  return [
    `<!-- Generated by zemory from the parts of ${kit.name} (plan/28 §0p F) — never edited by hand; assembleSet rewrites it. -->`,
    `# BOOTSTRAP — ${kit.name}`,
    "",
    `> For the assistant to carry out. Set: host **${kit.host}** · structure **${kit.structure}** · tier **${kit.tier}**.`,
    "",
    `## 1. Open the project — host ${kit.host}`,
    "",
    hostBody,
    "",
    "## 2. Install the set",
    "",
    ...install,
    "",
    "## 3. Parts of the set",
    "",
    `- Shared laws: ${rules.length} (Gate ${byGroup("Gate")} · Keys ${byGroup("Keys")} · Core ${byGroup("Core")}).`,
    `- Constitution frames (${articles.length}): ${articles.length ? articles.map((a) => `\`${a}\``).join(" · ") : "none"}. Each frame has a template \`Cons.md\`: rewrite it for the project's product, or set \`status: n/a\` with the reason.`,
    `- Structure: \`${kit.structure}\` · host: \`_Host/${kit.host}\`.`,
    `- Skill (${skills.length}): ${skills.map((s) => `\`${s}\``).join(" · ")}.`,
    ...(files.length
      ? ["", "## 4. List of files", "", "| # | Path | Lines |", "|---|---|---|", ...files.map((f, i) => `| ${i + 1} | \`${f}\` | ${lines(f)} |`)]
      : []),
    "",
  ].join("\n");
}

/** Create the marker (or add `kit` to an existing one). True when a new marker file was written. */
export function writeKitMarker(root: string, kit: Kit, storeDir = STORE_DIR): boolean {
  const nonApp = kitStructure(kit, storeDir)?.meta.profile === "non-app";
  const existing = findMarker(root);
  if (existing) {
    try {
      const raw = JSON.parse(readFileSync(existing, "utf8").replace(new RegExp("^" + String.fromCharCode(0xfeff)), "")) as Record<string, unknown>;
      // plan/29 §14b: the role comes from the template; a marker that still says it is rewritten without it
      if (raw.kit === kit.name && !("role" in raw)) return false;
      delete raw.role;
      raw.kit = kit.name;
      if (nonApp) raw.profile = "non-app";
      writeFileSync(existing, JSON.stringify(raw, null, 2) + "\n");
    } catch {
      /* an unreadable marker is left alone — sync reports it elsewhere */
    }
    return false;
  }
  const p = join(root, CONFIG_FILE);
  mkdirSync(dirname(p), { recursive: true });
  const cfg = { ...DEFAULT_CONFIG, ...(nonApp ? { profile: "non-app" } : {}), kit: kit.name };
  writeFileSync(p, JSON.stringify(cfg, null, 2) + "\n");
  return true;
}

/** A kit skill named by its OLD host name (aka) — a row `grill/` or a trigger path `.claude/skills/dev-pbi/SKILL.md` —
 *  points at nothing once the host build moved to the new name. Follow the rename; a folder still on disk under the old
 *  name (an edited copy, or the repo's own skill) keeps it. */
function followHostRenames(s: string, skills: Part[], t: AssemblyTarget): string {
  let out = s;
  for (const k of skills) {
    const aka = String(k.meta.aka ?? "");
    const host = hostSkillOf(k);
    if (!aka || aka === host || existsSync(join(t.skillsDir, aka))) continue;
    out = out.split("`" + aka + "/`").join("`" + host + "/`").split(`.claude/skills/${aka}/`).join(`.claude/skills/${host}/`);
  }
  return out;
}

/**
 * A part that took over a repo's own hook (`gate.json › replaces_hooks: ["mail-gate.cjs"]` — the same check, now dispatched by
 * the guard from the part's folder): the settings.json command that ran the old copy goes, and the copy moves to
 * docs/archive/hooks/. One way only — two copies of one gate would block twice, and the old one stops being kept up.
 */
function retireReplacedHooks(root: string, parts: Part[], home: string, apply: boolean): string[] {
  const names = new Set<string>();
  for (const p of parts) {
    try {
      const g = JSON.parse(readFileSync(join(p.dir, "gate.json"), "utf8")) as { replaces_hooks?: unknown };
      if (Array.isArray(g.replaces_hooks)) for (const n of g.replaces_hooks) if (typeof n === "string") names.add(n);
    } catch { /* no gate.json */ }
  }
  if (!names.size) return [];
  const files = [...names].map((n) => `${home}/hooks/${n}`);
  const out = unwireHooks(root, files, apply).map((c) => `settings.json: ${c}`);
  for (const f of files) {
    const from = join(root, f);
    if (!existsSync(from)) continue;
    out.push(`${f} → ${home}/archive/hooks/`);
    if (!apply) continue;
    const to = join(root, home, "archive", "hooks", basename(f));
    mkdirSync(dirname(to), { recursive: true });
    if (!existsSync(to)) renameSync(from, to); else rmSync(from);
  }
  // the old hook folder goes when only flags were left in it
  const hooksDir = join(root, home, "hooks");
  if (apply && existsSync(hooksDir) && !readdirSync(hooksDir).some((n) => !/^\.(allow-|seen\.json$|gitignore$)/.test(n))) rmSync(hooksDir, { recursive: true, force: true });
  return out;
}

/**
 * A part that sync moved to another folder (a constitution frame into its chapter, a rule into its code of law — plan/29
 * §4 · §5) leaves every path the repo wrote to it dead: measured 2026-10-18 on four departments, each plan or content file
 * that named `_Cons/Cons_Gate_09_Purpose/Cons.md`. Each such path, written as a link or as text, follows the move. The
 * assembled copies are not touched (they would read as edited here), nor is the archive (history keeps its words).
 * Returns the repo-relative files changed (or that would change).
 */
function followMovedParts(root: string, agentDir: string, steps: AssemblyStep[], apply: boolean): string[] {
  const moves = steps
    .filter((s) => s.renameFrom && s.renameFrom !== s.target)
    .map((s) => [relative(agentDir, s.renameFrom!).replace(/\\/g, "/"), relative(agentDir, s.target).replace(/\\/g, "/")] as const)
    .filter(([a, b]) => a && b && !a.startsWith(".."));
  if (!moves.length) return [];
  const copies = new Set(SHELVES.flatMap((sh) => listParts(agentDir, sh).filter((p) => p.from).map((p) => p.dir)));
  const archive = harnessPathsAt(root).archive;
  const esc = (s: string): string => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const out: string[] = [];
  const walk = (d: string, only?: string): void => {
    let ents: import("node:fs").Dirent[];
    try { ents = readdirSync(d, { withFileTypes: true }); } catch { return; }
    for (const e of ents) {
      const p = join(d, e.name);
      if (only && e.name !== only) continue;
      if (e.isDirectory()) {
        if (!/^(\.git|node_modules|\.claude|attic)$/.test(e.name) && p !== archive && !copies.has(p)) walk(p);
        continue;
      }
      if (!/\.md$/i.test(e.name)) continue;
      const t = readFileSync(p, "utf8");
      let n = t;
      for (const [a, b] of moves) n = n.replace(new RegExp(`${esc(a)}(?=[/)\`\\s#]|$)`, "g"), b);
      if (n === t) continue;
      out.push(relative(root, p).replace(/\\/g, "/"));
      if (apply) writeFileSync(p, n);
    }
  };
  eachText(root, walk);
  return out.sort();
}

/** The heading that ends the router half of the entry file; the trigger table below it is the repo's to extend. */
const ENTRY_TRIGGERS = "\n## Open on a trigger";

/** The lines of the set below that heading as entry files assembled earlier carry them (Vietnamese), and what they are now. */
const ENTRY_OLD_LINES: readonly (readonly [RegExp, string])[] = [
  [/^## Mở khi trúng trigger.*$/, "## Open on a trigger — no trigger, do not open"],
  [/^## Trigger riêng của repo\s*$/, "## The repo's own triggers"],
  [/^Mở một skill = đọc nguyên file đó\..*$/, "Opening a skill = reading that whole file. The host loads skills by their `description`; this table is the fallback."],
  [/^\| Mở khi \| Đọc \|\s*$/, "| Open when | Read |"],
  [/^\| hỏi repo có quy trình gì[^|]*\|/, "| asked which procedures the repo has · adding or removing a skill |"],
  [/^\| tạo · đổi tên · dời folder · thêm slot[^|]*\|/, "| creating · renaming · moving a folder · adding a slot · `conform` reports a mismatch |"],
  [/^\| tạo · đổi tên · dời folder · hỏi[^|]*\|/, '| creating · renaming · moving a folder · asked "where does this go" · `conform` reports a mismatch |'],
  [/\+ slot liên quan \|\s*$/, "+ the slots concerned |"],
];

/** An entry file with the set's own lines in English; a line the repo wrote is not matched and stays. */
const englishEntry = (text: string): string =>
  text.split("\n").map((l) => ENTRY_OLD_LINES.reduce((s, [re, now]) => s.replace(re, () => now), l)).join("\n");

/**
 * The router half of AGENTS.md (title line kept, up to the trigger heading) is the set's: it names the system, the init
 * command, where the laws and slots are. It was written once from the seed, so a repo that changed set or outlived a shelf
 * rename kept the old text (2026-10-19: _DB_Log on set 07 still said NON-APP and `--kit 02/03`; seven ERP repos still
 * pointed at 02_RULES · 05_TODO). Every pass rewrites it from the set's seed; the trigger section and its rows stay the
 * repo's. A file without the trigger heading is the repo's own and is left alone. Returns whether it was rewritten.
 */
function refreshEntryRouter(root: string, seed: string | null, apply: boolean): boolean {
  const p = join(root, "AGENTS.md");
  if (!seed || !existsSync(p)) return false;
  const text = readFileSync(p, "utf8");
  const eol = text.includes("\r\n") ? "\r\n" : "\n";
  const lf = englishEntry(text.replace(/\r\n/g, "\n"));
  const at = lf.indexOf(ENTRY_TRIGGERS), sat = seed.indexOf(ENTRY_TRIGGERS), nl = lf.indexOf("\n");
  if (at < 0 || sat < 0 || nl < 0 || nl > at) return false;
  const next = (lf.slice(0, nl) + seed.slice(seed.indexOf("\n"), sat) + lf.slice(at)).split("\n").join(eol);
  if (next === text) return false;
  if (apply) writeFileSync(p, next);
  return true;
}

/** The trigger table of the entry file follows host renames too (see followHostRenames). */
function followEntryRenames(root: string, skills: Part[], t: AssemblyTarget, ownSkills: Part[] = []): void {
  const p = join(root, "AGENTS.md");
  if (!existsSync(p)) return;
  const text = readFileSync(p, "utf8");
  let next = followHostRenames(text, skills, t);
  // the archive moved out of the harness folder (moveArchiveOut): the entry file names where it is now
  if (!existsSync(join(t.agentDir, "archive"))) next = next.split(atHome("docs/agent/archive/", t.home)).join(atHome("docs/archive/", t.home));
  // the structure INDEX is a table of contents the machine writes (plan/29 §13): the line that called it the repo's own
  // "where things are, data dictionary" follows
  next = next.replace(/(`INDEX\.md`: )thứ gì nằm đâu(?:, từ điển dữ liệu của repo)?;/g, "$1the table of contents of the slots, written by the machine at sync, never edited by hand;");
  // The row of a store skill is the skill's: its words are the skill's current trigger (2026-10-19, pbi-mix renamed
  // pbi-white kept the trigger "bản mix" and never learned "bản white"), and a skill has one row - a second row for the
  // same host build goes. A row naming a skill of the repo's own is the repo's and stays as written.
  const canon = new Map(skills
    .map((s) => [hostSkillOf(s), gateOf(s.dir)?.trigger] as const)
    .filter((e): e is readonly [string, string] => typeof e[1] === "string" && Boolean(e[1]))
    .map(([host, trig]) => [host, `| ${trig} | \`.claude/skills/${host}/SKILL.md\` |`]));
  const eolOf = next.includes("\r\n") ? "\r\n" : "\n";
  const seen = new Set<string>();
  next = next.split(/\r?\n/).filter((l) => {
    const host = /^\|.*`\.claude\/skills\/([^/`]+)\/SKILL\.md`\s*\|\s*$/.exec(l)?.[1];
    if (!host || !canon.has(host)) return true;
    if (seen.has(host)) return false;
    seen.add(host);
    return true;
  }).map((l) => {
    const host = /^\|.*`\.claude\/skills\/([^/`]+)\/SKILL\.md`\s*\|\s*$/.exec(l)?.[1];
    return host && canon.has(host) ? canon.get(host)! : l;
  }).join(eolOf);
  // A skill the set gained after the repo was assembled has no trigger row (the table is written once, from the seed): the
  // agent would never know when to open it. Its row goes in after the last skill row; a row already there is not doubled.
  // A skill of the repo's own with a gate.json trigger gets its row the same way (plan/29 §23: the DW and the departments
  // got Skill_Own_* on 20/10 and conform saw no row for them); once written, its row is the repo's.
  const own = ownSkills
    .map((s) => [hostSkillOf(s), gateOf(s.dir)?.trigger] as const)
    .filter((e): e is readonly [string, string] => typeof e[1] === "string" && Boolean(e[1]))
    .map(([host, trig]) => [host, `| ${trig} | \`.claude/skills/${host}/SKILL.md\` |`] as const);
  const missing = [...canon, ...own].filter(([host]) => !next.includes(`.claude/skills/${host}/`)).map(([, row]) => row);
  if (missing.length) {
    const lines = next.split(/\r?\n/);
    let last = -1;
    lines.forEach((l, i) => { if (/^\|.*`\.claude\/skills\/[^/`]+\/SKILL\.md`/.test(l)) last = i; });
    if (last >= 0) {
      lines.splice(last + 1, 0, ...missing);
      next = lines.join(next.includes("\r\n") ? "\r\n" : "\n");
    }
  }
  if (next !== text) writeFileSync(p, next);
}
