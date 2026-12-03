/**
 * SQL over an attached bundle (`src`) whose shape depends on a table name read from the bundle itself - assembled here, in the
 * store, so the call site names a query instead of writing one (02_RULES `02-25`). Fixed queries live in queries.ts.
 */

/** One row of `src.<table>` if it holds any (the name is quoted: it comes from the bundle, not from this build). */
export function srcTableHasRowsSql(table: string): string {
  return `SELECT 1 FROM src."${table.replace(/"/g, '""')}" LIMIT 1`;
}
