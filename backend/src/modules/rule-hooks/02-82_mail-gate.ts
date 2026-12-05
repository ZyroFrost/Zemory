import { hook } from "./shared.js";

export default hook("02-82_mail-gate.cjs", String.raw`
// 04/12 audit: Outlook through COM, curl to an smtp:// server, nodemailer and the mail API services sent unseen
const SENDS = /smtplib|\bsend_message\s*\(|\bsendmail\s*\(|\/sendMail\b|Send-MailMessage|Send-MgUserMail|\bgit\s+send-email\b|Outlook\.Application|\bCreateItem\s*\(\s*0\s*\)|\bsmtps?:\/\/|--mail-rcpt\b|\bcreateTransport\s*\(|\.sendMail\s*\(|api\.sendgrid\.com|api\.mailgun\.net|api\.postmarkapp\.com|api\.resend\.com|mandrillapp\.com|\bses\s+send-(raw-)?email\b|\bsesv2\s+send-email\b/i;
const MAIL_SCRIPT = /(^|[\\\/\s"'])([\w.-]*mail[\w.-]*|[\w.-]*send[\w.-]*|[\w.-]*alert[\w.-]*)\.(py|ps1|cmd|bat)\b/i;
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
const READERS = /^(cat|type|more|less|head|tail|grep|egrep|fgrep|rg|findstr|select-string|sls|get-content|gc|get-filehash|get-item|get-childitem|ls|dir|wc|stat|file|diff|fc|sha256sum|md5sum|echo|printf|write-output|write-host)$/i;
function readOnly(seg) {
  let s = seg.trim();
  // a read run on another machine: ssh [options] <host> "<command>"
  const ssh = s.match(/^(?:ssh|plink)\b((?:\s+-\w+(?:\s+[^\s-]\S*)?)*)\s+[^\s"']+\s+(.+)$/i);
  if (ssh) s = ssh[2].trim().replace(/^["']+|["']+$/g, "");
  const first = (s.match(/^[^\s"'|;&<>]+/) || [""])[0];
  return READERS.test(first);
}
function runnable(cmd) {
  const noHeredoc = cmd.replace(/<<-?\s*['"]?(\w+)['"]?[^\n]*\n[\s\S]*?\n\s*\1\b/g, "");
  // a git command goes whole, its quoted arguments included, BEFORE the split: a commit message holding ";" or a new line
  // left "... smtp_mail.py" as a segment of its own (Dept_FIN 2026-10-19: git commit -m blocked on the file name)
  const noGit = noHeredoc.replace(/(^|[\n;&|]\s*)git\b(?:[^"'\n;&|]|"(?:\\.|[^"\\])*"|'[^']*')*/g,
    (m, pre) => (/\bsend-email\b/.test(m) ? m : pre + "git"));
  return splitOutsideQuotes(noGit).filter((s) => !/^\s*git\s/.test(s) || /\bsend-email\b/.test(s))
    .filter((s) => !readOnly(s)).join(" ; ");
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
const INLINE_CODE = /(\b(?:node|python3?|py)(?:\.exe)?(?:\s+-[\w-]+)*?\s+-[epc]\s+)("(?:\\.|[^"\\])*"|'(?:[^']|'')*')/gi;
function why(raw, root) {
  let inlineSends = false;
  const outside = raw.replace(INLINE_CODE, (m, pre, body) => {
    if (SENDS.test(body)) inlineSends = true;
    return pre + '""';
  });
  if (inlineSends) return "the command itself calls a mail API";
  const cmd = runnable(outside);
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
    const w = why(cmd, root);
    if (!w) return null;
    return { flag: "mail", subject: cmd, msg: blocked(root, policy, "02-82", "this command can SEND MAIL - " + w +
      ". The agent never sends mail on its own: not to ask anyone anything, not to check, not a test to a colleague. " +
      "Need something from a person? Ask the owning repo's session, or tell the user in one line.") };
  } catch { return null; }
}`, true);
