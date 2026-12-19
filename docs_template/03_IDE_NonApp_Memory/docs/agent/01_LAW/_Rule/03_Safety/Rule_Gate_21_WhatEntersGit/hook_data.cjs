// Rule_Gate_21_WhatEntersGit Do 5 - real data (sources · extracts · customer data) never enters git; the repo keeps small fake
// samples only. Judged at PreToolUse on Bash and PowerShell: a `git add` or `git commit <paths>` naming a data file (.csv · .tsv ·
// .xlsx · .xls · .parquet · .feather · .db · .sqlite · .accdb · .dta · .sav) that lies under a real-data folder (`data/` ·
// `exports/` · `raw/`) or weighs over 1 MB is blocked. A sample under `fixtures/` · `samples/` · `test(s)/` · `examples/` passes.
"use strict";
const fs = require("node:fs");
const path = require("node:path");

const DATA = /\.(csv|tsv|xlsx|xlsm|xls|parquet|feather|db|sqlite|sqlite3|accdb|mdb|dta|sav)$/i;
const SAMPLE = /(^|[\\/])(fixtures?|samples?|tests?|test_?data|examples?|__tests__)[\\/]/i;
const REAL = /(^|[\\/])(data|exports?|raw|01_raw|extracts?)[\\/]/i;
const MB = 1024 * 1024;

function check(payload, root) {
  try {
    if (!["Bash", "PowerShell"].includes(payload.tool_name)) return null;
    const raw = String((payload.tool_input || {}).command || "").replace(/<<-?\s*(['"]?)(\w+)\1[^\n]*\n[\s\S]*?\n\s*\2\s*(?=\n|$)/g, "");
    const cmd = raw.replace(/"(?:[^"\\]|\\.)*"|'[^']*'/g, '""'); // quoted text: messages, never file names
    const re = /\bgit(?:\s+-C\s+(\S+))?\s+(add|commit)\b([^;&|\n]*)/g;
    let m;
    while ((m = re.exec(cmd))) {
      const repo = m[1] || payload.cwd || root || ".";
      const args = m[3].replace(/-[mF]\s+\S+/g, " ").split(/\s+/).filter((a) => a && !a.startsWith("-"));
      for (const a of args) {
        if (!DATA.test(a) || SAMPLE.test(a)) continue;
        let big = false;
        try { big = fs.statSync(path.resolve(repo, a)).size > MB; } catch { big = false; }
        if (!REAL.test(a) && !big) continue;
        return "BLOCKED (guard layer 1): Rule_Gate_21_WhatEntersGit - `" + a + "` is real data (" + (big ? "over 1 MB" : "a data folder") +
          ") and would stay in git's history for good (Do 5). Keep real data out of git (`data/` is gitignored); commit only a small " +
          "fake sample under `fixtures/`. There is no flag for this block.\n\nThe rule: Rule_Gate_21_WhatEntersGit (Do 5).";
      }
    }
    return null;
  } catch {
    return null; // a failing hook lets the call through
  }
}
module.exports = { check };
