// The path arithmetic of a project move (projectmove.ts, movelinks.ts): how a folder is written, compared and renamed in a path.
import { lstatSync, readdirSync, realpathSync } from "node:fs";
import { posix, resolve, win32 } from "node:path";
import { toHostPath } from "../util/hostpath.js";

export const safeList = (d: string): string[] => {
  try {
    return readdirSync(d);
  } catch {
    return [];
  }
};
export const low = (p: string): string => p.replace(/\//g, "\\").replace(/\\+$/, "").toLowerCase();
export const under = (p: string | null, root: string): boolean => !!p && (low(p) === low(root) || low(p).startsWith(low(root) + "\\"));
export const swapPrefix = (p: string, from: string, to: string): string => to + p.replace(/\//g, "\\").slice(from.replace(/\\+$/, "").length);

export const WIN_ABS = /^([A-Za-z]:[\\/]|\\\\|\/\/)/;
/**
 * A path the way the HOST writes it - the form the store keys rows by. A Windows path (drive or UNC) is normalised as a
 * Windows path wherever zemory runs (in the Docker container node parses POSIX, and `resolve("D:\\x")` there glued the
 * cwd in front); a POSIX absolute path stays POSIX (a session recorded inside WSL); a relative path is taken from here.
 */
export function hostForm(p: string): string {
  if (WIN_ABS.test(p)) return win32.normalize(p.replace(/\//g, "\\")).replace(/(?<!^\\)\\+$/, "").replace(/^([A-Za-z]:)$/, "$1\\");
  if (p.startsWith("/")) return posix.normalize(p).replace(/(.)\/+$/, "$1");
  return toHostPath(resolve(p)).replace(/[\\/]+$/, "");
}
/** `\\wsl.localhost\<distro>\home\u\repo` (or `\\wsl$\…`) ⇒ `/home/u/repo`: the cwd a session run INSIDE the distro recorded. */
export function wslLinuxPath(p: string): string | null {
  const m = /^\\\\wsl(?:\.localhost|\$)\\[^\\]+(\\.*)?$/i.exec(p);
  return m ? (m[1] ?? "\\").replace(/\\/g, "/") : null;
}
/** The root a host path sits on: a drive, a UNC share (`\\server\share`), or `/`. */
export const hostRoot = (p: string): string => (WIN_ABS.test(p) ? win32.parse(p).root : "/").replace(/\\+$/, "").toLowerCase();

/**
 * The source is a link (junction / symlink) resolving to the target: the folder was already moved by other means and the old
 * path left pointing at the new one (08/11: the zemory repo robocopied D → H by a scheduled task, D:\…\zemory a junction).
 */
export function linksTo(src: string, dst: string): boolean {
  try {
    return lstatSync(src).isSymbolicLink() && low(realpathSync.native(src)) === low(realpathSync.native(dst));
  } catch {
    return false;
  }
}
