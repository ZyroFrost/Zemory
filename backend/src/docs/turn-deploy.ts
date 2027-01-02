// Rule_Gate_50_Git Do 6 at the end of a turn: a deploy sent a build out, so the reply names its number. The person checks a build by the number they
// see; builds went live turn after turn and no reply named one (29/12). What a deploy is, and which repo it sends out, is the law's own hook's reading.
import { existsSync } from "node:fs";
import { createRequire } from "node:module";
import { join } from "node:path";
import { harnessHome } from "../core/harness-home.js";
import { neverRan } from "./turn-checks.js";
import type { Call } from "./turn-evidence.js";

/** From the folder that holds the repo's harness, `docs` or the one its marker names. */
const HOOK_AT = "agent/01_LAW/_Rule/03_Safety/Rule_Gate_50_Git/hook_number.cjs";

interface NumberHook {
  deployOf: (cmd: string, shell: string, dir: string) => object | null;
  repoOf: (deploy: object) => string;
  lastNumber: (root: string) => { number: string } | null;
}

/** null = no deploy ran this turn, its repo holds no number, or the reply names one · else the block reason. */
export function deployUnnamed(calls: Call[], reply: string, root: string): string | null {
  const ran = calls.filter((c) => /^(?:Bash|PowerShell)$/.test(c.name) && /deploy/i.test(String(c.input.command ?? "")) && !neverRan(c));
  if (!root || !ran.length || /\b\d+\.\d+\.\d+\b/.test(reply)) return null;
  const at = join(root, harnessHome(root), HOOK_AT);
  if (!existsSync(at)) return null;
  const hook = createRequire(import.meta.url)(at) as NumberHook;
  for (const c of ran) {
    const deploy = hook.deployOf(String(c.input.command), c.name, root), repo = deploy ? hook.repoOf(deploy) : "", last = repo ? hook.lastNumber(repo) : null;
    if (last) {
      return `Rule_Gate_50_Git: this turn ran a deploy of ${repo} and the reply names no version number. The person checks a build by its number: ` +
        `send the reply again with the number that runs (${last.number} in the last commit) and what the server answered (Do 6).`;
    }
  }
  return null;
}
