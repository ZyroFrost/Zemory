// Rule_Gate_105_HandoffDown - a node hands work only one level down, in a brief with a fixed shape and a ceiling.
// Bash / PowerShell: `zemory agent give` missing one of its four parts or its budget, naming 5 sources or more, 4,000
// characters or longer, or run inside a leaf's run (ZEMORY_AGENT_LEAF) is blocked; `zemory agent approve` needs the one-use
// flag .allow-handoff, created only on the person's word. The direct-child test and the approval before a run sit in the
// command and its runner. The hook failing lets the call through.
"use strict";
const fs = require("node:fs");
const path = require("node:path");

function ownRule(root) {
  try {
    const file = path.join(__dirname, path.basename(__dirname) + ".md");
    let lines = fs.readFileSync(file, "utf8").split(/\r?\n/);
    if (lines[0] === "---") lines = lines.slice(lines.indexOf("---", 1) + 1);
    const body = lines.filter((l, i) => i > 0 || l.trim()).slice(0, 34);
    return { rel: path.relative(root, file).replace(/\\/g, "/"), text: body.join("\n").trim() };
  } catch { return null; }
}
function blocked(root, what) {
  const own = ownRule(root);
  return "BLOCKED (guard layer 1): " + path.basename(__dirname) + " - " + what + (own ? "\n\nThe rule (" + own.rel + "):\n" + own.text : "");
}

const GIVE = /\b(?:zemory(?:\.exe)?|cli\.[jt]s)["']?\s+agent\s+give\b/i;
// the approval by the command, by its script, and by the button's own route when the line calls the network
const APPROVE = /\b(?:zemory(?:\.exe)?|cli\.[jt]s)["']?\s+agent\s+approve\b/i;
const APPROVE_ROUTE = /\/agents\/approve\b/i;
const NETWORK = /\b(?:curl|wget|irm|iwr|invoke-restmethod|invoke-webrequest|fetch\s*\(|https?\.request|requests\.post|urlopen)/i;
const PARTS = [["--goal", "goal"], ["--inputs", "inputs"], ["--done", "done when"], ["--return", "send back"], ["--budget", "budget"]];
// the same measure as Rule_Gate_93_SubagentSmallOnly: files, folders, skills, and the documents a brief hands over
const FILE = /[\w./\\-]+\.(md|ts|tsx|js|mjs|cjs|py|ps1|sql|json|html|css|csv|xlsx|pbix|docx|pptx|yaml|yml|txt)\b/gi;
const FOLDER = /(?:^|[\s("'\x60])((?:[\w.-]+\/)+)(?=[\s)"'\x60,.;:]|$)/g;
const SKILL = /\b(?:skill\s+[a-z][\w-]+|Skill_[A-Z]\w+|[a-z]+-[a-z]+(?:-[a-z]+)?\/SKILL\.md)\b/g;
const DOC_WORD = /\b(?:design standard|standard|template|spec(?:ification)?|plan|handbook|guideline)s?\b|chuẩn|mẫu|đặc tả|kế hoạch/gi;
const MAX_SOURCES = 5;
const MAX_CHARS = 4000;

/** Why a `zemory agent give` command breaks the law, or "" when it keeps it. */
function checkGive(cmd, env) {
  const at = cmd.search(GIVE);
  if (at < 0) return "";
  const brief = cmd.slice(at);
  if (env && env.ZEMORY_AGENT_LEAF) return "this runs inside a leaf's run (an agent instance), and a leaf hands nothing further down (Do 3). Do the work, or send it back up.";
  const missing = PARTS.filter(([flag]) => !new RegExp(flag + "(?=[\\s=])").test(brief)).map(([, name]) => name);
  const why = [];
  if (missing.length) why.push("missing " + missing.join(" · "));
  const sources = new Set([...(brief.match(FILE) || []), ...[...brief.matchAll(FOLDER)].map((m) => m[1]), ...(brief.match(SKILL) || [])]);
  const docs = new Set((brief.match(DOC_WORD) || []).map((w) => w.toLowerCase())).size;
  const n = sources.size + (docs >= 2 ? docs : 0);
  if (n >= MAX_SOURCES) why.push(n + " sources named");
  if (brief.length >= MAX_CHARS) why.push(brief.length + " characters of brief");
  if (!why.length) return "";
  return "this brief breaks the shape or the ceiling of a handoff (" + why.join(" · ") + "). A brief has exactly four parts " +
    "--goal · --inputs · --done · --return plus --budget <usd>; background goes as pointers (a GM message id, a 05_CHANGES key, a plan path), " +
    "under 5 sources and 4,000 characters (Do 2).";
}

function check(payload, root) {
  try {
    const tool = payload.tool_name || "";
    if (tool !== "Bash" && tool !== "PowerShell") return null;
    const cmd = String((payload.tool_input || {}).command || "");
    const why = checkGive(cmd, process.env);
    if (why) return blocked(root, why);
    if (APPROVE.test(cmd) || (APPROVE_ROUTE.test(cmd) && NETWORK.test(cmd))) {
      return { flag: "handoff", subject: cmd.trim(), msg: blocked(root, "approving a handoff is the person's decision, not the agent's (Do 6). " +
        "Show the person the brief; approve only after their word in this session, through the flag, or let them press Approve on the Projects page.") };
    }
    return null;
  } catch { return null; }
}
module.exports = { check, checkGive };
