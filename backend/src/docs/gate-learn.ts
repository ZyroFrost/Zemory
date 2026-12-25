// `zemory gates learn` — one step to close a door that missed (plan/38 §9). A session of any repo that finds a law or skill
// whose reminder did not show (the person had to point it out, a hook caught the harm after it was done, the agent saw it
// broke the law) records the missed sentence or call as a block example of that part's door on HS, widens the door's
// pattern with a keyword when it does not catch the case yet, proves every example of the part still behaves, assembles
// the sets and commits the part with them. Every repo then gets it through its normal `zemory sync`.
//
// Measured 30/11: a request "a missed law means the law search is leaking…" did not open the rule-writing skill, and a session
// set a statement limit on a shared login from a heredoc with no reminder; both were fixed by hand on HS, one file at a time.
import { execFileSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join, relative } from "node:path";
import { tmpdir } from "node:os";
import { ACT_DOOR_SOURCE } from "./act-door-src.js";
import { gateExampleFindings } from "./gate-examples.js";
import { promptMatches, SHELF } from "./harness-names.js";
import { assembleSet, privateNameHits } from "./kit-apply.js";
import { listParts, readKits, STORE_DIR, type Part } from "./store.js";

export interface LearnOptions {
  /** the part: folder (`Rule_Keys_07_ScopeOnly` · `Skill_Harness_RuleGate`), id (`Rule_7`), host name (`rule-gate`) or door kind */
  ref: string;
  /** the missed request (default) or, with `act`, the missed tool call's text (a command, or the path and content written) */
  text: string;
  act: boolean;
  /** with `act`: the call is an Edit of this file (its path is part of what the door sees), not a shell command */
  file?: string;
  /** record a pass example instead: the door must NOT catch the text */
  pass?: boolean;
  /** a regex alternative added to the door's pattern when the door does not catch `text` yet */
  keyword?: string;
  /** write nothing: report what would change */
  dryRun?: boolean;
  /** assemble and write, but leave the commit to the caller */
  noCommit?: boolean;
  /** write the part only: the sets are built when the change is in the main branch (commands/law-review.ts) */
  noSets?: boolean;
  storeDir?: string;
}

export interface LearnResult {
  ok: boolean;
  part?: string;
  lines: string[];
  /** keywords proposed when the door misses and no keyword was given */
  proposals?: string[];
  commit?: string;
}

interface Gate {
  prompt?: { kind?: string; re?: string; act?: string; text?: string };
  block?: unknown[];
  pass?: Array<{ prompt?: string; tool_name?: string; tool_input?: Record<string, unknown> }>;
  [k: string]: unknown;
}

let actHitFn: ((re: string, payload: unknown) => boolean) | null = null;
function actHit(re: string, payload: unknown): boolean {
  if (!actHitFn) {
    const mod = { exports: {} as { actHit?: (re: string, payload: unknown) => boolean } };
    new Function("module", "exports", "require", "__dirname", ACT_DOOR_SOURCE)(mod, mod.exports, createRequire(import.meta.url), tmpdir());
    actHitFn = mod.exports.actHit ?? (() => false);
  }
  return actHitFn(re, payload);
}

/** The part a reference names, among the laws and skills of HS. */
export function findDoorPart(ref: string, storeDir = STORE_DIR): Part | null {
  const want = ref.trim().toLowerCase();
  for (const shelf of [SHELF.rules, SHELF.skills] as const) {
    for (const p of listParts(storeDir, shelf)) {
      const leaf = p.folder.split("/").pop() ?? p.folder;
      let kind = "";
      try { kind = String((JSON.parse(readFileSync(join(p.dir, "gate.json"), "utf8")) as Gate).prompt?.kind ?? ""); } catch { /* no door */ }
      const names = [leaf, p.id, p.name, String(p.meta.aka ?? ""), kind].map((s) => s.toLowerCase()).filter(Boolean);
      if (names.includes(want)) return p;
    }
  }
  return null;
}

const STOP = new Set(["the", "and", "that", "this", "with", "from", "into", "have", "đang", "những", "được", "không", "cho", "của", "này", "thì", "rồi"]);

