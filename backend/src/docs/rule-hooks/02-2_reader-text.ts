// 02-2 — a text written for readers follows the style rules: the door is creating a file meant to be handed over.
import { hook } from "./shared.js";

export default hook("02-2_reader-text.cjs", String.raw`
const OUT_DIR = /(^|\/)(reports?|deliverables?|outbox|handover|exports?|03_output)\//i;
const OUT_NAME = /(report|bao-?cao|email|mail|memo|handover|ban-?giao|announcement|thong-?bao)[^/]*\.(md|txt|html|docx)$/i;
function check(payload, root, policy) {
  try {
    const e = edit(payload, root);
    if (!e || e.exists || /^(docs\/(agent|plan)|\.claude)\//.test(e.rel)) return null;
    if (!OUT_DIR.test(e.rel) && !OUT_NAME.test(e.rel)) return null;
    if (!remindOnce(payload, root, policy, "02-2")) return null;
    return blocked(root, policy, "02-2", e.rel + " reads as a text handed to people - write it for the reader, by the style rules in .claude/skills/doc-write-style/SKILL.md." + ONCE);
  } catch { return null; }
}`);
