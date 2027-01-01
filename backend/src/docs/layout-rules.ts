// Duties of the layout slots that the plain slot match (layout.ts) cannot see: what a folder holds, how it is named inside,
// where a secret may never sit. Rule_Gate_73 v6 (16/12): every duty a machine can see has its check, named by its code in the
// slot's ## Check. Pure reads of the tree; layout.ts calls layoutRuleFindings once per level it checks.
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { dirname, join, relative } from "node:path";

export type RuleCheck = "study-unmatched" | "glossary-shape" | "template-name" | "memories-event" | "secret-synced" | "manager-count";
export interface RuleFinding { level: "blocking" | "advice"; check: RuleCheck; path: string; fix: string }

const SPLIT_MARK = "_README.md";
const dirs = (p: string): string[] => {
  try { return readdirSync(p, { withFileTypes: true }).filter((e) => e.isDirectory()).map((e) => e.name); } catch { return []; }
};
const block = (check: RuleCheck, path: string, fix: string): RuleFinding => ({ level: "blocking", check, path, fix });

/**
 * Step 1 of Personal_145: a study project belongs to a subject the owner studies or studied. Every
 * `Workspace\Personal\StudyProjects\School\<School>\<Subject>\` and `…\Self\<Field>\` either mirrors a folder of `Study\`,
 * or - when no learning material is kept, so no `Study\` folder exists - carries `_README.md` naming the course.
 */
export function unmatchedStudy(root: string): string[] {
  const sp = join(root, "Workspace", "Personal", "StudyProjects");
  if (!existsSync(sp)) return [];
  const matched = (rel: string[]): boolean => existsSync(join(root, "Study", ...rel)) || existsSync(join(sp, ...rel, SPLIT_MARK));
  const out: string[] = [];
  for (const school of dirs(join(sp, "School"))) {
    for (const subject of dirs(join(sp, "School", school))) if (!matched(["School", school, subject])) out.push(join(sp, "School", school, subject));
  }
  for (const field of dirs(join(sp, "Self"))) if (!matched(["Self", field])) out.push(join(sp, "Self", field));
  return out;
}

/** Glossary_156: `_Glossary\` holds `Business\` and `Data\` only, and is a synced folder, never a git repo. */
function glossary(org: string): RuleFinding[] {
  const g = join(org, "_Glossary");
  if (!existsSync(g)) return [];
  const out = dirs(g).filter((d) => !d.startsWith(".") && d !== "Business" && d !== "Data")
    .map((d) => block("glossary-shape", join(g, d), "_Glossary/ holds Business/ and Data/ only (Glossary_156)"));
  if (existsSync(join(g, ".git"))) out.push(block("glossary-shape", g, "_Glossary/ is a folder synced by Syncthing, never a git repo (Glossary_156)"));
  return out;
}

/** Template_157: a `<TOOL>_Template\` inside `_Design\` names its tool in capitals and is never a git repo. */
function templates(org: string): RuleFinding[] {
  const d = join(org, "_Design");
  const out: RuleFinding[] = [];
  for (const n of dirs(d).filter((x) => /_Template$/i.test(x))) {
    if (!/^[A-Z0-9]+_Template$/.test(n)) out.push(block("template-name", join(d, n), "the tool's short name in capitals before _Template: PBI_Template, TBL_Template (Template_157)"));
    if (existsSync(join(d, n, ".git"))) out.push(block("template-name", join(d, n), "a template folder is synced with _Design/, never a git repo (Template_157)"));
  }
  return out;
}

