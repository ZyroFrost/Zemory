// Runs the test suite IN TWO GROUPS to pin the RAM peak — instead of one `node --test --test-concurrency=4` command.
//
// Why (measured 2026-08-27): each test file that LOADS AN ONNX MODEL is a separate worker holding ~0.8–1.7 GB
// (two files in parallel measured a peak of 1,677 MB). With 4 workers and 6 model-loading files, they can
// overlap ⇒ 4–6 GB; add the daemon + embed child ~4 GB and the IDE ~4 GB and a 16 GB machine OVERFLOWS — the gate has
// crashed the agent session TWICE in one day, taking down sessions in other repos on the same machine.
//
// How: the LIGHT group (every other file) runs 4 workers as before; the HEAVY group (the HEAVY list below)
// runs 1 worker ⇒ the heavy group's peak ≤ one model. The list is EXPLICIT and has a guard gate
// (`test-partition.test.mjs`): a file importing the embed/rerank layer that is not in HEAVY ⇒ red,
// so the grouping does not silently drift when someone adds a new test.
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { spawn } from "node:child_process";
import os from "node:os";
// The list + worker counts + heavy group env live in a SEPARATE module (no side effects) so the partition gate can import it.
import { HEAVY, HEAVY_CONCURRENCY, LIGHT_CONCURRENCY, HEAVY_ENV, TIMED } from "./test-groups.mjs";

const DIR = "backend/test";

// LOW PRIORITY for OURSELVES before spawning children — the `node --test` children inherit it, no chasing each pid.
// User settled 2026-08-27: the gate must yield CPU to the user and other agent sessions on the same machine, slower is fine.
// The hard RAM CEILING for the whole tree lives in `gate-cage.ps1` (Job Object, Windows) — this script does not cage itself.
try {
  os.setPriority(process.pid, os.constants.priority.PRIORITY_BELOW_NORMAL);
} catch {
  /* no permission to change priority — still runs, just does not yield */
}

// One parent folder for every temp folder a test makes (measured 2026-10-16 on a work laptop: ~800 `z*` folders a day left
// in %TEMP%, 33 GB). 61 test files call mkdtemp straight, many with no cleanup; rather than trust each, every child of this
// run gets TEMP/TMP/TMPDIR pointed at `<tmp>/zemory-test/run-*`, removed when the run ends. A run killed halfway leaves its
// folder behind, so each run first sweeps run folders older than SWEEP_AGE_MS (a parallel run is never that old).
// The system TEMP in its LONG form: on a Windows profile with a long user name os.tmpdir() is an 8.3 short path
// (`C:\Users\HUY~1.NGU\…`) and every test that writes a path and reads it back went red (measured 2026-10-29: 9 files; the long
// form, 22/22 green). Inside the repo, in its temp slot data/tmp/ (Data_099_Tmp, user 02/11: a test's temp folder belongs to the
// repo, not to the machine's C:): the climb that finds "the project" stops at the run folder (ZEMORY_PROJECT_CEILING, and
// GIT_CEILING_DIRECTORIES for git) - without both a fixture took this repo's marker (measured 2026-10-29: 31 of 61 paths-* red).
const TEMP_BASE = join(dirname(dirname(dirname(fileURLToPath(import.meta.url)))), "data", "tmp", "zemory-test");
const SWEEP_AGE_MS = 6 * 60 * 60 * 1000;
mkdirSync(TEMP_BASE, { recursive: true });
for (const name of readdirSync(TEMP_BASE)) {
  const p = join(TEMP_BASE, name);
  try {
    if (Date.now() - statSync(p).mtimeMs > SWEEP_AGE_MS) rmSync(p, { recursive: true, force: true });
  } catch {
    /* in use or already gone — the next run sweeps it */
  }
}
const RUN_TEMP = mkdtempSync(join(TEMP_BASE, "run-"));
for (const k of ["TEMP", "TMP", "TMPDIR"]) process.env[k] = RUN_TEMP;
process.env.ZEMORY_PROJECT_CEILING = RUN_TEMP;
process.env.GIT_CEILING_DIRECTORIES = RUN_TEMP;
function removeRunTemp() {
  try {
    rmSync(RUN_TEMP, { recursive: true, force: true, maxRetries: 3, retryDelay: 200 });
    // the parent goes too once no other run is using it: nothing of the tests stays in %TEMP%
    if (readdirSync(TEMP_BASE).length === 0) rmSync(TEMP_BASE, { recursive: true, force: true });
  } catch (e) {
    console.error(`[test] could not remove ${RUN_TEMP}: ${e instanceof Error ? e.message : e} — the next run sweeps it`);
  }
}
process.on("SIGINT", () => {
  removeRunTemp();
  process.exit(130);
});

