---
id: Rule_71
name: log-never-deleted
version: 4
kind: action
code: 03_Safety
checked: [Rule_Gate_10_DestructiveOps, Rule_Gate_04_ScratchFiles]
from: _Store/01_LAW/_Rule/03_Safety/Rule_Gate_71_LogNeverDeleted @v4 #c0ec2acd0f4a
---
# Rule_Gate_71_LogNeverDeleted — A log is never deleted; old log is only compressed

## What
Every log is kept: an app's log files, a log table in a database, a server's system log, the history of runs, the record of
operations, the log lines a page shows from memory. Nobody deletes, empties, truncates or rotates away a log, an administrator
included. Old log that takes room is compressed, never thrown away. The one exception: log lines written wrong or duplicated
data may be deleted on the person's word, with the one-use flag `.allow-log-delete` (Do 7).

## When
- About to delete, move away or empty a log file or a log folder.
- About to write SQL that deletes, truncates or drops rows or a table of a log.
- About to set up log rotation or a retention limit (logrotate, journald, an app's own log files).
- About to build a delete button, command or API route on a log.
- The person asks for a log to be deleted or cleared.

## Do
1. No button, command or API route deletes a log; a log page only reads.
2. A log table only grows: no UPDATE, DELETE, TRUNCATE or DROP on it, and the app's login is denied them; a wrong line is
   corrected by a new line that says so. A line written wrong or a duplicate row is deleted only as Do 7 says.
3. A log needs room ⇒ compress it: gzip a closed file, page compression or a compressed partition of a table, journald with
   `Compress=yes` and no vacuum. Rotation keeps every file (logrotate `rotate -1` with `compress`); no size or age limit that
   drops lines.
4. A log kept only in memory, or in a place that drops old lines by itself ⇒ write it also to a place that keeps it.
5. The person asks for a log to be deleted ⇒ name this law and offer to compress it; lines written wrong or duplicated data ⇒
   Do 7.
6. A file that is not a log (a scratch output, a test report) is not named `*.log`, so it can be cleaned up
   (`Rule_Gate_04_ScratchFiles`).
7. Log lines written wrong (a bug wrote them) or duplicated data (the same event logged twice) may be deleted, and nothing
   else: ask the person in one line which lines and why; on their word create the one-use flag `.allow-log-delete` for that
   one command or edit. A retention limit, a vacuum or a delete route stays forbidden.

## Example
- Situation: the Logs page of an app has a "Clear log" button, and the server's journal drops old lines when it is full.
- ✗ Wrong: keep the button for administrators and set `SystemMaxUse=500M` so the disk never fills.
- ✓ Right: remove the button and its DELETE route; write the app's lines to a log table that only grows; compress old journal
  files instead of capping the journal.

## Check
- Guard hook (flag `.allow-log-delete` for one command or edit, Do 7; none for a journald limit, a vacuum, a logrotate
  drop or a delete route): a shell command that deletes or empties a log (`rm` · `del` · `Remove-Item` · `unlink` ·
  `git rm` · `truncate` · `Clear-Content` on a `*.log` file, a `logs/` folder or `/var/log/`), one that overwrites a `*.log`
  file (a single `>`, `Set-Content` or `Out-File` without `-Append`, a copy of the null device), `journalctl --vacuum-*`, or SQL
  `DELETE` · `TRUNCATE` · `DROP TABLE` · `UPDATE … SET` on a log table (`Log_*`, `*_log`, `*Log` such as `AuditLog`) is blocked.
  A Write over an existing `*.log` file, or an Edit that drops text from it, is blocked too (Do 2, 7).
- The same hook blocks a file edit that adds such SQL, a DELETE route on a log path, a journald limit (`SystemMaxUse` ·
  `SystemMaxFiles` · `MaxRetentionSec` · `RuntimeMaxUse` · `RuntimeMaxFiles`) or a logrotate count or age (`rotate N` with N ≥ 0 ·
  `maxage`). Test files are not judged: a test may show that the store refuses a delete (Do 1, 2, 3).
- Passed: compressing (`gzip`, `DATA_COMPRESSION`), reading, appending, `DENY DELETE ON` a log table, a trigger that refuses a
  delete, deleting a file that is not a log.
- Gate examples in `gate.json` replay each blocked kind and each passed kind.
- Do 4, 5; judgment: where a log lives besides memory, and the offer made when the person asks for a delete, are read from the work and the talk.
- The same hook blocks a shell write with a single `>` to any `*.log` path, a new file included, so a scratch output cannot take a log's name (Do 6).

## Links · Liên kết
- Related · Liên quan: `Rule_Gate_10_DestructiveOps` — deleting anything else needs approval · xoá thứ khác thì cần duyệt
- Related · Liên quan: `Rule_Gate_04_ScratchFiles` — a scratch file is not named like a log · file nháp không đặt tên như log
