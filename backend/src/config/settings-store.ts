/**
 * The one place a setting is kept: the table `settings` of the GM. `scope` = whose setting it is (`session:<id>`), `key` = which one, `value` = JSON.
 * It belongs to this machine: a sync ships named tables (memory/share.ts ROWS_TABLES), and this one is not among them.
 */
import { withWriteTurn } from "../jobs/writeturn.js";
import { currentMemoryDb, openMemory } from "../memory/db.js";

export interface Setting { scope: string; key: string; value: unknown }

/** Every setting whose scope starts with `scope`; none when the GM cannot be read. A value that is no JSON is left out. */
export function settingsOf(scope: string, dbPath: string = currentMemoryDb()): Setting[] {
  let rows: { scope: string; key: string; value: string }[] = [];
  try {
    const db = openMemory(dbPath);
    try { rows = db.prepare("SELECT scope, key, value FROM settings WHERE substr(scope, 1, ?) = ?").all(scope.length, scope) as typeof rows; } finally { db.close(); }
  } catch { return []; }
  return rows.flatMap((r) => { try { return [{ ...r, value: JSON.parse(r.value) as unknown }]; } catch { return []; } });
}

/** Writes one setting in its turn; `undefined` takes it away. */
export async function putSetting(scope: string, key: string, value: unknown, dbPath: string = currentMemoryDb()): Promise<void> {
  await withWriteTurn(() => {
    const db = openMemory(dbPath);
    try {
      if (value === undefined) db.prepare("DELETE FROM settings WHERE scope = ? AND key = ?").run(scope, key);
      else db.prepare("INSERT INTO settings(scope, key, value, at) VALUES(?, ?, ?, ?) ON CONFLICT(scope, key) DO UPDATE SET value = excluded.value, at = excluded.at").run(scope, key, JSON.stringify(value), new Date().toISOString());
    } finally { db.close(); }
  });
}
