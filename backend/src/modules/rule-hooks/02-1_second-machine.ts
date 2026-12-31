// 02-1 — a new storage or index layer must be declared and measured on a second machine: the door is the call that adds
// a table or opens a database.
import { hook } from "./shared.js";

export default hook("02-1_second-machine.cjs", String.raw`
const LAYER = /\bCREATE\s+(?:VIRTUAL\s+)?TABLE\b|\bnew\s+Database\s*\(|\bsqlite3\.connect\s*\(|\bopenMemory\s*\(/i;
function check(payload, root, policy) {
  try {
    const e = edit(payload, root);
    if (!e || !/\.(ts|tsx|js|mjs|cjs|py|sql)$/i.test(e.rel) || /(^|\/)(test|tests|__tests__)\//.test(e.rel) || /\.test\./.test(e.rel)) return null;
    if (!e.newLines.some((l) => LAYER.test(l))) return null;
    if (!remindOnce(payload, root, policy, "02-1")) return null;
    return blocked(root, policy, "02-1", "this adds a storage or index layer in " + e.rel +
      " - declare how it reaches a second machine and measure that path before calling it done (docs/agent/03_SKILLS/Skill_Harness_SyncPath/Skill_Harness_SyncPath.md)." + ONCE);
  } catch { return null; }
}`);
