// What a command line kills or closes, read from its text: the first part of the session-close check (session-close-src.ts, which
// puts this in front of its own body; both end up in the generated session-latch.cjs).
// Replayed 22/12 on every command the sessions of this machine ran in 7 days: a kill written from Bash with \$_ was not seen
// (one of them ended a session), and 95 commands were read as a kill only for words inside a text they were writing.
// Written with String.raw - DO NOT use backticks or dollar-brace inside the source below.
export const SESSION_KILL_BODY = String.raw`
// The pids and the "every claude" forms a command kills; null when it kills nothing. A kill by a variable (taskkill /PID
// $x.ProcessId, Stop-Process -Id $_.ProcessId, ... | Stop-Process, .Kill(), Terminate) names no pid: byVar, and its target is
// each session whose name the command carries (targetsOf). Measured 10/12: an opener killed a session at work with
// "taskkill /PID $x.ProcessId /T /F", the pid found by "--name <its name>"; this check read no pid in it and let it through.
function killsOf(raw) {
  // from Bash the variables of a powershell -Command "..." are written \$_
  const cmd = String(raw || "").replace(/\\\$/g, "$");
  const pids = new Set();
  let all = false, byVar = false;
  for (const m of cmd.matchAll(/\btaskkill(?:\.exe)?\b([^\n;|]*)/gi)) {
    for (const p of m[1].matchAll(/\/PID\s+(\d+)/gi)) pids.add(Number(p[1]));
    if (/\/PID\s+["']?[$(]/i.test(m[1]) || /\/FI\s+["']+WINDOWTITLE\b/i.test(m[1])) byVar = true;
    if (/\/IM\s+["']?(claude|WindowsTerminal)(\.exe)?["']?(\s|$)/i.test(m[1])) all = true;
    if (/\/FI\s+["']+IMAGENAME\s+eq\s+(claude|WindowsTerminal)/i.test(m[1])) all = true;
  }
  for (const m of cmd.matchAll(/(?:^|[\s;&|({])(?:Stop-Process|spps|kill)\b([^\n;|]*)/gi)) {
    for (const p of m[1].matchAll(/(?:^|[\s,])(\d{2,})\b/g)) pids.add(Number(p[1]));
    if (/-Name\s+["']?(claude|WindowsTerminal)\b/i.test(m[1])) all = true;
    if (/(?:^|\s)(?:-Id\s+|-InputObject\s+)?["']?[$(]/i.test(m[1])) byVar = true;
  }
  // the line that ends a session, typed into its input box by another
  for (const m of cmd.matchAll(/type_line\.ps1\b([^\n;|]*)/gi)) {
    if (!/-Line\s+["']?\/(?:exit|quit)\b/i.test(m[1])) continue;
    const p = /-ProcessId\s+["']?(\d+)/i.exec(m[1]);
    if (p) pids.add(Number(p[1])); else byVar = true;
  }
  if (/Get-Process\s+(?:-Name\s+)?["']?claude\b/i.test(cmd) && /\|\s*(Stop-Process|spps|kill)\b/i.test(cmd)) all = true;
  if (/\|\s*(?:Stop-Process|spps)\b/i.test(cmd) || /\.Kill\(\)|\bTerminate\b/i.test(cmd)) byVar = true;
  return pids.size || all || byVar ? { pids, all, byVar } : null;
}
// What a command does, without the text it only writes: the body of a heredoc given to cat, tee, git or zemory msg is words, and
// so is a python or node program that starts no other program - unless the same command runs the file it writes. The text of a
// shell script the command runs is added: a kill inside a .ps1 is a kill.
const STARTS_PROGRAM = /subprocess|os\.(?:system|popen|kill)|child_process|\bspawn|(?<![.\w])exec(?:File)?(?:Sync)?\(|process\.kill|psutil/;
const HEREDOC = /([^\n;&|]*)<<-?\s*(["']?)(\w+)\2([^\n]*)\n([\s\S]*?)\n[ \t]*\3(?=\s|$)/g;
const SCRIPT_RUN = /(?:-File\s+|(?:^|[\s;&|(])(?:&|\.|bash|sh|cmd(?:\.exe)?\s+\/c)\s+)["']?([^\s"';|&<>]+\.(?:ps1|sh|cmd|bat))\b/gi;
function actsOf(raw, base) {
  const line = String(raw || "");
  let cmd = line.replace(HEREDOC, (whole, head, q, tag, tail, body, at) => {
    const program = /\b(?:python[\d.]*|node)(?:\.exe)?\s/.test(head);
    if (program ? STARTS_PROGRAM.test(body) : !/^\s*(?:cat|tee|git)\b|\bmsg\s+send\b/.test(head)) return whole;
    const to = /(?:>>?|\btee(?:\s+-a)?)\s*["']?([^\s"'>|&;]+)/.exec(head + " " + tail);
    const name = to ? to[1].split(/[\\/]/).pop() : "";
    return name && line.slice(at + whole.length).includes(name) ? whole : head + " " + tail + "\n";
  });
  // the words a search looks for, and a node -e program that starts no other one, are read, not done
  cmd = cmd.replace(/\b(grep|rg|Select-String)((?:\s+-[\w-]+)*)\s+(?:"[^"]*"|'[^']*')/g, "$1$2")
    .replace(/\bnode((?:\s+--\S+)*)\s+-e\s+('[^']*')/g, (whole, opts, body) => (STARTS_PROGRAM.test(body) ? whole : "node" + opts));
  for (const m of line.matchAll(SCRIPT_RUN)) {
    if (/type_line\.ps1$/i.test(m[1])) continue;
    try {
      const f = path.resolve(base || process.cwd(), m[1].replace(/^\/([a-z])\//i, "$1:/"));
      if (fs.statSync(f).size < 262144) cmd += "\n" + fs.readFileSync(f, "utf8");
    } catch { /* not there: the command line is all there is */ }
  }
  return cmd;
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
// A kill by a variable is aimed at sessions when claude stands in it as a program or in a session's name (whole or a part of it:
// -match 'Repo_Claude'), not as a folder on the way to a file.
function aimsAtSessions(cmd) {
  return /\bclaude\.exe\b|Get-Process[^|\n]*\bclaude\b|WindowsTerminal|\.claude[\\/]+sessions|\w_Claude(?![\\/])/i.test(cmd) ||
    /-(?:match|like|eq)\s+["'](?:[^"'\n]*[^\w.\\/"'-])?claude(?![\w\\/.-])/i.test(cmd);
}
`;
