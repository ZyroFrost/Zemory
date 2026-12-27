// The machine's inputs of the close point (docs/close-point.ts): the window the host's settings give a model, the point this
// machine learned from its own compactions of it, and the threshold setting (`contextWarnPercent`); and the verdicts built
// from them for the hooks, `zemory next` and the app. The rule itself lives in close-point.ts only. Also where a /clear of
// `zemory next` waits, and whether one waits: a session that has one is closed, whatever its context says.
import { mkdirSync, readFileSync, statSync } from "node:fs";
import { homedir, tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { getContextWarnPercent } from "../config/settings.js";
import { closeVerdictOf, compactPointOf, contextFactsOf } from "../docs/close-point.js";
import { writeFileAtomic } from "../util/fs-atomic.js";
import { currentMemoryDir } from "./db.js";

export type ContextFacts = { used: number; model: string; compacted: boolean; closedSince: boolean };

const claudeHome = (): string => process.env.ZEMORY_CLAUDE_HOME || join(homedir(), ".claude");
const readText = (p: string): string => {
  try {
    return readFileSync(p, "utf8");
  } catch {
    return "";
  }
};
const parse = (t: string): any => {
  try {
    return JSON.parse(t || "{}") || {};
  } catch {
    return {};
  }
};
const keyOf = (model: string): string => String(model || "").replace(/\[1m\]$/i, "");

/** The learned points: `{ "<model>": { "point": <median>, "seen": [<tokens before each automatic compaction>, …] } }`. */
export const compactPointsFile = (): string => join(currentMemoryDir(), "context-guard", "compact-points.json");

const setWindowOf = (model: string): unknown => parse(readText(join(claudeHome(), "settings.json"))).modelSettings?.[keyOf(model)]?.autoCompactWindow;
const learnedOf = (model: string): unknown => parse(readText(compactPointsFile()))[keyOf(model)]?.point;

/** Where `model` compacts on this machine, in tokens. */
export function compactPointFor(model: string): number {
  return compactPointOf(model, setWindowOf(model), learnedOf(model));
}

/** The verdict on the facts of a session (a whole transcript, or the stop hook's running state). */
export function closeVerdict(f: ContextFacts): ReturnType<typeof closeVerdictOf> {
  return closeVerdictOf(f, setWindowOf(f.model), learnedOf(f.model), getContextWarnPercent());
}

/** The verdict on a transcript read whole (`zemory next`). */
export function closeStateOfFile(transcript: string): ContextFacts & ReturnType<typeof closeVerdictOf> {
  const f = contextFactsOf(readText(transcript));
  return { ...f, ...closeVerdict(f) };
}

/** The folder of the /clear `zemory next` left waiting for session `sid`: commands/next.ts writes it, its script deletes it. */
export const clearDir = (sid: string): string => join(tmpdir(), "zemory-next", sid);

/** A /clear waits for this session's turn to end. Its script lives about 34 minutes at most (30 for the turn to end, the rest for
 *  the new conversation); an older folder is one the machine cut off (a restart), and holds nothing back. */
export function clearPending(sid: string): boolean {
  try {
    return Date.now() - statSync(join(clearDir(sid), "clear.ps1")).mtimeMs < 36 * 60_000;
  } catch {
    return false; // none waits
  }
}

/** Learn where models compact from the automatic compactions seen (the model that answered before each, the tokens it held);
 *  a model's point is the median of its last 25. One made after the session sat idle teaches nothing: Claude Code makes it at
 *  whatever size the session holds (23/12: opus-5-6 had learned 205k, 252k and 268k beside its ~368k). Fail-open: a broken
 *  file learns nothing and breaks nothing. */
export function learnCompactPoints(autos: Array<{ model: string; pre: number; idle?: boolean }>): void {
  const seen = autos.filter((a) => a.model && a.pre > 0 && !a.idle);
  if (!seen.length) return;
  try {
    const file = compactPointsFile();
    const all = parse(readText(file)) as Record<string, { point: number; seen: number[] }>;
    for (const a of seen) {
      const k = keyOf(a.model);
      const list = [...(Array.isArray(all[k]?.seen) ? all[k].seen : []), Math.round(a.pre)].slice(-25);
      const sorted = [...list].sort((x, y) => x - y);
      all[k] = { point: sorted[Math.floor(sorted.length / 2)], seen: list };
    }
    mkdirSync(dirname(file), { recursive: true });
    writeFileAtomic(file, JSON.stringify(all, null, 2));
  } catch {
    // fail-open (constitution article 9)
  }
}
