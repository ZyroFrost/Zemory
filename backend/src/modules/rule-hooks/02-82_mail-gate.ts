import { hook } from "./shared.js";

export default hook("02-82_mail-gate.cjs", String.raw`
// 04/12 audit: Outlook through COM, curl to an smtp:// server, nodemailer and the mail API services sent unseen
const SENDS = /smtplib|\bsend_message\s*\(|\bsendmail\s*\(|\/sendMail\b|Send-MailMessage|Send-MgUserMail|\bgit\s+send-email\b|Outlook\.Application|\bCreateItem\s*\(\s*0\s*\)|\bsmtps?:\/\/|--mail-rcpt\b|\bcreateTransport\s*\(|\.sendMail\s*\(|api\.sendgrid\.com|api\.mailgun\.net|api\.postmarkapp\.com|api\.resend\.com|mandrillapp\.com|\bses\s+send-(raw-)?email\b|\bsesv2\s+send-email\b/i;
const MAIL_SCRIPT = /(^|[\\\/\s"'*])([\w.-]*mail[\w.-]*|[\w.-]*send[\w.-]*|[\w.-]*alert[\w.-]*)\.(py|ps1|cmd|bat)\b/i;
const LAUNCHER_SEND = /\bbin[\\\/][\w.-]+(\.cmd|\.bat)?\b[^\n;&|]*\s(live|send|--send|--send-real|--resend)\b/i;
// the harness itself names the markers (this hook, the rule text): a file there is never "a script that sends mail"
const HARNESS = /(^|[\\\/])(docs[\\\/]agent|\.claude|docs[\\\/]hooks)[\\\/]/i;
// a pipeline stage that sends through the repo's mail helper names it rather than the mail API
const SENDS_VIA = /smtplib|\bsend_message\s*\(|\bsendmail\s*\(|\/sendMail\b|Send-MailMessage|Send-MgUserMail|\bimport\s+\w*mail\w*|\bfrom\s+\w*mail\w*\s+import|\bsend_mail\s*\(/i;
// What runs, not what is written about it: a heredoc body (a commit message, a file being written) and a git command (a
// commit message saying "mail") are text, not a send (Dept_TEC 2026-10-19: git commit blocked on its message). git send-email stays.
// A command that only READS a file names it without running it: cat bin\X.cmd, grep ... common.py, Select-String run
// over ssh (2026-10-26: reading a launcher was blocked as a send). A segment led by a reader is dropped; any other
// command is still judged, so an unknown one errs on the side of asking.
const READERS = /^(cat|type|more|less|head|tail|grep|egrep|fgrep|rg|findstr|select-string|sls|get-content|gc|get-filehash|get-item|get-childitem|ls|dir|wc|stat|file|diff|fc|cmp|sha256sum|md5sum|echo|printf|write-output|write-host|sed|awk|test|\[|test-path|cp|mv|scp|copy-item|move-item|touch|mkdir|cd|set-location|rm|del|ri|unlink|remove-item|set-content|add-content|out-file|tee)$/i;
// 23/12: sed -n on a sender, its checksum, a syntax check, a loop over file names were all blocked as a send; none of them runs it
const LEAD = /^(?:(?:do|then|else|time|nohup|timeout\s+(?:-\S+\s+)*\S+|[A-Za-z_]\w*=\S*)\s+|\$[\w:.]+\s*\+?=\s*(?=[^=])|[{(]\s*)/i;
// a value kept in a variable, and in PowerShell a line that starts with a string or is a variable alone, are words
const KEPT = /^\s*(?:export\s+)?\$?[A-Za-z_][\w:]*\s*\+?=\s*(?:(?:"[^"]*"|'[^']*')(?:\s*[,+]\s*(?:"[^"]*"|'[^']*'))*|[^\s"'&|;<>(){}$@]*)\s*\)?\s*$/;
const PS_WORDS = /^\s*(?:["']|\$[\w.:]+\s*$|(?:\[\w+\]\s*)?@\{)/;
// a program that runs what it is handed; the look behind keeps the ending of a.py or a.cmd from reading as one
const RUNNER = "(?<![.\\w-])(?:_?python3?|py|node|deno|bun|pwsh|powershell|bash|zsh|sh|cmd)(?:\\.exe|\\.cmd)?\\b[\"']?";
const runner = (before, after) => new RegExp(before + RUNNER + after, "i");
// a command inside a word: "$(python x.py)", (python x.py), <(python x.py)
const INNER_RUN = runner("(?:\\(|\\x60)\\s*(?:&\\s*)?[^\\s\"'()]*", "\\s+[^()]*\\.(?:py|ps1|cmd|bat|sh|[cm]?js)\\b");
const FILTERS = /^(?:(?:where|select|sort|measure|group)-object|format-\w+|out-string)\b|^(?:foreach-object|%)\s+[\w.]+\s*$|^\?\s*\{/i;
const COMPILES = /^(?:\S*[\\\/])?(?:python3?|py)(?:\.exe)?\s+(?:-\S+\s+)*-m\s+(?:py_compile|compileall|pyflakes|ruff|mypy)\b/i;
function readOnly(seg, ps) {
  let s = seg.trim();
  if (INNER_RUN.test(s)) return false;
  if (KEPT.test(s) || (ps && PS_WORDS.test(s))) return true;
  while (LEAD.test(s)) s = s.replace(LEAD, "");
  if (COMPILES.test(s) || FILTERS.test(s) || (ps && PS_WORDS.test(s)) || !s || s === "}") return true;
  // a read run on another machine: ssh [options] <host> "<command>"
  const ssh = s.match(/^(?:ssh|plink)\b((?:\s+-\w+(?:\s+[^\s-]\S*)?)*)\s+[^\s"']+\s+(.+)$/i);
  // every command of the remote line, not only its first (cd C:\x; cmd /c "bin\Task.cmd send" is a send); a redirect after its
  // closing quote is this machine's
  const said = ssh && /^(["'])([\s\S]*)\1[^"']*$/.exec(ssh[2].trim());
  if (ssh) return splitOutsideQuotes(said ? said[2] : ssh[2]).every((x) => !x.trim() || readOnly(x));
  const first = (s.match(/^[^\s"'|;&<>]+/) || [""])[0];
  return READERS.test(first);
}
function runnable(cmd, ps) {
  // a git command goes whole, its quoted arguments included, BEFORE the split: a commit message holding ";" or a new line
  // left "... smtp_mail.py" as a segment of its own (Dept_FIN 2026-10-19: git commit -m blocked on the file name)
  const noGit = withoutGit(loops(cmd));
  const segs = splitOutsideQuotes(noGit).filter((s) => !/^\s*git\s/.test(s) || /\bsend-email\b/.test(s));
  // for f in a.py b.py: the names count only when an interpreter is given the loop's variable
  const loop = (s) => { const m = /^\s*for\s+(\w+)\s+in\b/.exec(s); return m && !segs.some((x) => runner("", "[^\\n]*\\$\\{?" + m[1] + "\\b").test(x)); };
  return segs.filter((s) => !readOnly(s, ps) && !loop(s)).join(" ; ");
}
const withoutGit = (cmd) => cmd.replace(/(^|[\n;&|=]\s*)git\b(?:[^"'\n;&|]|"(?:\\.|[^"\\])*"|'[^']*')*/g,
  (m, pre) => (/\bsend-email\b/.test(m) ? m : pre + "git"));
// foreach ($f in 'a.py','b.py') { ... }: the same - its names count when something in the loop runs $f
const loops = (cmd) => cmd.replace(/\bforeach\s*\(\s*\$(\w+)\s+in\s+([^)]*)\)\s*\{/gi, (m, v, list) => {
  const name = "\\$\\{?" + v + "\\b";
  const run = runner("", "[^\\n;|]*" + name).test(cmd) || new RegExp("(?:\\b(?:saps|start|start-process)\\s[^\\n;|]*|(?:^|[\\s;{(|])[&.]\\s*[\"']?)" + name, "i").test(cmd);
  return run ? "\nruns " + list + "\n" : "\n";
});
// What a pipe or a finder hands to an interpreter: | % { python $_ } · | xargs python · -exec python {} · cat x.py | python -
const FED = [runner("", "[^\\n;|]*\\$_(?:\\.\\w+)?\\b"), /(?:^|[\s;{(|])[&.]\s*\$_(?:\.\w+)?\b/, /\|\s*(?:iex|invoke-expression)\b/i,
  runner("\\bxargs\\b[^\\n;|]*?\\s[^\\s\"'|]*", "(?=\\s|$)"), runner("\\s-exec(?:dir)?\\s+[^\\s\"']*", ""),
  runner("\\|\\s*(?:&\\s*)?[^\\s\"'|]*", "(?:\\s+-[A-Za-z]+(?:\\s+utf8)?)*\\s*(?:-\\s*)?(?=$|[\\n;&|)}])")];
// The command with its own plain assignments put in place: $f = "a.py"; python $f runs a.py. A list is its names, one after the other.
function plain(cmd, ps) {
  const set = new Map();
  for (const m of cmd.matchAll(/(?:^|[\s;&(])\$?([A-Za-z_]\w*)\s*=\s*(?:((?:"[^"\n]*"|'[^'\n]*')(?:\s*,\s*(?:"[^"\n]*"|'[^'\n]*'))*)|([^\s;&|"'$(@{]+))/g)) {
    set.set(m[1], m[2] ? [...m[2].matchAll(/"([^"]*)"|'([^']*)'/g)].map((x) => x[1] ?? x[2]).join(" ") : m[3]);
  }
  let out = cmd;
  for (let i = 0; i < 3; i++) out = out.replace(/\$\{?([A-Za-z_]\w*)\}?(?![\w:]|\s*=[^=])/g, (all, n, at, whole) =>
    (!set.has(n) || (ps && /(?:^|[\n;|{])\s*$/.test(whole.slice(Math.max(0, at - 40), at))) ? all : set.get(n)));
  return out;
}
// The command's segments: split at a new line, && || ; and | that stand OUTSIDE quotes. A plain split cut a grep pattern
// "__main__\|argparse\|def main" in three, and its tail "def main" scripts/smtp_mail.py was judged a command that runs a
// mail script (a department repo 2026-11-16: ls; grep ... smtp_mail.py | head; git show - blocked as a send).
function splitOutsideQuotes(cmd) {
  const out = [];
  let cur = "";
  let q = "";
  for (let i = 0; i < cmd.length; i++) {
    const c = cmd[i];
    if (q) {
      if (c === "\\" && q === '"' && i + 1 < cmd.length) { cur += c + cmd[++i]; continue; }
      if (c === q) q = "";
      cur += c;
      continue;
    }
    if (c === '"' || c === "'") { q = c; cur += c; continue; }
    const two = cmd.slice(i, i + 2);
    if (two === "&&" || two === "||") { out.push(cur); cur = ""; i++; continue; }
    if (c === "\n" || c === ";" || c === "|") { out.push(cur); cur = ""; continue; }
    cur += c;
  }
  out.push(cur);
  return out;
}
// A launcher named in the command (bin\<Task>.cmd, also behind scripts\task_run.py ... --): it runs a pipeline, and a stage
// of that pipeline may send — a test run mails the operator too (Dept_TEC 2026-10-19: two real mails went out through
// task_run with no "live" argument). The scripts the launcher names, and every script beside them, are read.
function launcherSends(cmd, root) {
  const launchers = cmd.match(/[^\s"'|;&<>]*bin[\\\/][\w.-]+\.(cmd|bat)/gi) || [];
  for (const l of launchers) {
    const full = path.isAbsolute(l) ? l : path.join(root, l);
    let text = "";
    try { text = fs.readFileSync(full, "utf8"); } catch { continue; }
    // what the launcher runs is in its lines, not its remarks: the usage note of bin\_python.cmd ("bin\_python.cmd
    // scripts\x.py") pointed the check at scripts\ and its mail helper (a department repo 2026-11-16)
    const lines = text.split(/\r?\n/).filter((ln) => !/^\s*(@?rem\b|::)/i.test(ln)).join("\n");
    const refs = lines.replace(/%~dp0/gi, path.dirname(full) + path.sep).match(/[^\s"'|&<>]+\.(py|ps1)/gi) || [];
    // a launcher that hands on its arguments (%*) runs the script named after it in the command: that script's folder is
    // the pipeline, so its stages are read there (bin\_python.cmd tasks\X\pipeline\08_check.py)
    if (/%\*/.test(lines)) {
      const after = cmd.slice(cmd.toLowerCase().indexOf(l.toLowerCase()) + l.length).split(/[;&|\n]/)[0];
      refs.push(...(after.match(/[^\s"'|&<>]+\.(py|ps1)/gi) || []));
    }
    const dirs = new Set(refs.map((r) => path.dirname(path.resolve(path.isAbsolute(r) ? r : path.join(root, r)))));
    for (const d of dirs) {
      if (HARNESS.test(path.relative(root, d) + path.sep)) continue;
      let names = [];
      try { names = fs.readdirSync(d).filter((n) => /\.(py|ps1)$/i.test(n)); } catch { continue; }
      for (const n of names) {
        try {
          if (SENDS_VIA.test(fs.readFileSync(path.join(d, n), "utf8"))) return "launcher " + l + " runs a pipeline whose " + path.relative(root, path.join(d, n)) + " sends mail";
        } catch { /* unreadable: next */ }
      }
    }
  }
  return "";
}
// Inline code (node -e / -p, python -c) is a program held in a quoted argument, not a command line: a file name in it is
// data (a department repo 2026-11-01: a node -e script holding the sample command "python send.py" was blocked). Only a real mail
// API call inside it counts; the quoted body is dropped before the rest is judged.
const INLINE_CODE = /(\b(?:node|python3?|py)(?:\.exe)?["']?(?:\s+(?:-[XW]\s*\S+|--?[\w-]+(?:=\S+)?))*?\s+-[A-Za-z]?[epc]\s+)("(?:\\.|[^"\\])*"|'(?:[^']|'')*')([^\n;|&]*)/gi;
// 23/12: a program handed to an interpreter (a heredoc, a here-string, -c or -e) is judged as code: its strings and remarks are
// words, so a script that edits a mail helper sends nothing; a mail call in its code, or a mail script it starts, is a send. Until then
// every heredoc body was dropped as text, and python - <<EOF with a mail call in it sent unseen. Measured on 5,718 real ones: 0 held.
const API_CALL = /\bsmtplib\b|\bsend_message\s*\(|\bsendmail\s*\(|\bsend_mail\s*\(|\bcreateTransport\s*\(|Send-MailMessage|Send-MgUserMail/i;
const API_WORD = /\/sendMail\b|\bsmtps?:\/\/|api\.sendgrid\.com|api\.mailgun\.net|api\.postmarkapp\.com|api\.resend\.com|mandrillapp\.com|Outlook\.Application/i;
const POSTS = /\b(?:post|request|urlopen|fetch|Dispatch|CreateObject)\b/i;
const STARTS = /\b(?:runpy|subprocess|popen|importlib|import_module|__import__|child_process|execSync|execFile\w*|spawn\w*)\b|\bos\.system\b|(?<![.\w])exec\s*\(/i;
const bareCode = (b) => b.replace(/'''[\s\S]*?'''|"""[\s\S]*?"""/g, '""').replace(/"(?:\\.|[^"\\\n])*"|'(?:\\.|[^'\\\n])*'|\x60(?:\\.|[^\x60\\])*\x60/g, '""').replace(/(^|\s)(#|\/\/)[^\n]*/g, "$1");
function codeSends(body) {
  const code = bareCode(body);
  if (API_CALL.test(code) || (API_WORD.test(body) && POSTS.test(code))) return "the program in the command calls a mail API";
  if (body.split("\n").some((l) => MAIL_SCRIPT.test(l) && STARTS.test(bareCode(l)) && !/\bgit\b/.test(l))) return "the program in the command starts a mail / send / alert script";
  return "";
}
const STDIN_PROGRAM = /(?:^|[\s;&|(\\\/"'])_?(python3?|py|node|deno|bun|bash|sh|zsh|pwsh|powershell)(?:\.exe|\.cmd)?["']?(?:\s+(?:-[XW]\s*\S+|--?[\w-]+(?:=\S+)?))*\s*(?:-(?=[\s"']|$)|["']?\s*$|(?=[<>|&]))|(?:^|[\s;&])(ssh|plink)\s[^"']*$/i;
const PIPED_TO = /\|\s*(?:&\s*)?[^\s"'|]*?\b_?(python3?|py|node|bash|sh|zsh|pwsh|powershell|iex|invoke-expression)(?:\.exe|\.cmd)?["']?(?:\s|$)/i;
const WRITES = /(?:>|\btee\s+(?:-a\s+)?|\|\s*(?:set-content|add-content|out-file)\s+(?:-\w+\s+(?:utf8\s+)?)*)\s*["']?([^\s"'&|;<>]+)/i;
// Takes the bodies out: a program is judged, a script written and run by the same command is judged as that script, text is dropped.
function programs(raw, root) {
  let found = "";
  const wrote = [];
  const judge = (lang, body) => { found = found || (/^(?:python3?|py|node|deno|bun)$/i.test(lang) ? codeSends(body) : why(body, root, /^(?:pwsh|powershell|iex|invoke)/i.test(lang), "")); };
  const writes = (said, body) => { const to = WRITES.exec(said); if (to) wrote.push([to[1].split(/[\\\/]/).pop(), body]); };
  let rest = raw.replace(/<<-?\s*(['"]?)(\w+)\1([^\n]*)\n([\s\S]*?)\n\s*\2\b/g, (m, q, tag, tail, body, at) => {
    const head = raw.slice(0, at).split(/[\n;|]/).pop();
    const run = (!/\s-m\b/.test(head) && STDIN_PROGRAM.exec(head)) || PIPED_TO.exec(tail) || (/^[^"']*\|\s*(?:ssh|plink)\s/.test(tail) && STDIN_PROGRAM.exec(tail));
    if (run) judge(run[1] || run[2], body);
    writes(head + tail, body);
    return " " + tail;
  });
  rest = rest.replace(/(?:\$(\w+)\s*=\s*)?@(['"])[^\S\n]*\n([\s\S]*?)\n\2@([^\n]*)/g, (m, v, q, body, tail) => {
    const run = PIPED_TO.exec(tail) || (v && new RegExp("\\$" + v + "\\s*\\|\\s*(?:&\\s*)?\\S*\\b(python3?|py|node|iex)\\b|\\b(python3?|py|node)\\b[^\\n;|]*\\s-[ce]\\s+\\$" + v + "\\b|\\b(iex|invoke-expression)\\s+\\$" + v + "\\b", "i").exec(raw));
    if (run) judge(run[1] || run[2] || run[3], body);
    writes(tail, body);
    return tail;
  });
  for (const [name, body] of wrote) {
    const n = name.replace(/[.*+?^$()|[\]{}\\]/g, "\\$&");
    if (!runner("", "[^\\n;|<>]*" + n).test(rest) && !new RegExp("(?:^|[\\n;&|]\\s*)[^\\s\"'<>]*" + n + "(?:\\s|$)", "i").test(rest)) continue;
    judge(/\.ps1$/i.test(name) ? "pwsh" : /\.(?:sh|cmd|bat)$/i.test(name) ? "sh" : "py", body);
  }
  return { rest, found };
}
// python x.py other.py: other.py is only named when x.py stands there to be read and starts no program.
const WITH_ARGS = /((?:^|[\s;&(])[^\s"'|;&]*(?<![.\w-])(?:python3?|py|node|deno|bun)(?:\.exe)?["']?(?:\s+(?:-X\s*\S+|--?[\w-]+(?:=\S+)?))*\s+["']?)([^\s"'|;&]+\.(?:py|[cm]?js))(["']?)(\s(?:[^\n;|&]|>&)*)/gi;
function namedOnly(cmd, root, cwd) {
  return cmd.replace(WITH_ARGS, (m, pre, script, q, args) => {
    if (!MAIL_SCRIPT.test(args) || INNER_RUN.test(args)) return m;
    for (const base of [root, cwd]) {
      try {
        const text = fs.readFileSync(path.resolve(base || root, script), "utf8");
        return STARTS.test(text) ? m : pre + script + q;
      } catch { /* not there: next */ }
    }
    return m;
  });
}
function why(raw, root, ps, cwd) {
  const { rest, found } = programs(raw, root);
  if (found) return found;
  let inlineSends = "";
  const outside = rest.replace(INLINE_CODE, (m, pre, quoted, args) => {
    const body = quoted.slice(1, -1);
    if (SENDS.test(body)) inlineSends = "the command itself calls a mail API";
    inlineSends = inlineSends || codeSends(body);
    return pre + '""' + (STARTS.test(bareCode(body)) || INNER_RUN.test(args) ? args : args.replace(/[^\s"']+\.(?:py|ps1|cmd|bat)\b/gi, ""));
  });
  if (inlineSends) return inlineSends;
  const said = plain(outside, ps), all = withoutGit(said);
  if (MAIL_SCRIPT.test(all) && FED.some((f) => f.test(all))) return "it runs a mail / send / alert script";
  const cmd = namedOnly(runnable(said, ps), root, cwd);
  if (!cmd.trim()) return "";
  if (SENDS.test(cmd)) return "the command itself calls a mail API";
  if (MAIL_SCRIPT.test(cmd)) return "it runs a mail / send / alert script";
  if (LAUNCHER_SEND.test(cmd)) return "it runs a task launcher with a real-send argument";
  const viaLauncher = launcherSends(cmd, root);
  if (viaLauncher) return viaLauncher;
  // a script file named in the command whose own text sends mail (python x.py · & "x.ps1" · node x.cjs ...)
  const files = cmd.match(/[A-Za-z]:[\\\/][^\s"'|;&<>]+\.(py|ps1|cjs|js)|[^\s"'|;&<>]+\.(py|ps1|cjs|js)/gi) || [];
  for (const f of files) {
    const full = path.isAbsolute(f) ? f : path.join(root, f);
    if (HARNESS.test(path.relative(root, full))) continue;
    try {
      // its own text, or the repo's mail helper it imports (04/12: a script sending through "from mail_util import send_mail" ran)
      const text = fs.statSync(full).size < 2000000 ? fs.readFileSync(full, "utf8") : "";
      if (SENDS.test(text) || SENDS_VIA.test(text)) return "script " + f + " sends mail";
    } catch { /* not a file here */ }
  }
  return "";
}
function check(payload, root, policy) {
  try {
    const cmd = String((payload.tool_input || {}).command || "");
    if (!cmd) return null;
    const w = why(cmd, root, payload.tool_name === "PowerShell", String(payload.cwd || ""));
    if (!w) return null;
    return { flag: "mail", subject: cmd, msg: blocked(root, policy, "02-82", "this command can SEND MAIL - " + w +
      ". The agent never sends mail on its own: not to ask anyone anything, not to check, not a test to a colleague. " +
      "Need something from a person? Ask the owning repo's session, or tell the user in one line.") };
  } catch { return null; }
}`, true);
