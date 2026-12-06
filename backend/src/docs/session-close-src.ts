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
// The pids and the "every claude" forms a command kills; null when it kills nothing.
function killsOf(raw) {
  const cmd = String(raw || "");
  const pids = new Set();
  let all = false;
  for (const m of cmd.matchAll(/\btaskkill(?:\.exe)?\b([^\n;|]*)/gi)) {
    for (const p of m[1].matchAll(/\/PID\s+(\d+)/gi)) pids.add(Number(p[1]));
    if (/\/IM\s+["']?claude(\.exe)?["']?(\s|$)/i.test(m[1])) all = true;
  }
  for (const m of cmd.matchAll(/(?:^|[\s;&|(])(?:Stop-Process|spps|kill)\b([^\n;|]*)/gi)) {
    for (const p of m[1].matchAll(/(?:^|[\s,])(\d{2,})\b/g)) pids.add(Number(p[1]));
    if (/-Name\s+["']?claude\b/i.test(m[1])) all = true;
  }
  if (/Get-Process\s+(?:-Name\s+)?["']?claude\b/i.test(cmd) && /\|\s*(Stop-Process|spps|kill)\b/i.test(cmd)) all = true;
  return pids.size || all ? { pids, all } : null;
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

function checkClosed(payload, root, policy) {
  if (process.platform !== "win32") return null;
  const ti = (payload && payload.tool_input) || {};
  const cmd = typeof ti.command === "string" ? ti.command : "";
  const file = closingFile(payload);
  const kill = cmd ? killsOf(cmd) : null;
  if (kill) {
    const pr = probe();
    if (!pr) return null;
    const mine = new Set(pr.ancestors.map(Number));
    const hit = pr.procs.filter((p) => !mine.has(p.pid) && nameOf(p.cmd) && (kill.all || kill.pids.has(p.pid)));
    if (hit.length) {
      const list = readClosing(file);
      for (const p of hit) if (!list.some((x) => x.name === nameOf(p.cmd))) list.push({ name: nameOf(p.cmd), at: Date.now() });
      writeClosing(file, list);
    }
    return null;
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
`;
