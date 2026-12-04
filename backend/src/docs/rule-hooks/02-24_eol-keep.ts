// 02-24 — EOL: a Write that would turn a CRLF file into LF (or back) rewrites every line and buries the real change.
import { hook } from "./shared.js";

export default hook("02-24_eol-keep.cjs", String.raw`
function style(s) {
  const crlf = (s.match(/\r\n/g) || []).length;
  const lf = (s.match(/\n/g) || []).length - crlf;
  if (crlf > 0 && lf === 0) return "CRLF";
  if (lf > 0 && crlf === 0) return "LF";
  return null;
}
function check(payload, root, policy) {
  try {
    const e = edit(payload, root);
    if (!e || e.tool !== "Write" || !e.exists) return null;
    const before = style(e.removed), after = style(e.added);
    if (!before || !after || before === after) return null;
    // A repo that locks EOL in .gitattributes ("* text=auto ...") lets git normalise; the rule is met there.
    try { if (/^\*\s+text=auto\b/m.test(fs.readFileSync(path.join(root, ".gitattributes"), "utf8"))) return null; } catch {}
    return blocked(root, policy, "02-24", "this Write turns " + e.rel + " from " + before + " into " + after +
      " - every line would show as changed. Use Edit (it keeps the file's line endings) or write with " + before + ".");
  } catch { return null; }
}`);
