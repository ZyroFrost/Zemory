// 02-97 — a log is never deleted, only compressed (HS Rule_Gate_71_LogNeverDeleted; the folder harness runs that rule's own
// hook.cjs, this is the same judgement for a file harness). The way through is compressing; a wrong or duplicate line may go
// on the person's word (one-use flag .allow-log-delete, 05/12).
import { hook } from "./shared.js";

export default hook("02-97_log-never-deleted.cjs", String.raw`
// a log table: Log_<x> (any schema, brackets allowed), <x>_log / <x>_logs, or a table named log / logs
const SQL_KILL = /\b(?:DELETE\s+(?:TOP\s*\(\s*\d+\s*\)\s+)?(?:FROM\s+)?|TRUNCATE\s+TABLE\s+|DROP\s+TABLE\s+(?:IF\s+EXISTS\s+)?)(?:\[?\w+\]?\.)*\[?(?:Log_\w+|\w+_[Ll]ogs?|[Ll]ogs?)\]?(?![\w.])/i;
// a log path: a *.log file (rotated .log.1 / compressed .log.gz too), a logs folder, /var/log, a journal folder
const LOG_PATH = /(\.log(\.\d+)?(\.gz)?(?![\w])|(^|[\s"'=/\\])logs?([/\\"'\s*]|$)|\/var\/log\b|[/\\]journal([/\\\s"']|$))/i;
const KILL_VERB = /^(?:sudo\s+(?:-\S+\s+)*)?(?:rm|rmdir|rd|del|erase|unlink|shred|truncate|git\s+rm|Remove-Item|ri|Clear-Content|clc)\b/i;
const VACUUM = /\bjournalctl\b[^\n;|&]*--vacuum-(size|time|files)\b/i;
const TEST_FILE = /(^|\/)(tests?|__tests__|spec)\/|(^|\/)test_[^/]*$|[._-](test|spec)\.[a-z]+$/i;
const DELETE_ROUTE = /(\.delete\(\s*["'\x60][^"'\x60]*\blogs?\b|methods\s*=\s*\[?[^\]]*["']DELETE["'][^\n]*\blogs?\b|\blogs?\b[^\n]*methods\s*=\s*\[?[^\]]*["']DELETE["']|\[HttpDelete\([^)]*\blogs?\b)/i;
const JOURNALD_CAP = /^\s*(SystemMaxUse|SystemMaxFiles|MaxRetentionSec|RuntimeMaxUse|RuntimeMaxFiles)\s*=/;
const LOGROTATE_DROP = /^\s*(rotate\s+\d+|maxage\s+\d+)\b/;
const WAY_KEPT = "\nThere is no flag for this: a log is kept. Compress it instead (gzip a closed file, compress the table, journald Compress=yes).";
const WAY = "\nA log is kept: compress it instead. Only log lines written wrong or duplicated data may be deleted - ask the user in one " +
  "line (which lines, why) and go on with the flag on their word.";
// 04/12 audit: rewriting log rows (UPDATE) and a CamelCase log table (dbo.AuditLog) passed. The SQL words are upper-cased first so
// the table name is matched by case: AuditLog is a log, Catalog is not.
const SQL_REWRITE = /\bUPDATE\s+(?:\[?\w+\]?\.)*\[?(?:Log_\w+|\w+_[Ll]ogs?|[Ll]ogs?)\]?\s+SET\b/i;
const SQL_CAMEL = /\b(?:DELETE\s+(?:TOP\s*\(\s*\d+\s*\)\s+)?(?:FROM\s+)?|TRUNCATE\s+TABLE\s+|DROP\s+TABLE\s+(?:IF\s+EXISTS\s+)?|UPDATE\s+)(?:\[?\w+\]?\.)*\[?\w*[a-z0-9]Logs?\]?(?![\w.])/;
const sqlUpper = (s) => s.replace(/\b(delete|from|top|truncate|table|drop|if|exists|update)\b/gi, (w) => w.toUpperCase());
// emptying or overwriting a log without a delete verb: a single > into it, Set-Content / Out-File without -Append, a copy of the null device
// the token ends at .log: "=> console.log(" is code, not a file (04/12 false block); "=>" and "->" are no redirect
const LOG_FILE_TOK = " *[\"']?[^\\s\"'|;&>()]*\\.log(?:\\.\\d+)?(?=$|[\\s\"'|;&)])";
const OVERWRITE = new RegExp("(?:^|[^>&\\d=-])>(?!>)" + LOG_FILE_TOK + "|\\b(?:Set-Content|sc|Out-File)\\b(?![^\\n]*-Append\\b)[^\\n]*?\\s(?:-(?:Path|FilePath|LiteralPath)\\s+)?" + LOG_FILE_TOK + "|\\b(?:cp|copy|Copy-Item)\\s+(?:/dev/null|nul|\\$null)\\s" + LOG_FILE_TOK, "i");
function logCommand(cmd) {
  if (VACUUM.test(cmd)) return BT + "journalctl --vacuum-*" + BT + " throws old journal lines away";
  if (SQL_KILL.test(cmd) || SQL_CAMEL.test(sqlUpper(cmd))) return "this SQL deletes, truncates, drops or rewrites a log table";
  if (SQL_REWRITE.test(cmd)) return "this SQL rewrites the rows of a log table";
  for (const raw of cmd.split(/\r?\n|;|&&|\|\||\|/)) {
    const seg = raw.trim();
    if (KILL_VERB.test(seg) && LOG_PATH.test(seg.replace(KILL_VERB, " "))) return BT + seg.slice(0, 160) + BT + " deletes or empties a log";
    if (OVERWRITE.test(seg)) return BT + seg.slice(0, 160) + BT + " overwrites or empties a log (append with >> or Add-Content instead; a scratch output or a test report is no log: name it .txt, Do 6)";
  }
  return null;
}
function logEdit(e) {
  if (TEST_FILE.test(e.rel)) return null;
  // a log file's old lines are kept: a Write over an existing log, or an Edit that drops text from it, loses them
  if (/\.log(\.\d+)?$/i.test(e.rel) && e.exists && (e.tool === "Write" ? !e.added.startsWith(e.removed) : e.removed && !e.added.includes(e.removed))) {
    return e.rel + " is a log: its old lines would be lost (append to it instead)";
  }
  const journald = /journald\.conf(\.d\/[^/]*)?$|journald\.conf\.d\//i.test(e.rel);
  const logrotate = /(^|\/)logrotate(\.conf|\.d\/)/i.test(e.rel);
  for (const line of e.newLines) {
    const l = BT + line.trim().slice(0, 160) + BT;
    if (SQL_KILL.test(line) || SQL_CAMEL.test(sqlUpper(line)) || SQL_REWRITE.test(line)) return e.rel + " gets SQL that deletes, truncates, drops or rewrites a log table: " + l;
    if (DELETE_ROUTE.test(line)) return e.rel + " gets a DELETE route on a log: " + l;
    if (journald && JOURNALD_CAP.test(line)) return e.rel + " gets a journald limit that drops old lines: " + l;
    if (logrotate && LOGROTATE_DROP.test(line) && !/rotate\s+-1\b/.test(line)) return e.rel + " gets a logrotate count or age that drops old files: " + l + " (keep every file: rotate -1 with compress)";
  }
  return null;
}
function check(payload, root, policy) {
  try {
    const tool = payload.tool_name || "";
    if (tool === "Bash" || tool === "PowerShell") {
      const why = logCommand(String((payload.tool_input || {}).command || ""));
      return judged(root, policy, why);
    }
    const e = edit(payload, root);
    if (!e) return null;
    return judged(root, policy, logEdit(e));
  } catch { return null; }
}
// 05/12 (the person): wrong or duplicate log lines - rows of a log table, a log file's lines, a log file - go on their word with
// the one-use flag; a retention cap, a vacuum or a DELETE route drops lines nobody looked at and stays without one.
const NO_FLAG = /journalctl|journald|logrotate|DELETE route/;
function judged(root, policy, why) {
  if (!why) return null;
  if (NO_FLAG.test(why)) return blocked(root, policy, "02-97", why) + WAY_KEPT;
  return { flag: "log_delete", subject: why, msg: blocked(root, policy, "02-97", why) + WAY };
}`);
