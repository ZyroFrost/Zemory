// Where a repo keeps its harness, read from its marker. Most keep it in `docs/`; a repo with a tree of its own keeps it where it clashes with nothing
// (`harness/`). Code that looks for a harness file, or writes one, asks here and never names `docs/` itself.
import { dirname, join, relative } from "node:path";
import { toLocalPath } from "../util/hostpath.js";
import { harnessPathsAt, readMarker } from "./config.js";

/** A repo whose tree is its own and is never reshaped (marker `layout`: `foreign`, or its later name `adapt`): the harness is fitted to the repo, not
 *  the repo to the harness (plan/28 §0h). */
export function isAdapt(root: string): boolean {
  const layout = readMarker(root)?.data.layout;
  return layout === "foreign" || layout === "adapt";
}

/** The folder that holds the harness, from the repo root: `docs`, or the one the marker names (`harness/agent` gives `harness`). */
export function harnessHome(root: string): string {
  return relative(toLocalPath(root), dirname(harnessPathsAt(root).agent)).replace(/\\/g, "/") || ".";
}

/** The machine's own state of a repo (flags, beats, locks): beside its harness folder, never committed. */
export function harnessState(root: string): string {
  return join(dirname(harnessPathsAt(root).agent), ".harness-state");
}
