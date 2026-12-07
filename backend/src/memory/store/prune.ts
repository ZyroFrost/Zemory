import type Database from "better-sqlite3";

/**
 * Delete the rows a READ found: `findSql` returns the ids, `dropSql` deletes one `@id` and tests it again, so a row that
 * stopped being an orphan in between stays. Returns the rows deleted.
 *
 * Why a read first (07/12): the scan's orphan prunes were one `DELETE ... WHERE id NOT IN (SELECT id FROM messages)` each.
 * SQLite answered them by seeking the messages table once per row, and a DELETE holds the memory's write lock from its first
 * step: on the live store (983k vectors, 1.06M messages, 9.4 GB) 17.5 s on a cold cache and minutes on a busy disk, every
 * scan, while it deleted 0 rows - the capture, the mirror and `reindex` failed "database is locked". A read holds no lock in
 * WAL mode, so the lock is now taken only when there is something to delete.
 */
export function dropFound(db: Database.Database, findSql: string, dropSql: string): number {
  const ids = db.prepare(findSql).pluck().safeIntegers(true).all() as bigint[];
  if (!ids.length) return 0;
  const del = db.prepare(dropSql);
  let n = 0;
  db.transaction(() => {
    for (const id of ids) n += del.run({ id }).changes;
  })();
  return n;
}
