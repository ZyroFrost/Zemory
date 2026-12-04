// plan/28 §0m — the gate of a Basic set: a machine with no zemory and possibly no Node and no Git. Two layers the host runs
// on a bare Windows machine (measured 14/10 with the native host binary):
//   ① native permissions (`permissions.ask` / `deny` in .claude/settings.json), taken from each rule's gate.json › native;
//   ② one PreToolUse hook in Windows PowerShell 5.1 that answers with the JSON decision — exit code 2 alone does not block
//      on a machine without Git, a Node hook does not run at all where Node is missing (and the host says nothing).
// A rule's own hook.cjs is Memory-only: a Basic set leaves it out (BASIC_DROP) and its text is read first instead.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { basicGuardSource } from "./basic-guard-src.js";
import { SHELF } from "./harness-names.js";
import type { Part } from "./store.js";

export const BASIC_GUARD_REL = ".claude/hooks/guard.ps1";
export const BASIC_SETTINGS_REL = ".claude/settings.json";
/** The files of a rule part a Basic set does not carry: the Node hooks (hook.cjs · hook_test.cjs · hook_names.cjs). */
export const BASIC_DROP = /(^|\/)hook([-_][a-z]+)?\.cjs$/;
export const BASIC_MATCHER = "Write|Edit|MultiEdit|NotebookEdit|Bash|PowerShell"; // shell writes too (Rule_Gate_21, 04/12)
/**
 * The hook command: anchored at the project root through CLAUDE_PROJECT_DIR, written without `$` so Git Bash, cmd and
 * PowerShell all pass it to powershell.exe unchanged. No variable (another host) ⇒ the path is relative to the working folder.
 */
export const BASIC_GUARD_COMMAND =
  `powershell -NoProfile -ExecutionPolicy Bypass -Command "& ([IO.Path]::Combine([string][Environment]::GetEnvironmentVariable('CLAUDE_PROJECT_DIR'), '${BASIC_GUARD_REL}'))"`;
/** Where the marker records the permission lines the assembly added, so a line the repo removed is not added back. */
const MARKER_KEY = "basic_native";

export { basicGuardSource };

/** The native permission lines the set's rules declare (`gate.json › native: { ask: [...], deny: [...] }`). */
export function nativeLines(parts: Part[]): { ask: string[]; deny: string[] } {
  const out = { ask: [] as string[], deny: [] as string[] };
  for (const p of parts.filter((x) => x.shelf === SHELF.rules)) {
    const f = join(p.dir, "gate.json");
    if (!existsSync(f)) continue;
    let n: { ask?: unknown; deny?: unknown } | undefined;
    try {
      n = (JSON.parse(readFileSync(f, "utf8")) as { native?: { ask?: unknown; deny?: unknown } }).native;
    } catch {
      continue;
    }
    for (const k of ["ask", "deny"] as const) {
      const v = n?.[k];
      if (Array.isArray(v)) for (const l of v) if (typeof l === "string" && !out[k].includes(l)) out[k].push(l);
    }
  }
  return out;
}

interface Settings {
  permissions?: { ask?: string[]; deny?: string[]; [k: string]: unknown };
  hooks?: { PreToolUse?: { matcher?: string; hooks?: { type?: string; command?: string }[] }[]; [k: string]: unknown };
  [k: string]: unknown;
}

/**
 * What the Basic host files would be after an assembly: the guard script, and settings.json with the set's permission
 * lines and the hook added. The permission lines are the repo's (plan/28 §0j): one the repo removed after an assembly
 * recorded it is not added back, its other lines and keys are kept as they are.
 */
export function basicHostFiles(root: string, parts: Part[]): { guard: string; settings: string; recorded: string[] } {
  const want = nativeLines(parts);
  const p = join(root, BASIC_SETTINGS_REL);
  let s: Settings = {};
  if (existsSync(p)) {
    try {
      s = JSON.parse(readFileSync(p, "utf8")) as Settings;
    } catch {
      s = {};
    }
  }
  let marker: Record<string, unknown>;
  try {
    marker = JSON.parse(readFileSync(join(root, "docs", ".harness.json"), "utf8")) as Record<string, unknown>;
  } catch {
    marker = {};
  }
  const before = new Set(Array.isArray(marker[MARKER_KEY]) ? (marker[MARKER_KEY] as unknown[]).map(String) : []);
  const recorded = new Set(before);
  const perms = { ...(s.permissions ?? {}) };
  for (const k of ["ask", "deny"] as const) {
    const list = Array.isArray(perms[k]) ? [...(perms[k] as string[])] : [];
    for (const l of want[k]) {
      const tag = `${k}:${l}`;
      if (!list.includes(l) && !before.has(tag)) list.push(l);
      recorded.add(tag);
    }
    if (list.length) perms[k] = list;
  }
  const hooks = { ...(s.hooks ?? {}) };
  const pre = Array.isArray(hooks.PreToolUse) ? [...hooks.PreToolUse] : [];
  if (!pre.some((e) => (e.hooks ?? []).some((h) => h.command === BASIC_GUARD_COMMAND))) {
    pre.push({ matcher: BASIC_MATCHER, hooks: [{ type: "command", command: BASIC_GUARD_COMMAND }] });
  }
  hooks.PreToolUse = pre;
  const next: Settings = { ...s, permissions: perms, hooks };
  return { guard: basicGuardSource(), settings: JSON.stringify(next, null, 2) + "\n", recorded: [...recorded].sort() };
}

/** True when the Basic host files on disk are what an assembly would write. */
export function basicHostCurrent(root: string, parts: Part[]): boolean {
  const f = basicHostFiles(root, parts);
  const read = (rel: string): string | null => (existsSync(join(root, rel)) ? readFileSync(join(root, rel), "utf8") : null);
  return read(BASIC_GUARD_REL) === f.guard && read(BASIC_SETTINGS_REL) === f.settings;
}

/** Write the Basic host files; returns the repo-relative paths written. */
export function writeBasicHost(root: string, parts: Part[], apply: boolean): string[] {
  const f = basicHostFiles(root, parts);
  const written: string[] = [];
  for (const [rel, text] of [[BASIC_GUARD_REL, f.guard], [BASIC_SETTINGS_REL, f.settings]] as const) {
    const p = join(root, rel);
    if (existsSync(p) && readFileSync(p, "utf8") === text) continue;
    if (apply) {
      mkdirSync(dirname(p), { recursive: true });
      writeFileSync(p, text);
    }
    written.push(rel);
  }
  const mp = join(root, "docs", ".harness.json");
  if (apply && existsSync(mp)) {
    try {
      const m = JSON.parse(readFileSync(mp, "utf8")) as Record<string, unknown>;
      const cur = Array.isArray(m[MARKER_KEY]) ? (m[MARKER_KEY] as unknown[]).map(String).sort() : [];
      if (f.recorded.length && JSON.stringify(cur) !== JSON.stringify(f.recorded)) {
        m[MARKER_KEY] = f.recorded;
        writeFileSync(mp, JSON.stringify(m, null, 2) + "\n");
      }
    } catch {
      /* an unreadable marker: the lines are written, only the record of them is not */
    }
  }
  return written;
}
