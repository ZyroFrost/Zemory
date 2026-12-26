// The rule CORE (plan/27 §3): the rules no machine gate holds. They sit in ONE section at the top of 02_RULES, bounded by
// markers, and that section is the only part of the rule set read-first forces and the SessionStart(compact) hook
// re-injects. Every other rule `02-N` carries a gate mark `<!-- gate: <kind>[:<ref>] -->` in its own block. One reader
// for three users: `zemory gates` (the holes), the compaction hook (the text), tests.
//
// The read-first latch is a generated stdlib script and cannot import this; it carries its own small marker reader —
// both sides key on the SAME markers (CORE_START / CORE_END / the no-gate block), and rule-core.test pins them together.
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { homedir } from "node:os";
import { join, relative } from "node:path";
import { guardMatcherGaps, hooksDirOf, precommitState } from "./guard-gen.js";
import { bodyOf, folderCoreFiles, frontMatter, isFolderHarness, isRetired, listParts, shelfDir, type Part } from "./store.js";
import { SHELF, legacyIdOf } from "./harness-names.js";
import { selfRepoRoot } from "../projects.js";
import { ledgerFile, readMarker } from "../core/config.js";
import { NO_GATE_END, NO_GATE_START } from "./no-gate.js";
import { READ_FIRST_FILE } from "./read-first-src.js";
import { RULE_HOOKS } from "./rule-hooks-src.js";
import { SQL_GATE_FILE } from "./sql-gate-src.js";

export const CORE_START = "<!-- zemory:core:start";
export const CORE_END = "<!-- zemory:core:end -->";
/** The core section may not grow past this (characters of the block, markers included). Ratchet: only ever lowered. */
export const CORE_MAX_CHARS = 9000;
/** The SHARED part of a folder harness core: judgment rules assembled from the store (the repo's constitution and
 *  PURPOSE are its own and not capped). Ratchet: only ever lowered — every new hook takes a rule out of the core. */
export const FOLDER_CORE_MAX_CHARS = 16000;
/** Gate kinds a mark may name. `test:<name>` must resolve to backend/test/<name>.test.mjs where that folder exists. */
export const GATE_KINDS = ["guard", "hook", "test", "validate", "conform", "doctor", "gates", "peers", "read-first"] as const;

export interface RuleBlock {
  id: string; // "02-25"
  line: number; // 1-based line of the rule start
  text: string;
  inCore: boolean;
  gate: string | null; // "test:sql-one-way" · "guard" · null
  /** `<!-- gate-todo: … -->`: registered as gateable, the hook is not built yet (it stays in the core until it is). */
  todo: string | null;
}
// A rule registers what it is (plan/27 §3): `gate:` = has a machine gate · `gate-todo:` = gateable, gate not built ·
// neither, inside the core = a judgement rule, registered as NOT gateable — never reported as a gap.

