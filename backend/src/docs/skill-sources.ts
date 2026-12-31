// Which skills of a repo have a source in its harness, which are met only in the copy a host loads (`.claude/skills`), and which
// have no row in the trigger table of AGENTS.md. A row names a skill by its own file (`03_SKILLS/<Skill>/<Skill>.md`) or, in a
// row written before that, by its host copy (`.claude/skills/<host>/`): both count. A skill with no source is never taken as a
// skill: it moves to `Skill_Own_<Name>` (Cons_Gate_09_Purpose, Rule_Gate_83_HarnessFromStore Do 10).
import { basename } from "node:path";
import { SHELF } from "./harness-names.js";
import { hostSkillOf, listParts } from "./store.js";

export interface SkillSources {
  /** host names found in `.claude/skills` that have a source in the harness */
  sourced: string[];
  /** host names found only in `.claude/skills` (a folder harness only: a file harness keeps its skills there) */
  noSource: string[];
  /** host names with no row in the trigger table of AGENTS.md */
  noTrigger: string[];
}

/** `agentDir`: the repo's folder harness, or null for a file harness; `onDisk`: the host names found in its `.claude/skills`;
 *  `agents`: the text of its AGENTS.md. */
export function skillSources(agentDir: string | null, onDisk: string[], agents: string): SkillSources {
  const leaf = new Map(agentDir ? listParts(agentDir, SHELF.skills).map((p) => [hostSkillOf(p), basename(p.dir)] as const) : []);
  const rowed = (d: string): boolean => agents.includes(`.claude/skills/${d}/`) || (leaf.has(d) && agents.includes(`03_SKILLS/${leaf.get(d)}/${leaf.get(d)}.md`));
  return {
    sourced: agentDir ? onDisk.filter((d) => leaf.has(d)) : onDisk,
    noSource: agentDir ? onDisk.filter((d) => !leaf.has(d)) : [],
    noTrigger: onDisk.filter((d) => !rowed(d)),
  };
}
