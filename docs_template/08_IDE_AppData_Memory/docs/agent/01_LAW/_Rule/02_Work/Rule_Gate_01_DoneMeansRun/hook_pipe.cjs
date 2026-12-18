// Rule_Gate_01_DoneMeansRun Do 4 - a gate's exit code is read from its own log, never through a pipe: `check | tail` returns
// tail's code, so a failed check reads as passed. Judged at PreToolUse on Bash and PowerShell: a check or build command whose
// output goes into a pipe, on a line that then uses the exit code (`&&` · `||` after the pipe, `$?`, `EXIT=`, `$LASTEXITCODE`),
// is blocked - unless the line sets `pipefail` or reads `PIPESTATUS`. A pipe only for reading the output passes.
// 18/12: `build-dist.mjs | tail -5 && build-stamp.mjs` stamped a build that had failed (the daemon held the exe).
"use strict";

const CHECK = new RegExp(
  "(?:^|[\\s;&|(])(?:" +
    "npm\\s+(?:run\\s+)?(?:test|build|check|lint|gate|typecheck)\\b|npx\\s+(?:tsc|eslint|vitest|jest|playwright)\\b|" +
    "node\\s+(?:--test\\b|\\S*(?:gate|build|check|test)[\\w-]*\\.m?[jt]s\\b)|" +
    "(?:python3?|py)\\s+(?:-m\\s+pytest\\b|\\S*(?:gate|test|check)[\\w-]*\\.py\\b)|pytest\\b|tsc\\b|eslint\\b|" +
    "cargo\\s+(?:test|build|check|clippy)\\b|go\\s+(?:test|build|vet)\\b|dotnet\\s+(?:test|build)\\b|make\\s+(?:test|check|build)\\b|" +
    "zemory\\s+(?:validate|conform|gates)\\b" +
  ")",
  "i",
);

/** Split a command line into pipelines with the operator that ends each one (`;` · newline · `&&` · `||` · end). */
function pipelines(cmd) {
  const out = [];
  let cur = "", q = null;
  for (let i = 0; i < cmd.length; i++) {
    const c = cmd[i], n = cmd[i + 1];
    if (q) { cur += c; if (c === q) q = null; continue; }
    if (c === "'" || c === '"') { q = c; cur += c; continue; }
    if ((c === "&" && n === "&") || (c === "|" && n === "|")) { out.push({ text: cur, end: c + n }); cur = ""; i++; continue; }
    if (c === ";" || c === "\n") { out.push({ text: cur, end: c }); cur = ""; continue; }
    cur += c;
  }
  out.push({ text: cur, end: "" });
  return out;
}

/** The pipeline holds a bare `|` (outside quotes) after a check command. */
function pipedCheck(text) {
  const m = CHECK.exec(text);
  if (!m) return null;
  let q = null;
  for (let i = m.index; i < text.length; i++) {
    const c = text[i];
    if (q) { if (c === q) q = null; continue; }
    if (c === "'" || c === '"') { q = c; continue; }
    if (c === "|") return m[0].trim();
  }
  return null;
}

function check(payload) {
  try {
    if (!["Bash", "PowerShell"].includes(payload.tool_name)) return null;
    // a heredoc body is data (a script fed to an interpreter), not the command line
    const cmd = String((payload.tool_input || {}).command || "").replace(/<<-?\s*(['"]?)(\w+)\1[^\n]*\n[\s\S]*?\n\s*\2\s*(?=\n|$)/g, "<<heredoc");
    if (!cmd.includes("|")) return null;
    if (/pipefail|PIPESTATUS/.test(cmd)) return null;
    const ps = pipelines(cmd);
    for (let k = 0; k < ps.length; k++) {
      const hit = pipedCheck(ps[k].text);
      if (!hit) continue;
      const rest = ps.slice(k + 1).map((p) => p.text).join(" ");
      // PowerShell: $LASTEXITCODE stays the native program's code through a pipe into a cmdlet (`| Out-String`), so only `$?`
      // (the pipeline's last command) reads the wrong code there
      const usesExit = payload.tool_name === "PowerShell"
        ? /\$\?/.test(rest)
        : ps[k].end === "&&" || ps[k].end === "||" || /\$\?|\bEXIT=|\bexit=/i.test(rest);
      if (!usesExit) continue;
      return "BLOCKED (guard layer 1): Rule_Gate_01_DoneMeansRun - this reads the exit code of `" + hit + "` through a pipe: " +
        "the pipe returns the code of its LAST command (`tail`, `grep`, `Select-Object`), so a failed check reads as passed (Do 4). " +
        "Right: `" + hit + " ... > gate.log 2>&1; echo EXIT=$?` and read the log, or put `set -o pipefail;` first. There is no flag " +
        "for this block.\n\nThe rule: Rule_Gate_01_DoneMeansRun (Do 4).";
    }
    return null;
  } catch {
    return null; // a failing hook lets the call through
  }
}
module.exports = { check, pipelines, pipedCheck };
