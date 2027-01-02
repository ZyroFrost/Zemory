/**
 * Named SQL for what the channel carries beside the sessions themselves (the e-mail stamp of a session, `session-account.ts`; the files of the mirror).
 * Same contract as `memory/store/queries.ts`: look here first, add ONE named entry, call it by name. `src` is the attached bundle.
 */
export const QC = {
  accountShipTable: "CREATE TABLE IF NOT EXISTS main.session_account (session_id TEXT PRIMARY KEY, account TEXT NOT NULL)",
  // the caller appends its lane filter (`notExcluded`, a WHERE continuation with its own parameters)
  accountShip: "INSERT OR REPLACE INTO main.session_account SELECT id, account FROM src.sessions WHERE account LIKE '%@%'",
  accountShipPresent: "SELECT name FROM src.sqlite_master WHERE type='table' AND name='session_account'",
  accountMerge: "UPDATE sessions SET account = (SELECT a.account FROM src.session_account a WHERE a.session_id = sessions.id) WHERE (account IS NULL OR account NOT LIKE '%@%') AND id IN (SELECT session_id FROM src.session_account)",
  mirrorSetMerged: "UPDATE peer_file_queue SET merged_body=? WHERE id=?",
} as const;
