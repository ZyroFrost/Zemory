// SESSION-CLOSE CHECK - the machine check of skill session-launch "A close is measured, not assumed" (asked by a system-manager repo 05/12).
// Measured 04/12: an opener killed the claude.exe of Infrastructure_Claude_5-12-2026 and Reconcile_Claude_5-12-2026 with
// taskkill; both Windows Terminal windows stood on "[process exited with code 1]" from the afternoon to past midnight while
// the opener called the sessions closed, and the person had to say it four or five times.
//
// A kill command (taskkill /PID · /IM claude.exe · Stop-Process -Id · -Name claude · kill <pid>) that hits a claude.exe
// started with --name X records X for this session. From the next call on, every call is blocked while a Windows Terminal
// window (UIAutomation, class CASCADIA_HOSTING_WINDOW_CLASS) still has a title ending in X; the close itself (a command using
// WindowPattern or naming the window class) goes through. A name drops off once no window carries it, or when a claude.exe of
// that name is still alive (the kill did not happen). The person's word keeps a window open once: the flag .allow-keep-window.
// 22/12: seven sessions closed by one opener; two kept their window and two were cut at work, all unseen. A session the person
// starts by typing claude in cmd carries no --name, and its window goes back to "Command Prompt" when it dies. So a session is
// known by its own record (sessions/<pid>.json) first, and what is measured is its window's handle and its shell, not a title.
// A close that names no session, no handle and no window is judged against every session at work.
// Appended to session-latch.cjs (the same generated file, the same probe); any failure of its own lets the call through.
// Written with String.raw - DO NOT use backticks or dollar-brace inside the source below.
export const SESSION_CLOSE_BODY = String.raw`
// The pids and the "every claude" forms a command kills; null when it kills nothing. A kill by a variable (taskkill /PID
// $x.ProcessId, Stop-Process -Id $_.ProcessId, ... | Stop-Process, .Kill(), Terminate) names no pid: byVar, and its target is
// each session whose name the command carries (targetsOf). Measured 10/12: an opener killed a session at work with
// "taskkill /PID $x.ProcessId /T /F", the pid found by "--name <its name>"; this check read no pid in it and let it through.
function killsOf(raw) {
  const cmd = String(raw || "");
  const pids = new Set();
  let all = false, byVar = false;
  for (const m of cmd.matchAll(/\btaskkill(?:\.exe)?\b([^\n;|]*)/gi)) {
    for (const p of m[1].matchAll(/\/PID\s+(\d+)/gi)) pids.add(Number(p[1]));
    if (/\/PID\s+["']?[$(]/i.test(m[1])) byVar = true;
    if (/\/IM\s+["']?(claude|WindowsTerminal)(\.exe)?["']?(\s|$)/i.test(m[1])) all = true;
  }
  for (const m of cmd.matchAll(/(?:^|[\s;&|(])(?:Stop-Process|spps|kill)\b([^\n;|]*)/gi)) {
    for (const p of m[1].matchAll(/(?:^|[\s,])(\d{2,})\b/g)) pids.add(Number(p[1]));
    if (/-Name\s+["']?(claude|WindowsTerminal)\b/i.test(m[1])) all = true;
    if (/(?:^|\s)(?:-Id\s+|-InputObject\s+)?["']?[$(]/i.test(m[1])) byVar = true;
  }
  if (/Get-Process\s+(?:-Name\s+)?["']?claude\b/i.test(cmd) && /\|\s*(Stop-Process|spps|kill)\b/i.test(cmd)) all = true;
  if (/\|\s*(?:Stop-Process|spps)\b/i.test(cmd) || /\.Kill\(\)|\bTerminate\b/i.test(cmd)) byVar = true;
  return pids.size || all || byVar ? { pids, all, byVar } : null;
}
// A command that closes a window (WindowPattern ... .Close(), WM_CLOSE, CloseMainWindow, EndTask): the session inside ends with it.
function closesWindow(raw) {
  const cmd = String(raw || "");
  return (/WindowPattern/.test(cmd) && /\.Close\(\)/.test(cmd)) || /\bWM_CLOSE\b|\bSC_CLOSE\b|\.CloseMainWindow\(|\bEndTask\s*\(/i.test(cmd) ||
    /\b(?:Post|Send)(?:Notify)?Message\w*\([^\n;]*?,\s*(?:0x0*10|16)\s*,/i.test(cmd);
}
// The name stands in the command as a whole word (Repo_Claude_1-1-2026 is not Repo_Claude_1-1-20261).
function mentions(cmd, name) {
  const c = String(cmd).toLowerCase(), k = String(name).toLowerCase();
  for (let i = c.indexOf(k); k && i >= 0; i = c.indexOf(k, i + 1)) {
    if (!/[\w-]/.test(c[i - 1] || " ") && !/[\w-]/.test(c[i + k.length] || " ")) return true;
  }
  return false;
}
// The names a session goes by: its own record first (a session typed into cmd has no --name), then the launch line.
function namesOf(p) {
  const rec = sessionRecord(p.pid);
  return [...new Set([rec && rec.name, nameOf(p.cmd)].filter(Boolean).map(String))];
}
const chainOf = (p) => (Array.isArray(p.chain) ? p.chain : p.chain ? [p.chain] : []);
// A title without the spinner in front of it.
const bare = (t) => String(t || "").replace(/^[^\p{L}\p{N}_]+/u, "").trim();
const endsIn = (t, n) => String(t).trim().toLowerCase().endsWith(String(n).toLowerCase());
const windowOfSession = (p, wins) => (wins || []).find((w) => namesOf(p).some((n) => endsIn(w.title, n))) || null;
// The number stands in the command on its own, decimal or hex (a pid, a window handle).
function hasNumber(cmd, n) {
  if (!n) return false;
  return new RegExp("(^|[^\\w])(" + Number(n) + "|0x0*" + Number(n).toString(16) + ")(?![\\w])", "i").test(cmd);
}
// The claude.exe a command ends: a pid it names or one above it (its shell, the terminal), every claude, or - for a kill by a
// variable or a window close - each session whose name, pid, shell or window handle the command carries. mine = this session
// and its ancestors, never a target. wins = the terminal windows now.
function targetsOf(cmd, procs, mine, wins) {
  const kill = killsOf(cmd), shut = closesWindow(cmd);
  if (!kill && !shut) return [];
  return procs.filter((p) => {
    if (mine.has(Number(p.pid))) return false;
    const above = [p.ppid, ...chainOf(p).map((c) => c.pid)].map(Number);
    if (kill && (kill.all || kill.pids.has(p.pid) || above.some((n) => kill.pids.has(n)))) return true;
    if (!shut && !(kill && kill.byVar)) return false;
    if (namesOf(p).some((n) => mentions(cmd, n))) return true;
    if (kill && kill.byVar && [Number(p.pid), ...above].some((n) => n > 9 && hasNumber(cmd, n))) return true;
    const w = shut ? windowOfSession(p, wins) : null;
    return !!w && hasNumber(cmd, w.h);
  });
}
// A kill or a close aimed at sessions or terminals that says nowhere which one: any of them may be hit.
function isBlind(cmd, hit, wins) {
  if (hit.length) return false;
  const kill = killsOf(cmd), shut = closesWindow(cmd);
  if ((wins || []).some((w) => hasNumber(cmd, w.h) || (bare(w.title).length > 3 && mentions(cmd, bare(w.title))))) return false;
  if (shut && /CASCADIA|WindowsTerminal|\bclaude\b/i.test(cmd)) return true;
  return !!(kill && kill.byVar && !kill.pids.size && /\bclaude\.exe\b|Get-Process[^|\n]*\bclaude\b|WindowsTerminal|\.claude[\\/]+sessions/i.test(cmd));
}

const CLOSING_MAX_H = 24;
function closingFile(payload) {
  const home = process.env.ZEMORY_CLAUDE_HOME || path.join(os.homedir(), ".claude");
  const id = String((payload && payload.session_id) || "nosession").replace(/[^\w-]/g, "");
  return path.join(home, "zemory-closing", id + ".json");
}
function readClosing(file) {
  try {
    const j = JSON.parse(fs.readFileSync(file, "utf8"));
    return (Array.isArray(j) ? j : []).filter((x) => x && x.name && Date.now() - Number(x.at || 0) < CLOSING_MAX_H * 3600000);
  } catch { return []; }
}
function writeClosing(file, list) {
  try { fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, JSON.stringify(list)); } catch { /* fail open */ }
}

const WINDOWS_PS = "[Console]::OutputEncoding = [Text.Encoding]::UTF8\n" +
  "Add-Type -AssemblyName UIAutomationClient, UIAutomationTypes\n" +
  "$A = [System.Windows.Automation.AutomationElement]\n" +
  "$c = New-Object System.Windows.Automation.PropertyCondition($A::ClassNameProperty, 'CASCADIA_HOSTING_WINDOW_CLASS')\n" +
  "$t = New-Object System.Windows.Automation.PropertyCondition($A::ControlTypeProperty, [System.Windows.Automation.ControlType]::TabItem)\n" +
  "$w = @($A::RootElement.FindAll([System.Windows.Automation.TreeScope]::Children, $c) | ForEach-Object { [pscustomobject]@{ h = [int64]$_.Current.NativeWindowHandle; title = [string]$_.Current.Name; tabs = $_.FindAll([System.Windows.Automation.TreeScope]::Descendants, $t).Count } })\n" +
  "ConvertTo-Json -InputObject $w -Compress";
// The Windows Terminal windows: handle, title, number of tabs; null when they cannot be read.
function windowsNow() {
  try {
    const out = cp.execFileSync("powershell.exe", ["-NoProfile", "-NonInteractive", "-ExecutionPolicy", "Bypass", "-Command", WINDOWS_PS],
      { encoding: "utf8", windowsHide: true, timeout: 20000 });
    const j = JSON.parse(String(out).trim().replace(/[\u0000-\u001f]/g, " ") || "[]");
    return (Array.isArray(j) ? j : [j]).filter((w) => w && w.h);
  } catch { return null; }
}

// What is measured after the kill: the window that held the session and the shell it ran in.
const SHELL = /^(cmd|powershell|pwsh|bash|nu)\.exe$/i;
function closingOf(p, wins) {
  const names = namesOf(p), win = windowOfSession(p, wins), chain = chainOf(p);
  const i = chain.findIndex((c) => SHELL.test(c.name || ""));
  const sh = i === 0 && (win || /^WindowsTerminal\.exe$/i.test((chain[1] || {}).name || "")) ? { pid: chain[0].pid, start: chain[0].start } : null;
  if (!names.length && !sh) return null;
  return { name: names[0] || "pid " + p.pid, names, at: Date.now(), win: win ? { h: win.h, tabs: win.tabs } : null, shell: sh };
}
// The decision alone: the sessions killed whose window or shell is still there. live = the names of the running sessions,
// shells = the shells running now ({ pid, start }): a pid used again by another process has another start.
function judgeClosed(list, wins, live, shells) {
  const up = new Set(live.map((n) => String(n).toLowerCase()));
  return list.filter((x) => {
    const names = x.names && x.names.length ? x.names : [x.name];
    if (names.some((n) => up.has(String(n).toLowerCase()))) return false; // the kill did not happen, or it was resumed
    if (x.shell && (shells || []).some((s) => Number(s.pid) === Number(x.shell.pid) && s.start === x.shell.start)) return true;
    if (x.win && x.win.tabs <= 1 && wins.some((w) => w.h === x.win.h)) return true;
    return wins.some((w) => names.some((n) => endsIn(w.title, n)));
  });
}

// A session still at work is never closed by another (the person 10/12, after an opener killed a session in the middle of a
// tool call, twice, while it worked on a task a third session had given it). Its own record in ~/.claude/sessions/<pid>.json
// reads anything but "idle" (busy, shell); or its transcript holds a message from a session other than the one closing it, newer than its last reply to
// that session (work it has not reported back yet). Either one blocks the kill; the person's word opens it once
// (.allow-kill-busy), for a session that hangs.
function sessionRecord(pid) {
  try {
    const home = process.env.ZEMORY_CLAUDE_HOME || path.join(os.homedir(), ".claude");
    return JSON.parse(fs.readFileSync(path.join(home, "sessions", pid + ".json"), "utf8"));
  } catch { return null; }
}
function ownName(payload) {
  try {
    const home = process.env.ZEMORY_CLAUDE_HOME || path.join(os.homedir(), ".claude");
    const sid = String((payload && payload.session_id) || "");
    for (const f of fs.readdirSync(path.join(home, "sessions"))) {
      if (!f.endsWith(".json")) continue;
      const j = JSON.parse(fs.readFileSync(path.join(home, "sessions", f), "utf8"));
      if (j && j.sessionId === sid) return String(j.name || "");
    }
  } catch { /* none */ }
  return "";
}
// The senders whose newest message came after the session's last SendMessage to them; the closing session left out.
function openWork(rec, closer) {
  try {
    const home = process.env.ZEMORY_CLAUDE_HOME || path.join(os.homedir(), ".claude");
    const dir = String(rec.cwd || "").replace(/[:\\/_. ]/g, "-");
    const lines = fs.readFileSync(path.join(home, "projects", dir, rec.sessionId + ".jsonl"), "utf8").split("\n");
    const got = new Map(), sent = new Map();
    // each line is read as the record it is, the text of its message searched (a raw line escapes the pipe's backslashes)
    const texts = (c) => (typeof c === "string" ? [c] : Array.isArray(c) ? c.map((x) => (x && typeof x.text === "string" ? x.text : typeof x === "string" ? x : "")) : []);
    lines.forEach((l, i) => {
      if (!l.includes("cross-session-message") && !l.includes('"SendMessage"') && !l.includes("\u2500\u2500 mail ") && !l.includes("msg send")) return;
      let r; try { r = JSON.parse(l); } catch { return; }
      const msg = (r && r.message) || {};
      // a letter of the zemory mailbox, however it reached the session (the wake, or zemory msg read), then its answer
      if (r.type !== "assistant") {
        for (const m of l.matchAll(/\u2500\u2500 mail ([0-9a-f-]{8,})(?:\\+n|\s)+from ([^\s\/\\]+)\/([^\s\/\\]+)(?:\/([^\s\\]+))?/g)) {
          // only a letter that gives work holds the session: an answer, or a line with nothing to do, asks for nothing back
          const rest = l.slice(m.index + m[0].length, m.index + m[0].length + 1200).split("\u2500\u2500 mail ")[0];
          const work = /(?:\\n|\n)\s*(?:Cần|Need)\s[^:\\\n]{1,80}:/i.test(rest) || (!/reply to /.test(rest) && m[2].toLowerCase() !== os.hostname().toLowerCase());
          if (work && m[3].toLowerCase() !== "user") got.set(m[4] || m[3], { addr: m[3].toLowerCase(), mail: m[1], at: i });
        }
      }
      if (r.type === "user") {
        for (const t of texts(msg.content)) for (const m of t.matchAll(/<cross-session-message from="([^"]+)"[^>]*?from-name="([^"]+)"/g)) got.set(m[2], { addr: m[1], at: i });
      }
      if (r.type === "assistant" && Array.isArray(msg.content)) {
        for (const c of msg.content) if (c && c.type === "tool_use" && c.name === "SendMessage" && c.input && c.input.to) sent.set(String(c.input.to), i);
        for (const c of msg.content) {
          const cmd = c && c.type === "tool_use" && c.input && typeof c.input.command === "string" ? c.input.command : "";
          if (!/\bmsg\s+send\b/.test(cmd)) continue;
          const re = /--reply\s+["']?([0-9a-f-]{6,})/i.exec(cmd), to = /--to\s+["']?([^\s"']+)/i.exec(cmd);
          for (const g of got.values()) if (g.mail && ((re && g.mail.startsWith(re[1])) || (to && to[1].toLowerCase().split("/").includes(g.addr)))) g.done = i;
        }
      }
    });
    const out = [];
    for (const [name, g] of got) {
      if (!name || name === closer) continue;
      const last = Math.max(sent.get(name) ?? -1, sent.get(g.addr) ?? -1, g.done ?? -1);
      if (g.at > last) out.push(name);
    }
    return out;
  } catch { return []; }
}
function judgeBusy(hit, closer) {
  const why = [];
  for (const p of hit) {
    const rec = sessionRecord(p.pid);
    if (!rec || (closer && rec.name === closer)) continue;
    const name = rec.name || nameOf(p.cmd) || "pid " + p.pid;
    // only "idle" waits at the prompt; "busy" and "shell" (a tool or a command still running) are at work
    if (rec.status && rec.status !== "idle") why.push(name + " is at work (its own record reads " + rec.status + ")");
    else { const w = openWork(rec, closer); if (w.length) why.push(name + " holds work from " + w.join(", ") + " not reported back"); }
  }
  return why;
}

function checkClosed(payload, root, policy) {
  if (process.platform !== "win32") return null;
  const ti = (payload && payload.tool_input) || {};
  const cmd = typeof ti.command === "string" ? ti.command : "";
  const file = closingFile(payload);
  const kill = cmd ? killsOf(cmd) : null;
  if (kill || (cmd && closesWindow(cmd))) {
    const pr = probe();
    if (!pr) return null;
    const mine = new Set(pr.ancestors.map(Number)), wins = windowsNow() || [];
    const hit = targetsOf(cmd, pr.procs, mine, wins);
    const blind = isBlind(cmd, hit, wins);
    const busy = judgeBusy(blind ? pr.procs.filter((p) => !mine.has(Number(p.pid))) : hit, ownName(payload));
    const busyFlag = policy && policy.flags && policy.flags.kill_busy ? path.join(root, policy.flags_dir || "", policy.flags.kill_busy) : "";
    // the kill or the close goes ahead: what held each session is recorded, so it is measured closed afterwards
    if (!busy.length || (busyFlag && fs.existsSync(busyFlag))) {
      const list = readClosing(file);
      for (const p of hit) { const c = closingOf(p, wins); if (c && !list.some((x) => x.name === c.name)) list.push(c); }
      writeClosing(file, list);
    }
    if (!busy.length) return null;
    // the guard spends the person's flag on this call when it is there
    return {
      msg: "BLOCKED (guard layer 1): skill session-launch - a session still at work is never closed by another, by a kill or by " +
        "closing its window. " + (blind ? "This command does not say which session or window it closes, so it may hit one at work: " : "") + busy.join("; ") + ". " +
        (blind ? "Name the session, its pid or its window handle in the command. " : "") +
        "Ask it by letter (zemory msg send --to <repo>); close it only after it answers that every task it " +
        "holds is done and reported to the session that gave it, and its record reads idle. A session that hangs: only the " +
        "person's word makes the flag (one use).",
      flag: "kill_busy",
      subject: busy.join("; "),
    };
  }
  const list = readClosing(file);
  if (!list.length) return null;
  if (/WindowPattern|CASCADIA_HOSTING_WINDOW_CLASS/.test(cmd)) return null; // the close or its measure
  const wins = windowsNow();
  const pr = probe();
  if (!wins || !pr) return null;
  const left = judgeClosed(list, wins, pr.procs.flatMap(namesOf), pr.shells || []);
  // the person's flag keeps the windows: the names drop now, and the guard spends the flag on this call
  const flag = policy && policy.flags && policy.flags.keep_window ? path.join(root, policy.flags_dir || "", policy.flags.keep_window) : "";
  writeClosing(file, flag && fs.existsSync(flag) ? [] : left);
  if (!left.length) return null;
  const names = left.map((x) => x.name);
  const hs = left.flatMap((x) => wins.filter((w) => (x.win && w.h === x.win.h) || (x.names || [x.name]).some((n) => endsIn(w.title, n))).map((w) => w.h));
  const sh = left.filter((x) => x.shell).map((x) => x.shell.pid);
  return {
    msg: "BLOCKED (guard layer 1): skill session-launch - a close is measured, not assumed. The claude.exe of " + names.join(", ") +
      " has ended, but what held it is still open (its window, whatever title it carries now, or its shell; a kill leaves the window on " +
      "a prompt or on [process exited with code 1]). Close it, then measure again:\n" +
      (hs.length ? "  Add-Type -AssemblyName UIAutomationClient, UIAutomationTypes\n" +
      "  foreach ($h in " + [...new Set(hs)].join(",") + ") { [System.Windows.Automation.AutomationElement]::FromHandle([IntPtr]$h).GetCurrentPattern([System.Windows.Automation.WindowPattern]::Pattern).Close() }\n"
        : "  Stop-Process -Id " + sh.join(",") + " -Force\n") +
      "Every call is held until then; only the close passes. The person wants the window kept? Their word makes the flag (one use).",
    flag: "keep_window",
    subject: names.join(","),
  };
}

module.exports.checkClosed = checkClosed;
module.exports.judgeClosed = judgeClosed;
module.exports.killsOf = killsOf;
module.exports.judgeBusy = judgeBusy;
module.exports.openWork = openWork;
module.exports.targetsOf = targetsOf;
module.exports.closesWindow = closesWindow;
module.exports.isBlind = isBlind;
module.exports.closingOf = closingOf;
`;
