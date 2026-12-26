// Wire zemory into agents that speak MCP — `zemory setup mcp [agent]`.
//
// Why it is needed (measured 2026-08-02): `zemory mcp` was already a real MCP server (answers `initialize` +
// `tools/list`), but there was NO path to declare it into an agent automatically — the user had to know where the config
// file lives and write JSON by hand. engram has `engram setup <agent>` doing it for you, and that is
// the biggest difference between "has MCP" and "MCP is usable": for anyone not well versed it might as well not exist.
//
// Three constraints, all repo rules rather than preferences:
//   · WRITES into files OUTSIDE the project (the user's agent config) ⇒ only write when the user names
//     an agent EXPLICITLY; a bare call only LISTS (`02_RULES §Scope`: writing out of scope is forbidden by default).
//   · NEVER overwrite: keep every other server as is, if `zemory` is already there report and stop
//     (unless `--force`), and always back up to `.bak` before writing.
//   · Do not guess paths: a missing file is CREATED, but its parent folder must already exist —
//     building the folder tree of an agent that is not installed is junk on the user's machine.
import { copyFileSync, existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { homedir, platform } from "node:os";
import { dirname, isAbsolute, join, resolve } from "node:path";

export interface AgentTarget {
  id: string;
  label: string;
  /** The CHOSEN MCP config file; null = no candidate path has a real parent folder. */
  path: string | null;
  /** Every candidate path, in priority order (an agent's docs sometimes move things). */
  candidates: string[];
  /** Key holding the server table in that file. */
  key: string;
  /** Config PER PROJECT (written into the repo) or per machine. */
  scope: "project" | "user";
  /** The standing instruction file the agent loads by itself each session — the place to say WHEN to call memory.
   *  null = this agent has no SAFE place for the instruction (reason in `memoWhy`). */
  memo: string | null;
  memoCandidates: string[];
  /** Why the instruction cannot be placed — printed instead of being skipped silently. */
  memoWhy?: string;
  /** Instruction written per project or per machine (unlike `scope`: Cursor declares servers per machine
   *  but loads rules from the repo). */
  memoScope: "project" | "user";
}

/** Pick a candidate path: prefer a file that ALREADY EXISTS, then a parent folder that already exists (the agent is installed).
 *
 *  Why not just take the first one: these agents' paths come from third-party docs/installers,
 *  NOT measurable on a machine that does not have them installed (measured 2026-08-02: 0/10 paths exist
 *  here). Choosing by "parent folder really exists" turns a guess into a SELF-VERIFYING choice: a wrong path
 *  at worst writes nothing, rather than spawning a ghost config file in a meaningless place. */
function pickPath(candidates: string[], scope: "project" | "user"): string | null {
  if (scope === "project") return candidates[0] ?? null;
  const existingFile = candidates.find((c) => existsSync(c));
  if (existingFile) return existingFile;
  const installed = candidates.find((c) => existsSync(dirname(c)));
  return installed ?? null;
}

/** Target table. Paths per each agent's official docs; on another OS the root changes. */
export function agentTargets(projectRoot: string): AgentTarget[] {
  const home = homedir();
  const os = platform();
  const appdata = process.env.APPDATA ?? join(home, "AppData", "Roaming");
  const desktop =
    os === "win32"
      ? join(appdata, "Claude", "claude_desktop_config.json")
      : os === "darwin"
        ? join(home, "Library", "Application Support", "Claude", "claude_desktop_config.json")
        : join(home, ".config", "Claude", "claude_desktop_config.json");
  // 🔴 THE MSIX BUILD (installed from Microsoft Store) REDIRECTS AppData — 2026-08-27.
  //
  // An MSIX package runs in a container: every write to `%APPDATA%` is steered to
  // `%LOCALAPPDATA%\Packages\<PackageFamilyName>\LocalCache\Roaming\…`. So on a machine that IS
  // RUNNING Claude Desktop, the path `%APPDATA%\Claude\` is still EMPTY and this command says "not installed" —
  // measured on a real machine: the `Claude.exe` process runs from
  // `C:\Program Files\WindowsApps\Claude_1.37937.1.0_x64__pzs8sxrjxfjjc\`, while the real config lives at
  // `…\Packages\Claude_pzs8sxrjxfjjc\LocalCache\Roaming\Claude\claude_desktop_config.json`.
  //
  // The cost of this hole is NOT one wrong line: the user concluded "Desktop cannot read the store"
  // and went off building a whole separate template set for a virtual machine — see `plan/20`.
  //
  // Probed with a GLOB on the `Claude_` prefix rather than pinning one exact PackageFamilyName: the tail
  // (`pzs8sxrjxfjjc`) is the publisher code, changing by release channel. Hard-pinning would fix it for exactly ONE machine.
  const msixDesktop: string[] = [];
  if (os === "win32") {
    const pkgRoot = join(process.env.LOCALAPPDATA ?? join(home, "AppData", "Local"), "Packages");
    try {
      for (const dir of readdirSync(pkgRoot)) {
        if (!dir.startsWith("Claude_")) continue;
        msixDesktop.push(join(pkgRoot, dir, "LocalCache", "Roaming", "Claude", "claude_desktop_config.json"));
      }
    } catch {
      /* cannot read the Packages folder ⇒ treat as no MSIX build (fail-open) */
    }
  }
  // Declaring the server = the agent HAS the tool. Instructing in the instruction file = the agent KNOWS WHEN to call it. Without the second
  // half the tool sits there untouched — measured on this very repo before 2026-08-02: 0 lines of installed
  // instruction. The two halves go together in ONE command, the user is not made to remember a second step.
  const raw: Omit<AgentTarget, "path" | "memo">[] = [
    {
      id: "claude-code",
      label: "Claude Code (theo project)",
      candidates: [join(projectRoot, ".mcp.json")],
      key: "mcpServers",
      scope: "project",
      // `AGENTS.md`/`CLAUDE.md` are the project's HARNESS files (docs/agent owns the content, a gate
      // counts its lines) ⇒ zemory inserting into them would edit the project's property. Claude Code already gets the
      // instruction through the TOOL DESCRIPTION (`tools/index.ts`, the rule "description = instruction" settled 2026-08-02c).
      memoCandidates: [],
      memoWhy: "the harness owns AGENTS.md/CLAUDE.md — nothing is inserted; the instructions stand in the tool descriptions",
      memoScope: "project",
    },
    {
      id: "claude-desktop",
      label: "Claude Desktop",
      // MSIX FIRST: on a machine installed from the Store `%APPDATA%\Claude` is empty, writing there writes into the void.
      candidates: [...msixDesktop, desktop],
      key: "mcpServers",
      scope: "user",
      memoCandidates: [],
      memoWhy: "no standing instruction file — the instructions travel with the tool descriptions",
      memoScope: "user",
    },
    {
      id: "cursor",
      label: "Cursor",
      candidates: [join(home, ".cursor", "mcp.json")],
      key: "mcpServers",
      scope: "user",
      // Cursor loads rules from `~/.cursor/rules/` (machine-wide) and `<project>/.cursor/rules/`.
      // Prefer the machine-wide one if Cursor is installed; otherwise fall back to the project's rule.
      // A new file must carry `alwaysApply: true` to be loaded each session (see writeProtocol).
      memoCandidates: [
        join(home, ".cursor", "rules", "zemory-memory.mdc"),
        join(projectRoot, ".cursor", "rules", "zemory-memory.mdc"),
      ],
      memoScope: "user",
    },
    {
      id: "windsurf",
      label: "Windsurf (Cascade)",
      candidates: [join(home, ".codeium", "windsurf", "mcp_config.json")],
      key: "mcpServers",
      scope: "user",
      memoCandidates: [join(home, ".codeium", "windsurf", "memories", "global_rules.md")],
      memoScope: "user",
    },
    // Gemini: two paths in circulation at once (different installers put it in different places) — try both.
    {
      id: "gemini",
      label: "Gemini CLI",
      candidates: [join(home, ".gemini", "settings.json"), join(appdata, "gemini", "settings.json")],
      key: "mcpServers",
      scope: "user",
      memoCandidates: [join(home, ".gemini", "GEMINI.md"), join(appdata, "gemini", "GEMINI.md")],
      memoScope: "user",
    },
    {
      id: "qwen",
      label: "Qwen Code",
      candidates: [join(home, ".qwen", "settings.json")],
      key: "mcpServers",
      scope: "user",
      memoCandidates: [join(home, ".qwen", "QWEN.md")],
      memoScope: "user",
    },
    {
      id: "kiro",
      label: "Kiro IDE",
      candidates: [join(home, ".kiro", "settings", "mcp.json")],
      key: "mcpServers",
      scope: "user",
      memoCandidates: [
        join(home, ".kiro", "steering", "zemory-memory.md"),
        join(projectRoot, ".kiro", "steering", "zemory-memory.md"),
      ],
      memoScope: "user",
    },
    {
      id: "antigravity",
      label: "Antigravity CLI",
      candidates: [join(home, ".gemini", "config", "mcp_config.json")],
      key: "mcpServers",
      scope: "user",
      // Antigravity loads `~/.gemini/GEMINI.md` — the SAME file as Gemini CLI, so declaring both
      // is still safe: the block has markers so the second time only updates that very block, no duplication.
      memoCandidates: [join(home, ".gemini", "GEMINI.md")],
      memoScope: "user",
    },
  ];
  const inProject = (p: string) => p.toLowerCase().startsWith(projectRoot.toLowerCase());
  /** Pick where to put the instruction: ① existing file → ② existing folder (agent installed) → ③ a path
   *  INSIDE the repo (always creatable) → ④ give up. Step ③ is the difference from `pickPath`: for a config
   *  file "no folder yet" means the agent is not installed so skip it; but a rule inside the user's own
   *  repo is fine to create, and it is the only path left for Cursor/Kiro
   *  when the machine-wide one is not built. */
  const pickMemo = (candidates: string[]): string | null => {
    if (!candidates.length) return null;
    return (
      candidates.find((c) => existsSync(c)) ??
      candidates.find((c) => existsSync(dirname(c))) ??
      candidates.find((c) => inProject(c)) ??
      null
    );
  };
  return raw.map((r) => {
    // An agent may have candidates in BOTH places (Cursor/Kiro: machine-wide rule or the repo's
    // rule). The right to "create the folder" must follow the CHOSEN PATH, not a pre-declared label:
    // inside the user's repo creating a folder is normal, while building a tree in the home of an
    // agent that is not installed leaves junk.
    const memo = pickMemo(r.memoCandidates);
    return {
      ...r,
      path: pickPath(r.candidates, r.scope),
      memo,
      memoScope: memo && inProject(memo) ? ("project" as const) : r.memoScope,
    };
  });
}

/** Agents that CANNOT be declared via the table above — give name + reason instead of skipping silently.
 *  Silence makes the user think zemory does not support them; saying it lets them know to declare by hand. */
export const UNSUPPORTED: { id: string; why: string }[] = [
  { id: "codex", why: "its config is TOML (config.toml), not JSON — it needs a writer of its own" },
  { id: "opencode", why: "it uses the key `mcp` with another entry shape (`type: local`), not `mcpServers`" },
  { id: "pi", why: "connected by a plugin package, not by an MCP config file" },
];

/** Portable launch line: the one a repo file (`.mcp.json`) carries to every machine. */
const SERVER_ENTRY = { command: "zemory", args: ["mcp"] };

export interface ServerEntry {
  command: string;
  args: string[];
}

/** The launch line written for one target.
 *
 *  A per-machine config gets absolute paths: node itself plus the script that answers `mcp`. A bare `zemory` is a
 *  `zemory.cmd` shim on Windows (npm global and the Docker host shim alike), and a GUI app that spawns it without a shell
 *  cannot run a `.cmd` (Claude Desktop: "Server disconnected", 2026-11-05). On a Docker machine the host shim sets
 *  `ZEMORY_MCP_ENTRY` to itself, so the line runs the shim, which forwards `mcp` into the container. A project file
 *  stays portable: it travels with the repo to machines where those paths do not exist. */
export function serverEntry(
  scope: "project" | "user",
  env: NodeJS.ProcessEnv = process.env,
  execPath: string = process.execPath,
  script: string | undefined = process.argv[1],
): ServerEntry {
  const entry = env.ZEMORY_MCP_ENTRY || script;
  if (scope === "project" || !entry) return { ...SERVER_ENTRY, args: [...SERVER_ENTRY.args] };
  return { command: execPath, args: [resolve(entry), "mcp"] };
}

/** An entry that names a file no longer on disk (the program, or the script it runs): the agent cannot start it.
 *  Only absolute paths are checked; a bare command name is resolved by the agent's PATH and cannot be judged here. */
export function entryBroken(entry: unknown, exists: (p: string) => boolean = existsSync): boolean {
  if (!entry || typeof entry !== "object") return false;
  const e = entry as { command?: unknown; args?: unknown };
  const paths = [e.command, ...(Array.isArray(e.args) ? e.args : [])].filter(
    (p): p is string => typeof p === "string" && isAbsolute(p) && (p === e.command || /\.(c|m)?js$/i.test(p)),
  );
  return paths.some((p) => !exists(p));
}

/** Claude Code's own per-machine file: `claude mcp add -s user` writes the zemory line at the top of it (`mcpServers`).
 *  zemory only judges that line, it does not write the file: Claude Code holds it open and rewrites it. */
export const CLAUDE_USER_CONFIG = (): string => join(homedir(), ".claude.json");

export type UserLineState = "absent" | "wired" | "file-missing" | "docker-on-native" | "native-on-docker";

/** The zemory line of ~/.claude.json judged against the install this machine runs. Measured 2026-11-23: the laptop moved
 *  from Docker to native on 19/11 and its line kept running the Docker host shim, which refuses on a native machine and
 *  exits at once; every session went four days without zemory's MCP tools and nothing said so, because `setup mcp` looked
 *  only at the repo's `.mcp.json`. `runtime` is the machine's choice (`~/.zemory/install.json`), null when unknown. */
export function claudeUserLine(
  cfg: unknown,
  runtime: "docker" | "native" | null,
  exists: (p: string) => boolean = existsSync,
): { state: UserLineState; entry?: ServerEntry } {
  const servers = cfg && typeof cfg === "object" ? (cfg as { mcpServers?: unknown }).mcpServers : undefined;
  const raw = servers && typeof servers === "object" ? (servers as Record<string, unknown>).zemory : undefined;
  if (!raw || typeof raw !== "object") return { state: "absent" };
  const e = raw as { command?: unknown; args?: unknown };
  const entry: ServerEntry = { command: String(e.command ?? ""), args: Array.isArray(e.args) ? e.args.map(String) : [] };
  if (entryBroken(entry, exists)) return { state: "file-missing", entry };
  const parts = [entry.command, ...entry.args];
  if (runtime === "native" && parts.some((p) => /(^|[\\/])host-cli\.mjs$/i.test(p))) return { state: "docker-on-native", entry };
  if (runtime === "docker" && parts.some((p) => /[\\/]dist[\\/]cli\.js$/i.test(p))) return { state: "native-on-docker", entry };
  return { state: "wired", entry };
}

export interface MergeResult {
  next: Record<string, unknown>;
  changed: boolean;
  reason: "added" | "already" | "replaced";
}

/** Merge the zemory declaration into an existing config JSON — a PURE FUNCTION, does not touch disk.
 *
 *  Split out so it can be tested: this is the easiest place to break the user's file (deleting another server,
 *  or overwriting config they edited by hand). Keep every unknown key at every level. */
export function mergeServerConfig(
  existing: Record<string, unknown>,
  key: string,
  name = "zemory",
  force = false,
  entry: ServerEntry = SERVER_ENTRY,
  exists: (p: string) => boolean = existsSync,
): MergeResult {
  const servers = { ...((existing[key] as Record<string, unknown>) ?? {}) };
  const had = Object.prototype.hasOwnProperty.call(servers, name);
  // a declared entry is the user's to keep, unless it points at a file that is gone: then it cannot start, and
  // keeping it only keeps the agent's "Server disconnected" (the old install path, 2026-11-05)
  if (had && !force && !entryBroken(servers[name], exists)) return { next: existing, changed: false, reason: "already" };
  servers[name] = { ...entry, args: [...entry.args] };
  return { next: { ...existing, [key]: servers }, changed: true, reason: had ? "replaced" : "added" };
}

export interface WriteReport {
  target: AgentTarget;
  wrote: boolean;
  reason: MergeResult["reason"] | "no-parent-dir" | "bad-json";
  backup?: string;
}

/** Write the declaration into EXACTLY ONE agent. Does not create the folder tree of an agent that is not installed. */
export function wireAgent(target: AgentTarget, force = false): WriteReport {
  if (!target.path) return { target, wrote: false, reason: "no-parent-dir" };
  const parent = dirname(target.path);
  const fileExists = existsSync(target.path);
  if (!fileExists && !existsSync(parent)) {
    // Project scope ⇒ creating the folder is fine (we are inside the user's repo); user scope
    // NOT: a missing folder means that agent is not installed, building a tree for it leaves junk.
    if (target.scope !== "project") return { target, wrote: false, reason: "no-parent-dir" };
    mkdirSync(parent, { recursive: true });
  }
  let current: Record<string, unknown> = {};
  if (fileExists) {
    try {
      const parsed = JSON.parse(readFileSync(target.path, "utf8"));
      if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) current = parsed;
      else return { target, wrote: false, reason: "bad-json" };
    } catch {
      // Broken file ⇒ STOP. Overwriting a JSON file that cannot be parsed deletes the user's config.
      return { target, wrote: false, reason: "bad-json" };
    }
  }
  const merged = mergeServerConfig(current, target.key, "zemory", force, serverEntry(target.scope));
  if (!merged.changed) return { target, wrote: false, reason: merged.reason };
  let backup: string | undefined;
  if (fileExists) {
    backup = `${target.path}.bak`;
    copyFileSync(target.path, backup);
  }
  writeFileSync(target.path, JSON.stringify(merged.next, null, 2) + "\n", "utf8");
  return { target, wrote: true, reason: merged.reason, backup };
}

