/**
 * plan/46 §4 — what a machine proves about a change of the laws before a reviewer is paid for it: it compiles, every law still stops and
 * passes its own examples, the tests of the guard, the laws and the sets hold, and what the guard would have done to the calls agents really
 * made. All of it in the worktree of the change; the main checkout is only read.
 */
import { spawn } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync } from "node:fs";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { nodeExe } from "../../util/runtime.js";
import { replayCalls } from "./replay.js";
import { inScope, partName } from "./scope.js";
import { TESTS } from "./worktree.js";

/** `failed` = why it goes back unread; `lines` = what was measured, for the reviewer and the ledger. */
export interface Checked { failed: string[]; lines: string[] }

const AT_ONCE = 5;
/** One test file: the two that build every set take 2.6 and 3.5 min with two at once (25/12). */
const FILE_MS = 900_000;
/** The tests of the store and its laws, and those of the guard: the first run when a law or the guard's code changes, the second only for its code. */
const LAW_TESTS = /^(?:gate|kit|law|own-hooks|rule|sets|skill-gates|store)/;
const GUARD_TESTS = /^(?:act-|claimed|guard|held|hook|layout|person|precommit|read-first|relay|reply|send-guard|session-(?:cl|la|se)|sql-gate|turn|vi-|write)/;

/** How a test names a module: by its path under dist/, the few at the root by their file. */
const moduleName = (f: string): string => { const m = f.slice("backend/src/".length).replace(/\.ts$/, ""); return m.includes("/") ? m : `/${m}.js`; };

