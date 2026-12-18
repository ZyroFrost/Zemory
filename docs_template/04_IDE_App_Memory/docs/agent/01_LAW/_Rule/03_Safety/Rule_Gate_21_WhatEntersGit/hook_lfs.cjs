// Rule_Gate_21_WhatEntersGit Do 6 - heavy binaries (.pbix · .twb · .fig · .psd · model weights) enter git only through the LFS
// lines of `.gitattributes`. Judged at PreToolUse on Bash and PowerShell: a `git add` or `git commit <paths>` naming a file of a
// heavy kind, in a repo whose `.gitattributes` has no `filter=lfs` line for that extension, is blocked.
"use strict";
const fs = require("node:fs");
const path = require("node:path");

const HEAVY = /\.(pbix|pbit|twb|twbx|fig|psd|sketch|onnx|pt|pth|ckpt|safetensors|gguf|h5|tflite|mlmodel|mdf|ldf)$/i;

function repoOf(cmd, cwd) {
  const m = /\bgit\s+-C\s+("([^"]+)"|'([^']+)'|(\S+))/.exec(cmd);
  return m ? (m[2] || m[3] || m[4]) : cwd;
}
function lfsCovers(repo, ext) {
  let attrs = "";
  try { attrs = fs.readFileSync(path.join(repo, ".gitattributes"), "utf8"); } catch { return false; }
  return attrs.split(/\r?\n/).some((l) => /filter=lfs/.test(l) && new RegExp("\\*\\." + ext + "\\b", "i").test(l));
}

function check(payload, root) {
  try {
    if (!["Bash", "PowerShell"].includes(payload.tool_name)) return null;
    const raw = String((payload.tool_input || {}).command || "").replace(/<<-?\s*(['"]?)(\w+)\1[^\n]*\n[\s\S]*?\n\s*\2\s*(?=\n|$)/g, "");
    // a quoted string is a message or a path with spaces; messages (several lines, links) must never read as file names
    const cmd = raw.replace(/"(?:[^"\\]|\\.)*"|'[^']*'/g, '""');
    const re = /\bgit(?:\s+-C\s+\S+)*\s+(add|commit)\b([^;&|\n]*)/g;
    let m;
    while ((m = re.exec(cmd))) {
      const args = m[2].replace(/-[mF]\s+\S+/g, " ").split(/\s+/);
      for (const a of args) {
        const h = HEAVY.exec(a);
        if (!h || a.startsWith("-")) continue;
        const repo = repoOf(cmd, (payload.cwd || root || "."));
        if (lfsCovers(repo, h[1])) continue;
        return "BLOCKED (guard layer 1): Rule_Gate_21_WhatEntersGit - `" + a + "` is a heavy binary (." + h[1] + ") and `.gitattributes` " +
          "has no LFS line for it, so the whole file would enter git's history for good (Do 6). Right: add `*." + h[1] +
          " filter=lfs diff=lfs merge=lfs -text` to `.gitattributes` (or keep the file out of git), then stage it. There is no " +
          "flag for this block.\n\nThe rule: Rule_Gate_21_WhatEntersGit (Do 6).";
      }
    }
    return null;
  } catch {
    return null; // a failing hook lets the call through
  }
}
module.exports = { check };
