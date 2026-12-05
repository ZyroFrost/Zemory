// After a sync the trained prompt doors (plan/38 §8) follow the rule text again. A door whose rule changed since the fit
// (its rule hash drifted) silently falls back to the regex at run time. The person 05/12: on the machine that holds the
// labels, sync fits again (about 25 s) and switches the model back on; a machine without labels says so in one line.
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { trainingDir } from "./01_pull.js";
import { doorsOf } from "./02_label.js";
import { fitGates } from "./03_train.js";
import { enableGates, forgetRuleHashes, modelPath, switchPath } from "./04_export.js";
import { doorKey, ruleHashOf, type GateModel } from "./gate-text.js";

/** The model doors whose rule no longer matches the fit: [] = all live, null = no model switched on here. */
export function driftedDoors(dir = trainingDir(), storeDir?: string): string[] | null {
  if (!existsSync(switchPath(dir)) || !existsSync(modelPath(dir))) return null;
  const model = JSON.parse(readFileSync(modelPath(dir), "utf8")) as GateModel;
  const trained = new Map(model.doors.filter((d) => d.mode !== "regex").map((d) => [doorKey(d.part), d.ruleHash]));
  return doorsOf(storeDir)
    .filter((d) => trained.has(doorKey(d.part)) && trained.get(doorKey(d.part)) !== ruleHashOf(d.dir, d.part, d.re))
    .map((d) => d.part);
}

/** One line for the sync report ("" = nothing drifted or no model here). Never throws: a failed fit keeps the regex. */
export function refitIfDrifted(dir = trainingDir(), storeDir?: string): string {
  try {
    const drift = driftedDoors(dir, storeDir);
    if (!drift?.length) return "";
    const raw = join(dir, "01_raw");
    if (!existsSync(raw) || !readdirSync(raw).some((n) => /^full-labels-.*\.jsonl$/.test(n)))
      return `  prompt model: ${drift.join(", ")} changed since the fit and use the regex - no labels on this machine to fit again`;
    const r = fitGates({ dir, ...(storeDir ? { doors: doorsOf(storeDir) } : {}) });
    enableGates(dir);
    forgetRuleHashes();
    return `  prompt model: ${drift.join(", ")} changed since the fit - fitted again on ${r.labels} labels (${Math.round(r.ms / 1000)} s), switched on`;
  } catch (e) {
    return `  prompt model: fitting again failed (${(e as Error).message}) - those doors keep the regex`;
  }
}