/** The test files a change can turn red: the groups above, and any that names a part or a module it touches. */
export function testsFor(dir: string, files: string[]): string[] {
  if (!existsSync(dir)) return [];
  const guard = files.some((f) => /^backend\/src\/(?:docs|modules\/(?:guard|rule-hooks))\//.test(f)), law = guard || files.some((f) => inScope(f) && !f.startsWith("backend/src/")), names = files.filter((f) => inScope(f) || f.startsWith("backend/src/")).map((f) => (f.startsWith("backend/src/") ? moduleName(f) : partName(f)));
  return readdirSync(dir).filter((f) => f.endsWith(".test.mjs") && ((law && LAW_TESTS.test(f)) || (guard && GUARD_TESTS.test(f)) || ((t) => names.some((n) => t.includes(n)))(readFileSync(join(dir, f), "utf8"))));
}

/** Runs Node on a script, hidden, and gives back what it printed. */
export function runNode(args: string[], cwd: string, env: NodeJS.ProcessEnv = process.env, timeout = 300_000): Promise<{ code: number | null; out: string }> {
  return new Promise((done) => {
    const child = spawn(nodeExe(), args, { cwd, env, windowsHide: true, timeout, stdio: ["ignore", "pipe", "pipe"] });
    let out = "";
    const add = (d: Buffer): void => { if (out.length < 4_000_000) out += d.toString("utf8"); };
    child.stdout.on("data", add); child.stderr.on("data", add);
    child.on("error", (e) => done({ code: -1, out: `${out}\n${e.message}` }));
    child.on("close", (code) => done({ code, out }));
  });
}

/** Cut by the time limit, or gone without a word: such a run has shown nothing about the change. */
const silent = (r: { code: number | null; out: string }): boolean => r.code === null || (r.code !== 0 && !r.out.trim());
/** A run that has shown nothing gets one more go. */
async function ask(args: string[], cwd: string): ReturnType<typeof runNode> { const r = await runNode(args, cwd); return silent(r) ? runNode(args, cwd) : r; }

const DEAD = "(the file does not run)";
/**
 * The test files that fail in a checkout, each with its red tests: a file red for one reason before must not hide another one after.
 * One that did not come back green runs again when the others are done, alone, and only that answer counts (25/12: on a busy machine a green
 * file of 103 s was cut after 15 min, then two files with time limits of their own went red beside the others and were green alone in 10 s;
 * a sound change went back both times). `shaky` takes the names of the files that were green only then.
 */
export async function redIn(root: string, cwd: string, files: string[], run = runNode, shaky: string[] = []): Promise<Map<string, string[]>> {
  const red = new Map<string, string[]>(), todo = [...files], again: string[] = [];
  if (!todo.length) return red;
  // the same temp slot and ceilings as backend/scripts/run-tests.mjs, which sweeps what a killed run leaves there
  const base = join(root, "data", "tmp", "zemory-test"), temp = mkdtempSync(join((mkdirSync(base, { recursive: true }), base), "run-"));
  const env = { ...process.env, TEMP: temp, TMP: temp, TMPDIR: temp, ZEMORY_PROJECT_CEILING: temp, GIT_CEILING_DIRECTORIES: temp };
  const one = async (f: string, alone = false): Promise<void> => {
    const r = await run(["--test-reporter=tap", "--test-timeout=300000", join(TESTS, f)], cwd, env, FILE_MS);
    if (r.code !== 0 && !alone) { again.push(f); return; }
    if (r.code === 0) { if (alone) shaky.push(f); return; }
    const names = [...new Set([...r.out.matchAll(/^\s*not ok \d+ - (.+)$/gm)].map((m) => m[1].trim()))];
    red.set(f, names.length ? names : [`${DEAD} ${r.out.trim().slice(-300) || (r.code === null ? `cut after ${FILE_MS / 60_000} min, twice` : "gone without a word, twice")}`]);
  };
  try {
    await Promise.all(Array.from({ length: AT_ONCE }, async () => { for (let f = todo.shift(); f; f = todo.shift()) await one(f); }));
    for (const f of again) await one(f, true);
  } finally {
    try { rmSync(temp, { recursive: true, force: true, maxRetries: 3, retryDelay: 200 }); } catch { /* the next test run sweeps it */ }
  }
  return red;
}

/** The examples of every law and the private words of HS, judged by the code of one checkout over the HS of another. */
async function findings(code: string, store: string): Promise<string[]> {
  const mod = pathToFileURL(join(code, "dist", "docs", "gate-examples.js")).href;
  const r = await ask(["-e", `import(${JSON.stringify(mod)}).then((m)=>{const s=${JSON.stringify(join(store, "docs_template", "_Store"))};console.log("\\u0001"+JSON.stringify([...m.gateExampleFindings(s),...m.storePrivacyFindings(s)]))})`], code);
  try { return JSON.parse(r.out.slice(r.out.lastIndexOf("\u0001") + 1)) as string[]; } catch { return [`the examples could not be run: ${r.out.trim().slice(-300)}`]; }
}

/** The red tests that were not red before, by file. */
export function newlyRed(red: Map<string, string[]>, old: Map<string, string[]>): [string, string[]][] {
  const was = (f: string, n: string): boolean => old.get(f)?.some((o) => o === n || (o.startsWith(DEAD) && n.startsWith(DEAD))) ?? false;
  return [...red].map(([f, names]): [string, string[]] => [f, names.filter((n) => !was(f, n))]).filter(([, names]) => names.length);
}

/** `tests` = the test files the change brings along; git does not hold them. */
export async function machineChecks(root: string, tree: string, files: string[], tests: string[] = []): Promise<Checked> {
  const tsc = await ask([join(root, "node_modules", "typescript", "bin", "tsc"), "-p", tree, "--outDir", join(tree, "dist")], tree);
  if (tsc.code !== 0) return { failed: [`it does not compile:\n${tsc.out.trim().split("\n").slice(0, 8).join("\n")}`], lines: [] };
  const group = [...new Set([...testsFor(join(tree, TESTS), files), ...tests.filter((f) => f.endsWith(".test.mjs") && existsSync(join(tree, TESTS, f)))])];
  const shaky: string[] = [], [examples, red, replay] = await Promise.all([findings(tree, tree), redIn(root, tree, group, runNode, shaky), replayCalls(root, tree, files)]);
  // what was red before the change is not its fault
  const before = examples.length ? new Set(await findings(root, root)) : new Set<string>(), old = red.size ? await redIn(root, root, [...red.keys()].filter((f) => existsSync(join(root, TESTS, f)))) : new Map<string, string[]>();
  const bad = examples.filter((l) => !before.has(l)), broke = newlyRed(red, old);
  return {
    failed: [...bad.map((l) => `an example of a law does the other thing: ${l}`), ...broke.map(([f, names]) => `${TESTS}/${f} is red: ${names.slice(0, 4).join(" · ")}`)],
    lines: [
      `Compiled. The examples of every law: ${bad.length ? `${bad.length} do the other thing` : "each stops and passes what it should"}.`,
      `Tests of what it touches: ${group.length - red.size} of ${group.length} files green${shaky.length ? `; ${shaky.join(", ")} only when run again alone` : ""}${old.size ? `; red before this change too: ${[...old.keys()].join(", ")}` : ""}.`,
      ...replay,
    ],
  };
}