// ─── Memory protocol: tell the agent WHEN to call memory ────────────────────────────
//
// Declaring the server only gives the agent the tool. What decides whether it CALLS it is the instruction sitting
// in the standing instruction file — for Cursor/Windsurf/Qwen/Gemini the project's `AGENTS.md`
// is not sure to be loaded, so the tool exists but the agent does not know when to use it.
//
// Written in English: this is text for the AGENT to read, not docs for people
// (`02_RULES §Language` — docs in Vietnamese, what agents/code read in English).

export const PROTOCOL_BEGIN = "<!-- zemory:memory-protocol -->";
export const PROTOCOL_END = "<!-- /zemory:memory-protocol -->";

/** Body of the block. Short on purpose: it sits in the context of EVERY session of that agent. */
export const MEMORY_PROTOCOL = `## zemory — memory protocol

This machine has a local cross-session memory (zemory MCP server). Use it instead of asking
the user to re-explain work you could look up.

- **Starting or resuming work in a project** → call \`memory_context\` first. Cheap, read-only.
- **Anything that may have been discussed, decided, or hit before** — "we tried X", "why is Y
  like this", an error that looks familiar → \`memory_search\`, then \`memory_show\` on the hits
  worth reading in full. Snippets are deliberately short; never conclude from one you did not open.
- **Before acting on a rule, convention or past decision — and always before saying "we never
  did X"** → \`changelog_search\`. A hit flagged \`supersededBy\` is DEAD: read the newer entry
  and follow that one. This is the only surface that knows a decision was reversed.
- **Before proposing or changing a design** → \`plan_search\` / \`plan_show\`.
- **Empty or surprising result** → \`project_current\` (wrong scope?) then \`memory_stats\`
  (empty store?). An empty store and a bad query look identical from \`memory_search\`.
- **Right after your context was COMPACTED or summarised** — details you had are gone, and a
  summary reads like knowledge you still have → call \`memory_context\` (and \`memory_search\`
  for the specifics) to rebuild the real state BEFORE continuing. zemory kept the full session
  on disk even though your context did not. Never continue from the summary alone.

Everything here is local and read-only. Nothing is sent anywhere.`;