/** Memories_161: a folder that starts with a date is an event: `<YYYY-MM>_<Event>` or `<YYYY-MM-DD>_<Event>`. */
const EVENT = /^\d{4}-\d{2}(-\d{2})?_\S/;
function memories(drive: string): RuleFinding[] {
  const m = join(drive, "Memories");
  const out: RuleFinding[] = [];
  const judge = (p: string, n: string): void => {
    if (/^\d/.test(n) && !EVENT.test(n)) out.push(block("memories-event", join(p, n), "an event folder is <YYYY-MM>_<Event> or <YYYY-MM-DD>_<Event> (Memories_161)"));
  };
  for (const topic of dirs(m)) {
    for (const a of dirs(join(m, topic))) {
      judge(join(m, topic), a);
      if (!/^\d/.test(a)) for (const b of dirs(join(m, topic, a))) judge(join(m, topic, a), b); // a <Who> level, then events
    }
  }
  return out;
}

/** The nearest folder at or above `p`, up to `top` (the tree judged; 16/12: past it a test's temp dir met zemory's own .git), holding `marker`. */
function above(p: string, marker: string, top: string): string | null {
  for (let x = p; ; x = dirname(x)) {
    if (existsSync(join(x, marker))) return x;
    if (x === top || dirname(x) === x) return null;
  }
}

/** Does the `.stignore` of a Syncthing folder leave `rel` out? A line names it, or a folder above it (`(?d)` · `/` · `/**` aside). */
function stIgnored(folder: string, rel: string): boolean {
  let lines: string[];
  try { lines = readFileSync(join(folder, ".stignore"), "utf8").split(/\r?\n/); } catch { return false; }
  const want = rel.replace(/\\/g, "/");
  return lines.some((l) => {
    const p = l.trim().replace(/^(\(\?[di]\))+/, "").replace(/^\/+/, "").replace(/\/\*\*$|\/$/, "");
    return p !== "" && !p.startsWith("!") && !p.startsWith("//") && (want === p || want.startsWith(p + "/"));
  });
}

/** ConfigVault_151 · Documents_152: a vault and `Profile\Secret\` never sit in a git work tree nor in a Syncthing folder that carries them. */
function secrets(root: string, kind: string): RuleFinding[] {
  const spots = kind === "company" ? [join(root, "_ConfigVault")] : kind === "drive" ? [join(root, "_ConfigVault"), join(root, "Documents", "Profile", "Secret")] : [];
  const out: RuleFinding[] = [];
  for (const s of spots.filter((x) => existsSync(x))) {
    const git = above(s, ".git", root);
    if (git) out.push(block("secret-synced", s, `a secret sits inside the git work tree ${git}: never in git (ConfigVault_151)`));
    const st = above(s, ".stfolder", root);
    if (st && !stIgnored(st, relative(st, s))) out.push(block("secret-synced", s, `the Syncthing folder ${st} carries it: list it in its .stignore or move it (ConfigVault_151)`));
  }
  return out;
}

/** WorkspaceManager_171: one organisation, at most one repo assembled from the workspace-manager set. */
function managers(org: string): RuleFinding[] {
  const mine = dirs(org).filter((d) => {
    try { return /WorkspaceManager/.test(String((JSON.parse(readFileSync(join(org, d, "docs", ".harness.json"), "utf8")) as { kit?: unknown }).kit ?? "")); } catch { return false; }
  });
  return mine.length > 1 ? [block("manager-count", org, `one workspace manager per organisation; this one has ${mine.length}: ${mine.join(" · ")} (WorkspaceManager_171)`)] : [];
}

/** The places a slot's header names. One with two ("_ConfigVault/<tool>/ · Workspace/Company/<Org>/_ConfigVault/<tool>/") stands at each of them, and each
 *  is read on its own; asked from an organisation's folder, the one inside an organisation begins there. */
export const slotPlaces = (path: string, kind: string): string[] =>
  [...new Set(path.split(" · ").map((p) => (kind === "company" ? p.trim().replace(/^Workspace\/Company\/[^/]+\//, "") : p.trim())))];

/** The rule checks of one level of the layout. */
export function layoutRuleFindings(root: string, kind: string): RuleFinding[] {
  if (kind === "company") return [...glossary(root), ...templates(root), ...secrets(root, kind), ...managers(root)];
  if (kind === "drive") return [...memories(root), ...secrets(root, kind)];
  return [];
}
