// Rule_Gate_73_GateEveryRule Do 7 - a new duty step in a law comes with its blocking check in the same change. Judged at
// PreToolUse on a write to a law's header file on HS (`docs_template/_Store/01_LAW/_Rule/<code>/<law>/<law>.md`): when the
// write leaves the `## Do` section with more numbered steps than the last commit had, the law's `gate.json` must already hold
// a blocking check - a `hook` or an action door (`prompt.act`) - and more tool-call cases (`tool_name`) than at the last commit,
// or a `core` reason. A keyword reminder alone does not count: it recalls, it never blocks.
"use strict";
const fs = require("node:fs");
const path = require("node:path");
const cp = require("node:child_process");

const STORE_MARK = "/docs_template/_Store/";
const LAW = /^01_LAW\/_Rule\/\d{2}_[A-Za-z]+\/((?:Rule)_(?:Gate|Keys|Core)_\d+_[A-Za-z0-9]+)\/\1\.md$/;

function doSteps(text) {
  const lines = String(text || "").split(/\r?\n/);
  const at = lines.findIndex((l) => /^##\s+Do\s*$/.test(l));
  if (at < 0) return 0;
  let n = 0;
  for (const l of lines.slice(at + 1)) {
    if (/^##\s/.test(l)) break;
    if (/^\d+\.\s/.test(l)) n++;
  }
  return n;
}
function atHead(file) {
  try {
    const r = cp.spawnSync("git", ["show", "HEAD:./" + path.basename(file)], { cwd: path.dirname(file), encoding: "utf8", windowsHide: true, timeout: 5000 });
    return r.status === 0 ? r.stdout : "";
  } catch { return ""; }
}
function afterWrite(payload, abs) {
  const ti = payload.tool_input || {};
  let before = "";
  try { before = fs.readFileSync(abs, "utf8"); } catch { before = ""; }
  const swap = (t, o, n, all) => (all ? t.split(o).join(n) : t.replace(o, () => n));
  if (payload.tool_name === "Write") return String(ti.content || "");
  if (payload.tool_name === "Edit") return swap(before, String(ti.old_string || ""), String(ti.new_string || ""), ti.replace_all);
  if (payload.tool_name === "MultiEdit") {
    let t = before;
    for (const x of ti.edits || []) t = swap(t, String(x.old_string || ""), String(x.new_string || ""), x.replace_all);
    return t;
  }
  return null;
}
const parse = (s) => { try { return JSON.parse(s); } catch { return null; } };
const toolCases = (g) => (g && Array.isArray(g.block) ? g.block.filter((c) => c && c.tool_name).length : 0);

function check(payload) {
  try {
    const abs = String((payload.tool_input || {}).file_path || "").replace(/\\/g, "/");
    const i = abs.indexOf(STORE_MARK);
    if (i < 0 || !["Write", "Edit", "MultiEdit"].includes(payload.tool_name)) return null;
    const m = LAW.exec(abs.slice(i + STORE_MARK.length));
    if (!m) return null;
    const after = afterWrite(payload, abs);
    if (after == null) return null;
    const was = doSteps(atHead(abs)), now = doSteps(after);
    if (now <= was) return null;
    const gateFile = path.join(path.dirname(abs), "gate.json");
    let g = null;
    try { g = parse(fs.readFileSync(gateFile, "utf8")); } catch { g = null; }
    if (g && g.core) return null;
    const headGate = parse(atHead(gateFile));
    const blocking = g && (g.hook || (g.prompt && g.prompt.act));
    if (blocking && toolCases(g) > toolCases(headGate)) return null;
    return "BLOCKED (guard layer 1): Rule_Gate_73_GateEveryRule - this write gives " + m[1] + " a new Do step (" + was + " -> " +
      now + ") but its gate.json has no new blocking check: a keyword reminder only recalls, it never blocks. First build the " +
      "step's check (Skill_Harness_RuleGate §2-3): a hook*.cjs named in gate.json › hook, or an action door gate.json › prompt.act, " +
      "with a block case and a pass case that carry tool_name; or write gate.json › core with why no machine can see the breach. " +
      "Then write the step. There is no flag for this block.\n\nThe rule: Rule_Gate_73_GateEveryRule (Do 7).";
  } catch {
    return null; // a failing hook lets the call through
  }
}
module.exports = { check, doSteps };
