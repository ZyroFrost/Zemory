import { spawnSync } from "node:child_process";
import { existsSync, readdirSync, readFileSync } from "node:fs";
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

// The folders a `dir` names: a `*` part stands for every sub-folder there ("tasks/<any>/pipeline" = each case's pipeline).
function expandDir(root: string, dir: string): string[] {
  let found = [""];
  for (const part of dir.split("/").filter(Boolean)) {
    found = found.flatMap((d) => part !== "*" ? [d ? `${d}/${part}` : part]
      : existsSync(join(root, d)) ? readdirSync(join(root, d), { withFileTypes: true }).filter((e) => e.isDirectory()).map((e) => d ? `${d}/${e.name}` : e.name) : []);
  }
  return found.filter((d) => existsSync(join(root, d)));
}

/** `names`: the files right inside `dir` that `select` picks must match `match` (Models_112: chain files `NN_<slug>.sql`). */
export function slotNameFailures(root: string, names: unknown): string[] {
  const out: string[] = [];
  for (const n of Array.isArray(names) ? (names as { dir?: unknown; select?: unknown; match?: unknown; why?: unknown }[]) : []) {
    if (!n || typeof n.dir !== "string" || typeof n.match !== "string") continue;
    let sel: RegExp, ok: RegExp;
    try { sel = new RegExp(typeof n.select === "string" ? n.select : "."); ok = new RegExp(n.match); } catch { continue; } // fail-open
    for (const dir of expandDir(root, n.dir)) for (const e of readdirSync(join(root, dir), { withFileTypes: true })) {
      if (e.isFile() && sel.test(e.name) && !ok.test(e.name)) out.push(`${dir}/${e.name} is not named ${n.match}${typeof n.why === "string" && n.why ? ` (${n.why})` : ""}`);
    }
  }
  return out;
}

/** Outside a git work tree (a gate example's folder): the root `.gitignore` names the path, as `p`, `p/`, `/p` or `/p/`. */
function listedInGitignore(root: string, path: string): boolean {
  const f = join(root, ".gitignore");
  if (!existsSync(f)) return false;
  const want = path.replace(/^\/+|\/+$/g, "");
  return readFileSync(f, "utf8").split(/\r?\n/).some((l) => l.trim().replace(/^\/+|\/+$/g, "") === want);
}

/**
 * `ignored`: nothing under a path enters git (Workspaces_169: output is data, never code). In a work tree: no file under it is
 * tracked - a repo may ignore by patterns below the folder (three department repos ignore `data/*` piece by piece, nothing
 * tracked). Outside one (a gate example's folder): the root `.gitignore` names the path.
 */
export function slotIgnoredFailures(root: string, ignored: unknown): string[] {
  const out: string[] = [];
  for (const g of Array.isArray(ignored) ? (ignored as { path?: unknown; why?: unknown }[]) : []) {
    if (!g || typeof g.path !== "string" || !existsSync(join(root, g.path))) continue;
    const r = spawnSync("git", ["ls-files", "--", g.path], { cwd: root, windowsHide: true, encoding: "utf8" });
    const tracked = r.status === 0 ? r.stdout.split("\n").filter(Boolean).length : -1; // -1: not a work tree
    const ok = tracked === 0 || (tracked < 0 && listedInGitignore(root, g.path));
    if (!ok) out.push(`${g.path} ${tracked > 0 ? `has ${tracked} file(s) tracked by git` : "is not ignored by git"}${typeof g.why === "string" && g.why ? ` (${g.why})` : ""}`);
  }
  return out;
}

/** Every path rule of a slot's `conform` block: forbid · names · ignored. */
export function slotRuleFailures(root: string, c: { forbid?: unknown; names?: unknown; ignored?: unknown }): string[] {
  return [...slotForbidFailures(root, c.forbid), ...slotNameFailures(root, c.names), ...slotIgnoredFailures(root, c.ignored)];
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
