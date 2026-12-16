// Dead-path check (plan/21) — do the file paths written in docs/config still point at something?
//
// Why it exists: this machine's tree was moved three times and renamed many more, and every time
// the docs of every repo rotted silently — 22 broken paths in one repo, 10 in another, one inside
// an error message (measured 2026-09-09). `validate.ts` §1 only follows markdown links under docs/.
//
// Three rules keep this from becoming the gate everyone learns to ignore (the negative-filter draft
// produced 164 "dead" paths on this very repo with ~0 real ones):
//   1. POSITIVE filter — a path is judged only when it sits under a declared root that exists on
//      THIS machine. Everything else is listed as `unresolved` with a reason, never called dead.
//      (No remoteRoots / virtualRoots / noise patterns: exclusion lists rot exactly like the paths
//      they were meant to police.)
//   2. Only DELIMITED strings are judged (backticks · quotes · link targets · <…>). A bare
//      `C:\Program Files\x` has no right edge, so any regex cuts it at the space and then reports
//      `C:\Program` as missing — the largest false-positive class on Windows.
//   3. Three buckets, and only `dead` may turn `--gate` red. `history` (archive/ · attic/ ·
//      06_CHANGES · dated files · dated/superseded lines) is a record of a measurement; editing it
//      would destroy evidence. `unresolved` is "we do not know", said out loud with a count.
//
// Deterministic, read-only, 0 LLM (constitution article 6①). Never writes anything (constitution article 3). Fail-open (constitution article 9):
// a file that cannot be read becomes one `unresolved: io-error`, never an exception.

import { execFileSync } from "node:child_process";
import { existsSync, readFileSync, readdirSync, statSync, writeFileSync } from "node:fs";
import { homedir, tmpdir } from "node:os";
import { basename, dirname, isAbsolute, join, relative, resolve } from "node:path";
import type { Context } from "../core/types.js";
import { currentMemoryDir } from "../memory/db.js";
import { writeJsonAtomic } from "../util/fs-atomic.js";
import { standardNames } from "./structure-tree.js";
import { toLocalPath } from "../util/hostpath.js";

export interface PathHit {
  /** repo-relative (posix) path of the file that contains the string */
  file: string;
  line: number;
  /** the path string as written (trimmed of trailing punctuation) */
  text: string;
  /** only on `unresolved`: why no verdict was reached */
  reason?: UnresolvedReason;
  /** only on `dead`: root-relative posix readings of the string — relative to the containing file AND to the
   *  repo root (docs use both conventions); what `.gitignore` and git history are asked about */
  rels?: string[];
}
export type UnresolvedReason =
  | "outside-roots"
  | "root-absent"
  | "undelimited"
  | "placeholder"
  | "escape"
  | "not-a-path"
  | "shape-ambiguous"
  | "dictionary"
  | "slot-name"
  | "excluded-target"
  /** target matches the repo's `.gitignore` — a file DELIBERATELY not in git (`.env`, output), the path is right, its place is right */
  | "gitignored"
  /** path goes through a scratch folder (`scratchpad/` · `_scratch_*` · `.tmp_*`) — by the TEMP FILE rule it MUST die */
  | "scratch"
  /** joined after a runtime VARIABLE (`Join-Path $Root "X\…"`) — its root is not the repo, cannot be judged from here */
  | "var-joined"
  /** the line only TESTS for the file (`if exist` · `Test-Path` · `[ -f ]`) — written for when it is absent */
  | "existence-test"
  /** the TOP folder is not this repo's — not on disk and never in its git history (SharePoint library · another machine ·
   *  inside a .pbix · a bare host name). Nothing here can say whether it lives; a top folder the repo once had is still judged */
  | "foreign-top"
  /** a regex, not a path: an escaped dot or alternation (`webhook_fabi\.py` · `archive/\|attic/`) */
  | "regex"
  /** named only to say NOT to use it (a Vietnamese `NOT split \`docs/dictionary.md\``) */
  | "negated"
  /** code: the string is searched for or replaced in a text (`.split("docs/agent/archive/")`) — a pattern, not a place */
  | "text-match"
  /** a string only a rule's test cases hold (`gate.json` › block · pass · partial) — an input made up for the case */
  | "test-case"
  /** the target sits in an archive/attic slot that fills later (`zemory archive` creates `docs/archive/04_TODO.md` on its
   *  first run, and a fresh ledger's header already names it) - a pointer to a record, not a broken one */
  | "archive-later"
  /** a package manifest's entry field (`"main"` · `"types"` · `"exports"`) names what the BUILD writes next to it, absent until then */
  | "build-output"
  | "io-error";

export interface PathsReport {
  root: string;
  roots: { declared: string[]; used: string[]; absent: string[] };
  scanned: { files: number; strings: number };
  dead: PathHit[];
  history: PathHit[];
  unresolved: PathHit[];
  /** true ⇔ dead.length === 0 — the only thing `--gate` looks at */
  ok: boolean;
  /** posix, root-relative paths of every listed file — the set `proposeFixes` searches (not printed by the CLI) */
  files?: string[];
  /** keys (lower-cased posix text) of every string that RESOLVED this run — the monitor's evidence of life */
  alive?: string[];
}

/** Phase 1 file set: docs + config/runbook. Code strings are phase 2 (plan/21 §4.1). */
export const PHASE1_EXT = /\.(md|json|jsonc|ya?ml|toml|ini|ps1|sh|vbs|cmd|bat)$/i;
/** Phase 2 file set (`--code`): strings in source code (plan/21 §4.1). */
export const CODE_EXT = /\.(ts|tsx|js|jsx|mjs|cjs|py|sql)$/i;
/** Test sources and fixtures feed made-up inputs (`d:\x` · `C:\bench`), never pointers (plan/21 §0 ③): not judged. */
export const CODE_FIXTURE = /(^|\/)(test|tests|__tests__|fixtures?|spec)\/|\.(test|spec)\.[cm]?[jt]sx?$|(^|\/)test_[^/]*\.py$|_test\.py$/i;
/**
 * A path written inside a code string, read as the language reads it: `\\` is one backslash. A lone backslash before an
 * escape letter (`"d:\new"` is d, colon, newline, "ew") is no path at all ⇒ null. SQL has no escapes and is taken as written.
 */
/**
 * A relative module specifier the source file names as it will be after the build: `./core/config.js` is written beside
 * `config.ts`, an extensionless `./x` is `x.ts` or `x/index.ts`. Measured 2026-11-04 on this repo: 829 of the first 889
 * "dead" in code were such imports. True when the source behind the specifier is on disk.
 */
export function moduleSourceExists(spec: string, fromFile: string): boolean {
  const sourcesOf = (base: string): string[] => {
    const stem = base.replace(/\.(m|c)?js$/i, "");
    if (/\.(m|c)?js$/i.test(base)) return [".ts", ".tsx", ".mts", ".cts"].map((e) => stem + e);
    if (/\.[A-Za-z0-9]{1,5}$/.test(base)) return [];
    return [".ts", ".tsx", ".js", ".mjs", ".cjs", ".json"].flatMap((e) => [base + e, join(base, "index" + e)]);
  };
  if (/^\.{1,2}[\\/]/.test(spec)) return sourcesOf(resolve(dirname(fromFile), spec)).some((p) => existsSync(p));
  // a built module named from the build root (`jobs/diskprobe.js` for a worker spawned from dist/): its source sits under one
  // of the folders above the file that names it
  if (!/^[\w.-]+([\\/][\w.-]+)*\.(m|c)?js$/i.test(spec)) return false;
  for (let d = dirname(fromFile), i = 0; i < 6; i++, d = dirname(d)) {
    if (sourcesOf(join(d, spec)).some((p) => existsSync(p))) return true;
    if (dirname(d) === d) break;
  }
  return false;
}

/**
 * A relative path resolved from where the BUILT file will sit (`new URL("../../backend/test/x.json", import.meta.url)` in
 * `backend/src/evals/` runs from `dist/evals/`): tried from each folder above the source file. Only on a line that resolves
 * against the module's own place (`import.meta.url` · `__dirname`).
 */
export function builtRelativeExists(spec: string, fromFile: string, line: string): boolean {
  if (!/^\.{1,2}[\\/]/.test(spec) || !/import\.meta\.url|__dirname/.test(line)) return false;
  for (let d = dirname(dirname(fromFile)), i = 0; i < 5; i++, d = dirname(d)) {
    if (existsSync(resolve(d, spec))) return true;
    if (dirname(d) === d) break;
  }
  return false;
}

