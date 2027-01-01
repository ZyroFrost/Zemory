// Where each thing of this machine stands, and what stands elsewhere on the person's other machines (01/01, a letter of the PC: one repo in two letter
// cases, one program on the system drive here and on the data drive there, and nobody had seen it). The law: Struc_Disk_Data § Several machines of one owner.
// The list travels in the file the gates chip already publishes for the other machine (machine-gates.ts): no new channel. The sweep measures it
// (repo-sweep.ts, 5 minutes after every start of the app, so after every update, then every 6 hours), `zemory conform --layout` at once.
import { existsSync, readdirSync, readFileSync, realpathSync } from "node:fs";
import { homedir } from "node:os";
import { basename, delimiter, dirname, join, parse, sep } from "node:path";
import { getTreeRoots } from "../config/settings.js";
import { currentMemoryDb, currentMemoryDir } from "../memory/db.js";
import { cliProgram } from "../platform/cli-program.js";
import { listKnownProjects } from "../projects.js";

/** One thing and the path it is reached by; kind and name, letter case aside, say what is the same thing on another machine. */
export interface Place {
  kind: "repo" | "program" | "tool" | "config" | "memory";
  name: string;
  path: string;
  /** Its other paths in the same tree: a link point on another drive that stands for the same folder. */
  also?: string[];
}

export interface PlaceDrift extends Pick<Place, "kind" | "name"> {
  here: string;
  there: string;
  host: string;
  /** `case` = the same path in other letters. */
  how: "place" | "case";
  /** The machine whose copy is off the standard (on the system drive, the other one not); "" = the standard does not tell. */
  move: "here" | "there" | "";
}

const PROFILE = "%USERPROFILE%";
/** What a command line starts by its name, and a person or an agent installs (Docker and WSL are forced onto the system drive: Struc_Disk_Data). */
const TOOLS = ["claude", "codex", "node", "git", "python", "uv", "gh", "cargo", "code"];
/** Groups of `Software\` that hold no installed program (Software_150, Software_177). */
const NO_PROGRAM = /^(Cache|Drivers|Fonts)$/i;
/** A runtime keeps one folder per version: another version is no other place. */
const anyVersion = (p: string): string => p.replace(/\\v?\d+(?:\.\d+)+(?=\\|$)/g, "\\<version>");
/** What makes a thing the same thing on another machine. */
export const placeId = (p: Pick<Place, "kind" | "name">): string => `${p.kind}:${p.name.toLowerCase()}`;
const onSystemDrive = (p: string): boolean => p.startsWith(PROFILE) || /^C:\\/i.test(p);

