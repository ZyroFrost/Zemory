// WHERE THIS MACHINE KEEPS HS, noted for the guards. A guard runs inside a repo and has nobody to ask: the read-first latch (read-first-proof-src.ts) reads the
// disk standard and its slots from there when a call touches a place outside every repo or installs a program. The daemon notes the folder as it starts, among
// the machine's own settings; layout-door-src.ts hsDir() reads it from their copy, config.json. Never in policy.json: git holds that file, and every machine
// writes it. A machine that noted nothing is asked nothing (HP article 9).
import { APP } from "../config/settings.js";
import { putSettings, settingsIn } from "../config/settings-store.js";
import { toHostPath } from "../util/hostpath.js";
import { STORE_DIR } from "./store.js";

export function noteHsDir(at = toHostPath(STORE_DIR)): void {
  try { if (settingsIn(APP).hsDir !== at) putSettings(APP, { hsDir: at }); } catch { /* the next start notes it */ }
}
