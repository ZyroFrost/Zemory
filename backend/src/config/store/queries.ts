/** Named SQL of `settings.db` (config/settings-store.ts): every setting of this machine, one row each. Not the GM: its queries are in memory/store. */
export const Q = {
  settingsDdl: "CREATE TABLE IF NOT EXISTS settings (scope TEXT NOT NULL, key TEXT NOT NULL, value TEXT NOT NULL, at TEXT NOT NULL, PRIMARY KEY (scope, key)) WITHOUT ROWID",
  settingsAll: "SELECT scope, key, value FROM settings",
  settingsOne: "SELECT scope, key, value FROM settings WHERE scope = ? AND key = ?",
  settingsPut: "INSERT INTO settings (scope, key, value, at) VALUES (?, ?, ?, ?) ON CONFLICT(scope, key) DO UPDATE SET value = excluded.value, at = excluded.at",
  settingsDrop: "DELETE FROM settings WHERE scope = ? AND key = ?",
} as const;