/** The places of this machine. In the Docker install the host's programs are out of sight and its paths are mounts: nothing is measured there. */
export function measurePlaces(roots = getTreeRoots(), repos = listKnownProjects().map((p) => p.root), path = process.env.PATH ?? "", home = homedir()): Place[] {
  if (process.env.ZEMORY_PATH_MAP) return [];
  const seen = new Map<string, string[]>(), out = new Map<string, Place>();
  const list = (d: string): string[] => {
    if (!seen.has(d)) try { seen.set(d, readdirSync(d)); } catch { seen.set(d, []); }
    return seen.get(d) ?? [];
  };
  /** The path in the letters the disk has, links not followed; a folder the disk does not name so (a short 8.3 name, no right to look) stays as given. */
  const spelled = (p: string): string => {
    let at = parse(p).root.toUpperCase();
    for (const s of p.slice(at.length).split(/[\\/]/).filter(Boolean)) at = join(at, list(at).find((n) => n.toLowerCase() === s.toLowerCase()) ?? s);
    return at;
  };
  const real = (p: string): string => { try { return realpathSync.native(p).toLowerCase(); } catch { return ""; } };
  /** A tree split over several drives is one tree: every path of it that stands for the thing, the first root's first. */
  const placed = (p: string): string[] => {
    const own = roots.find((r) => p.toLowerCase().startsWith(r.toLowerCase().replace(/[\\/]*$/, sep))), to = real(p), h = home.toLowerCase() + sep;
    const all = own && to ? roots.map((r) => join(r, p.slice(own.length))).filter((q) => real(q) === to) : [p];
    return all.map(spelled).map((at) => (at.toLowerCase().startsWith(h) ? PROFILE + at.slice(home.length) : at));
  };
  const add = (kind: Place["kind"], name: string, p: string): void => {
    const id = placeId({ kind, name });
    if (out.has(id)) return;
    const [at, ...also] = placed(p);
    out.set(id, { kind, name, path: at, ...(also.length ? { also } : {}) });
  };
  for (const r of repos) if (existsSync(r)) add("repo", basename(placed(r)[0]), r);
  const programs = (dir: string, deeper: boolean): void => {
    for (const n of list(dir)) {
      const p = join(dir, n);
      // a runtime kept one folder per version is known by its name and the version (`Python/3.12.10`, Software_149 § Naming)
      if (["App", "Setup", "Data"].some((s) => existsSync(join(p, s)))) add("program", /^\d+(\.\d+)+$/.test(n) ? `${basename(dir)}/${n}` : n, p);
      else if (deeper) programs(p, false);
    }
  };
  for (const r of roots) for (const g of list(join(r, "Software"))) if (!NO_PROGRAM.test(g)) programs(join(r, "Software", g), true);
  for (const r of roots) for (const n of list(join(r, "_ConfigVault"))) if (list(join(r, "_ConfigVault", n)).length) add("config", n, join(r, "_ConfigVault", n));
  for (const t of TOOLS) {
    const at = cliProgram(t, path);
    // one install of Git puts three of its folders on a PATH: the install is the thing
    if (at) add("tool", t, t === "git" ? at.replace(/[\\/](mingw64[\\/]bin|cmd|bin)[\\/]git\.exe$/i, "") : at);
  }
  const shims = path.split(delimiter).find((d) => d && existsSync(join(d, "zemory.cmd")));
  if (shims) add("tool", "npm-global", shims);
  add("memory", "Global Memory", dirname(currentMemoryDb()));
  add("memory", "zemory data", currentMemoryDir());
  return [...out.values()];
}

/** What both machines have and no path of one is a path of the other. */
export function placeDrift(here: Place[], machines: Array<{ host: string; places?: Place[] }>): PlaceDrift[] {
  const own = new Map(here.map((p) => [placeId(p), p])), paths = (p: Place): string[] => [p.path, ...(p.also ?? [])];
  const pair = (a: Place, b: Place, same: (x: string) => string): [string, string] | undefined => {
    for (const x of paths(a)) for (const y of paths(b)) if (same(anyVersion(x)) === same(anyVersion(y))) return [x, y];
    return undefined;
  };
  return machines.flatMap((m) => (m.places ?? []).flatMap((p): PlaceDrift[] => {
    const mine = own.get(placeId(p));
    if (!mine || pair(mine, p, (x) => x)) return [];
    const letters = pair(mine, p, (x) => x.toLowerCase()), a = onSystemDrive(mine.path), b = onSystemDrive(p.path);
    return [{ kind: p.kind, name: p.name, here: letters?.[0] ?? mine.path, there: letters?.[1] ?? p.path, host: m.host, how: letters ? "case" : "place", move: a === b ? "" : a ? "here" : "there" }];
  }));
}

/** Tools a person or an agent put on the system drive, which holds only what the system forces there (Struc_Disk_Data § The system drive). */
export const toolsOnSystemDrive = (places: Place[]): Array<{ path: string; check: string; fix: string }> =>
  places.filter((p) => p.kind === "tool" && onSystemDrive(p.path)).map((p) => ({ path: p.path, check: "on-system-drive", fix: `install ${p.name} in its folder of Software\\ on the data drive and take this one off (Software_149_Program)` }));

/** What the last sweep measured: read on the app's main thread, where nothing is measured. */
export function sweptPlaces(file = join(currentMemoryDir(), "repo-sweep.json")): Place[] {
  try {
    return (JSON.parse(readFileSync(file, "utf8")) as { places?: Place[] }).places ?? [];
  } catch {
    return [];
  }
}

/** One difference in one line, the same words on the command line and at a session's start. */
export const driftLine = (d: PlaceDrift): string =>
  `${d.kind} ${d.name}: here ${d.here}, on ${d.host} ${d.there}${d.how === "case" ? " (other letters)" : ""}${d.move ? `, the one ${d.move === "here" ? "here" : `on ${d.host}`} moves` : ""}`;