export function protocolBlock(): string {
  return `${PROTOCOL_BEGIN}\n${MEMORY_PROTOCOL}\n${PROTOCOL_END}`;
}

export interface ProtocolMerge {
  next: string;
  changed: boolean;
  reason: "added" | "updated" | "already" | "broken-marker";
}

/** Insert/update the instruction block in a user's markdown file — a PURE FUNCTION.
 *
 *  Anchored by a pair of markers so the next run OVERWRITES exactly the old block instead of appending a second copy
 *  (running `setup mcp` three times and getting three blocks is the classic bug of append-to-end-of-file).
 *  Every word the user wrote outside the markers is untouched. */
export function mergeProtocol(existing: string): ProtocolMerge {
  const block = protocolBlock();
  const b = existing.indexOf(PROTOCOL_BEGIN);
  const e = existing.indexOf(PROTOCOL_END);
  if (b >= 0 && e < 0) {
    // Opened but not closed ⇒ someone cut the file. Guessing where it ends is guessing into the user's text;
    // stop and report, exactly the rule "not verified means not yet fact".
    return { next: existing, changed: false, reason: "broken-marker" };
  }
  if (b >= 0 && e > b) {
    const next = existing.slice(0, b) + block + existing.slice(e + PROTOCOL_END.length);
    return next === existing
      ? { next: existing, changed: false, reason: "already" }
      : { next, changed: true, reason: "updated" };
  }
  if (!existing.trim()) return { next: `${block}\n`, changed: true, reason: "added" };
  const pad = existing.endsWith("\n\n") ? "" : existing.endsWith("\n") ? "\n" : "\n\n";
  return { next: `${existing}${pad}${block}\n`, changed: true, reason: "added" };
}

