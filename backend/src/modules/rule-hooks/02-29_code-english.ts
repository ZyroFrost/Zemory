// 02-29 — code is English, comments included (plan/28 §0o): a NEW or changed comment line in a code file that carries
// Vietnamese letters. Old comments are left alone until their line is touched — that is how the debt is paid down.
// 04/12: technical logs too (console / logger / print / Write-Host calls whose text is Vietnamese), the comments of .ps1 / .sh
// (#) and .sql (--), and code written by a shell command.
import { hook } from "./shared.js";
import { SHELL_WRITES } from "./shell-writes.js";

export default hook("02-29_code-english.cjs", SHELL_WRITES + String.raw`
const VI_LETTER = /[àáạảãâầấậẩẫăằắặẳẵèéẹẻẽêềếệểễìíịỉĩòóọỏõôồốộổỗơờớợởỡùúụủũưừứựửữỳýỵỷỹđ]/i;
const SCRIPT_EXT = /\.(ps1|psm1|sh|bash|sql)$/i;
// A technical log: its text is for whoever runs or debugs the code, not a reader of the product's screens.
const LOG_CALL = /(?:\bconsole\.(?:log|info|warn|error|debug|trace)|\b(?:logger|log|logging|LOG|Log)\.(?:log|info|warn|warning|error|debug|trace|fatal|critical|exception)|\b[a-z]\w*Log|\bprint|\bWrite-(?:Host|Verbose|Warning|Debug|Error|Output))\s*\(?\s*(?:f|r)?(["'\x60])((?:\\.|(?!\1).)*)\1/;
// The comment part of a code line; string literals first, so a "//" inside a string is data.
function commentText(line, kind) {
  const code = line.replace(new RegExp(BT + "(?:\\\\.|[^" + BT + "\\\\])*" + BT, "g"), "''")
    .replace(/'(?:\\.|[^'\\])*'/g, "''").replace(/"(?:\\.|[^"\\])*"/g, "''");
  const re = kind === "hash" ? /#\s*(.*)$/ : kind === "sql" ? /--\s*(.*)$/ : /(?:(?:^|[^:])\/\/|\/\*|^\s*\*)\s*(.*)$/;
  const m = code.match(re);
  return m ? m[1] : null;
}
function check(payload, root, policy) {
  try {
    for (const e of edits(payload, root)) {
      if ((!CODE_EXT.test(e.rel) && !SCRIPT_EXT.test(e.rel)) || LANG_EXEMPT.some((re) => re.test(e.rel))) continue;
      const kind = /\.(py|ps1|psm1|sh|bash)$/i.test(e.rel) ? "hash" : /\.sql$/i.test(e.rel) ? "sql" : "slash";
      const bad = e.newLines.filter((l) => { const c = commentText(l, kind); return c !== null && VI_LETTER.test(c); });
      if (bad.length) return blocked(root, policy, "02-29", "a comment in " + e.rel + " is written in Vietnamese - code is English, comments included:\n" +
        bad.slice(0, 3).map((l) => "  " + l.trim().slice(0, 100)).join("\n") +
        "\nWrite the comment in English. Vietnamese belongs in the docs and in the UI dictionaries.");
      const logs = e.newLines.filter((l) => { const m = LOG_CALL.exec(l); return m && VI_LETTER.test(m[2]); });
      if (logs.length) return blocked(root, policy, "02-29", "a technical log in " + e.rel + " is written in Vietnamese - logs and CLI output are English:\n" +
        logs.slice(0, 3).map((l) => "  " + l.trim().slice(0, 100)).join("\n") +
        "\nWrite the log in English. Text a reader of the product sees goes through the UI dictionaries.");
    }
    return null;
  } catch { return null; }
}`);
