// 02-2 — a text written for readers follows the style rules: the door is creating a file meant to be handed over
// (with a file tool or, since 04/12, a shell command: cat > f <<X, echo > f, Set-Content).
import { hook } from "./shared.js";
import { SHELL_WRITES } from "./shell-writes.js";

export default hook("02-2_reader-text.cjs", SHELL_WRITES + String.raw`
const OUT_DIR = /(^|\/)(reports?|deliverables?|outbox|handover|exports?|03_output)\//i;
const OUT_NAME = /(report|bao-?cao|email|mail|memo|handover|ban-?giao|announcement|thong-?bao)[^/]*\.(md|txt|html|docx)$/i;
function check(payload, root, policy) {
  try {
    for (const e of edits(payload, root)) {
      if (e.exists || e.mode === "fetch" || /^(docs\/(agent|plan)|\.claude)\//i.test(e.rel)) continue;
      if (!OUT_DIR.test(e.rel) && !OUT_NAME.test(e.rel)) continue;
      if (!remindOnce(payload, root, policy, "02-2")) return null;
      return blocked(root, policy, "02-2", e.rel + " reads as a text handed to people - write it for the reader, by the style rules in docs/agent/03_SKILLS/Skill_Doc_WriteStyle/Skill_Doc_WriteStyle.md." + ONCE);
    }
    return null;
  } catch { return null; }
}`);
