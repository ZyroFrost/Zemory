/**
 * plan/46 §4 — a change of the guard is judged on the calls agents really made: each hook the change touches runs over the newest calls in
 * the transcripts of this machine, as it was and as it would be, and what it now stops more or lets through more is counted, with examples.
 * Nothing is written while it runs: a hook that keeps a note per session would change the next answer, and spend a flag of the person.
 */
import cp, { spawn } from "node:child_process";
import fs, { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { homedir, tmpdir } from "node:os";
import { basename, dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { projectCeilings } from "../../core/config.js";
import { nodeExe } from "../../util/runtime.js";

const CALLS = 6000;
/** Of one session at most: the newest sessions alone would show one repo and one kind of work. */
const PER_SESSION = 400;
const WORKERS = 3;
const LAWS = "docs_template/_Store/01_LAW/_Rule";
const POLICY = "docs/agent/01_LAW/_Rule/Rule_Gate_55_ZemoryHookGuard/policy.json";

interface Call { tool: string; input: Record<string, unknown>; root: string }
/** One hook file of a law: `before` "" = the law is new. */
interface Pair { law: string; before: string; after: string }
interface Tally { more: string[]; less: string[]; stops: number }

/** The hook files of the laws that differ between the main branch and the change. */
export function changedHooks(root: string, tree: string, files: string[]): Pair[] {
  return files.filter((f) => f.startsWith(`${LAWS}/`) && /\/hook[\w-]*\.cjs$/.test(f) && !/_test\.cjs$/.test(f) && existsSync(join(tree, f)))
    .map((f) => ({ law: `${basename(dirname(f))}/${basename(f)}`, before: existsSync(join(root, f)) ? join(root, f) : "", after: join(tree, f) }));
}

/** The newest calls of the sessions of this machine, each with the repo it was made in (one with a guard of its own). */
export function recentCalls(max = CALLS, projects = join(process.env.CLAUDE_CONFIG_DIR || join(homedir(), ".claude"), "projects")): Call[] {
  const out: Call[] = [], roots = new Map<string, string>(), stop = projectCeilings();
  const rootOf = (cwd: string): string => {
    if (!roots.has(cwd)) { let d = cwd; while (d !== dirname(d) && !stop.has(dirname(d).toLowerCase()) && !existsSync(join(d, POLICY))) d = dirname(d); roots.set(cwd, existsSync(join(d, POLICY)) ? d : ""); }
    return roots.get(cwd)!;
  };
  const files = !existsSync(projects) ? [] : readdirSync(projects).flatMap((d) => { try { return readdirSync(join(projects, d)).filter((f) => f.endsWith(".jsonl")).map((f) => join(projects, d, f)); } catch { return []; } });
  for (const f of files.map((p) => ({ p, at: statSync(p).mtimeMs })).sort((a, b) => b.at - a.at)) {
    const lines = readFileSync(f.p, "utf8").split("\n").filter((l) => l.includes('"type":"tool_use"'));
    let left = PER_SESSION;
    for (const l of lines.reverse()) {
      if (left <= 0) break;
      let o: { cwd?: string; message?: { content?: unknown } };
      try { o = JSON.parse(l); } catch { continue; }
      const root = o.cwd ? rootOf(o.cwd) : "";
      if (root && Array.isArray(o.message?.content)) for (const b of o.message.content) if (b?.type === "tool_use" && b.input) { out.push({ tool: b.name, input: b.input, root }); left--; }
      if (out.length >= max) return out;
    }
  }
  return out;
}

const textOf = (c: Call): string => `${c.tool} ${String(c.input.command ?? c.input.file_path ?? JSON.stringify(c.input))}`.replace(/\s+/g, " ").slice(0, 200);

/** Node itself lets the worker read and never write (a hook of a change nobody approved yet runs there); the flag had another name before Node 23. */
const SHUT = [process.allowedNodeEnvironmentFlags.has("--permission") ? "--permission" : "--experimental-permission", "--allow-fs-read=*", "--allow-child-process"];
const WRITES = ["writeFile", "appendFile", "unlink", "rm", "rmdir", "mkdir", "rename", "copyFile", "cp", "utimes"];
/** What git may be asked: its answers, never a change. */
const ASKS = /^(?:rev-parse|status|diff|diff-index|diff-tree|show|log|ls-files|ls-tree|cat-file|merge-base|rev-list|check-ignore|check-attr|for-each-ref|describe|name-rev|blame|grep)$/;
const ASKS_WITH: Record<string, RegExp> = { branch: /^--(?:show-current|list|contains)/, config: /^--get/, remote: /^(?:-v|get-url)$/, worktree: /^list$/, "symbolic-ref": /^(?:-q|--short|--quiet)$/ };
export function asksOnly(args: string[]): boolean {
  let i = 0;
  while (args[i]?.startsWith("-")) i += /^-[Cc]$/.test(args[i]) ? 2 : 1;
  const verb = args[i] ?? "";
  return ASKS.test(verb) || (ASKS_WITH[verb]?.test(args[i + 1] ?? "") ?? false);
}

/** The worker: a write is answered as if it were done and reaches no disk, and only git is asked, once per question. */
function tally(pairs: Pair[], calls: Call[]): Tally[] {
  const quiet = (): undefined => undefined, disk = fs as unknown as Record<string, unknown>, later = fs.promises as unknown as Record<string, unknown>, proc = cp as unknown as Record<string, unknown>;
  for (const k of WRITES) { disk[k] = disk[`${k}Sync`] = quiet; later[k] = () => Promise.resolve(); }
  process.on("unhandledRejection", quiet); process.on("uncaughtException", quiet); // a write no stub knows is refused by Node; that is no answer of the hook
  const seen = new Map<string, unknown>();
  for (const k of ["execFileSync", "spawnSync"]) {
    const real = proc[k] as (...a: unknown[]) => unknown;
    proc[k] = (cmd: string, args: string[] = [], o: { cwd?: string } = {}): unknown => {
      if (!/(^|[\\/])git(\.exe)?$/i.test(cmd) || !Array.isArray(args) || !asksOnly(args)) throw new Error("only a question to git is answered in a replay");
      const key = JSON.stringify([k, args, o?.cwd]);
      if (!seen.has(key)) { try { seen.set(key, real(cmd, args, o)); } catch (e) { seen.set(key, e); } }
      const got = seen.get(key);
      if (got instanceof Error) throw got;
      return got;
    };
  }
  for (const k of ["spawn", "exec", "execSync", "execFile", "fork"]) proc[k] = (): never => { throw new Error("nothing is started in a replay"); };
  const load = createRequire(import.meta.url), policies = new Map<string, unknown>();
  const policyOf = (root: string): unknown => { if (!policies.has(root)) policies.set(root, JSON.parse(readFileSync(join(root, POLICY), "utf8"))); return policies.get(root); };
  return pairs.map(({ before, after }) => {
    const check = (file: string): ((c: Call) => boolean) => {
      if (!file) return () => false;
      const hook = load(file) as { check: (p: unknown, root: string, policy: unknown) => unknown };
      return (c) => { try { return Boolean(hook.check({ tool_name: c.tool, tool_input: c.input, session_id: "replay", transcript_path: "" }, c.root, policyOf(c.root))); } catch { return false; } };
    };
    const old = check(before), now = check(after), t: Tally = { more: [], less: [], stops: 0 };
    for (const c of calls) { const a = old(c), b = now(c); if (b) t.stops++; if (a !== b) (b ? t.more : t.less).push(textOf(c)); }
    return t;
  });
}

const sample = (title: string, calls: string[]): string => (calls.length ? `\n  ${title} ${calls.length}: ${[...new Set(calls)].slice(0, 5).map((c) => `\`${c}\``).join(" · ")}` : "");

/** What the change does to real calls, as lines for the reviewer. */
export async function replayCalls(root: string, tree: string, files: string[]): Promise<string[]> {
  const pairs = changedHooks(root, tree, files);
  return pairs.length ? replayPairs(pairs, recentCalls(), join(root, "data", "tmp")) : ["No hook of a law changes here, so no call was replayed."];
}

/** `at` = where its scratch folder stands while it runs: the temp folder of the repo, never the system's. */
export async function replayPairs(pairs: Pair[], all: Call[], at = tmpdir()): Promise<string[]> {
  mkdirSync(at, { recursive: true });
  const dir = mkdtempSync(join(at, "_scratch_replay-"));
  try {
    const parts = await Promise.all(Array.from({ length: WORKERS }, (_x, k) => new Promise<Tally[]>((done, fail) => {
      const job = join(dir, `${k}.json`);
      writeFileSync(job, JSON.stringify({ pairs, calls: all.filter((_c, i) => i % WORKERS === k) }));
      const child = spawn(nodeExe(), [...SHUT, fileURLToPath(import.meta.url), "--worker", job], { windowsHide: true, stdio: ["ignore", "pipe", "pipe"], timeout: 240_000 });
      let out = "", err = "";
      child.stdout.on("data", (d: Buffer) => { out += d.toString("utf8"); });
      child.stderr.on("data", (d: Buffer) => { err += d.toString("utf8"); });
      child.on("error", fail);
      child.on("close", () => { try { done(JSON.parse(out) as Tally[]); } catch { fail(new Error(`the replay gave no answer: ${err.slice(-200)}`)); } });
    })));
    return [`Replayed on the last ${all.length} calls agents made on this machine:`, ...pairs.map(({ law, before }, i) => {
      const more = parts.flatMap((p) => p[i].more), less = parts.flatMap((p) => p[i].less), stops = parts.reduce((s, p) => s + p[i].stops, 0);
      return `- ${law}${before ? "" : " (new)"}: stops ${stops} of them; ${more.length} more than before, ${less.length} let through that were stopped.${sample("stopped now", more)}${sample("let through now", less)}`;
    })];
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

if (process.argv[2] === "--worker") {
  const { pairs, calls } = JSON.parse(readFileSync(process.argv[3], "utf8")) as { pairs: Pair[]; calls: Call[] };
  process.stdout.write(JSON.stringify(tally(pairs, calls)));
}