const RULE_START = /^- (?:### )?`(0[12]-\d{1,3})`/;
const FENCE_RULE = /^(0[12]-\d{1,3}) /;

/** Every `02-N` rule block of a rule file, in file order. A bullet runs through its indented continuation lines; a rule
 *  line inside a code fence runs until the next rule line or the fence end. */
export function ruleBlocks(text: string): RuleBlock[] {
  const lines = text.split(/\r?\n/);
  const out: RuleBlock[] = [];
  let inFence = false;
  let inCore = false;
  let cur: { id: string; line: number; body: string[]; inCore: boolean } | null = null;
  const close = (): void => {
    if (!cur) return;
    const body = cur.body.join("\n");
    // The LAST mark of the block is the rule's own: a rule may quote the mark syntax as an example in its text (02-73).
    const marks = [...body.matchAll(/<!-- gate: ([^>]*?) -->/g)];
    const g = marks.length ? marks[marks.length - 1] : null;
    const todo = /<!-- gate-todo: ([^>]*?) -->/.exec(body);
    out.push({ id: cur.id, line: cur.line, text: body, inCore: cur.inCore, gate: g ? g[1].trim() : null, todo: todo ? todo[1].trim() : null });
    cur = null;
  };
  for (let i = 0; i < lines.length; i++) {
    const l = lines[i];
    if (l.startsWith(CORE_START)) { close(); inCore = true; continue; }
    if (l.startsWith(CORE_END)) { close(); inCore = false; continue; }
    if (/^```/.test(l)) { close(); inFence = !inFence; continue; }
    const m = inFence ? FENCE_RULE.exec(l) : RULE_START.exec(l);
    if (m) { close(); cur = { id: m[1], line: i + 1, body: [l], inCore }; continue; }
    if (!cur) continue;
    if (inFence) { cur.body.push(l); continue; }
    if (/^\s+\S/.test(l)) { cur.body.push(l); continue; }
    if (l.trim() === "") {
      // A blank line stays inside the bullet only when the bullet goes on (indented) after it.
      let j = i + 1;
      while (j < lines.length && lines[j].trim() === "") j++;
      if (j < lines.length && /^\s+\S/.test(lines[j]) && !RULE_START.test(lines[j].trim())) { cur.body.push(l); continue; }
    }
    close();
  }
  close();
  return out;
}

/** The core section text (markers included), or null when the file has none. */
export function coreSection(text: string): string | null {
  const a = text.indexOf(CORE_START);
  const b = text.indexOf(CORE_END);
  if (a < 0 || b < a) return null;
  return text.slice(a, b + CORE_END.length);
}

/** The forced part of 01_CONSTITUTION: the no-gate block, the full text of every article it lists, and `## Mục đích`. */
export function hpCoreText(text: string): string {
  const lines = text.split(/\r?\n/);
  const parts: string[] = [];
  const s = lines.findIndex((l) => l.startsWith(NO_GATE_START));
  const e = lines.findIndex((l) => l.startsWith(NO_GATE_END));
  const listed = new Set<string>();
  if (s >= 0 && e > s) {
    const block = lines.slice(s, e + 1);
    parts.push(block.join("\n"));
    for (const l of block) for (const m of l.matchAll(/\*\*(?:Điều|Article) (\d{1,2})\*\*/g)) listed.add(m[1]);
  }
  const h = lines.findIndex((l) => /^## Mục đích\b/.test(l));
  if (h >= 0) {
    let k = h + 1;
    while (k < lines.length && !/^## /.test(lines[k])) k++;
    parts.push(lines.slice(h, k).join("\n").trimEnd());
  }
  for (let i = 0; i < lines.length; i++) {
    const m = /^(\d{1,2})\. /.exec(lines[i]);
    if (!m || !listed.has(m[1])) continue;
    let k = i + 1;
    while (k < lines.length && !/^\d{1,2}\. /.test(lines[k]) && !/^#/.test(lines[k])) k++;
    parts.push(lines.slice(i, k).join("\n").trimEnd());
  }
  return parts.join("\n\n");
}

export interface CoreIssues {
  /** No core markers in 02_RULES — the repo has not taken the standard with a core yet. */
  noCore: boolean;
  /** Rules outside the core with no gate mark. */
  unmarked: string[];
  /** Rules inside the core that carry a gate mark (a gated rule leaves the core). */
  gatedInCore: string[];
  /** Gate marks that do not resolve ("test:x" with no test file, an unknown kind). */
  badGate: string[];
  /** Characters of the core section when over its cap, else 0. */
  overCap: number;
  /** The cap overCap was measured against (CORE_MAX_CHARS for a file harness, FOLDER_CORE_MAX_CHARS for a folder one). */
  cap?: number;
}

/** The test gate's suite is on this machine: `dir` holds at least one `*.test.mjs`. The suite stays on the development
 *  machine (the gitignore keeps the test folder out of git, user 2026-10-23), so a clone's folder may hold a fixture
 *  alone - the PC's recall-corpus.json (17/11) made every `test:*` gate there read "missing" (11 constitution reds, 25/11). */
export function hasTestSuite(dir: string | null | undefined): boolean {
  if (!dir || !existsSync(dir)) return false;
  try { return readdirSync(dir).some((n) => n.endsWith(".test.mjs")); } catch { return false; }
}

/** The holes in a rule file's core layout. `root` resolves `test:<name>` marks (checked only where the test suite is). */
export function coreIssues(text: string, root: string | null): CoreIssues {
  const core = coreSection(text);
  const blocks = ruleBlocks(text);
  const testDir = root ? join(root, "backend", "test") : null;
  const checkTests = hasTestSuite(testDir);
  const badGate: string[] = [];
  for (const b of blocks) {
    if (!b.gate) continue;
    const [kind, ref] = b.gate.split(":");
    if (!(GATE_KINDS as readonly string[]).includes(kind)) badGate.push(`${b.id} (${b.gate})`);
    else if (kind === "test" && checkTests && (!ref || !existsSync(join(testDir as string, `${ref}.test.mjs`)))) badGate.push(`${b.id} (${b.gate})`);
  }
  return {
    noCore: core === null,
    unmarked: core === null ? [] : uniq(blocks.filter((b) => !b.inCore && !b.gate).map((b) => b.id)),
    gatedInCore: uniq(blocks.filter((b) => b.inCore && b.gate).map((b) => b.id)),
    badGate,
    overCap: core !== null && core.length > CORE_MAX_CHARS ? core.length : 0,
  };
}

export function coreIssueLines(i: CoreIssues): string[] {
  const out: string[] = [];
  if (i.noCore) out.push("02_RULES has no core section (zemory:core markers) — take the current standard (`zemory sync --standard`)");
  if (i.unmarked.length) out.push(`rule(s) ${i.unmarked.join(", ")} outside the core carry no gate mark — build the gate and mark it (how: rule 02-73), or move them into the core`);
  if (i.gatedInCore.length) out.push(`rule(s) ${i.gatedInCore.join(", ")} in the core carry a gate mark — a gated rule leaves the core`);
  if (i.badGate.length) out.push(`gate mark(s) that do not resolve: ${i.badGate.join(" · ")}`);
  if (i.overCap) out.push(`the core section is ${i.overCap} characters, over the ${i.cap ?? CORE_MAX_CHARS} cap — tighten it or gate a rule`);
  return out;
}

export interface RuleCoverage {
  noCore: boolean;
  /** Rules registered as gateable (a `gate:` mark that applies here + every `gate-todo:`). */
  gateable: number;
  /** Of those, the ones whose gate is really in place in THIS repo. */
  hooked: number;
  /** Judgement rules — registered as not gateable, never a gap. */
  judgement: number;
  /** Registered gateable, no working gate found: `{ id, why }`. */
  missing: Array<{ id: string; why: string }>;
}

/** What is really in place in a repo, read once: the inputs every gate mark is checked against. */
interface GateFacts {
  root: string;
  hooksDir: string;
  policy: { rule_hooks?: Array<{ file: string }>; rule_dirs?: string[]; sql?: unknown; read_first?: unknown } | null;
  guardWired: boolean;
  precommit: ReturnType<typeof precommitState>;
  userHooks: string;
}
/** The value of a read, or the fallback when it throws (fail-open). */
function readOr<T>(read: () => T, fallback: T): T {
  try { return read(); } catch { return fallback; }
}
function gateFacts(root: string, agentDir: string): GateFacts {
  const hooksDir = isFolderHarness(agentDir) ? hooksDirOf(root) : join(agentDir, "..", "hooks");
  const policy = readOr<GateFacts["policy"]>(() => JSON.parse(readFileSync(join(hooksDir, "policy.json"), "utf8")), null);
  const settings = join(root, ".claude", "settings.json");
  const gaps = guardMatcherGaps(existsSync(settings) ? readFileSync(settings, "utf8") : null);
  const userHooks = readOr(() => readFileSync(join(homedir(), ".claude", "settings.json"), "utf8"), "");
  return { root, hooksDir, policy, guardWired: existsSync(join(hooksDir, "guard.cjs")) && gaps !== null && gaps.length === 0, precommit: precommitState(root), userHooks };
}
/** One mark against the facts: "ok" · "na" (the rule's gate does not apply here) · a reason it is missing. */
function resolveGate(id: string, mark: string, f: GateFacts): "ok" | "na" | string {
  const [kind, ref] = mark.split(":");
  if (kind === "guard") {
    if (!f.guardWired) return "guard not wired";
    const own = RULE_HOOKS.find((h) => h.file.startsWith(`${id}_`));
    if (own) {
      if (!existsSync(join(f.hooksDir, own.file))) return `${own.file} missing`;
      if (!(f.policy?.rule_hooks ?? []).some((h) => h.file === own.file)) return `${own.file} not in policy.rule_hooks`;
    }
    if (id === "02-25") {
      if (!f.policy?.sql) return "na"; // no named-SQL store in this repo: the hook switches on with the first one
      if (!existsSync(join(f.hooksDir, SQL_GATE_FILE))) return `${SQL_GATE_FILE} missing`;
    }
    return "ok";
  }
  if (kind === "read-first") return existsSync(join(f.hooksDir, READ_FIRST_FILE)) && f.guardWired && f.policy?.read_first ? "ok" : "read-first latch not in place";
  if (kind === "hook") {
    if (ref === "precommit-guard") return f.precommit === "guard" ? "ok" : f.precommit === "no-git" ? "na" : f.precommit === "dead" ? "pre-commit calls a missing precommit-guard.cjs" : "pre-commit not wired";
    if (ref === "rule-reminders") return /zemory(\.cmd)? hook prompt/.test(f.userHooks) ? "ok" : "prompt hook not installed (zemory hook install)";
    if (ref === "send-guard") return /zemory(\.cmd)? hook send-guard/.test(f.userHooks) ? "ok" : "send-guard hook not installed";
    // native `zemory hook memory-guard` or the Docker host client `host-hook.mjs" memory-guard`
    if (ref === "memory-guard") return /(zemory(\.cmd)? hook|host-hook\.mjs"?) memory-guard/.test(f.userHooks) ? "ok" : "memory-guard hook not installed (zemory hook install)";
    // the end-of-turn evidence check runs inside the Stop capture hook (plan/28 §0o)
    if (ref === "stop-evidence") return /zemory(\.cmd)? hook stop/.test(f.userHooks) ? "ok" : "stop hook not installed (zemory hook install)";
    if (ref === "session-start") return /zemory(\.cmd)? hook session-start/.test(f.userHooks) ? "ok" : "session-start hook not installed (zemory hook install)";
    return `unknown hook ${ref}`;
  }
  // A test gate lives in the repo, or — for a rule about the tool's own behaviour — in the zemory install every repo runs.
  if (kind === "test") {
    const self = selfRepoRoot();
    // no suite on this machine (repo nor install) => nothing here can run it: not a hole, the dev machine measures it
    if (!hasTestSuite(join(f.root, "backend", "test")) && !hasTestSuite(self ? join(self, "backend", "test") : null)) return "na";
    const here = existsSync(join(f.root, "backend", "test", `${ref}.test.mjs`));
    const tool = Boolean(self && existsSync(join(self, "backend", "test", `${ref}.test.mjs`)));
    return here || tool ? "ok" : `test ${ref} missing`;
  }
  if (["validate", "conform", "doctor", "gates", "peers"].includes(kind)) return "ok"; // the CLI itself — present wherever this runs
  return `unknown gate ${mark}`;
}

// ── folder harness (plan/28 §0e) ─────────────────────────────────────────────────────────────────────────────────────
// A rule is a folder. Its header says what it is (`kind: action | content | judgment`), and its gate sits beside it in
// gate.json (`hook` = a hook.cjs the guard calls · `gate` = a mark of GATE_KINDS · `conform` = a structure check). The core
// is the judgment rules — derived from the tree, no markers.

/** The hook files a gate.json names: one (`hook.cjs`) or, for a rule that took in another, several. */
export function hooksOf(gate: { hook?: string | string[] } | null): string[] {
  if (!gate?.hook) return [];
  return Array.isArray(gate.hook) ? gate.hook.filter((h) => typeof h === "string") : [gate.hook];
}

interface FolderRule {
  part: Part;
  /** `partial: true` = the gate holds only part of the rule (02-27: quotes and dates are caught, voice is judgment), so
   *  the rule stays in the core AND carries its gate. */
  gate: { hook?: string | string[]; gate?: string; conform?: unknown; partial?: boolean } | null;
  /** gate.json present but unreadable. */
  badJson: boolean;
}

function folderRules(agentDir: string, shelves: readonly (typeof SHELF)[keyof typeof SHELF][] = [SHELF.constitution, SHELF.rules]): FolderRule[] {
  return shelves.flatMap((shelf) =>
    listParts(agentDir, shelf).filter((part) => !isRetired(part)).map((part) => {
      const p = join(part.dir, "gate.json");
      if (!existsSync(p)) return { part, gate: null, badJson: false };
      try {
        return { part, gate: JSON.parse(readFileSync(p, "utf8")) as FolderRule["gate"], badJson: false };
      } catch {
        return { part, gate: null, badJson: true };
      }
    }),
  );
}

/** The laws no hook holds as text (folderCoreFiles): what goes back in after a compaction. */
function folderCoreText(agentDir: string): string {
  return folderCoreFiles(agentDir).map((f) => bodyOf(readOr(() => readFileSync(f, "utf8"), "")).trim()).filter(Boolean).join("\n\n");
}


/** Holes in a folder harness, in the same shape as the file harness check. */
export function folderCoreIssues(root: string, agentDir: string): CoreIssues {
  const testDir = join(root, "backend", "test");
  const checkTests = hasTestSuite(testDir);
  const unmarked: string[] = [];
  const gatedInCore: string[] = [];
  const badGate: string[] = [];
  for (const r of folderRules(agentDir)) {
    const id = r.part.id;
    if (r.badJson) { badGate.push(`${id} (gate.json unreadable)`); continue; }
    if (!r.part.kind) { badGate.push(`${id} (no kind: in its header file)`); continue; }
    // A judgment rule with a hook simply leaves the forced list (folderCoreFiles, 2026-10-18) — not a contradiction any
    // more; its hook still has to resolve. A rule of any other kind needs a gate.
    if (!r.gate) { if (r.part.kind !== "judgment") unmarked.push(id); continue; }
    for (const h of hooksOf(r.gate)) if (!existsSync(join(r.part.dir, h))) badGate.push(`${id} (${h} missing)`);
    if (r.gate.gate) {
      const [kind, ref] = r.gate.gate.split(":");
      // Same rule as the coverage count: a test gate lives in the repo, or in the zemory install (a rule about the tool).
      const self = selfRepoRoot();
      const inTool = Boolean(ref && self && existsSync(join(self, "backend", "test", `${ref}.test.mjs`)));
      if (!(GATE_KINDS as readonly string[]).includes(kind)) badGate.push(`${id} (${r.gate.gate})`);
      else if (kind === "test" && checkTests && (!ref || (!existsSync(join(testDir, `${ref}.test.mjs`)) && !inTool))) badGate.push(`${id} (${r.gate.gate})`);
    }
  }
  // The cap holds the SHARED core: the store's rules among the laws no hook holds (folderCoreFiles — the same list the
  // read-first door forces); a repo's own constitution and purpose are its own to size. `gates` prints the whole forced
  // size next to it, conform's core-size names the biggest files.
  const rulesDir = shelfDir(agentDir, SHELF.rules);
  const shared = folderCoreFiles(agentDir)
    .filter((f) => f.startsWith(rulesDir))
    .map((f) => readFileSync(f, "utf8"))
    .filter((t) => Boolean(frontMatter(t)?.meta.from))
    .reduce((n, t) => n + bodyOf(t).length, 0);
  return { noCore: false, unmarked, gatedInCore, badGate, overCap: shared > FOLDER_CORE_MAX_CHARS ? shared : 0, cap: FOLDER_CORE_MAX_CHARS };
}

function folderCoverage(root: string, agentDir: string, shelves: readonly (typeof SHELF)[keyof typeof SHELF][]): RuleCoverage {
  const out: RuleCoverage = { noCore: false, gateable: 0, hooked: 0, judgement: 0, missing: [] };
  const facts = gateFacts(root, agentDir);
  for (const r of folderRules(agentDir, shelves)) {
    const id = r.part.id;
    if (r.part.kind === "judgment") { out.judgement++; continue; }
    if (!r.gate) { out.gateable++; out.missing.push({ id, why: "no gate.json" }); continue; }
    let why: "ok" | "na" | string = "ok";
    if (r.gate.hook) {
      const rel = relative(root, r.part.dir).replace(/\\/g, "/");
      if (!facts.guardWired) why = "guard not wired";
      else if (hooksOf(r.gate).some((h) => !existsSync(join(r.part.dir, h)))) why = `${hooksOf(r.gate).filter((h) => !existsSync(join(r.part.dir, h))).join(", ")} missing`;
      else if (!(facts.policy?.rule_dirs ?? []).includes(rel)) why = `${rel} not in policy.rule_dirs`;
      else if ((r.part.key === "Rule_25" || r.part.key === "Rule_35") && hooksOf(r.gate).length === 1 && !facts.policy?.sql) why = "na";
    } else if (r.gate.gate) {
      why = resolveGate(legacyIdOf(r.part.key) ?? id, r.gate.gate, facts);
    }
    if (why === "na") continue;
    out.gateable++;
    if (why === "ok") out.hooked++;
    else out.missing.push({ id, why });
  }
  return out;
}

/** For every rule registered as gateable, is its gate really in place in this repo? Judgement rules are not counted.
 *  A folder harness counts its rules shelf here; its constitution articles are consCoverage (their own column). */
export function ruleCoverage(root: string, agentDir: string): RuleCoverage {
  if (isFolderHarness(agentDir)) return folderCoverage(root, agentDir, [SHELF.rules]);
  const text = readOr(() => readFileSync(join(agentDir, "02_RULES.md"), "utf8"), "");
  const out: RuleCoverage = { noCore: coreSection(text) === null, gateable: 0, hooked: 0, judgement: 0, missing: [] };
  if (!text) return out;
  const facts = gateFacts(root, agentDir);
  const seen = new Set<string>();
  for (const b of ruleBlocks(text)) {
    if (seen.has(b.id)) continue;
    seen.add(b.id);
    if (b.gate) {
      const r = resolveGate(b.id, b.gate, facts);
      if (r === "na") continue;
      out.gateable++;
      if (r === "ok") out.hooked++;
      else out.missing.push({ id: b.id, why: r });
    } else if (b.todo) {
      out.gateable++;
      out.missing.push({ id: b.id, why: `gate not built yet (${b.todo})` });
    } else if (b.inCore) {
      out.judgement++;
    }
  }
  return out;
}

/** The constitution articles of a folder harness, counted as ruleCoverage counts rules; null = a file harness (its
 *  constitution is mapped by the gate table of 02_RULES, hpGateCoverage). User 25/11: the column showed "—" on every repo. */
export function consCoverage(root: string, agentDir: string): RuleCoverage | null {
  return isFolderHarness(agentDir) ? folderCoverage(root, agentDir, [SHELF.constitution]) : null;
}

export function ruleCoverageLines(c: RuleCoverage): string[] {
  if (!c.missing.length) return [];
  return [`${c.missing.length} rule(s) registered as gateable with no working gate (${c.hooked}/${c.gateable}): ` +
    c.missing.map((m) => `${m.id} ${m.why}`).join(" · ")];
}

/** Characters a session must read before acting: 02 core + 01 forced part + 05_TODO (whole files where markers lack). */
export function forcedChars(agentDir: string): number {
  if (isFolderHarness(agentDir)) {
    // Injected at session start (the core) + read before acting (05_TODO).
    return folderCoreText(agentDir).length + readOr(() => readFileSync(ledgerFile(agentDir, "todo"), "utf8"), "").length;
  }
  const read = (f: string): string => {
    try { return readFileSync(join(agentDir, f), "utf8"); } catch { return ""; }
  };
  const rules = read("02_RULES.md");
  const hp = read("01_CONSTITUTION.md");
  const hpPart = hpCoreText(hp);
  return (coreSection(rules) ?? rules).length + (hpPart || hp).length + readOr(() => readFileSync(ledgerFile(agentDir, "todo"), "utf8"), "").length;
}

/** The rule core as text for re-injection after a context compaction; "" when the repo has no core. Capped. */
/** Characters of the core put back after a compaction; past it the text is cut, so conform names what to trim. */
export const CORE_REINJECT_CAP = 22000;

/** The put-back cap of one repo: `coreReinjectCap` in its marker (a whole number of characters, at least 1000), else
 *  CORE_REINJECT_CAP. Laws keep being added, so one fixed cap for every repo cuts the laws of the repo that has most. */
export function coreReinjectCap(projectRoot: string | null | undefined): number {
  if (!projectRoot) return CORE_REINJECT_CAP;
  const v = readMarker(projectRoot)?.data?.coreReinjectCap;
  return typeof v === "number" && Number.isInteger(v) && v >= 1000 ? v : CORE_REINJECT_CAP;
}

export function coreForCompaction(agentDir: string, cap = CORE_REINJECT_CAP): string {
  if (isFolderHarness(agentDir)) {
    const all = folderCoreText(agentDir);
    return all.length > cap ? `${all.slice(0, cap)}\n… (cut at ${cap} characters — read the rest in 02_RULES/)` : all;
  }
  let rules = "";
  let hp = "";
  try { rules = readFileSync(join(agentDir, "02_RULES.md"), "utf8"); } catch { /* fail-open */ }
  try { hp = readFileSync(join(agentDir, "01_CONSTITUTION.md"), "utf8"); } catch { /* fail-open */ }
  const core = coreSection(rules);
  if (!core) return "";
  const hpPart = hpCoreText(hp);
  const all = [core, hpPart].filter(Boolean).join("\n\n");
  return all.length > cap ? `${all.slice(0, cap)}\n… (cut at ${cap} characters — read the rest in 02_RULES §Lõi)` : all;
}

function uniq(a: string[]): string[] {
  return [...new Set(a)];
}
