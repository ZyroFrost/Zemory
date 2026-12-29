// The repos the folder mirror carries beside zemory's own three folders (plan/24 §9.12). A personal NON-APP repo has no git remote, so
// this channel is its only road to the person's other machine.
//
// What was sent cannot be taken back, so each rule here is asked on BOTH ends: by the scan before a file is declared, and again
// before a received one is written - the other end may run another build.
import { existsSync, lstatSync, realpathSync } from "node:fs";
import { basename, dirname, isAbsolute, join, relative, sep } from "node:path";
import { getTreeRoots } from "../../config/settings.js";
import { readMarker } from "../../core/config.js";
import { consColumn } from "../../docs/cons-read.js";
import { SECRET_ALLOW_DEFAULTS, SECRET_DEFAULTS } from "../../docs/guard-gen.js";
import { listKnownProjects } from "../../projects.js";
import { toLocalPath } from "../../util/hostpath.js";

/** A carried repo on the wire: its path below `Workspace`, the same on every machine. Each machine finds its own place for it. */
export type RepoArea = `repo/${string}`;
const PREFIX = "repo/";
export const isRepoArea = (area: string): area is RepoArea => area.startsWith(PREFIX);

/** What makes a folder a repo of the harness. It travels last (mirror.ts), so its arrival means the whole repo is there. */
export const REPO_MARKER = "docs/.harness.json";

/** The first two repos, until both machines are measured equal; then this list goes and every personal NON-APP repo travels. */
const PILOT: readonly string[] = ["Personal/Knowledge/Repo_Check", "Personal/Knowledge/AI_Study"];

/** Injected roots: the gates build two fake machines in one process. Nothing injected = this machine's own. */
export interface MirrorOpts {
  repoRoot?: string;
  storeRoot?: string;
  /** The tree roots of a fake machine and the repos it knows. Other roots injected without these ⇒ no repo at all, never the real tree. */
  treeRoots?: string[];
  repos?: () => string[];
}

/** The link-free path; of one that does not exist yet, its nearest existing parent's. */
function real(p: string): string {
  try {
    return realpathSync.native(p);
  } catch {
    const up = dirname(p);
    return up === p ? p : join(real(up), basename(p));
  }
}

/** `p` below `dir` with `/`, "" for `dir` itself, null outside it. */
function below(dir: string, p: string): string | null {
  const rel = relative(dir, p);
  return isAbsolute(rel) || rel.split(sep)[0] === ".." ? null : rel.split(sep).join("/");
}

function workspaces(o: MirrorOpts): string[] {
  const roots = o.treeRoots ?? (o.repoRoot ?? o.storeRoot ? [] : getTreeRoots().map(toLocalPath));
  return roots.map((r) => join(r, "Workspace")).filter((w) => existsSync(w));
}

/** Does this folder lead into a company area, whatever its own path says? */
const leadsToCompany = (p: string, spaces: string[]): boolean => spaces.some((w) => below(real(join(w, "Company")), real(p)) !== null);

/** The profile the repo's marker declares; null = no marker there. */
function profileOf(root: string): "app" | "non-app" | null {
  const marker = readMarker(root);
  return marker ? (marker.data.profile === "non-app" ? "non-app" : "app") : null;
}

/** A path that means the same file on every machine: no `..`, no drive or stream, nothing Windows drops from the end of a name. */
const plain = (path: string): boolean => path.split("/").every((s) => s !== "" && !/[:\\]|[. ]$/.test(s));

/** Why a repo at this path below `Workspace` does not travel, or null. `profile` null = not known here: its folder is still to come. */
export function carryRefusal(path: string, profile: "app" | "non-app" | null): string | null {
  const segs = path.split("/");
  if (!plain(path)) return "not a plain path";
  if (segs[0].toLowerCase() !== "personal") return "only a repo under Workspace/Personal travels, a company repo never does";
  if (segs.length < 3) return "not a repo under a kind of Personal";
  return profile === "app" ? "an APP repo travels by GitHub" : null;
}

/** Is this the area of a repo that may travel, by its name alone? */
export const isCarriedArea = (area: string): area is RepoArea => isRepoArea(area) && carryRefusal(area.slice(PREFIX.length), null) === null;

/** The repos this machine declares and sends. */
export function carriedRepos(o: MirrorOpts = {}): Array<{ area: RepoArea; path: string }> {
  const spaces = workspaces(o);
  const out: Array<{ area: RepoArea; path: string }> = [];
  if (!spaces.length) return out;
  for (const root of o.repos ? o.repos() : listKnownProjects().map((p) => p.local)) {
    // spelled as the disk has it; a kind kept on another drive through a link keeps the path it has in the tree
    const path = spaces.map((w) => below(real(w), real(root)) || below(w, root)).find(Boolean);
    if (!path || profileOf(root) !== "non-app" || carryRefusal(path, "non-app") || leadsToCompany(root, spaces)) continue;
    if (!o.repos && !PILOT.includes(path)) continue;
    out.push({ area: `repo/${path}`, path: root });
  }
  return out;
}

/** Can this machine give a carried repo a place? Declared in `hello`: a peer that does not say so is told of no repo. */
export const takesRepos = (o: MirrorOpts = {}): boolean => workspaces(o).length > 0;

