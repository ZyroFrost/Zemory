// SESSION-LAUNCH LATCH — the machine check of skill session-launch's two rules that never bend: one live session per repo,
// and one opened session alive at a time on the machine. A command that starts a named Claude session
// (`claude ... --name <Repo>_Claude_<d-m-yyyy>`, the skill's launch line inside `wt` or `Start-Process`) is blocked while
// the target repo already has a live session (hand it the task by letter instead, zemory msg send) or while another session opened
// by a session (a claude.exe carrying `--name *_Claude_*`) is still alive. Measured 30/11: one opener had Reconcile,
// Harvest, CRM and Infrastructure open together, the machine fell to 1.8 GB free, and another session opened a second
// Reconcile because `zemory peers` could not see the first (Claude Code had not listed it).
//
// Generated into `<hooks>/session-latch.cjs` by `zemory hook guard`; guard.cjs calls it on Bash and PowerShell. It reads the
// machine with the same probe `zemory peers` uses (platform/claude-probe.ts), only for a command that launches a session.
// The person's word for one more opened session in ANOTHER repo opens it once (`.allow-launch`); a duplicate of a repo's session has no flag. Any failure of its own lets the call
// through (HP article 9). Written with String.raw — DO NOT use backticks or dollar-brace inside the source below.
import { CLAUDE_PROBE_PS } from "../platform/claude-probe.js"; import { SESSION_CLOSE_BODY } from "./session-close-src.js"; import { lastAnswerAt, workNotClosed } from "./session-closed.js";
import { closeStateOfText, closeVerdictOf, compactPointOf, contextFactsOf } from "./close-point.js";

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
  const cmd = String(raw).replace(/<<-?\s*['"]?(\w+)['"]?[^\n]*\n[\s\S]*?\n\s*\1\s*(\n|$)/g, "\n")
    // and so is the quoted text an echo, printf or Write-Host prints (22/12: a letter's note naming the launch line was blocked)
    .replace(/\b(echo|printf|Write-Host|Write-Output)(\s+-\w+)*\s+("(?:[^"\\]|\\.)*"|'[^']*')/gi, "$1");
  // claude with --name later in the same command, started by a window launcher (wt, Start-Process, new-tab) or standing at
  // the head of a command (start of a line, after && ; | &) - not a word inside a message or a grep pattern
  // the command is lowercase claude: "Claude Code ... --name" in prose is not a launch (the words that blocked that commit)
  const launcher = /(^|[^\w-])(wt(\.exe)?|Start-Process|new-tab)([^\w-]|$)/i.test(cmd);
  const named = /(^|[\s"'(&;|])claude(\.exe)?["']?\s+[^\n|;]*?--name\s+\S/.test(cmd);
  const headed = /(^|[\n;&|]|&&)\s*claude(\.exe)?\s+[^\n|;]*?--name\s+\S/.test(cmd);
  // a window opened on claude with no --name (22/12): the session stands nameless until its first message
  const bare = !named && !/\sclaude(\.exe)?["']?(?=\s)[^\n|;]*\s(?:-p|--print)\b/.test(cmd) &&
    /(^|[\n;&|({]|&&)\s*(?:&\s*)?["']?(?:[^\s"']*[\\/])?(?:wt(?:\.exe)?|Start-Process|cmd(?:\.exe)?\s+\/c\s+start)["']?(?=\s)[^\n|;]*?[\s"'](?:[^\s"']*[\\/])?claude(?:\.exe)?(?=["'\s]|$)/.test(cmd);
  if (bare) {
    const at = /(?:\s-d|--startingDirectory|-WorkingDirectory)\s+\\?["']?([^"'\n]+?)\\?["']?(?=\s+(?:cmd|claude|powershell|-)|["']|$)/i.exec(cmd);
    return { repo: at ? at[1].replace(/[\\/]+$/, "").split(/[\\/]/).pop() : null, unnamed: true };
  }
  if (!named || (!launcher && !headed)) return null;
  const m = /([A-Za-z0-9][A-Za-z0-9_.-]*?)_(?:Claude|Codex)_/.exec(cmd);
  return { repo: m ? m[1] : null };
}

function nameOf(cmd) {
  const m = /--name\s+(?:"([^"]+)"|'([^']+)'|(\S+))/.exec(String(cmd || ""));
  return m ? (m[1] || m[2] || m[3] || null) : null;
}

// A name the person's rule does not allow: <Repo>_Claude_<d-m-yyyy>, the repo with hyphens, today, no topic; a later session of the
// day adds the day's counter _2, _3 ... (23/12; 22/12 had one a day). A name built at run time ($name) is not judged; a resume keeps its name.
function nameFault(cmd, launch, today) {
  if (isResume(cmd)) return null;
  let n = nameOf(cmd);
  const v = /^[$](?:env:)?\{?(\w+)\}?["'\x60]*$/.exec(n || "");
  // the name held in a variable the same command sets to a plain text ($name = 'X') is that text
  const set = v && new RegExp("(?:^|[\\s;$])" + v[1] + "\\s*=\\s*(?:'([^'\\n]+)'|\"([^\"$\\n]+)\")(?!\\s*[+])", "i").exec(cmd);
  if (set) n = set[1] || set[2];
  const day = today.getDate() + "-" + (today.getMonth() + 1) + "-" + today.getFullYear();
  if (launch.unnamed || !n) return "it carries no --name, so the session stands with no name: add --name " + titlePart(launch.repo || "<Repo>") + "_Claude_" + day;
  if (/[$%\x60{]/.test(n)) return null;
  const m = /^(.+?)_(Claude|Codex)_(.*)$/.exec(n.replace(/["']+$/, ""));
  const right = titlePart(m ? m[1] : launch.repo || "<Repo>") + "_" + (m ? m[2] : "Claude") + "_" + day;
  if (n === right || (n.startsWith(right + "_") && /^(?:[2-9]|[1-9]\d+)$/.test(n.slice(right.length + 1)))) return null;
  const d = m && /^\d{1,2}-\d{1,2}-\d{4}(?:_\d+)?$/.test(m[3]) && m[3].split("_")[0] !== day;
  return "the name " + n + (d ? " carries another day: a new session is named for today, " : " is not the form <Repo>_Claude_<d-m-yyyy>[_2, _3 ... for a later session of the day] (hyphens in the repo, no topic): name it ") + right;
}
const titlePart = (r) => String(r).replace(/^_+/, "").replace(/_/g, "-");

function probe() {
  try {
    const script = "$Self = " + process.pid + "; $WithPipes = 1\n" + PROBE;
    const out = cp.execFileSync("powershell.exe", ["-NoProfile", "-NonInteractive", "-ExecutionPolicy", "Bypass", "-Command", script],
      { encoding: "utf8", windowsHide: true, timeout: 20000, maxBuffer: 16 * 1024 * 1024 });
    // control characters out first: a command line in the console's code page can carry one (0x15 for a section sign)
    const j = JSON.parse(String(out).trim().replace(/[\u0000-\u001f]/g, " ") || "{}");
    const arr = (x) => (Array.isArray(x) ? x : x == null ? [] : [x]);
    return { procs: arr(j.procs).filter((p) => p && p.pid > 0), ancestors: arr(j.ancestors), pipes: arr(j.pipes).filter((p) => p && p.pid > 0), shells: arr(j.shells).filter((p) => p && p.pid > 0) };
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
  return { rel: "skill session-launch", text: "- One live session per repo: a session already running there gets the task by letter (zemory msg send).\n- Resume, never duplicate: a recent, light session of the repo is resumed (--resume <id>), never opened anew.\n- One opened session alive at any moment: the next opens only after the previous ran session-close and is closed." };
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

// Resume, never duplicate (skill session-launch step 2): the repo's newest session is the one to resume until it is spent.
// Measured 01/12: the person opened a department repo's session at 09:51 (stopped at 10:52); at 15:20 another session found
// no LIVE session there and opened a second one of the same name, the same day, without --continue (05_CHANGES 2026-12-01g).
// only claude's own flags count: a wrapper's '-c' (bash -c "claude ...") is not a resume
function isResume(cmd) {
  const own = String(cmd).slice(Math.max(0, String(cmd).search(/(^|[^\w-])claude(\.exe)?["']?\s/)));
  return /(^|\s)(--resume|--continue|-r|-c)(\s|=|$)/.test(own);
}
// A session id: the name of a transcript (<id>.jsonl). A session still running with no transcript yet is caught as a live
// session by its process, never by its folder.
const SESSION_DIR = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
// Only the context decides (the person 15/12: not the age of a session nor its size - a repo closed for a month reopens
// its own session): a session is spent once it was compacted and has run harness-session-close since, or once its context
// reached its close point - the one rule of docs/close-point.ts, carried above as text, that zemory's hooks and zemory next
// judge by too (23/12: the old window of 1M for every generation-5 model put 80% past where claude-opus-5-6 compacts, ~367k).
// The inputs: the host's settings, and the learned points and the threshold setting in zemory's data folder (location.json).
function zemoryDataDir() {
  try {
    if (process.env.GLOBAL_MEMORY_DB) return path.dirname(process.env.GLOBAL_MEMORY_DB.trim());
    return JSON.parse(fs.readFileSync(path.join(os.homedir(), ".zemory", "location.json"), "utf8")).dataDir || path.join(os.homedir(), ".zemory");
  } catch { return path.join(os.homedir(), ".zemory"); }
}
function spentOf(file) {
  const read = (p) => { try { return fs.readFileSync(p, "utf8"); } catch { return ""; } };
  const t = read(file);
  if (!t) return null;
  const home = process.env.ZEMORY_CLAUDE_HOME || path.join(os.homedir(), ".claude"), data = zemoryDataDir();
  return closeStateOfText(t, read(path.join(home, "settings.json")), read(path.join(data, "context-guard", "compact-points.json")), read(path.join(data, "config.json"))).spent;
}
// the session a --resume <id> names (null for --continue, -c or a bare -r: the newest one)
function resumeId(cmd) {
  const m = /(?:^|\s)(?:--resume|-r)[\s=]+["']?([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})/i.exec(String(cmd));
  return m ? m[1].toLowerCase() : null;
}
// A new launch while the repo's newest session is not spent ⇒ that session (resume it). A resume into a spent session ⇒ that
// session with the reason, so the launch is refused. Only transcripts count: a folder with no transcript has no context to read.
// A run nobody sat at (claude -p: the harness keeper, a handed-down agent) is kept for its history and is never the session of the
// repo: 28/12 a department resumed the keeper's run as "the newest session" and the warehouse stood still for 80 minutes on that run's
// budget line. A person who went on in it makes it theirs. A transcript that names no entrypoint is a person's.
function nobodySat(file) {
  try { const t = fs.readFileSync(file, "utf8"); return /"entrypoint":"sdk-/.test(t) && !/"entrypoint":"(?!sdk-)/.test(t); } catch { return false; }
}
function resumable(cmd, repo, pdir, now) {
  if (!pdir || !repo) return null;
  const resuming = isResume(cmd);
  const want = resuming ? resumeId(cmd) : null;
  // the project folder is the repo path with every character outside [A-Za-z0-9] turned into '-'; its tail is the repo
  const tail = ("-" + repo.replace(/[^A-Za-z0-9]/g, "-")).toLowerCase();
  let best = null, run = null;
  let dirs = [];
  try { dirs = fs.readdirSync(pdir).filter((d) => d.toLowerCase().endsWith(tail)); } catch { return null; }
  for (const d of dirs) {
    let names = [];
    try { names = fs.readdirSync(path.join(pdir, d)); } catch { continue; }
    for (const f of names) {
      if (!/\.jsonl$/.test(f) || !SESSION_DIR.test(f.replace(/\.jsonl$/, ""))) continue;
      const id = f.replace(/\.jsonl$/, "");
      if (want && id.toLowerCase() !== want) continue;
      try {
        const st = fs.statSync(path.join(pdir, d, f));
        const full = path.join(pdir, d, f);
        const said = lastAnswerAt(st.size, (n) => { const fd = fs.openSync(full, "r"), b = Buffer.alloc(n); try { fs.readSync(fd, b, 0, n, st.size - n); } finally { fs.closeSync(fd); } return b.toString("utf8"); });
        if (!said && !want) continue; // no answer in it: nothing to go back to
        if (best && said <= best.mtime) continue;
        if (nobodySat(full)) { if (!run || said > run.mtime) run = { id, mtime: said }; continue; }
        best = { file: full, id, mtime: said || st.mtimeMs, size: st.size };
      } catch { /* gone meanwhile */ }
    }
  }
  if (resuming && run && (!best || run.mtime > best.mtime)) return { id: run.id, title: "", mb: 0, at: new Date(run.mtime), run: true, person: resumable("claude", repo, pdir, now) };
  if (!best) return null;
  const mb = best.size / 1048576;
  const spent = spentOf(best.file);
  // Rule_Gate_106 (the person 22/12): a session not closed is gone back to, spent or not - a spent one is resumed to be closed
  let open = null;
  try { open = workNotClosed(fs.readFileSync(best.file, "utf8")); } catch { /* unreadable: the spent check alone decides */ }
  if (resuming) return spent && !open ? { id: best.id, title: "", mb, at: new Date(best.mtime), spent, resuming: true } : null;
  if (spent && !open) return null; // closed and spent: the new task opens a new session
  void now;
  let title = "";
  try {
    for (const m of fs.readFileSync(best.file, "utf8").matchAll(/"customTitle"\s*:\s*"([^"]+)"/g)) title = m[1];
  } catch { /* the title is only shown */ }
  return { id: best.id, title, mb, at: new Date(best.mtime), unclosed: open ? open.edits : 0, full: spent };
}

// The decision alone, on a probe already taken: tests feed it a machine of their own.
function judge(cmd, pr, sdir, pdir, now) {
  const launch = launchOf(cmd);
  if (!launch) return null;
  const mine = new Set(pr.ancestors.map(Number));
  const opened = pr.procs.filter((p) => !mine.has(p.pid) && /_(?:Claude|Codex)_\d/i.test(nameOf(p.cmd) || ""));
  const inRepo = [];
  if (launch.repo) {
    // 21/12: a title's repo part is the folder with _ turned into - and leading _ dropped (Repo-Check for Repo_Check); a
    // session still titled the old way names the same repo, so both sides are compared in that form
    const norm = (s) => String(s).replace(/^_+/, "").replace(/_/g, "-").toLowerCase();
    const want = norm(launch.repo);
    for (const p of pr.procs) {
      const n = nameOf(p.cmd);
      const part = n ? (/^(.+?)_(?:Claude|Codex)_\d/i.exec(n) || [])[1] : null;
      if (!mine.has(p.pid) && part && norm(part) === want) inRepo.push({ pid: p.pid, name: n });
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
        if (norm(folder) === want) inRepo.push({ pid, name: String(j.name || "(no name)") });
      } catch { /* an unreadable registry file */ }
    }
  }
  const prior = inRepo.length ? null : resumable(cmd, launch.repo, pdir, now);
  const fault = nameFault(cmd, launch, new Date(now || Date.now()));
  if (!opened.length && !inRepo.length && !prior && !fault) return null;
  const why = [];
  if (fault) why.push("  - " + fault + ".");
  if (prior && prior.run) {
    why.push("  - this resumes " + launch.repo + " session " + prior.id + ", a hidden run nobody sat at (the harness keeper or another agent), kept only for its history => " +
      (prior.person ? "resume the session of the person: claude --resume " + prior.person.id : "open a new session (no --resume / --continue)") + ". There is no flag for this block.");
  } else if (prior && prior.resuming) {
    why.push("  - this resumes " + launch.repo + " session " + prior.id + ", and that session is spent: " + prior.spent +
      ". A new task goes to a NEW session (no --resume / --continue), whose first message runs harness-session-open. There is no flag for this block.");
  } else if (prior) {
    const two = (n) => String(n).padStart(2, "0");
    const at = prior.at.getFullYear() + "-" + two(prior.at.getMonth() + 1) + "-" + two(prior.at.getDate()) + " " + two(prior.at.getHours()) + ":" + two(prior.at.getMinutes());
    const same = prior.title && nameOf(cmd) && prior.title.toLowerCase() === String(nameOf(cmd)).toLowerCase();
    why.push("  - " + launch.repo + " already has a session to resume: " + (prior.title || "(no title)") + " (" + prior.id + ", last written " + at + ", " +
      prior.mb.toFixed(1) + " MB)" + (same ? " - the SAME name as this launch" : "") + " => resume it: claude --resume " + prior.id +
      " (in the same launch line, in place of a new session)" + (prior.unclosed ? ". It is NOT CLOSED: " + prior.unclosed + " change(s) no close covers (Rule_Gate_106_ResumeUnclosed)" +
      (prior.full ? "; it is spent (" + prior.full + "), so resume it to run harness-session-close, then zemory next" : "") : "") + "; never a second session of one repo, and no flag opens one: a new one only once that session is closed and spent (compacted and closed since, or its context at " +
      "its close point, the threshold setting of where its model compacts).");
  }
  // 21/12: an opener made .allow-launch on an order to put the work on the web, and opened a second Dashboard beside the person's own; a live
  // session of the repo is never a flag's to pass - it takes the task by message; a spent one clears itself in place (zemory next)
  for (const s of inRepo) why.push("  - " + launch.repo + " already has a live session: " + s.name + " (pid " + s.pid + ") => hand it the task by letter, zemory msg send --to " + launch.repo + "; never a second session in one repo. Spent => send it the task to write into its 04_TODO.md, then harness-session-close and zemory next: it clears itself in its own window and starts again on the handover. There is no flag for this block.");
  for (const p of opened) {
    if (inRepo.some((s) => s.pid === p.pid)) continue;
    why.push("  - an opened session is still alive: " + nameOf(p.cmd) + " (pid " + p.pid + ") => one opened session at a time: it reports, runs session-close and is closed (claude, mail waiter, window) before the next one opens.");
  }
  const rules = skillRules();
  return {
    msg: "BLOCKED (guard layer 1): skill session-launch - this command opens a new Claude session" + (launch.repo ? " for " + launch.repo : "") + ", and\n" + why.join("\n") +
      "\n\nThe skill (" + rules.rel + "):\n" + rules.text,
    flag: inRepo.length || prior || fault ? undefined : "launch", // a duplicate of a repo's session is never a flag's to pass (21/12, the user)
    subject: cmd.slice(0, 400),
  };
}

module.exports = { check, judge, launchOf, nameOf, resumable, spentOf };
`;

export const SESSION_LATCH_SOURCE =
  `// Session-launch latch - generated by zemory hook guard (skill session-launch). The probe is platform/claude-probe.ts.\n` +
  `"use strict";\n` +
  `const PROBE = ${JSON.stringify(CLAUDE_PROBE_PS)};\n` +
  `${workNotClosed.toString()}\n${lastAnswerAt.toString()}\n` +
  `${[compactPointOf, contextFactsOf, closeVerdictOf, closeStateOfText].map((f) => f.toString()).join("\n")}\n` +
  BODY + SESSION_CLOSE_BODY;