function run(label, files, concurrency, extraEnv = {}) {
  if (!files.length) return Promise.resolve(0);
  const envNote = Object.keys(extraEnv).length ? " · env " + Object.entries(extraEnv).map(([k, v]) => `${k}=${v}`).join(" ") : "";
  console.log(`\n[test] ${label}: ${files.length} file · concurrency ${concurrency}${envNote}`);
  return new Promise((resolve) => {
    const c = spawn(
      process.execPath,
      // a test that hangs fails by name after 5 min instead of holding the whole run (01/12: three runs stood still 12-20 min
      // with no name while other sessions loaded the machine)
      ["--test", `--test-concurrency=${concurrency}`, "--test-timeout=300000", ...files.map((f) => join(DIR, f))],
      { stdio: "inherit", env: { ...process.env, ...extraEnv } },
    );
    c.on("exit", (code) => resolve(code ?? 1));
    c.on("error", (e) => {
      console.error(`[test] ${label}: could not start - ${e instanceof Error ? e.message : e}`);
      resolve(1);
    });
  });
}

/**
 * Names of the top-level `test("…")` in a file — to run EACH CASE IN ITS OWN PROCESS.
 * Why (measured 2026-08-27): the RAM of the model-loading group accumulates ACROSS cases in the same process —
 * the whole `vectors.test` file 6.1 GB (q8 still over 4 GB, turning the arena off is even worse: 12 GB), but the heaviest
 * case run alone is only 3.3 GB. The process boundary is the RAM boundary. Price: reloading the model for each case
 * (~8 s) — exactly the "slower" trade-off the user settled.
 */
function testNames(file) {
  const src = readFileSync(join(DIR, file), "utf8");
  return [...src.matchAll(/^test\(\s*"((?:[^"\\]|\\.)*)"/gmu)].map((m) => m[1].replace(/\\"/g, '"'));
}
const escapeRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

async function runHeavyIsolated(files, extraEnv) {
  let bad = 0;
  for (const f of files) {
    const names = testNames(f);
    // SELF-CHECK of the split: the number of names must equal the number of top-level `test(` and have no duplicates — one missing name is one
    // case SILENTLY skipped (the gate stays green without inspecting it). Mismatch ⇒ run the whole file in ONE process and SAY SO.
    const declared = (readFileSync(join(DIR, f), "utf8").match(/^test\(/gmu) ?? []).length;
    const unique = new Set(names).size;
    if (!names.length || names.length !== declared || unique !== names.length) {
      console.log(`\n[test] ${f}: ${unique}/${declared} case names split out - the whole file runs in ONE process (no RAM isolation)`);
      bad |= await run(f, [f], 1, extraEnv);
      continue;
    }
    console.log(`\n[test] ${f}: ${names.length} cases, one process each`);
    for (const name of names) {
      const code = await new Promise((resolve) => {
        const c = spawn(
          process.execPath,
          ["--test", `--test-name-pattern=^${escapeRe(name)}$`, join(DIR, f)],
          { stdio: "inherit", env: { ...process.env, ...extraEnv } },
        );
        c.on("exit", (code) => resolve(code ?? 1));
        c.on("error", () => resolve(1));
      });
      bad |= code;
    }
  }
  return bad ? 1 : 0;
}

// The gate's tests live on the development machine only (kept out of the public repo, user 2026-10-23): a clone without
// them builds, type-checks, lints and validates, and says plainly that the tests did not run here.
if (!existsSync(DIR)) {
  console.log(`[test] ${DIR} is not in this clone - the gate's tests live on the development machine; nothing to run here.`);
  process.exit(0);
}
const all = readdirSync(DIR).filter((f) => f.endsWith(".test.mjs")).sort();
const heavySet = new Set(HEAVY);
const timedSet = new Set(TIMED);
const missing = [...HEAVY, ...TIMED].filter((f) => !all.includes(f));
if (missing.length) {
  console.error(`[test] the HEAVY or TIMED list names a file that does not exist: ${missing.join(", ")}`);
  removeRunTemp();
  process.exit(1);
}
const light = all.filter((f) => !heavySet.has(f) && !timedSet.has(f));
const timed = all.filter((f) => timedSet.has(f));
const heavy = all.filter((f) => heavySet.has(f));

// Light group first (fast, red early), heavy group after. The exit code is the OR of the two groups — no swallowing errors.
const a = await run("light group", light, LIGHT_CONCURRENCY);
// Files that measure time: alone, one after the other (test-groups.mjs › TIMED).
const c = await run("timed group", timed, 1);
// Model-loading group: SEQUENTIAL (HEAVY_CONCURRENCY = 1) and one process per case — see `runHeavyIsolated`.
const b = HEAVY_CONCURRENCY === 1 ? await runHeavyIsolated(heavy, HEAVY_ENV) : await run("model-loading group", heavy, HEAVY_CONCURRENCY, HEAVY_ENV);
removeRunTemp();
process.exit(a || b || c ? 1 : 0);
