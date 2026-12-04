// 02-26 (+ 02-29 commit messages, 02-31 ①) — no Vietnamese without diacritics: new prose in .md files, new comment
// lines in code, and the message of a git commit.
import { hook, VI_JUDGE } from "./shared.js";

export default hook("02-26_vi-diacritics.cjs", VI_JUDGE + String.raw`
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
function check(payload, root, policy) {
  try {
    const ti = payload.tool_input || {};
    let lines = [], where = "";
    if (typeof ti.command === "string" && ti.command) {
      for (const msg of commitMessages(ti.command, root)) lines.push(...msg.split(/\r?\n/).filter((l) => !/^Co-Authored-By:/i.test(l)));
      where = "the commit message";
    } else {
      const e = edit(payload, root);
      if (!e || LANG_EXEMPT.some((re) => re.test(e.rel))) return null;
      where = e.rel;
      if (/\.md$/i.test(e.rel)) lines = e.newLines.filter((l) => !/^\s*\x60\x60\x60/.test(l));
      else if (CODE_EXT.test(e.rel)) lines = e.newLines.map((l) => commentText(l, /\.py$/i.test(e.rel))).filter((x) => x !== null);
      else return null;
    }
    const bad = [];
    for (const l of lines) { const w = viBare(l); if (w) bad.push("  " + l.trim().slice(0, 100) + "   [" + w + "]"); }
    if (!bad.length) return null;
    return blocked(root, policy, "02-26", "Vietnamese without diacritics in " + where + ":\n" + bad.slice(0, 4).join("\n") +
      "\nWrite it with diacritics, or in English. Names other people chose belong in quotes or backticks.");
  } catch { return null; }
}`);
