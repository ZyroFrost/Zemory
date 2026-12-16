import { existsSync } from "node:fs";
import { dirname, join } from "node:path";

/**
 * ONE single source for the question "how to call npm". The answer used to be copied in TWO places
 * (`commands/selfupdate.ts` and `ui.ts`) and both were wrong in exactly the same way — exactly the kind of failure that audit
 * face ③ calls a DUPLICATE SOURCE: the same fact in two places is sure to drift, and here it
 * drifted in the worst direction, being broken together.
 *
 * Why not call `npm.cmd` directly: since Node 20.12 (fix for CVE-2024-27980), `execFile`/`spawn` of a
 * `.cmd` file WITHOUT `shell: true` is refused outright with **EINVAL**. Measured 2026-09-18 on Node v24.19.0:
 *   execFileSync("npm.cmd", ["--version"])                  -> EINVAL  spawnSync npm.cmd EINVAL
 *   execFileSync("npm.cmd", ["--version"], { shell: true }) -> 11.17.0
 * That is exactly why the "Update now" button died silently on Windows.
 *
 * Priority order — THE NO-SHELL PATH FIRST:
 *  ① `node <npm-cli.js>` — npm is JavaScript, so running it with the very `node` that is running is the
 *     most direct path: no `.cmd`, no shell, no worry about joining argument strings.
 *  ② `npm.cmd` + `shell: true` — only when ① is not found (an unusual Node build, nvm/scoop laid out differently).
 *     Our arguments are dead constants (`install` · `run build` · `link`), nothing from the user
 *     gets in, so Node's "shell joins strings without escaping" warning is not a hole here.
 *
 * ⚠ Do not replace with `require.resolve("npm/bin/npm-cli.js")`: npm is NOT a dependency of this
 * repo, so that call throws MODULE_NOT_FOUND (measured 2026-09-18). It must be probed next to `node.exe` itself.
 */
export interface NpmInvocation {
  cmd: string;
  args: string[];
  shell: boolean;
  /** Which path was chosen — so the log says it plainly, no guessing when someone else's machine breaks. */
  via: "node-cli" | "shell-cmd" | "posix";
}

/** Path to the `npm-cli.js` shipped with the running Node build, or null if the layout is unusual. */
export function npmCliScript(): string | null {
  const base = dirname(process.execPath);
  const candidates = [
    join(base, "node_modules", "npm", "bin", "npm-cli.js"),
    join(base, "..", "lib", "node_modules", "npm", "bin", "npm-cli.js"),
  ];
  return candidates.find((c) => existsSync(c)) ?? null;
}

/**
 * A PURE decision, every input passed by hand. Split out because the gate must check ALL THREE branches on any
 * machine: the test machine always has `npm-cli.js` so the `.cmd` fallback branch is never walked,
 * and a branch that cannot be walked is a branch no one guards — exactly the measured case: a mutation removing `shell`
 * from that branch SURVIVED the gate.
 */
export function npmInvocationFor(platform: string, cliScript: string | null, args: string[], nodeExe: string): NpmInvocation {
  if (platform !== "win32") return { cmd: "npm", args, shell: false, via: "posix" };
  if (cliScript) return { cmd: nodeExe, args: [cliScript, ...args], shell: false, via: "node-cli" };
  return { cmd: "npm.cmd", args, shell: true, via: "shell-cmd" };
}

/** A safe way to call npm on the running platform. NEVER returns `.cmd` without `shell`. */
export function npmInvocation(args: string[]): NpmInvocation {
  return npmInvocationFor(process.platform, npmCliScript(), args, process.execPath);
}
