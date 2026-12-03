/**
 * SQL for the training_file rows a bundle carries, whose shape depends on the bundle (baseline or delta, an own-host filter) -
 * assembled here, in the store, so the call site names a query instead of writing one (02_RULES `02-25`). Fixed queries live
 * in queries.ts (`trainingFile*`).
 */

/** The rows of `src.training_file` a bundle carries: a baseline every row; a delta the rows not yet proved on the shared store,
 *  stored on the host bound to the one `?` when `own`. */
function trainingFileWhere(baseline: boolean, own: boolean): string {
  return baseline ? "" : ` WHERE shipped_at IS NULL${own ? " AND host = ?" : ""}`;
}

/** The local ids of the rows a bundle carries (they are marked shipped once its block is proved present). */
export function trainingFileShipIdsSql(baseline: boolean, own: boolean): string {
  return `SELECT id FROM src.training_file${trainingFileWhere(baseline, own)}`;
}

/** Those rows into the bundle's `main.training_file_ship`. */
export function trainingFileShipSql(baseline: boolean, own: boolean): string {
  return `INSERT INTO main.training_file_ship SELECT corpus, name, sha256, bytes, gz, host, created_at FROM src.training_file${trainingFileWhere(baseline, own)}`;
}
