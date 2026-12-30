/**
 * The one place a setting of this machine is kept: `settings/settings.db` in the machine's data folder, one row each. `scope` = whose setting it is
 * (`app` · `account` · `page` · `session:<id>` …), `key` = which one, `value` = JSON.
 *
 * Why not a table of the GM (30/12): a write there stands in the write queue behind syncs, and waits of 89-364 s are measured (jobs/writeturn.ts) - a
 * switch that takes minutes is lost when the app starts again meanwhile. Here one write is 11 ms and waits for nobody. It is no memory, so it is not
 * the GM's (Cons 118: what is the machine's lies in `data/`), and a GM that is restored or broken takes no setting along.
 *
 * How it reaches a second machine: it does not, on purpose - each machine has its own settings, as `config.json` always was. A data folder that is
 * moved (`memory relocate`, the installers) carries it: one file with no side files, hence the rollback journal and not WAL.
 */
import Database from "better-sqlite3";
import { createHash } from "node:crypto";
import { mkdirSync, readFileSync, statSync } from "node:fs";
import { dirname, join } from "node:path";
import { currentMemoryDir } from "../memory/db.js";
import { writeJsonAtomic } from "../util/fs-atomic.js";
import { Q } from "./store/queries.js";

export interface Setting { scope: string; key: string; value: unknown }
type Values = Record<string, unknown>;
interface Row { scope: string; key: string; value: string }

/**
 * A group of settings: its scope, and its database when a test points that group elsewhere. The file that held it before is one of two things:
 * - `old`: taken in once, then left alone;
 * - `copy`: still written after every change, for readers that cannot open a database. What someone else wrote into it since - an app of before this
 *   database that runs on while a new build waits to start, an installer, a hand - is taken in, so no change is lost on the way over or back.
 */
export interface Home { scope: string; old?: () => Values | null; copy?: () => string; db?: () => string }

/** The scope of the marks "the old file of this group was taken in" (without them a group the person emptied would fill again from that file); for a
 *  `copy` the mark is the fingerprint of the text this database agrees with. */
const MOVED = "moved";
const NOTE = "zemory keeps its settings in settings/settings.db; this copy is written again after every change";

/** Resolved per call: a `memory relocate` in the middle of a run moves it. */
export const settingsDb = (): string => join(currentMemoryDir(), "settings", "settings.db");

/** Which write the file is at (every commit is flushed, so it moves the time); null = no such file. A look must cost next to nothing: a page asks for dozens
 *  of settings. */
function stamp(path: string): string | null {
  const s = statSync(path, { bigint: true, throwIfNoEntry: false });
  return s ? `${s.mtimeNs}-${s.size}-${s.ino}` : null;
}

const seen = new Map<string, { at: string; rows: Row[] }>();
/** Every row; read again only when the file changed. The stamp is taken BEFORE the rows: a write in between makes the next call read again. */
function rowsOf(path: string): Row[] {
  const at = stamp(path), had = seen.get(path);
  if (at === null) return [];
  if (had?.at === at) return had.rows;
  const db = new Database(path, { fileMustExist: true });
  try {
    const rows = db.prepare(Q.settingsAll).all() as Row[];
    seen.set(path, { at, rows });
    return rows;
  } catch (e) {
    if (/no such table/.test(String(e))) return []; // another process is making the file at this moment
    throw e;
  } finally { db.close(); }
}

/** The rows as settings; a value that is no JSON is left out. */
const parsed = (rows: Row[]): Setting[] => rows.flatMap((r) => { try { return [{ ...r, value: JSON.parse(r.value) as unknown }]; } catch { return []; } });
const valuesOf = (rows: Row[], scope: string): Values => Object.fromEntries(parsed(rows.filter((r) => r.scope === scope)).map((r) => [r.key, r.value]));

/** Every setting whose scope starts with `scope`; none when the file cannot be read. */
export function settingsOf(scope: string, path: string = settingsDb()): Setting[] {
  try { return parsed(rowsOf(path).filter((r) => r.scope.startsWith(scope))); } catch { return []; }
}

