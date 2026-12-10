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
// A command that closes a Windows Terminal window (WindowPattern ... .Close(), WM_CLOSE): the session inside ends with it.
function closesWindow(raw) {
  const cmd = String(raw || "");
  return (/WindowPattern/.test(cmd) && /\.Close\(\)/.test(cmd)) || /\bWM_CLOSE\b|PostMessage\w*\([^)]*,\s*(?:0x0*10|16)\s*,/i.test(cmd);
}
// The name stands in the command as a whole word (Repo_Claude_1-1-2026 is not Repo_Claude_1-1-20261).
function mentions(cmd, name) {
  const c = String(cmd).toLowerCase(), k = String(name).toLowerCase();
  for (let i = c.indexOf(k); k && i >= 0; i = c.indexOf(k, i + 1)) {
    if (!/[\w-]/.test(c[i - 1] || " ") && !/[\w-]/.test(c[i + k.length] || " ")) return true;
  }
  return false;
}
// The claude.exe a command ends: a pid it names or the tree above one, every claude, or - for a kill by a variable or a
// window close - each session whose name the command carries. mine = this session and its ancestors, never a target.
function targetsOf(cmd, procs, mine) {
  const kill = killsOf(cmd), shut = closesWindow(cmd);
  if (!kill && !shut) return [];
  return procs.filter((p) => !mine.has(Number(p.pid)) && (
    (kill && (kill.all || kill.pids.has(p.pid) || kill.pids.has(p.ppid))) ||
    ((shut || (kill && kill.byVar)) && !!nameOf(p.cmd) && mentions(cmd, nameOf(p.cmd)))));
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
  "$c = New-Object System.Windows.Automation.PropertyCondition([System.Windows.Automation.AutomationElement]::ClassNameProperty, 'CASCADIA_HOSTING_WINDOW_CLASS')\n" +
  "@([System.Windows.Automation.AutomationElement]::RootElement.FindAll([System.Windows.Automation.TreeScope]::Children, $c) | ForEach-Object { $_.Current.Name }) | ConvertTo-Json -Compress";
function windowTitles() {
  try {
    const out = cp.execFileSync("powershell.exe", ["-NoProfile", "-NonInteractive", "-ExecutionPolicy", "Bypass", "-Command", WINDOWS_PS],
      { encoding: "utf8", windowsHide: true, timeout: 20000 });
    const j = JSON.parse(String(out).trim() || "[]");
    return (Array.isArray(j) ? j : [j]).map(String);
  } catch { return null; }
}

// The decision alone: the names still being closed, given the window titles and the names of the live claude.exe.
function judgeClosed(list, titles, live) {
  const ends = (t, n) => String(t).toLowerCase().endsWith(String(n).toLowerCase());
  return list.filter((x) => !live.some((n) => String(n).toLowerCase() === String(x.name).toLowerCase()) && titles.some((t) => ends(String(t).trim(), x.name)));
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
      if (!l.includes("cross-session-message") && !l.includes('"SendMessage"')) return;
      let r; try { r = JSON.parse(l); } catch { return; }
      const msg = (r && r.message) || {};
      if (r.type === "user") {
        for (const t of texts(msg.content)) for (const m of t.matchAll(/<cross-session-message from="([^"]+)"[^>]*?from-name="([^"]+)"/g)) got.set(m[2], { addr: m[1], at: i });
      }
      if (r.type === "assistant" && Array.isArray(msg.content)) {
        for (const c of msg.content) if (c && c.type === "tool_use" && c.name === "SendMessage" && c.input && c.input.to) sent.set(String(c.input.to), i);
      }
    });
    const out = [];
    for (const [name, g] of got) {
      if (!name || name === closer) continue;
      const last = Math.max(sent.get(name) ?? -1, sent.get(g.addr) ?? -1);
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
    const hit = targetsOf(cmd, pr.procs, new Set(pr.ancestors.map(Number)));
    const busy = judgeBusy(hit, ownName(payload));
    const busyFlag = policy && policy.flags && policy.flags.kill_busy ? path.join(root, policy.flags_dir || "", policy.flags.kill_busy) : "";
    // the kill goes ahead: its names are recorded, so its windows are measured closed afterwards
    if (kill && (!busy.length || (busyFlag && fs.existsSync(busyFlag)))) {
      const list = readClosing(file);
      for (const p of hit) { const n = nameOf(p.cmd); if (n && !list.some((x) => x.name === n)) list.push({ name: n, at: Date.now() }); }
      writeClosing(file, list);
    }
    if (!busy.length) return null;
    // the guard spends the person's flag on this call when it is there
    return {
      msg: "BLOCKED (guard layer 1): skill session-launch - a session still at work is never closed by another, by a kill or by " +
        "closing its window. " + busy.join("; ") + ". Ask it by SendMessage; close it only after it answers that every task it " +
        "holds is done and reported to the session that gave it, and its record reads idle. A session that hangs: only the " +
        "person's word makes the flag (one use).",
      flag: "kill_busy",
      subject: busy.join("; "),
    };
  }
  const list = readClosing(file);
  if (!list.length) return null;
  if (/WindowPattern|CASCADIA_HOSTING_WINDOW_CLASS/.test(cmd)) return null; // the close or its measure
  const titles = windowTitles();
  const pr = probe();
  if (!titles || !pr) return null;
  const left = judgeClosed(list, titles, pr.procs.map((p) => nameOf(p.cmd)).filter(Boolean));
  // the person's flag keeps the windows: the names drop now, and the guard spends the flag on this call
  const flag = policy && policy.flags && policy.flags.keep_window ? path.join(root, policy.flags_dir || "", policy.flags.keep_window) : "";
  writeClosing(file, flag && fs.existsSync(flag) ? [] : left);
  if (!left.length) return null;
  const names = left.map((x) => x.name);
  return {
    msg: "BLOCKED (guard layer 1): skill session-launch - a close is measured, not assumed. The claude.exe of " + names.join(", ") +
      " was killed, but its Windows Terminal window is still open (title ending in that name; a kill leaves it on " +
      "[process exited with code 1]). Close that window, by its title, then measure that no window carries the name:\n" +
      "  Add-Type -AssemblyName UIAutomationClient, UIAutomationTypes\n" +
      "  $c = New-Object System.Windows.Automation.PropertyCondition([System.Windows.Automation.AutomationElement]::ClassNameProperty, 'CASCADIA_HOSTING_WINDOW_CLASS')\n" +
      "  $w = [System.Windows.Automation.AutomationElement]::RootElement.FindAll([System.Windows.Automation.TreeScope]::Children, $c) | Where-Object { $_.Current.Name -match [regex]::Escape('" + names[0] + "') + '$' }\n" +
      "  foreach ($x in $w) { $x.GetCurrentPattern([System.Windows.Automation.WindowPattern]::Pattern).Close() }\n" +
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
`;