export interface ProtocolReport {
  target: AgentTarget;
  path: string | null;
  wrote: boolean;
  reason: ProtocolMerge["reason"] | "no-parent-dir" | "unsupported";
  backup?: string;
}

/** Cursor only loads a rule file each session when it declares `alwaysApply` itself. A new .mdc file
 *  missing this frontmatter just sits there — written yet read by no one. */
const MDC_FRONTMATTER = "---\nalwaysApply: true\n---\n\n";

/** Write the instruction into the instruction file of EXACTLY ONE agent. The same three safeguards as `wireAgent`:
 *  does not build the folder tree of an agent that is not installed · backs up `.bak` · does not overwrite what the user wrote. */
export function writeProtocol(target: AgentTarget): ProtocolReport {
  if (!target.memoCandidates.length) return { target, path: null, wrote: false, reason: "unsupported" };
  if (!target.memo) return { target, path: null, wrote: false, reason: "no-parent-dir" };
  const path = target.memo;
  const parent = dirname(path);
  const fileExists = existsSync(path);
  if (!fileExists && !existsSync(parent)) {
    if (target.memoScope !== "project") return { target, path, wrote: false, reason: "no-parent-dir" };
    mkdirSync(parent, { recursive: true });
  }
  const current = fileExists ? readFileSync(path, "utf8") : path.endsWith(".mdc") ? MDC_FRONTMATTER : "";
  const merged = mergeProtocol(current);
  if (!merged.changed) return { target, path, wrote: false, reason: merged.reason };
  let backup: string | undefined;
  if (fileExists) {
    backup = `${path}.bak`;
    copyFileSync(path, backup);
  }
  writeFileSync(path, merged.next, "utf8");
  return { target, path, wrote: true, reason: merged.reason, backup };
}

