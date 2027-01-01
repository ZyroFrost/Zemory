// Periodic repo sweep (plan/28 §0q): the daemon runs the read-only checks a session runs by hand — conform · validate ·
// todo verify — over every registered repo, and keeps the verdict in one state file. It reports, never fixes: the rail's
// gates chip (`/repo-gates`) adds these lines to each repo's gaps. `zemory gates --all` stays the live measurement of
// wiring; this sweep covers what that one does not run.
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { loadContext, readMarker } from "../core/config.js";
import { currentMemoryDir } from "../memory/db.js";
import { listKnownProjects } from "../projects.js";
import { repoGateLines, repoGates, type RepoGates } from "./repo-gates.js";
import { writeJsonAtomic } from "../util/fs-atomic.js";
import { conform } from "./conform.js";
import { verifyTodo } from "./todo-verify.js";
import { validate } from "./validate.js";
import { toHostPath, toLocalPath } from "../util/hostpath.js";
import { getTreeRoots, splitRoots } from "../config/settings.js";
import { checkLayout } from "./layout.js";
import { otherMachineGates } from "./machine-gates.js";
import { measurePlaces, placeDrift, toolsOnSystemDrive, type Place, type PlaceDrift } from "./machine-places.js";

export interface SweepCheck {
  /** Count of red findings (conform blocking · validate errors · todo findings). */
  count: number;
  /** The first finding, so the chip can say what to look at without a second call. */
  first?: string;
}

export interface SweepRow {
  root: string;
  name: string;
  conform?: SweepCheck;
  validate?: SweepCheck;
  todo?: SweepCheck;
  /** For the keeper (jobs/keeper.ts), the chips have their own columns: gates the repo should run and does not (docs/repo-gates.ts) · parts of HS
   *  edited by hand here (docs/harness-updates.ts). */
  gates?: SweepCheck;
  edited?: SweepCheck;
  /** A check that threw — reported as such, never read as "clean". */
  failed?: string[];
}

/** The machine's data tree against the disk standard (Struc_Disk_Data and the region levels), from the same sweep. */
export interface SweepLayout {
  root: string;
  count: number;
  /** The off-standard paths with their fix, the first few - what the session-start notice names. */
  items: Array<{ path: string; check: string; fix: string }>;
}

export interface SweepState {
  version: 1;
  at: string;
  rows: SweepRow[];
  /** Absent = no tree root declared on this machine (`zemory conform --layout --set-root`), or the check threw (`layoutFailed`). */
  layout?: SweepLayout;
  layoutFailed?: string;
  /** Where this machine's things stand, and those a paired machine reaches by another path (machine-places.ts). */
  places?: Place[];
  drift?: PlaceDrift[];
}

/**
 * The disk standard measured on the declared tree root - 01/12: D:\Tools sat off the standard for 13 days because
 * `zemory conform --layout` ran only by hand. Blocking findings only; null = no root declared, or the root is not reachable.
 */
export function sweepLayout(roots: string | string[] = getTreeRoots()): SweepLayout | null {
  // every declared root is a whole tree (Struc_Disk_Data §One logical tree); an unreachable one (a drive unplugged) is skipped
  // the declared root is a host path; in the container it is read through the data-root mount (as `conform --layout` does)
  const reach = (typeof roots === "string" ? splitRoots(roots) : roots).filter((r) => existsSync(toLocalPath(r)));
  if (!reach.length) return null;
  const found = reach.flatMap((r) => checkLayout(toLocalPath(r), "drive").findings.filter((f) => f.level === "blocking"));
  return { root: reach.join(" · "), count: found.length, items: found.slice(0, 10).map((f) => ({ path: toHostPath(f.path), check: f.check, fix: f.fix })) };
}

export function repoSweepFile(): string {
  return join(currentMemoryDir(), "repo-sweep.json");
}

export function loadRepoSweep(file = repoSweepFile()): SweepState | null {
  try {
    const v = JSON.parse(readFileSync(file, "utf8")) as Partial<SweepState>;
    return v && v.version === 1 && Array.isArray(v.rows) ? (v as SweepState) : null;
  } catch {
    return null;
  }
}

/** The chips measure every few minutes, the sweep every six hours: what a chip just measured goes into the stored rows, so the keeper sees a mark as
 *  soon as the person does. Read right before it is written: the keeper and the sweep write this file too. */
export function noteInSweep(measured: (row: SweepRow) => Partial<SweepRow>, file = repoSweepFile()): void {
  const s = loadRepoSweep(file), rows = s?.rows.map((r) => ({ ...r, ...measured(r) }));
  if (s && JSON.stringify(rows) !== JSON.stringify(s.rows)) writeJsonAtomic(file, { ...s, rows });
}
const gateCheck = (g: RepoGates): SweepCheck => ({ count: g.gaps, ...(g.gaps ? { first: repoGateLines(g)[0] } : {}) });

