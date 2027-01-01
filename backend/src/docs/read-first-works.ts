// What the guard calls work - a call that changes something or starts work - and what it calls beside the work - the scratch, the temp folder (guard-src-15.ts
// worksOf, besideWork) - for whoever must ask it outside a repo's guard: the store's gate examples, and the machine-wide hook (read-first-machine.ts). The
// judgment is the guard's own source with its last step, which starts it, left out: never a second copy of it here.
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { GUARD_SOURCE } from "../modules/guard/guard-source.js";

interface Judge { works(tool: string, input: Record<string, unknown>): boolean; beside(place: string): boolean }
let loaded: Judge | null = null;

/** The judgment of a guard that stands in no repo: a folder with the least policy the guard needs to load stands in for one, and is gone at once. */
export function guardJudge(): Judge {
  if (!loaded) {
    const dir = mkdtempSync(join(tmpdir(), "_scratch_guard-")), mod = { exports: {} as Judge };
    const [before, after] = GUARD_SOURCE.replace(/^#!.*/, "").split("\nmain();\n");
    try {
      writeFileSync(join(dir, "policy.json"), JSON.stringify({ hooks_dir: "hooks" })); // the guard reads its policy while it loads
      new Function("module", "exports", "require", "__dirname", `${before}\nexports.works = worksOf; exports.beside = besideWork;\n${after}`)(mod, mod.exports, createRequire(import.meta.url), dir);
    } finally { rmSync(dir, { recursive: true, force: true }); }
    loaded = mod.exports;
  }
  return loaded;
}
export const works = (tool: string, input: Record<string, unknown>): boolean => guardJudge().works(tool, input);
