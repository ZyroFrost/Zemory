// The compile step of `npm run build`: tsc writes into a fresh folder outside the repo, then dist/ is brought up to it file by
// file. dist/ is never empty, so the zemory command every session's hooks run (the global install points at this dist/) keeps
// working while a build runs. Measured 07/12: `npm run clean && tsc` left dist/ without cli.js for minutes per build, and the
// hooks of the other sessions on the machine failed with "Cannot find module ...zemory/dist/cli.js" (one app 23 times,
// three other repos 13, 8 and 8 times in one day) - the memory guard among them, failing open. A compile that fails now leaves
// dist/ as it was; before, clean had already emptied it.
import { spawnSync } from "node:child_process";
import { copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, rmdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { assertNotRunning, retryOnLock } from "./clean.mjs";
import { staleNumber } from "./version-gate.mjs";

/** What tsc makes: only these kinds are ever removed from dist/ as stale. The exe, its stamp and build.json are kept. */
const TSC_KIND = /\.(js|d\.ts)$/i;

const walk = (dir, base = dir, out = []) => {
  for (const e of readdirSync(dir, { withFileTypes: true })) {
    const p = join(dir, e.name);
    if (e.isDirectory()) walk(p, base, out);
    else out.push(relative(base, p).replace(/\\/g, "/"));
  }
  return out;
};
const same = (a, b) => { try { return readFileSync(a).equals(readFileSync(b)); } catch { return false; } };

/** Bring `dist` up to `next`: copy each new or changed file over its old one, then remove the tsc files `next` no longer has
 *  and the folders they leave empty. A file is replaced in place, never removed first. New code under an old number is refused: the app starts from here. */
export function syncDist(next, dist) {
  const why = staleNumber(dirname(resolve(dist)));
  if (why) throw new Error(why);
  const made = walk(next);
  const have = new Set(made);
  let copied = 0, removed = 0;
  for (const rel of made) {
    const to = join(dist, rel);
    if (same(join(next, rel), to)) continue;
    mkdirSync(dirname(to), { recursive: true });
    copyFileSync(join(next, rel), to);
    copied++;
  }
  for (const rel of existsSync(dist) ? walk(dist) : []) {
    if (have.has(rel) || !TSC_KIND.test(rel)) continue;
    rmSync(join(dist, rel), { force: true });
    removed++;
    for (let d = dirname(join(dist, rel)); resolve(d) !== resolve(dist); d = dirname(d)) {
      try { if (readdirSync(d).length) break; rmdirSync(d); } catch { break; }
    }
  }
  return { copied, removed };
}

function main() {
  const root = fileURLToPath(new URL("../..", import.meta.url));
  const dist = join(root, "dist"), stale = staleNumber(root);
  if (stale) { console.error(`build-dist: ${stale}`); process.exit(1); }
  // the same refusal as clean: a daemon running from dist/zemory.exe holds it, and the exe step after this would fail
  retryOnLock(() => assertNotRunning(join(dist, "zemory.exe")));
  const next = join(tmpdir(), `zemory-dist-next-${process.pid}`);
  rmSync(next, { recursive: true, force: true });
  const r = spawnSync(process.execPath, [join(root, "node_modules", "typescript", "bin", "tsc"), "-p", root, "--outDir", next], { stdio: "inherit" });
  if (r.status !== 0) {
    rmSync(next, { recursive: true, force: true });
    console.error("build-dist: tsc failed - dist/ is left as it was");
    process.exit(r.status ?? 1);
  }
  const { copied, removed } = syncDist(next, dist);
  rmSync(next, { recursive: true, force: true });
  console.log(`build-dist: ${copied} file(s) brought into dist/, ${removed} stale removed`);
}

const isMain = (p) => !!p && resolve(p).toLowerCase() === fileURLToPath(import.meta.url).toLowerCase();
if (isMain(process.argv[1])) main();