/** Sweep one repo. Every check runs on its own: one that throws is named in `failed`, the others still report. */
export function sweepRepo(root: string, name: string): SweepRow | null {
  if (!readMarker(root)) return null;
  // the row is looked up by the host's path (the cockpit's project key); `root` is where the files are opened here
  const row: SweepRow = { root: toHostPath(root), name };
  const failed: string[] = [];
  try {
    const items = conform(root).items.filter((i) => i.level === "blocking");
    row.conform = { count: items.length, ...(items[0] ? { first: `${items[0].title} [${items[0].check}]` } : {}) };
  } catch (e) {
    failed.push(`conform: ${(e as Error).message}`);
  }
  try {
    const errs = validate(loadContext(root), { paths: false }).issues.filter((i) => i.level === "error");
    row.validate = { count: errs.length, ...(errs[0] ? { first: errs[0].msg } : {}) };
  } catch (e) {
    failed.push(`validate: ${(e as Error).message}`);
  }
  try {
    const f = verifyTodo(root).findings;
    row.todo = { count: f.length, ...(f[0] ? { first: `${f[0].title} — ${f[0].detail}` } : {}) };
  } catch (e) {
    failed.push(`todo verify: ${(e as Error).message}`);
  }
  try {
    const g = repoGates(root, name);
    if (g) row.gates = gateCheck(g);
  } catch (e) {
    failed.push(`gates: ${(e as Error).message}`);
  }
  if (failed.length) row.failed = failed;
  return row;
}

/** Sweep every registered repo and write the state file. Runs in a worker (jobs/fnworker): it reads many files. */
export function sweepRepos(file = repoSweepFile()): { repos: number; red: number } {
  const rows: SweepRow[] = [];
  for (const p of listKnownProjects()) {
    if (!existsSync(p.local)) continue;
    const r = sweepRepo(p.local, p.name);
    if (r) rows.push(r);
  }
  const state: SweepState = { version: 1, at: new Date().toISOString(), rows };
  try {
    const layout = sweepLayout(), places = (state.places = measurePlaces()), tools = toolsOnSystemDrive(places);
    state.drift = placeDrift(places, otherMachineGates());
    if (layout) state.layout = { ...layout, count: layout.count + tools.length, items: [...layout.items, ...tools] };
  } catch (e) {
    state.layoutFailed = (e as Error).message; // reported as not checked, never read as clean
  }
  writeJsonAtomic(file, state);
  return { repos: rows.length, red: rows.filter((r) => sweepLines(r).length).length };
}

/** One line per red check, English (CLI output rule). Empty = the sweep found nothing. */
export function sweepLines(r: SweepRow): string[] {
  const out: string[] = [];
  const line = (c: SweepCheck | undefined, what: string, cmd: string): void => {
    if (c && c.count) out.push(`${what}: ${c.count}${c.first ? ` — ${c.first.slice(0, 140)}` : ""} (\`zemory ${cmd}\`)`);
  };
  line(r.conform, "conform blocking", "conform");
  line(r.validate, "validate error(s)", "validate");
  line(r.todo, "todo verify finding(s)", "todo verify");
  for (const f of r.failed ?? []) out.push(`sweep check did not run — ${f.slice(0, 160)}`);
  return out;
}

export type RepoGateRow = RepoGates & { lines: string[]; sweep: SweepRow | null };

/**
 * Every registered repo's gates with the last sweep joined in: what the rail's gates chip shows. About 5 s over 20 repos
 * (measured 2026-10-20), all synchronous file reads — the daemon runs it in a worker so the cockpit never freezes on it.
 */
export function repoGateRows(): RepoGateRow[] {
  const rows: RepoGateRow[] = [], gates = new Map<string, SweepCheck>();
  const swept = new Map((loadRepoSweep()?.rows ?? []).map((r) => [r.root, r]));
  for (const proj of listKnownProjects()) {
    if (!existsSync(proj.local)) continue;
    const g = repoGates(proj.local, proj.name);
    if (!g) continue;
    // null = not swept yet (new repo, or the first sweep has not run) — shown as "—", never as clean. The UI labels the row
    // through i18n; `lines` keeps the English CLI text for `zemory gates`-style readers.
    rows.push(joinSweep(g, swept.get(proj.root) ?? null));
    gates.set(proj.root, gateCheck(g));
  }
  noteInSweep((r) => (gates.has(r.root) ? { gates: gates.get(r.root) } : {}));
  return rows;
}

/**
 * One repo's gates with its sweep joined in. `gaps` counts the GATES only: the sweep reports the repo's content (a stale
 * TODO line, an unwritten constitution frame, a conform finding), not a missing gate, so it is shown in its own column and
 * listed in `lines` but never makes a repo count as "has a hole" on the chip or in the dialog's tally.
 */
export function joinSweep(g: RepoGates, row: SweepRow | null): RepoGateRow {
  return { ...g, lines: [...repoGateLines(g), ...(row ? sweepLines(row) : [])], sweep: row };
}