/** Words of the missed text that no pass example carries: candidates for the door's pattern, longest first. */
function proposeKeywords(text: string, gate: Gate, act: boolean): string[] {
  const passText = (gate.pass ?? []).map((x) => (act ? String(x.tool_input?.command ?? "") : String(x.prompt ?? ""))).join(" ").toLowerCase();
  const words = [...new Set(text.toLowerCase().split(/[^\p{L}\p{N}_]+/u).filter((w) => w.length >= 4 && !STOP.has(w) && !/^\d+$/.test(w)))];
  return words.filter((w) => !passText.includes(w)).sort((a, b) => b.length - a.length).slice(0, 5);
}

const PRIVATE_SHAPES: Array<[string, RegExp]> = [
  ["an e-mail address", /[\w.+-]+@(?![\w.-]*\bexample\b)[\w-]+(?:\.[\w-]+)*\.[A-Za-z]{2,}\b/],
  ["a path under a user profile", /[A-Za-z]:[\\/]Users[\\/][^\\/\s<]+/i],
  ["an IPv4 address", /(?<![\d.])(?:(?:25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)\.){3}(?:25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)(?![\d.]*\d)/],
];

/**
 * The changed paths of `git status --porcelain` that belong to a learned part: its gate.json, the set copies under its folder
 * name (docs/agent/03_SKILLS/Skill_App_Release/) or under its host name (.claude/skills/app-release/), and BOOTSTRAP.md.
 * 01/12: the host-name copies were left out, so every learn left two set files modified.
 */
export function partPaths(status: string, rel: string, label: string, hostName = ""): string[] {
  const leafOf = (l: string): string => l.slice(3).trim().replace(/^"|"$/g, "");
  const host = hostName && hostName !== label ? `/${hostName}/` : "";
  return status.split(/\r?\n/).filter(Boolean).map(leafOf)
    .filter((p) => p === rel || p.includes(`/${label}/`) || (host !== "" && p.includes(host)) || /\/BOOTSTRAP\.md$/.test(p));
}

