// Rule_Gate_73_GateEveryRule v8 (Do 8): every step of a law's `## Do` is covered BY NAME - a line of its `## Check` says `Do N`
// and either blocks (a hook, an action door, a gate, conform, validate, a test: the line says what it blocks or reds) or carries
// the label `judgment: <why>` for a step no machine can see. A law with a `core` reason is judged whole by that reason.
//
// 18/12: three misses in a row came from counting "does the law have a gate" - one hook for one step made the law count as
// covered, and the other steps of the same law slipped (Rule_Gate_11 Do 11, found by the person). The count is now per step.
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

export interface LawSteps {
  law: string;
  steps: number;
  /** Steps no `## Check` line covers by name (1-based). */
  open: number[];
  /** Steps covered by a `judgment:` label (kept apart so the person can review how many steps rest on judgment). */
  judgment: number[];
  /** Steps with nothing to break (`no duty:`): a bound, a definition, a pointer. */
  noDuty: number[];
  /** Check lines that claim a block while gate.json holds no blocking key (hook · prompt.act · gate · conform · read). */
  noCode: boolean;
}

export interface StepCoverage {
  laws: LawSteps[];
  steps: number;
  open: number;
  judgment: number;
  noDuty: number;
}

const BLOCKS = /\b(block(?:s|ed|ing)?|reds?|refuses?|stops?|stopped|fails?)\b/i;
// the label opens the line or follows `;` / `.`; a `judgment:` quoted in backticks is a mention, not a label
const JUDGMENT = /(?:^|[;.]\s+)judgment:\s*\S.{8,}/i;

const NO_DUTY = /(?:^|[;.]\s+)no duty:\s*\S.{8,}/i;
const REPO_GATE = /(?:^|[;.]\s+)repo gate:\s*\S.{8,}/i; // the repo's own gate script fails it, so no key of gate.json is asked for

