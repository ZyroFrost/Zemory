// Rule_Gate_76_DeployChecksFrame Do 6 - a deploy's check stops only the processes the deploy started, by id with their tree, never
// whatever runs under a name or listens on a port: that may be another app's check halfway through. Judged at PreToolUse on
// Write · Edit · MultiEdit of a script in an app repo (one with `frontend/config/shell.json`): a NEW line that kills by name or by
// port (`Stop-Process -Name` · `taskkill /IM` · `pkill` · `killall` · `kill-port` · `fuser -k` · `lsof -ti … | xargs kill` · a
// port lookup piped into `Stop-Process`) is blocked. Killing a saved id (`Stop-Process -Id $p.Id` · `taskkill /PID $pid /T`) passes.
"use strict";
const fs = require("node:fs");
const path = require("node:path");

const SCRIPT = /\.(ps1|psm1|sh|bash|cmd|bat|mjs|cjs|js|ts|py)$/i;
const KILL = [
  /Stop-Process\s+[^\n]*-Name\b/i,
  /\btaskkill\b[^\n]*\/IM\b/i,
  /\bkillall\s/,
  /\bpkill\s+(?!(?:[^\n]*\s)?-P\s)/, // `pkill -P <saved id>` stops the children of an id the script kept: that is by id
  /\bkill-port\b/i,
  /\bfuser\s+-k\b/,
  /\blsof\b[^\n]*-t[^\n]*\|\s*xargs\s+(-r\s+)?kill\b/,
  /Get-NetTCPConnection[^\n]*\|[^\n]*Stop-Process/i,
  /Get-Process\s+(-Name\s+)?["']?[A-Za-z][\w.*-]*["']?\s*\|\s*Stop-Process/i,
];

function appRoot(file) {
  let d = path.dirname(path.resolve(file));
  for (let i = 0; i < 8; i++) {
    if (fs.existsSync(path.join(d, "frontend", "config", "shell.json"))) return d;
    const up = path.dirname(d);
    if (up === d) break;
    d = up;
  }
  return null;
}
function addedLines(payload) {
  const ti = payload.tool_input || {};
  let added = "", before = "";
  if (payload.tool_name === "Write") {
    added = String(ti.content || "");
    try { before = fs.readFileSync(ti.file_path, "utf8"); } catch { before = ""; }
  } else if (payload.tool_name === "Edit") { added = String(ti.new_string || ""); before = String(ti.old_string || ""); }
  else if (payload.tool_name === "MultiEdit") for (const e of ti.edits || []) { added += "\n" + (e.new_string || ""); before += "\n" + (e.old_string || ""); }
  const had = new Set(before.split(/\r?\n/).map((l) => l.trim()));
  return added.split(/\r?\n/).filter((l) => l.trim() && !had.has(l.trim()) && !/^\s*(#|\/\/|::|REM\b)/i.test(l));
}

function check(payload) {
  try {
    if (!["Write", "Edit", "MultiEdit"].includes(payload.tool_name)) return null;
    const file = String((payload.tool_input || {}).file_path || "");
    if (!SCRIPT.test(file) || !appRoot(file)) return null;
    const bad = addedLines(payload).find((l) => KILL.some((re) => re.test(l)));
    if (!bad) return null;
    return "BLOCKED (guard layer 1): Rule_Gate_76_DeployChecksFrame - this script kills by name or by port: `" + bad.trim().slice(0, 110) +
      "` - that can stop another app's check halfway through (Do 6). Keep the id of each process the deploy starts and stop " +
      "only those, with their tree (`Stop-Process -Id $p.Id` · `taskkill /PID <id> /T /F`). There is no flag for this block.\n\n" +
      "The rule: Rule_Gate_76_DeployChecksFrame (Do 6).";
  } catch {
    return null; // a failing hook lets the call through
  }
}
module.exports = { check };
