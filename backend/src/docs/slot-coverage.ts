// Rule_Gate_73_GateEveryRule v6: every slot whose text states a duty has a machine check, and a `## Check` that promises one names
// the code that does it. The HS test and `zemory gates` (this law's own gate) read the slots through this one function.
//
// 16/12: the old measure counted a slot as checked when its TEXT held the word "conform" and let 135 text-only slots stand as a
// number that could only fall. Venv_108 said "conform reds it" with no code behind it, so the badge stayed green while an agent
// built a .venv the slot forbids. Now a slot counts only by its gate.json keys and by codes that exist.
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

export interface SlotCoverage {
  /** Slots whose `## Check` says a part has no machine check yet: open gaps the slot declares itself. */
  openGap: string[];
  /** Slots whose `## Check` promises a machine check (conform · gate · hook · guard · validate) with no code named and no gate.json key. */
  promiseNoCode: string[];
  /** `slot: code` - a finding code a `## Check` names in brackets, ``(`code`)``, that no check of zemory emits. */
  unknownCode: string[];
  /** Slots with no `## Check` at all: a slot states its machine check (Skill_Harness_Structure § Writing a slot), so a slot that
   *  says nothing has a duty no one can tell checked from unchecked. */
  noCheck: string[];
}

const MACHINE_KEYS = ["conform", "prompt", "hook", "gate", "read"];
const OPEN = /no machine check|not (?:yet )?checked by (?:a )?machine|chưa có chốt máy/i;
const PROMISE = /\b(conform|validate|gate|hook|guard)\b/i;
const CODE = /`([a-z][a-z0-9]*(?:-[a-z0-9]+)+)`/g;
const NAMED = /\(`([a-z][a-z0-9]*(?:-[a-z0-9]+)+)`\)/g;

/** Every finding code zemory's checks can emit: the quoted kebab strings of the docs layer (dist or src, whichever this runs from). */
function knownCodes(docsDir = dirname(fileURLToPath(import.meta.url))): Set<string> {
  const out = new Set<string>();
  for (const f of readdirSync(docsDir)) {
    if (!/\.(js|ts)$/.test(f)) continue;
    for (const m of readFileSync(join(docsDir, f), "utf8").matchAll(/["'`]([a-z][a-z0-9]*(?:-[a-z0-9]+)+)["'`]/g)) out.add(m[1]);
  }
  return out;
}

function machineKeys(slotDir: string): boolean {
  try {
    const g = JSON.parse(readFileSync(join(slotDir, "gate.json"), "utf8")) as Record<string, unknown>;
    return MACHINE_KEYS.some((k) => g[k] !== undefined && g[k] !== "" && JSON.stringify(g[k]) !== "{}");
  } catch {
    return false;
  }
}

/** Read the slots under `<shelf>/_Slot` (HS or a repo's copy) and sort out the ones whose duty has no working check. */
export function slotCoverage(structureDir: string, codes: Set<string> = knownCodes()): SlotCoverage {
  const res: SlotCoverage = { openGap: [], promiseNoCode: [], unknownCode: [], noCheck: [] };
  const slots = join(structureDir, "_Slot");
  if (!existsSync(slots)) return res;
  for (const name of readdirSync(slots).sort()) {
    const md = join(slots, name, `${name}.md`);
    if (!existsSync(md)) continue;
    const check = /## Check\r?\n([\s\S]*?)(?=\r?\n## |$)/.exec(readFileSync(md, "utf8"))?.[1];
    if (!check || !check.trim()) { res.noCheck.push(name); continue; }
    if (OPEN.test(check)) res.openGap.push(name);
    for (const m of check.matchAll(NAMED)) if (!codes.has(m[1])) res.unknownCode.push(`${name}: ${m[1]}`);
    const named = [...check.matchAll(CODE)].some((m) => codes.has(m[1]));
    if (PROMISE.test(check) && !named && !machineKeys(join(slots, name))) res.promiseNoCode.push(name);
  }
  return res;
}

/** One line per kind for `zemory gates`; empty when every slot's duty has its check. */
export function slotCoverageLines(c: SlotCoverage): string[] {
  const out: string[] = [];
  if (c.promiseNoCode.length) out.push(`${c.promiseNoCode.length} slot(s) promise a machine check with no code named and no gate.json key (Rule_Gate_73): ${c.promiseNoCode.join(" · ")}`);
  if (c.openGap.length) out.push(`${c.openGap.length} slot(s) declare a part with no machine check yet (Rule_Gate_73): ${c.openGap.join(" · ")}`);
  if (c.unknownCode.length) out.push(`${c.unknownCode.length} code(s) a slot names that no check emits: ${c.unknownCode.join(" · ")}`);
  if (c.noCheck.length) out.push(`${c.noCheck.length} slot(s) with no ## Check (Skill_Harness_Structure: a slot states its machine check): ${c.noCheck.join(" · ")}`);
  return out;
}
