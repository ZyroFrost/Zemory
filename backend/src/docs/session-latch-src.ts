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
import { CLAUDE_PROBE_PS } from "../platform/claude-probe.js"; import { SESSION_CLOSE_BODY } from "./session-close-src.js";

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
      if (/^- \*\*/.test(l)) take = /One live session per repo|Resume, never duplicate|one at a time/i.test(l);
      else if (/^#/.test(l)) take = false;
      if (take) out.push(l);
    }
    if (out.length) return { rel: file.replace(/\\/g, "/"), text: out.join("\n") };
  } catch { /* the skill is not on this machine */ }
  return { rel: "skill session-launch", text: "- One live session per repo: a session already running there gets the task by SendMessage.\n- Resume, never duplicate: a recent, light session of the repo is resumed (--resume <id>), never opened anew.\n- One opened session alive at any moment: the next opens only after the previous ran session-close and is closed." };
}

function check(payload, root, policy) {
  if (process.platform !== "win32") return null;
  const ti = (payload && payload.tool_input) || {};
  const cmd = typeof ti.command === "string" ? ti.command : "";
  if (!cmd || !launchOf(cmd)) return null;
  const pr = probe();
  if (!pr) return null;
  const home = process.env.ZEMORY_CLAUDE_HOME || path.join(os.homedir(), ".claude");
  return judge(cmd, pr, path.join(home, "sessions"), path.join(home, "projects"));
}

// Resume, never duplicate (skill session-launch step 2): the repo's newest session, when it is recent (7 days) and light
// (under 20 MB, which --continue still loads), is the one to resume. Measured 01/12: the person opened a department repo's
// session at 09:51 (3.3 MB, stopped at 10:52); at 15:20 another session found no LIVE session there and opened a second one
// of the same name, the same day, without --continue (05_CHANGES 2026-12-01g).
const RESUME_DAYS = 7;
const RESUME_MB = 20;
// only claude's own flags count: a wrapper's '-c' (bash -c "claude ...") is not a resume
function isResume(cmd) {
  const own = String(cmd).slice(Math.max(0, String(cmd).search(/(^|[^\w-])claude(\.exe)?["']?\s/)));
  return /(^|\s)(--resume|--continue|-r|-c)(\s|=|$)/.test(own);
}
// A session folder counts as a session even with no transcript in it: a session opened by another session leaves only
// <id>/tool-results/ while it runs (measured 04/12: Infrastructure had two folders of that day and no .jsonl newer than
// 16/11, so the latch saw no recent session and let a second one open).
const SESSION_DIR = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
function resumable(cmd, repo, pdir, now) {
  if (!pdir || !repo || isResume(cmd)) return null;
  // the project folder is the repo path with every character outside [A-Za-z0-9] turned into '-'; its tail is the repo
  const tail = ("-" + repo.replace(/[^A-Za-z0-9]/g, "-")).toLowerCase();
  let best = null;
  let dirs = [];
  try { dirs = fs.readdirSync(pdir).filter((d) => d.toLowerCase().endsWith(tail)); } catch { return null; }
  for (const d of dirs) {
    let names = [];
    try { names = fs.readdirSync(path.join(pdir, d)); } catch { continue; }
    const seen = new Set(names.filter((f) => /\.jsonl$/.test(f)).map((f) => f.replace(/\.jsonl$/, "")));
    for (const f of names) {
      const id = f.replace(/\.jsonl$/, "");
      const isFile = /\.jsonl$/.test(f);
      if (!isFile && (!SESSION_DIR.test(f) || seen.has(id))) continue; // a folder with its transcript beside it is that transcript
      try {
        const st = fs.statSync(path.join(pdir, d, f));
        if (!isFile && !st.isDirectory()) continue;
        if (!best || st.mtimeMs > best.mtime) best = { file: isFile ? path.join(pdir, d, f) : "", id, mtime: st.mtimeMs, size: isFile ? st.size : 0 };
      } catch { /* gone meanwhile */ }
    }
  }
  if (!best) return null;
  const days = ((now || Date.now()) - best.mtime) / 86400000;
  const mb = best.size / 1048576;
  if (days > RESUME_DAYS || mb >= RESUME_MB) return null;
  if (!best.file) return { id: best.id, title: "", mb: 0, at: new Date(best.mtime), noTranscript: true };
  let title = "";
  try {
    for (const m of fs.readFileSync(best.file, "utf8").matchAll(/"customTitle"\s*:\s*"([^"]+)"/g)) title = m[1];
  } catch { /* the title is only shown */ }
  return { id: best.id, title, mb, at: new Date(best.mtime) };
}

// The decision alone, on a probe already taken: tests feed it a machine of their own.
function judge(cmd, pr, sdir, pdir, now) {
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
  const prior = inRepo.length ? null : resumable(cmd, launch.repo, pdir, now);
  // A new session carries today's date in its name (d-M-yyyy, _n for a second one): measured 04/12, two sessions opened
  // that day were named for the 5th. A name built at run time ($name) is not judged.
  const today = new Date(now || Date.now());
  const dm = /_(?:Claude|Codex)_(\d{1,2})-(\d{1,2})-(\d{4})(?:_\d+)?["']?$/i.exec(String(nameOf(cmd) || ""));
  const wrongDay = !isResume(cmd) && dm && (Number(dm[1]) !== today.getDate() || Number(dm[2]) !== today.getMonth() + 1 || Number(dm[3]) !== today.getFullYear());
  if (!opened.length && !inRepo.length && !prior && !wrongDay) return null;
  const why = [];
  if (wrongDay) why.push("  - the name " + nameOf(cmd) + " carries another day: a new session is named for today, " + launch.repo + "_Claude_" +
    today.getDate() + "-" + (today.getMonth() + 1) + "-" + today.getFullYear() + " (_2, _3 for a second one the same day).");
  if (prior && prior.noTranscript) {
    why.push("  - " + launch.repo + " has a recent session " + prior.id + " (folder written " + prior.at.toISOString().slice(0, 16).replace("T", " ") +
      ") with NO transcript on disk: it cannot be resumed, and a new one would be a second session of the repo. Stop and tell the person; a new one only on their word (flag .allow-launch).");
  } else if (prior) {
    const two = (n) => String(n).padStart(2, "0");
    const at = prior.at.getFullYear() + "-" + two(prior.at.getMonth() + 1) + "-" + two(prior.at.getDate()) + " " + two(prior.at.getHours()) + ":" + two(prior.at.getMinutes());
    const same = prior.title && nameOf(cmd) && prior.title.toLowerCase() === String(nameOf(cmd)).toLowerCase();
    why.push("  - " + launch.repo + " already has a session to resume: " + (prior.title || "(no title)") + " (" + prior.id + ", last written " + at + ", " +
      prior.mb.toFixed(1) + " MB)" + (same ? " - the SAME name as this launch" : "") + " => resume it: claude --resume " + prior.id +
      " (in the same launch line, in place of a new session); never a second session of one repo. A new one only on the person's word (flag .allow-launch), or when the newest is older than " +
      RESUME_DAYS + " days or " + RESUME_MB + " MB and more.");
  }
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

module.exports = { check, judge, launchOf, nameOf, resumable };
`;

export const SESSION_LATCH_SOURCE =
  `// Session-launch latch - generated by zemory hook guard (skill session-launch). The probe is platform/claude-probe.ts.\n` +
  `"use strict";\n` +
  `const PROBE = ${JSON.stringify(CLAUDE_PROBE_PS)};\n` +
  BODY + SESSION_CLOSE_BODY;
