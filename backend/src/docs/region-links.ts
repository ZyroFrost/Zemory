// plan/29 §14b (user 2026-10-19): the workspace is the cluster; a repo's role belongs to the template it is assembled from
// (structure.json › role: name · manages · managed_by · owner rule · provides). The marker names only WHICH repo is the owner
// (the solid line) and whose services it uses by kind (the dotted lines). This reads those and checks them against the roles
// of the templates on both ends.
import { existsSync, readdirSync, readFileSync, realpathSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { readMarker } from "../core/config.js";
import { findKit, kitStructure, STORE_DIR } from "./store.js";
import { listDir } from "../util/list-dir.js";

export interface TemplateRole {
  name: string;
  manages: string[];
  managed_by: string[];
  /** required · optional · none */
  owner: string;
  provides: string[];
  /** "local": git is the repo's backup on this machine — no remote, never pushed (Struc_Repo_Dept, user 2026-10-19) */
  git?: string;
}

/** The role of a template (`structure.json › role` of a repo structure), or null when the template declares none. */
export function templateRole(structureDir: string): TemplateRole | null {
  try {
    const r = (JSON.parse(readFileSync(join(structureDir, "structure.json"), "utf8")) as { role?: Partial<TemplateRole> }).role;
    if (!r || typeof r.name !== "string") return null;
    const list = (v: unknown): string[] => (Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : []);
    return { name: r.name, manages: list(r.manages), managed_by: list(r.managed_by), owner: String(r.owner ?? "optional"), provides: list(r.provides),
      ...(typeof r.git === "string" ? { git: r.git } : {}) };
  } catch {
    return null;
  }
}

/** The role of the repo at `root`: the role of the template of the set its marker names; null when it has no set. */
// The role of a set, by set name, for a minute: finding it reads every set of HS, and a region asks it once per repo -
// 14 s a repo through the Docker drive mount, 272 s for one workspace graph (measured 2026-10-23). HS changes a few
// times a day; a minute is how long a change can take to show here.
const roleMemo = new Map<string, { at: number; role: TemplateRole | null }>();
const ROLE_TTL_MS = 60_000;

export function repoRole(root: string, storeDir = STORE_DIR): TemplateRole | null {
  const kitName = readMarker(root)?.data.kit;
  if (typeof kitName !== "string" || !kitName) return null;
  const key = `${storeDir}\u0000${kitName}`;
  const hit = roleMemo.get(key);
  if (hit && Date.now() - hit.at < ROLE_TTL_MS) return hit.role;
  const kit = findKit(kitName, storeDir);
  const struc = kit ? kitStructure(kit, storeDir) : null;
  const role = struc ? templateRole(struc.dir) : null;
  roleMemo.set(key, { at: Date.now(), role });
  return role;
}

const isRepo = (d: string): boolean => existsSync(join(d, "docs", ".harness.json")) || existsSync(join(d, ".git"));

/**
 * The system temp folder is no workspace: it holds other programs' folders and the repos tests leave behind. A region search
 * never reads it nor climbs past it, and a repo made right in it (a test's tempDir) stands alone. 07/12: conform on such a
 * repo read %TEMP% (31,318 entries) two levels deep and took 124 stray repos for its workspace - 12.6 s a call.
 */
let tempTops: Set<string> | null = null;
const dirKey = (d: string): string => (process.platform === "win32" ? resolve(d).toLowerCase() : resolve(d));
function isTempTop(dir: string): boolean {
  if (!tempTops) {
    tempTops = new Set([dirKey(tmpdir())]);
    try { tempTops.add(dirKey(realpathSync.native(tmpdir()))); } catch { /* the short form is enough */ }
  }
  return tempTops.has(dirKey(dir));
}

/** Services an organisation provides from a shared synced folder, not a repo: the kind → the folder's fixed name. */
const SHARED_FOLDER: Record<string, string> = { design: "_Design", glossary: "_Glossary" };

/** The organisation folder `name` (a non-repo folder) in one of the four folders above `root`, or null. */
function sharedFolderAbove(root: string, name: string): string | null {
  let up = dirname(resolve(root));
  for (let i = 0; i < 4; i++) {
    const p = join(up, name);
    if (existsSync(p) && !isRepo(p)) return p;
    const next = dirname(up);
    if (next === up) break;
    up = next;
  }
  return null;
}

/** A repo of the workspace by folder name: up to three levels above `from`, and up to two levels below each of those. */
export function findRegionRepo(name: string, from: string): string | null {
  let up = dirname(from);
  for (let level = 0; level < 3 && !isTempTop(up); level++) {
    const hit = (function seek(d: string, depth: number): string | null {
      for (const { name: e, abs: p, isDir } of listDir(d) ?? []) {
        if (e.startsWith(".") || e === "node_modules" || !isDir) continue;
        if (e === name && isRepo(p)) return p;
        if (depth < 2 && !isRepo(p)) { const deeper = seek(p, depth + 1); if (deeper) return deeper; }
      }
      return null;
    })(up, 0);
    if (hit) return hit;
    const next = dirname(up);
    if (next === up) break;
    up = next;
  }
  return null;
}

/**
 * The folder a workspace is read from: the nearest folder above `root` (up to four levels) that directly holds a repo of
 * the role workspace-manager, else the folder above `root`. 20/10: AcmeHub (system-manager, `_Project/ERP/`) could not see
 * the app-data repo it manages (`_DB_AppCore`, beside the DW) because the workspace was read from its own parent only.
 */
export function regionBase(root: string, storeDir = STORE_DIR): string {
  let up = dirname(resolve(root));
  for (let i = 0; i < 4 && !isTempTop(up); i++) {
    let ents: string[];
    try { ents = readdirSync(up); } catch { break; }
    for (const e of ents) {
      const p = join(up, e);
      if (e.startsWith(".") || resolve(p) === resolve(root) || !isRepo(p)) continue;
      if (repoRole(p, storeDir)?.name === "workspace-manager") return up;
    }
    const next = dirname(up);
    if (next === up) break;
    up = next;
  }
  return dirname(resolve(root));
}

/** Every repo of the workspace `root` sits in: under its base (regionBase), and up to two levels below. */
export function regionRepos(root: string, storeDir = STORE_DIR): string[] {
  const base = regionBase(root, storeDir);
  if (isTempTop(base)) return isRepo(root) ? [resolve(root)] : []; // a repo right in the temp folder stands alone (isTempTop)
  const out: string[] = [];
  (function seek(d: string, depth: number): void {
    for (const { name: e, abs: p, isDir } of listDir(d) ?? []) {
      if (e.startsWith(".") || e === "node_modules" || !isDir) continue;
      if (isRepo(p)) out.push(p);
      else if (depth < 2) seek(p, depth + 1);
    }
  })(base, 0);
  return out;
}

/** The marker owner that keeps a repo out of every manager's sync (managedRepos never claims it, conform accepts it). */
export const OWNER_NONE = "none";

/**
 * The workspace declarations of the repo at `root`: `wrong` (blocking) — the owner rule of its template broken, an owner whose
 * template does not manage this one, a service from a repo whose template does not provide it, a name that is no repo, the old
 * marker key `role`; `pending` (advisory) — a repo named whose template is not assembled yet, so it cannot be judged.
 * A repo assembled from no set is not judged. Owner "none" (OWNER_NONE) keeps a repo out of every manager — allowed only where
 * its template makes the owner optional.
 */
export function regionLinkFindings(root: string, storeDir = STORE_DIR): { wrong: string[]; pending: string[] } {
  const wrong: string[] = [];
  const pending: string[] = [];
  const m = readMarker(root)?.data ?? {};
  if (typeof m.role === "string") wrong.push(`the marker key "role" is gone — the role comes from the template (drop the key; sync does it)`);
  const role = repoRole(root, storeDir);
  if (!role) return { wrong, pending };
  const owner = m.owner;
  const uses = (m.uses && typeof m.uses === "object" ? m.uses : {}) as Record<string, unknown>;
  const label = (at: string): string => repoRole(at, storeDir)?.name ?? "no template";
  if (Array.isArray(owner)) wrong.push("one owner only — owner is a single repo name");
  // 2026-11-20: an app the user keeps out of a system-manager's sync (Website beside ERP) — no repo name, a stand-alone
  else if (owner === OWNER_NONE) {
    if (role.owner === "required") wrong.push(`a ${role.name} must name its owner — "${OWNER_NONE}" is only for a repo whose owner is optional`);
  } else if (typeof owner === "string" && owner) {
    if (role.owner === "none") wrong.push(`a ${role.name} has no owner (its template says owner: none)`);
    const at = findRegionRepo(owner, root);
    if (!at) wrong.push(`owner "${owner}" is no repo of this workspace`);
    else {
      const theirs = repoRole(at, storeDir);
      if (!theirs) pending.push(`owner "${owner}" is assembled from no template yet — checked once it is`);
      else if (!theirs.manages.includes(role.name)) wrong.push(`owner "${owner}" (${theirs.name}) does not manage a ${role.name}`);
    }
  } else if (role.owner === "required") {
    // no repo of the workspace holds a template that manages this role yet ⇒ the owner cannot be named: advisory until one does
    // (2026-10-19: _DB_AppCore is app-data, and no system-manager repo exists)
    const manager = regionRepos(root, storeDir).some((at) => repoRole(at, storeDir)?.manages.includes(role.name));
    if (manager) wrong.push(`a ${role.name} must name its owner (a ${role.managed_by.join(" · ") || "manager"})`);
    else pending.push(`a ${role.name} names no owner — no repo of the workspace is a ${role.managed_by.join(" · ") || "manager"} yet`);
  }
  for (const [kind, target] of Object.entries(uses)) {
    if (typeof target !== "string" || !target) { wrong.push(`uses.${kind}: one repo name`); continue; }
    // design and glossary come from the organisation's shared synced folders (_Design · _Glossary, slots Design_172 ·
    // Glossary_156 of Struc_Region_Company), which are no repos; Struc_Region_Workspace names them in its marker example
    if (SHARED_FOLDER[kind] !== undefined) {
      if (target !== SHARED_FOLDER[kind]) wrong.push(`uses.${kind} "${target}": the ${kind} provider is the organisation folder ${SHARED_FOLDER[kind]}`);
      else if (!sharedFolderAbove(root, target)) wrong.push(`uses.${kind} "${target}" is no folder of this organisation`);
      continue;
    }
    const at = findRegionRepo(target, root);
    if (!at) { wrong.push(`uses.${kind} "${target}" is no repo of this workspace`); continue; }
    const theirs = repoRole(at, storeDir);
    if (!theirs) pending.push(`uses.${kind} "${target}" is assembled from no template yet — checked once it is`);
    else if (!theirs.provides.includes(kind)) wrong.push(`uses.${kind} "${target}" (${label(at)}) does not provide ${kind}`);
  }
  return { wrong, pending };
}

