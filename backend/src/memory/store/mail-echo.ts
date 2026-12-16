// The SQL of search.ts › dropMailEchoes (14/12): a mail-thread hit whose letter a working session already holds is dropped.
// Named here, out of the search code (HP 3: SQL lives in one place per domain - store/; the sql-one-way gate counts the rest).

/** The mail-thread messages among `n` message ids: `SELECT … m.id IN (?, …)` with `n` placeholders. */
export function mailRowsInSql(n: number): string {
  return `SELECT m.id, m.uuid FROM messages m JOIN sessions s ON s.id = m.session_id WHERE s.source = 'zemory-mail' AND m.id IN (${Array.from({ length: n }, () => "?").join(",")})`;
}

/** Does a session other than a mail thread hold this letter id (a quoted FTS phrase)? */
export const LETTER_IN_SESSION = `SELECT 1 FROM messages_fts_tri f JOIN messages m ON m.id = f.rowid JOIN sessions s ON s.id = m.session_id
  WHERE messages_fts_tri MATCH ? AND s.source <> 'zemory-mail' LIMIT 1`;
