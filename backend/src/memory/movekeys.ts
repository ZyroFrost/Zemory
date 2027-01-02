// The one settings file a project move edits key by key (projectmove.ts): the "projects" map of Claude Code.
import { readFileSync, writeFileSync } from "node:fs";
import { low } from "./movepaths.js";

/**
 * Rename the "projects" key of a Claude Code settings file (~/.claude.json, or a claude-swap copy of it) from one folder
 * to another, keeping the spelling style of the key (Claude Code writes "d:/a/b"). Returns how many keys matched.
 */
export function renameClaudeProjectKey(file: string, from: string, to: string, apply: boolean): number {
  let raw: string;
  try {
    raw = readFileSync(file, "utf8");
  } catch {
    return 0;
  }
  let j: { projects?: Record<string, unknown> };
  try {
    j = JSON.parse(raw);
  } catch {
    return 0;
  }
  if (!j.projects) return 0;
  let n = 0;
  const next: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(j.projects)) {
    if (low(k) === low(from)) {
      const slash = k.includes("/") && !k.includes("\\");
      const drive = k.slice(0, 1);
      let nk = to.replace(/\\/g, slash ? "/" : "\\");
      if (/^[a-z]:/i.test(nk) && /^[a-z]$/i.test(drive)) nk = drive + nk.slice(1); // keep the drive letter's case
      if (nk !== k) n++;
      next[nk] = v;
    } else next[k] = v;
  }
  if (n && apply) {
    j.projects = next;
    const indent = /\n( +)"/.exec(raw)?.[1].length ?? 2;
    writeFileSync(file, JSON.stringify(j, null, indent) + (raw.endsWith("\n") ? "\n" : ""));
  }
  return n;
}
