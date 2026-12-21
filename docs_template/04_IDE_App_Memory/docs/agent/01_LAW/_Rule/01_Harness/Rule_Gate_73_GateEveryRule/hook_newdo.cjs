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

// Do 8: a step no machine can see is named in `## Check` with `judgment: <why>`. The same reading as
// backend/src/docs/step-coverage.ts (a hook is a standalone file and cannot import it).
function checkBullets(text) {
  const body = /^## Check\s*\r?\n([\s\S]*?)(?=\r?\n## |$(?![\s\S]))/m.exec(String(text || ""));
  const out = [];
  for (const l of (body ? body[1] : "").split(/\r?\n/)) {
    if (/^\s*-\s/.test(l)) out.push(l.replace(/^\s*-\s/, ""));
    else if (out.length && l.trim()) out[out.length - 1] += " " + l.trim();
  }
  return out;
}
function namedSteps(line) {
  const out = new Set();
  for (const m of line.matchAll(/\bDo\s+(\d+(?:\s*(?:-|–|,|·|and|&)\s*\d+)*)/g)) {
    for (const part of m[1].split(/\s*(?:,|·|and|&)\s*/)) {
      const r = /^(\d+)\s*(?:-|–)\s*(\d+)$/.exec(part.trim());
      if (r) for (let i = Number(r[1]); i <= Number(r[2]); i++) out.add(i);
      else if (/^\d+$/.test(part.trim())) out.add(Number(part.trim()));
    }
  }
  return [...out];
}
/** Every step from `from` to `to` is named by a Check line that carries a `judgment:` label with its reason. */
function judgedSteps(text, from, to) {
  const judged = new Set();
  // the label opens the line or follows `;` / `.`; a `judgment:` quoted in backticks is a mention, not a label
  for (const b of checkBullets(text)) if (/(?:^|[;.]\s+)judgment:\s*\S.{8,}/i.test(b)) for (const n of namedSteps(b)) judged.add(n);
  for (let i = from; i <= to; i++) if (!judged.has(i)) return false;
  return true;
}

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
    // Do 8: the new steps are named in ## Check as judgment (no machine can see them) and the law keeps its keyword floor
    if (g && g.prompt && g.prompt.re && judgedSteps(after, was + 1, now)) return null;
    const headGate = parse(atHead(gateFile));
    const blocking = g && (g.hook || (g.prompt && g.prompt.act));
    if (blocking && toolCases(g) > toolCases(headGate)) return null;
    return "BLOCKED (guard layer 1): Rule_Gate_73_GateEveryRule - this write gives " + m[1] + " a new Do step (" + was + " -> " +
      now + ") but its gate.json has no new blocking check: a keyword reminder only recalls, it never blocks. First build the " +
      "step's check (Skill_Harness_RuleGate §2-3): a hook*.cjs named in gate.json › hook, or an action door gate.json › prompt.act, " +
      "with a block case and a pass case that carry tool_name; or, for a step no machine can see, a ## Check line naming it " +
      "(`Do " + (was + 1) + "`) with `judgment: <why>` while gate.json keeps its prompt; or gate.json › core for a whole law out of " +
      "sight. Then write the step. There is no flag for this block.\n\nThe rule: Rule_Gate_73_GateEveryRule (Do 7, Do 8).";
  } catch {
    return null; // a failing hook lets the call through
  }
}
module.exports = { check, doSteps };
