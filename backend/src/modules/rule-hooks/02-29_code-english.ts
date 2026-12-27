// 02-29 — code is English, comments included (plan/28 §0o): a NEW or changed comment line in a code file that carries
// Vietnamese letters. Old comments are left alone until their line is touched — that is how the debt is paid down.
// 04/12: technical logs too (console / logger / print / Write-Host calls whose text is Vietnamese), the comments of .ps1 / .sh
// (#) and .sql (--), and code written by a shell command.
// 23/12: a comment line is judged by the language that carries it: an English one that names a label, a person or an amount in dong passes.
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
// Which language a comment is written in: the one of the words that join it. An English sentence that names a label, a dish or a person, or an
// amount in dong, is English (Do 3); a Vietnamese one full of table names is Vietnamese. Until 23/12 the share of Vietnamese words decided.
// Both ways on every comment with such letters that 25 repos added since July: of the 37 the share held after 13/12, 23 were English and pass now.
const set = (words) => new Set(words.split(" "));
// words both languages write (in, to, so, do, an, may, can, no) tell nothing and stand in neither list
const EN_JOINS = set("the of and is are was were not with for from by it its this that these which when then than only each every one but if both after before under into has have " +
  "had does did will must cannot never all any same still now here there who what where while until because since between without other as or be on at would could should " +
  "also already they their our he his her your been being more most less out up down off again once such through during above below against how why whose about over");
const VI_JOINS = set("của và là thì mà để khi nếu từ vào rồi đã đang sẽ không chưa được bị với này đó kia các những mỗi mọi cũng vẫn chỉ lại lên xuống nên vì bởi tới đến hoặc nhưng một có " +
  "đây ấy nó nào gì sao đều còn dù tại trên dưới giữa sau trước phải cần muốn về bằng như hơn nhất rất quá cả tự đủ thiếu lấy bỏ thay theo trong cho ra sang qua hai ở").add("ko");
// a Vietnamese syllable written without marks: an English word has another shape
const SYLLABLE = /^(?:ngh?|[cgknpt]h|tr|gi|qu|[bcdghklmnpqrstvx])?[aeiouy]{1,3}(?:ng|nh|ch|[cmnpt])?$/i;
// names of the code (a.b, a_b, a/b, aB, a1), of people and places (each word capitalised), and a label of up to four words inside the sentence
const CODE_NAME = /[^\s(),;:]*(?:\p{L}|\d)[._\\/$@#=]+(?:\p{L}|\d)[^\s(),;:]*|(?<![\p{L}\d])[\p{L}\d]*(?:\p{Ll}\p{Lu}|\d\p{L}|\p{L}\d)[\p{L}\d]*/gu;
const PROPER_NAME = /(?<!\p{L})\p{Lu}\p{Ll}*(?:\s+\p{Lu}\p{Ll}*){1,4}(?!\p{L})/gu;
const LABEL = /(?<![\p{L}\d])\p{Lu}\p{Ll}*(?:\s+(?:\p{Ll}+|\p{Lu}{2,4})){0,3}(?!\p{L})/gu;
const wordsOf = (s) => s.match(/\p{L}+/gu) || [], marked = (w) => VI_LETTER.test(w);
function isLabel(m, at, all) {
  if (!marked(m) || !wordsOf(m).every((w) => marked(w) || SYLLABLE.test(w))) return false;
  return at ? !/[.!?]\s+$/.test(all.slice(0, at)) : /^\s*\(/.test(all.slice(m.length)); // the first words of a comment are a label only before a note: Label (note)
}
function inVietnamese(text) {
  const t = text.replace(/\d\s?(?:đồng|triệu|nghìn|tỷ|đ)(?!\p{L})/giu, "0").replace(CODE_NAME, "0").replace(/^[^\p{L}]+/u, "");
  if (!wordsOf(t).some(marked)) return false;
  const left = wordsOf(t.replace(PROPER_NAME, (m) => (marked(m) ? "0" : m)).replace(LABEL, (m, at, all) => (isLabel(m, at, all) ? "0" : m)));
  const count = (f) => left.filter(f).length, vi = count((w) => VI_JOINS.has(w.toLowerCase())), en = count((w) => !/^[A-Z]{2,}$/.test(w) && EN_JOINS.has(w.toLowerCase())); // NOT NULL is a keyword
  if (vi || en) return vi >= en;
  return count(marked) > 0 && count(marked) >= count((w) => /^[A-Z]?[a-z]+$/.test(w) && !SYLLABLE.test(w));
}
function check(payload, root, policy) {
  try {
    for (const e of edits(payload, root)) {
      if ((!CODE_EXT.test(e.rel) && !SCRIPT_EXT.test(e.rel)) || LANG_EXEMPT.some((re) => re.test(e.rel))) continue;
      const kind = /\.(py|ps1|psm1|sh|bash)$/i.test(e.rel) ? "hash" : /\.sql$/i.test(e.rel) ? "sql" : "slash";
      const read = (l) => { const c = commentText(l, kind); return c !== null && VI_LETTER.test(c) ? c : ""; };
      const bad = e.newLines.filter((l) => inVietnamese(read(l)));
      if (bad.length) return blocked(root, policy, "02-29", "a comment in " + e.rel + " is written in Vietnamese - code is English, comments included:\n" +
        bad.slice(0, 3).map((l) => "  " + l.trim().slice(0, 100)).join("\n") +
        "\nWrite the comment in English. Vietnamese belongs in the docs and in the UI dictionaries; a label or a name stays as it is.");
      const logs = e.newLines.filter((l) => { const m = LOG_CALL.exec(l); return m && VI_LETTER.test(m[2]); });
      if (logs.length) return blocked(root, policy, "02-29", "a technical log in " + e.rel + " is written in Vietnamese - logs and CLI output are English:\n" +
        logs.slice(0, 3).map((l) => "  " + l.trim().slice(0, 100)).join("\n") +
        "\nWrite the log in English. Text a reader of the product sees goes through the UI dictionaries.");
    }
    return null;
  } catch { return null; }
}`);
