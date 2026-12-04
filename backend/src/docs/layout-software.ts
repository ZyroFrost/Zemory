// The checks of `Software/` on a data drive (Software_147 · Software_148 · Software_149): the groups, the program folders,
// what a program folder holds and how it is named. Split out of layout.ts, which walks the whole drive and calls this.

import { join, relative, sep } from "node:path";

type Entry = { name: string; dir: boolean };
export interface SoftwareFinding {
  check: "unknown-value" | "program-stray" | "program-name";
  path: string;
  fix: string;
}

/**
 * The only parts a program folder may hold (Software_149): its installer, its installed copy, its own data. A part exists
 * only when it has something to hold, so a missing part is never a finding - only an item outside these parts is.
 */
const PROGRAM_PARTS = ["Setup", "App", "Data"] as const;
const isProgramPart = (name: string): boolean => (PROGRAM_PARTS as readonly string[]).includes(name);
/** Groups whose children are packs, not programs: a driver or a font has no installed copy. */
const PACK_GROUPS = /^(Drivers|Fonts)$/;
/** Folders beside the groups that hold no program, so their children are not program folders: the tools' shared cache
 *  (Software_177_Cache, one folder per tool). */
const NOT_PROGRAMS = /^Cache$/;

/**
 * The program folders of a group: `<Group>\<App>\` or `<Group>\<Vendor>\<App>\`. A folder is a program when it holds a
 * program part, a file, or nothing; otherwise it is a vendor level and its children are the programs.
 */
function programsIn(groupDir: string, entries: (dir: string) => Entry[]): string[] {
  const out: string[] = [];
  for (const c of entries(groupDir).filter((x) => x.dir)) {
    const p = join(groupDir, c.name);
    const own = entries(p);
    const subs = own.filter((x) => x.dir);
    const isProgram = subs.length === 0 || own.some((x) => !x.dir) || subs.some((s) => isProgramPart(s.name));
    if (isProgram) out.push(p);
    // a vendor level's `_` folder (`_Setup\`) holds what the vendor's programs share (the block law): not a program
    else out.push(...subs.filter((s) => !s.name.startsWith("_")).map((s) => join(p, s.name)));
  }
  return out;
}

/** Findings for `software` (the `Software/` folder of a drive). `onSlot` answers whether `Software/<group>` is a slot. */
export function softwareFindings(
  software: string,
  entries: (dir: string) => Entry[],
  onSlot: (group: string) => boolean,
  splitMark: string,
): SoftwareFinding[] {
  const out: SoftwareFinding[] = [];
  for (const a of entries(software).filter((x) => x.dir)) {
    // `_<Vendor>\` beside the groups: a vendor's kit shared by its programs in several groups (Software_147, the block law)
    if (a.name.startsWith("_")) continue;
    if (!onSlot(a.name)) {
      out.push({ check: "unknown-value", path: join(software, a.name), fix: "Software/ holds the groups of Software_148 only" });
      continue;
    }
    if (PACK_GROUPS.test(a.name) || NOT_PROGRAMS.test(a.name)) continue;
    const group = join(software, a.name);
    for (const prog of programsIn(group, entries)) {
      // Software_149 Naming: a vendor and a program are named without spaces (`PowerBI`, not `Power BI`)
      const spaced = relative(group, prog).split(sep).filter((n) => /\s/.test(n));
      if (spaced.length) {
        out.push({ check: "program-name", path: prog, fix: `a vendor or program folder is named without spaces (Software_149 Naming: PowerBI, VSCode) - rename ${spaced.map((n) => `"${n}"`).join(", ")}, then fix the shortcuts, junctions and registry values that point at the old path` });
      }
      const stray = entries(prog).filter((x) => (x.dir ? !isProgramPart(x.name) : x.name !== splitMark)).map((x) => x.name);
      if (stray.length) {
        out.push({ check: "program-stray", path: prog, fix: `a program folder holds only Setup/ (installer) · App/ (installed copy) · Data/ (its own data), each only when it has something to hold - move ${stray.join(", ")} into its part` });
      }
    }
  }
  return out;
}