/** The 0-based lines of a Python file that belong to a triple-quoted string standing as a statement (a docstring). */
export function pyDocstringLines(lines: string[]): Set<number> {
  const out = new Set<number>();
  let open: string | null = null;
  for (let i = 0; i < lines.length; i++) {
    const t = lines[i].trim();
    if (open) {
      out.add(i);
      if (t.includes(open)) open = null;
      continue;
    }
    const m = /^[rRbBuU]{0,2}("""|''')/.exec(t);
    if (!m) continue;
    out.add(i);
    const rest = t.slice(m[0].length);
    if (!rest.includes(m[1])) open = m[1];
  }
  return out;
}

/** Is the string an argument of a text search, split or replace on this line (`.split("docs/agent/archive/")` and the
 *  replacement in `.join("docs/archive/")`)? */
export function isTextMatchArg(line: string, text: string): boolean {
  const esc = text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const quoted = new RegExp(`["'\`]${esc}["'\`]`);
  for (const m of line.matchAll(/\.(split|join|replace|replaceAll|includes|startsWith|endsWith|indexOf|lastIndexOf)\(([^)]*)\)/g)) {
    if (quoted.test(m[2])) return true;
  }
  return false;
}

/** The code of one source line with its comment cut off (`//` · `#` · `--`), or "" for a comment line. A pointer in prose is
 *  phase 1's job; phase 2 judges the strings the program runs with (plan/21 §4.1). */
export function codeOfLine(line: string, lang: "js" | "py" | "sql"): string {
  const t = line.trim();
  if (lang === "js" && (/^(\/\/|\/\*|\*)/.test(t))) return "";
  if (lang === "py" && t.startsWith("#")) return "";
  if (lang === "sql" && (t.startsWith("--") || t.startsWith("/*") || t.startsWith("*"))) return "";
  const cut = lang === "js" ? /\s\/\/\s.*$/ : lang === "py" ? /\s#\s.*$/ : /\s--\s.*$/;
  return line.replace(cut, "");
}

export function codeLiteral(s: string, sql = false): string | null {
  if (sql) return s;
  if (/\\[nrt0abfv'"]/.test(s.replace(/\\\\/g, ""))) return null;
  return s.replace(/\\\\/g, "\\");
}
const BIN_EXT = /\.(png|jpe?g|gif|ico|webp|svg|pdf|zip|7z|rar|exe|dll|db|enc|onnx|wasm|woff2?|ttf|mp4|mp3)$/i;
export const DEFAULT_EXCLUDE = ["data/", "dist/", "attic/", "external/", "node_modules/", ".venv/", ".git/"];
const DEFAULT_MAX_KB = 512;
/** Lockfiles are config by extension but their "paths" are package keys (`node_modules/x`) — never pointers. */
const LOCKFILE = /(^|\/)(package-lock\.json|yarn\.lock|pnpm-lock\.yaml|Cargo\.lock|poetry\.lock|composer\.lock)$/i;
/**
 * Power BI project artefacts (`<name>.Report/definition/…`, `<name>.SemanticModel/…`) are GENERATED by Power BI Desktop:
 * their strings are measure/visual identifiers (`Grow_Revenue_Forcast/Re.LM`), never pointers a person wrote.
 * Measured 2026-10-07: 4 of Dept_LOG's last 5 "dead" were exactly this. Not walked, not judged.
 */
export const PBI_ARTEFACT = /(^|\/)[^/]+\.(Report|SemanticModel|Dataset)\//i;
/**
 * A file zemory writes and marks `"generator": "zemory"` (the guard's policy.json) — rebuilt from the repo on every sync; its
 * alternative paths ("any copy of the skill counts") are candidates on purpose, most of them absent. Measured 2026-10-19:
 * Dept_PPL policy.json:122 · :133. Not judged.
 */
export const isZemoryGenerated = (text: string): boolean => /^\s*\{\s*"generator"\s*:\s*"zemory"/.test(text);
/**
 * The test cases of a rule (`gate.json` › block · pass · partial) feed the hook made-up inputs — `src/store/queries.ts`,
 * `docs/agent/02_RULES.md` — that exist in no repo. Measured 2026-10-19: 54 of Dept_PPL's 135 dead were these. Returns
 * whether a candidate is held ONLY by a case: a string the gate's own keys hold (`hook` · `read`) is still judged.
 */
export function gateCaseOnly(text: string): ((cand: string) => boolean) | null {
  let j: unknown;
  try {
    j = JSON.parse(text);
  } catch {
    return null;
  }
  const cases: string[] = [];
  const own: string[] = [];
  const leaves = (v: unknown, into: string[]): void => {
    if (typeof v === "string") into.push(v.replace(/\\/g, "/"));
    else if (Array.isArray(v)) v.forEach((x) => leaves(x, into));
    else if (v && typeof v === "object") Object.values(v).forEach((x) => leaves(x, into));
  };
  if (!j || typeof j !== "object" || Array.isArray(j)) return null;
  for (const [k, v] of Object.entries(j)) leaves(v, ["block", "pass", "partial"].includes(k) ? cases : own);
  return (cand) => {
    const c = cand.replace(/\\/g, "/");
    return cases.some((s) => s.includes(c)) && !own.some((s) => s.includes(c));
  };
}
/** `s/^x=0$/x=1/` · `s|a|b|g` — a sed/perl substitution, not a path (2026-10-07: AcmeFlow `setup_linux.sh`). */
export const isSubstitution = (s: string): boolean => /^[sy]([/|#,])[^\s]*\1[^\s]*\1[gimsxe]*$/.test(s);
/**
 * The candidate is the STRING ARGUMENT of a join onto a runtime variable — `Join-Path $Root "AcmeTask\…"`,
 * `Join-Path $env:SystemRoot 'System32\…'`, `[IO.Path]::Combine($base, '…')`, `os.path.join(base, '…')`. Its base is
 * whatever the variable holds when the script runs, not this repo (2026-10-07: AcmeTask `update_vm.ps1`, AcmeFlow
 * installer). Judging it against the repo root calls a correct line dead.
 */
/**
 * The line only TESTS whether the path exists — `if exist "%~dp0..\run_config.cmd"`, `Test-Path '…'`, `[ -f … ]`,
 * `os.path.exists('…')`. Such a line is written for the case where the file is ABSENT, so absence is not rot
 * (2026-10-07: Dept_LOG `bin/OPS_Daily_StoreInventoryReport.cmd:12`, optional local override).
 */
export function isExistenceTest(line: string, cand: string): boolean {
  const esc = cand.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return new RegExp(`(\\bif\\s+(not\\s+)?exist\\s+|Test-Path\\s+(-Path\\s+|-LiteralPath\\s+)?|\\[\\[?\\s+-[efd]\\s+|exists?\\s*\\(\\s*)["']?(%~dp0)?${esc}`, "i").test(line);
}

export function isVarJoined(line: string, cand: string): boolean {
  const esc = cand.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  // NAMED quote group: a numbered `\1` pointed at `(Combine|join)` in the second pattern — the first test run caught it.
  const q = `(?<q>["'])${esc}\\k<q>`;
  return (
    new RegExp(`Join-Path\\s+(?:-Path\\s+)?\\$[\\w:{}.]+\\s+(?:-ChildPath\\s+)?${q}`, "i").test(line) ||
    new RegExp(`(?:Combine|join)\\s*\\(\\s*\\$?[\\w.:]+\\s*,\\s*${q}`, "i").test(line)
  );
}

/** Files whose ROLE is a dictionary of names, not a set of pointers: the standard docs shipped from the
 *  template (01–04), the templates themselves, and skill playbooks. Their relative paths name SLOTS
 *  (`backend/src/api/`) — the repo's own words: "INDEX = A DICTIONARY OF NAMES, NOT a checklist to create".
 *  Measured 2026-09-09 on zemory: 152 of 195 "dead" hits were exactly this. Relative strings in these
 *  files are `unresolved: dictionary`; ABSOLUTE strings are still judged (an absolute path inside a
 *  template is a real smell). 05_TODO / 06_CHANGES / docs/plan are NOT dictionaries — they point. */
export function isDictionaryFile(relPath: string): boolean {
  const p = posix(relPath);
  return (
    // AGENTS.md is the template's router text: it names slots that exist LATER (`docs/archive/`,
    // `attic/dead-plans/`). Measured 2026-09-09 on Dept_CTL — hand-count 0, machine said 2, both from here.
    // its tier variants too (`AGENTS.Basic.md` describes the Basic tier's `.claude/hooks/guard.ps1`, which a full-tier repo
    // never has - measured 21/11: 9 repos reported that one line dead).
    /^AGENTS(\.[A-Za-z]+)?\.md$/.test(p) ||
    // the four standard files of the file harness by NAME — in the folder harness `04_TODO.md` is the ledger, and it points
    /(^|\/)docs\/agent\/0[1-4]_(CONSTITUTION|RULES|STRUCTURE|SKILLS)\.md$/.test(p) ||
    /(^|\/)docs_template\//.test(p) ||
    /(^|\/)\.claude\/skills\//.test(p) ||
    /(^|\/)skills\/[^/]+\/(SKILL\.md|reference\/)/.test(p) ||
    // Folder harness (plan/28): the parts the store ships — rules, structure, skills, the frame templates — are the same
    // standard text the 01–04 files were. The repo's own words still point and are judged: its fill (`Cons.md`), its own
    // articles (`Cons_Core_*`), its own rules and skills (`*_Own_*`), a loose file (`_Rule/LEGACY.md`). Measured
    // 2026-10-19: 111 of Dept_PPL's 135 "dead" were store text.
    /(^|\/)docs\/agent\/01_LAW\/_Rule\/(?:[^/]+\/)?Rule_(?!Own_)[^/]+\//.test(p) ||
    /(^|\/)docs\/agent\/01_LAW\/_Cons\/(?:[^/]+\/)?Cons_Gate_[^/]+\/Cons_Gate_[^/]+\.md$/.test(p) ||
    (/(^|\/)docs\/agent\/02_STRUCTURE\//.test(p) && !/\/Slot_Own_/.test(p)) ||
    /(^|\/)docs\/agent\/03_SKILLS\/(?!Skill_Own_)[^/]+\//.test(p)
  );
}

const posix = (p: string): string => p.replace(/\\/g, "/");
/** Case-insensitive on Windows (drive letters and folder names both); exact elsewhere. */
// a host path is taken to where this process sees it first: in the container the paths state is keyed by the mount
// (the sweep's root), and the cockpit asks with the host's path (plan/30 §3e: patch at the door). Identity natively.
const canon = (p: string): string => (process.platform === "win32" ? resolve(toLocalPath(p)).toLowerCase() : resolve(toLocalPath(p)));
const under = (abs: string, root: string): boolean => {
  const a = canon(abs), r = canon(root);
  return a === r || a.startsWith(r.endsWith("/") || r.endsWith("\\") ? r : r + (process.platform === "win32" ? "\\" : "/"));
};

/** A package.json entry field: `"main"` · `"module"` · `"types"` · `"style"` · `"exports"` and its conditions/subpaths. */
const MANIFEST_ENTRY = /^\s*"(main|module|types|typings|style|browser|exports|import|require|default|node|\.[^"]*)"\s*:/;

// ── history markers ───────────────────────────────────────────────────────────
/** By FILE: archive/ · attic/ · 06_CHANGES.md · a date in the file name. */
export function isHistoryFile(relPath: string): boolean {
  const p = posix(relPath);
  const name = p.split("/").pop() ?? "";
  // any change log by name (`CHANGELOG.md` · `key_migration_changes.md`) is a record like 05/06_CHANGES
  return (
    /(^|\/)docs\/(agent\/)?archive\//.test(p) || /(^|\/)attic\//.test(p) || /(^|\/)0[56]_CHANGES\.md$/.test(p) ||
    /(^|[_-])(changes|changelog)\.md$/i.test(name) || /\d{4}-\d{2}-\d{2}/.test(name)
  );
}
/** By LINE: an ISO date or a supersede marker. History also lives inside live files (a comment in
 *  config.ts still names the 2026-07 location) — the file rule alone mis-files those as dead.
 *  Deliberately NO Vietnamese word list (the words for "old" · "once"): the Vietnamese for "step by step" and "old code" are everyday
 *  words in live instructions, and the ASCII `\b` of JS does not even delimit them correctly. */
export function isHistoryLine(line: string): boolean {
  // a struck-through span (`~~…~~`) is a decision the line itself marks as superseded
  return /\d{4}-\d{2}-\d{2}/.test(line) || /🔄|⤴|Supersede/u.test(line) || /~~[^~]+~~/.test(line);
}

// ── extraction ────────────────────────────────────────────────────────────────
export interface Candidate {
  text: string;
  /** false ⇒ bare string: listed as `undelimited`, never judged */
  delimited: boolean;
}

const ABS_WIN = /^[A-Za-z]:[\\/]/;
const UNC = /^\\\\[^\\/]+[\\/]/;
const REL = /^\.{1,2}[\\/]/;

/** All path-shaped strings on one line, with whether each came out of a delimiter. */
export function extractCandidates(line: string, opts: { linkTargets: boolean }): Candidate[] {
  const out: Candidate[] = [];
  const seen = new Set<string>();
  const push = (raw: string, delimited: boolean) => {
    const text = raw.trim().replace(/[.,;:]+$/, "");
    if (!text || seen.has(text)) return;
    if (!looksPathish(text)) return;
    seen.add(text);
    out.push({ text, delimited });
  };
  // Delimited: backticks · double/single quotes · <…> · markdown link targets.
  for (const m of line.matchAll(/`([^`]+)`/g)) push(m[1], true);
  for (const m of line.matchAll(/"([^"]+)"/g)) push(m[1], true);
  for (const m of line.matchAll(/'([^']+)'/g)) push(m[1], true);
  for (const m of line.matchAll(/<((?:[A-Za-z]:|\\\\|\.{1,2}[\\/])[^>]+)>/g)) push(m[1], true);
  if (opts.linkTargets) for (const m of line.matchAll(/\]\(([^)\s]+)\)/g)) push(m[1].split("#")[0], true);
  // Bare absolute / UNC strings: recorded so the report can count them, never judged.
  const stripped = line.replace(/`[^`]*`|"[^"]*"|'[^']*'/g, " ");
  for (const m of stripped.matchAll(/(?:^|[\s(=[])((?:[A-Za-z]:\\|\\\\[^\\/\s]+\\)[^\s"'`<>|)\]]+)/g)) push(m[1], false);
  return out;
}

/** Cheap shape test so prose in quotes ("hello world") is not treated as a path. */
function looksPathish(s: string): boolean {
  if (ABS_WIN.test(s) || UNC.test(s) || REL.test(s) || /^~[\\/]/.test(s)) return true;
  if (/^HK[A-Z]{2,4}:/i.test(s) || /^[a-z][a-z0-9+.-]*:\/\//i.test(s)) return true; // caught later as not-a-path
  // Relative without ./: needs a separator, ≥2 segments, and either an extension or a trailing slash,
  // so `vi/en` or `a/b` in prose is not judged (→ shape-ambiguous only if it has a separator).
  if (!/[\\/]/.test(s) || /\s/.test(s)) return false;
  return true;
}

const hitKey = (h: PathHit): string => posix(h.text).toLowerCase();

// ── classification ────────────────────────────────────────────────────────────
interface Judge {
  root: string;
  roots: { declared: string[]; present: string[] };
  /** posix, root-relative paths of EVERY listed file (before the extension filter) — for suffix matching */
  files?: string[];
  /** every NAME the standard declares (SLOT_ROLES + root roles + this repo's 03 §3 tree) — see `standardNames` */
  names?: Set<string>;
  /** the scan's own `exclude` list — pointers INTO those dirs are not judged either (see `excluded-target`) */
  exclude?: string[];
  /** did this repo ever have this lower-cased top-level name in git (deleted files included)? Absent ⇒ not a git repo, the
   *  rule is off (no history = no vocabulary). Lazy: one `git log` per repo, only when a candidate needs it. See `foreign-top` */
  everTop?: (lowerTop: string) => boolean;
}

type Verdict = { kind: "ok" } | { kind: "dead"; rels?: string[] } | { kind: "unresolved"; reason: UnresolvedReason };

/**
 * SCRATCH folders per the repo's own rule (`02_RULES` TEMP FILE section): the session's `scratchpad/`, `_scratch_*`,
 * `.tmp_*`. A path through there that dies is BY DESIGN — that thing must die. Reporting it as "rot" makes
 * every working session spawn a few red lines (measured 2026-09-17: 4/24 in `_Warehouse_Old`, 1/11 in AcmeFlow).
 */
export function isScratchPath(s: string): boolean {
  return s.split(/[\\/]/).some((g) => /^scratchpad$/i.test(g) || /^_scratch_/i.test(g) || /^\.tmp_/i.test(g));
}
/**
 * An "extension" in mixed upper and lower case (`.ItemID`) is not a file extension — it is `Table.Column` notation. Real file extensions
 * are written one way (`.md` · `.SQL`); mixing two cases in one extension is the fingerprint of an identifier. Measured 2026-09-17:
 * `Fact_SaleModifier/Fact_SaleDiscount.ItemID` in a column type comparison table got called a dead path.
 */
export function isIdentifierNotation(lastSeg: string): boolean {
  const m = /\.([A-Za-z0-9]{1,8})$/.exec(lastSeg);
  return !!m && /[a-z]/.test(m[1]) && /[A-Z]/.test(m[1]);
}

/**
 * An arithmetic FORMULA, not a path: `GrossAmount/1.08` · `(GrossAmount+Discount)/1.08` · `=EX/4.42`. The divisor is a bare
 * number, which `.08` makes look like an extension; an Excel formula starts with `=`. Reported by Dept_FIN 2026-10-07: 6 of
 * its 19 "dead" were these. A trailing `/` (`v/1.08/`) still reads as a folder and is judged.
 */
export function isFormula(s: string): boolean {
  if (/^=/.test(s)) return true;
  return /[\\/]\d+(\.\d+)?$/.test(s);
}

export function classify(
  c: Candidate,
  file: string,
  judge: Judge,
  opts: { dictionary?: boolean; line?: string; bases?: string[] } = {},
): Verdict {
  let s = c.text;
  if (!c.delimited) return { kind: "unresolved", reason: "undelimited" };
  if (/^HK[A-Z]{2,4}:/i.test(s) || /^[a-z][a-z0-9+.-]*:\/\//i.test(s)) return { kind: "unresolved", reason: "not-a-path" };
  if (isSubstitution(s)) return { kind: "unresolved", reason: "not-a-path" };
  if (opts.line && isVarJoined(opts.line, s)) return { kind: "unresolved", reason: "var-joined" };
  if (opts.line && isExistenceTest(opts.line, s)) return { kind: "unresolved", reason: "existence-test" };
  // `origin/master..HEAD` is a git RANGE, not a file: two dots INSIDE a segment (not the `..` parent segment).
  // Found by the first real sweep (DuAnA 05_TODO, 2026-09-09) — `.HEAD` looked like an extension.
  if (/[^.\\/]\.\.[^.\\/]/.test(s)) return { kind: "unresolved", reason: "not-a-path" };
  // A regex, not a path: escaped dot before an extension, or an escaped alternation (DW 2026-10-07: `webhook_fabi\.py` in
  // deploy scripts, `docs/archive/\|attic/` in a grep pattern).
  // A bare `|` too: no Windows name may hold one, so `\b(dashboard|measure)\b` (a keyword pattern in a gate.json) is a regex.
  if (/\|/.test(s) || /^[\w-]+\\{1,2}\.[A-Za-z0-9]{1,8}$/.test(s)) return { kind: "unresolved", reason: "regex" };
  // `%~dp0` = the folder of the .cmd file itself — resolve it and judge for REAL (DW `bin/*.cmd`, 2026-10-07).
  if (/^%~dp0/i.test(s)) s = join(dirname(file), s.slice(5));
  // `%APPDATA%`, `$HOME`, `${var}` are environment placeholders, not folders (plan/20 names the MSIX path that way).
  if (/[<>{}…*?]/.test(s) || /%[^%\\/]+%/.test(s) || /\$[A-Za-z_{]/.test(s) || /(^|[\\/])N{1,2}([\\/_]|$)/.test(s)) return { kind: "unresolved", reason: "placeholder" };
  if (/^[A-Za-z]:\\[nrt0abfv](?![\\/])/.test(s) && s.split(/[\\/]/).length < 3) return { kind: "unresolved", reason: "escape" };
  if (isScratchPath(s)) return { kind: "unresolved", reason: "scratch" };
  // `~` is a real convention (README, runbooks) — expand it, then treat as absolute.
  if (/^~[\\/]/.test(s)) s = join(homedir(), s.slice(2));
  const absolute = ABS_WIN.test(s) || UNC.test(s) || (isAbsolute(s) && !s.startsWith("."));
  // Dictionary files: relative strings name slots, not places. Absolute ones are still judged.
  if (opts.dictionary && !absolute) return { kind: "unresolved", reason: "dictionary" };

  let abs: string;
  let relReadings: string[] = [];
  if (absolute) {
    abs = s;
    if (under(s, judge.root)) relReadings = [posix(relative(judge.root, s))];
  } else if (REL.test(s) || /[\\/]/.test(s)) {
    // relative: ≥2 segments and (extension | trailing slash | explicit ./ ../) — else ambiguous prose
    const segs = s.split(/[\\/]/).filter(Boolean);
    const explicit = REL.test(s);
    const hasExt = /\.[A-Za-z0-9]{1,8}$/.test(segs[segs.length - 1] ?? "");
    if (!explicit && isIdentifierNotation(segs[segs.length - 1] ?? "")) return { kind: "unresolved", reason: "not-a-path" };
    if (!explicit && isFormula(s)) return { kind: "unresolved", reason: "not-a-path" };
    const trailing = /[\\/]$/.test(s);
    if (!explicit && !(segs.length >= 2 && (hasExt || trailing))) return { kind: "unresolved", reason: "shape-ambiguous" };
    if (segs.every((g) => g.startsWith("."))) return { kind: "unresolved", reason: "shape-ambiguous" }; // `.go/.java/.sh` = an extension list
    const fromFile = resolve(dirname(file), s);
    const fromRoot = resolve(judge.root, s);
    if (existsSync(fromFile) || existsSync(fromRoot)) return { kind: "ok" };
    // Extra bases the FILE declares for its own commands — `cwd:` of the job a `jobs.yaml` line sits in (2026-10-07:
    // AcmeTask `run_dw_load.py` · `load_ipos.py` · `giftitem.cmd` resolve under their job's cwd, not the repo).
    if ((opts.bases ?? []).some((b) => existsSync(resolve(b, s)))) return { kind: "ok" };
    // A SIBLING repo named by its folder (`AcmeFlow/backend/scripts/x.ps1` written in AcmeTask): repos that live side
    // by side refer to each other this way. Only when it really exists there — never a guess (2026-10-07: watchdog.ps1).
    if (!explicit && segs.length >= 2 && existsSync(resolve(judge.root, "..", s))) return { kind: "ok" };
    // The repo's docs abbreviate paths by dropping the top (`memory/x.ts` for `backend/src/memory/x.ts`).
    // Resolve that DETERMINISTICALLY against the listed files: a unique-suffix hit is `ok`. Same idea as
    // graph's tail-match (`plan/13 §0b`), and just as with graph it never invents a file — the suffix must
    // exist in the list. A moved file (`backend/src/settings.ts` → `config/settings.ts`) does NOT match
    // because the suffix `src/settings.ts` is gone — which is exactly the rot this check is for.
    if (!explicit && judge.files) {
      const suf = posix(s).replace(/^\.\//, "").replace(/\/+$/, "");
      if (judge.files.some((f) => f === suf || f.endsWith("/" + suf) || f.startsWith(suf + "/") || f.includes("/" + suf + "/"))) return { kind: "ok" };
    }
    // Pointers INTO an excluded dir (`dist/` · `data/` · `node_modules/`) are not judged: those trees are
    // build/runtime output whose presence depends on the machine, not on the docs — `dist\\App\\sync\\` in a
    // build script is right on the machine that built and "dead" on the one that did not (DuAnA, 2026-09-09).
    // Same contract as the scan set: what we do not walk, we do not judge.
    if (!explicit && judge.exclude && excluded(posix(s).replace(/^\.\//, ""), judge.exclude)) return { kind: "unresolved", reason: "excluded-target" };
    // Prose uses "/" as "or": a Vietnamese `NOT backend/frontend/` names two top-level folders, not a nested path.
    // If EVERY segment is itself an existing entry at the repo root, that is what it is — abstain.
    // (Checked only after real resolution failed, so a genuine `docs/agent/` still resolves as `ok`.)
    if (!explicit && segs.length >= 2 && segs.every((g) => existsSync(join(judge.root, g)))) return { kind: "unresolved", reason: "shape-ambiguous" };
    // Slot NAMES are dictionary words, not pointers — wherever they appear (plan/21 §4.3). `frontend/config/`
    // in a spec says where a concern WOULD live, not that this repo has that folder; 4 of zemory's 9
    // "legacy dead" were exactly this (2026-09-09). Deterministic and POSITIVE: the set is what the
    // standard itself declares (`standardNames`), no denylist. Only when EVERY segment is a name — a file
    // leaf (`docs/dictionary.md`) or a moved file (`backend/src/settings.ts`) is still judged, and
    // `frontend/zzz/` (one segment not a name) is still dead. Explicit `./` pointers are never exempt.
    // Runs AFTER the "/"-as-"or" rule: `backend/docs/` (both real root entries) keeps its more specific reason.
    if (!explicit && judge.names && segs.every((g) => judge.names!.has(g))) return { kind: "unresolved", reason: "slot-name" };
    // The TOP folder is not this repo's: not on disk (from the file or the root) and never in its git history. SharePoint
    // libraries (`Data-Lake/OPS/…`), another machine (`Project\Company\`), the inside of a .pbix (`RegisteredResources/…`)
    // — measured 2026-10-07: ~80 of `_DB_Warehouse`'s 111 "dead". POSITIVE: the repo's own history is the vocabulary,
    // so a top folder that was deleted or renamed (`pipelines/` → gone) is still judged, which is the rot this check is for.
    // A STANDARD slot name (`config/` · `backend/`) is the repo's vocabulary too, even before the folder exists — a pointer into
    // it is still judged (gate `paths-evidence`: `config/dw_load.example.env` must stay dead).
    const top = (segs[0] ?? "").toLowerCase();
    const isSlot = !!judge.names && (judge.names.has(segs[0]) || judge.names.has(top));
    if (!explicit && judge.everTop && top && !isSlot && !existsSync(join(judge.root, segs[0])) && !existsSync(join(dirname(file), segs[0])) && !judge.everTop(top)) {
      return { kind: "unresolved", reason: "foreign-top" };
    }
    // Neither resolved: judged as dead only if the resolution stays under a present root.
    abs = under(fromFile, judge.root) ? fromFile : fromRoot;
    relReadings = [fromFile, fromRoot].filter((p) => under(p, judge.root)).map((p) => posix(relative(judge.root, p)));
  } else {
    return { kind: "unresolved", reason: "shape-ambiguous" };
  }

  const declaredHit = judge.roots.declared.find((r) => under(abs, r));
  if (!declaredHit) return { kind: "unresolved", reason: "outside-roots" };
  if (!judge.roots.present.includes(declaredHit)) return { kind: "unresolved", reason: "root-absent" };
  if (existsSync(abs)) return { kind: "ok" };
  // Named only to say NOT to use it — an uppercase NOT (Vietnamese or English) / NEVER right before the string (DW README:13). Last of the
  // abstentions on purpose: a more specific reason (`backend/docs/` = "or") wins, and only a would-be DEAD string is spared.
  if (opts.line) {
    const at = opts.line.indexOf(c.text);
    const before = at > 0 ? opts.line.slice(Math.max(0, at - 24), at) : "";
    if (/(^|[^A-Za-zÀ-ỹ])(KHÔNG|NOT|NEVER)([^A-Za-zÀ-ỹ]|$)/.test(before)) return { kind: "unresolved", reason: "negated" };
  }
  // Two ways of reading a relative path (by file · by root) are both valid in docs — git evidence and
  // check-ignore must be asked BOTH, otherwise `backend/src/x.ts` written in `docs/plan/` gets asked as
  // `docs/plan/backend/src/x.ts` and git answers "never existed" (the 2026-09-17 probe caught exactly this bug).
  return { kind: "dead", rels: [...new Set(relReadings)] };
}

// ── git as a witness ─────────────────────────────────────────────────────────
/**
 * Which targets in `rels` match the repo's `.gitignore`. `--no-index` asks the patterns ONLY (the targets do
 * not exist, so the index has nothing to say). git fails ⇒ empty set (fail-open, article 9).
 * Why ask git rather than parse `.gitignore`: ignore syntax (negation, anchors, `**`) is tricky enough that a
 * hand-written copy drifts from the real one, and git already has the right answer.
 * A folder that is NOT a git repo but has a `.gitignore` (a copy without `.git`, like `ztrading_lab` on the PC
 * 26/11: `data/cache/` is in `.gitignore`, yet `paper_trading_state.json` was reported dead) ⇒ ask again with a
 * borrowed empty git dir as `--git-dir` and the folder as `--work-tree`: git still reads the tree's `.gitignore`.
 */
function gitIgnored(root: string, rels: string[]): Set<string> {
  const out = new Set<string>();
  const list = [...new Set(rels.filter(Boolean))];
  if (!list.length) return out;
  const ask = (pre: string[]): number | undefined => {
    try {
      const r = execFileSync("git", [...pre, "check-ignore", "--stdin", "-z", "--no-index"], { windowsHide: true,
        cwd: root, input: list.join("\0") + "\0", encoding: "utf8", maxBuffer: 16 << 20, stdio: ["pipe", "pipe", "ignore"],
      });
      for (const p of r.split("\0")) if (p) out.add(posix(p).toLowerCase());
      return 0;
    } catch (e) {
      // exit 1 = "no pattern matched" (stdout is still the truth, maybe empty); 128 = not a git repo.
      const ex = e as { status?: number; stdout?: string };
      if (ex.status === 1 && typeof ex.stdout === "string") for (const p of ex.stdout.split("\0")) if (p) out.add(posix(p).toLowerCase());
      return ex.status ?? undefined;
    }
  };
  if (ask([]) === 128 && existsSync(join(root, ".gitignore"))) {
    const bare = emptyGitDir();
    if (bare) ask(["--git-dir", bare, "--work-tree", root]);
  }
  return out;
}
/** One fixed empty git dir, lent to `gitIgnored` in folders without `.git`; reused across runs, rebuilt if a temp sweep removed it. Fails ⇒ null. */
let emptyGitDirMemo: string | null | undefined;
function emptyGitDir(): string | null {
  if (emptyGitDirMemo === null || (emptyGitDirMemo && existsSync(join(emptyGitDirMemo, "HEAD")))) return emptyGitDirMemo;
  try {
    const dir = join(tmpdir(), "zemory-emptygit");
    if (!existsSync(join(dir, "HEAD"))) execFileSync("git", ["init", "-q", "--bare", dir], { windowsHide: true, stdio: "ignore" });
    emptyGitDirMemo = dir;
  } catch {
    emptyGitDirMemo = null;
  }
  return emptyGitDirMemo;
}
/**
 * Every path ever DELETED or RENAMED in git history (`--no-renames` so the old name shows as D). This is the second
 * "once alive" evidence, making up for the first scan of a newly linked repo — when no scan has yet recorded
 * it alive. Measured 2026-09-17 on `_Warehouse_Old`: 264 paths, 1.3 s. Not git ⇒ empty.
 */
function gitDeletedEver(root: string): Set<string> {
  try {
    const r = execFileSync("git", ["log", "--no-renames", "--diff-filter=D", "--name-only", "--pretty=format:"], { windowsHide: true,
      cwd: root, encoding: "utf8", maxBuffer: 64 << 20, stdio: ["ignore", "pipe", "ignore"],
    });
    return new Set(r.split(/\r?\n/).map((l) => l.trim()).filter(Boolean).map((l) => posix(l).toLowerCase()));
  } catch {
    return new Set();
  }
}

// ── file set ──────────────────────────────────────────────────────────────────
function tracked(root: string): string[] | null {
  try {
    const out = execFileSync("git", ["ls-files", "-z"], { windowsHide: true, cwd: root, encoding: "utf8", maxBuffer: 64 << 20, stdio: ["ignore", "pipe", "ignore"] });
    return out.split("\0").filter(Boolean).map((f) => join(root, f));
  } catch {
    return null; // not a git repo (test fixtures, plain folders) → walk instead
  }
}

function excluded(rel: string, exclude: string[]): boolean {
  const r = posix(rel);
  return exclude.some((e0) => {
    const e = posix(e0).replace(/^\.\//, "").replace(/\/+$/, "");
    return e !== "" && (r === e || r.startsWith(e + "/") || r.includes("/" + e + "/"));
  });
}

function walk(root: string, exclude: string[], out: string[], depth = 12): void {
  if (depth < 0) return;
  let names: string[];
  try {
    names = readdirSync(root);
  } catch {
    return;
  }
  for (const n of names) {
    const p = join(root, n);
    if (excluded(relative(root, p) || n, exclude) || excluded(n, exclude)) continue;
    let st;
    try {
      st = statSync(p);
    } catch {
      continue;
    }
    if (st.isDirectory()) walk(p, exclude, out, depth - 1);
    else out.push(p);
  }
}

/**
 * For each line of a Markdown file, the SIBLING repo the enclosing heading names — `### Dept_GRO — 74 file` makes the
 * paths listed under it relative to `../Dept_GRO`, not to this repo. Measured 2026-10-07: `_DB_Warehouse`
 * `docs/plan/24_dw_key_migration_changes.md` held 269 "dead" paths, 268 of them real files in the repo its section
 * heading named. Positive only: the first word of the heading must be a folder next to this repo that is a repo
 * (`.git` or `docs/`), and not this repo itself. A section ends at the next heading of the same or a higher level.
 */
export function markdownSiblingSections(lines: string[], root: string): (string | undefined)[] {
  const out: (string | undefined)[] = new Array(lines.length);
  const own = basename(resolve(root)).toLowerCase();
  const stack: { level: number; base?: string }[] = [];
  const known = new Map<string, string | undefined>();
  const siblingOf = (name: string): string | undefined => {
    const k = name.toLowerCase();
    if (known.has(k)) return known.get(k);
    const p = resolve(root, "..", name);
    const ok = k !== own && (existsSync(join(p, ".git")) || existsSync(join(p, "docs")));
    known.set(k, ok ? p : undefined);
    return ok ? p : undefined;
  };
  let fence = false;
  for (let i = 0; i < lines.length; i++) {
    if (/^\s*(```|~~~)/.test(lines[i])) fence = !fence;
    const h = fence ? null : /^(#{1,6})\s+`?([A-Za-z0-9_.-]+)`?/.exec(lines[i]);
    if (h) {
      const level = h[1].length;
      while (stack.length && stack[stack.length - 1].level >= level) stack.pop();
      stack.push({ level, base: siblingOf(h[2]) });
    }
    out[i] = [...stack].reverse().find((s) => s.base)?.base;
  }
  return out;
}

/**
 * For each line of a YAML file, the `cwd:` declared by the LIST ITEM it sits in — wherever in the item that key is
 * (in `jobs.yaml` it comes AFTER `command:`). An item starts at a `- key:` line and ends at the next item of the same
 * indent. Lines outside any item, or in an item without `cwd:`, get undefined.
 */
export function yamlItemCwds(lines: string[], fileDir: string): (string | undefined)[] {
  const out: (string | undefined)[] = new Array(lines.length);
  const starts: { at: number; indent: number }[] = [];
  lines.forEach((l, i) => {
    const m = /^(\s*)-\s+[\w.-]+\s*:/.exec(l);
    if (m) starts.push({ at: i, indent: m[1].length });
  });
  for (let k = 0; k < starts.length; k++) {
    const { at, indent } = starts[k];
    let end = lines.length;
    for (let j = k + 1; j < starts.length; j++) if (starts[j].indent <= indent) { end = starts[j].at; break; }
    let cwd: string | undefined;
    for (let i = at; i < end; i++) {
      const m = /^\s*-?\s*cwd:\s*["']?([^"'#\r\n]+?)["']?\s*(#.*)?\r?$/.exec(lines[i]);
      if (m) { cwd = isAbsolute(m[1]) ? m[1] : resolve(fileDir, m[1]); break; }
    }
    if (cwd) for (let i = at; i < end; i++) out[i] = cwd;
  }
  return out;
}

// ── main ──────────────────────────────────────────────────────────────────────
export function pathsCheck(ctx: Context, opts: { code?: boolean } = {}): PathsReport {
  const root = resolve(ctx.projectRoot);
  const cfg = ctx.config.pathCheck ?? {};
  const declared = (cfg.roots && cfg.roots.length ? cfg.roots : [root]).map((r) => (isAbsolute(r) ? resolve(r) : resolve(root, r)));
  const present = declared.filter((r) => existsSync(r));
  const absent = declared.filter((r) => !existsSync(r));
  const exclude = cfg.exclude ?? DEFAULT_EXCLUDE;
  const dictDirs = (cfg.dictionary ?? []).map((d) => posix(d).replace(/^\.\//, "").replace(/\/+$/, "")).filter(Boolean);
  const maxBytes = (cfg.maxFileKB ?? DEFAULT_MAX_KB) * 1024;

  // File set = tracked files of the repo (or a walk when there is no git) ∪ a walk of every other
  // present root. Both go through the same exclude/extension/size filter.
  const files = new Set<string>();
  const fromGit = tracked(root);
  // `git ls-files` lists the INDEX, not the disk: a file renamed or deleted on disk stays listed until
  // someone commits. Without this filter the suffix match "found" a file that no longer existed and the
  // real-world trial (rename a file a live spec points to) reported 0 newly dead — while the unit
  // fixtures, having no git, took the walk branch and passed. Measured 2026-09-09.
  // Braces on purpose: the first cut wrote `if (fromGit) for (...) if (existsSync(f)) add; else { walk }` and
  // the `else` bound to the INNER `if` — the walk branch (non-git repos, every unit fixture) never ran, 11 of
  // 17 tests went red, and neither tsc nor eslint said a word. The mutation table caught it: every mutation
  // "failed 11" (tests already red), only the one that removed the filter "failed 1".
  if (fromGit) {
    for (const f of fromGit) if (existsSync(f)) files.add(f);
  } else {
    const acc: string[] = [];
    walk(root, exclude, acc);
    for (const f of acc) files.add(f);
  }
  for (const r of present) {
    if (canon(r) === canon(root)) continue;
    const acc: string[] = [];
    walk(r, exclude, acc);
    for (const f of acc) files.add(f);
  }

  const report: PathsReport = {
    root,
    roots: { declared, used: present, absent },
    scanned: { files: 0, strings: 0 },
    dead: [],
    history: [],
    unresolved: [],
    ok: true,
  };
  const sorted = [...files].sort();
  let tops: Set<string> | null = null;
  const everTop = existsSync(join(root, ".git"))
    ? (t: string): boolean => (tops ??= new Set([...gitDeletedEver(root)].map((p) => p.split("/")[0]))).has(t)
    : undefined;
  const judge: Judge = { root, roots: { declared, present }, files: sorted.map((f) => posix(relative(root, f))), names: standardNames(root), exclude, everTop };
  report.files = judge.files;
  const alive = new Set<string>();

  for (const abs of sorted) {
    const rel = posix(relative(root, abs));
    if (excluded(rel, exclude)) continue;
    const wanted = opts.code ? CODE_EXT.test(abs) && !CODE_FIXTURE.test(rel) : PHASE1_EXT.test(abs);
    if (!wanted || BIN_EXT.test(abs) || LOCKFILE.test(rel) || PBI_ARTEFACT.test(rel)) continue;
    let st;
    try {
      st = statSync(abs);
    } catch {
      continue;
    }
    if (!st.isFile() || st.size > maxBytes) continue;
    let text: string;
    try {
      text = readFileSync(abs, "utf8");
    } catch {
      report.unresolved.push({ file: rel, line: 0, text: "", reason: "io-error" });
      continue;
    }
    if (/\.json$/i.test(rel) && isZemoryGenerated(text)) continue;
    report.scanned.files++;
    const caseOnly = /(^|\/)gate\.json$/i.test(rel) ? gateCaseOnly(text) : null;
    const histFile = isHistoryFile(rel);
    const manifest = /(^|\/)package\.json$/i.test(rel);
    // + folders the REPO declares as a standard written for other repos (`pathCheck.dictionary`) — declared, never guessed.
    const dictionary = isDictionaryFile(rel) || dictDirs.some((d) => rel === d || rel.startsWith(d + "/"));
    // Markdown link targets under docs/ are validate.ts §1's job already — do not report them twice.
    const linkTargets = !opts.code && !(/\.md$/i.test(abs) && /(^|\/)docs\//.test("/" + rel));
    const sql = /\.sql$/i.test(abs);
    // a Python docstring is prose like a comment (an app repo, 2026-11-04: three "dead" were `"""… copied from <other app> \`x\`"""`)
    const prose = opts.code && /\.py$/i.test(abs) ? pyDocstringLines(text.split("\n")) : null;
    const lines = text.split("\n");
    const cwdOf = /\.ya?ml$/i.test(abs) ? yamlItemCwds(lines, dirname(abs)) : /\.md$/i.test(abs) ? markdownSiblingSections(lines, root) : [];
    for (let i = 0; i < lines.length; i++) {
      const jobCwd = cwdOf[i] ?? null;
      if (prose?.has(i)) continue;
      const src = opts.code ? codeOfLine(lines[i], sql ? "sql" : /\.py$/i.test(abs) ? "py" : "js") : lines[i];
      if (!src) continue;
      const cands = extractCandidates(src, { linkTargets });
      if (!cands.length) continue;
      report.scanned.strings += cands.length;
      for (const raw of cands) {
        const hit: PathHit = { file: rel, line: i + 1, text: raw.text };
        let c = raw;
        if (opts.code) {
          const lit = codeLiteral(raw.text, sql);
          if (lit === null) {
            report.unresolved.push({ ...hit, reason: "escape" });
            continue;
          }
          // a format slot (`%s` · `%d` · `{0}`) is filled at run time - the string is a pattern, not a place
          if (/%[sdif]|\{\d*\}/.test(lit)) {
            report.unresolved.push({ ...hit, reason: "placeholder" });
            continue;
          }
          if (moduleSourceExists(lit, abs) || builtRelativeExists(lit, abs, src)) {
            alive.add(hitKey(hit));
            continue;
          }
          // an escaped dot is a regex (`auth\\.mistral\\.ai`); a string searched for or replaced is a pattern, not a place
          if (/\\\./.test(lit)) {
            report.unresolved.push({ ...hit, reason: "regex" });
            continue;
          }
          if (isTextMatchArg(src, raw.text)) {
            report.unresolved.push({ ...hit, reason: "text-match" });
            continue;
          }
          c = { ...raw, text: lit };
        }
        if (caseOnly?.(c.text)) {
          report.unresolved.push({ ...hit, reason: "test-case" });
          continue;
        }
        if (manifest && MANIFEST_ENTRY.test(lines[i])) {
          report.unresolved.push({ ...hit, reason: "build-output" });
          continue;
        }
        const v = classify(c, abs, judge, { dictionary, line: lines[i], bases: jobCwd ? [jobCwd] : [] });
        if (v.kind === "unresolved") report.unresolved.push({ ...hit, reason: v.reason });
        else if (v.kind === "dead" && (v.rels ?? []).length && (v.rels ?? []).every((r) => (isHistoryFile(r) || isHistoryFile(r.replace(/\/?$/, "/"))) && !/\d{4}-\d{2}-\d{2}/.test(r)))
          report.unresolved.push({ ...hit, reason: "archive-later" });
        else if (v.kind === "dead") (histFile || isHistoryLine(lines[i]) ? report.history : report.dead).push({ ...hit, rels: v.rels });
        else alive.add(hitKey(hit));
      }
    }
  }
  // POST-CHECK with git: a DEAD target matching `.gitignore` is a file deliberately not in git — `.env`, output —
  // the path is written right, its place is right, just this machine does not have that copy. Measured 2026-09-17: 6/24 "newly dead" in
  // `_Warehouse_Old` were exactly this class (`config/dw_load.env` · `pos_sky.env` · `ipos_loader.env`…).
  // One `check-ignore` run for the whole basket, not asking string by string.
  // A folder without `.git` but with a `.gitignore` is asked too (`gitIgnored` lends it an empty git dir).
  if ((fromGit || existsSync(join(root, ".gitignore"))) && report.dead.length) {
    const ignored = gitIgnored(root, report.dead.flatMap((h) => h.rels ?? []));
    if (ignored.size) {
      const keep: PathHit[] = [];
      for (const h of report.dead) {
        if ((h.rels ?? []).some((r) => ignored.has(r.toLowerCase()))) report.unresolved.push({ file: h.file, line: h.line, text: h.text, reason: "gitignored" });
        else keep.push(h);
      }
      report.dead = keep;
    }
  }
  report.alive = [...alive];
  report.ok = report.dead.length === 0;
  return report;
}

