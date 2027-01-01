// A SESSION WITH NO GUARD OF ITS OWN is asked for the structure all the same (Rule_Gate_59 Do 7). The read-first latch lives in the guard of each repo; a session
// opened anywhere else on the machine - a vault, Downloads, a folder that is no repo - had none, and installed, made and moved what it liked. The machine-wide
// hook (`zemory hook memory-guard`, wired for every session) runs that same latch here: no place the disk standard has no slot for, the standard read and the slot
// named for a place outside every repo and for a program, the structure of a repo for a place inside one. A repo whose own guard asks already is left to it; one
// whose guard is older than this is helped until it is brought up. Fail-open (HP article 9).
//
// Every writing call of every session runs this, so it loads only what the call needs (measured: a look 40 ms more than before, a call that works 60 ms): the
// generator with HS behind it took 270 ms to load, the disk standard read off HS 1,100 ms more. The guard's judgment comes from its own source, and the
// standard ready-made from the policy of the repo HS stands in. HS is the one beside this build, so a Docker machine asks as well (scripts/host-hook.mjs).
import { existsSync, readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { findProjectRoot, harnessPathsAt } from "../core/config.js";
import { toLocalPath } from "../util/hostpath.js";
import { LAYOUT_DOOR_SOURCE } from "./layout-door-src.js";
import { GUARD_AT, READ_FIRST_FILE } from "./read-first-host-src.js";

const INSTALL = fileURLToPath(new URL("../..", import.meta.url)), HS = join(INSTALL, "docs_template", "_Store");
interface Call { cwd?: string; tool_name?: string; tool_input?: Record<string, unknown>; transcript_path?: string }
interface Latch { machineFirst(call: object, home: string, policy: object): string | null; installsIn(cmd: string): unknown[] }

/** The module a generated source is, without writing it anywhere. */
function load<T>(source: string): T {
  const mod = { exports: {} as T };
  new Function("module", "exports", "require", "__dirname", source)(mod, mod.exports, createRequire(import.meta.url), tmpdir());
  return mod.exports;
}
/** A file of the guard a repo holds; "" when it holds none. */
function guardFile(root: string, name: string): string {
  const dir = GUARD_AT.map((at) => join(harnessPathsAt(root).agent, at)).find((d) => existsSync(join(d, "policy.json")));
  try { return dir ? readFileSync(join(dir, name), "utf8") : ""; } catch { return ""; }
}

/** The block of a call, or null to let it through. */
export async function machineHold(call: Call, opened = process.env.CLAUDE_PROJECT_DIR || call.cwd || process.cwd()): Promise<string | null> {
  try {
    const home = findProjectRoot(toLocalPath(opened)) ?? "";
    if (home && guardFile(home, READ_FIRST_FILE).includes("function machineDue(")) return null;
    const { guardJudge } = await import("./read-first-works.js"), { READ_FIRST_SOURCE } = await import("./read-first-src.js");
    const judge = guardJudge(), latch = load<Latch>(READ_FIRST_SOURCE), input = call.tool_input ?? {}, works = judge.works(String(call.tool_name ?? ""), input);
    if (!works && !latch.installsIn(String(input.command ?? "")).length) return null;
    const layout = (JSON.parse(guardFile(INSTALL, "policy.json") || "{}") as { layout?: object }).layout ?? (await import("./layout.js")).layoutDoorPolicy();
    return latch.machineFirst({ ...call, cwd: call.cwd || process.cwd(), door: load<object>(LAYOUT_DOOR_SOURCE), hs: HS, beside: judge.beside, works }, home, { layout });
  } catch {
    return null;
  }
}
