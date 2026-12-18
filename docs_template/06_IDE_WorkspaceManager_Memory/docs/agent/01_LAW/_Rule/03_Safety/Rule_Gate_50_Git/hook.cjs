// Rule_Gate_50_Git Do 5 - a commit takes only the paths this session wrote: `git commit -a` / `--all` / `-am` sweeps in every
// tracked change of the tree, including what another session of the repo is editing. Judged at PreToolUse on Bash and
// PowerShell, in this repo or another one (`git -C <repo>`): a `git commit` with `-a` (alone or bundled: `-am`, `-av`) or
// `--all` is blocked. `git commit --only <paths>` and `git commit <paths>` pass. A heredoc body (a commit message) is not read.
// 18/12: the guard blocked `git add -A` everywhere but let `git commit -am` through.
"use strict";

/** `git [-C <dir>] [-c k=v] commit …` with an -a flag, outside quotes and heredoc bodies. */
function commitAll(cmd) {
  const text = String(cmd || "")
    .replace(/<<-?\s*(['"]?)(\w+)\1[^\n]*\n[\s\S]*?\n\s*\2\s*(?=\n|$)/g, "<<heredoc")
    .replace(/"(?:[^"\\]|\\.)*"|'[^']*'/g, '""');
  const re = /\bgit(?:\s+(?:-C\s+\S+|-c\s+\S+|--git-dir=\S+|--work-tree=\S+))*\s+commit\b([^;&|\n]*)/g;
  let m;
  while ((m = re.exec(text))) {
    const args = m[1];
    if (/(?:^|\s)--all\b/.test(args) || /(?:^|\s)-(?!-)[a-zA-Z]*a[a-zA-Z]*\b/.test(args)) return m[0].trim();
  }
  return null;
}

function check(payload) {
  try {
    if (!["Bash", "PowerShell"].includes(payload.tool_name)) return null;
    const hit = commitAll((payload.tool_input || {}).command);
    if (!hit) return null;
    return "BLOCKED (guard layer 1): Rule_Gate_50_Git - `" + hit.slice(0, 80) + "` commits every tracked change of the tree, " +
      "including what another session of the repo is editing (Do 5). Right: `git commit --only <the paths this session wrote> -m …` " +
      "(stage new files with `git add <path>` first). There is no flag for this block.\n\nThe rule: Rule_Gate_50_Git (Do 5).";
  } catch {
    return null; // a failing hook lets the call through
  }
}
module.exports = { check, commitAll };
