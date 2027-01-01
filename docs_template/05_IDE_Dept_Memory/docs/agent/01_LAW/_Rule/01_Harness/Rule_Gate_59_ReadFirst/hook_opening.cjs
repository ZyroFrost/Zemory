// Rule_Gate_59_ReadFirst Do 5 - a new session runs its opening (skill harness-session-open) to its end before its first call that works, whatever its
// first message asks. Measured on the 109 new sessions of a week that worked: 18 had run the opening whole by then. The transcript is read from its start
// up to the first call that worked. Once one has, the door stays open: a session resumed, or under way when this came, is never asked. Which call works the
// guard itself tells (own.works). No evidence (no transcript, another shape, a repo without the skill, an error) => the call passes.
"use strict";
const fs = require("node:fs");
const path = require("node:path");

const SKILL_ID = "Skill_Harness_SessionOpen", NONE = /(?!)/;
// The skill's own file, under the harness folder the repo keeps (hooks_dir of the policy starts with it). A copy a host reads by
// default (.claude) is no reading of the skill (Rule_Gate_63_SkillTrigger Do 3); the host loading it by name is.
const skillFile = (policy) => String((policy && policy.hooks_dir) || "docs/agent/").split("/01_LAW/")[0].replace(/\/+$/, "") + "/03_SKILLS/" + SKILL_ID + "/" + SKILL_ID + ".md";
const SKILL = skillFile(null);
const zemory = (rest) => new RegExp("(?:zemory(?:\\.\\w+)?|cli\\.js)[\"']?\\s+" + rest);
// Each step: its key, what to run for it, the command that shows it ran, and what else shows it (the skill loaded, the file read, the tool called).
const OPENING = [
  ["skill", "the skill read whole: " + SKILL, NONE, /^(?:[\w-]+:)?harness-session-open$|(?:^|[\\/])Skill_Harness_SessionOpen[\\/]Skill_Harness_SessionOpen\.md$/],
  ["title", "the title measured: zemory peers --fix --session <the id of this session>", zemory("peers\\b[^\\n;&|]*\\s--fix\\b"), NONE],
  ["peers", "who else works in this repo: zemory peers --repo <this repo>", zemory("peers\\b(?![^\\n;&|]*\\s--fix\\b)"), NONE],
  ["mail", "the letters: zemory msg read", zemory("msg\\s+read\\b"), NONE],
  ["last", "the last replies of the session before: the command of step 3 item 2 of the skill", new RegExp("\\.jsonl\\b|" + zemory("memory\\s+(?:show|digest)\\b").source), /\.jsonl$|memory_show$/],
  ["search", "what was said of this work before: zemory memory search \"<its topic>\"", zemory("memory\\s+search\\b"), /memory_search$/],
];
// The report of step 4 is a block of text; a line of progress stays far under this (three in four of 423 said while opening held at most 145 characters).
const REPORT_CHARS = 300;
const REPORT = "the report of step 4, one block of 300 characters or more to the person: what the session before left, what still runs, the item picked and why, what waits on them";
// Of a long text written between two calls the host may keep only its own summary: a `thinking` part that holds words. It stands for the report when the signature
// beside it is as long as a report's. Nine days, 224 sessions: of the 16 held for the report alone whose next long text was kept so, 14 reached SIGNED_CHARS with the
// first one (the two others had written a line of progress, no report), and 94 in 100 of 8,577 lines of progress stayed under it. A real thought never counts:
// this host keeps those without words, in each of the 224 before the first summary; where none without words came before, one with words may be a thought.
const SIGNED_CHARS = 1700;
const NOT_RUN = /hook error: |The user doesn't want to /; // the answer of a call that never ran: a hook held it, or the person refused it
const textOf = (c) => (typeof c === "string" ? c : Array.isArray(c) ? c.filter((p) => p && p.type === "text").map((p) => p.text || "").join("\n") : "");

