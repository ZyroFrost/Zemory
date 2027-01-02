// What leads to a moved folder from outside it (projectmove.ts): the links on this machine, and the pointer to Global Memory.
// The global `zemory` command is such a link, and every hook runs it: from the rename until the link is re-pointed, no hook of
// any session on the machine can run, and the guard stops every tool (02/01). So both are done right after the rename.
import { lstatSync, readFileSync, readlinkSync, symlinkSync, unlinkSync, writeFileSync } from "node:fs";
import { join, win32 } from "node:path";
import { low, safeList, swapPrefix, under } from "./movepaths.js";

export interface RepoLink {
  link: string;
  target: string;
}

/** Where the link at this path leads, null = no link there. Also for a link that leads nowhere: existsSync, and Test-Path of
 *  PowerShell, answer false for that one as if nothing stood there. */
export function linkTarget(p: string): string | null {
  try {
    return lstatSync(p).isSymbolicLink() ? readlinkSync(p).replace(/^\\\\\?\\/, "").replace(/(?<!:)\\+$/, "") : null;
  } catch {
    return null;
  }
}

/**
 * The folders a link to a repo is kept in on this machine: the same parent folder on every drive (D:\…\Apps\x a junction to
 * H:\…\Apps\x) and the node_modules of each folder on PATH (`npm link` puts the global command there).
 */
export function linkPlaces(repo: string, path = process.env.PATH ?? ""): string[] {
  const npm = path.split(";").filter(Boolean).map((p) => win32.join(p.replace(/"/g, ""), "node_modules"));
  if (!/^[A-Za-z]:\\/.test(repo)) return npm;
  const parent = win32.dirname(repo).slice(2);
  return [..."CDEFGHIJKLMNOPQRSTUVWXYZ"].map((d) => `${d}:${parent}`).concat(npm);
}

/** The links in those folders (and in their @scope folders) that lead into `repo`, as they are written on disk. */
export function linksInto(repo: string, places: string[] = process.platform === "win32" ? linkPlaces(repo) : []): RepoLink[] {
  const out = new Map<string, RepoLink>();
  const look = (dir: string, scopes: boolean): void => {
    for (const name of safeList(dir)) {
      const link = join(dir, name);
      const target = linkTarget(link);
      if (target !== null) {
        if (under(target, repo)) out.set(low(link), { link, target });
      } else if (scopes && name.startsWith("@")) look(link, false);
    }
  };
  for (const p of places) look(p, true);
  return [...out.values()];
}

/** Lead a link to another place. Only the link is replaced, never what it leads to. Refused ⇒ it stands as it was, and false. */
export function repoint(l: RepoLink, target: string): boolean {
  try {
    unlinkSync(l.link);
  } catch {
    return false;
  }
  try {
    symlinkSync(target, l.link, "junction");
    return true;
  } catch {
    try { symlinkSync(l.target, l.link, "junction"); } catch { /* the caller names it either way */ }
    return false;
  }
}

/** The paths of location.json that lie in the moved folder, written for the new place. Returns how many change. */
export function repointLocation(file: string, from: string, to: string, apply: boolean): number {
  let j: Record<string, unknown>;
  try {
    j = JSON.parse(readFileSync(file, "utf8"));
  } catch {
    return 0; // no pointer: Global Memory is at its default place, outside every repo
  }
  let n = 0;
  for (const [k, v] of Object.entries(j)) {
    if (typeof v !== "string" || !under(v, from) || swapPrefix(v, from, to) === v) continue;
    j[k] = swapPrefix(v, from, to);
    n++;
  }
  if (n && apply) writeFileSync(file, JSON.stringify(j, null, 2) + "\n");
  return n;
}