const read = new Map<string, { at: string; print: string; values: Values | null }>();
/** The copy as it lies there: its fingerprint and what it says; null = no such file, or no settings in it. */
function copyOf(path: string): { print: string; values: Values } | null {
  try {
    const at = stamp(path);
    let had = read.get(path);
    if (at === null) return null;
    if (had?.at !== at) {
      const text = readFileSync(path, "utf8");
      had = { at, print: createHash("sha256").update(text).digest("hex"), values: null };
      try { had.values = JSON.parse(text) as Values; delete had.values._; } catch { /* half a file: not taken in */ }
      read.set(path, had);
    }
    return had.values && { print: had.print, values: had.values };
  } catch { return null; }
}
const markOf = (rows: Row[], scope: string): unknown => parsed(rows.filter((r) => r.scope === MOVED && r.key === scope))[0]?.value;
/** Was what held this group before taken in? */
export function takenIn(scope: string, path: string = settingsDb()): boolean {
  try { return markOf(rowsOf(path), scope) !== undefined; } catch { return false; }
}
/** What the file of this group holds that the database has not taken in yet. */
function news(home: Home, mark: unknown): Values | null {
  if (!home.copy) return mark === undefined ? (home.old?.() ?? null) : null;
  const c = copyOf(home.copy());
  return c && c.print !== mark ? c.values : null;
}

let told = false;
/** The settings of one group. A database that cannot be read ⇒ what the old file says, and that is said once. */
export function settingsIn(home: Home): Values {
  const path = (home.db ?? settingsDb)();
  try {
    let rows = rowsOf(path);
    if (news(home, markOf(rows, home.scope))) { putSettings(home, {}); rows = rowsOf(path); }
    return valuesOf(rows, home.scope);
  } catch (e) {
    if (!told) console.error(`zemory: ${path} cannot be used (${e instanceof Error ? e.message : String(e)}) - the settings are read from the old file`);
    told = true;
    return (home.copy ? copyOf(home.copy())?.values : home.old?.()) ?? {};
  }
}

/** Writes the given keys of one group, all or none; `undefined` takes a key away. The keys not named stay as another process set them. */
export function putSettings(home: Home, changes: Values): void {
  const path = (home.db ?? settingsDb)();
  mkdirSync(dirname(path), { recursive: true });
  const db = new Database(path);
  try {
    db.exec(Q.settingsDdl);
    db.transaction(() => {
      const now = new Date().toISOString();
      const all = (): Values => valuesOf(db.prepare(Q.settingsAll).all() as Row[], home.scope);
      const put = (scope: string, k: string, v: unknown): void => void (v === undefined ? db.prepare(Q.settingsDrop).run(scope, k) : db.prepare(Q.settingsPut).run(scope, k, JSON.stringify(v), now));
      const mark = markOf(db.prepare(Q.settingsOne).all(MOVED, home.scope) as Row[], home.scope), theirs = news(home, mark);
      if (theirs) for (const k of new Set([...Object.keys(all()), ...Object.keys(theirs)])) put(home.scope, k, theirs[k]);
      if (home.old && mark === undefined) put(MOVED, home.scope, true);
      for (const [k, v] of Object.entries(changes)) put(home.scope, k, v);
      if (!home.copy) return;
      // inside the turn: of two processes writing at once, the copy left is the one of the last
      const copy = home.copy();
      try { writeJsonAtomic(copy, { _: NOTE, ...all() }); } catch (e) { console.error(`zemory: the copy ${copy} was not written (${e instanceof Error ? e.message : String(e)}) - the setting itself is kept`); }
      put(MOVED, home.scope, copyOf(copy)?.print); // of what lies there now: a copy that could not be written is no news of someone else
    }).immediate();
  } finally { db.close(); }
}

/** Writes one setting; `undefined` takes it away. */
export const putSetting = (scope: string, key: string, value: unknown): void => putSettings({ scope }, { [key]: value });