/** One-line summary shared by `zemory validate` (as an info issue) and the CLI header. */
export function pathsSummary(r: PathsReport): string {
  const absent = r.roots.absent.length ? ` · roots absent on this machine: ${r.roots.absent.length}` : "";
  return `paths: ${r.dead.length} dead · ${r.history.length} historical · ${r.unresolved.length} unresolved (scanned ${r.scanned.files} files, ${r.scanned.strings} strings${absent})`;
}

// ── MONITOR: "newly dead" since a baseline (plan/21 §2.3) ─────────────────────
// Scanning and judging once is noisy by nature — prose that names a rejected design is "dead" every
// single run. What the user actually needs to know is the MOMENT rot happens: the folder was renamed
// 30 minutes ago and N docs now point at the old name. So the first run records a BASELINE (whatever is
// dead today is assumed legacy/prose), and from then on only paths that die AFTER the baseline count.
// ── repair proposals (plan/21 §5.6, user 2026-09-10) ─────────────────────────
export interface PathFixProposal {
  file: string;
  line: number;
  from: string;
  /** replacement (same separator style as `from`), or null when there is no UNIQUE candidate */
  to: string | null;
  reason: "unique-name" | "ambiguous" | "no-candidate" | "absolute";
  candidates?: string[];
}
/** posix relative path from a root-relative DIR to a root-relative target (no node:path — inputs are already posix). */
function relPosix(fromDir: string, to: string): string {
  const a = fromDir.split("/").filter(Boolean);
  const b = to.split("/").filter(Boolean);
  let i = 0;
  while (i < a.length && i < b.length && a[i] === b[i]) i++;
  return [...Array<string>(a.length - i).fill(".."), ...b.slice(i)].join("/") || ".";
}
/** Deterministic repair proposals for DEAD hits: the last segment exists at exactly ONE tracked location outside the
 *  excluded dirs and `attic/` ⇒ propose it, keeping the pointer's style (`../` stays relative to its file, `\\` stays
 *  `\\`). Anything else — absolute, ambiguous, no candidate — is reported as such and left to a human. Measured on the
 *  five real cases of 2026-09-10: 2 proposable, 0 safe to apply blind — hence proposals, never silent rewrites. */
