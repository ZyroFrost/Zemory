// The gate of the number (Skill_App_Release §2): a build that goes into the running app, and a commit that carries code, need a number no older code
// has. The push guard alone let 15 builds in under 5.0.0 (28-29/12): nothing was pushed, so it never ran. Two doors ask here: build-dist.mjs
// before it touches dist/, from where the app is started, and the commit (`repoGates` in docs/.harness.json).
//   node backend/scripts/version-gate.mjs [--commit]     exit 1 and the reason when the number has to be raised first
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const SHIPS = ["backend", "frontend", ":!backend/test", ":!backend/scripts", ":!*.md"]; // tests, build scripts and words are no part of the app
const number = (text) => { try { return String(JSON.parse(text).version || ""); } catch { return ""; } };

/** Why the code at `root` may not go out under its number, "" when it may. `commit`: what is staged is judged, else the whole tree. Not judged: a linked
 *  worktree (a law branch gets its number on main), a tree with nothing of its own (a machine that updates itself, CI), a copy without git. */
export function staleNumber(root, { commit = false } = {}) {
  const git = (...a) => execFileSync("git", ["-C", root, ...a], { encoding: "utf8", windowsHide: true, stdio: ["ignore", "pipe", "ignore"], timeout: 20_000 }).trim();
  const own = () => { try { git("merge-base", "--is-ancestor", "HEAD", "@{u}"); return !!git("status", "--porcelain", "--", ...SHIPS); } catch { return true; } };
  try {
    if (resolve(root, git("rev-parse", "--git-dir")) !== resolve(root, git("rev-parse", "--git-common-dir"))) return "";
    const now = number(readFileSync(join(root, "package.json"), "utf8"));
    if (!now || now !== number(git("show", "HEAD:package.json"))) return ""; // raised together with this code
    const set = git("log", "-1", "--format=%H", "-G", '^ *"version": "', "--", "package.json");
    const files = (commit ? git("diff", "--cached", "--name-only", "--", ...SHIPS) : [git("diff", "--name-only", set, "--", ...SHIPS), git("ls-files", "-o", "--exclude-standard", "--", ...SHIPS)].join("\n")).split("\n").filter(Boolean);
    if (!files.length || !own()) return "";
    return `version ${now} already names other code (set in ${set.slice(0, 9)}); ${files.length} file(s) that ship changed since, such as ${files[0]}. Raise "version" in package.json first: a new feature = the middle number, a fix or a change of the look = the last one (skill app-release §2). It goes in with the last commit of the batch.`;
  } catch { return ""; }
}

if (process.argv[1] && resolve(process.argv[1]).toLowerCase() === fileURLToPath(import.meta.url).toLowerCase()) {
  const why = staleNumber(fileURLToPath(new URL("../..", import.meta.url)), { commit: process.argv.includes("--commit") });
  if (why) { console.error(`version gate: ${why}`); process.exitCode = 1; }
}