export function learnGate(o: LearnOptions): LearnResult {
  const storeDir = o.storeDir ?? STORE_DIR;
  const lines: string[] = [];
  const text = o.text.trim();
  if (!text) return { ok: false, lines: ["the missed sentence or call is empty"] };
  const part = findDoorPart(o.ref, storeDir);
  if (!part) return { ok: false, lines: [`no law or skill on HS answers to "${o.ref}" (folder · id · host name · door kind)`] };
  const label = part.folder.split("/").pop() ?? part.folder;
  const file = join(part.dir, "gate.json");
  let raw: string;
  let gate: Gate;
  try {
    raw = readFileSync(file, "utf8");
    gate = JSON.parse(raw) as Gate;
  } catch {
    return { ok: false, part: label, lines: [`${label} has no readable gate.json`] };
  }
  if (!gate.prompt?.re && !o.act) return { ok: false, part: label, lines: [`${label} has no keyword door (gate.json › prompt.re) to widen`] };
  if (!gate.prompt && o.act) return { ok: false, part: label, lines: [`${label} has no door (gate.json › prompt) to carry an action door`] };
  for (const [what, re] of PRIVATE_SHAPES) {
    if (re.test(text)) return { ok: false, part: label, lines: [`the text carries ${what}: HS goes to every repo — replace it with a generic one`] };
  }
  const call = o.file
    ? { tool_name: "Edit", tool_input: { file_path: o.file.replace(/\\/g, "/"), new_string: text } }
    : { tool_name: "Bash", tool_input: { command: text } };
  const payload = call;
  const fires = (g: Gate): boolean => (o.act ? Boolean(g.prompt?.act) && actHit(g.prompt!.act!, payload) : promptMatches(g.prompt!.re!, text));
  const next: Gate = JSON.parse(raw) as Gate;
  if (o.pass) {
    if (fires(gate)) return { ok: false, part: label, lines: [`${label}: the door catches this ${o.act ? "call" : "request"} - it cannot be a pass example; narrow the pattern first`] };
    const ex = o.act ? { note: "a call the door must let through, recorded by zemory gates learn", ...call } : { note: "a request the door must let through, recorded by zemory gates learn", prompt: text };
    next.pass = [...(next.pass ?? []), ex as never];
    lines.push(`pass += ${JSON.stringify(text).slice(0, 120)}`);
  } else if (!fires(gate)) {
    if (!o.keyword) {
      const proposals = proposeKeywords(text, gate, o.act);
      return {
        ok: false, part: label, proposals,
        lines: [`${label}: the door does not catch this ${o.act ? "call" : "request"} yet - give the word that should open it with --keyword`,
          ...(proposals.length ? [`proposed: ${proposals.map((w) => `--keyword "${w}"`).join(" · ")}`] : [])],
      };
    }
    try { new RegExp(o.keyword, "iu"); } catch (e) { return { ok: false, part: label, lines: [`--keyword is not a valid pattern: ${(e as Error).message}`] }; }
    if (o.act) next.prompt!.act = next.prompt!.act ? `${next.prompt!.act}|${o.keyword}` : o.keyword;
    else next.prompt!.re = `${next.prompt!.re}|${o.keyword}`;
    if (!fires(next)) return { ok: false, part: label, lines: [`${label}: with --keyword "${o.keyword}" the door still does not catch the text`] };
    lines.push(`${o.act ? "prompt.act" : "prompt.re"} += ${o.keyword}`);
  } else {
    lines.push("the door already catches this text: only the example is recorded");
  }
  if (!o.pass) {
    const example = o.act
      ? { note: "a missed call, recorded by zemory gates learn", ...call }
      : { note: "a missed request, recorded by zemory gates learn", prompt: text };
    next.block = [...(next.block ?? []), example];
    lines.push(`block += ${JSON.stringify(text).slice(0, 120)}`);
  }
  if (o.dryRun) return { ok: true, part: label, lines: ["(dry run: nothing written)", ...lines] };

  // write, prove, and put the file back on any failure
  writeFileSync(file, JSON.stringify(next, null, 2) + "\n");
  const restore = (why: string[]): LearnResult => {
    writeFileSync(file, raw);
    return { ok: false, part: label, lines: [...why, "gate.json put back as it was"] };
  };
  const bad = gateExampleFindings(storeDir).filter((f) => f.startsWith(`${part.id} `));
  if (bad.length) return restore([`${label}: its examples no longer behave:`, ...bad.map((b) => `  ✗ ${b}`)]);
  const rel = relative(dirname(dirname(storeDir)), file).replace(/\\/g, "/");
  const leak = privateNameHits(storeDir).hits.filter((h) => h.includes(label));
  if (leak.length) return restore([`${label}: the text carries a private name - replace it with a generic one:`, ...leak.map((h) => `  ✗ ${h}`)]);

  if (o.noSets) return { ok: true, part: label, lines };
  const root = dirname(dirname(storeDir));
  const changed: string[] = [];
  for (const kit of readKits()) {
    const r = assembleSet(kit);
    if ("error" in r) return restore([`assembling ${kit.name} failed: ${r.error}`]);
    if (r.written.length) changed.push(kit.name);
  }
  lines.push(`sets assembled: ${changed.length ? changed.join(" · ") : "none changed"}`);
  if (o.noCommit) return { ok: true, part: label, lines };
  let commit = "";
  try {
    const status = execFileSync("git", ["-C", root, "status", "--porcelain", "--", "docs_template"], { encoding: "utf8", windowsHide: true });
    const paths = partPaths(status, rel, label, part.name);
    const msg = `${label}: door learned a missed ${o.act ? "call" : "request"} (zemory gates learn)\n\n- ${lines.join("\n- ")}\n`;
    execFileSync("git", ["-C", root, "commit", "-q", "--only", "-m", msg, "--", ...paths], { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"], windowsHide: true });
    commit = execFileSync("git", ["-C", root, "log", "-1", "--format=%h"], { encoding: "utf8", windowsHide: true }).trim();
    lines.push(`committed ${commit} (${paths.length} file(s)); every repo takes it with its next \`zemory sync\``);
  } catch (e) {
    lines.push(`not committed: ${(e as Error).message.split("\n")[0]} - commit ${rel} and the set copies with --only`);
  }
  return { ok: true, part: label, lines, commit };
}
