// 02-26 (+ 02-29 commit messages, 02-31 ①) — no Vietnamese without diacritics: new prose in .md files, new comment
// lines in code, and the message of a git commit.
import { hook, VI_JUDGE } from "./shared.js";
import { SHELL_WRITES } from "./shell-writes.js";

export default hook("02-26_vi-diacritics.cjs", VI_JUDGE + SHELL_WRITES + String.raw`
// The comment part of a code line. String literals go first: a "//" inside a string (a URL, a test fixture) is data —
// caught on this very test file the day the hook was built.
function commentText(line, py) {
  const code = line.replace(new RegExp(BT + "(?:\\\\.|[^" + BT + "\\\\])*" + BT, "g"), "''")
    .replace(/'(?:\\.|[^'\\])*'/g, "''").replace(/"(?:\\.|[^"\\])*"/g, "''");
  const m = code.match(py ? /#\s*(.*)$/ : /(?:(?:^|[^:])\/\/|\/\*|^\s*\*)\s*(.*)$/);
  return m ? m[1] : null;
}
function commitMessages(cmd, root) {
  if (!/\bgit\b[^\n]*\bcommit\b/.test(cmd)) return [];
  const out = [];
  for (const m of cmd.matchAll(/(?:^|\s)-m\s*(?:"((?:\\"|[^"])*)"|'([^']*)')/g)) out.push(m[1] || m[2] || "");
  const f = /(?:^|\s)(?:-F|--file)\s+("[^"]+"|'[^']+'|\S+)/.exec(cmd);
  if (f) { try { out.push(fs.readFileSync(path.resolve(root, f[1].replace(/^["']|["']$/g, "")), "utf8")); } catch {} }
  return out;
}
const VI_DICT = /(^|\/)(i18n|locales?|lang|dictionaries|messages)\/(.*\/)?(vi|vi-VN|vi_VN)(\.[a-z]+)?\.json$|(^|\/)vi(-VN)?\.json$/i;
// a label or a sentence starts with a capital, which viBare reads as a proper noun: the first letter is lowered
const opening = (s) => s.replace(/^(\s*)([A-Z])/, (all, sp, c) => sp + c.toLowerCase());
function readerLines(e) {
  const got = readerText(e);
  return got && !/\.(md|ts|js|mjs|cjs|py)$/i.test(e.rel) ? got.map(opening) : got;
}
function readerText(e) {
  const nl = e.newLines;
  if (/\.md$/i.test(e.rel)) return nl.filter((l) => !/^\s*\x60\x60\x60/.test(l));
  if (VI_DICT.test(e.rel)) return nl.map((l) => (/:\s*"((?:\\.|[^"\\])*)"/.exec(l) || [])[1]).filter(Boolean);
  if (/\.(txt|html?)$/i.test(e.rel)) return nl.map((l) => l.replace(/<[^>]*>/g, " ")).filter((l) => l.trim());
  if (/\.(tsx|jsx|vue)$/i.test(e.rel)) {
    const out = [];
    for (const l of nl) {
      const c = commentText(l, false);
      if (c !== null) out.push(c);
      for (const m of l.matchAll(/>([^<>{}]*[A-Za-z][^<>{}]*)</g)) out.push(m[1]);
      for (const m of l.matchAll(/\b(?:label|title|placeholder|alt|aria-label|text)=["']([^"']+)["']/g)) out.push(m[1]);
    }
    return out;
  }
  if (CODE_EXT.test(e.rel)) return nl.map((l) => commentText(l, /\.py$/i.test(e.rel))).filter((x) => x !== null);
  return null;
}
function check(payload, root, policy) {
  try {
    const ti = payload.tool_input || {};
    let lines = [], where = "";
    if (typeof ti.command === "string" && ti.command) {
      for (const msg of commitMessages(ti.command, root)) lines.push(...msg.split(/\r?\n/).filter((l) => !/^Co-Authored-By:/i.test(l)));
      where = "the commit message";
    }
    // 04/12: the file tools and the files a shell command writes; besides .md and code comments, the texts a reader sees:
    // a Vietnamese UI dictionary (.json values), JSX text and its quoted props in .tsx/.jsx, .txt and .html prose
    for (const e of lines.length ? [] : edits(payload, root)) {
      if (LANG_EXEMPT.some((re) => re.test(e.rel))) continue;
      const got = readerLines(e);
      if (got && got.length) { lines = got; where = e.rel; break; }
    }
    const bad = [];
    for (const l of lines) { const w = viBare(l); if (w) bad.push("  " + l.trim().slice(0, 100) + "   [" + w + "]"); }
    if (!bad.length) return null;
    return blocked(root, policy, "02-26", "Vietnamese without diacritics in " + where + ":\n" + bad.slice(0, 4).join("\n") +
      "\nWrite it with diacritics, or in English. Names other people chose belong in quotes or backticks.");
  } catch { return null; }
}`);
