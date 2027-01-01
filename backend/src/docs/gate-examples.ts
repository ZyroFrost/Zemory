// plan/28 §0n — every gate carries its own examples: `block` (must be blocked) and `pass` (must go through). This runs them
// for real: a rule hook gets each example's files in a temp folder and the example's tool call; a slot gets the files and
// its conform check. A gate with a hook or a conform check and no example of either kind is a finding too — an untested
// gate proves nothing (rule 02-13). Read-only on the store; examples write only into their own temp folders.
import { execFileSync } from "node:child_process";
import { existsSync, mkdtempSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { listParts, SHELVES, slotGateFailures, STORE_DIR, type Part } from "./store.js";
import { promptMatches, SHELF } from "./harness-names.js";
import { READ_FIRST_SOURCE } from "./read-first-src.js";
import { ACT_DOOR_SOURCE } from "./act-door-src.js";
import { works } from "./read-first-works.js";
import { quotesOf } from "../modules/rule-hooks/quotes.js";

interface Example {
  note?: string;
  files?: Record<string, string>;
  /** a hook that asks git: each entry is written and committed in turn; `files` then lie in the tree uncommitted */
  commits?: Array<Record<string, string>>;
  policy?: Record<string, unknown>;
  tool_name?: string;
  tool_input?: Record<string, unknown>;
  /** a hook that reads the session transcript: its records, one JSON object each (written as the payload's transcript_path) */
  transcript?: unknown[];
  /** with `"gate": "read-first"`: the files of the laws a reminder named to the session of `transcript`, where `<root>` stands for the folder of the example */
  named?: string[];
  /** with `transcript`: the letters the person wrote to that session on the Chat page or their phone (person-letter.ts) */
  letters?: Array<{ at: string; body: string }>;
  /** prompt gates: the words of the request */
  prompt?: string;
  /** read gates: the path written · the command run · the body of the script that command runs */
  path?: string;
  /** with `path`: the text the write adds */
  adds?: string;
  command?: string;
  script?: string;
}

interface Gate {
  gate?: string;
  hook?: string | string[];
  /** the hooks of this law the pre-commit latch asks again about every staged source file (precommit-src.ts) */
  commit?: string | string[];
  conform?: unknown;
  prompt?: { re: string; act?: string };
  read?: Array<{ when: string; prefix?: string; re?: string }>;
  block?: Example[];
  pass?: Example[];
}

// The read-first latch's own trigger test, loaded from the generated source: a second copy of that logic here drifted the
// day the latch learned that a file merely named in a command is not run (2026-10-17). The example's script body is written
// where the command runs it, in a temp folder, so the latch reads it exactly as it would in a repo.
type Latch = {
  triggerHit?: (tr: unknown, root: string, targets: string[], cmd: string, text?: string) => boolean;
  readFirst?: (payload: unknown, root: string, policy: unknown) => string | null;
};
let loadedLatch: Latch | null = null;
function latch(): Latch {
  if (!loadedLatch) {
    const mod = { exports: {} as Latch };
    new Function("module", "exports", "require", "__dirname", READ_FIRST_SOURCE)(mod, mod.exports, createRequire(import.meta.url), tmpdir());
    loadedLatch = mod.exports;
  }
  return loadedLatch;
}
/** The latch on the laws and the structure a change needs (read-first-laws-src.ts, read-first-proof-src.ts), for a law it holds: the lists every session has to
 *  read are left out. */
const latchHolds = (root: string, ex: Example, tool_input: unknown, transcript_path: string): boolean => Boolean(latch().readFirst?.(
  { tool_name: ex.tool_name, tool_input, session_id: "gate-example", transcript_path, cwd: root, named: ex.named ?? [], works: works(String(ex.tool_name ?? ""), ex.tool_input ?? {}) },
  root, { hooks_dir: "docs/agent/01_LAW/_Rule/Rule_Gate_55_ZemoryHookGuard", read_first: { required: [], triggers: [{ when: "new_dir", read: "docs/agent/02_STRUCTURE/INDEX.md" }] } }));
function readTriggerFires(t: { when: string; prefix?: string; re?: string }, ex: Example): boolean {
  const root = mkdtempSync(join(tmpdir(), "zemory-door-"));
  try {
    const cmd = ex.command ?? "";
    if (ex.script) {
      const run = /\s([\w./\\-]+\.(?:py|ps1|js|mjs|cjs|cmd|bat|sh))\b/i.exec(" " + cmd);
      if (run) { const p = join(root, run[1]); mkdirSync(dirname(p), { recursive: true }); writeFileSync(p, ex.script); }
    }
    for (const [rel, body] of Object.entries(ex.files ?? {})) { const p = join(root, rel); mkdirSync(dirname(p), { recursive: true }); writeFileSync(p, body); }
    return latch().triggerHit?.(t, root, ex.path ? [ex.path] : [], cmd, ex.adds) ?? false;
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
}

// The action door's own matcher, loaded from the generated source the guard runs (one copy of the logic, as for the latch).
type ActHit = (re: string, payload: unknown) => boolean;
let actDoorHit: ActHit | null = null;
function actFires(re: string, ex: Example): boolean {
  if (!actDoorHit) {
    const mod = { exports: {} as { actHit?: ActHit } };
    new Function("module", "exports", "require", "__dirname", ACT_DOOR_SOURCE)(mod, mod.exports, createRequire(import.meta.url), tmpdir());
    actDoorHit = mod.exports.actHit ?? (() => false);
  }
  return actDoorHit(re, { tool_name: ex.tool_name, tool_input: ex.tool_input ?? {} });
}
/** An example shaped as a tool call (tool_name + tool_input), the shape an action door judges. */
const isCall = (ex: Example): boolean => typeof ex.tool_name === "string" && ex.tool_input !== undefined;

/** Does a prompt / read gate fire on this example? Same matching as the reminder hook and the read-first latch. */
function fires(gate: Gate, ex: Example): boolean {
  // a skill with both doors (keywords AND a read trigger, 24/11): a tool-call example is judged by the read trigger
  if (gate.prompt && (typeof ex.prompt === "string" || !gate.read)) return promptMatches(gate.prompt.re, ex.prompt ?? "");
  return (gate.read ?? []).some((t) => readTriggerFires(t, ex));
}

const requireHere = createRequire(import.meta.url);

function withFiles<T>(files: Record<string, string> | undefined, run: (root: string) => T, commits: Array<Record<string, string>> = []): T {
  const root = mkdtempSync(join(tmpdir(), "_scratch_gate-ex-"));
  const write = (of: Record<string, string>): void => {
    for (const [rel, text] of Object.entries(of)) {
      const p = join(root, rel);
      mkdirSync(dirname(p), { recursive: true });
      writeFileSync(p, text);
    }
  };
  const git = (...a: string[]) => execFileSync("git", ["-C", root, "-c", "user.name=example", "-c", "user.email=example@example.invalid", ...a], { stdio: "ignore", windowsHide: true });
  try {
    if (commits.length) git("init", "-q");
    for (const c of commits) { write(c); git("add", "-A"); git("commit", "-q", "--no-verify", "-m", "example"); }
    write(files ?? {});
    return run(root);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
}

/** Does this example get blocked? A rule hook: check() returns non-null. A slot: conform finds something. */
function blocks(part: Part, gate: Gate, ex: Example): boolean {
  // The SHAPE of the example decides which door it tries: a rule can carry both a blocking hook and a keyword reminder
  // (plan/28 §0o), and a request is judged by the keywords while a tool call is judged by the hook.
  if (typeof ex.prompt === "string") return gate.prompt ? promptMatches(gate.prompt.re, ex.prompt) : false;
  // a judgment law's action door (prompt.act) judges a tool-call example; a law with a blocking hook keeps its hook for those
  if (gate.prompt?.act && !gate.hook && isCall(ex)) return actFires(gate.prompt.act, ex);
  if (gate.read && (ex.path !== undefined || ex.command !== undefined || ex.script !== undefined) && !gate.hook) return fires(gate, ex);
  if (!gate.hook && !gate.conform) return fires(gate, ex);
  return withFiles(ex.files, (root) => {
    // A real repo always has its flags folder (the guard generator makes it); a hook that remembers per session writes
    // there and lets the call through when it cannot — so the example gets one too.
    const flagsDir = (ex.policy as { flags_dir?: unknown } | undefined)?.flags_dir;
    if (typeof flagsDir === "string" && flagsDir) mkdirSync(join(root, flagsDir), { recursive: true });
    if (gate.hook) {
      // a rule that took in another carries one hook per check; the call is blocked when any of them blocks
      const input = { ...(ex.tool_input ?? {}) };
      if (typeof input.file_path === "string") input.file_path = join(root, input.file_path);
      const transcript_path = ex.transcript ? join(root, "transcript.jsonl") : undefined;
      if (transcript_path) writeFileSync(transcript_path, (ex.transcript ?? []).map((r) => JSON.stringify(r).split("<root>").join(root.replace(/\\/g, "/"))).join("\n") + "\n");
      if (gate.gate === "read-first" && transcript_path && latchHolds(root, ex, input, transcript_path)) return true;
      return (Array.isArray(gate.hook) ? gate.hook : [gate.hook]).some((h) => {
        const file = join(part.dir, h);
        delete requireHere.cache[requireHere.resolve(file)];
        const mod = requireHere(file) as { check: (p: unknown, r: string, pol: unknown, own: unknown) => unknown };
        return Boolean(mod.check({ tool_name: ex.tool_name, tool_input: input, session_id: "gate-example", transcript_path }, root, ex.policy ?? {}, { lettersOf: () => ex.letters ?? [], works }));
      });
    }
    return slotGateFailures(root, part.dir).length > 0;
  }, ex.commits);
}

function skillHasDoor(gatePath: string): boolean {
  try {
    const g = JSON.parse(readFileSync(gatePath, "utf8")) as Gate & { read?: unknown };
    return Boolean(g.prompt || g.read || g.hook);
  } catch {
    return false;
  }
}

/** Findings for every part of a store (or a repo harness): an example that behaves the other way, or a gate with none. */
export function gateExampleFindings(root = STORE_DIR): string[] {
  const out: string[] = [];
  for (const shelf of SHELVES) {
    for (const part of listParts(root, shelf)) {
      const p = join(part.dir, "gate.json");
      // plan/27 §2c: no skill without a gate — a door on a tool call (`read` · `hook`) or on the words of a request (`prompt`).
      // A frame (`frame: true`) is copied and filled, never run, so it has nothing to open.
      if (shelf === SHELF.skills && part.meta.frame !== "true" && !skillHasDoor(p)) out.push(`${part.id} ${part.name}: a skill without a gate`);
      // 05/12 (the person): every law carries its gate and examples that pass before anything is assembled or synced
      if (shelf === SHELF.rules && part.meta.retired !== "true" && !existsSync(p)) out.push(`${part.id} ${part.name}: a law without a gate`);
      if (!existsSync(p)) continue;
      let gate: Gate;
      try {
        gate = JSON.parse(readFileSync(p, "utf8")) as Gate;
      } catch {
        out.push(`${part.id}: gate.json unreadable`);
        continue;
      }
      const label = `${part.id} ${part.name}`;
      for (const h of [gate.commit ?? []].flat()) if (![gate.hook ?? []].flat().includes(h) || !existsSync(join(part.dir, h))) out.push(`${label}: gate.json › commit names ${h}, which is no hook of this part`);
      if (!gate.hook && !gate.conform && !gate.prompt && !gate.read) continue; // a mark only (guard · test:x …) — run by its own test
      if (!(gate.block ?? []).length || !(gate.pass ?? []).length) {
        out.push(`${label}: needs at least one block and one pass example`);
      }
      // Two doors, two sets of examples: keywords next to a hook need their own request examples both ways.
      if (gate.prompt && (gate.hook || gate.conform)) {
        const asks = (xs: Example[] | undefined): boolean => (xs ?? []).some((x) => typeof x.prompt === "string");
        if (!asks(gate.block) || !asks(gate.pass)) out.push(`${label}: its keywords need a request example that fires and one that does not`);
      }
      // an action door needs its own tool-call examples both ways, like the keywords
      if (gate.prompt?.act) {
        const calls = (xs: Example[] | undefined): boolean => (xs ?? []).some(isCall);
        if (!calls(gate.block) || !calls(gate.pass)) out.push(`${label}: its action door needs a tool-call example that fires and one that does not`);
      }
      (gate.block ?? []).forEach((ex, i) => {
        try {
          if (!blocks(part, gate, ex)) out.push(`${label}: block example ${i + 1}${ex.note ? ` (${ex.note})` : ""} went through`);
        } catch (e) {
          out.push(`${label}: block example ${i + 1} threw ${(e as Error).message}`);
        }
      });
      (gate.pass ?? []).forEach((ex, i) => {
        try {
          if (blocks(part, gate, ex)) out.push(`${label}: pass example ${i + 1}${ex.note ? ` (${ex.note})` : ""} was blocked`);
        } catch (e) {
          out.push(`${label}: pass example ${i + 1} threw ${(e as Error).message}`);
        }
      });
    }
  }
  return out;
}

// ── privacy of the store (plan/28 §0f) ──────────────────────────────────────────────────────────────────────────────

/** Patterns a part may never carry: a person named as the one deciding, a dated decision, contact or machine details. The
 *  first two are about the TEXT of a rule or skill (`.md`): a hook that exists to catch "user chốt <date>" must carry that
 *  phrase in its detector and its examples. Contact and machine details are checked in every file. Kept narrow on purpose
 *  — a check that cries wolf is ignored. */
const PRIVATE: Array<[string, RegExp, "md" | "all"]> = [
  // a name that only contains the word is not a person: the `User Guide` panel, an icon `user-dollar`, a placeholder `<user>`
  ["names the person giving the work", /(?<![-<\w])user\b(?![->]|\s+guide)/i, "md"],
  ["a dated decision", /\b(chốt|chot)\s+\d{4}-\d{2}-\d{2}/i, "md"],
  // `.example` / `example.com` are reserved for examples (RFC 2606) — a sample address, not a contact. A domain ends in a
  // letter suffix: `@tabler/icons@3.19.0` is a package version.
  ["an e-mail address", /[\w.+-]+@(?![\w.-]*\bexample\b)[\w-]+(?:\.[\w-]+)*\.[A-Za-z]{2,}\b/, "all"],
  // every octet 0-255 without a padding zero: a Vietnamese amount `244.008.536.989` (dots between thousands) is not an address
  ["an IPv4 address", /(?<![\d.])(?:(?:25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)\.){3}(?:25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)(?![\d.]*\d)/, "all"],
  ["a path under a user profile", /[A-Za-z]:[\\/]Users[\\/][^\\/\s<]+/, "all"],
  ["a personal alias", /ZyroFrost/i, "all"],
];

/** Every private detail found in the store's parts and kit files: `file:line — what`. */
export function storePrivacyFindings(storeDir = STORE_DIR): string[] {
  const out: string[] = [];
  const walk = (dir: string, rel: string): void => {
    for (const name of readdirSync(dir)) {
      const p = join(dir, name);
      const r = rel ? `${rel}/${name}` : name;
      if (statSync(p).isDirectory()) {
        walk(p, r);
        continue;
      }
      if (r === "source.json") continue; // the ONE place the tool's own address lives (plan/28 §0f)
      if (!/\.(md|json|cjs|mjs|js|ps1|py|txt)$/i.test(name)) continue;
      let text = readFileSync(p, "utf8");
      for (const q of quotesOf(r, text)) out.push(`${r} — a person's words: "${q.slice(0, 80)}"`); // the examples of a gate too
      // A gate's block/pass examples are test data: a block example of the privacy gate must carry the very detail the
      // gate stops, so they are not scanned. The gate's own words (its reminder, its settings) still are.
      if (name === "gate.json") {
        try {
          const g = JSON.parse(text) as Record<string, unknown>;
          delete g.block;
          delete g.pass;
          text = JSON.stringify(g, null, 2);
        } catch { /* an unreadable gate.json is scanned as it is */ }
      }
      const md = /\.md$/i.test(name);
      let fence = false;
      text.split(/\r?\n/).forEach((line, i) => {
        // In prose, text inside backticks or a fenced block is data (a transcript role `user`, a command) — not a person.
        if (md && /^\s*```/.test(line)) fence = !fence;
        const prose = fence || /^\s*```/.test(line) ? "" : line.replace(/`[^`]*`/g, " ");
        for (const [what, re, scope] of PRIVATE) {
          if (scope === "md" ? md && re.test(prose) : re.test(line)) out.push(`${r}:${i + 1} — ${what}`);
        }
      });
    }
  };
  if (existsSync(storeDir)) walk(storeDir, "");
  return out;
}
