// The plugin contract: capability slots, lifecycle events, and the Module shape.
// Everything pluggable in zemory implements `Module`. The core never changes when
// a new capability is added — you add a module that fills a slot.

/** A capability slot. Exactly ONE provider (module) may fill each slot. */
export type Capability =
  | "memory"
  | "search"
  | "harness"
  | "health";

/** Lifecycle events the core emits; modules subscribe via `Module.hooks`. */
export type HookEvent =
  | "session_start"
  | "before_write"
  | "after_write"
  | "threshold"
  | "on_demand";

/** Which of the TWO structure standards applies (03_STRUCTURE):
 *  "app" (§1–6, default — runnable code) | "non-app" (§7 — deliverable assets:
 *  BI/report, data, docs-only, design; e.g. powerbi_duana). */
export type StructureProfile = "app" | "non-app";

/** EVERY path of the harness in a repo — ADAPT v2 · N2 ("every path is a parameter").
 *
 *  Before v2, these paths were constants scattered across the code (`docs/agent`, `docs/plan`,
 *  `.claude/skills`), so the harness could only live in exactly one place. Any repo that already owned
 *  `docs/` broke the tool. Now they are DATA, resolved once through `harnessPaths()`.
 *  Absolute paths, so callers do not have to join them themselves. */
export interface HarnessPaths {
  /** Home of the 01..06 set. */
  agent: string;
  /** Home of `docs/plan/NN_*.md` (specs). */
  plan: string;
  /** Where cold changelog/TODO entries move to. */
  archive: string;
  /** Skill playbooks. Outside the harness folder because the agent's RUNTIME demands that place
   *  (Claude Code only reads `.claude/skills`), not because zemory chose it. */
  skills: string;
  /** The two entry doors at the repo root — pure pointers into `agent`. */
  entries: string[];
  /** The TODO ledger: `04_TODO.md`, or the name an older layout gave it while the repo still has that one. */
  todo: string;
  /** The changelog: `05_CHANGES.md`, or its older name while the repo still has that one. */
  changes: string;
}

/** Per-project config, loaded from `.harness.json` at the project root. */
export interface HarnessConfig {
  /** Path to the project's docs harness, relative to project root. */
  docs: string;
  /** ADAPT v2 · N1 — the ownership mark. Only files the harness generates carry this mark;
   *  no mark ⇒ the repo's own ⇒ read only. */
  generator?: string;
  /** ADAPT v2 — the path override table (relative to the repo root). A missing key
   *  is derived from `docs` the old way, so a 1.1.0 marker runs exactly as before. */
  paths?: Partial<Record<"agent" | "plan" | "archive" | "skills", string>> & { entries?: string[] };
  /** Which provider name fills each capability slot. */
  adapters: Partial<Record<Capability, string>>;
  /** Numeric thresholds (e.g. archive trigger line counts). */
  thresholds: Record<string, number>;
  /** Structure standard to validate against (default "app"). */
  profile?: StructureProfile;
  /** plan/28 §0h — the kit this repo was assembled from (`06_IDE_App_Memory`); present ⇒ folder harness, sync assembles
   *  from the parts store. */
  kit?: string;
  /** Brownfield role mapping: role -> existing file (optional). */
  roles?: Record<string, string>;
  /** plan/21 — dead-path check. `roots` = the only places a path is JUDGED under (positive filter;
   *  everything else is listed as "unresolved", never "dead"). Absent ⇒ roots = [project root].
   *  Named `pathCheck`, not `paths`: `paths` above is ADAPT v2's harness-location table. */
  /** `dictionary`: repo-relative folders whose files are a standard written FOR OTHER repos (their relative paths name
   *  places in those repos) — e.g. `content/standard/` in a data-warehouse repo that ships the department standard. */
  pathCheck?: { roots?: string[]; exclude?: string[]; maxFileKB?: number; dictionary?: string[] };
}

/** Shared context handed to every module call. */
export interface Context {
  /** Absolute project root (dir containing .harness.json), where this process opens it - a mount in the Docker
   *  container (util/hostpath.ts). */
  projectRoot: string;
  /** The same root as the HOST writes it: what the store keys a project by (doc index, memory scope). Absent = projectRoot. */
  hostRoot?: string;
  /** Absolute path to the docs harness dir. */
  docsDir: string;
  config: HarnessConfig;
  log: (msg: string) => void;
}

/** Result of a module health check (used by `zemory doctor`). */
export interface HealthReport {
  ok: boolean;
  detail: string;
}

/** A pluggable unit. Fills exactly one capability slot; may react to hooks. */
export interface Module {
  /** Unique module name (the provider name referenced in config.adapters). */
  name: string;
  /** The capability slot this module provides. */
  provides: Capability;
  /** Lifecycle events this module reacts to. */
  hooks?: HookEvent[];
  /** Optional one-time setup. */
  init?(ctx: Context): void | Promise<void>;
  /** Handle a lifecycle event the module subscribed to. */
  onHook?(event: HookEvent, ctx: Context, payload?: unknown): void | Promise<void>;
  /** On-demand invocation: the router routes capability calls here. */
  run?(ctx: Context, op: string, payload?: unknown): unknown | Promise<unknown>;
  /** Health check surfaced by `zemory doctor`. */
  check?(ctx: Context): HealthReport | Promise<HealthReport>;
}
