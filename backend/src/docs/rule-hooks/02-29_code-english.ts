// 02-29 — code is English, comments included (plan/28 §0o): a NEW or changed comment line in a code file that carries
// Vietnamese letters. Old comments are left alone until their line is touched — that is how the debt is paid down.
import { hook } from "./shared.js";

export default hook("02-29_code-english.cjs", String.raw`
const VI_LETTER = /[àáạảãâầấậẩẫăằắặẳẵèéẹẻẽêềếệểễìíịỉĩòóọỏõôồốộổỗơờớợởỡùúụủũưừứựửữỳýỵỷỹđ]/i;
// The comment part of a code line; string literals first, so a "//" inside a string is data.
function commentText(line, py) {
  const code = line.replace(new RegExp(BT + "(?:\\\\.|[^" + BT + "\\\\])*" + BT, "g"), "''")
    .replace(/'(?:\\.|[^'\\])*'/g, "''").replace(/"(?:\\.|[^"\\])*"/g, "''");
  const m = code.match(py ? /#\s*(.*)$/ : /(?:(?:^|[^:])\/\/|\/\*|^\s*\*)\s*(.*)$/);
  return m ? m[1] : null;
}
function check(payload, root, policy) {
  try {
    const e = edit(payload, root);
    if (!e || !CODE_EXT.test(e.rel) || LANG_EXEMPT.some((re) => re.test(e.rel))) return null;
    const py = /\.py$/i.test(e.rel);
    const bad = e.newLines.filter((l) => { const c = commentText(l, py); return c !== null && VI_LETTER.test(c); });
    if (!bad.length) return null;
    return blocked(root, policy, "02-29", "a comment in " + e.rel + " is written in Vietnamese - code is English, comments included:\n" +
      bad.slice(0, 3).map((l) => "  " + l.trim().slice(0, 100)).join("\n") +
      "\nWrite the comment in English. Vietnamese belongs in the docs and in the UI dictionaries.");
  } catch { return null; }
}`);