export function proposeFixes(hits: PathHit[], files: string[], exclude: string[] = DEFAULT_EXCLUDE): PathFixProposal[] {
  const live = files.filter((f) => !excluded(f, exclude) && !/(^|\/)attic\//.test(f));
  const dirs = new Set<string>();
  for (const f of live) {
    const segs = f.split("/");
    for (let i = 1; i < segs.length; i++) dirs.add(segs.slice(0, i).join("/"));
  }
  return hits.map((h): PathFixProposal => {
    const s = h.text;
    const base = { file: h.file, line: h.line, from: s };
    if (ABS_WIN.test(s) || UNC.test(s) || /^~[\\/]/.test(s) || (isAbsolute(s) && !s.startsWith("."))) return { ...base, to: null, reason: "absolute" };
    const win = s.includes("\\");
    const norm = posix(s).replace(/^\.\//, "");
    const trailing = /\/$/.test(norm);
    const core = norm.replace(/\/+$/, "");
    const name = core.split("/").pop() ?? "";
    if (!name) return { ...base, to: null, reason: "no-candidate" };
    const pool = trailing ? [...dirs] : live;
    const uniq = [...new Set(pool.filter((f) => f === name || f.endsWith("/" + name)))].filter((c) => c !== core);
    if (uniq.length !== 1) return { ...base, to: null, reason: uniq.length ? "ambiguous" : "no-candidate", candidates: uniq.slice(0, 5) };
    let to = uniq[0] + (trailing ? "/" : "");
    if (/^\.\.\//.test(norm)) to = relPosix(h.file.split("/").slice(0, -1).join("/"), to); // keep it relative to ITS file
    if (win) to = to.replace(/\//g, "\\");
    return { ...base, to, reason: "unique-name" };
  });
}
export interface PathFixResult {
  file: string;
  line: number;
  ok: boolean;
  error?: string;
}
/** Rewrite ONE string on ONE line. Reads and writes the file's own EOL (02_RULES, the rules-when-WRITING section — EOL: read bytes, write
 *  the same kind back); replaces the FIRST occurrence on that line only; refuses if the string is no longer there
 *  (the proposal went stale) or the file is outside the root. `to` is inserted literally — no `// Sticky by construction: a newly-dead path stays counted until it resolves or is removed` expansion. */
export function applyFix(root: string, fix: { file: string; line: number; from: string; to: string }): PathFixResult {
  const abs = resolve(root, fix.file);
  const out = { file: fix.file, line: fix.line };
  if (!under(abs, resolve(root))) return { ...out, ok: false, error: "outside root" };
  let buf: string;
  try {
    buf = readFileSync(abs, "utf8");
  } catch {
    return { ...out, ok: false, error: "unreadable" };
  }
  const eol = buf.includes("\r\n") ? "\r\n" : "\n";
  const lines = buf.split(/\r?\n/);
  const i = fix.line - 1;
  if (i < 0 || i >= lines.length) return { ...out, ok: false, error: "line out of range" };
  if (!lines[i].includes(fix.from)) return { ...out, ok: false, error: "string not on that line any more" };
  lines[i] = lines[i].replace(fix.from, () => fix.to);
  try {
    writeFileSync(abs, lines.join(eol), "utf8");
  } catch {
    return { ...out, ok: false, error: "write failed" };
  }
  return { ...out, ok: true };
}

// Sticky by construction: a newly-dead path stays counted until it resolves or is removed — a flash
// that disappears on the next tick would be a warning nobody sees. The state is a DERIVED file under the
// zemory data dir (constitution article 3): delete it and the next run simply starts a new baseline.

export interface PathsProjectState {
  baselineAt: string;
  /** keys (lower-cased posix text) that were dead when the baseline was taken */
  baseline: string[];
  lastAt: string;
  lastDead: string[];
  /** key → ISO time first seen dead after the baseline */
  firstSeen: Record<string, string>;
  /**
   * key → WHERE it was met in the latest scan (`plan/21 §5.5b`, user settled 2026-09-16).
   *
   * Reverses the old clause *"state does not keep `file:line`"* — that clause was right when the only reader was the chip/badge
   * (it only needs to COUNT). Now the graph's node state layer (`plan/13 §4c`) needs to know WHICH FILE a dead path
   * sits in to colour it. Chose storing over live scanning: `/code-graph` runs every time the tab opens and every
   * poll, live scanning there both costs ~0.5 s/repo and spawns a SECOND SOURCE for the same question — the chip
   * reads state, the graph reads its own scan, and the two drift apart exactly when the user compares them.
   *
   * ONLY recorded for NEWLY DEAD: legacy changes colour nowhere (§2.3) so storing its location bloats state
   * with nobody reading it (measured 2026-09-16: 105 dead / 24 newly dead in `_Warehouse_Old`).
   * A key met in several files ⇒ keep the FIRST meeting in the scan (deterministic by walk order).
   * Optional: older state without this field ⇒ everything runs as before (constitution article 9).
   */
  where?: Record<string, { file: string; line: number }>;
  /**
   * Keys of every string that ONCE RESOLVED in some scan — ADD only, never remove. This is the
   * "once alive" evidence, the condition for a dead path to be called NEWLY DEAD (see `monitorPaths`).
   * Older state without this field ⇒ reads as empty; git evidence makes up the history part.
   */
  alive?: string[];
}
export interface PathsState {
  version: 1;
  projects: Record<string, PathsProjectState>;
}
export interface PathsMonitor {
  /** dead now AND not in the baseline — the only thing allowed to change a colour */
  newlyDead: PathHit[];
  baselineAt: string | null;
  /** true on the run that (re)wrote the baseline */
  baselined: boolean;
}
export type MonitoredReport = PathsReport & { monitor: PathsMonitor };

export function pathsStateFile(): string {
  return join(currentMemoryDir(), "paths-state.json");
}
export function loadPathsState(file: string): PathsState {
  try {
    const v = JSON.parse(readFileSync(file, "utf8")) as Partial<PathsState>;
    if (v && v.version === 1 && v.projects && typeof v.projects === "object") return v as PathsState;
  } catch {
    /* missing or unreadable → fresh state (fail-open, constitution article 9) */
  }
  return { version: 1, projects: {} };
}

export interface DeadPathsRepo {
  root: string;
  name: string;
  /** keys dead now and NOT in the baseline — the sticky set the colour follows */
  newlyDead: number;
  /** first few keys (lower-cased posix text) — enough to recognise the rot; exact lines via `paths check --root` */
  sample: string[];
  /** earliest first-seen time among them */
  since: string | null;
}
/** Per-repo NEWLY-dead counts read straight from the sweep's state — NO scan. Feeds the rail chip
 *  "Repos on standard", its dialog and the Projects cards (user chose to reuse that surface, 2026-09-10):
 *  the sweep watches every linked repo but the Features row only speaks for the daemon's project, so a
 *  genuinely new dead path elsewhere (Dept_LOG, first real sweep) was invisible on the UI. */
export function deadPathsSummary(state: PathsState, projects: Array<{ root: string; name: string }>): DeadPathsRepo[] {
  const out: DeadPathsRepo[] = [];
  for (const p of projects) {
    const e = state.projects[canon(p.root)];
    if (!e) continue;
    const keys = Object.keys(e.firstSeen ?? {});
    if (!keys.length) continue;
    const since = keys.map((k) => e.firstSeen[k]).filter(Boolean).sort()[0] ?? null;
    out.push({ root: p.root, name: p.name, newlyDead: keys.length, sample: keys.slice(0, 3), since });
  }
  return out.sort((a, b) => b.newlyDead - a.newlyDead || a.name.localeCompare(b.name));
}

export interface UnprovenPathsRepo {
  root: string;
  name: string;
  /** dead now · NOT legacy · NO evidence of life — "cannot conclude", listed, never coloured */
  unproven: number;
  /** first few keys — enough for the hand-over prompt to name them; exact lines via `paths check --root` */
  sample: string[];
}
/**
 * DEAD paths the machine CANNOT CONCLUDE on (user 2026-09-17: *"whatever can't be probed must be reported as can't be probed"*):
 * dead now, not legacy, but no evidence of ever being alive (`plan/21 §2.3b`). They do NOT change the chip's
 * colour — but they must NOT vanish from the surface either: silence here is "reporting wrong" in the opposite direction. Reads
 * state directly, 0 scans; count = `lastDead ∖ baseline ∖ firstSeen`.
 */
export function unprovenPathsSummary(state: PathsState, projects: Array<{ root: string; name: string }>): UnprovenPathsRepo[] {
  const out: UnprovenPathsRepo[] = [];
  for (const p of projects) {
    const e = state.projects[canon(p.root)];
    if (!e) continue;
    const base = new Set(e.baseline ?? []);
    const seen = new Set(Object.keys(e.firstSeen ?? {}));
    const keys = (e.lastDead ?? []).filter((k) => !base.has(k) && !seen.has(k));
    if (keys.length > 0) out.push({ root: p.root, name: p.name, unproven: keys.length, sample: keys.slice(0, 3) });
  }
  return out.sort((a, b) => b.unproven - a.unproven || a.name.localeCompare(b.name));
}

export interface DeadPathAt {
  /** repo-relative path of the FILE containing the dead string */
  file: string;
  line: number;
  /** the string itself (lowercased key — enough for the reader to recognise, the exact line is still in the CLI) */
  text: string;
}
/**
 * "Which files of this repo carry a NEWLY DEAD path" — reads the sweep's state DIRECTLY, **0 scans**.
 *
 * Consumer: the graph's node state layer (`plan/13 §4c`). Uses the SAME `newlyDead` set the
 * rail chip and the Projects card badge use, so the three surfaces never state three different numbers.
 * Older state (no `where`) ⇒ returns empty: the graph colours nothing, does not throw (constitution article 9).
 */
export function deadPathsByFile(state: PathsState, root: string): Map<string, DeadPathAt[]> {
  const out = new Map<string, DeadPathAt[]>();
  const e = state.projects[canon(root)];
  if (!e || !e.where) return out;
  for (const [key, at] of Object.entries(e.where)) {
    if (!at || !at.file) continue;
    const list = out.get(at.file) ?? [];
    list.push({ file: at.file, line: at.line ?? 0, text: key });
    out.set(at.file, list);
  }
  return out;
}

/** Run the check and diff it against the stored baseline for this project. `stateFile` is injectable so
 *  tests never touch the real data dir. `resetBaseline` re-takes the baseline from today's dead set. */
export function monitorPaths(ctx: Context, opts: { stateFile?: string; resetBaseline?: boolean } = {}): MonitoredReport {
  const report = pathsCheck(ctx);
  const file = opts.stateFile ?? pathsStateFile();
  const state = loadPathsState(file);
  // Self-cleaning: a project whose root is gone from this disk (unlinked repo, a test fixture's temp dir)
  // must not linger in derived state forever — and `data/` is `protected`, so nobody should have to
  // delete the file by hand to tidy it.
  for (const k of Object.keys(state.projects)) if (!existsSync(k)) delete state.projects[k];
  const key = canon(report.root);
  const now = new Date().toISOString();
  const deadKeys = new Set(report.dead.map(hitKey));
  let entry = state.projects[key];
  let baselined = false;
  if (!entry || opts.resetBaseline) {
    entry = { baselineAt: now, baseline: [...deadKeys], lastAt: now, lastDead: [...deadKeys], firstSeen: {} };
    baselined = true;
  }
  const base = new Set(entry.baseline);
  // NEWLY DEAD = dead now ∧ not legacy ∧ **has evidence of once being alive**. The third clause is a 2026-09-17 change
  // (user settled: *"the point is it must report everything right, it can't be wrong"*): the old definition "dead and not in the
  // baseline" called EVERY newly written string that did not resolve rot — including `Table.Column` notation, paths to
  // other repos, files on a network share. Measured on 3 repos: 23/37 "newly dead" had never been a path in that repo.
  // Two evidence sources, both deterministic: ① the previous scan saw it ALIVE (`alive`) · ② git records it as
  // deleted/renamed (including a file under that folder). Neither ⇒ it still sits in the `dead` basket for the reader,
  // but must NOT change colour — "not verified means not yet a fact".
  const aliveEver = new Set(entry.alive ?? []);
  const deleted = report.dead.length ? gitDeletedEver(report.root) : new Set<string>();
  const provenAlive = (h: PathHit): boolean => {
    if (aliveEver.has(hitKey(h))) return true;
    for (const rel of h.rels ?? []) {
      const r = rel.toLowerCase().replace(/\/+$/, "");
      if (deleted.has(r)) return true;
      for (const d of deleted) if (d.startsWith(r + "/")) return true; // a file under that folder once existed
    }
    return false;
  };
  const newlyDead = report.dead.filter((h) => !base.has(hitKey(h)) && provenAlive(h));
  const firstSeen: Record<string, string> = {};
  const where: Record<string, { file: string; line: number }> = {};
  for (const h of newlyDead) {
    const k = hitKey(h);
    firstSeen[k] = entry.firstSeen[k] ?? now; // keep the first date; drop keys that resolved
    // The FIRST meeting in the scan wins (`report.dead` keeps the file walk order ⇒ deterministic).
    if (!where[k]) where[k] = { file: h.file, line: h.line };
  }
  entry.firstSeen = firstSeen;
  entry.where = where;
  // Evidence is ADD only: a string once alive is forever "once alive" — that is exactly what lets it become
  // NEWLY DEAD in a later scan. Cutting it when it dies erases your own evidence.
  for (const k of report.alive ?? []) aliveEver.add(k);
  entry.alive = [...aliveEver].sort();
  entry.lastAt = now;
  entry.lastDead = [...deadKeys];
  state.projects[key] = entry;
  try {
    writeJsonAtomic(file, state);
  } catch {
    /* cannot persist → still return today's verdict; next run re-baselines (fail-open) */
  }
  return { ...report, monitor: { newlyDead, baselineAt: entry.baselineAt, baselined } };
}

/** Monitor + proposals in one go, for the dialog (newly dead only) and the CLI (`--all` = every dead hit). */
export function pathsFixProposals(ctx: Context, opts: { newlyOnly?: boolean; stateFile?: string } = {}): MonitoredReport & { proposals: PathFixProposal[] } {
  const rep = monitorPaths(ctx, { stateFile: opts.stateFile });
  const hits = opts.newlyOnly === false ? rep.dead : rep.monitor.newlyDead;
  return { ...rep, proposals: proposeFixes(hits, rep.files ?? [], ctx.config.pathCheck?.exclude ?? DEFAULT_EXCLUDE) };
}

export function monitorSummary(r: MonitoredReport): string {
  const since = r.monitor.baselineAt ? r.monitor.baselineAt.slice(0, 10) : "?";
  return r.monitor.baselined
    ? `baseline written today · ${r.dead.length} legacy dead · scanned ${r.scanned.files} files`
    : `${r.monitor.newlyDead.length} newly dead since ${since} · ${r.dead.length} dead total · scanned ${r.scanned.files} files`;
}
