// 02-24 — EOL: a Write that would turn a CRLF file into LF (or back) rewrites every line and buries the real change.
// 04/12: a shell rewrite does the same - PowerShell's Set-Content / Out-File / ">" join lines with CRLF on Windows (an LF
// file comes back CRLF), and unix2dos / dos2unix flip a file outright.
import { hook } from "./shared.js";
import { SHELL_WRITES } from "./shell-writes.js";

export default hook("02-24_eol-keep.cjs", SHELL_WRITES + String.raw`
function style(s) {
  const crlf = (s.match(/\r\n/g) || []).length;
  const lf = (s.match(/\n/g) || []).length - crlf;
  if (crlf > 0 && lf === 0) return "CRLF";
  if (lf > 0 && crlf === 0) return "LF";
  return null;
}
// What a shell rewrite leaves the file as, or null when it keeps the line endings.
function shellAfter(e) {
  if (e.how === "unix2dos") return "CRLF";
  if (e.how === "dos2unix") return "LF";
  if (!e.ps || process.platform !== "win32" || e.mode === "append" || e.mode === "fetch" || e.mode === "copy") return null;
  // -NoNewline writes the text exactly as given: Get-Content -Raw ... | Set-Content -NoNewline puts the file back as it was, and
  // a -Value that spells no CR writes LF (07/12: Set-Content -Value ("x" + "\x60n") -NoNewline was blocked as LF into CRLF)
  if (e.noNewline && (e.raw || (e.fromValue && !e.cr))) return null;
  return "CRLF";
}
function check(payload, root, policy) {
  try {
    for (const e of edits(payload, root)) {
      if (!e.exists) continue;
      let before, after, how;
      if (e.tool === "Write") { before = style(e.removed); after = style(e.added); how = "this Write"; }
      else if (e.tool === "Shell") { before = style(e.before); after = shellAfter(e); how = "this command (" + e.how + ")"; }
      else continue;
      if (!before || !after || before === after) continue;
      // A repo that locks EOL in .gitattributes ("* text=auto ...") lets git normalise; the rule is met there.
      try { if (/^\*\s+text=auto\b/m.test(fs.readFileSync(path.join(root, ".gitattributes"), "utf8"))) return null; } catch {}
      return blocked(root, policy, "02-24", how + " turns " + e.rel + " from " + before + " into " + after +
        " - every line would show as changed. Use Edit (it keeps the file's line endings), or write it back with " + before +
        " (PowerShell: Get-Content -Raw ... | Set-Content -NoNewline).");
    }
    return null;
  } catch { return null; }
}`);
