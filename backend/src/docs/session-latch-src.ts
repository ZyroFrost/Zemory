// SESSION-LAUNCH LATCH — the machine check of skill session-launch's two rules that never bend: one live session per repo,
// and one opened session alive at a time on the machine. A command that starts a named Claude session
// (`claude ... --name <Repo>_Claude_<d-m-yyyy>`, the skill's launch line inside `wt` or `Start-Process`) is blocked while
// the target repo already has a live session (hand it the task by SendMessage instead) or while another session opened
// by a session (a claude.exe carrying `--name *_Claude_*`) is still alive. Measured 30/11: one opener had Reconcile,
// Harvest, CRM and Infrastructure open together, the machine fell to 1.8 GB free, and another session opened a second
// Reconcile because `zemory peers` could not see the first (Claude Code had not listed it).
//
// Generated into `<hooks>/session-latch.cjs` by `zemory hook guard`; guard.cjs calls it on Bash and PowerShell. It reads the
// machine with the same probe `zemory peers` uses (platform/claude-probe.ts), only for a command that launches a session.
// The person's own word for one more session opens it once: the flag `.allow-launch`. Any failure of its own lets the call
// through (HP article 9). Written with String.raw — DO NOT use backticks or dollar-brace inside the source below.
import { CLAUDE_PROBE_PS } from "../platform/claude-probe.js";

export const SESSION_LATCH_FILE = "session-latch.cjs";