/** Where a carried repo lives on this machine: the tree root that already has it, else the first one with a Workspace. */
export function repoPlace(area: RepoArea, o: MirrorOpts = {}): { path: string } | { refused: string } {
  const rel = area.slice(PREFIX.length);
  const name = carryRefusal(rel, null);
  if (name) return { refused: name };
  const spaces = workspaces(o);
  if (!spaces.length) return { refused: "this machine has no tree root with a Workspace folder (setting treeRoot)" };
  const path = spaces.map((w) => join(w, rel)).find((p) => existsSync(p)) ?? join(spaces[0], rel);
  if (leadsToCompany(path, spaces)) return { refused: "its folder here leads into Workspace/Company" };
  const kind = carryRefusal(rel, profileOf(path));
  return kind ? { refused: kind } : { path };
}

/** Folders and files that stay on their machine at any depth, as the `.stignore` of these repos has them. */
const STAY = new Set([".git", "data", "exports", "external", ".vault", ".harness-state", ".stfolder", ".stversions"]);
const OS_FILE = /^(?:desktop\.ini|\.ds_store|thumbs\.db|~\$.*)$/i;

const glob = (p: string): RegExp => new RegExp(`^${p.split("*").map((s) => s.replace(/[.+?^${}()|[\]\\]/g, "\\$&")).join(".*")}$`, "i");
const SECRET = SECRET_DEFAULTS.map(glob);
const SECRET_SAMPLE = SECRET_ALLOW_DEFAULTS.map(glob);
/** The names every repo's guard keeps out of git, and those this repo declares of its own: a name, or a path matched at any depth. */
const isSecret = (segs: readonly string[], declared: readonly string[]): boolean =>
  segs.some((name, i) => {
    if (SECRET_SAMPLE.some((re) => re.test(name))) return false;
    const endingHere = (p: string): string => segs.slice(Math.max(0, i + 1 - p.split("/").length), i + 1).join("/");
    return SECRET.some((re) => re.test(name)) || declared.some((p) => glob(p).test(endingHere(p)));
  });

const HARNESS = /^(?:docs\/agent\/(?:01_LAW|02_STRUCTURE|03_SKILLS)|\.claude\/skills)\//i;
const CONS = /^docs\/agent\/01_LAW\/_Cons\/(?:[^/]+\/)?[^/]+\/Cons(?:\.[a-z]{2})?\.md$/i;
const ARTICLE = /^docs\/agent\/01_LAW\/_Cons\/(?:[^/]+\/)?Cons_(?:Gate|Keys|Core)_(\d{3})_[A-Za-z0-9]+\/[^/]+$/i;
const OWN_SKILL = /^docs\/agent\/03_SKILLS\/Skill_Own_[A-Za-z0-9]+\//i;
/** A copy `zemory sync` builds from HS on each machine. What the repo wrote itself is not one: its constitution, its articles from 101, its
 *  own skills - the three the hook of law 83 lets a repo edit. */
const harnessCopy = (rel: string): boolean =>
  HARNESS.test(rel) && !CONS.test(rel) && !OWN_SKILL.test(rel) && Number(ARTICLE.exec(rel)?.[1] ?? 0) < 101;

/** Why a file of a carried repo stays on its machine, or null. By name alone, so either end can ask before it reads a byte. */
export function repoStay(rel: string, declared: readonly string[] = []): string | null {
  const segs = rel.split("/");
  const name = segs[segs.length - 1];
  if (!plain(rel)) return "not a plain path";
  const kept = segs.find((s) => STAY.has(s.toLowerCase()));
  if (kept) return `${kept.toLowerCase()} stays on its machine`;
  if (isSecret(segs, declared)) return "secret file";
  if (/\.local\./i.test(name)) return "settings of one machine";
  if (/^attic\/harness-bak\//i.test(rel)) return "backup of a harness move";
  if (OS_FILE.test(name)) return "file of the operating system";
  return harnessCopy(rel) ? "harness copy, built on each machine by zemory sync" : null;
}

const SECRETS_FOR_MS = 10 * 60_000;
const secretsOf = new Map<string, { at: number; names: string[] }>();
/** The secret file names a repo declares of its own, from the two places its guard reads them: the marker and frame 14 of its constitution.
 *  Kept ten minutes - the scan asks every 15 s and reading a constitution takes 50 ms. */
export function declaredSecrets(root: string): string[] {
  const hit = secretsOf.get(root);
  if (hit && Date.now() - hit.at < SECRETS_FOR_MS) return hit.names;
  const marked = readMarker(root)?.data.secretNames;
  const names = [...(Array.isArray(marked) ? marked : []), ...consColumn(join(root, "docs", "agent"), "Cons_Gate_14_Access", "File")]
    .filter((s): s is string => typeof s === "string" && s.trim() !== "")
    .map((s) => s.trim().replace(/\\/g, "/").replace(/^\.?\/|\/+$/g, ""));
  secretsOf.set(root, { at: Date.now(), names });
  return names;
}

/** Is a folder between the repo's root and this file, or the file itself, a link? Its target may lie outside the repo. */
export function throughLink(root: string, rel: string): boolean {
  let at = root;
  for (const s of rel.split("/")) {
    at = join(at, s);
    try {
      if (lstatSync(at).isSymbolicLink()) return true;
    } catch {
      return false; // not there yet, and nothing below it either
    }
  }
  return false;
}
