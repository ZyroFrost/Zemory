import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";

/**
 * A path a slot forbids in a repo (gate.json › conform › forbid): `{ path, unless?, why? }`. The path must not exist unless
 * every condition of `unless` holds - each file of `contains` holds its text, each path of `missing` does not exist.
 * Slot Venv_108_Venv: `.venv/` is forbidden unless AGENTS.md says the repo runs cut off and config/runtime.json is absent.
 */
export interface SlotForbid {
  path?: unknown;
  why?: unknown;
  unless?: { contains?: Record<string, unknown>; missing?: unknown };
}

function excused(root: string, u: SlotForbid["unless"]): boolean {
  if (!u || typeof u !== "object") return false;
  for (const [rel, needle] of Object.entries(u.contains ?? {})) {
    const f = join(root, rel);
    if (typeof needle !== "string" || !existsSync(f) || !readFileSync(f, "utf8").includes(needle)) return false;
  }
  for (const rel of Array.isArray(u.missing) ? u.missing : []) {
    if (typeof rel === "string" && existsSync(join(root, rel))) return false;
  }
  return true;
}

/** The findings of `forbid`: one per forbidden path that exists and is not excused. */
export function slotForbidFailures(root: string, forbid: unknown): string[] {
  const out: string[] = [];
  for (const f of Array.isArray(forbid) ? (forbid as SlotForbid[]) : []) {
    if (!f || typeof f.path !== "string" || !existsSync(join(root, f.path))) continue;
    if (excused(root, f.unless)) continue;
    out.push(`${f.path} must not exist${typeof f.why === "string" && f.why ? ` (${f.why})` : ""}`);
  }
  return out;
}