/** What the opening still lacks in this text; null = nothing is asked (it worked already, nobody sits at it, or the text shows no call). */
function lacksIn(text, alone, works) {
  const calls = new Map(), first = {}, blocks = [];
  let at = 0, seen = 0, wordless = false; // wordless: this host keeps a real thought without its words
  for (const line of text.split("\n")) {
    at++;
    const result = line.includes('"type":"tool_result"');
    if (!result && !line.includes('"type":"assistant"') && !line.includes('"type":"user"')) continue;
    let o;
    try { o = JSON.parse(line); } catch { continue; }
    if (o.isSidechain) continue;
    if (/^sdk-/.test(String(o.entrypoint || "")) || o.isCompactSummary) return null;
    const c = o.message && o.message.content, parts = Array.isArray(c) ? c : [];
    if (o.type === "assistant") {
      for (const x of parts) {
        if (x.type === "tool_use") calls.set(x.id, { tool: String(x.name || ""), input: x.input || {} });
        else if (x.type === "text" && String(x.text || "").trim().length >= REPORT_CHARS) blocks.push(at);
        else if (x.type === "thinking" && !String(x.thinking || "").trim()) wordless = true;
        else if (x.type === "thinking" && wordless && String(x.signature || "").length >= SIGNED_CHARS) blocks.push(at);
      }
    } else if (result) {
      for (const x of parts) {
        const call = x.type === "tool_result" ? calls.get(x.tool_use_id) : null;
        if (!call) continue;
        seen++;
        if (x.is_error === true && NOT_RUN.test(textOf(x.content))) continue;
        if (works(call.tool, call.input)) return null;
        const cmd = String(call.input.command || ""), other = String(call.tool === "Skill" ? call.input.skill : call.input.file_path || call.tool);
        for (const [key, , ran, shows] of OPENING) if (!first[key] && (ran.test(cmd) || shows.test(other))) first[key] = at;
      }
    } else if (!first.skill && textOf(c).includes("<command-name>/harness-session-open")) first.skill = at;
  }
  if (!seen) return null;
  // the report tells what the session before left, so it stands after its last replies were read; a repo's first session has none before it
  const from = first.last || (alone ? Math.max(first.peers || 0, first.mail || 0) : Infinity);
  return [...OPENING.filter(([key]) => !first[key] && !(key === "last" && alone)).map(([, how]) => how), ...(blocks.some((b) => b > from) ? [] : [REPORT])];
}
/** The same for a transcript on disk: its start is enough, unless something is still missing there. */
function openingLacks(file, works) {
  const alone = !fs.readdirSync(path.dirname(file)).some((f) => f.endsWith(".jsonl") && f !== path.basename(file)), size = fs.statSync(file).size, fd = fs.openSync(file, "r");
  try {
    for (let n = 1 << 22; ; n *= 8) {
      const len = Math.min(n, size), buf = Buffer.alloc(len);
      fs.readSync(fd, buf, 0, len, 0);
      const lacks = lacksIn(buf.toString("utf8"), alone, works);
      if (!lacks || !lacks.length || len >= size) return lacks;
    }
  } finally { fs.closeSync(fd); }
}

const open = new Set(); // the guard asks a wrapped command twice, as written and as the shell runs it: an open door is read once
function check(payload, root, policy, own) {
  try {
    const file = payload.transcript_path, works = own && own.works, skill = skillFile(policy);
    if (!works || !file || open.has(file) || !fs.existsSync(file) || !fs.existsSync(path.join(root, skill)) || !works(payload.tool_name, payload.tool_input || {})) return null;
    let lacks = openingLacks(file, works);
    // what the agent writes in the message of this very call reaches the transcript a moment after the call starts: its report is looked for again first
    for (let n = 0; n < 6 && lacks && lacks.length === 1 && lacks[0] === REPORT; n++) { Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 250); lacks = openingLacks(file, works); }
    if (!lacks || !lacks.length) { open.add(file); return null; }
    return "BLOCKED (guard layer 1): Rule_Gate_59_ReadFirst - this session has not finished its opening, and this call starts work. Whatever the first message asks for, the opening " +
      "(skill harness-session-open) runs to its end first. Still missing:" + lacks.map((l) => "\n  - " + l.replace(SKILL, skill)).join("") +
      "\nRun what is missing, then make the same call again; a report written in the same message as this call is seen by then. Reading, searching, measuring and tests pass " +
      "meanwhile, and so do a probe in the scratch folder and a letter. There is no flag for this block.\n\nThe rule: Rule_Gate_59_ReadFirst (Do 5).";
  } catch {
    return null; // a failing hook lets the call through
  }
}
module.exports = { check, lacksIn };
