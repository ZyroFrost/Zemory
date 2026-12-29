// A repo with a tree of its own (marker `layout: foreign`, plan/28 §0h): the harness is fitted to the repo. Three things differ from the other repos:
//  · the harness stands in the folder the marker names, so a part is written there with that folder in its text (`atHome`);
//  · of a set's structure only the slots the harness itself stands in are taken (`adaptKit`);
//  · when a file of the harness moves, only the text the harness wrote follows it (`eachText`).
import { writeFileSync } from "node:fs";
import { basename, dirname, join, resolve } from "node:path";
import { harnessPathsAt, readMarker } from "../core/config.js";
import { isAdapt } from "../core/harness-home.js";
import type { Kit } from "./store.js";

/** How a part's text names the harness folder: a path (`docs/agent`), a pattern (`docs\/agent` with one backslash or more, `docs[\\/]agent`), or the
 *  pieces of a path (`'docs', 'agent'`). */
const HOME_IN_TEXT = /\bdocs(?=(?:(\\*\/|\[[^\]]*\])|(["']), \2)(?:\\*\.harness|(?:agent|plan|archive|hooks)\b))/g;

/** A part's text as a repo reads it that keeps its harness in another folder than `docs`: every harness path in it names that folder. The parts are
 *  written for `docs`; left so, a law would send the reader, and a hook would write, into a folder that is not the harness's. */
export function atHome(text: string, home = "docs"): string {
  return home === "docs" ? text : text.replace(HOME_IN_TEXT, (_m, sep: string | undefined) => (sep ? home.split("/").join(sep) : home));
}

export function filesAtHome(files: Map<string, string>, home?: string): Map<string, string> {
  return new Map([...files].map(([name, text]) => [name, atHome(text, home)]));
}

/** The slots the harness itself stands in. */
const HARNESS_SLOTS = ["Root_001_Entry", "Docs_005_Agent", "Docs_006_Plan", "Claude_088_Claude", "Claude_089_Skills"];

/** What the entry file says of such a repo, where the header of a set's structure speaks in the others. */
export const ADAPT_HEAD = {
  label: "ADAPT",
  intro: ": the repo has a tree of its own that is never reshaped, so the harness is fitted to it and only adds its own folders. A tool a skill or a law\n" +
    "names as `scripts/<file>` stands in that skill's folder under `docs/agent/03_SKILLS/`",
  "index-role": "the map of the repo's own folders, approved by a person and then locked",
  trigger: "asked where a thing sits in this repo · adding a folder · the repo's own tree changed · `conform` reports a mismatch",
  kits: "the skill `harness-adopt` (a person approves the map of the folders before it is locked), never a plain `zemory init`",
};

/**
 * A set as such a repo takes it: every law, frame, skill and host note, but no structure, so nothing of the standard tree is laid into other people's
 * folders. The skill that takes such a repo in stands where the others have the one that moves files onto the standard.
 */
export function adaptKit(kit: Kit): Kit {
  return { ...kit, adapt: true, slots: HARNESS_SLOTS, skills: kit.skills.map((s) => (s === "Skill_Harness_Reconcile" ? "Skill_Harness_Adopt" : s)) };
}

/** The set as the repo at `root` takes it. */
export const fitKit = (root: string, kit: Kit | null): Kit | null => (kit && isAdapt(root) ? adaptKit(kit) : kit);

/**
 * A marker may name every harness path. The move to the folder harness leaves two of them pointing at nothing, the archive inside the agent folder and
 * the hooks folder: dropped, so each is read where it now stands in every repo (the archive beside the agent folder, a hook in its law).
 */
export function dropMovedPaths(root: string): void {
  const m = readMarker(root), paths = m?.data.paths as { archive?: unknown; hooks?: unknown } | undefined;
  if (!m || !paths) return;
  if (typeof paths.archive === "string" && resolve(root, paths.archive) === join(harnessPathsAt(root).agent, "archive")) delete paths.archive;
  delete paths.hooks;
  writeFileSync(m.path, JSON.stringify(m.data, null, 2) + "\n");
}

/**
 * Hands `walk` every place whose text follows the harness when a file of it moves: the whole repo, or in a repo with a tree of its own the harness
 * folder, the plans and the entry files (`only` = one file of the folder). The rest there is other people's text.
 */
export function eachText(root: string, walk: (dir: string, only?: string) => void): void {
  if (!isAdapt(root)) return walk(root);
  const hp = harnessPathsAt(root);
  walk(hp.agent);
  walk(hp.plan);
  for (const e of hp.entries) walk(dirname(e), basename(e));
}
