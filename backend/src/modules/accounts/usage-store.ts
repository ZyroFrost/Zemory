/**
 * The last good usage reading of each Claude account, kept in Global Memory's database (16/12, the person: "a small table in the
 * same system as GM", not a loose JSON file): table `account_usage`, one row per account, written on every good read and loaded
 * when the daemon first asks, so a restart or a failed read never blanks a row. Usage figures only - no token, no e-mail. Its
 * statements are named in the query set (`Q.accountUsage*`); the table is created on first use, as vecship.ts does its own.
 * Second machine (harness-sync-path): REBUILT there, not carried - each machine reads its accounts' usage from the API itself
 * (the first read within 30 s of a daemon start, then every 5 min), and no sync bundle carries this table.
 * The database is resolved at call time (GLOBAL_MEMORY_DB first), so a test that points it at a temp folder never writes the
 * real one.
 */
import type { UsageWindow } from "../../integrations/anthropic-usage.js";
import { currentMemoryDb, openMemory } from "../../memory/db.js";
import { Q } from "../../memory/store/queries.js";

export interface StoredUsage { windows: UsageWindow[]; readAt: string }

const dbPath = (): string => process.env.GLOBAL_MEMORY_DB?.trim() || currentMemoryDb();

/** Every account's last reading. An unreadable store gives none: the page then waits for the next read, as before. */
export function loadUsage(): Map<string, StoredUsage> {
  const out = new Map<string, StoredUsage>();
  try {
    const db = openMemory(dbPath());
    try {
      db.exec(Q.accountUsageDdl);
      for (const r of db.prepare(Q.accountUsageAll).all() as { uuid: string; windows: string; read_at: string }[]) {
        const windows = JSON.parse(r.windows) as UsageWindow[];
        if (Array.isArray(windows) && windows.length) out.set(r.uuid, { windows, readAt: r.read_at });
      }
    } finally { db.close(); }
  } catch { /* no store yet, or it is busy: nothing to show until the next read */ }
  return out;
}

/** Keeps one account's newest good reading. A store that cannot be written leaves the reading in memory only. */
export function saveUsage(uuid: string, r: StoredUsage): void {
  try {
    const db = openMemory(dbPath());
    try {
      db.exec(Q.accountUsageDdl);
      db.prepare(Q.accountUsagePut).run(uuid, JSON.stringify(r.windows), r.readAt);
    } finally { db.close(); }
  } catch { /* the reading still lives in memory */ }
}