/** Instruction state: installed · OLD version installed · not installed · not applicable. */
export function inspectProtocol(
  target: AgentTarget,
): "installed" | "stale" | "absent" | "no-file" | "unsupported" | "broken-marker" {
  if (!target.memoCandidates.length) return "unsupported";
  if (!target.memo || !existsSync(target.memo)) return "no-file";
  const text = readFileSync(target.memo, "utf8");
  if (!text.includes(PROTOCOL_BEGIN)) return "absent";
  if (!text.includes(PROTOCOL_END)) return "broken-marker";
  return text.includes(protocolBlock()) ? "installed" : "stale";
}

/** Current state of a target: has zemory been declared yet. */
export function inspectAgent(target: AgentTarget): "wired" | "stale" | "present-not-wired" | "no-file" | "bad-json" {
  if (!target.path || !existsSync(target.path)) return "no-file";
  try {
    const parsed = JSON.parse(readFileSync(target.path, "utf8")) as Record<string, unknown>;
    const servers = (parsed?.[target.key] as Record<string, unknown>) ?? {};
    if (!Object.prototype.hasOwnProperty.call(servers, "zemory")) return "present-not-wired";
    return entryBroken(servers.zemory) ? "stale" : "wired";
  } catch {
    return "bad-json";
  }
}