/** The numbered steps of the `## Do` section: top-level `N.` lines only. */
export function doStepCount(text: string): number {
  const lines = text.split(/\r?\n/);
  const at = lines.findIndex((l) => /^##\s+Do\s*$/.test(l));
  if (at < 0) return 0;
  let n = 0;
  for (const l of lines.slice(at + 1)) {
    if (/^##\s/.test(l)) break;
    if (/^\d+\.\s/.test(l)) n++;
  }
  return n;
}

/** The bullets of `## Check`, continuation lines joined to their bullet. */
export function checkBullets(text: string): string[] {
  const body = /^## Check\s*\r?\n([\s\S]*?)(?=\r?\n## |$(?![\s\S]))/m.exec(text)?.[1] ?? "";
  const out: string[] = [];
  for (const l of body.split(/\r?\n/)) {
    if (/^\s*-\s/.test(l)) out.push(l.replace(/^\s*-\s/, ""));
    else if (out.length && l.trim()) out[out.length - 1] += " " + l.trim();
  }
  return out;
}

/** Step numbers a line names: `Do 3` · `Do 3-5` · `Do 3, 4 and 6` · `Do 3 · 4`. */
export function namedSteps(line: string): number[] {
  const out = new Set<number>();
  for (const m of line.matchAll(/\bDo\s+(\d+(?:\s*(?:-|–|,|·|and|&)\s*\d+)*)/g)) {
    for (const part of m[1].split(/\s*(?:,|·|and|&)\s*/)) {
      const r = /^(\d+)\s*(?:-|–)\s*(\d+)$/.exec(part.trim());
      if (r) for (let i = Number(r[1]); i <= Number(r[2]); i++) out.add(i);
      else if (/^\d+$/.test(part.trim())) out.add(Number(part.trim()));
    }
  }
  return [...out];
}

function gateOf(dir: string): Record<string, unknown> | null {
  try {
    return JSON.parse(readFileSync(join(dir, "gate.json"), "utf8")) as Record<string, unknown>;
  } catch {
    return null;
  }
}

function hasBlockingKey(g: Record<string, unknown> | null): boolean {
  if (!g) return false;
  const p = g.prompt as { act?: unknown } | undefined;
  return Boolean(g.hook || g.gate || g.conform || g.read || (p && p.act));
}

/** One law: which of its Do steps no Check line covers by name. */
export function lawSteps(law: string, text: string, gate: Record<string, unknown> | null): LawSteps {
  const steps = doStepCount(text);
  const res: LawSteps = { law, steps, open: [], judgment: [], noDuty: [], noCode: false };
  if (gate && typeof gate.core === "string" && gate.core.trim()) return res; // judged whole by its core reason
  const covered = new Set<number>();
  const blockingKey = hasBlockingKey(gate);
  for (const b of checkBullets(text)) {
    const named = namedSteps(b);
    if (!named.length) continue;
    if (NO_DUTY.test(b)) {
      for (const n of named) { covered.add(n); res.noDuty.push(n); }
      continue;
    }
    if (JUDGMENT.test(b)) {
      for (const n of named) if (!covered.has(n)) { covered.add(n); res.judgment.push(n); }
      continue;
    }
    if (!BLOCKS.test(b)) continue;
    if (!blockingKey && !REPO_GATE.test(b)) { res.noCode = true; continue; }
    for (const n of named) {
      covered.add(n);
      res.judgment = res.judgment.filter((j) => j !== n); // a block outranks a label
    }
  }
  res.judgment = res.judgment.filter((j) => !res.noDuty.includes(j)); // a label naming what the step is outranks a wide judgment line
  for (let i = 1; i <= steps; i++) if (!covered.has(i)) res.open.push(i);
  return res;
}

/** Every law of a rules shelf (`<store>/01_LAW/_Rule`), retired ones left out. */
export function stepCoverage(ruleShelf: string): StepCoverage {
  const laws: LawSteps[] = [];
  if (existsSync(ruleShelf)) {
    for (const code of readdirSync(ruleShelf).sort()) {
      const codeDir = join(ruleShelf, code);
      if (!/^\d{2}_/.test(code)) continue;
      for (const name of readdirSync(codeDir).sort()) {
        const md = join(codeDir, name, `${name}.md`);
        if (!/^Rule_(Gate|Keys|Core)_\d+_/.test(name) || !existsSync(md)) continue;
        const text = readFileSync(md, "utf8");
        if (/^retired:\s*true/m.test(text)) continue;
        laws.push(lawSteps(name, text, gateOf(join(codeDir, name))));
      }
    }
  }
  return {
    laws,
    steps: laws.reduce((s, l) => s + l.steps, 0),
    open: laws.reduce((s, l) => s + l.open.length, 0),
    judgment: laws.reduce((s, l) => s + l.judgment.length, 0),
    noDuty: laws.reduce((s, l) => s + l.noDuty.length, 0),
  };
}

/** What the count of open gaps does not say: the steps no machine checks, covered by a `judgment:` label only (22/12: `zemory
 *  gates` read "0 open gaps" while 175 of 329 steps rested on judgment). Not a gap, so it reds nothing; laws with the most first. */
export function judgmentLine(c: StepCoverage, show = 8): string {
  if (!c.judgment) return "";
  const most = c.laws.filter((l) => l.judgment.length).sort((a, b) => b.judgment.length - a.judgment.length).slice(0, show);
  const duty = c.steps - c.noDuty;
  return `${c.judgment} of ${duty} Do step(s) that hold a duty are checked by no machine, the agent keeps them (${Math.round((100 * c.judgment) / duty)}%; ${c.noDuty} more only bound or define); the most: ` +
    most.map((l) => `${l.law} ${l.judgment.length}/${l.steps}`).join(" · ");
}

/** Lines for `zemory gates`; empty when every step of every law is covered by name. */
export function stepCoverageLines(c: StepCoverage): string[] {
  const out: string[] = [];
  const open = c.laws.filter((l) => l.open.length);
  if (open.length) {
    out.push(`${c.open} of ${c.steps} Do step(s) in ${open.length} law(s) have no Check line naming them with a block or a judgment: label (Rule_Gate_73 Do 8): ` +
      open.map((l) => `${l.law} Do ${l.open.join(",")}`).join(" · "));
  }
  const noCode = c.laws.filter((l) => l.noCode);
  if (noCode.length) out.push(`${noCode.length} law(s) whose Check claims a block while gate.json has no hook · act · gate · conform · read: ${noCode.map((l) => l.law).join(" · ")}`);
  return out;
}
