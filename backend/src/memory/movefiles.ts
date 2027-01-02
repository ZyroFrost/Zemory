// The file work of a project move (projectmove.ts): a copy that is measured, and one folder merged into another.
import { cpSync, existsSync, readdirSync, renameSync, statSync } from "node:fs";
import { join } from "node:path";

/** Files and bytes under a folder: the measure a copy is verified by. */
export function tally(dir: string): { files: number; bytes: number } {
  const out = { files: 0, bytes: 0 };
  const walk = (d: string): void => {
    for (const e of readdirSync(d, { withFileTypes: true })) {
      const p = join(d, e.name);
      if (e.isDirectory()) walk(p);
      else if (e.isFile()) {
        out.files++;
        out.bytes += statSync(p).size;
      }
    }
  };
  walk(dir);
  return out;
}

/** Copy a folder to a place that does not exist yet, then measure both: same files and same bytes, or not ok. */
export function copyFolderVerified(src: string, dst: string): { ok: boolean; source: { files: number; bytes: number }; copy: { files: number; bytes: number } } {
  cpSync(src, dst, { recursive: true, errorOnExist: true, force: false, preserveTimestamps: true });
  const source = tally(src);
  const copy = tally(dst);
  return { ok: source.files === copy.files && source.bytes === copy.bytes, source, copy };
}

/** Relative paths that are a FILE (or a file vs folder) on both sides: a merge of `src` into `dst` would overwrite them. */
export function mergeClashes(src: string, dst: string, rel = ""): string[] {
  const out: string[] = [];
  for (const e of readdirSync(src, { withFileTypes: true })) {
    const d = join(dst, e.name);
    if (!existsSync(d)) continue;
    if (e.isDirectory() && statSync(d).isDirectory()) out.push(...mergeClashes(join(src, e.name), d, join(rel, e.name)));
    else out.push(join(rel, e.name));
  }
  return out;
}

/** Move every entry of `src` into `dst` (a folder on both sides is merged the same way); returns the entries moved. */
export function mergeInto(src: string, dst: string): number {
  let n = 0;
  for (const e of readdirSync(src, { withFileTypes: true })) {
    const s = join(src, e.name);
    const d = join(dst, e.name);
    if (existsSync(d)) n += mergeInto(s, d); // a folder on both sides: mergeClashes ruled out a file
    else {
      renameSync(s, d);
      n++;
    }
  }
  return n;
}
