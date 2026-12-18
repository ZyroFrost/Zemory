// The machine's repo list (`<_ConfigVault>/claude-code/repos.md`): one `cd /d "<root>" && claude` line per repo, grouped by kind.
// Skill `session-launch` opens sessions from it, so a repo missing there cannot be handed work. It was built by hand on 11/11 and
// fell behind (18/12: Repo_Check missing). `zemory init` now adds the repo it sets up, and `zemory doctor` reds a repo of the
// registry that the list lacks.
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { currentMemoryDir } from "./memory/db.js";
import { rememberProject } from "./projects.js";

/** After `zemory init`: a repo that now carries its marker enters the daemon's registry (measured and synced) and the machine
 *  list (opened by session-launch). Findings leave exit 1, the repo is still set up - so the marker decides, not the code. */
export function registerNewRepo(root: string): void {
  if (!existsSync(join(root, "docs", ".harness.json"))) return;
  rememberProject(root);
  if (addToRepoList(root)) console.log(`  ✔ added to the machine repo list: ${repoListFile()}`);
}

/** `zemory doctor`: one line on the machine list; a repo it lacks is red (exit 1). */
export function doctorRepoList(root: string): void {
  const miss = missingFromRepoList([root]);
  if (!miss) return;
  if (!miss.length) { console.log(`  repo list: ✓ ${repoListFile()}`); return; }
  console.log(`  repo list: ✗ not in ${repoListFile()} - skill session-launch cannot open a session here`);
  console.log(`      → \`zemory init\` adds a new repo; for this one add \`cd /d "${root}" && claude\` to its group`);
  process.exitCode = 1;
}

/** zemory's data dir is `<_ConfigVault>/zemory/data`; the list sits at `<_ConfigVault>/claude-code/repos.md`. */
export function repoListFile(): string {
  const o = process.env.ZEMORY_REPO_LIST;
  if (o && o.trim()) return o.trim();
  return join(dirname(dirname(currentMemoryDir())), "claude-code", "repos.md");
}

const norm = (p: string): string => p.replace(/\//g, "\\").replace(/\\+$/, "").toLowerCase();

/** The repo roots the list names. */
export function listedRoots(text: string): Set<string> {
  const out = new Set<string>();
  for (const m of text.matchAll(/cd \/d "([^"]+)"/g)) out.add(norm(m[1]));
  return out;
}

/** The heading a repo goes under, by its path. */
export function groupOf(root: string): string {
  const p = norm(root);
  if (p.includes("\\company\\sasin\\_project\\erp\\")) return "## Sasin — ERP app";
  if (p.includes("\\company\\sasin\\_project\\web\\")) return "## Sasin — Web";
  if (p.includes("\\company\\sasin\\_project\\")) return "## Sasin — dự án khác";
  if (p.includes("\\company\\sasin\\_db_")) return "## Sasin — DB";
  if (p.includes("\\company\\sasin\\dept_")) return "## Sasin — phòng ban";
  if (p.includes("\\workspace\\personal\\")) return "## Cá nhân";
  if (p.includes("\\workspace\\external\\")) return "## Bên ngoài";
  return "## Khác";
}

/** Pure: the list with `root` added at the end of its group's code block (a new group before the closing note). */
export function withRepo(text: string, root: string): string {
  if (listedRoots(text).has(norm(root))) return text;
  const line = `cd /d "${root.replace(/\//g, "\\")}" && claude`;
  const lines = text.split(/\r?\n/);
  const head = groupOf(root);
  const at = lines.findIndex((l) => l.trim() === head);
  if (at >= 0) {
    const open = lines.findIndex((l, i) => i > at && l.trim().startsWith("```"));
    const close = open >= 0 ? lines.findIndex((l, i) => i > open && l.trim() === "```") : -1;
    if (close > 0) { lines.splice(close, 0, line); return lines.join("\n"); }
  }
  const note = lines.findIndex((l) => /^Danh sách dựng/.test(l));
  const block = [head, "", "```", line, "```", ""];
  if (note >= 0) lines.splice(note, 0, ...block); else lines.push("", ...block);
  return lines.join("\n");
}

/** Add one repo to the machine's list; false when there is no list or the repo is already in it. */
export function addToRepoList(root: string): boolean {
  const f = repoListFile();
  if (!existsSync(f)) return false;
  const text = readFileSync(f, "utf8");
  const next = withRepo(text, root);
  if (next === text) return false;
  writeFileSync(f, next);
  return true;
}

/** The roots among `roots` the list does not name; null when the machine has no list. */
export function missingFromRepoList(roots: string[]): string[] | null {
  const f = repoListFile();
  if (!existsSync(f)) return null;
  const have = listedRoots(readFileSync(f, "utf8"));
  return roots.filter((r) => !have.has(norm(r)));
}
