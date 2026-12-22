// The machine's own skills (`<home>/.claude/skills/<name>/`, a skill owned by no repo: session-launch, machine-reset, ...) come
// from HS like every other part: a skill part whose header says `machine: true` is installed there whole - its header file as
// SKILL.md with the `from:` line of the version installed, its scripts beside it. The person asked 22/12, from the PC, that a
// machine take them with its zemory update, so nobody copies them by hand between machines again.
// A copy changed by hand on the machine is never lost: it is set aside under data/machine-skills-keep/ before the new one lands.
import { cpSync, existsSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join } from "node:path";
import { SHELF } from "./harness-names.js";
import { STORE_DIR, fromLine, frontMatter, hashFiles, leafOf, listParts, parseFrom, readPartFiles, stampFrom } from "./store.js";

export interface MachineSkillStep {
  name: string;
  target: string;
  /** current: nothing to do · installed: was not there · updated: an untouched older copy · replaced: a copy changed by hand,
   *  set aside first (`kept`) */
  verdict: "current" | "installed" | "updated" | "replaced";
  version: number;
  kept?: string;
}

const MAIN = "SKILL.md";
// a translation is for people reading the store; the machine copy is what the host loads
const TRANSLATION = /\.[a-z]{2}\.md$/;
// the person's own backups beside a skill (SKILL.md.bak-2026-12-10) are theirs: never compared, never removed
const BACKUP = /\.bak-/;

/** What an installed copy holds, keyed the way the store names it (SKILL.md read as the part's header file). */
function installed(dir: string, main: string): Map<string, string> {
  const out = new Map<string, string>();
  for (const [f, t] of readPartFiles(dir)) if (!BACKUP.test(f)) out.set(f === MAIN ? main : f, t);
  return out;
}

/**
 * Install every `machine: true` skill of HS into `<home>/.claude/skills`. `dryRun` measures only. Never throws for one skill:
 * a skill that cannot be written is left as it was and the others go on.
 */
export function installMachineSkills(o: { storeDir?: string; home?: string; keepDir?: string; dryRun?: boolean; now?: Date } = {}): MachineSkillStep[] {
  const store = o.storeDir ?? STORE_DIR;
  const skills = join(o.home ?? homedir(), ".claude", "skills");
  const keepRoot = o.keepDir ?? join(store, "..", "..", "data", "machine-skills-keep");
  const stamp = (o.now ?? new Date()).toISOString().replace(/[:.]/g, "-");
  const out: MachineSkillStep[] = [];
  for (const part of listParts(store, SHELF.skills).filter((p) => p.meta.machine === "true")) {
    try {
      const main = `${leafOf(part.folder)}.md`;
      const theirs = readPartFiles(part.dir, main);
      for (const f of [...theirs.keys()]) if (TRANSLATION.test(f)) theirs.delete(f);
      const hash = hashFiles(theirs, main);
      const target = join(skills, part.name);
      const step: MachineSkillStep = { name: part.name, target, verdict: "installed", version: part.version };
      if (existsSync(join(target, MAIN))) {
        const mine = installed(target, main);
        const from = parseFrom(String(frontMatter(mine.get(main) ?? "")?.meta.from ?? ""));
        const mineHash = hashFiles(mine, main);
        if (mineHash === hash && from?.hash === hash && from.version === part.version) {
          out.push({ ...step, verdict: "current" });
          continue;
        }
        step.verdict = mineHash === hash || from?.hash === mineHash ? "updated" : "replaced";
        if (!o.dryRun) {
          if (step.verdict === "replaced") {
            step.kept = join(keepRoot, `${part.name}-${stamp}`);
            mkdirSync(dirname(step.kept), { recursive: true });
            cpSync(target, step.kept, { recursive: true });
          }
          // what the old copy had and the new one has not goes (it is in the keep folder when it was changed by hand)
          for (const f of mine.keys()) if (!theirs.has(f)) rmSync(join(target, f === main ? MAIN : f), { force: true });
        }
      }
      if (!o.dryRun) {
        for (const [f, t] of theirs) {
          const to = join(target, f === main ? MAIN : f);
          mkdirSync(dirname(to), { recursive: true });
          writeFileSync(to, f === main ? stampFrom(t, fromLine(part, hash)) : t);
        }
      }
      out.push(step);
    } catch {
      /* this skill stays as it was; the next one goes on */
    }
  }
  return out;
}

/** One line per skill for a person: what was done, and where a hand-changed copy went. */
export function machineSkillsReport(steps: MachineSkillStep[]): string[] {
  return steps.map((s) => `  ${s.verdict === "current" ? "✓" : "↻"} ${s.name} v${s.version} — ${s.verdict}${s.kept ? ` (the copy changed here is kept in ${s.kept})` : ""}`);
}
