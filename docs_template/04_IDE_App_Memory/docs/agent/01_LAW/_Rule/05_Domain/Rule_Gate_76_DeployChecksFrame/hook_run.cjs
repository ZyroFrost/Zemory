// Rule_Gate_76_DeployChecksFrame Do 9 - a browser check run by hand measures only what the change touched: the pages changed, at
// one screen, in one theme. The run at every required screen belongs to the deploy, after the install (Do 3).
// Judged at PreToolUse on Bash · PowerShell: `node … report_check.mjs` or `node … sneat_check.mjs` in the agent's own command. The
// deploy script starts its check itself, so its run is never seen here.
"use strict";

const RUN = /\bnode(?:\.exe)?["']?\s[^\n;|&]*?\b(report|sneat)_check\.mjs\b([^\n;|&]*)/gi;
// the run the requester asked for in full carries their words, for the person to read: # asked: "<their words>"
const ASKED = /#\s*asked:\s*["“][^"”\n]{6,}["”]/i;
const value = (args, name) => { const m = new RegExp("(?:^|\\s)--" + name + "(?:\\s+|=)([^\\s\"']+)", "i").exec(args); return m && !m[1].startsWith("--") ? m[1] : ""; };
const one = (v) => Boolean(v) && !v.includes(",");

/** What the run measures beyond the change, or "" when it is narrow enough. */
function tooWide(kind, args) {
  if (/\s--help\b/.test(args) || value(args, "changed-since")) return "";
  const lack = [];
  if (!value(args, "only") && !value(args, "page")) lack.push("names no page");
  if (!one(value(args, "screens")) && !one(value(args, "screen"))) lack.push("names no single screen");
  if (kind === "report" && !one(value(args, "themes"))) lack.push("names no single theme");
  return lack.join(", ");
}

function check(payload) {
  try {
    if (!["Bash", "PowerShell"].includes(payload.tool_name)) return null;
    const cmd = String((payload.tool_input || {}).command || "");
    if (ASKED.test(cmd)) return null;
    for (const m of cmd.matchAll(RUN)) {
      if (/\s--check\s+\S*$/.test(m[0].slice(0, m[0].search(/\b(?:report|sneat)_check\.mjs/i)))) continue;   // node --check reads the syntax only
      const kind = m[1].toLowerCase(), wide = tooWide(kind, " " + m[2]);
      if (!wide) continue;
      const right = kind === "report" ? "--only <page changed> --screens D1 --themes dark" : "--page <page changed> --screen D1";
      return "BLOCKED (guard layer 1): Rule_Gate_76_DeployChecksFrame - this run of " + kind + "_check.mjs " + wide + ". A check by hand " +
        "measures only the pages the change touched, at one screen and in one theme: `" + right + "`. The other screens are measured by the " +
        "deploy, after the install, on the pages the build touched. The requester asked for a wider run => end the command with " +
        "`# asked: \"<their words>\"`.";
    }
    return null;
  } catch { return null; }
}
module.exports = { check };
