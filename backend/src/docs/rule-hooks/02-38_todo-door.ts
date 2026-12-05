// 02-38 — the ledger's way IN: a new open item in 05_TODO needs the user's yes first (one-use flag .allow-todo).
// Counted, not diffed: rewording or closing an item is not a new item. 04/12: a shell write counts too (echo >>, Add-Content,
// a heredoc, sed -i), case-blind on Windows.
import { hook } from "./shared.js";
import { SHELL_WRITES } from "./shell-writes.js";

export default hook("02-38_todo-door.cjs", SHELL_WRITES + String.raw`
const OPEN = /^\s*(?:[-*]|\d+\.|#{2,4})\s+\[[ ~]\]/gm;
const fold = (s) => (process.platform === "win32" ? String(s).toLowerCase() : String(s));
function check(payload, root, policy) {
  try {
    for (const e of edits(payload, root)) {
      if (!policy.todo_file || fold(e.rel) !== fold(policy.todo_file)) continue;
      const after = (e.added.match(OPEN) || []).length, before = (e.removed.match(OPEN) || []).length;
      if (after <= before) continue;
      return { flag: "todo", subject: e.rel + ":" + after, msg: blocked(root, policy, "02-38",
        "this adds " + (after - before) + " open item(s) to " + e.rel + " - an item enters the ledger only after it is approved in this session. " +
        "Ask ONE question with your proposal; a repair that was asked for, or a duty an existing rule imposes, counts as approved already.") };
    }
    return null;
  } catch { return null; }
}`);
