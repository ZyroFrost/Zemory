// Rule_Gate_44_RepoScope Do 8 - before a repo is called clean, `git status` runs with its error output shown: exit 128 says the
// folder is not a repository, and an empty answer then reads as "clean". Judged at PreToolUse on Bash and PowerShell: a
// `git status` (any repo, `git -C <dir> status` too) whose error stream is thrown away (`2>/dev/null` · `2>$null` · `2>nul` ·
// `2>&-`) is blocked. `2>&1` (errors shown with the output) passes.
"use strict";

function hiddenStatus(cmd) {
  // heredoc bodies and quoted strings are text (a message, a printf), not the command line
  const text = String(cmd || "")
    .replace(/<<-?\s*(['"]?)(\w+)\1[^\n]*\n[\s\S]*?\n\s*\2\s*(?=\n|$)/g, "<<heredoc")
    .replace(/"(?:[^"\\]|\\.)*"|'[^']*'/g, '""');
  const re = /\bgit(?:\s+(?:-C\s+\S+|-c\s+\S+))*\s+status\b[^;&|\n]*/g;
  let m;
  while ((m = re.exec(text))) {
    if (/\b2>\s*(?:\/dev\/null|\$null|nul\b|&-)/i.test(m[0])) return m[0].trim();
  }
  return null;
}

function check(payload) {
  try {
    if (!["Bash", "PowerShell"].includes(payload.tool_name)) return null;
    const hit = hiddenStatus((payload.tool_input || {}).command);
    if (!hit) return null;
    return "BLOCKED (guard layer 1): Rule_Gate_44_RepoScope - `" + hit.slice(0, 90) + "` throws away git's error output: exit 128 " +
      "(not a repository) then reads as an empty, clean tree (Do 8). Right: run it with errors shown (`git status --short` or " +
      "`2>&1`) and read the exit code. There is no flag for this block.\n\nThe rule: Rule_Gate_44_RepoScope (Do 8).";
  } catch {
    return null; // a failing hook lets the call through
  }
}
module.exports = { check, hiddenStatus };
