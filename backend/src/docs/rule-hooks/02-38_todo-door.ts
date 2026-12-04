// 02-38 — the ledger's way IN: a new open item in 05_TODO needs the user's yes first (one-use flag .allow-todo).
// Counted, not diffed: rewording or closing an item is not a new item.
import { hook } from "./shared.js";

export default hook("02-38_todo-door.cjs", String.raw`
const OPEN = /^\s*(?:[-*]|\d+\.|#{2,4})\s+\[[ ~]\]/gm;
function check(payload, root, policy) {
  try {
    const e = edit(payload, root);
    if (!e || e.rel !== (policy.todo_file || "")) return null;
    const after = (e.added.match(OPEN) || []).length, before = (e.removed.match(OPEN) || []).length;
    if (after <= before) return null;
    return { flag: "todo", subject: e.rel + ":" + after, msg: blocked(root, policy, "02-38",
      "this adds " + (after - before) + " open item(s) to " + e.rel + " - an item enters the ledger only after it is approved in this session. " +
      "Ask ONE question with your proposal; a repair that was asked for, or a duty an existing rule imposes, counts as approved already.") };
  } catch { return null; }
}`);
