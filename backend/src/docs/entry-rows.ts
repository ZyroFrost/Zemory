// The trigger table of the entry file (AGENTS.md): one row per skill, and every row points at the skill's own file in the harness,
// never at the copy a host reads by default (Cons_Gate_09_Purpose). A row that still names the host copy is read as the same skill
// and pointed at the source.
import { basename } from "node:path";
import { atHome } from "./adapt.js";
import { gateOf, hostSkillOf, type Part } from "./store.js";

const ROW = /^(\|.*\|\s*)`(?:\.claude\/skills\/([^/`]+)\/SKILL\.md|(?:[^`]*\/)?03_SKILLS\/([^/`]+)\/\3\.md)`(\s*\|\s*)$/;

/** The rows of `text` brought up to the skills: a store skill's row takes the skill's own trigger words (a skill has one row, a
 *  second goes); a row of the repo's own keeps its words and has its path moved to the source; a skill with a trigger and no row
 *  gets one after the last skill row. `home` is the repo's harness home. */
export function pointRows(text: string, skills: Part[], ownSkills: Part[], home: string | undefined): string {
  const fileOf = (s: Part): string => { const leaf = basename(s.dir); return "`" + atHome(`docs/agent/03_SKILLS/${leaf}/${leaf}.md`, home) + "`"; };
  const all = [...skills, ...ownSkills], byHost = new Map(all.map((s) => [hostSkillOf(s), s] as const));
  const byLeaf = new Map(all.map((s) => [basename(s.dir), hostSkillOf(s)] as const));
  const hostOfRow = (l: string): string | undefined => { const m = ROW.exec(l); return m ? (m[2] ?? byLeaf.get(m[3]) ?? m[3]) : undefined; };
  const rowsOf = (list: Part[]): Array<readonly [string, string]> => list.flatMap((s) => {
    const trig = gateOf(s.dir)?.trigger;
    return typeof trig === "string" && trig ? [[hostSkillOf(s), `| ${trig} | ${fileOf(s)} |`] as const] : [];
  });
  const canon = new Map(rowsOf(skills)), eol = text.includes("\r\n") ? "\r\n" : "\n", seen = new Set<string>();
  let next = text.split(/\r?\n/).filter((l) => {
    const host = hostOfRow(l);
    if (!host || !canon.has(host)) return true;
    if (seen.has(host)) return false;
    seen.add(host);
    return true;
  }).map((l) => {
    const host = hostOfRow(l), m = ROW.exec(l), s = host ? byHost.get(host) : undefined;
    if (host && canon.has(host)) return canon.get(host)!;
    return s && m ? m[1] + fileOf(s) + m[4] : l;
  }).join(eol);
  // A skill the set gained after the repo was assembled, and a skill of the repo's own with a gate.json trigger (plan/29 §23),
  // has no row yet: it goes in after the last skill row; a row already there is not doubled.
  const present = new Set(next.split(/\r?\n/).map(hostOfRow).filter(Boolean));
  const missing = [...canon, ...rowsOf(ownSkills)].filter(([host]) => !present.has(host)).map(([, row]) => row);
  if (missing.length) {
    const lines = next.split(/\r?\n/);
    let last = -1;
    lines.forEach((l, i) => { if (hostOfRow(l)) last = i; });
    if (last >= 0) {
      lines.splice(last + 1, 0, ...missing);
      next = lines.join(eol);
    }
  }
  return next;
}
