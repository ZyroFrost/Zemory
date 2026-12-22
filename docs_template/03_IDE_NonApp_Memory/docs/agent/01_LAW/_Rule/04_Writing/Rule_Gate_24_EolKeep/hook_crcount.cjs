// Rule_Gate_24_EolKeep Do 6 - CRLF is counted by bytes, never with grep in Git Bash: grep there opens a file in text mode and
// drops the CR it is asked to count, so a CRLF file reads as clean. Judged at PreToolUse on Bash.
"use strict";

function grepCount(cmd) {
  const text = String(cmd || "").replace(/<<-?\s*(['"]?)(\w+)\1[^\n]*\n[\s\S]*?\n\s*\2\s*(?=\n|$)/g, "<<heredoc");
  // the pattern may hold a `$'\r$'`, a "\r" or a plain \r; a pipe inside quotes belongs to the pattern
  for (const m of text.matchAll(/\bgrep\b((?:'[^']*'|"[^"]*"|[^|;&\n'"])*)(\|\s*wc\s+-l\b)?/g)) {
    const args = m[1];
    if (/\\r(?![a-z])/i.test(args) && (m[2] || /(?:^|\s)-[a-zA-Z]*c[a-zA-Z]*(?=\s)|--count\b/.test(args))) return m[0].trim();
  }
  return null;
}

function check(payload) {
  try {
    if (payload.tool_name !== "Bash" || process.platform !== "win32" && payload.platform !== "win32") return null;
    const hit = grepCount((payload.tool_input || {}).command);
    if (!hit) return null;
    return "BLOCKED (guard layer 1): Rule_Gate_24_EolKeep - `" + hit.slice(0, 90) + "` counts carriage returns with grep, which " +
      "miscounts them on Windows (Do 6). Right: count the bytes, `python -c \"print(open('FILE','rb').read().count(b'\\r\\n'))\"`. " +
      "There is no flag for this block.\n\nThe rule: Rule_Gate_24_EolKeep (Do 6).";
  } catch {
    return null; // a failing hook lets the call through
  }
}
module.exports = { check, grepCount };