const BODY = String.raw`
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const cp = require("node:child_process");

// A command that starts a named Claude session, and the repo its name stands for (null when the name is built at run time).
function launchOf(raw) {
  // the body of a heredoc is text (a commit message, a file being written), not a command: it is cut out first. 30/11 this
  // latch blocked its own release commit, whose message described the launch line.
  const cmd = String(raw).replace(/<<-?\s*['"]?(\w+)['"]?[^\n]*\n[\s\S]*?\n\s*\1\s*(\n|$)/g, "\n");
  // claude with --name later in the same command, started by a window launcher (wt, Start-Process, new-tab) or standing at
  // the head of a command (start of a line, after && ; | &) - not a word inside a message or a grep pattern
  // the command is lowercase claude: "Claude Code ... --name" in prose is not a launch (the words that blocked that commit)
  const launcher = /(^|[^\w-])(wt(\.exe)?|Start-Process|new-tab)([^\w-]|$)/i.test(cmd);
  const named = /(^|[\s"'(&;|])claude(\.exe)?["']?\s+[^\n|;]*?--name\s+\S/.test(cmd);
  const headed = /(^|[\n;&|]|&&)\s*claude(\.exe)?\s+[^\n|;]*?--name\s+\S/.test(cmd);
  if (!named || (!launcher && !headed)) return null;
  const m = /([A-Za-z0-9][A-Za-z0-9_.-]*?)_(?:Claude|Codex)_/.exec(cmd);
  return { repo: m ? m[1] : null };
}

function nameOf(cmd) {
  const m = /--name\s+(?:"([^"]+)"|'([^']+)'|(\S+))/.exec(String(cmd || ""));
  return m ? (m[1] || m[2] || m[3] || null) : null;
}

function probe() {
  try {
    const script = "$Self = " + process.pid + "; $WithPipes = 1\n" + PROBE;
    const out = cp.execFileSync("powershell.exe", ["-NoProfile", "-NonInteractive", "-ExecutionPolicy", "Bypass", "-Command", script],
      { encoding: "utf8", windowsHide: true, timeout: 20000, maxBuffer: 16 * 1024 * 1024 });
    // control characters out first: a command line in the console's code page can carry one (0x15 for a section sign)
    const j = JSON.parse(String(out).trim().replace(/[\u0000-\u001f]/g, " ") || "{}");
    const arr = (x) => (Array.isArray(x) ? x : x == null ? [] : [x]);
    return { procs: arr(j.procs).filter((p) => p && p.pid > 0), ancestors: arr(j.ancestors), pipes: arr(j.pipes).filter((p) => p && p.pid > 0) };
  } catch {
    return null;
  }
}

// The skill's own two rules, word for word, from the machine's copy; a built-in line when the skill is not on this machine.
function skillRules() {
  const file = path.join(os.homedir(), ".claude", "skills", "session-launch", "SKILL.md");
  try {
    const lines = fs.readFileSync(file, "utf8").split(/\r?\n/);
    const out = [];
    let take = false;
    for (const l of lines) {
      if (/^- \*\*/.test(l)) take = /One live session per repo|one at a time/i.test(l);
      else if (/^#/.test(l)) take = false;
      if (take) out.push(l);
    }
    if (out.length) return { rel: file.replace(/\\/g, "/"), text: out.join("\n") };
  } catch { /* the skill is not on this machine */ }
  return { rel: "skill session-launch", text: "- One live session per repo: a session already running there gets the task by SendMessage.\n- One opened session alive at any moment: the next opens only after the previous ran session-close and is closed." };
}

function check(payload, root, policy) {
  if (process.platform !== "win32") return null;
  const ti = (payload && payload.tool_input) || {};
  const cmd = typeof ti.command === "string" ? ti.command : "";
  if (!cmd || !launchOf(cmd)) return null;
  const pr = probe();
  if (!pr) return null;
  return judge(cmd, pr, path.join(process.env.ZEMORY_CLAUDE_HOME || path.join(os.homedir(), ".claude"), "sessions"));
}

// The decision alone, on a probe already taken: tests feed it a machine of their own.
function judge(cmd, pr, sdir) {
  const launch = launchOf(cmd);
  if (!launch) return null;
  const mine = new Set(pr.ancestors.map(Number));
  const addr = (pid) => { const x = pr.pipes.find((q) => Number(q.pid) === Number(pid)); return x ? "uds:" + x.pipe : "address not found"; };
  const opened = pr.procs.filter((p) => !mine.has(p.pid) && /_(?:Claude|Codex)_\d/i.test(nameOf(p.cmd) || ""));
  const inRepo = [];
  if (launch.repo) {
    const want = launch.repo.toLowerCase();
    for (const p of pr.procs) {
      const n = nameOf(p.cmd);
      if (!mine.has(p.pid) && n && n.toLowerCase().startsWith(want + "_")) inRepo.push({ pid: p.pid, name: n });
    }
    let files = [];
    try { files = fs.readdirSync(sdir).filter((f) => /^\d+\.json$/.test(f)); } catch { files = []; }
    for (const f of files) {
      try {
        const j = JSON.parse(fs.readFileSync(path.join(sdir, f), "utf8"));
        const pid = Number(j.pid || f.split(".")[0]);
        // a registry file outlives its session and Windows reuses pids: only a running claude.exe counts
        if (mine.has(pid) || !pr.procs.some((p) => p.pid === pid) || inRepo.some((x) => x.pid === pid)) continue;
        const folder = String(j.cwd || "").replace(/[\\/]+$/, "").split(/[\\/]/).pop().toLowerCase();
        if (folder === want) inRepo.push({ pid, name: String(j.name || "(no name)") });
      } catch { /* an unreadable registry file */ }
    }
  }
  if (!opened.length && !inRepo.length) return null;
  const why = [];
  for (const s of inRepo) why.push("  - " + launch.repo + " already has a live session: " + s.name + " (pid " + s.pid + ", " + addr(s.pid) + ") => hand it the task by SendMessage to that address; never a second session in one repo.");
  for (const p of opened) {
    if (inRepo.some((s) => s.pid === p.pid)) continue;
    why.push("  - an opened session is still alive: " + nameOf(p.cmd) + " (pid " + p.pid + ", " + addr(p.pid) + ") => one opened session at a time: it reports, runs session-close and is closed (claude, mail waiter, window) before the next one opens.");
  }
  const rules = skillRules();
  return {
    msg: "BLOCKED (guard layer 1): skill session-launch - this command opens a new Claude session" + (launch.repo ? " for " + launch.repo : "") + ", and\n" + why.join("\n") +
      "\n\nThe skill (" + rules.rel + "):\n" + rules.text,
    flag: "launch",
    subject: cmd.slice(0, 400),
  };
}

module.exports = { check, judge, launchOf, nameOf };
`;

export const SESSION_LATCH_SOURCE =
  `// Session-launch latch - generated by zemory hook guard (skill session-launch). The probe is platform/claude-probe.ts.\n` +
  `"use strict";\n` +
  `const PROBE = ${JSON.stringify(CLAUDE_PROBE_PS)};\n` +
  BODY;
